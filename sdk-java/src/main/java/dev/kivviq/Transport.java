package dev.kivviq;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.logging.Level;

/**
 * Sends telemetry batches. It never throws and never logs a body, a response body
 * or an exception message: only the HTTP status or the exception's class name.
 */
final class Transport {
    static final String PATH = "/api/v1/telemetry/batch";

    private final String apiKey;
    private final String base;
    private final HttpClient http;
    private final Duration timeout;
    private final Duration retryDelay;

    Transport(String apiKey, String backendUrl, Duration timeout, Duration retryDelay) {
        this.apiKey = apiKey;
        this.base = backendUrl.replaceAll("/+$", "");
        this.timeout = timeout;
        this.retryDelay = retryDelay;
        this.http = HttpClient.newBuilder().connectTimeout(timeout).build();
    }

    /**
     * Posts one batch. Batches carry event ids, so the server ignores repeats and a
     * single retry after a network error, 429 or 5xx is safe. Returns true on 2xx.
     */
    boolean post(String body) {
        for (int attempt = 0; attempt < 2; attempt++) {
            boolean retryable;
            try {
                HttpRequest req = HttpRequest.newBuilder(URI.create(base + PATH))
                        .timeout(timeout)
                        .header("Content-Type", "application/json")
                        .header("Authorization", "Bearer " + apiKey)
                        .header("X-Kivviq-SDK-Version", Event.SDK_VERSION)
                        .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8))
                        .build();
                HttpResponse<Void> res = http.send(req, HttpResponse.BodyHandlers.discarding());
                int status = res.statusCode();
                if (status >= 200 && status < 300) return true;
                Sanitizer.LOG.log(Level.WARNING, "Kivviq: telemetry POST failed with HTTP status {0}.", status);
                retryable = status == 429 || (status >= 500 && status <= 599);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return false;
            } catch (java.io.IOException e) {
                Sanitizer.LOG.log(Level.WARNING, "Kivviq: telemetry POST network failure: {0}", e.getClass().getSimpleName());
                retryable = true;
            } catch (Exception e) {
                Sanitizer.LOG.log(Level.WARNING, "Kivviq: telemetry POST unexpected failure: {0}", e.getClass().getSimpleName());
                retryable = false;
            }
            if (!retryable || attempt == 1) return false;
            try {
                Thread.sleep(retryDelay.toMillis());
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return false;
            }
        }
        return false;
    }
}
