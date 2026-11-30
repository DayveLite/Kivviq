package dev.kivviq;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** One traced execution. When the backend was unreachable, id() is null and every method does nothing. */
public final class Run {
    private final Kivviq client;
    private final String id;

    Run(Kivviq client, String id) {
        this.client = client;
        this.id = id;
    }

    public String id() { return id; }

    public void event(String type, String name, Map<String, Object> payload) {
        if (id == null) return;
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("type", type);
        body.put("name", name);
        body.put("payload", payload == null ? Map.of() : payload);
        client.send("POST", "/api/v1/runs/" + id + "/events", body);
    }

    public void log(String message) {
        event(Kivviq.USER_INPUT, "log", Map.of("message", message));
    }

    /** Record a model call from any provider, in the shape every Kivviq SDK uses. */
    public void llmCall(String provider, String model, String response,
                        Integer tokensIn, Integer tokensOut, long durationMs,
                        List<Map<String, Object>> messages, Throwable error) {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("provider", provider);
        p.put("model", model);
        p.put("messages", messages == null ? List.of() : messages);
        p.put("response", response);
        p.put("duration_ms", durationMs);
        if (tokensIn != null) p.put("tokens_in", tokensIn);
        if (tokensOut != null) p.put("tokens_out", tokensOut);
        if (tokensIn != null || tokensOut != null) {
            p.put("tokens_total", (tokensIn == null ? 0 : tokensIn) + (tokensOut == null ? 0 : tokensOut));
        }
        if (error != null) {
            p.put("error", Map.of("type", error.getClass().getSimpleName(), "message", String.valueOf(error.getMessage())));
        }
        event(Kivviq.LLM_CALL, provider + "/" + model, p);
    }

    public void end(String status, String errorMessage) {
        if (id == null) return;
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", status);
        if (errorMessage != null) body.put("error_message", errorMessage);
        client.send("PATCH", "/api/v1/runs/" + id, body);
    }
}
