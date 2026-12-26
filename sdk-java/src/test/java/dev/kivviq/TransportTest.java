package dev.kivviq;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import dev.kivviq.TestSupport.FakeServer;
import dev.kivviq.TestSupport.LogCapture;
import dev.kivviq.TestSupport.Req;
import java.time.Duration;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

public class TransportTest {
    FakeServer server;

    @Before public void up() throws Exception { server = new FakeServer(); }
    @After public void down() { server.close(); }

    @Test public void requestShape() throws Exception {
        Run run = server.client().startRun("agent");
        assertTrue(run.end());
        assertEquals(1, server.requests.size());
        Req r = server.requests.get(0);
        assertEquals("/api/v1/telemetry/batch", r.path());
        assertEquals("Bearer kvq_test", r.authorization());
        assertEquals("application/json", r.contentType());
        Map<?, ?> body = (Map<?, ?>) TestSupport.parse(r.text());
        assertEquals(Set.of("schema_version", "events"), body.keySet());
        assertEquals(1L, body.get("schema_version"));
        assertEquals(2, r.events().size());
    }

    @Test public void trailingSlashOnTheBackendUrlIsFine() throws Exception {
        Kivviq k = Kivviq.builder().apiKey("kvq_test").backendUrl(server.url() + "///").build();
        assertTrue(k.startRun("a").end());
        assertEquals("/api/v1/telemetry/batch", server.requests.get(0).path());
    }

    @Test public void flushesAtFiftyEventsAndChunksNeverExceedOneHundred() throws Exception {
        Run run = server.client().startRun("agent");
        for (int i = 0; i < 24; i++) run.tool("t", () -> 1); // 1 + 48 events: not yet
        assertEquals(0, server.requests.size());
        run.tool("t", () -> 1);                              // the 50th event triggers a send
        assertEquals(1, server.requests.size());
        assertEquals(50, server.requests.get(0).events().size());
        for (int i = 0; i < 100; i++) run.tool("t", () -> 1);
        run.end();
        int total = 0;
        for (Req r : server.requests) {
            int n = r.events().size();
            assertTrue(n >= 1 && n <= 100);
            total += n;
        }
        assertEquals(1 + 125 * 2 + 1, total);
        Set<Object> ids = new HashSet<>();
        for (Map<String, Object> e : server.events()) ids.add(e.get("event_id"));
        assertEquals(total, ids.size());
    }

    @Test public void aBigBacklogIsSplitIntoChunksOfAtMostOneHundred() throws Exception {
        Run run = server.client().startRun("agent");
        run.flushAtEvents = 10_000; // keep everything buffered until the end
        for (int i = 0; i < 250; i++) run.retry(1);
        assertEquals(0, server.requests.size());
        assertTrue(run.end());
        assertEquals(3, server.requests.size());
        assertEquals(100, server.requests.get(0).events().size());
        assertEquals(100, server.requests.get(1).events().size());
        assertEquals(52, server.requests.get(2).events().size());
    }

    @Test public void bodiesStayUnderSixtyFourKilobytes() throws Exception {
        Run run = server.client().startRun("agent");
        // with a tiny limit the same code path that protects the real 64 KB limit has to split the batch
        run.maxBodyBytes = 3000;
        for (int i = 0; i < 40; i++) run.retry(1);
        run.end();
        assertTrue(server.requests.size() > 3);
        int total = 0;
        for (Req r : server.requests) {
            assertTrue(r.body().length <= 3000);
            total += r.events().size();
        }
        assertEquals(42, total);
        // the real limit is under 64 KB and a hundred typical events fit well inside it
        assertTrue(Run.MAX_BODY_BYTES < 64 * 1024);
        Run big = server.client().startRun("a".repeat(64));
        for (int i = 0; i < 60; i++) big.tool("t".repeat(64), () -> 1);
        server.requests.clear();
        big.end();
        for (Req r : server.requests) assertTrue(r.body().length < 64 * 1024);
    }

    @Test public void retriesOnceWithTheSameBodyOnA5xx() throws Exception {
        server.behaviour = i -> i == 0 ? 503 : 200;
        Run run = server.client().startRun("agent");
        assertTrue(run.end());
        assertEquals(2, server.requests.size());
        assertEquals(server.requests.get(0).text(), server.requests.get(1).text());
    }

    @Test public void retriesOnceOnANetworkError() throws Exception {
        server.behaviour = i -> i == 0 ? -1 : 200;
        Run run = server.client().startRun("agent");
        assertTrue(run.end());
        assertEquals(2, server.requests.size());
        assertEquals(server.requests.get(0).text(), server.requests.get(1).text());
    }

    @Test public void givesUpAfterOneRetry() throws Exception {
        server.behaviour = i -> 500;
        Run run = server.client().startRun("agent");
        assertFalse(run.end());
        assertEquals(2, server.requests.size());
    }

    @Test public void clientErrorsAreNotRetried() throws Exception {
        server.behaviour = i -> 422;
        assertFalse(server.client().startRun("agent").end());
        assertEquals(1, server.requests.size());
        server.requests.clear();
        server.behaviour = i -> 401;
        assertFalse(server.client().startRun("agent").end());
        assertEquals(1, server.requests.size());
    }

    @Test public void failuresAreSwallowedAndHostCodeIsUnaffected() throws Exception {
        try (LogCapture log = new LogCapture()) {
            Kivviq dead = Kivviq.builder().apiKey("kvq_x").backendUrl("http://127.0.0.1:1")
                    .timeout(Duration.ofMillis(300)).retryDelay(Duration.ofMillis(1)).build();
            Run run = dead.startRun("agent");
            assertEquals("result", run.tool("t", () -> "result"));
            assertFalse(run.end());

            Kivviq badUrl = Kivviq.builder().apiKey("kvq_x").backendUrl("ht!tp://not a url").build();
            assertFalse(badUrl.startRun("agent").end());

            try {
                Kivviq.builder().apiKey("kvq_x\nInjected: header").backendUrl(server.url()).build();
                org.junit.Assert.fail("a key that cannot be an HTTP header value must be refused up front");
            } catch (IllegalArgumentException expected) {
                assertFalse(expected.getMessage().contains("Injected"));
            }
            assertEquals("v", dead.trace("agent", () -> "v"));
            try {
                dead.trace("agent", () -> { throw new IllegalStateException("host error"); });
            } catch (IllegalStateException e) {
                assertEquals("host error", e.getMessage()); // the host's own exception is untouched
            }
            assertTrue(log.text().contains("network failure") && log.text().contains("ConnectException"));
        }
    }

    @Test public void aSlowServerCannotStallTheHostForLong() throws Exception {
        server.behaviour = i -> -2;
        Kivviq k = Kivviq.builder().apiKey("kvq_x").backendUrl(server.url())
                .timeout(Duration.ofMillis(300)).retryDelay(Duration.ofMillis(1)).build();
        long t0 = System.nanoTime();
        assertFalse(k.startRun("agent").end());
        assertTrue((System.nanoTime() - t0) / 1_000_000 < 2500);
        assertEquals(2, server.requests.size());
    }

    @Test public void apiKeyIsRequired() {
        try {
            Kivviq.builder().apiKey("  ").build();
            org.junit.Assert.fail();
        } catch (IllegalArgumentException expected) {
            assertFalse(expected.getMessage().contains("kvq_"));
        }
    }
}
