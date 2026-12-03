package dev.kivviq;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Records what your AI agent does, step by step.
 *
 * Telemetry never breaks your program: if the backend is down, your code runs
 * normally and the failure is passed to the onError handler.
 */
public final class Kivviq {
    public static final String LLM_CALL = "LLM_CALL";
    public static final String TOOL_CALL = "TOOL_CALL";
    public static final String USER_INPUT = "USER_INPUT";
    public static final String OUTPUT = "OUTPUT";
    public static final String ERROR = "ERROR";

    private static final Pattern ID = Pattern.compile("\"id\"\\s*:\\s*\"([^\"]+)\"");
    private static final ThreadLocal<Run> CURRENT = new ThreadLocal<>();

    private final String apiKey;
    private final String base;
    private final HttpClient http;
    private final Duration timeout;
    private final Consumer<Throwable> onError;

    private Kivviq(String apiKey, String base, Duration timeout, Consumer<Throwable> onError) {
        this.apiKey = apiKey;
        this.base = base.replaceAll("/+$", "");
        this.timeout = timeout;
        this.onError = onError;
        this.http = HttpClient.newBuilder().connectTimeout(timeout).build();
    }

    /** Reads KIVVIQ_API_KEY and KIVVIQ_BACKEND_URL from the environment. */
    public static Kivviq fromEnv() {
        return builder().build();
    }

    public static Builder builder() {
        return new Builder();
    }

    public static final class Builder {
        private String apiKey = System.getenv("KIVVIQ_API_KEY");
        private String backendUrl = System.getenv("KIVVIQ_BACKEND_URL");
        private Duration timeout = Duration.ofSeconds(5);
        private Consumer<Throwable> onError = e -> { };

        public Builder apiKey(String v) { this.apiKey = v; return this; }
        public Builder backendUrl(String v) { this.backendUrl = v; return this; }
        public Builder timeout(Duration v) { this.timeout = v; return this; }
        public Builder onError(Consumer<Throwable> v) { this.onError = v; return this; }

        public Kivviq build() {
            if (apiKey == null || apiKey.isBlank()) {
                throw new IllegalArgumentException("Kivviq: apiKey is required (or set KIVVIQ_API_KEY)");
            }
            String url = (backendUrl == null || backendUrl.isBlank()) ? "https://kivviq.ethiodeploy.app" : backendUrl;
            return new Kivviq(apiKey, url, timeout, onError);
        }
    }

    /** The run active on the current thread, or null. */
    public static Run currentRun() {
        return CURRENT.get();
    }

    public Run startRun(String name) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        String res = send("POST", "/api/v1/runs", body);
        String id = null;
        if (res != null) {
            Matcher m = ID.matcher(res);
            if (m.find()) id = m.group(1);
        }
        return new Run(this, id);
    }

    /** Runs the task as one traced run. Exceptions are recorded and re-thrown unchanged. */
    public <T> T trace(String name, Callable<T> task) throws Exception {
        Run run = startRun(name);
        Run previous = CURRENT.get();
        CURRENT.set(run);
        try {
            T out = task.call();
            run.end("success", null);
            return out;
        } catch (Throwable t) {
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("error_type", t.getClass().getSimpleName());
            p.put("message", String.valueOf(t.getMessage()));
            run.event(ERROR, "error", p);
            run.end("error", String.valueOf(t.getMessage()));
            throw t;
        } finally {
            if (previous == null) CURRENT.remove(); else CURRENT.set(previous);
        }
    }

    /** Variant for tasks that return nothing. */
    public void trace(String name, Runnable task) {
        try {
            trace(name, () -> { task.run(); return null; });
        } catch (RuntimeException | Error e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalStateException(e); // unreachable: Runnable cannot throw checked exceptions
        }
    }

    String send(String method, String path, Map<String, Object> body) {
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create(base + path))
                    .timeout(timeout)
                    .header("Content-Type", "application/json")
                    .header("Authorization", "Bearer " + apiKey)
                    .method(method, HttpRequest.BodyPublishers.ofString(Json.write(body)))
                    .build();
            HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() >= 300) throw new RuntimeException("Kivviq backend returned " + res.statusCode());
            return res.body();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            onError.accept(e);
            return null;
        } catch (Exception e) {
            onError.accept(e);
            return null;
        }
    }
}
