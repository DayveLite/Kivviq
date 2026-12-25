package dev.kivviq;

import static dev.kivviq.TestSupport.C_EMAIL;
import static dev.kivviq.TestSupport.C_EXCEPTION;
import static dev.kivviq.TestSupport.C_LABEL;
import static dev.kivviq.TestSupport.C_PROMPT;
import static dev.kivviq.TestSupport.C_RESPONSE;
import static dev.kivviq.TestSupport.C_SYSTEM;
import static dev.kivviq.TestSupport.C_TOOL_ARG;
import static dev.kivviq.TestSupport.C_TOOL_RESULT;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import dev.kivviq.TestSupport.FakeServer;
import dev.kivviq.TestSupport.LogCapture;
import dev.kivviq.TestSupport.TrapException;
import java.net.SocketTimeoutException;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

/**
 * Nothing a customer's end user said may reach Kivviq. Every test plants unique
 * canary strings in prompts, system prompts, replies, tool arguments and results,
 * exception messages and names, runs a realistic agent, and searches every byte
 * the SDK put on the wire (headers included) and every line it logged.
 */
public class PrivacyTest {
    FakeServer server;
    LogCapture log;

    @Before public void up() throws Exception { server = new FakeServer(); log = new LogCapture(); }
    @After public void down() { log.close(); server.close(); }

    void assertClean() {
        String haystack = server.raw() + "\n" + log.text();
        for (String canary : TestSupport.CANARIES) assertFalse("canary leaked: " + canary, haystack.contains(canary));
        assertFalse(haystack.contains("Jane"));
        assertFalse(haystack.contains("example.com"));
    }

    /** What a provider response object looks like: lots of content, a few counts. */
    record FakeResponse(String text, String system, String toolArgsJson, int promptTokens, int completionTokens, String finish) {}

    static FakeResponse providerReply() {
        return new FakeResponse(C_RESPONSE, C_SYSTEM, "{\"q\":\"" + C_TOOL_ARG + "\"}", 100, 50, "tool_calls");
    }

    String search(String prompt, String arg) {
        return "results about " + C_TOOL_RESULT + " for " + prompt + arg;
    }

    @Test public void aRealisticAgentLeaksNothing() throws Exception {
        Kivviq k = server.client();
        String answer = k.trace("support-agent", () -> {
            Run run = Kivviq.currentRun();
            FakeResponse reply = providerReply();
            run.llmCall("openai", "gpt-4o-mini").toolsAvailable(1).tokensIn(reply.promptTokens()).tokensOut(reply.completionTokens())
                    .stopReason(reply.finish()).toolCallsRequested(1).finish();
            String found = run.tool("web_search", () -> search(C_PROMPT + " " + C_EMAIL, C_TOOL_ARG));
            assertTrue(found.contains(C_TOOL_RESULT)); // the host still gets its own data back untouched
            return C_RESPONSE;
        });
        assertEquals(C_RESPONSE, answer);
        assertEquals(6, server.events().size());
        assertClean();
    }

    @Test public void failuresLeakNothingAndExceptionTextIsNeverRead() throws Exception {
        Kivviq k = server.client();
        try {
            k.trace("agent", () -> {
                Run run = Kivviq.currentRun();
                run.llmCall("openai", "gpt-4o").fail(new TrapException(C_PROMPT + C_EXCEPTION));
                run.retry(1, new TrapException(C_EXCEPTION), 10);
                run.tool("lookup", () -> { throw new TrapException(C_TOOL_ARG + C_EXCEPTION); });
                return null;
            });
            fail();
        } catch (TrapException expected) {
            // rethrown to the host untouched
        }
        assertEquals("error", server.of("AGENT_END").get(0).get("status"));
        assertTrue(server.of("ERROR").size() >= 3);
        for (Map<String, Object> e : server.of("ERROR")) assertEquals("TrapException", e.get("exception_class"));
        assertClean();
    }

    @Test public void exceptionTextCauseAndTraceAreNotReadAtRunEnd() throws Exception {
        Run run = server.client().startRun("agent");
        run.end(Run.Status.ERROR, new TrapException(C_EXCEPTION));
        assertClean();
        assertEquals("error", server.of("AGENT_END").get(0).get("status"));
    }

    @Test public void exceptionsWithMessagesAndCausesLeakNothing() throws Exception {
        Exception inner = new SocketTimeoutException(C_EXCEPTION);
        Exception outer = new IllegalStateException(C_PROMPT + " " + C_EMAIL, inner);
        Run run = server.client().startRun("agent");
        try {
            run.tool("t", () -> { throw outer; });
        } catch (IllegalStateException expected) { }
        run.llmCall("anthropic", "claude-sonnet-5-5").fail(new RuntimeException(C_RESPONSE, inner));
        run.retry(1, inner, 5);
        run.end(Run.Status.ERROR, outer);
        assertClean();
    }

    @Test public void privateLabelsAreReplacedEverywhere() throws Exception {
        Run run = server.client(C_LABEL).startRun(C_LABEL);
        run.tool(C_EMAIL, () -> null);
        run.tool(C_PROMPT + " " + C_TOOL_ARG, () -> null);
        run.llmCall(C_LABEL, C_LABEL).operation(null).stopReason(C_RESPONSE).finish();
        run.llmCall(C_EMAIL, "ok-model").stopReason(C_SYSTEM).finish();
        run.end(Run.Status.ERROR, new TrapException(C_EXCEPTION));
        assertClean();
        for (Map<String, Object> e : server.of("TOOL_START")) assertEquals("unknown", e.get("tool_name"));
        assertEquals("unknown", server.of("AGENT_START").get(0).get("agent_name"));
        assertFalse(server.of("AGENT_START").get(0).containsKey("environment"));
        assertEquals("other", server.of("LLM_RESPONSE").get(0).get("stop_reason"));
    }

    @Test public void looksPrivateNamesAreReplaced() throws Exception {
        Run run = server.client().startRun("sk-proj-abcdefghijklmnopqrstuv");
        run.tool("call_08012345678", () -> null);
        run.tool("eyJhbGciOiJIUzI1NiJ9.abcdefghij", () -> null);
        run.tool("550e8400-e29b-41d4-a716-446655440000", () -> null);
        run.tool("a".repeat(40), () -> null);
        run.end();
        assertEquals("unknown", server.of("AGENT_START").get(0).get("agent_name"));
        for (Map<String, Object> e : server.of("TOOL_START")) assertEquals("unknown", e.get("tool_name"));
        String raw = server.raw();
        assertFalse(raw.contains("08012345678"));
        assertFalse(raw.contains("550e8400"));
        assertFalse(raw.contains("sk-proj"));
    }

    @Test public void theApiKeyIsOnlyEverSentInTheAuthorizationHeader() throws Exception {
        Run run = server.client().startRun("agent");
        run.end();
        assertFalse(server.requests.get(0).text().contains("kvq_test"));
        assertFalse(log.text().contains("kvq_test"));
    }

    @Test public void failedSendsLogNothingPrivate() throws Exception {
        server.behaviour = i -> 500;
        Run run = server.client().startRun(C_LABEL);
        try {
            run.tool(C_EMAIL, () -> { throw new IllegalStateException(C_EXCEPTION); });
        } catch (IllegalStateException expected) { }
        assertFalse(run.end(Run.Status.ERROR, new IllegalStateException(C_EXCEPTION)));
        assertEquals(2, server.requests.size()); // sent, retried once, failed
        assertTrue(log.text().contains("HTTP status") && log.text().contains("500"));
        assertClean();
    }

    @Test public void theBytesOnTheWireAreOnlySafeKindsOfValue() throws Exception {
        Run run = server.client().startRun(C_LABEL);
        run.tool("search", () -> C_TOOL_RESULT);
        run.llmCall("openai", "gpt-4o").tokensIn(1).stopReason(C_RESPONSE).finish();
        run.llmCall("openai", "gpt-4o").fail(new TrapException(C_EXCEPTION));
        run.retry(1, new SocketTimeoutException(C_EXCEPTION));
        run.end(Run.Status.ERROR, new TrapException(C_EXCEPTION));
        Pattern safe = Pattern.compile("[A-Za-z0-9_.:/\\-]{1,64}|\\d{4}-\\d{2}-\\d{2}T[\\d:.]+Z");
        List<Map<String, Object>> events = server.events();
        assertTrue(events.size() > 8);
        for (Map<String, Object> e : events) {
            for (Map.Entry<String, Object> f : e.entrySet()) {
                if (f.getValue() instanceof String s) assertTrue(f.getKey() + "=" + s, safe.matcher(s).matches());
                else assertTrue(f.getKey(), f.getValue() instanceof Long || f.getValue() instanceof Boolean);
            }
        }
        assertClean();
    }

    @Test public void aTelemetryFailureNeverLeaksOrThrows() throws Exception {
        // an unreachable backend: the log line names the failure class, never the content
        Kivviq dead = Kivviq.builder().apiKey("kvq_x").backendUrl("http://127.0.0.1:1")
                .retryDelay(java.time.Duration.ofMillis(1)).build();
        Run run = dead.startRun(C_LABEL);
        run.tool(C_EMAIL, () -> C_TOOL_RESULT);
        run.end(Run.Status.ERROR, new TrapException(C_EXCEPTION));
        assertClean();
    }
}
