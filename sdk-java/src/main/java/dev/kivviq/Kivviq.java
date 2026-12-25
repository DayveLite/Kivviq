package dev.kivviq;

import java.time.Duration;
import java.util.concurrent.Callable;
import java.util.concurrent.CancellationException;

/**
 * Records what your AI agent did, step by step, as operational metadata only.
 *
 * Kivviq never records prompts, model responses, tool arguments or results,
 * exception messages or any other content. Telemetry never breaks your program:
 * if the backend is down your code runs normally.
 */
public final class Kivviq {
    static final String DEFAULT_BACKEND_URL = "https://kivviq.ethiodeploy.app";

    private static final ThreadLocal<Run> CURRENT = new ThreadLocal<>();

    private final Transport transport;
    private final String environment;

    private Kivviq(Transport transport, String environment) {
        this.transport = transport;
        this.environment = environment;
    }

    /** Reads KIVVIQ_API_KEY, KIVVIQ_BACKEND_URL and KIVVIQ_ENVIRONMENT from the environment. */
    public static Kivviq fromEnv() {
        return builder().build();
    }

    public static Builder builder() {
        return new Builder();
    }

    public static final class Builder {
        private String apiKey = System.getenv("KIVVIQ_API_KEY");
        private String backendUrl = System.getenv("KIVVIQ_BACKEND_URL");
        private String environment = System.getenv("KIVVIQ_ENVIRONMENT");
        private Duration timeout = Duration.ofSeconds(5);
        private Duration retryDelay = Duration.ofMillis(500);

        public Builder apiKey(String v) { this.apiKey = v; return this; }
        public Builder backendUrl(String v) { this.backendUrl = v; return this; }
        /** A plain label such as "production". Anything else is ignored. */
        public Builder environment(String v) { this.environment = v; return this; }
        public Builder timeout(Duration v) { this.timeout = v; return this; }

        Builder retryDelay(Duration v) { this.retryDelay = v; return this; }

        public Kivviq build() {
            if (apiKey == null || apiKey.isBlank()) {
                throw new IllegalArgumentException("Kivviq: apiKey is required (or set KIVVIQ_API_KEY)");
            }
            String key = apiKey.strip();
            if (!key.chars().allMatch(c -> c >= 0x21 && c <= 0x7e)) {
                throw new IllegalArgumentException("Kivviq: apiKey contains characters that cannot be sent in an HTTP header");
            }
            String url = (backendUrl == null || backendUrl.isBlank()) ? DEFAULT_BACKEND_URL : backendUrl;
            String env = (environment == null || environment.isEmpty()) ? null : environment;
            return new Kivviq(new Transport(key, url, timeout, retryDelay), env);
        }
    }

    /** The run started by trace() on the current thread, or null. */
    public static Run currentRun() {
        return CURRENT.get();
    }

    /**
     * Starts a run. Nothing is sent until the run ends or fills its buffer, so this
     * never waits on the network and never fails because Kivviq is unreachable.
     *
     * @param agentName a plain label such as "support-agent" (letters, digits, _ . : / -,
     *                  up to 64 characters); anything else is recorded as "unknown"
     */
    public Run startRun(String agentName) {
        return new Run(transport, agentName, environment);
    }

    /**
     * Runs the task as one traced run. Exceptions are rethrown unchanged; the run
     * records only their category and class name. Interruption and cancellation end
     * the run as CANCELLED.
     */
    public <T> T trace(String agentName, Callable<T> task) throws Exception {
        Run run = startRun(agentName);
        Run previous = CURRENT.get();
        CURRENT.set(run);
        try {
            T out = task.call();
            run.end(Run.Status.SUCCESS, null);
            return out;
        } catch (Throwable t) {
            if (t instanceof InterruptedException || t instanceof CancellationException) {
                run.end(Run.Status.CANCELLED, null);
            } else {
                run.end(Run.Status.ERROR, t);
            }
            throw t;
        } finally {
            if (previous == null) CURRENT.remove(); else CURRENT.set(previous);
        }
    }

    /** Variant for tasks that return nothing. */
    public void trace(String agentName, Runnable task) {
        try {
            trace(agentName, () -> { task.run(); return null; });
        } catch (RuntimeException | Error e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalStateException("unreachable"); // Runnable cannot throw checked exceptions
        }
    }
}
