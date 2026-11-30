package dev.kivviq;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/** Dependency-free tests: run with `java -cp out dev.kivviq.KivviqTest`. */
public final class KivviqTest {
    record Seen(String method, String path, String auth, String body) {}

    static int failures = 0;

    static void check(boolean ok, String msg) {
        if (!ok) { failures++; System.err.println("FAIL: " + msg); } else { System.out.println("ok: " + msg); }
    }

    static HttpServer server(List<Seen> seen) throws IOException {
        HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        s.createContext("/", ex -> {
            String body = new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            synchronized (seen) {
                seen.add(new Seen(ex.getRequestMethod(), ex.getRequestURI().getPath(),
                        ex.getRequestHeaders().getFirst("Authorization"), body));
            }
            boolean create = ex.getRequestMethod().equals("POST") && ex.getRequestURI().getPath().equals("/api/v1/runs");
            byte[] out = (create ? "{\"id\":\"run-1\"}" : "{}").getBytes(StandardCharsets.UTF_8);
            ex.getResponseHeaders().add("Content-Type", "application/json");
            ex.sendResponseHeaders(create ? 201 : 200, out.length);
            ex.getResponseBody().write(out);
            ex.close();
        });
        s.start();
        return s;
    }

    public static void main(String[] args) throws Exception {
        List<Seen> seen = new ArrayList<>();
        HttpServer srv = server(seen);
        String url = "http://127.0.0.1:" + srv.getAddress().getPort();
        Kivviq k = Kivviq.builder().apiKey("kvq_x").backendUrl(url).build();

        String out = k.trace("agent", () -> {
            Run r = Kivviq.currentRun();
            check(r != null && "run-1".equals(r.id()), "run is available inside trace");
            r.llmCall("anthropic", "m", "hi \"quoted\"\nline", 5, 2, 10, null, null);
            r.log("hello");
            return "result";
        });
        check("result".equals(out), "trace returns the task's value");
        check(seen.get(0).auth().equals("Bearer kvq_x"), "bearer auth sent");
        check(seen.get(1).body().contains("\"type\":\"LLM_CALL\"") && seen.get(1).body().contains("\"tokens_total\":7"), "LLM event normalized");
        check(seen.get(1).body().contains("\\\"quoted\\\"\\nline"), "JSON escaping correct");
        check(seen.get(2).body().contains("\"type\":\"USER_INPUT\""), "log uses an accepted event type");
        check(seen.get(seen.size() - 1).method().equals("PATCH") && seen.get(seen.size() - 1).body().contains("\"success\""), "run ended as success");

        seen.clear();
        try {
            k.trace("agent", () -> { throw new IllegalStateException("tool timed out"); });
            check(false, "exception should propagate");
        } catch (IllegalStateException e) {
            check(e.getMessage().equals("tool timed out"), "original exception re-thrown unchanged");
        }
        check(seen.get(1).body().contains("\"type\":\"ERROR\"") && seen.get(1).body().contains("tool timed out"), "error event recorded");
        check(seen.get(2).body().contains("\"error\""), "run ended as error");
        srv.stop(0);

        List<Throwable> reported = new ArrayList<>();
        Kivviq down = Kivviq.builder().apiKey("k").backendUrl("http://127.0.0.1:1").onError(reported::add).build();
        check("ok".equals(down.trace("a", () -> "ok")), "backend down never breaks the caller");
        check(!reported.isEmpty(), "failure reported to onError");

        try {
            Kivviq.builder().apiKey("").build();
            check(false, "missing key should throw");
        } catch (IllegalArgumentException e) {
            check(true, "missing key throws");
        }

        if (failures > 0) { System.err.println(failures + " failed"); System.exit(1); }
        System.out.println("ALL PASSED");
    }
}
