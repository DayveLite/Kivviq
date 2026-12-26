package kivviq

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestRequestShape(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	_, run := c.StartRun(context.Background(), "a")
	run.End(StatusSuccess, nil)
	r := w.requests()[0]
	if r.Path != "/api/v1/telemetry/batch" || r.Auth != "Bearer kvq_testkey_for_unit_tests" || r.ContentType != "application/json" || r.SDKHeader != "0.3.0" {
		t.Errorf("request %+v", r)
	}
	var body map[string]any
	if err := json.Unmarshal(r.Body, &body); err != nil {
		t.Fatal(err)
	}
	if len(body) != 2 || body["schema_version"] != 1.0 || len(body["events"].([]any)) != 2 {
		t.Errorf("body %s", r.Body)
	}
}

func TestBackendURLTrailingSlash(t *testing.T) {
	w := newWire(t)
	c, err := New(Options{APIKey: "kvq_x", BackendURL: w.srv.URL + "///"})
	if err != nil {
		t.Fatal(err)
	}
	_, run := c.StartRun(context.Background(), "a")
	run.End(StatusSuccess, nil)
	if w.requests()[0].Path != "/api/v1/telemetry/batch" {
		t.Error("path")
	}
}

func TestFlushAtFiftyEvents(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	ctx, run := c.StartRun(context.Background(), "a") // 1 event buffered
	for i := 0; i < 48; i++ {
		run.Retry(ctx, 1, nil, 0)
	}
	if len(w.requests()) != 0 {
		t.Fatal("49 events must not trigger a send")
	}
	run.Retry(ctx, 1, nil, 0) // the 50th
	if n := len(w.requests()); n != 1 || len(w.events()) != 50 {
		t.Fatalf("%d requests, %d events", n, len(w.events()))
	}
	for i := 0; i < 5; i++ {
		run.Retry(ctx, 1, nil, 0)
	}
	run.End(StatusSuccess, nil)
	if len(w.events()) != 50+5+1 || len(w.requests()) != 2 {
		t.Fatalf("%d requests, %d events", len(w.requests()), len(w.events()))
	}
}

func fiveHundredEvents(t *testing.T, n int) []event {
	var out []event
	for i := 0; i < n; i++ {
		e, err := buildEvent(testHeader, toolEndFields{ToolName: strings.Repeat("ab-", 21) + "a", Status: "error", DurationMS: 1, ErrorCategory: "tool_error", ErrorCode: "500"})
		if err != nil {
			t.Fatal(err)
		}
		out = append(out, e)
	}
	return out
}

func TestChunksOfAtMostOneHundredEventsUnder64KB(t *testing.T) {
	w := newWire(t)
	c, _ := newClient(t, w)
	if !c.sendEvents(fiveHundredEvents(t, 250)) {
		t.Fatal("send failed")
	}
	reqs := w.requests()
	if len(reqs) != 3 {
		t.Fatalf("%d requests", len(reqs))
	}
	counts := []int{}
	for _, r := range reqs {
		var b struct{ Events []json.RawMessage }
		_ = json.Unmarshal(r.Body, &b)
		counts = append(counts, len(b.Events))
		if len(r.Body) >= 64*1024 {
			t.Errorf("body of %d bytes", len(r.Body))
		}
	}
	if counts[0] != 100 || counts[1] != 100 || counts[2] != 50 {
		t.Errorf("chunk sizes %v", counts)
	}
}

func TestOversizeBodiesAreSplit(t *testing.T) {
	// Events padded far past normal size (the SDK never builds these) still never exceed the limit.
	var events []event
	for i := 0; i < 90; i++ {
		e := fiveHundredEvents(t, 1)[0]
		e.ErrorCode = strings.Repeat("9", 1000)
		events = append(events, e)
	}
	total := 0
	rest := events
	for len(rest) > 0 {
		body, used := encodeBatch(rest)
		if used == 0 || body == nil {
			t.Fatal("no progress")
		}
		if len(body) >= 64*1024 {
			t.Fatalf("body of %d bytes", len(body))
		}
		if !json.Valid(body) {
			t.Fatal("invalid JSON")
		}
		total += used
		rest = rest[used:]
	}
	if total != 90 {
		t.Fatalf("%d events used", total)
	}
}

func TestIdempotentRetryOnServerError(t *testing.T) {
	w := newWire(t)
	w.script = []int{500, 200}
	c, d := newClient(t, w)
	_, run := c.StartRun(context.Background(), "a")
	if !run.End(StatusSuccess, nil) {
		t.Fatal("the retry should have delivered")
	}
	reqs := w.requests()
	if len(reqs) != 2 || !bytes.Equal(reqs[0].Body, reqs[1].Body) {
		t.Fatalf("%d requests, identical=%v", len(reqs), len(reqs) == 2 && bytes.Equal(reqs[0].Body, reqs[1].Body))
	}
	if !strings.Contains(d.text(), "HTTP status 500") {
		t.Errorf("debug: %q", d.text())
	}
}

func TestRetriesExactlyOnce(t *testing.T) {
	w := newWire(t)
	w.script = []int{503, 503, 503, 503}
	c, _ := newClient(t, w)
	_, run := c.StartRun(context.Background(), "a")
	if run.End(StatusSuccess, nil) {
		t.Fatal("End must report the failure")
	}
	if n := len(w.requests()); n != 2 {
		t.Fatalf("%d requests, want 2", n)
	}
}

func TestClientErrorsAreNotRetried(t *testing.T) {
	for _, status := range []int{400, 401, 413, 422, 429} {
		w := newWire(t)
		w.script = []int{status, status}
		c, _ := newClient(t, w)
		_, run := c.StartRun(context.Background(), "a")
		if run.End(StatusSuccess, nil) {
			t.Fatalf("%d should fail", status)
		}
		if n := len(w.requests()); n != 1 {
			t.Fatalf("status %d: %d requests, want 1", status, n)
		}
	}
}

func TestRetryOnDroppedConnection(t *testing.T) {
	w := newWire(t)
	w.script = []int{0, 200}
	c, _ := newClient(t, w)
	_, run := c.StartRun(context.Background(), "a")
	if !run.End(StatusSuccess, nil) {
		t.Fatal("the repeat should have delivered")
	}
	if n := len(w.requests()); n != 2 {
		t.Fatalf("%d requests", n)
	}
}

func TestSlowBackendTimesOutAndRetriesOnce(t *testing.T) {
	w := newWire(t)
	w.delay = 300 * time.Millisecond
	c, _ := newClient(t, w)
	c.timeout = 40 * time.Millisecond
	_, run := c.StartRun(context.Background(), "a")
	began := time.Now()
	if run.End(StatusSuccess, nil) {
		t.Fatal("should fail")
	}
	if time.Since(began) > 2*time.Second {
		t.Fatal("End waited too long")
	}
	time.Sleep(400 * time.Millisecond) // let the handlers record
	if n := len(w.requests()); n != 2 {
		t.Fatalf("%d requests", n)
	}
}

func TestFailuresAreSwallowed(t *testing.T) {
	dead := httptest.NewServer(http.NotFoundHandler())
	deadURL := dead.URL
	dead.Close() // connection refused from now on
	for name, base := range map[string]string{
		"refused": deadURL, "unroutable": "http://127.0.0.1:1", "malformed": "://bad url", "no scheme": "nonsense",
	} {
		d := &debugLog{}
		c, err := New(Options{APIKey: "kvq_x", BackendURL: base, Debug: d.log, Timeout: 200 * time.Millisecond})
		if err != nil {
			t.Fatal(err)
		}
		c.retryDelay = time.Millisecond
		ctx, run := c.StartRun(context.Background(), "a")
		got := run.Tool(ctx, "t", func(context.Context) error { return nil })
		if got != nil {
			t.Errorf("%s: host-visible result changed", name)
		}
		if run.End(StatusSuccess, nil) {
			t.Errorf("%s: End should report false", name)
		}
		if strings.Contains(d.text(), base) && base != "nonsense" {
			t.Errorf("%s: the URL leaked into the debug log: %s", name, d.text())
		}
	}
}

func TestAPanickingDebugLoggerIsContained(t *testing.T) {
	w := newWire(t)
	w.script = []int{500, 500}
	c, err := New(Options{APIKey: "kvq_x", BackendURL: w.srv.URL, Debug: func(string, ...any) { panic("logger exploded") }})
	if err != nil {
		t.Fatal(err)
	}
	c.retryDelay = time.Millisecond
	ctx, run := c.StartRun(context.Background(), canaries["label"])
	_ = run.Tool(ctx, "t", func(context.Context) error { return nil })
	run.LLMCall(ctx, LLMCall{Operation: "nope"})
	run.End(StatusSuccess, nil)
	run.End(StatusSuccess, nil)
}

func TestAPIKeyIsRequiredAndNeverLogged(t *testing.T) {
	t.Setenv("KIVVIQ_API_KEY", "")
	if _, err := New(Options{}); err == nil {
		t.Fatal("a missing key is the one error New returns")
	}
	if _, err := New(Options{APIKey: "   "}); err == nil {
		t.Fatal("a blank key is missing")
	}
	w := newWire(t)
	w.script = []int{500, 500}
	c, d := newClient(t, w)
	_, run := c.StartRun(context.Background(), "a")
	run.End(StatusSuccess, nil)
	if strings.Contains(d.text(), "kvq_testkey_for_unit_tests") {
		t.Error("the API key reached the debug log")
	}
}

func TestEnvironmentVariables(t *testing.T) {
	w := newWire(t)
	t.Setenv("KIVVIQ_API_KEY", "kvq_from_env")
	t.Setenv("KIVVIQ_BACKEND_URL", w.srv.URL)
	t.Setenv("KIVVIQ_ENVIRONMENT", "staging")
	c, err := New(Options{})
	if err != nil {
		t.Fatal(err)
	}
	_, run := c.StartRun(context.Background(), "a")
	run.End(StatusSuccess, nil)
	if w.requests()[0].Auth != "Bearer kvq_from_env" || w.ofType("AGENT_START")[0]["environment"] != "staging" {
		t.Errorf("%+v", w.requests()[0])
	}
}

func TestDefaultsAndClose(t *testing.T) {
	t.Setenv("KIVVIQ_BACKEND_URL", "")
	c, err := New(Options{APIKey: "kvq_x"})
	if err != nil {
		t.Fatal(err)
	}
	if c.base != "https://kivviq.ethiodeploy.app" || c.timeout != 5*time.Second {
		t.Errorf("defaults: %s %s", c.base, c.timeout)
	}
	c.Close()
}
