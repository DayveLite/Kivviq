package kivviq

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestStartRunNeverTouchesTheNetwork(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	ctx, run := c.StartRun(context.Background(), "support-agent")
	_ = run.Tool(ctx, "search", func(ctx context.Context) error {
		run.LLMCall(ctx, LLMCall{Provider: "openai", Model: "gpt-4o"})
		return nil
	})
	if n := len(w.requests()); n != 0 {
		t.Fatalf("%d requests before the run ended", n)
	}
	// And with a backend that cannot be reached, StartRun still returns at once.
	dead, err := New(Options{APIKey: "kvq_x", BackendURL: "http://127.0.0.1:1"})
	if err != nil {
		t.Fatal(err)
	}
	began := time.Now()
	_, r := dead.StartRun(context.Background(), "x")
	if r == nil || time.Since(began) > 500*time.Millisecond {
		t.Fatal("StartRun must not wait on the network")
	}
}

func TestEndSendsOneBatchWithStartAndEnd(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	_, run := c.StartRun(context.Background(), "billing-bot")
	time.Sleep(20 * time.Millisecond)
	if !run.End(StatusSuccess, nil) {
		t.Fatal("End should report delivery")
	}
	reqs := w.requests()
	if len(reqs) != 1 {
		t.Fatalf("%d requests", len(reqs))
	}
	if got := w.types(); len(got) != 2 || got[0] != "AGENT_START" || got[1] != "AGENT_END" {
		t.Fatalf("types %v", got)
	}
	start, end := w.ofType("AGENT_START")[0], w.ofType("AGENT_END")[0]
	if start["agent_name"] != "billing-bot" || start["environment"] != "production" {
		t.Errorf("start %v", start)
	}
	if end["status"] != "success" || end["duration_ms"].(float64) < 15 {
		t.Errorf("end %v", end)
	}
	if start["span_id"] != end["span_id"] {
		t.Error("start and end share the root span")
	}
	for _, e := range w.events() {
		if e["run_id"] != run.runID || e["trace_id"] != run.traceID || e["sdk_name"] != "go" || e["sdk_version"] != "0.3.0" {
			t.Errorf("header %v", e)
		}
	}
}

func TestErrorEndRecordsCategoryClassAndErrorEvent(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	_, run := c.StartRun(context.Background(), "a")
	run.End(StatusError, &statusMethodErr{429})
	e := w.ofType("ERROR")[0]
	if e["category"] != "rate_limit" || e["exception_class"] != "statusMethodErr" || e["code"] != "429" || e["retryable"] != true {
		t.Errorf("error event %v", e)
	}
	if end := w.ofType("AGENT_END")[0]; end["status"] != "error" || end["error_category"] != "rate_limit" {
		t.Errorf("end %v", end)
	}
}

func TestErrorEndWithoutAnErrorUsesTheFirstRecordedCategory(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	ctx, run := c.StartRun(context.Background(), "a")
	run.LLMCall(ctx, LLMCall{Provider: "openai", Model: "gpt-4o", Err: context.DeadlineExceeded})
	run.End(StatusError, nil)
	if end := w.ofType("AGENT_END")[0]; end["error_category"] != "timeout" {
		t.Errorf("end %v", end)
	}
	_, run2 := c.StartRun(context.Background(), "b")
	run2.End(StatusError, nil)
	ends := w.ofType("AGENT_END")
	if ends[1]["error_category"] != "unknown" {
		t.Errorf("end %v", ends[1])
	}
}

func TestSuccessIgnoresAnError(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	_, run := c.StartRun(context.Background(), "a")
	run.End(StatusSuccess, errors.New(canaries["exception"]))
	if len(w.ofType("ERROR")) != 0 {
		t.Error("a successful run records no ERROR event")
	}
	if _, has := w.ofType("AGENT_END")[0]["error_category"]; has {
		t.Error("a successful run has no error category")
	}
}

func TestCancelledAndUnknownStatus(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	_, r1 := c.StartRun(context.Background(), "a")
	r1.End(StatusCancelled, nil)
	_, r2 := c.StartRun(context.Background(), "b")
	r2.End(Status("banana"), nil)
	ends := w.ofType("AGENT_END")
	if ends[0]["status"] != "cancelled" || ends[1]["status"] != "error" {
		t.Errorf("ends %v", ends)
	}
}

func TestDoubleEndSendsOnlyOnce(t *testing.T) {
	w := newWire(t)
	c, d := newClient(t, w)
	_, run := c.StartRun(context.Background(), "a")
	if !run.End(StatusSuccess, nil) {
		t.Fatal("first End should deliver")
	}
	if run.End(StatusSuccess, nil) {
		t.Fatal("second End must report false")
	}
	run.End(StatusError, errors.New("again"))
	if n := len(w.ofType("AGENT_END")); n != 1 {
		t.Fatalf("%d AGENT_END events", n)
	}
	if len(w.requests()) != 1 {
		t.Fatalf("%d requests", len(w.requests()))
	}
	if !strings.Contains(d.text(), "already been ended") {
		t.Error("the double end should be noted in the debug log")
	}
}

func TestEventsAfterEndAreDropped(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	ctx, run := c.StartRun(context.Background(), "a")
	run.End(StatusSuccess, nil)
	_ = run.Tool(ctx, "late", func(context.Context) error { return errors.New("x") })
	run.LLMCall(ctx, LLMCall{Provider: "openai", Model: "gpt-4o"})
	run.Retry(ctx, 1, nil, 0)
	run.Flush()
	if len(w.events()) != 2 {
		t.Fatalf("events %v", w.types())
	}
}

func TestBadNamesBecomeUnknown(t *testing.T) {
	w := newWire(t)
	c, d := newClient(t, w)
	ctx, run := c.StartRun(context.Background(), canaries["label"])
	_ = run.Tool(ctx, canaries["email"], func(context.Context) error { return nil })
	run.LLMCall(ctx, LLMCall{Provider: canaries["label"], Model: canaries["label"]})
	run.End(StatusSuccess, nil)
	if w.ofType("AGENT_START")[0]["agent_name"] != "unknown" || w.ofType("TOOL_START")[0]["tool_name"] != "unknown" ||
		w.ofType("TOOL_END")[0]["tool_name"] != "unknown" {
		t.Error("names were not replaced")
	}
	if req := w.ofType("LLM_REQUEST")[0]; req["model"] != "unknown" || req["provider"] != "other" {
		t.Errorf("llm request %v", req)
	}
	assertNoCanaries(t, "wire", w.raw())
	assertNoCanaries(t, "debug log", d.text())
	if !strings.Contains(d.text(), "tool name") {
		t.Error("the replacement should be noted, without the value")
	}
}

func TestEnvironmentIsCleaned(t *testing.T) {
	w := newWire(t)
	c, err := New(Options{APIKey: "kvq_x", BackendURL: w.srv.URL, Environment: canaries["label"]})
	if err != nil {
		t.Fatal(err)
	}
	_, run := c.StartRun(context.Background(), "a")
	run.End(StatusSuccess, nil)
	if _, has := w.ofType("AGENT_START")[0]["environment"]; has {
		t.Error("an unsafe environment must be left out")
	}
	assertNoCanaries(t, "wire", w.raw())
}

// ── Tools and nesting ───────────────────────────────────────────

func TestToolRecordsASpanPair(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	ctx, run := c.StartRun(context.Background(), "a")
	if err := run.Tool(ctx, "web_search", func(context.Context) error { return nil }); err != nil {
		t.Fatal(err)
	}
	run.End(StatusSuccess, nil)
	start, end := w.ofType("TOOL_START")[0], w.ofType("TOOL_END")[0]
	if start["span_id"] != end["span_id"] || end["status"] != "success" || end["tool_name"] != "web_search" {
		t.Errorf("start %v end %v", start, end)
	}
	if end["parent_span_id"] != run.rootSpan || start["parent_span_id"] != run.rootSpan {
		t.Error("a top-level tool hangs under the root span")
	}
}

func TestFailingToolReturnsTheSameErrorAndRecordsItsKind(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	ctx, run := c.StartRun(context.Background(), "a")
	boom := &conformanceErr{canaries["exception"]}
	if err := run.Tool(ctx, "lookup", func(context.Context) error { return boom }); err != error(boom) {
		t.Fatalf("Tool changed the error: %v", err)
	}
	run.End(StatusSuccess, nil)
	end := w.ofType("TOOL_END")[0]
	if end["status"] != "error" || end["error_category"] != "tool_error" {
		t.Errorf("end %v", end)
	}
	if e := w.ofType("ERROR")[0]; e["exception_class"] != "conformanceErr" || e["category"] != "tool_error" || e["span_id"] != end["span_id"] {
		t.Errorf("error event %v", e)
	}
	assertNoCanaries(t, "wire", w.raw())
}

func TestLLMCallInsideAToolIsItsChild(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	ctx, run := c.StartRun(context.Background(), "a")
	_ = run.Tool(ctx, "planner", func(ctx context.Context) error {
		run.LLMCall(ctx, LLMCall{Provider: "openai", Model: "gpt-4o"})
		return nil
	})
	run.LLMCall(ctx, LLMCall{Provider: "openai", Model: "gpt-4o"}) // outside the tool
	run.End(StatusSuccess, nil)
	toolSpan := w.ofType("TOOL_START")[0]["span_id"]
	reqs := w.ofType("LLM_REQUEST")
	if reqs[0]["parent_span_id"] != toolSpan {
		t.Error("the LLM call inside the tool is not its child")
	}
	if reqs[1]["parent_span_id"] != run.rootSpan {
		t.Error("an LLM call outside any tool hangs under the root span")
	}
}

func TestToolsNest(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	ctx, run := c.StartRun(context.Background(), "a")
	_ = run.Tool(ctx, "outer", func(ctx context.Context) error {
		_ = run.Tool(ctx, "inner", func(ctx context.Context) error {
			run.Retry(ctx, 1, nil, time.Second)
			return nil
		})
		return run.Tool(ctx, "sibling", func(context.Context) error { return nil })
	})
	run.End(StatusSuccess, nil)
	span := map[string]string{}
	parent := map[string]string{}
	for _, e := range w.ofType("TOOL_START") {
		span[e["tool_name"].(string)] = e["span_id"].(string)
		parent[e["tool_name"].(string)] = e["parent_span_id"].(string)
	}
	if parent["outer"] != run.rootSpan || parent["inner"] != span["outer"] || parent["sibling"] != span["outer"] {
		t.Errorf("parents %v spans %v", parent, span)
	}
	if got := w.ofType("RETRY")[0]["span_id"]; got != span["inner"] {
		t.Error("a retry belongs to the span it happens in")
	}
}

func TestAnotherRunsSpanIsNotAParent(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	ctxA, runA := c.StartRun(context.Background(), "a")
	_, runB := c.StartRun(context.Background(), "b")
	_ = runA.Tool(ctxA, "t", func(ctx context.Context) error {
		runB.LLMCall(ctx, LLMCall{Provider: "openai", Model: "gpt-4o"})
		return nil
	})
	runA.End(StatusSuccess, nil)
	runB.End(StatusSuccess, nil)
	for _, e := range w.ofType("LLM_REQUEST") {
		if e["parent_span_id"] != runB.rootSpan {
			t.Error("a span from another run must not become a parent")
		}
	}
}

func TestRunFrom(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	ctx, run := c.StartRun(context.Background(), "a")
	if RunFrom(ctx) != run || RunFrom(context.Background()) != nil || RunFrom(nil) != nil { //nolint:staticcheck
		t.Fatal("RunFrom")
	}
	_ = run.Tool(ctx, "t", func(ctx context.Context) error {
		if RunFrom(ctx) != run {
			t.Error("tool ctx carries the run")
		}
		return nil
	})
}

func TestToolPanicIsRecordedAndPropagates(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	ctx, run := c.StartRun(context.Background(), "a")
	func() {
		defer func() {
			if r := recover(); r != canaries["panic"] {
				t.Errorf("panic value changed: %v", r)
			}
		}()
		_ = run.Tool(ctx, "boom", func(context.Context) error { panic(canaries["panic"]) })
	}()
	run.End(StatusError, nil)
	if end := w.ofType("TOOL_END")[0]; end["status"] != "error" || end["error_category"] != "tool_error" {
		t.Errorf("end %v", end)
	}
	if e := w.ofType("ERROR")[0]; e["exception_class"] != "panic" {
		t.Errorf("error %v", e)
	}
	assertNoCanaries(t, "wire", w.raw())
}

// ── LLM calls ───────────────────────────────────────────────────

func TestLLMCallSuccess(t *testing.T) {
	schema := loadSchema(t)
	w := newWire(t)
	c, _ := newClient(t, w)
	ctx, run := c.StartRun(context.Background(), "a")
	run.LLMCall(ctx, LLMCall{Provider: "Anthropic", Model: "claude-sonnet-4-5-20250929", Duration: 250 * time.Millisecond,
		TokensIn: Int(10), TokensOut: Int(5), StopReason: "end_turn", ToolsAvailable: Int(3), ToolCallsRequested: Int(1)})
	run.End(StatusSuccess, nil)
	req, res := w.ofType("LLM_REQUEST")[0], w.ofType("LLM_RESPONSE")[0]
	if req["span_id"] != res["span_id"] || req["provider"] != "anthropic" || req["operation"] != "chat" || req["tools_available_count"] != 3.0 {
		t.Errorf("request %v", req)
	}
	if res["tokens_total"] != 15.0 || res["stop_reason"] != "stop" || res["status"] != "success" || res["duration_ms"].(float64) != 250 ||
		res["tool_calls_requested_count"] != 1.0 {
		t.Errorf("response %v", res)
	}
	if req["timestamp"].(string) >= res["timestamp"].(string) {
		t.Errorf("request %v should precede response %v", req["timestamp"], res["timestamp"])
	}
	for _, r := range w.requests() {
		if p := validateBatchBody(schema, r.Body); len(p) > 0 {
			t.Fatal(p)
		}
	}
}

func TestLLMCallFailure(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	ctx, run := c.StartRun(context.Background(), "a")
	run.LLMCall(ctx, LLMCall{Provider: "openai", Model: "gpt-4o", Err: &apiError{StatusCode: 429, Message: canaries["prompt"]}})
	run.End(StatusError, nil)
	res := w.ofType("LLM_RESPONSE")[0]
	if res["status"] != "error" || res["error_category"] != "rate_limit" || res["error_code"] != "429" {
		t.Errorf("response %v", res)
	}
	if len(w.ofType("ERROR")) != 1 {
		t.Error("one ERROR event per failed call")
	}
	assertNoCanaries(t, "wire", w.raw())
}

func TestLLMTokenHandling(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	ctx, run := c.StartRun(context.Background(), "a")
	run.LLMCall(ctx, LLMCall{Provider: "openai", Model: "m", TokensIn: Int(-5), TokensOut: Int(7)})
	run.LLMCall(ctx, LLMCall{Provider: "openai", Model: "m", TokensIn: Int(0), TokensOut: Int(0)})
	run.LLMCall(ctx, LLMCall{Provider: "openai", Model: "m", TokensIn: Int(2_000_000_000)})
	run.LLMCall(ctx, LLMCall{Provider: "openai", Model: "m"})
	run.End(StatusSuccess, nil)
	res := w.ofType("LLM_RESPONSE")
	if _, has := res[0]["tokens_in"]; has || res[0]["tokens_out"] != 7.0 || res[0]["tokens_total"] != 7.0 {
		t.Errorf("negative input: %v", res[0])
	}
	if res[1]["tokens_in"] != 0.0 || res[1]["tokens_total"] != 0.0 {
		t.Errorf("zeros: %v", res[1])
	}
	for _, i := range []int{2, 3} {
		if _, has := res[i]["tokens_total"]; has {
			t.Errorf("response %d: no valid counts, so no total: %v", i, res[i])
		}
	}
}

func TestInvalidOperationDropsTheCall(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	ctx, run := c.StartRun(context.Background(), "a")
	run.LLMCall(ctx, LLMCall{Provider: "openai", Model: "m", Operation: Operation(canaries["prompt"])})
	run.LLMCall(ctx, LLMCall{Provider: "openai", Model: "m", Operation: OperationEmbedding})
	run.End(StatusSuccess, nil)
	if n := len(w.ofType("LLM_REQUEST")); n != 1 || len(w.ofType("LLM_RESPONSE")) != 1 {
		t.Fatalf("requests %d", n)
	}
	assertNoCanaries(t, "wire", w.raw())
}

func TestRetry(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	ctx, run := c.StartRun(context.Background(), "a")
	run.Retry(ctx, 1, fmt.Errorf("%s: %w", canaries["exception"], context.DeadlineExceeded), 250*time.Millisecond)
	run.Retry(ctx, 2, nil, -time.Second)
	run.Retry(ctx, 0, nil, 0) // invalid attempt: dropped
	run.End(StatusSuccess, nil)
	rs := w.ofType("RETRY")
	if len(rs) != 2 || rs[0]["attempt"] != 1.0 || rs[0]["reason_category"] != "timeout" || rs[0]["delay_ms"] != 250.0 ||
		rs[1]["reason_category"] != "unknown" || rs[1]["delay_ms"] != 0.0 {
		t.Errorf("retries %v", rs)
	}
	assertNoCanaries(t, "wire", w.raw())
}

// ── Trace ───────────────────────────────────────────────────────

func TestTraceOutcomes(t *testing.T) {
	boom := errors.New(canaries["exception"])
	cases := map[string]struct {
		returned error
		status   string
	}{
		"success":   {nil, "success"},
		"error":     {boom, "error"},
		"cancelled": {fmt.Errorf("stopped: %w", context.Canceled), "cancelled"},
	}
	for name, c := range cases {
		w := newWire(t)
		client, _ := newClient(t, w)
		err := client.Trace(context.Background(), "agent", func(ctx context.Context, run *Run) error {
			if RunFrom(ctx) != run {
				t.Error("ctx carries the run")
			}
			return c.returned
		})
		if err != c.returned {
			t.Errorf("%s: Trace changed the error", name)
		}
		if end := w.ofType("AGENT_END")[0]; end["status"] != c.status {
			t.Errorf("%s: end %v", name, end)
		}
		assertNoCanaries(t, name, w.raw())
	}
}

func TestTracePanicIsRecordedAndPropagates(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	func() {
		defer func() {
			if r := recover(); r != canaries["panic"] {
				t.Errorf("panic value changed: %v", r)
			}
		}()
		_ = c.Trace(context.Background(), "agent", func(context.Context, *Run) error { panic(canaries["panic"]) })
	}()
	end := w.ofType("AGENT_END")[0]
	if end["status"] != "error" {
		t.Errorf("end %v", end)
	}
	assertNoCanaries(t, "wire", w.raw())
}

func TestNilReceiversAreHarmless(t *testing.T) {
	var c *Client
	var run *Run
	ctx, r := c.StartRun(context.Background(), "a")
	if r != nil || ctx == nil {
		t.Fatal("a nil client yields a nil run")
	}
	called := false
	if err := run.Tool(ctx, "t", func(context.Context) error { called = true; return nil }); err != nil || !called {
		t.Fatal("a nil run still runs the function")
	}
	run.LLMCall(ctx, LLMCall{})
	run.Retry(ctx, 1, nil, 0)
	run.End(StatusSuccess, nil)
	run.Flush()
	c.Close()
	called = false
	_ = c.Trace(nil, "a", func(context.Context, *Run) error { called = true; return nil }) //nolint:staticcheck
	if !called {
		t.Fatal("Trace on a nil client still runs the function")
	}
	_ = c.Trace(context.Background(), "a", nil)
}

func TestConcurrentUse(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	ctx, run := c.StartRun(context.Background(), "a")
	var wg sync.WaitGroup
	for g := 0; g < 8; g++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := 0; i < 20; i++ {
				_ = run.Tool(ctx, "worker", func(ctx context.Context) error {
					run.LLMCall(ctx, LLMCall{Provider: "openai", Model: "gpt-4o", TokensIn: Int(1)})
					run.Retry(ctx, 1, nil, 0)
					return errors.New("x")
				})
			}
		}()
	}
	wg.Wait()
	run.End(StatusError, nil)
	// 8*20 tools: 2 tool events + 2 llm + 1 retry + 1 error = 6 each, plus start and end.
	if got := len(w.events()); got != 8*20*6+2 {
		t.Fatalf("%d events", got)
	}
	ids := map[any]bool{}
	for _, e := range w.events() {
		if ids[e["event_id"]] {
			t.Fatal("duplicate event id")
		}
		ids[e["event_id"]] = true
	}
}
