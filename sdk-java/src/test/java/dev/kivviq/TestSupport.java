package dev.kivviq;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.IntUnaryOperator;
import java.util.logging.Handler;
import java.util.logging.Level;
import java.util.logging.LogRecord;
import java.util.logging.Logger;

/** A local HTTP server, a JSON reader and a log recorder shared by the tests. */
final class TestSupport {
    private TestSupport() {}

    // Unique private-looking strings that must never leave the application.
    static final String C_PROMPT = "CANARY-PROMPT-7f3a91";
    static final String C_SYSTEM = "CANARY-SYSTEM-2b8c44";
    static final String C_RESPONSE = "CANARY-RESPONSE-91d0e5";
    static final String C_TOOL_ARG = "CANARY-TOOLARG-5a6f12";
    static final String C_TOOL_RESULT = "CANARY-TOOLRESULT-c3e870";
    static final String C_EXCEPTION = "CANARY-EXCEPTION-48b2d9";
    static final String C_EMAIL = "jane.doe.CANARY@example.com";
    static final String C_LABEL = "CANARY customer Jane Doe";
    static final String[] CANARIES = {C_PROMPT, C_SYSTEM, C_RESPONSE, C_TOOL_ARG, C_TOOL_RESULT, C_EXCEPTION, C_EMAIL, C_LABEL,
            "CANARY"};

    record Req(String path, String authorization, String contentType, byte[] body) {
        String text() { return new String(body, StandardCharsets.UTF_8); }
        /** Everything the server saw, headers included. */
        String raw() { return path + "\n" + authorization + "\n" + contentType + "\n" + text(); }
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> events() { return (List<Map<String, Object>>) ((Map<String, Object>) parse(text())).get("events"); }
    }

    static final class FakeServer implements AutoCloseable {
        final HttpServer server;
        final List<Req> requests = Collections.synchronizedList(new ArrayList<>());
        /** request index (0-based) to HTTP status; -1 drops the connection; -2 stalls for 3 seconds. */
        volatile IntUnaryOperator behaviour = i -> 200;

        FakeServer() throws IOException {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.setExecutor(java.util.concurrent.Executors.newCachedThreadPool());
            server.createContext("/", ex -> {
                byte[] body = ex.getRequestBody().readAllBytes();
                int index;
                synchronized (requests) {
                    index = requests.size();
                    requests.add(new Req(ex.getRequestURI().getPath(), ex.getRequestHeaders().getFirst("Authorization"),
                            ex.getRequestHeaders().getFirst("Content-Type"), body));
                }
                int status = behaviour.applyAsInt(index);
                if (status == -1) { ex.close(); return; }
                if (status == -2) {
                    try { Thread.sleep(3000); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); }
                    ex.close();
                    return;
                }
                byte[] out = "{\"accepted\":1}".getBytes(StandardCharsets.UTF_8);
                ex.sendResponseHeaders(status, out.length);
                ex.getResponseBody().write(out);
                ex.close();
            });
            server.start();
        }

        String url() { return "http://127.0.0.1:" + server.getAddress().getPort(); }

        Kivviq client() { return client("production"); }

        Kivviq client(String environment) {
            return Kivviq.builder().apiKey("kvq_test").backendUrl(url()).environment(environment)
                    .timeout(Duration.ofSeconds(2)).retryDelay(Duration.ofMillis(5)).build();
        }

        List<Map<String, Object>> events() {
            List<Map<String, Object>> all = new ArrayList<>();
            synchronized (requests) { for (Req r : requests) all.addAll(r.events()); }
            return all;
        }

        List<Map<String, Object>> of(String type) {
            List<Map<String, Object>> out = new ArrayList<>();
            for (Map<String, Object> e : events()) if (type.equals(e.get("type"))) out.add(e);
            return out;
        }

        String raw() {
            StringBuilder sb = new StringBuilder();
            synchronized (requests) { for (Req r : requests) sb.append(r.raw()).append('\n'); }
            return sb.toString();
        }

        @Override public void close() { server.stop(0); }
    }

    /** Records every message the SDK logs, including parameters and thrown exceptions. */
    static final class LogCapture extends Handler implements AutoCloseable {
        private final StringBuilder text = new StringBuilder();
        private final Logger logger = Logger.getLogger("kivviq");
        private final Level oldLevel = logger.getLevel();

        LogCapture() {
            logger.setLevel(Level.ALL);
            setLevel(Level.ALL);
            logger.addHandler(this);
            Sanitizer.resetWarnings();
        }

        @Override public synchronized void publish(LogRecord r) {
            text.append(r.getLevel()).append(' ').append(r.getMessage()).append(' ');
            if (r.getParameters() != null) for (Object p : r.getParameters()) text.append(p).append(' ');
            if (r.getThrown() != null) text.append(r.getThrown()).append(' ');
            text.append('\n');
        }
        @Override public void flush() {}
        @Override public synchronized void close() {
            logger.removeHandler(this);
            logger.setLevel(oldLevel);
        }
        synchronized String text() { return text.toString(); }
    }

    /** An exception that fails the test loudly if anything reads its text, cause or trace. */
    static class TrapException extends RuntimeException {
        private static final long serialVersionUID = 1L;
        private final String secret;
        TrapException(String secret) { super("never read"); this.secret = secret; }
        @Override public String getMessage() { throw new AssertionError("getMessage() was called"); }
        @Override public String getLocalizedMessage() { throw new AssertionError("getLocalizedMessage() was called"); }
        @Override public synchronized Throwable getCause() { throw new AssertionError("getCause() was called"); }
        @Override public StackTraceElement[] getStackTrace() { throw new AssertionError("getStackTrace() was called"); }
        @Override public String toString() { throw new AssertionError("toString() was called: " + secret); }
    }

    // ── A small JSON reader (the SDK only has a writer) ──

    static Object parse(String s) {
        int[] pos = {0};
        Object v = value(s, pos);
        skip(s, pos);
        if (pos[0] != s.length()) throw new IllegalArgumentException("trailing JSON");
        return v;
    }

    private static void skip(String s, int[] p) {
        while (p[0] < s.length() && Character.isWhitespace(s.charAt(p[0]))) p[0]++;
    }

    private static Object value(String s, int[] p) {
        skip(s, p);
        char c = s.charAt(p[0]);
        if (c == '{') {
            p[0]++;
            Map<String, Object> m = new LinkedHashMap<>();
            skip(s, p);
            if (s.charAt(p[0]) == '}') { p[0]++; return m; }
            while (true) {
                skip(s, p);
                String k = (String) value(s, p);
                skip(s, p);
                if (s.charAt(p[0]++) != ':') throw new IllegalArgumentException("expected :");
                m.put(k, value(s, p));
                skip(s, p);
                char d = s.charAt(p[0]++);
                if (d == '}') return m;
                if (d != ',') throw new IllegalArgumentException("expected ,");
            }
        }
        if (c == '[') {
            p[0]++;
            List<Object> l = new ArrayList<>();
            skip(s, p);
            if (s.charAt(p[0]) == ']') { p[0]++; return l; }
            while (true) {
                l.add(value(s, p));
                skip(s, p);
                char d = s.charAt(p[0]++);
                if (d == ']') return l;
                if (d != ',') throw new IllegalArgumentException("expected ,");
            }
        }
        if (c == '"') {
            StringBuilder sb = new StringBuilder();
            p[0]++;
            while (s.charAt(p[0]) != '"') {
                char d = s.charAt(p[0]++);
                if (d == '\\') {
                    char e = s.charAt(p[0]++);
                    switch (e) {
                        case 'n' -> sb.append('\n');
                        case 't' -> sb.append('\t');
                        case 'r' -> sb.append('\r');
                        case 'u' -> { sb.append((char) Integer.parseInt(s.substring(p[0], p[0] + 4), 16)); p[0] += 4; }
                        default -> sb.append(e);
                    }
                } else sb.append(d);
            }
            p[0]++;
            return sb.toString();
        }
        if (s.startsWith("true", p[0])) { p[0] += 4; return Boolean.TRUE; }
        if (s.startsWith("false", p[0])) { p[0] += 5; return Boolean.FALSE; }
        if (s.startsWith("null", p[0])) { p[0] += 4; return null; }
        int start = p[0];
        while (p[0] < s.length() && "-+0123456789.eE".indexOf(s.charAt(p[0])) >= 0) p[0]++;
        String num = s.substring(start, p[0]);
        if (num.contains(".") || num.contains("e") || num.contains("E")) return Double.valueOf(num);
        return Long.valueOf(num);
    }

    static String str(Map<String, Object> e, String k) { return (String) e.get(k); }
}
