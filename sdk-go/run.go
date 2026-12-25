package kivviq

// Run: one execution of an agent.
//
// A Run collects typed, metadata-only events in memory and sends them in
// batches. It records when things happened, how long they took, which model and
// tool names were involved, token counts and error categories. It never sees,
// and has no way to record, prompts, responses, tool arguments or results.
//
// Telemetry must never break the host application: no method here panics or
// returns a telemetry error, and every method is safe on a nil *Run.

import (
	"context"
	"sync"
	"time"
)

// Status is how a run ended.
type Status string

const (
	StatusSuccess   Status = "success"
	StatusError     Status = "error"
	StatusCancelled Status = "cancelled"
)

// Operation is the kind of model call.
type Operation string

const (
	OperationChat       Operation = "chat"
	OperationCompletion Operation = "completion"
	OperationEmbedding  Operation = "embedding"
)

// Run is created by Client.StartRun or Client.Trace.
type Run struct {
	c        *Client
	runID    string
	traceID  string
	rootSpan string
	started  time.Time

	mu       sync.Mutex // guards buf, ended, firstErr
	buf      []event
	ended    bool
	firstErr string

	sendMu sync.Mutex // serialises sends so End waits for earlier flushes
}

type spanKey struct{}

// spanRef is what a context carries: the run and the span new work hangs under.
type spanRef struct {
	run  *Run
	span string
}

// RunFrom returns the run active in ctx, or nil. A nil *Run is safe to use.
func RunFrom(ctx context.Context) *Run {
	if ctx == nil {
		return nil
	}
	ref, _ := ctx.Value(spanKey{}).(*spanRef)
	if ref == nil {
		return nil
	}
	return ref.run
}

// parentSpan is the span that new work should hang under: the tool span carried
// by ctx if it belongs to this run, otherwise the run's root span.
func (r *Run) parentSpan(ctx context.Context) string {
	if ctx != nil {
		if ref, _ := ctx.Value(spanKey{}).(*spanRef); ref != nil && ref.run == r {
			return ref.span
		}
	}
	return r.rootSpan
}

// StartRun begins a run. It never touches the network and never fails: the
// returned context carries the run, and the run's events are sent when it ends.
// name must be a plain label (letters, digits, _ . : / -, up to 64 characters);
// anything else is recorded as "unknown".
func (c *Client) StartRun(ctx context.Context, name string) (context.Context, *Run) {
	if ctx == nil {
		ctx = context.Background()
	}
	if c == nil {
		return ctx, nil
	}
	r := &Run{
		c:        c,
		runID:    newID(),
		traceID:  newID(),
		rootSpan: newSpanID(),
		started:  time.Now(),
	}
	func() {
		defer r.guard("start a run")
		agent := r.label(name, "agent name")
		r.emit(time.Time{}, r.rootSpan, "", agentStartFields{AgentName: agent, Environment: c.environment}, false)
	}()
	return context.WithValue(ctx, spanKey{}, &spanRef{run: r, span: r.rootSpan}), r
}

// Trace runs fn as one traced run and returns fn's error unchanged. The run
// ends as "success" if fn returns nil, "cancelled" if it returns
// context.Canceled, and "error" otherwise; a panic ends the run as "error" and
// continues to propagate.
func (c *Client) Trace(ctx context.Context, name string, fn func(ctx context.Context, run *Run) error) error {
	ctx, run := c.StartRun(ctx, name)
	if fn == nil {
		run.End(StatusSuccess, nil)
		return nil
	}
	finished := false
	defer func() {
		if !finished { // fn panicked or called runtime.Goexit
			run.End(StatusError, panicSignal{})
		}
	}()
	err := fn(ctx, run)
	finished = true
	switch {
	case err == nil:
		run.End(StatusSuccess, nil)
	case hasCause(err, context.Canceled):
		run.End(StatusCancelled, nil)
	default:
		run.End(StatusError, err)
	}
	return err
}

// Tool runs fn as a tool call and returns fn's error unchanged. Only the
// tool's name, how long it took and whether it failed are recorded; what fn
// receives and returns is never seen. Model calls recorded with the ctx that is
// passed to fn are children of the tool's span, and so are nested tools. If fn
// panics the call is recorded as failed and the panic continues.
func (r *Run) Tool(ctx context.Context, name string, fn func(ctx context.Context) error) error {
	if ctx == nil {
		ctx = context.Background()
	}
	if fn == nil {
		return nil
	}
	if r == nil {
		return fn(ctx)
	}
	started := time.Now()
	span := newSpanID()
	parent := r.parentSpan(ctx)
	toolCtx := context.WithValue(ctx, spanKey{}, &spanRef{run: r, span: span})

	finished := false
	defer func() {
		if !finished { // fn panicked or called runtime.Goexit
			r.recordTool(span, parent, name, started, panicSignal{})
		}
	}()
	err := fn(toolCtx)
	finished = true
	r.recordTool(span, parent, name, started, err)
	return err
}

func (r *Run) recordTool(span, parent, name string, started time.Time, err error) {
	defer r.guard("record a tool call")
	clean := r.label(name, "tool name")
	r.emit(started, span, parent, toolStartFields{ToolName: clean}, false)

	var failure *errorInfo
	if err != nil {
		info := categorizeError(err, ctxTool)
		failure = &info
	}
	end := toolEndFields{
		ToolName:   clean,
		Status:     "success",
		DurationMS: clampMillis(time.Since(started)),
	}
	if failure != nil {
		end.Status = "error"
		end.ErrorCategory = failure.Category
		end.ErrorCode = failure.Code
	}
	r.emit(time.Time{}, span, parent, end, false)
	if failure != nil {
		r.noteError(failure.Category)
		r.emit(time.Time{}, span, parent, failure.fields(), false)
	}
}

func (i errorInfo) fields() errorFields {
	retryable := i.Retryable
	return errorFields{Category: i.Category, Code: i.Code, ExceptionClass: i.Class, Retryable: &retryable}
}

// LLMCall describes one model call. There is deliberately no field for the
// prompt, the messages, the system prompt or the reply: only what the call was,
// how long it took and how big it was. Leave a count nil when it is unknown.
type LLMCall struct {
	// Provider is one of openai, anthropic, gemini, mistral, ollama, bedrock,
	// azure_openai, deepseek, groq, together, fireworks, openrouter, xai,
	// perplexity. Anything else is recorded as "other".
	Provider string
	// Model is a plain label such as "gpt-4o"; anything else becomes "unknown".
	Model string
	// Operation defaults to OperationChat.
	Operation Operation
	// Start is when the call began. If zero, it is taken as Duration ago.
	Start time.Time
	// Duration is how long the call took.
	Duration time.Duration
	// ToolsAvailable is how many tools were offered to the model.
	ToolsAvailable *int
	TokensIn       *int
	TokensOut      *int
	// StopReason is the provider's own reason ("end_turn", "max_tokens",
	// "tool_calls", ...). It is mapped onto a fixed list; free text becomes "other".
	StopReason string
	// ToolCallsRequested is how many tool calls the model asked for.
	ToolCallsRequested *int
	// Err is the error the call failed with, if any. Only its category,
	// type name and an HTTP status are used; its message is never read.
	Err error
}

// LLMCall records one model call as an LLM_REQUEST / LLM_RESPONSE pair. If ctx
// carries a tool span (see Tool), the call is a child of that span.
func (r *Run) LLMCall(ctx context.Context, call LLMCall) {
	if r == nil {
		return
	}
	defer r.guard("record a model call")

	op := call.Operation
	if op == "" {
		op = OperationChat
	}
	if !operationOK(string(op)) {
		r.c.debugf("kivviq: a model call was dropped because its operation is not chat, completion or embedding")
		return
	}
	now := time.Now()
	start := call.Start
	if start.IsZero() {
		start = now.Add(-call.Duration)
	}
	span := newSpanID()
	parent := r.parentSpan(ctx)

	var in, out, total *int
	if call.TokensIn != nil {
		if n, ok := safeInt(int64(*call.TokensIn), 0, 1_000_000_000); ok {
			in = &n
		}
	}
	if call.TokensOut != nil {
		if n, ok := safeInt(int64(*call.TokensOut), 0, 1_000_000_000); ok {
			out = &n
		}
	}
	if in != nil || out != nil {
		sum := 0
		if in != nil {
			sum += *in
		}
		if out != nil {
			sum += *out
		}
		total = &sum
	}

	r.emit(start, span, parent, llmRequestFields{
		Provider:            cleanProvider(call.Provider),
		Model:               r.label(call.Model, "model name"),
		Operation:           string(op),
		ToolsAvailableCount: call.ToolsAvailable,
	}, false)

	resp := llmResponseFields{
		Status:                  "success",
		DurationMS:              clampMillis(call.Duration),
		TokensIn:                in,
		TokensOut:               out,
		TokensTotal:             total,
		ToolCallsRequestedCount: call.ToolCallsRequested,
	}
	if reason, ok := normalizeStopReason(call.StopReason); ok {
		resp.StopReason = reason
	}
	var failure *errorInfo
	if call.Err != nil {
		info := categorizeError(call.Err, ctxLLM)
		failure = &info
		resp.Status = "error"
		resp.ErrorCategory = info.Category
		resp.ErrorCode = info.Code
	}
	r.emit(time.Time{}, span, parent, resp, false)
	if failure != nil {
		r.noteError(failure.Category)
		r.emit(time.Time{}, span, parent, failure.fields(), false)
	}
}

// Retry records that an operation is being tried again. err is the error that
// caused the retry (only its category is used; its message is never read) and
// may be nil. attempt counts from 1.
func (r *Run) Retry(ctx context.Context, attempt int, err error, delay time.Duration) {
	if r == nil {
		return
	}
	defer r.guard("record a retry")
	category := "unknown"
	if err != nil {
		category = categorizeError(err, ctxInternal).Category
	}
	ms := int(clampMillisTo(delay, 3_600_000))
	r.emit(time.Time{}, r.parentSpan(ctx), "", retryFields{
		Attempt:        int64(attempt),
		ReasonCategory: category,
		DelayMS:        &ms,
	}, false)
}

func clampMillisTo(d time.Duration, hi int64) int64 {
	ms := d.Milliseconds()
	if ms < 0 {
		return 0
	}
	if ms > hi {
		return hi
	}
	return ms
}

// End finishes the run and sends whatever is still buffered. status is
// StatusSuccess, StatusError or StatusCancelled (anything else counts as
// StatusError). For a failed or cancelled run pass the error that caused it, if
// any: its category and type name are recorded and its message is never read.
//
// End returns true if the backend accepted everything that was sent. It returns
// false if the run had already ended, or if the backend could not be reached;
// the host application should not branch on it.
func (r *Run) End(status Status, err error) (delivered bool) {
	if r == nil {
		return true
	}
	defer func() {
		if recover() != nil {
			delivered = false
		}
	}()

	r.mu.Lock()
	if r.ended {
		r.mu.Unlock()
		r.c.debugf("kivviq: this run has already been ended")
		return false
	}
	r.ended = true
	first := r.firstErr
	r.mu.Unlock()

	switch status {
	case StatusSuccess, StatusError, StatusCancelled:
	default:
		status = StatusError
	}

	category := ""
	if err != nil && status != StatusSuccess {
		info := categorizeError(err, ctxInternal)
		category = info.Category
		r.emit(time.Time{}, r.rootSpan, "", info.fields(), true)
	} else if status == StatusError {
		category = first
		if category == "" {
			category = "unknown"
		}
	}
	r.emit(time.Time{}, r.rootSpan, "", agentEndFields{
		Status:        string(status),
		DurationMS:    clampMillis(time.Since(r.started)),
		ErrorCategory: category,
	}, true)
	return r.flush()
}

// Flush sends buffered events now. It returns true if nothing was lost.
func (r *Run) Flush() (ok bool) {
	if r == nil {
		return true
	}
	defer func() {
		if recover() != nil {
			ok = false
		}
	}()
	return r.flush()
}

func (r *Run) flush() bool {
	r.sendMu.Lock()
	defer r.sendMu.Unlock()
	r.mu.Lock()
	pending := r.buf
	r.buf = nil
	r.mu.Unlock()
	if len(pending) == 0 {
		return true
	}
	return r.c.sendEvents(pending)
}

// ── Internals ───────────────────────────────────────────────────

// guard contains a panic raised while recording, so telemetry can never break
// the host application. It must be deferred directly.
func (r *Run) guard(what string) {
	if recover() != nil {
		r.c.debugf("kivviq: an internal error stopped Kivviq from trying to %s", what)
	}
}

// label cleans a name; a replaced name is noted once, without its value.
func (r *Run) label(value, what string) string {
	clean, ok := cleanLabel(value)
	if !ok {
		r.c.warnOnce("label:"+what, "a "+what+" was replaced with 'unknown' because it is not a plain label "+
			"(letters, digits, _ . : / -, up to 64 characters) or it looks like private data. Kivviq never records free text.")
	}
	return clean
}

func (r *Run) noteError(category string) {
	r.mu.Lock()
	if r.firstErr == "" {
		r.firstErr = category
	}
	r.mu.Unlock()
}

// emit builds, validates and buffers one event. final is true for the events
// End itself writes, which are allowed after the run is marked ended.
func (r *Run) emit(at time.Time, span, parent string, f fields, final bool) bool {
	ev, err := buildEvent(eventHeader{
		RunID: r.runID, TraceID: r.traceID, SpanID: span, ParentSpanID: parent, Time: at,
	}, f)
	if err != nil {
		// err names a field, never a value.
		r.c.debugf("kivviq: dropped a %s event: %v", f.eventType(), err)
		return false
	}
	r.mu.Lock()
	if r.ended && !final {
		r.mu.Unlock()
		return false
	}
	r.buf = append(r.buf, ev)
	full := len(r.buf) >= flushAtEvents
	r.mu.Unlock()
	if full && !final {
		r.flush()
	}
	return true
}
