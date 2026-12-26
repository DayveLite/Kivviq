package dev.kivviq;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import dev.kivviq.Event.TelemetryException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.junit.Test;

public class EventTest {
    static final String RUN = "a".repeat(32);
    static final String TRACE = "b".repeat(32);
    static final String SPAN = "c".repeat(16);

    static Map<String, Object> f(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }

    static Event build(EventType t, Map<String, Object> fields) {
        return Event.build(t, RUN, TRACE, SPAN, null, null, fields);
    }

    static Map<EventType, Map<String, Object>> minimal() {
        Map<EventType, Map<String, Object>> m = new java.util.EnumMap<>(EventType.class);
        m.put(EventType.AGENT_START, f("agent_name", "a"));
        m.put(EventType.AGENT_END, f("status", "success", "duration_ms", 5L));
        m.put(EventType.LLM_REQUEST, f("provider", "openai", "model", "gpt-4o", "operation", "chat"));
        m.put(EventType.LLM_RESPONSE, f("status", "success", "duration_ms", 5L));
        m.put(EventType.TOOL_START, f("tool_name", "t"));
        m.put(EventType.TOOL_END, f("tool_name", "t", "status", "error", "duration_ms", 1L));
        m.put(EventType.ERROR, f("category", "timeout"));
        m.put(EventType.RETRY, f("attempt", 1, "reason_category", "timeout"));
        return m;
    }

    @Test public void onlyTheEightTypesExist() {
        assertEquals(Set.of("AGENT_START", "AGENT_END", "LLM_REQUEST", "LLM_RESPONSE", "TOOL_START", "TOOL_END", "ERROR", "RETRY"),
                java.util.Arrays.stream(EventType.values()).map(Enum::name).collect(java.util.stream.Collectors.toSet()));
        assertEquals(EventType.values().length, Event.SPECS.size());
    }

    @Test public void everyTypeBuildsWithItsRequiredFields() {
        for (var e : minimal().entrySet()) {
            Event ev = build(e.getKey(), e.getValue());
            Map<String, Object> m = ev.fields();
            assertEquals(1L, m.get("schema_version"));
            assertEquals(e.getKey().name(), m.get("type"));
            assertEquals("java", m.get("sdk_name"));
            assertEquals("0.3.0", m.get("sdk_version"));
            assertTrue(Pattern.matches("[0-9a-f]{32}", (String) m.get("event_id")));
            assertTrue(Pattern.matches("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z", (String) m.get("timestamp")));
        }
    }

    @Test public void fieldsOutsideTheAllowlistAreRefusedForEveryType() {
        String[] content = {"prompt", "system_prompt", "messages", "response", "text", "content", "arguments", "args", "result",
                "payload", "metadata", "message", "error_message", "input", "output", "completion", "document", "log"};
        for (var e : minimal().entrySet()) {
            for (String name : content) {
                Map<String, Object> fields = new LinkedHashMap<>(e.getValue());
                fields.put(name, TestSupport.C_PROMPT);
                try {
                    build(e.getKey(), fields);
                    fail(e.getKey() + " accepted " + name);
                } catch (TelemetryException expected) {
                    assertFalse(expected.getMessage().contains("CANARY"));
                }
            }
        }
    }

    @Test public void allowlistedFieldNamesAreNotContentNames() {
        Pattern bad = Pattern.compile("prompt|message|messages|response|content|argument|payload|metadata|text|input|output|completion|body|result");
        for (var spec : Event.SPECS.values()) {
            for (String n : spec.required().keySet()) assertFalse(n, bad.matcher(n).find());
            for (String n : spec.optional().keySet()) assertFalse(n, bad.matcher(n).find());
        }
    }

    @Test public void missingOrInvalidRequiredFieldsRefuseTheEvent() {
        try { build(EventType.TOOL_START, f()); fail(); } catch (TelemetryException expected) { }
        try { build(EventType.TOOL_START, f("tool_name", "has spaces and text")); fail(); } catch (TelemetryException expected) { }
        try { build(EventType.TOOL_START, f("tool_name", TestSupport.C_EMAIL)); fail(); } catch (TelemetryException expected) { }
        try { build(EventType.AGENT_END, f("status", "weird", "duration_ms", 1L)); fail(); } catch (TelemetryException expected) { }
        try { build(EventType.AGENT_END, f("status", "success", "duration_ms", -1L)); fail(); } catch (TelemetryException expected) { }
        try { build(EventType.AGENT_END, f("status", "success", "duration_ms", 86_400_001L)); fail(); } catch (TelemetryException expected) { }
        try { build(EventType.RETRY, f("attempt", 0, "reason_category", "timeout")); fail(); } catch (TelemetryException expected) { }
        try { build(EventType.LLM_REQUEST, f("provider", "my-own", "model", "m", "operation", "chat")); fail(); } catch (TelemetryException expected) { }
        try { build(EventType.LLM_REQUEST, f("provider", "openai", "model", "m", "operation", "write essay")); fail(); } catch (TelemetryException expected) { }
        try { build(EventType.ERROR, f("category", "because the user said so")); fail(); } catch (TelemetryException expected) { }
    }

    @Test public void invalidOptionalFieldsAreDroppedNotFatal() {
        Event e = build(EventType.LLM_RESPONSE, f("status", "success", "duration_ms", 5L, "tokens_in", -4, "tokens_out", "many",
                "stop_reason", "because", "error_code", "free text with spaces", "error_category", "nope", "tool_calls_requested_count", 3));
        Map<String, Object> m = e.fields();
        for (String k : new String[] {"tokens_in", "tokens_out", "stop_reason", "error_code", "error_category"}) assertFalse(k, m.containsKey(k));
        assertEquals(3L, m.get("tool_calls_requested_count"));
        assertNull(build(EventType.AGENT_START, f("agent_name", "a", "environment", "has space")).fields().get("environment"));
    }

    @Test public void nullOptionalFieldsAreOmitted() {
        Event e = build(EventType.AGENT_END, f("status", "success", "duration_ms", 1L, "error_category", null));
        assertFalse(e.fields().containsKey("error_category"));
        assertFalse(e.toJson().contains("null"));
    }

    @Test public void identifiersAreChecked() {
        try { Event.build(EventType.TOOL_START, "short", TRACE, SPAN, null, null, f("tool_name", "t")); fail(); } catch (TelemetryException ok) { }
        try { Event.build(EventType.TOOL_START, RUN, TRACE, "NOT-HEX-NOT-HEX!", null, null, f("tool_name", "t")); fail(); } catch (TelemetryException ok) { }
        try { Event.build(EventType.TOOL_START, RUN, TRACE, SPAN, "bad", null, f("tool_name", "t")); fail(); } catch (TelemetryException ok) { }
        assertEquals(SPAN, Event.build(EventType.TOOL_START, RUN, TRACE, "d".repeat(16), SPAN, null, f("tool_name", "t")).fields().get("parent_span_id"));
    }

    @Test public void idsAreUniqueAndWellFormed() {
        assertNotEquals(Event.newId(), Event.newId());
        assertTrue(Pattern.matches("[0-9a-f]{16}", Event.newSpanId()));
        assertEquals("1970-01-01T00:00:00.000Z", Event.isoNow(0));
        assertEquals("2026-12-15T10:20:30.123Z", Event.isoNow(java.time.Instant.parse("2026-12-15T10:20:30.123Z").toEpochMilli()));
    }

    @Test public void jsonWriterRefusesUnknownObjects() {
        try { Json.write(new Object()); fail(); } catch (IllegalArgumentException ok) { }
        try { Json.write(new TestSupport.TrapException("x")); fail(); } catch (IllegalArgumentException ok) { }
        assertEquals("{\"a\":1,\"b\":\"x\\u00e9\\n\"}", Json.write(f("a", 1L, "b", "xé\n")));
    }

    @Test public void publicApiHasNoFreeTextOrMapParameter() {
        Class<?>[] publicTypes = {Kivviq.class, Kivviq.Builder.class, Run.class, Run.LlmCall.class};
        Set<Class<?>> banned = Set.of(Map.class, Object.class, CharSequence.class, java.util.Collection.class, java.util.List.class,
                byte[].class, char[].class, StringBuilder.class);
        Set<String> bannedNames = Set.of("log", "event", "metadata", "message", "emit", "record", "output", "input");
        for (Class<?> c : publicTypes) {
            for (var m : c.getMethods()) {
                if (m.getDeclaringClass() == Object.class) continue;
                assertFalse(c.getSimpleName() + "." + m.getName(), bannedNames.contains(m.getName()));
                for (Class<?> p : m.getParameterTypes()) assertFalse(c.getSimpleName() + "." + m.getName(), banned.contains(p));
            }
        }
    }
}
