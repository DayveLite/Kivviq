package dev.kivviq;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import dev.kivviq.Sanitizer.Context;
import dev.kivviq.Sanitizer.ErrorInfo;
import java.net.ConnectException;
import java.net.SocketException;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.net.http.HttpConnectTimeoutException;
import java.net.http.HttpTimeoutException;
import java.util.concurrent.TimeoutException;
import org.junit.Test;

public class SanitizerTest {
    @Test public void plainLabelsPass() {
        for (String v : new String[] {"support-agent", "web_search", "gpt-4o-mini-2024-07-18", "llama3.1:8b",
                "claude-sonnet-4-5-20250929", "models/gemini-2.0-flash", "us.anthropic.claude-3-5-sonnet-20241022-v2:0",
                "A", "ab-".repeat(21) + "a"}) {
            assertTrue(v, Sanitizer.isSafeLabel(v));
        }
    }

    @Test public void privateLookingOrMalformedLabelsFail() {
        Object[] bad = {"", " ", "customer Jane Doe", "jane@example.com", "x".repeat(65), "-leading-dash", "ab-".repeat(22),
                "summary of the quarterly report", null, 123, new String[] {"a"}, "call_08012345678", "sk-proj-abcdefghijklmnop",
                "kvq_abcdefghijklmnopqrstuv", "eyJhbGciOiJIUzI1NiJ9abc", "a".repeat(32),
                "550e8400-e29b-41d4-a716-446655440000", "name\n", "name\r\n", "na\nme", "café", "١٢"};
        for (Object v : bad) assertFalse(String.valueOf(v instanceof String ? "[" + v + "]" : "non-string"), Sanitizer.isSafeLabel(v));
    }

    @Test public void cleanLabelFallsBackAndNeverLogsTheValue() {
        try (TestSupport.LogCapture log = new TestSupport.LogCapture()) {
            assertEquals("unknown", Sanitizer.cleanLabel("customer Jane Doe jane@example.com", "tool name"));
            assertEquals("unknown", Sanitizer.cleanLabel(TestSupport.C_LABEL, "agent name"));
            String text = log.text();
            assertTrue(text.contains("tool name"));
            assertFalse(text.contains("Jane"));
            assertFalse(text.contains("example.com"));
        }
    }

    @Test public void environment() {
        assertEquals("production", Sanitizer.cleanEnvironment("production"));
        assertNull(Sanitizer.cleanEnvironment(""));
        assertNull(Sanitizer.cleanEnvironment(null));
        assertNull(Sanitizer.cleanEnvironment("my secret env"));
        assertNull(Sanitizer.cleanEnvironment("x".repeat(33)));
        assertNull(Sanitizer.cleanEnvironment("env:colon"));
        assertNull(Sanitizer.cleanEnvironment("x".repeat(32))); // 32 alphanumerics look like a token
        assertEquals("ab".repeat(15), Sanitizer.cleanEnvironment("ab".repeat(15)));
    }

    @Test public void safeInt() {
        assertEquals(Long.valueOf(5), Sanitizer.safeInt(5, 10));
        assertEquals(Long.valueOf(5), Sanitizer.safeInt(5L, 10));
        assertEquals(Long.valueOf(5), Sanitizer.safeInt(5.0, 10));
        assertNull(Sanitizer.safeInt(true, 10));
        assertNull(Sanitizer.safeInt(-1, 10));
        assertNull(Sanitizer.safeInt(11, 10));
        assertNull(Sanitizer.safeInt(2.5, 10));
        assertNull(Sanitizer.safeInt("5", 10));
        assertNull(Sanitizer.safeInt(Double.NaN, 10));
        assertNull(Sanitizer.safeInt(Double.POSITIVE_INFINITY, 10));
        assertNull(Sanitizer.safeInt(null, 10));
        assertEquals(Long.valueOf(0), Sanitizer.safeInt(0, 10));
        assertEquals(Long.valueOf(10), Sanitizer.safeInt(10, 10));
        assertEquals(Long.valueOf(100), Sanitizer.safeInt(100, 599, 100));
        assertNull(Sanitizer.safeInt(99, 599, 100));
    }

    @Test public void providerNames() {
        assertEquals("azure_openai", Sanitizer.cleanProvider("azure-openai"));
        assertEquals("openai", Sanitizer.cleanProvider("OpenAI"));
        assertEquals("other", Sanitizer.cleanProvider("some customer's provider"));
        assertEquals("other", Sanitizer.cleanProvider(null));
    }

    enum FinishReason { MAX_TOKENS }

    @Test public void stopReasons() {
        String[][] cases = {{"stop", "stop"}, {"end_turn", "stop"}, {"max_tokens", "length"}, {"tool_calls", "tool_use"},
                {"STOP", "stop"}, {"SAFETY", "content_filter"}, {"guardrail_intervened", "content_filter"}, {"who knows", "other"},
                {"openai.FinishReason.STOP", "stop"}};
        for (String[] c : cases) assertEquals(c[0], c[1], Sanitizer.normalizeStopReason(c[0]));
        assertNull(Sanitizer.normalizeStopReason(null));
        assertNull(Sanitizer.normalizeStopReason(""));
        assertEquals("length", Sanitizer.normalizeStopReason(FinishReason.MAX_TOKENS));
        assertEquals("other", Sanitizer.normalizeStopReason(TestSupport.C_RESPONSE));
        // an arbitrary object is never turned into text
        assertEquals("other", Sanitizer.normalizeStopReason(new TestSupport.TrapException("x")));
    }

    // exceptions with a status or code accessor, like provider SDKs have
    static class RateLimitFailure extends RuntimeException {
        private static final long serialVersionUID = 1L;
        public int statusCode() { return 429; }
    }
    static class StatusFailure extends RuntimeException {
        private static final long serialVersionUID = 1L;
        final int s;
        StatusFailure(int s) { this.s = s; }
        public int getStatusCode() { return s; }
    }
    static class CodedFailure extends RuntimeException {
        private static final long serialVersionUID = 1L;
        final String c;
        CodedFailure(String c) { this.c = c; }
        public String code() { return c; }
    }
    static class Weird extends RuntimeException {
        private static final long serialVersionUID = 1L;
    }

    @Test public void status429IsRateLimitAndRetryable() {
        ErrorInfo info = Sanitizer.categorize(new RateLimitFailure(), Context.LLM);
        assertEquals(new ErrorInfo("rate_limit", "RateLimitFailure", "429", true), info);
    }

    @Test public void statusMapping() {
        int[][] s = {{401, 0}, {403, 0}, {408, 1}, {504, 1}, {400, 2}, {422, 2}, {500, 3}, {503, 3}};
        String[] cat = {"auth", "timeout", "validation", "provider_error"};
        for (int[] c : s) {
            ErrorInfo i = Sanitizer.categorize(new StatusFailure(c[0]), Context.LLM);
            assertEquals(cat[c[1]], i.category());
            assertEquals(String.valueOf(c[0]), i.code());
        }
        assertTrue(Sanitizer.categorize(new StatusFailure(503), Context.LLM).retryable());
        assertFalse(Sanitizer.categorize(new StatusFailure(400), Context.LLM).retryable());
        // out-of-range numbers are not statuses
        assertNull(Sanitizer.categorize(new StatusFailure(99999), Context.INTERNAL).code());
    }

    @Test public void classMapping() {
        assertEquals("timeout", Sanitizer.categorize(new SocketTimeoutException("x")).category());
        assertEquals("timeout", Sanitizer.categorize(new HttpTimeoutException("x")).category());
        assertEquals("timeout", Sanitizer.categorize(new HttpConnectTimeoutException("x")).category());
        assertEquals("timeout", Sanitizer.categorize(new TimeoutException("x")).category());
        assertEquals("network", Sanitizer.categorize(new ConnectException("x")).category());
        assertEquals("network", Sanitizer.categorize(new UnknownHostException("x")).category());
        assertEquals("network", Sanitizer.categorize(new SocketException("x")).category());
        assertEquals("validation", Sanitizer.categorize(new IllegalArgumentException("x")).category());
        assertEquals("validation", Sanitizer.categorize(new NumberFormatException("x")).category());
        assertTrue(Sanitizer.categorize(new SocketTimeoutException("x")).retryable());
        assertTrue(Sanitizer.categorize(new ConnectException("x")).retryable());
        assertFalse(Sanitizer.categorize(new IllegalArgumentException("x")).retryable());
    }

    @Test public void genericBucketDependsOnContext() {
        assertEquals("provider_error", Sanitizer.categorize(new Weird(), Context.LLM).category());
        assertEquals("tool_error", Sanitizer.categorize(new Weird(), Context.TOOL).category());
        assertEquals("unknown", Sanitizer.categorize(new Weird(), Context.INTERNAL).category());
    }

    @Test public void illegalArgumentInAToolIsAToolError() {
        assertEquals("tool_error", Sanitizer.categorize(new IllegalArgumentException("x"), Context.TOOL).category());
        // ...but a real HTTP 400 stays a validation error
        assertEquals("validation", Sanitizer.categorize(new StatusFailure(400), Context.TOOL).category());
    }

    @Test public void providerCodesMustBeOnTheFixedList() {
        assertEquals("rate_limit_exceeded", Sanitizer.categorize(new CodedFailure("rate_limit_exceeded")).code());
        assertEquals("ThrottlingException", Sanitizer.categorize(new CodedFailure("ThrottlingException")).code());
        assertNull(Sanitizer.categorize(new CodedFailure(TestSupport.C_EXCEPTION)).code());
        assertNull(Sanitizer.categorize(new CodedFailure("free text here")).code());
    }

    @Test public void classNamesMustBePlainIdentifiers() {
        assertEquals("Exception", Sanitizer.categorize(new RuntimeException() { private static final long serialVersionUID = 1L; }).exceptionClass());
        assertEquals("Weird", Sanitizer.categorize(new Weird()).exceptionClass());
        class A1234567890123456789012345678901234567890 extends RuntimeException {
            private static final long serialVersionUID = 1L;
        }
        // 32+ alphanumerics look like a token, so the class name is not recorded
        assertEquals("Exception", Sanitizer.categorize(new A1234567890123456789012345678901234567890()).exceptionClass());
    }

    @Test public void textCauseAndTraceAreNeverRead() {
        // every accessor on this exception throws AssertionError if it is called
        TestSupport.TrapException trap = new TestSupport.TrapException(TestSupport.C_EXCEPTION);
        for (Context c : Context.values()) {
            ErrorInfo i = Sanitizer.categorize(trap, c);
            assertFalse(i.toString().contains("CANARY"));
            assertEquals("TrapException", i.exceptionClass());
        }
    }

    @Test public void messageNeverReachesTheResult() {
        Exception e = new SocketTimeoutException(TestSupport.C_EXCEPTION + " " + TestSupport.C_EMAIL);
        ErrorInfo i = Sanitizer.categorize(e);
        assertFalse(i.toString().contains("CANARY"));
        assertFalse(i.toString().contains("example.com"));
    }
}
