package dev.kivviq;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.logging.Level;

/**
 * One execution of an agent.
 *
 * A Run collects typed, metadata-only events in memory and sends them to Kivviq in
 * batches. It records when things happened, how long they took, which model and
 * tool names were involved, token counts and error categories. It never sees, and
 * has no way to record, prompts, responses, tool arguments or results.
 *
 * Telemetry must never break your code: no method here throws because of Kivviq.
 *
 * <pre>
 * Run run = kivviq.startRun("support-agent");
 * String hits = run.tool("search", () -> search(query));
 * run.end(Run.Status.SUCCESS, null);
 * </pre>
 *
 * Close() ends a run that is still open as SUCCESS, so a try-with-resources block
 * does not leak it. Call end(ERROR, exception) yourself on failure, or use
 * {@link Kivviq#trace(String, Callable)}, which does it for you.
 *
 * The "current span" that nests model calls under tool calls is tracked per thread.
 */
public final class Run implements AutoCloseable {
    /** How a run ended. */
    public enum Status { SUCCESS, ERROR, CANCELLED }

    /** What kind of model call was made. */
    public enum Operation { CHAT, COMPLETION, EMBEDDING }

    static final int FLUSH_AT_EVENTS = 50;
    static final int MAX_BATCH_EVENTS = 100;
    static final int MAX_BODY_BYTES = 64 * 1024 - 1;
    private static final String BODY_HEAD = "{\"schema_version\":1,\"events\":[";
    private static final String BODY_TAIL = "]}";

    private record Current(Run run, String spanId, Current previous) {}

    private static final ThreadLocal<Current> CURRENT = new ThreadLocal<>();

    private final Transport transport;
    private final String runId = Event.newId();
    private final String traceId = Event.newId();
    private final String rootSpanId = Event.newSpanId();
    private final long startedNanos = System.nanoTime();
    // Instance copies of the limits so tests can lower them.
    int flushAtEvents = FLUSH_AT_EVENTS;
    int maxBodyBytes = MAX_BODY_BYTES;
    private final Object lock = new Object();
    private List<Event> buffer = new ArrayList<>();
    private boolean ended;
    private String firstErrorCategory;

    Run(Transport transport, String agentName, String environment) {
        this.transport = transport;
        Map<String, Object> f = new LinkedHashMap<>();
        f.put("agent_name", Sanitizer.cleanLabel(agentName, "agent name"));
        f.put("environment", Sanitizer.cleanEnvironment(environment));
        emit(EventType.AGENT_START, rootSpanId, null, null, f);
    }

    public String runId() { return runId; }

    public boolean isEnded() {
        synchronized (lock) { return ended; }
    }

    // ── Public API ──────────────────────────────────────

    /**
     * Records a tool call. Only the tool's name, how long it took and whether it
     * threw are recorded. What went in and what came out is never seen. Model calls
     * made on this thread while the tool runs become children of the tool's span.
     * The exception is rethrown unchanged.
     */
    public <T> T tool(String name, Callable<T> body) throws Exception {
        long epoch = System.currentTimeMillis();
        long nanos = System.nanoTime();
        String span = Event.newSpanId();
        Current previous = CURRENT.get();
        Current mine = new Current(this, span, previous);
        CURRENT.set(mine);
        Throwable error = null;
        try {
            return body.call();
        } catch (Throwable t) {
            error = t;
            throw t;
        } finally {
            if (CURRENT.get() == mine) {
                if (previous == null) CURRENT.remove(); else CURRENT.set(previous);
            }
            recordTool(span, name, epoch, nanos, error);
        }
    }

    /** Same as {@link #tool(String, Callable)} for code that returns nothing. */
    public void tool(String name, Runnable body) {
        try {
            tool(name, () -> { body.run(); return null; });
        } catch (RuntimeException | Error e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalStateException("unreachable"); // Runnable cannot throw checked exceptions
        }
    }

    /** Starts recording a model call. Finish it with finish() or fail(). */
    public LlmCall llmCall(String provider, String model) {
        return new LlmCall(provider, model);
    }

    /** Records that an operation is being tried again. */
    public boolean retry(int attempt) {
        return retry(attempt, null, null);
    }

    /** Records a retry caused by an exception. Only the exception's category is recorded. */
    public boolean retry(int attempt, Throwable cause) {
        return retry(attempt, cause, null);
    }

    public boolean retry(int attempt, Throwable cause, long delayMs) {
        return retry(attempt, cause, Long.valueOf(delayMs));
    }

    private boolean retry(int attempt, Throwable cause, Long delayMs) {
        try {
            String category = cause == null ? "unknown" : Sanitizer.categorize(cause).category();
            Map<String, Object> f = new LinkedHashMap<>();
            f.put("attempt", attempt);
            f.put("reason_category", category);
            f.put("delay_ms", delayMs);
            return emit(EventType.RETRY, currentSpan(), null, null, f);
        } catch (Exception e) {
            return false;
        }
    }

    /** Ends the run as a success. */
    public boolean end() {
        return end(Status.SUCCESS, null);
    }

    /**
     * Ends the run and sends whatever is still buffered. Pass the exception that
     * caused a failure and Kivviq records its category and class name; its message
     * is never read. Returns true if Kivviq accepted everything. A second call does
     * nothing and returns false.
     */
    public boolean end(Status status, Throwable error) {
        synchronized (lock) {
            if (ended) {
                Sanitizer.LOG.log(Level.WARNING, "Kivviq: run {0} has already been ended.", runId);
                return false;
            }
            ended = true;
        }
        try {
            if (status == null) status = Status.ERROR;
            String category = null;
            if (error != null && status != Status.SUCCESS) {
                Sanitizer.ErrorInfo info = Sanitizer.categorize(error);
                category = info.category();
                emit(EventType.ERROR, rootSpanId, null, null, errorFields(info));
            } else if (status == Status.ERROR) {
                synchronized (lock) {
                    category = firstErrorCategory != null ? firstErrorCategory : "unknown";
                }
            }
            Map<String, Object> f = new LinkedHashMap<>();
            f.put("status", status.name().toLowerCase(java.util.Locale.ROOT));
            f.put("duration_ms", (System.nanoTime() - startedNanos) / 1_000_000L);
            f.put("error_category", category);
            emit(EventType.AGENT_END, rootSpanId, null, null, f);
        } catch (Exception e) {
            Sanitizer.LOG.log(Level.FINE, "Kivviq: could not end run: {0}", e.getClass().getSimpleName());
        }
        return flush();
    }

    /** Ends a run that is still open as SUCCESS. Does nothing if it already ended. */
    @Override
    public void close() {
        if (!isEnded()) end(Status.SUCCESS, null);
    }

    /** Sends buffered events now. Returns true if nothing was lost. */
    public boolean flush() {
        List<Event> pending;
        synchronized (lock) {
            pending = buffer;
            buffer = new ArrayList<>();
        }
        boolean ok = true;
        try {
            StringBuilder body = new StringBuilder(BODY_HEAD);
            int count = 0;
            int bytes = BODY_HEAD.length() + BODY_TAIL.length();
            for (Event e : pending) {
                String json = e.toJson();
                int size = json.getBytes(StandardCharsets.UTF_8).length + 1;
                if (count > 0 && (count >= MAX_BATCH_EVENTS || bytes + size > maxBodyBytes)) {
                    ok &= send(body.append(BODY_TAIL).toString());
                    body = new StringBuilder(BODY_HEAD);
                    count = 0;
                    bytes = BODY_HEAD.length() + BODY_TAIL.length();
                }
                if (count > 0) body.append(',');
                body.append(json);
                count++;
                bytes += size;
            }
            if (count > 0) ok &= send(body.append(BODY_TAIL).toString());
        } catch (Exception e) {
            Sanitizer.LOG.log(Level.FINE, "Kivviq: could not send events: {0}", e.getClass().getSimpleName());
            ok = false;
        }
        return ok;
    }

    private boolean send(String body) {
        try {
            return transport.post(body);
        } catch (Exception e) { // the transport already swallows; this is a second net
            return false;
        }
    }

    /** One model call, recorded as an LLM_REQUEST / LLM_RESPONSE pair. */
    public final class LlmCall {
        private final String provider;
        private final String model;
        private final long startedEpoch = System.currentTimeMillis();
        private final long startedNanos = System.nanoTime();
        private final AtomicBoolean done = new AtomicBoolean();
        private Operation operation = Operation.CHAT;
        private Long toolsAvailable;
        private Long tokensIn;
        private Long tokensOut;
        private String stopReason;
        private Long toolCallsRequested;

        private LlmCall(String provider, String model) {
            this.provider = provider;
            this.model = model;
        }

        public LlmCall operation(Operation v) { if (v != null) operation = v; return this; }
        public LlmCall toolsAvailable(int v) { toolsAvailable = (long) v; return this; }
        public LlmCall tokensIn(long v) { tokensIn = v; return this; }
        public LlmCall tokensOut(long v) { tokensOut = v; return this; }
        /** Any provider stop reason; it is mapped onto a fixed list and anything unknown becomes "other". */
        public LlmCall stopReason(String v) { stopReason = v; return this; }
        public LlmCall toolCallsRequested(int v) { toolCallsRequested = (long) v; return this; }

        /** Records a successful call. */
        public void finish() { record(null); }

        /** Records a failed call. Only the exception's category, class name and status code are recorded. */
        public void fail(Throwable error) { record(error == null ? new RuntimeException() : error); }

        private void record(Throwable error) {
            if (!done.compareAndSet(false, true)) return;
            try {
                String span = Event.newSpanId();
                String parent = currentSpan();
                long duration = (System.nanoTime() - startedNanos) / 1_000_000L;
                Long in = Sanitizer.safeInt(tokensIn, 1_000_000_000L);
                Long out = Sanitizer.safeInt(tokensOut, 1_000_000_000L);
                Long total = (in != null || out != null) ? Long.valueOf((in == null ? 0 : in) + (out == null ? 0 : out)) : null;

                Map<String, Object> req = new LinkedHashMap<>();
                req.put("provider", Sanitizer.cleanProvider(provider));
                req.put("model", Sanitizer.cleanLabel(model, "model name"));
                req.put("operation", operation.name().toLowerCase(java.util.Locale.ROOT));
                req.put("tools_available_count", toolsAvailable);
                emit(EventType.LLM_REQUEST, span, parent, startedEpoch, req);

                Sanitizer.ErrorInfo failure = error != null ? Sanitizer.categorize(error, Sanitizer.Context.LLM) : null;
                Map<String, Object> res = new LinkedHashMap<>();
                res.put("status", failure != null ? "error" : "success");
                res.put("duration_ms", duration);
                res.put("tokens_in", in);
                res.put("tokens_out", out);
                res.put("tokens_total", total);
                res.put("stop_reason", Sanitizer.normalizeStopReason(stopReason));
                res.put("tool_calls_requested_count", toolCallsRequested);
                res.put("error_category", failure != null ? failure.category() : null);
                res.put("error_code", failure != null ? failure.code() : null);
                emit(EventType.LLM_RESPONSE, span, parent, null, res);
                if (failure != null) {
                    noteError(failure.category());
                    emit(EventType.ERROR, span, parent, null, errorFields(failure));
                }
            } catch (Exception e) {
                Sanitizer.LOG.log(Level.FINE, "Kivviq: could not record an LLM call: {0}", e.getClass().getSimpleName());
            }
        }
    }

    // ── Internals ───────────────────────────────────────

    private String currentSpan() {
        for (Current c = CURRENT.get(); c != null; c = c.previous()) {
            if (c.run() == this) return c.spanId();
        }
        return rootSpanId;
    }

    private static Map<String, Object> errorFields(Sanitizer.ErrorInfo info) {
        Map<String, Object> f = new LinkedHashMap<>();
        f.put("category", info.category());
        f.put("exception_class", info.exceptionClass());
        f.put("code", info.code());
        f.put("retryable", info.retryable());
        return f;
    }

    private void recordTool(String span, String name, long epoch, long nanos, Throwable error) {
        try {
            String parent = currentSpan();
            String clean = Sanitizer.cleanLabel(name, "tool name");
            Map<String, Object> start = new LinkedHashMap<>();
            start.put("tool_name", clean);
            emit(EventType.TOOL_START, span, parent, epoch, start);

            Sanitizer.ErrorInfo failure = error != null ? Sanitizer.categorize(error, Sanitizer.Context.TOOL) : null;
            Map<String, Object> end = new LinkedHashMap<>();
            end.put("tool_name", clean);
            end.put("status", failure != null ? "error" : "success");
            end.put("duration_ms", (System.nanoTime() - nanos) / 1_000_000L);
            end.put("error_category", failure != null ? failure.category() : null);
            end.put("error_code", failure != null ? failure.code() : null);
            emit(EventType.TOOL_END, span, parent, null, end);
            if (failure != null) {
                noteError(failure.category());
                emit(EventType.ERROR, span, parent, null, errorFields(failure));
            }
        } catch (Exception e) {
            Sanitizer.LOG.log(Level.FINE, "Kivviq: could not record a tool call: {0}", e.getClass().getSimpleName());
        }
    }

    private void noteError(String category) {
        synchronized (lock) {
            if (firstErrorCategory == null) firstErrorCategory = category;
        }
    }

    /** Builds, validates and buffers one event. Never throws. */
    boolean emit(EventType type, String span, String parent, Long epochMillis, Map<String, Object> fields) {
        boolean flushNow;
        try {
            synchronized (lock) {
                if (ended && type != EventType.AGENT_END && type != EventType.ERROR) return false;
            }
            Event event = Event.build(type, runId, traceId, span, parent, epochMillis, fields);
            synchronized (lock) {
                buffer.add(event);
                flushNow = buffer.size() >= flushAtEvents;
            }
        } catch (Event.TelemetryException e) {
            Sanitizer.LOG.log(Level.FINE, "Kivviq: dropped a {0} event: {1}", new Object[] {type, e.getMessage()});
            return false;
        } catch (Exception e) {
            return false;
        }
        if (flushNow) flush();
        return true;
    }

    /** For tests: a snapshot of what is waiting to be sent. */
    List<Event> buffered() {
        synchronized (lock) { return new ArrayList<>(buffer); }
    }

    @Override
    public String toString() {
        return "<Run id=" + runId + " ended=" + isEnded() + ">";
    }
}
