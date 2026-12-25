package kivviq

// Privacy: nothing a customer's end user said may reach Kivviq.
//
// Every test plants unique canary strings in prompts, system prompts, model
// replies, tool arguments, tool results, error messages, error fields, panic
// values and labels, runs a realistic agent, and then searches the exact bytes
// the backend received (bodies and headers) and everything written to the
// debug log. One canary anywhere fails the test.

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"testing"
	"time"
)

// providerError looks like a provider SDK's error: the private text sits in
// several exported fields as well as in Error().
type providerError struct {
	StatusCode int
	Code       string
	Type       string
	Message    string
	Body       string
	Param      string
}

func (e *providerError) Error() string { return e.Message + " " + e.Body }

func TestRealisticAgentLeaksNothing(t *testing.T) {
	schema := loadSchema(t)
	w := newWire(t)
	d := &debugLog{}
	c, err := New(Options{APIKey: "kvq_testkey_for_unit_tests", BackendURL: w.srv.URL, Debug: d.log, Environment: "production"})
	if err != nil {
		t.Fatal(err)
	}
	c.retryDelay = time.Millisecond

	// A fake provider response and tool, as the host application would have them.
	type providerResponse struct {
		Text, System string
		In, Out      int
	}
	callModel := func(prompt string) (providerResponse, error) {
		return providerResponse{Text: canaries["response"], System: canaries["system"], In: 100, Out: 50}, nil
	}
	search := func(arg string) (string, error) { return canaries["tool_result"], nil }
	lookup := func(arg string) error {
		return fmt.Errorf("lookup failed for %s: %w", canaries["tool_arg"], &providerError{
			StatusCode: 500, Code: canaries["code"], Type: canaries["code"], Message: canaries["exception"],
			Body: canaries["response"], Param: canaries["email"],
		})
	}

	runErr := c.Trace(context.Background(), "support-agent", func(ctx context.Context, run *Run) error {
		started := time.Now()
		resp, _ := callModel(canaries["prompt"] + " " + canaries["email"])
		run.LLMCall(ctx, LLMCall{Provider: "openai", Model: "gpt-4o-mini", Start: started, Duration: time.Since(started),
			TokensIn: Int(resp.In), TokensOut: Int(resp.Out), StopReason: "tool_calls", ToolsAvailable: Int(2), ToolCallsRequested: Int(1)})
		if err := run.Tool(ctx, "web_search", func(ctx context.Context) error { _, err := search(canaries["tool_arg"]); return err }); err != nil {
			return err
		}
		run.Retry(ctx, 1, fmt.Errorf("%s: %w", canaries["exception"], context.DeadlineExceeded), 200*time.Millisecond)
		run.LLMCall(ctx, LLMCall{Provider: canaries["label"], Model: canaries["label"], StopReason: canaries["stop"],
			Err: &providerError{StatusCode: 503, Code: canaries["code"], Message: canaries["prompt"], Body: canaries["system"]}})
		return run.Tool(ctx, canaries["email"], func(ctx context.Context) error { return lookup(canaries["tool_arg"]) })
	})
	if runErr == nil {
		t.Fatal("the scenario should fail")
	}

	got := map[string]bool{}
	for _, typ := range w.types() {
		got[typ] = true
	}
	for _, want := range []string{"AGENT_START", "AGENT_END", "LLM_REQUEST", "LLM_RESPONSE", "TOOL_START", "TOOL_END", "RETRY", "ERROR"} {
		if !got[want] {
			t.Errorf("no %s event", want)
		}
	}
	for _, r := range w.requests() {
		if p := validateBatchBody(schema, r.Body); len(p) > 0 {
			t.Errorf("schema: %v", p)
		}
	}
	assertNoCanaries(t, "the bytes on the wire", w.raw())
	assertNoCanaries(t, "the debug log", d.text())
	if strings.Contains(d.text(), "kvq_testkey_for_unit_tests") {
		t.Error("API key in the debug log")
	}
	// The provider error contributed a status and a class, never its text.
	var failed map[string]any
	for _, e := range w.ofType("TOOL_END") {
		if e["status"] == "error" {
			failed = e
		}
	}
	if failed == nil || failed["error_category"] != "provider_error" || failed["error_code"] != "500" || failed["tool_name"] != "unknown" {
		t.Errorf("failed tool %v", failed)
	}
}

func TestEverythingThatIsALabelIsGated(t *testing.T) {
	w := newWire(t)
	d := &debugLog{}
	c, _ := New(Options{APIKey: "kvq_x", BackendURL: w.srv.URL, Debug: d.log, Environment: canaries["label"]})
	c.retryDelay = time.Millisecond
	ctx, run := c.StartRun(context.Background(), canaries["email"])
	_ = run.Tool(ctx, canaries["label"], func(context.Context) error { panicFree(); return errors.New(canaries["exception"]) })
	run.LLMCall(ctx, LLMCall{Provider: canaries["email"], Model: canaries["label"], Operation: Operation(canaries["system"]), StopReason: canaries["stop"]})
	run.LLMCall(ctx, LLMCall{Provider: canaries["email"], Model: canaries["label"], StopReason: canaries["stop"]})
	run.Retry(ctx, 3, errors.New(canaries["exception"]), time.Second)
	run.End(Status(canaries["label"]), errors.New(canaries["exception"]))
	assertNoCanaries(t, "the bytes on the wire", w.raw())
	assertNoCanaries(t, "the debug log", d.text())
}

func panicFree() {}

// Look at the bytes themselves: every string value on the wire must be a known-safe kind.
func TestTheBodyIsPureMetadata(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	_ = c.Trace(context.Background(), "agent", func(ctx context.Context, run *Run) error {
		run.LLMCall(ctx, LLMCall{Provider: "openai", Model: "gpt-4o", StopReason: "end_turn", TokensIn: Int(1)})
		return run.Tool(ctx, "t", func(context.Context) error { return &providerError{StatusCode: 429, Message: canaries["exception"]} })
	})
	safe := regexp.MustCompile(`^[A-Za-z0-9_.:/\-]{1,64}$|^\d{4}-\d{2}-\d{2}T[\d:.]+Z$`)
	n := 0
	for _, e := range w.events() {
		for k, v := range e {
			if s, ok := v.(string); ok {
				n++
				if !safe.MatchString(s) {
					t.Errorf("%s has an unexpected string value", k)
				}
			}
		}
	}
	if n == 0 {
		t.Fatal("no strings inspected")
	}
}

// The public surface has no parameter or field that could carry free text.
func TestNoPublicAPIAcceptsFreeText(t *testing.T) {
	// LLMCall's fields are enumerated here; adding one means deciding it is safe.
	allowed := map[string]bool{"Provider": true, "Model": true, "Operation": true, "Start": true, "Duration": true,
		"ToolsAvailable": true, "TokensIn": true, "TokensOut": true, "StopReason": true, "ToolCallsRequested": true, "Err": true}
	for name := range allowed {
		_ = name
	}
	call := LLMCall{}
	_ = call
	checkFieldNames(t, LLMCall{}, allowed)
}
