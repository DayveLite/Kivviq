package dev.kivviq;

import static dev.kivviq.TestSupport.str;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import dev.kivviq.TestSupport.FakeServer;
import dev.kivviq.TestSupport.LogCapture;
import java.net.SocketTimeoutException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CancellationException;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

public class RunTest {
    FakeServer server;

    @Before public void up() throws Exception { server = new FakeServer(); }
    @After public void down() { server.close(); }

    static Map<String, Object> one(List<Map<String, Object>> l) {
        assertEquals(1, l.size());
        return l.get(0);
    }

    @Test public void startRunNeverTouchesTheNetwork() throws Exception {
        Kivviq k = server.client();
        Run run = k.startRun("agent");
        assertEquals(0, server.requests.size());
        assertEquals(1, run.buffered().size());
        assertEquals("AGENT_START", run.buffered().get(0).type());
        // and an unreachable backend does not make it fail or wait
        Kivviq dead = Kivviq.builder().apiKey("kvq_x").backendUrl("http://127.0.0.1:1").build();
        long t0 = System.nanoTime();
        dead.startRun("agent");
        assertTrue((System.nanoTime() - t0) / 1_000_000 < 500);
    }

    @Test public void nothingIsSentUntilTheRunEnds() throws Exception {
        Run run = server.client().startRun("agent");
        run.tool("t", () -> 1);
        assertEquals(0, server.requests.size());
        assertTrue(run.end());
        assertEquals(1, server.requests.size());
    }

    @Test public void startEventCarriesAgentAndEnvironment() throws Exception {
        Run run = server.client("staging").startRun("support-agent");
        run.end();
        Map<String, Object> s = one(server.of("AGENT_START"));
        assertEquals("support-agent", s.get("agent_name"));
        assertEquals("staging", s.get("environment"));
        assertNull(s.get("parent_span_id"));
    }

    @Test public void toolSpansNestAndModelCallsInsideAreChildren() throws Exception {
        Run run = server.client().startRun("agent");
        String result = run.tool("outer", () -> {
            run.llmCall("openai", "gpt-4o").tokensIn(10).tokensOut(5).stopReason("stop").finish();
            run.tool("inner", () -> {
                run.retry(1, new SocketTimeoutException(), 100);
                return null;
            });
            return "ok";
        });
        assertEquals("ok", result);
        run.llmCall("openai", "gpt-4o").finish(); // after the tool: back under the root
        run.end();

        String root = str(one(server.of("AGENT_START")), "span_id");
        Map<String, Map<String, Object>> tools = new java.util.HashMap<>();
        for (Map<String, Object> e : server.of("TOOL_START")) tools.put(str(e, "tool_name"), e);
        Map<String, Object> outer = tools.get("outer");
        Map<String, Object> inner = tools.get("inner");
        assertEquals(root, outer.get("parent_span_id"));
        assertEquals(outer.get("span_id"), inner.get("parent_span_id"));

        List<Map<String, Object>> llms = server.of("LLM_REQUEST");
        assertEquals(2, llms.size());
        Map<String, Object> first = llms.stream().filter(e -> outer.get("span_id").equals(e.get("parent_span_id"))).findFirst().orElseThrow();
        assertNotEquals(first.get("span_id"), outer.get("span_id"));
        assertTrue(llms.stream().anyMatch(e -> root.equals(e.get("parent_span_id"))));

        // the retry happened inside "inner"
        assertEquals(inner.get("span_id"), one(server.of("RETRY")).get("span_id"));
        // TOOL_START and TOOL_END share a span
        assertEquals(2, server.of("TOOL_END").size());
        for (Map<String, Object> end : server.of("TOOL_END")) {
            assertEquals(tools.get(str(end, "tool_name")).get("span_id"), end.get("span_id"));
            assertEquals("success", end.get("status"));
        }
    }

    @Test public void llmRequestAndResponseShareASpanAndRecordCounts() throws Exception {
        Run run = server.client().startRun("agent");
        run.llmCall("OpenAI", "gpt-4o").operation(Run.Operation.EMBEDDING).toolsAvailable(3).tokensIn(11).tokensOut(7)
                .stopReason("tool_calls").toolCallsRequested(2).finish();
        run.end();
        Map<String, Object> req = one(server.of("LLM_REQUEST"));
        Map<String, Object> res = one(server.of("LLM_RESPONSE"));
        assertEquals(req.get("span_id"), res.get("span_id"));
        assertEquals("openai", req.get("provider"));
        assertEquals("embedding", req.get("operation"));
        assertEquals(3L, req.get("tools_available_count"));
        assertEquals(11L, res.get("tokens_in"));
        assertEquals(7L, res.get("tokens_out"));
        assertEquals(18L, res.get("tokens_total"));
        assertEquals("tool_use", res.get("stop_reason"));
        assertEquals(2L, res.get("tool_calls_requested_count"));
        assertEquals("success", res.get("status"));
    }

    @Test public void aModelCallIsRecordedOnce() throws Exception {
        Run run = server.client().startRun("agent");
        Run.LlmCall call = run.llmCall("openai", "m");
        call.finish();
        call.finish();
        call.fail(new RuntimeException());
        run.end();
        assertEquals(1, server.of("LLM_REQUEST").size());
    }

    @Test public void invalidNamesBecomeUnknown() throws Exception {
        try (LogCapture log = new LogCapture()) {
            Run run = server.client().startRun(TestSupport.C_LABEL);
            run.tool(TestSupport.C_EMAIL, () -> null);
            run.llmCall("x", TestSupport.C_LABEL).finish();
            run.end();
        }
        assertEquals("unknown", one(server.of("AGENT_START")).get("agent_name"));
        assertEquals("unknown", one(server.of("TOOL_START")).get("tool_name"));
        assertEquals("unknown", one(server.of("LLM_REQUEST")).get("model"));
        assertEquals("other", one(server.of("LLM_REQUEST")).get("provider"));
    }

    @Test public void aFailingToolIsRecordedAndTheExceptionIsRethrownUnchanged() throws Exception {
        Run run = server.client().startRun("agent");
        IllegalStateException boom = new IllegalStateException(TestSupport.C_EXCEPTION);
        try {
            run.tool("flaky", () -> { throw boom; });
            fail();
        } catch (IllegalStateException e) {
            assertSame(boom, e);
        }
        run.end();
        Map<String, Object> end = one(server.of("TOOL_END"));
        assertEquals("error", end.get("status"));
        assertEquals("tool_error", end.get("error_category"));
        Map<String, Object> err = one(server.of("ERROR"));
        assertEquals("IllegalStateException", err.get("exception_class"));
        assertEquals("tool_error", err.get("category"));
        assertEquals(end.get("span_id"), err.get("span_id"));
        assertEquals(false, err.get("retryable"));
    }

    @Test public void checkedExceptionsPassThroughTool() {
        Run run = server.client().startRun("agent");
        try {
            run.tool("io", () -> { throw new java.io.IOException("x"); });
            fail();
        } catch (java.io.IOException expected) {
            // thrown as is
        } catch (Exception other) {
            fail();
        }
    }

    @Test public void runnableToolRunsAndRecords() {
        Run run = server.client().startRun("agent");
        int[] n = {0};
        run.tool("t", () -> { n[0]++; });
        assertEquals(1, n[0]);
        assertEquals(2, run.buffered().size() - 1);
        try {
            run.tool("t", (Runnable) () -> { throw new IllegalArgumentException(); });
            fail();
        } catch (IllegalArgumentException expected) { }
    }

    @Test public void failedModelCallRecordsCategoryAndErrorEvent() throws Exception {
        Run run = server.client().startRun("agent");
        run.llmCall("anthropic", "claude-sonnet-5-5").fail(new SocketTimeoutException(TestSupport.C_RESPONSE));
        run.end(Run.Status.SUCCESS, null);
        Map<String, Object> res = one(server.of("LLM_RESPONSE"));
        assertEquals("error", res.get("status"));
        assertEquals("timeout", res.get("error_category"));
        Map<String, Object> err = one(server.of("ERROR"));
        assertEquals("timeout", err.get("category"));
        assertEquals("SocketTimeoutException", err.get("exception_class"));
        assertEquals(true, err.get("retryable"));
        assertEquals(res.get("span_id"), err.get("span_id"));
    }

    @Test public void retryRecordsAttemptCategoryAndDelay() throws Exception {
        Run run = server.client().startRun("agent");
        assertTrue(run.retry(1, new java.net.http.HttpTimeoutException("x"), 250));
        assertTrue(run.retry(2));
        assertTrue(run.retry(3, new java.net.ConnectException()));
        assertFalse(run.retry(0)); // attempts start at 1: dropped, not thrown
        run.end();
        List<Map<String, Object>> r = server.of("RETRY");
        assertEquals(3, r.size());
        assertEquals(1L, r.get(0).get("attempt"));
        assertEquals("timeout", r.get(0).get("reason_category"));
        assertEquals(250L, r.get(0).get("delay_ms"));
        assertEquals("unknown", r.get(1).get("reason_category"));
        assertNull(r.get(1).get("delay_ms"));
        assertEquals("network", r.get(2).get("reason_category"));
        assertEquals(str(one(server.of("AGENT_START")), "span_id"), r.get(0).get("span_id"));
    }

    @Test public void endWithErrorRecordsErrorEventAndStatus() throws Exception {
        Run run = server.client().startRun("agent");
        run.end(Run.Status.ERROR, new java.net.ConnectException(TestSupport.C_EXCEPTION));
        Map<String, Object> end = one(server.of("AGENT_END"));
        assertEquals("error", end.get("status"));
        assertEquals("network", end.get("error_category"));
        assertEquals("ConnectException", one(server.of("ERROR")).get("exception_class"));
        assertEquals(end.get("span_id"), one(server.of("AGENT_START")).get("span_id"));
    }

    @Test public void endWithErrorButNoExceptionUsesTheFirstRecordedCategory() throws Exception {
        Run run = server.client().startRun("agent");
        run.llmCall("openai", "m").fail(new java.net.ConnectException());
        run.llmCall("openai", "m").fail(new SocketTimeoutException());
        run.end(Run.Status.ERROR, null);
        assertEquals("network", one(server.of("AGENT_END")).get("error_category"));
        Run bare = server.client().startRun("agent");
        bare.end(Run.Status.ERROR, null);
        List<Map<String, Object>> ends = server.of("AGENT_END");
        assertEquals("unknown", ends.get(1).get("error_category"));
    }

    @Test public void cancelledAndSuccessRunsRecordTheirStatus() throws Exception {
        server.client().startRun("a").end(Run.Status.CANCELLED, null);
        server.client().startRun("b").end(Run.Status.SUCCESS, new RuntimeException("ignored: success wins"));
        List<Map<String, Object>> ends = server.of("AGENT_END");
        assertEquals("cancelled", ends.get(0).get("status"));
        assertNull(ends.get(0).get("error_category"));
        assertEquals("success", ends.get(1).get("status"));
        assertTrue(server.of("ERROR").isEmpty());
        assertNull(ends.get(1).get("error_category"));
    }

    @Test public void cancelledWithAnExceptionRecordsIt() throws Exception {
        server.client().startRun("a").end(Run.Status.CANCELLED, new CancellationException(TestSupport.C_EXCEPTION));
        assertEquals("CancellationException", one(server.of("ERROR")).get("exception_class"));
    }

    @Test public void doubleEndIsGuarded() throws Exception {
        try (LogCapture log = new LogCapture()) {
            Run run = server.client().startRun("agent");
            assertTrue(run.end());
            assertFalse(run.end(Run.Status.ERROR, new RuntimeException()));
            assertFalse(run.end());
            assertTrue(log.text().contains("already been ended"));
        }
        assertEquals(1, server.of("AGENT_END").size());
        assertEquals(1, server.requests.size());
        assertTrue(server.of("ERROR").isEmpty());
    }

    @Test public void nothingIsRecordedAfterTheRunEnds() throws Exception {
        Run run = server.client().startRun("agent");
        run.end();
        run.tool("late", () -> 1);
        run.llmCall("openai", "m").finish();
        assertFalse(run.retry(1));
        run.flush();
        assertEquals(1, server.requests.size());
        assertTrue(server.of("TOOL_START").isEmpty());
        assertTrue(server.of("LLM_REQUEST").isEmpty());
    }

    @Test public void closeEndsAnOpenRunOnceAndNeverWarns() throws Exception {
        try (LogCapture log = new LogCapture()) {
            try (Run run = server.client().startRun("agent")) {
                run.tool("t", () -> 1);
            }
            assertEquals("success", one(server.of("AGENT_END")).get("status"));
            Run ended = server.client().startRun("agent");
            ended.end(Run.Status.ERROR, null);
            ended.close();
            assertFalse(log.text().contains("already been ended"));
        }
        assertEquals(2, server.of("AGENT_END").size());
    }

    @Test public void traceEndsTheRunAndRethrows() throws Exception {
        Kivviq k = server.client();
        assertEquals("v", k.trace("agent", () -> {
            assertTrue(Kivviq.currentRun() != null);
            return "v";
        }));
        assertNull(Kivviq.currentRun());
        IllegalStateException boom = new IllegalStateException(TestSupport.C_EXCEPTION);
        try {
            k.trace("agent", () -> { throw boom; });
            fail();
        } catch (IllegalStateException e) {
            assertSame(boom, e);
        }
        try {
            k.trace("agent", (Runnable) () -> { throw new CancellationException(); });
            fail();
        } catch (CancellationException expected) { }
        try {
            k.trace("agent", () -> { throw new InterruptedException(); });
            fail();
        } catch (InterruptedException expected) { }
        List<Map<String, Object>> ends = server.of("AGENT_END");
        assertEquals(4, ends.size());
        assertEquals("success", ends.get(0).get("status"));
        assertEquals("error", ends.get(1).get("status"));
        assertEquals("cancelled", ends.get(2).get("status"));
        assertEquals("cancelled", ends.get(3).get("status"));
        assertNull(Kivviq.currentRun());
    }

    @Test public void spanNestingDoesNotLeakAcrossThreads() throws Exception {
        Run run = server.client().startRun("agent");
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            CountDownLatch inTool = new CountDownLatch(1);
            CountDownLatch done = new CountDownLatch(1);
            Future<?> a = pool.submit(() -> {
                run.tool("on-thread-a", () -> { inTool.countDown(); done.await(); return null; });
                return null;
            });
            inTool.await();
            pool.submit(() -> run.llmCall("openai", "m").finish()).get();
            done.countDown();
            a.get();
        } finally {
            pool.shutdown();
        }
        run.end();
        assertEquals(str(one(server.of("AGENT_START")), "span_id"), one(server.of("LLM_REQUEST")).get("parent_span_id"));
    }

    @Test public void aRunOnTheSameThreadDoesNotAdoptAnotherRunsSpan() throws Exception {
        Run a = server.client().startRun("a");
        Run b = server.client().startRun("b");
        a.tool("outer", () -> { b.llmCall("openai", "m").finish(); return null; });
        a.end();
        b.end();
        List<Map<String, Object>> req = server.of("LLM_REQUEST");
        String bRoot = null;
        for (Map<String, Object> s : server.of("AGENT_START")) if ("b".equals(s.get("agent_name"))) bRoot = str(s, "span_id");
        assertEquals(bRoot, req.get(0).get("parent_span_id"));
    }

    @Test public void concurrentUseIsSafe() throws Exception {
        Run run = server.client().startRun("agent");
        int threads = 8, each = 150;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        List<Future<?>> fs = new ArrayList<>();
        for (int t = 0; t < threads; t++) {
            fs.add(pool.submit(() -> {
                for (int i = 0; i < each; i++) {
                    run.tool("work", () -> { run.llmCall("openai", "m").tokensIn(1).finish(); return null; });
                    run.retry(1);
                }
                return null;
            }));
        }
        for (Future<?> f : fs) f.get();
        pool.shutdown();
        assertTrue(run.end());
        List<Map<String, Object>> all = server.events();
        // 1 start + 1 end + per iteration: 2 tool + 2 llm + 1 retry
        assertEquals(2 + threads * each * 5, all.size());
        Set<Object> ids = new HashSet<>();
        for (Map<String, Object> e : all) ids.add(e.get("event_id"));
        assertEquals(all.size(), ids.size());
        for (Map<String, Object> e : all) assertEquals(run.runId(), e.get("run_id"));
        // every LLM call inside a tool is a child of a tool span from its own thread
        Set<Object> toolSpans = new HashSet<>();
        for (Map<String, Object> e : server.of("TOOL_START")) toolSpans.add(e.get("span_id"));
        for (Map<String, Object> e : server.of("LLM_REQUEST")) assertTrue(toolSpans.contains(e.get("parent_span_id")));
        for (TestSupport.Req r : new ArrayList<>(server.requests)) assertTrue(r.events().size() <= 100);
    }

}
