package kivviq

import (
	"encoding/json"
	"reflect"
	"regexp"
	"sort"
	"strings"
	"testing"
	"time"
)

var testHeader = eventHeader{RunID: strings.Repeat("a", 32), TraceID: strings.Repeat("b", 32), SpanID: strings.Repeat("c", 16)}

func boolPtr(b bool) *bool { return &b }

// maximal has every allowed field of each type set to a valid value.
func maximal() map[eventType]fields {
	return map[eventType]fields{
		typeAgentStart: agentStartFields{AgentName: "support-agent", Environment: "production"},
		typeAgentEnd:   agentEndFields{Status: "error", DurationMS: 1200, ErrorCategory: "timeout"},
		typeLLMRequest: llmRequestFields{Provider: "openai", Model: "gpt-4o-mini", Operation: "chat", ToolsAvailableCount: Int(2)},
		typeLLMResponse: llmResponseFields{Status: "error", DurationMS: 800, TokensIn: Int(10), TokensOut: Int(20), TokensTotal: Int(30),
			StopReason: "stop", ToolCallsRequestedCount: Int(0), ErrorCategory: "rate_limit", ErrorCode: "429"},
		typeToolStart: toolStartFields{ToolName: "web_search"},
		typeToolEnd:   toolEndFields{ToolName: "web_search", Status: "error", DurationMS: 50, ErrorCategory: "timeout", ErrorCode: "504"},
		typeError:     errorFields{Category: "rate_limit", Code: "429", ExceptionClass: "RateLimitError", Retryable: boolPtr(true)},
		typeRetry:     retryFields{Attempt: 2, ReasonCategory: "rate_limit", DelayMS: Int(500)},
	}
}

// The allowlist, written out by hand and independent of the code under test.
var allowlist = map[eventType][]string{
	typeAgentStart:  {"agent_name", "environment"},
	typeAgentEnd:    {"status", "duration_ms", "error_category"},
	typeLLMRequest:  {"provider", "model", "operation", "tools_available_count"},
	typeLLMResponse: {"status", "duration_ms", "tokens_in", "tokens_out", "tokens_total", "stop_reason", "tool_calls_requested_count", "error_category", "error_code"},
	typeToolStart:   {"tool_name"},
	typeToolEnd:     {"tool_name", "status", "duration_ms", "error_category", "error_code"},
	typeError:       {"category", "code", "exception_class", "retryable"},
	typeRetry:       {"attempt", "reason_category", "delay_ms"},
}

var headerKeys = []string{"schema_version", "event_id", "run_id", "trace_id", "span_id", "parent_span_id", "type", "timestamp", "sdk_name", "sdk_version"}

func keysOf(t *testing.T, e event) []string {
	t.Helper()
	var m map[string]any
	if err := json.Unmarshal(mustJSON(t, e), &m); err != nil {
		t.Fatal(err)
	}
	var keys []string
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

func sorted(in ...[]string) []string {
	var out []string
	for _, s := range in {
		out = append(out, s...)
	}
	sort.Strings(out)
	return out
}

func TestEveryTypeHasAnAllowlistAndAnExample(t *testing.T) {
	if len(maximal()) != 8 || len(allowlist) != 8 {
		t.Fatal("the approved set is exactly eight event types")
	}
}

func TestEachTypeEmitsExactlyItsAllowlist(t *testing.T) {
	h := testHeader
	h.ParentSpanID = strings.Repeat("d", 16)
	for typ, f := range maximal() {
		e, err := buildEvent(h, f)
		if err != nil {
			t.Fatalf("%s: %v", typ, err)
		}
		want := sorted(headerKeys, allowlist[typ])
		if got := keysOf(t, e); !reflect.DeepEqual(got, want) {
			t.Errorf("%s: keys\n got %v\nwant %v", typ, got, want)
		}
		if e.Type != typ || e.SDKName != "go" || e.SDKVersion != "0.3.0" || e.SchemaVersion != 1 {
			t.Errorf("%s: header %+v", typ, e)
		}
	}
}

// The wire struct must have no field outside header + the union of the allowlists,
// and no field name that sounds like content.
func TestWireStructHasNoContentFields(t *testing.T) {
	allowed := map[string]bool{}
	for _, k := range headerKeys {
		allowed[k] = true
	}
	for _, keys := range allowlist {
		for _, k := range keys {
			allowed[k] = true
		}
	}
	forbidden := regexp.MustCompile(`(?i)prompt|message|response$|content|argument|input|output|result|payload|metadata|text|body|data|trace$|stack|context|document|query|user|email`)
	rt := reflect.TypeOf(event{})
	for i := 0; i < rt.NumField(); i++ {
		tag := strings.Split(rt.Field(i).Tag.Get("json"), ",")[0]
		if !allowed[tag] {
			t.Errorf("event has a field %q (%s) that no type is allowed to send", rt.Field(i).Name, tag)
		}
		if forbidden.MatchString(tag) && tag != "trace_id" {
			t.Errorf("event field %q looks like content", tag)
		}
	}
}

// Fields structs may hold only strings, integers, optional integers and optional booleans:
// no maps, slices, interfaces or byte buffers that could smuggle a payload.
func TestFieldsStructsHoldOnlyScalars(t *testing.T) {
	for typ, f := range maximal() {
		rt := reflect.TypeOf(f)
		for i := 0; i < rt.NumField(); i++ {
			ft := rt.Field(i).Type
			ok := ft.Kind() == reflect.String || ft.Kind() == reflect.Int64 ||
				(ft.Kind() == reflect.Ptr && (ft.Elem().Kind() == reflect.Int || ft.Elem().Kind() == reflect.Bool))
			if !ok {
				t.Errorf("%s.%s has type %s", typ, rt.Field(i).Name, ft)
			}
		}
	}
}

func TestEventsMatchTheSharedSchema(t *testing.T) {
	schema := loadSchema(t)
	h := testHeader
	h.ParentSpanID = strings.Repeat("d", 16)
	var batch []event
	for _, f := range maximal() {
		e, err := buildEvent(h, f)
		if err != nil {
			t.Fatal(err)
		}
		batch = append(batch, e)
	}
	body, used := encodeBatch(batch)
	if used != 8 {
		t.Fatalf("used %d", used)
	}
	if problems := validateBatchBody(schema, body); len(problems) > 0 {
		t.Fatal(problems)
	}
}

type unknownFields struct{}

func (unknownFields) eventType() eventType { return "USER_INPUT" }
func (unknownFields) apply(*event) error   { return nil }

func TestOldContentEventTypesAreGone(t *testing.T) {
	for _, old := range []eventType{"USER_INPUT", "OUTPUT", "LLM_CALL", "TOOL_CALL", "LOG", ""} {
		if _, err := buildEvent(testHeader, typed{old}); err == nil {
			t.Errorf("%q should not be buildable", old)
		}
	}
	if _, err := buildEvent(testHeader, unknownFields{}); err == nil {
		t.Error("an unknown type must be refused")
	}
}

type typed struct{ t eventType }

func (f typed) eventType() eventType { return f.t }
func (typed) apply(*event) error     { return nil }

func TestRefusals(t *testing.T) {
	bad := []fields{
		toolStartFields{}, // missing required
		toolStartFields{ToolName: canaries["label"]},                                        // not a label
		agentStartFields{AgentName: canaries["email"]},                                      // email
		toolEndFields{ToolName: "x", Status: "maybe", DurationMS: 1},                        // bad enum
		toolEndFields{ToolName: "x", Status: "success", DurationMS: -1},                     // below range
		toolEndFields{ToolName: "x", Status: "success", DurationMS: 86_400_001},             // above range
		agentEndFields{Status: "banana", DurationMS: 1},                                     // bad status
		llmRequestFields{Provider: "openai", Model: "gpt-4o", Operation: "write-me-a-poem"}, // bad operation
		llmRequestFields{Provider: "some customer", Model: "gpt-4o", Operation: "chat"},     // provider not in list
		errorFields{Category: "because the user typed something"},                           // category not in list
		retryFields{Attempt: 0, ReasonCategory: "timeout"},                                  // attempt below 1
		retryFields{Attempt: 1001, ReasonCategory: "timeout"},                               // attempt above 1000
		retryFields{Attempt: 1, ReasonCategory: canaries["prompt"]},                         // free text category
	}
	for i, f := range bad {
		if _, err := buildEvent(testHeader, f); err == nil {
			t.Errorf("case %d (%s) should be refused", i, f.eventType())
		}
	}
}

func TestErrorsNameFieldsButNeverValues(t *testing.T) {
	_, err := buildEvent(testHeader, toolStartFields{ToolName: canaries["email"]})
	if err == nil || strings.Contains(err.Error(), canaries["email"]) || !strings.Contains(err.Error(), "tool_name") {
		t.Fatalf("error %v", err)
	}
}

func TestBadIdentifiersAreRefused(t *testing.T) {
	for _, h := range []eventHeader{
		{RunID: "nope", TraceID: testHeader.TraceID, SpanID: testHeader.SpanID},
		{RunID: testHeader.RunID, TraceID: "A" + strings.Repeat("b", 31), SpanID: testHeader.SpanID},
		{RunID: testHeader.RunID, TraceID: testHeader.TraceID, SpanID: "short"},
		{RunID: testHeader.RunID, TraceID: testHeader.TraceID, SpanID: testHeader.SpanID, ParentSpanID: "short"},
	} {
		if _, err := buildEvent(h, toolStartFields{ToolName: "x"}); err == nil {
			t.Errorf("header %+v should be refused", h)
		}
	}
}

func TestInvalidOptionalFieldsAreDroppedNotFatal(t *testing.T) {
	e, err := buildEvent(testHeader, llmResponseFields{
		Status: "success", DurationMS: 1, TokensIn: Int(-5), TokensOut: Int(2_000_000_000),
		ErrorCode: canaries["email"], StopReason: "whatever", ErrorCategory: canaries["prompt"], TokensTotal: Int(3),
	})
	if err != nil {
		t.Fatal(err)
	}
	if e.TokensIn != nil || e.TokensOut != nil || e.ErrorCode != "" || e.StopReason != "" || e.ErrorCategory != "" {
		t.Errorf("invalid optional values were kept: %+v", e)
	}
	if e.TokensTotal == nil || *e.TokensTotal != 3 {
		t.Error("a valid optional value was lost")
	}
	assertNoCanaries(t, "event", string(mustJSON(t, e)))
}

func TestZeroCountsAreKept(t *testing.T) {
	e, _ := buildEvent(testHeader, llmResponseFields{Status: "success", DurationMS: 0, TokensIn: Int(0), TokensOut: Int(0)})
	got := string(mustJSON(t, e))
	for _, want := range []string{`"duration_ms":0`, `"tokens_in":0`, `"tokens_out":0`} {
		if !strings.Contains(got, want) {
			t.Errorf("%s missing from %s", want, got)
		}
	}
}

func TestOmittedOptionalsAreAbsent(t *testing.T) {
	e, _ := buildEvent(testHeader, agentStartFields{AgentName: "a"})
	if strings.Contains(string(mustJSON(t, e)), "environment") {
		t.Error("an empty environment must be omitted")
	}
}

func TestIdentifiersAndTimestamps(t *testing.T) {
	seen := map[string]bool{}
	for i := 0; i < 200; i++ {
		e, _ := buildEvent(testHeader, toolStartFields{ToolName: "x"})
		if !id32RE.MatchString(e.EventID) || seen[e.EventID] {
			t.Fatalf("event id %q is malformed or repeated", e.EventID)
		}
		seen[e.EventID] = true
	}
	if !id32RE.MatchString(newID()) || !id16RE.MatchString(newSpanID()) {
		t.Error("identifier shapes")
	}
	e, _ := buildEvent(eventHeader{RunID: testHeader.RunID, TraceID: testHeader.TraceID, SpanID: testHeader.SpanID,
		Time: time.Date(2026, 3, 4, 5, 6, 7, 89_000_000, time.FixedZone("x", 3600))}, toolStartFields{ToolName: "x"})
	if e.Timestamp != "2026-03-04T04:06:07.089Z" {
		t.Errorf("timestamp %q", e.Timestamp)
	}
}
