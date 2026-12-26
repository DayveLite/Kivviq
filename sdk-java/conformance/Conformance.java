import com.sun.net.httpserver.HttpServer;
import dev.kivviq.Kivviq;
import dev.kivviq.Run;
import java.net.InetSocketAddress;
import java.net.SocketTimeoutException;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Java side of the cross-language conformance scenario. See schemas/conformance/SCENARIO.md. */
public final class Conformance {
    static class ConformanceError extends Exception {
        ConformanceError(String message) { super(message); }
    }

    /** Stands in for a provider response: it carries content that must never come out. */
    record FakeResponse(String text, String system, long inputTokens, long outputTokens, String finish) {}

    static String quote(String s) {
        StringBuilder sb = new StringBuilder("\"");
        for (char c : s.toCharArray()) {
            if (c == '"' || c == '\\') sb.append('\\').append(c);
            else if (c < 0x20 || c > 0x7e) sb.append(String.format("\\u%04x", (int) c));
            else sb.append(c);
        }
        return sb.append('"').toString();
    }

    static Map<String, String> canaries() {
        Map<String, String> out = new HashMap<>();
        Matcher m = Pattern.compile("\"([A-Za-z_]+)\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"").matcher(System.getenv("KIVVIQ_CANARIES"));
        while (m.find()) out.put(m.group(1), m.group(2).replace("\\\"", "\"").replace("\\\\", "\\"));
        return out;
    }

    public static void main(String[] args) throws Exception {
        Map<String, String> can = canaries();
        List<String> captured = new ArrayList<>();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", ex -> {
            String body = new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            synchronized (captured) {
                captured.add("{\"path\": " + quote(ex.getRequestURI().getPath())
                        + ", \"authorization\": " + quote(String.valueOf(ex.getRequestHeaders().getFirst("Authorization")))
                        + ", \"body\": " + body.strip() + "}");
            }
            byte[] out = "{\"accepted\": 1}".getBytes(StandardCharsets.UTF_8);
            ex.getResponseHeaders().add("Content-Type", "application/json");
            ex.sendResponseHeaders(200, out.length);
            ex.getResponseBody().write(out);
            ex.close();
        });
        server.start();

        Kivviq client = Kivviq.builder()
                .apiKey("kvq_conformance")
                .backendUrl("http://127.0.0.1:" + server.getAddress().getPort())
                .environment("test")
                .build();
        // The Java API has no metadata or free-text parameter, so there is nowhere to pass canaries.
        Run run = client.startRun("conformance-agent");

        run.tool("search_tool", () -> {
            String result = can.get("tool_result"); // the tool "receives" prompt and tool_arg, returns tool_result
            FakeResponse response = new FakeResponse(can.get("response"), can.get("system"), 11, 7, "stop");
            // Only counts leave the response object.
            run.llmCall("openai", "gpt-4o").operation(Run.Operation.CHAT)
                    .tokensIn(response.inputTokens()).tokensOut(response.outputTokens())
                    .stopReason(response.finish()).finish();
            return result;
        });

        Exception err = null;
        try {
            run.tool(can.get("email"), () -> { throw new ConformanceError(can.get("exception")); });
        } catch (ConformanceError e) {
            err = e;
        }

        run.retry(1, new HttpTimeoutException(can.get("exception")), 250);
        run.llmCall("anthropic", "claude-sonnet-5-5").fail(new SocketTimeoutException(can.get("response")));
        run.end(Run.Status.ERROR, err);

        server.stop(0);
        synchronized (captured) {
            for (String line : captured) System.out.println(line);
        }
        System.out.flush();
    }
}
