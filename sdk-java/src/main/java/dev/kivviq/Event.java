package dev.kivviq;

import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * Typed telemetry events.
 *
 * This is the only way an event is built. Each event type has a fixed list of
 * fields; any other field is refused. There is no field that can carry a prompt,
 * a response, a tool argument or a tool result. The field map used here is
 * internal: no public method of the SDK accepts one.
 *
 * The rules mirror schemas/telemetry-v1.schema.json.
 */
final class Event {
    static final int SCHEMA_VERSION = 1;
    static final String SDK_NAME = "java";
    static final String SDK_VERSION = "0.3.0";

    /** An event could not be built. The event is dropped; host code is never affected. */
    static final class TelemetryException extends RuntimeException {
        private static final long serialVersionUID = 1L;
        TelemetryException(String message) { super(message); }
    }

    private final Map<String, Object> fields;
    private String json;

    private Event(Map<String, Object> fields) { this.fields = fields; }

    Map<String, Object> fields() { return fields; }

    String type() { return (String) fields.get("type"); }

    String toJson() {
        if (json == null) json = Json.write(fields);
        return json;
    }

    // ── Field validators: each returns the clean value or throws TelemetryException ──

    private static final Function<Object, Object> LABEL = v -> {
        if (!Sanitizer.isSafeLabel(v)) throw new TelemetryException("not a plain label");
        return v;
    };
    private static final Function<Object, Object> ENV = v -> {
        if (!Sanitizer.isSafe(v, Sanitizer.ENV)) throw new TelemetryException("not a plain environment label");
        return v;
    };
    private static final Function<Object, Object> CODE = v -> {
        if (!Sanitizer.isSafe(v, Sanitizer.CODE)) throw new TelemetryException("not a safe code");
        return v;
    };
    private static final Function<Object, Object> CLASS = v -> {
        if (!Sanitizer.isSafe(v, Sanitizer.CLASS)) throw new TelemetryException("not a class name");
        return v;
    };
    private static final Function<Object, Object> BOOL = v -> {
        if (!(v instanceof Boolean)) throw new TelemetryException("not a boolean");
        return v;
    };

    private static Function<Object, Object> enumOf(Set<String> allowed) {
        return v -> {
            if (!(v instanceof String s) || !allowed.contains(s)) throw new TelemetryException("value not in the allowed list");
            return v;
        };
    }

    private static Function<Object, Object> intIn(long lo, long hi) {
        return v -> {
            Long n = Sanitizer.safeInt(v, hi, lo);
            if (n == null) throw new TelemetryException("not an integer in range");
            return n;
        };
    }

    private static final Function<Object, Object> STATUS = enumOf(Set.of("success", "error"));
    private static final Function<Object, Object> AGENT_STATUS = enumOf(Set.of("success", "error", "cancelled"));
    private static final Function<Object, Object> CATEGORY = enumOf(Sanitizer.CATEGORIES);
    private static final Function<Object, Object> PROVIDER = enumOf(Sanitizer.PROVIDERS);
    private static final Function<Object, Object> STOP = enumOf(Sanitizer.STOP_REASONS);
    private static final Function<Object, Object> DURATION = intIn(0, 86_400_000L);

    /** Required and optional fields of one event type. */
    record Spec(Map<String, Function<Object, Object>> required, Map<String, Function<Object, Object>> optional) {}

    private static Map<String, Function<Object, Object>> m(Object... kv) {
        Map<String, Function<Object, Object>> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            @SuppressWarnings("unchecked")
            Function<Object, Object> f = (Function<Object, Object>) kv[i + 1];
            out.put((String) kv[i], f);
        }
        return out;
    }

    static final Map<EventType, Spec> SPECS = new EnumMap<>(EventType.class);

    static {
        SPECS.put(EventType.AGENT_START, new Spec(m("agent_name", LABEL), m("environment", ENV)));
        SPECS.put(EventType.AGENT_END, new Spec(m("status", AGENT_STATUS, "duration_ms", DURATION), m("error_category", CATEGORY)));
        SPECS.put(EventType.LLM_REQUEST, new Spec(
                m("provider", PROVIDER, "model", LABEL, "operation", enumOf(Set.of("chat", "completion", "embedding"))),
                m("tools_available_count", intIn(0, 10_000))));
        SPECS.put(EventType.LLM_RESPONSE, new Spec(
                m("status", STATUS, "duration_ms", DURATION),
                m("tokens_in", intIn(0, 1_000_000_000L), "tokens_out", intIn(0, 1_000_000_000L),
                        "tokens_total", intIn(0, 2_000_000_000L), "stop_reason", STOP,
                        "tool_calls_requested_count", intIn(0, 10_000), "error_category", CATEGORY, "error_code", CODE)));
        SPECS.put(EventType.TOOL_START, new Spec(m("tool_name", LABEL), m()));
        SPECS.put(EventType.TOOL_END, new Spec(
                m("tool_name", LABEL, "status", STATUS, "duration_ms", DURATION),
                m("error_category", CATEGORY, "error_code", CODE)));
        SPECS.put(EventType.ERROR, new Spec(m("category", CATEGORY), m("code", CODE, "exception_class", CLASS, "retryable", BOOL)));
        SPECS.put(EventType.RETRY, new Spec(
                m("attempt", intIn(1, 1000), "reason_category", CATEGORY), m("delay_ms", intIn(0, 3_600_000L))));
    }

    static String newId() {
        return UUID.randomUUID().toString().replace("-", "");
    }

    static String newSpanId() {
        return newId().substring(0, 16);
    }

    private static final DateTimeFormatter TS =
            DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.ROOT).withZone(ZoneOffset.UTC);

    static String isoNow(long epochMillis) {
        return TS.format(Instant.ofEpochMilli(epochMillis));
    }

    private static final Pattern ID32 = Pattern.compile("[0-9a-f]{32}");
    private static final Pattern ID16 = Pattern.compile("[0-9a-f]{16}");

    /**
     * Builds one event, or throws TelemetryException.
     *
     * Unknown fields and invalid required fields throw. An invalid optional field is
     * dropped, so one odd value does not cost the whole event.
     */
    static Event build(EventType type, String runId, String traceId, String spanId, String parentSpanId,
                       Long timestampEpochMillis, Map<String, Object> input) {
        Spec spec = SPECS.get(type);
        if (spec == null) throw new TelemetryException("unknown event type");
        if (runId == null || !ID32.matcher(runId).matches()) throw new TelemetryException("bad identifier: run_id");
        if (traceId == null || !ID32.matcher(traceId).matches()) throw new TelemetryException("bad identifier: trace_id");
        if (spanId == null || !ID16.matcher(spanId).matches()) throw new TelemetryException("bad identifier: span_id");
        if (parentSpanId != null && !ID16.matcher(parentSpanId).matches()) {
            throw new TelemetryException("bad identifier: parent_span_id");
        }

        Map<String, Object> e = new LinkedHashMap<>();
        e.put("schema_version", (long) SCHEMA_VERSION);
        e.put("event_id", newId());
        e.put("run_id", runId);
        e.put("trace_id", traceId);
        e.put("span_id", spanId);
        e.put("type", type.name());
        e.put("timestamp", isoNow(timestampEpochMillis != null ? timestampEpochMillis : System.currentTimeMillis()));
        e.put("sdk_name", SDK_NAME);
        e.put("sdk_version", SDK_VERSION);
        if (parentSpanId != null) e.put("parent_span_id", parentSpanId);

        for (String name : input.keySet()) {
            if (!spec.required().containsKey(name) && !spec.optional().containsKey(name)) {
                // Field names are code, not data, so naming them is safe.
                throw new TelemetryException("field not allowed for " + type + ": " + name);
            }
        }
        for (Map.Entry<String, Function<Object, Object>> r : spec.required().entrySet()) {
            Object v = input.get(r.getKey());
            if (v == null) throw new TelemetryException("missing required field: " + r.getKey());
            e.put(r.getKey(), r.getValue().apply(v));
        }
        for (Map.Entry<String, Function<Object, Object>> o : spec.optional().entrySet()) {
            Object v = input.get(o.getKey());
            if (v == null) continue;
            try {
                e.put(o.getKey(), o.getValue().apply(v));
            } catch (TelemetryException skip) {
                // dropped
            }
        }
        return new Event(e);
    }
}
