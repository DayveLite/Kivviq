package kivviq

// Typed telemetry events.
//
// This is the only way an event is built. Each event type has its own struct
// with a fixed list of fields; there is no field anywhere that can carry a
// prompt, a response, a tool argument or a tool result, and nothing here
// accepts a map, an interface{} or a free-form string that is not checked
// against a pattern or a fixed list first.
//
// The rules mirror schemas/telemetry-v1.schema.json, and a test checks every
// event this file can produce against that schema.

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	mrand "math/rand"
	"regexp"
	"time"
)

type eventType string

const (
	typeAgentStart  eventType = "AGENT_START"
	typeAgentEnd    eventType = "AGENT_END"
	typeLLMRequest  eventType = "LLM_REQUEST"
	typeLLMResponse eventType = "LLM_RESPONSE"
	typeToolStart   eventType = "TOOL_START"
	typeToolEnd     eventType = "TOOL_END"
	typeError       eventType = "ERROR"
	typeRetry       eventType = "RETRY"
)

const schemaVersion = 1

// event is the wire form. Every field is a string checked against a pattern or
// a list, an integer checked against a range, or a boolean. Which of them may
// be set for a given type is decided by that type's fields struct below.
type event struct {
	SchemaVersion int       `json:"schema_version"`
	EventID       string    `json:"event_id"`
	RunID         string    `json:"run_id"`
	TraceID       string    `json:"trace_id"`
	SpanID        string    `json:"span_id"`
	ParentSpanID  string    `json:"parent_span_id,omitempty"`
	Type          eventType `json:"type"`
	Timestamp     string    `json:"timestamp"`
	SDKName       string    `json:"sdk_name"`
	SDKVersion    string    `json:"sdk_version"`

	AgentName               string `json:"agent_name,omitempty"`
	Environment             string `json:"environment,omitempty"`
	Status                  string `json:"status,omitempty"`
	DurationMS              *int   `json:"duration_ms,omitempty"`
	ErrorCategory           string `json:"error_category,omitempty"`
	ErrorCode               string `json:"error_code,omitempty"`
	Provider                string `json:"provider,omitempty"`
	Model                   string `json:"model,omitempty"`
	Operation               string `json:"operation,omitempty"`
	ToolsAvailableCount     *int   `json:"tools_available_count,omitempty"`
	TokensIn                *int   `json:"tokens_in,omitempty"`
	TokensOut               *int   `json:"tokens_out,omitempty"`
	TokensTotal             *int   `json:"tokens_total,omitempty"`
	StopReason              string `json:"stop_reason,omitempty"`
	ToolCallsRequestedCount *int   `json:"tool_calls_requested_count,omitempty"`
	ToolName                string `json:"tool_name,omitempty"`
	Category                string `json:"category,omitempty"`
	Code                    string `json:"code,omitempty"`
	ExceptionClass          string `json:"exception_class,omitempty"`
	Retryable               *bool  `json:"retryable,omitempty"`
	Attempt                 *int   `json:"attempt,omitempty"`
	ReasonCategory          string `json:"reason_category,omitempty"`
	DelayMS                 *int   `json:"delay_ms,omitempty"`
}

// fieldError says which field was refused. It never carries the value.
type fieldError struct{ field string }

func (e *fieldError) Error() string { return "field refused: " + e.field }

var errBadID = errors.New("bad identifier")

// fields is implemented by one struct per event type. apply copies the
// validated values into the event: an invalid required field is an error (the
// event is dropped), an invalid optional field is skipped so one odd value
// does not cost the whole event.
type fields interface {
	eventType() eventType
	apply(e *event) error
}

// ── Field validators ────────────────────────────────────────────

func reqString(dst *string, name, value string, ok func(string) bool) error {
	if !ok(value) {
		return &fieldError{name}
	}
	*dst = value
	return nil
}

func optString(dst *string, value string, ok func(string) bool) {
	if value != "" && ok(value) {
		*dst = value
	}
}

func reqInt(dst **int, name string, value int64, lo, hi int64) error {
	n, ok := safeInt(value, lo, hi)
	if !ok {
		return &fieldError{name}
	}
	*dst = &n
	return nil
}

func optInt(dst **int, value *int, lo, hi int64) {
	if value == nil {
		return
	}
	if n, ok := safeInt(int64(*value), lo, hi); ok {
		*dst = &n
	}
}

func labelOK(s string) bool { return isSafeLabel(s) }
func envOK(s string) bool   { return isSafe(s, envRE) }
func codeOK(s string) bool  { return isSafe(s, codeRE) }
func classOK(s string) bool { return isSafe(s, classRE) }
func inSet(set map[string]struct{}) func(string) bool {
	return func(s string) bool { _, ok := set[s]; return ok }
}

var (
	statusOK      = inSet(setOf("success", "error"))
	agentStatusOK = inSet(setOf("success", "error", "cancelled"))
	categoryOK    = inSet(categories)
	providerOK    = inSet(providers)
	stopOK        = inSet(stopReasons)
	operationOK   = inSet(setOf("chat", "completion", "embedding"))
)

const (
	maxDurationMS = 86_400_000
)

// ── One struct per event type ───────────────────────────────────

type agentStartFields struct {
	AgentName   string
	Environment string
}

func (agentStartFields) eventType() eventType { return typeAgentStart }
func (f agentStartFields) apply(e *event) error {
	if err := reqString(&e.AgentName, "agent_name", f.AgentName, labelOK); err != nil {
		return err
	}
	optString(&e.Environment, f.Environment, envOK)
	return nil
}

type agentEndFields struct {
	Status        string
	DurationMS    int64
	ErrorCategory string
}

func (agentEndFields) eventType() eventType { return typeAgentEnd }
func (f agentEndFields) apply(e *event) error {
	if err := reqString(&e.Status, "status", f.Status, agentStatusOK); err != nil {
		return err
	}
	if err := reqInt(&e.DurationMS, "duration_ms", f.DurationMS, 0, maxDurationMS); err != nil {
		return err
	}
	optString(&e.ErrorCategory, f.ErrorCategory, categoryOK)
	return nil
}

type llmRequestFields struct {
	Provider            string
	Model               string
	Operation           string
	ToolsAvailableCount *int
}

func (llmRequestFields) eventType() eventType { return typeLLMRequest }
func (f llmRequestFields) apply(e *event) error {
	if err := reqString(&e.Provider, "provider", f.Provider, providerOK); err != nil {
		return err
	}
	if err := reqString(&e.Model, "model", f.Model, labelOK); err != nil {
		return err
	}
	if err := reqString(&e.Operation, "operation", f.Operation, operationOK); err != nil {
		return err
	}
	optInt(&e.ToolsAvailableCount, f.ToolsAvailableCount, 0, 10_000)
	return nil
}

type llmResponseFields struct {
	Status                  string
	DurationMS              int64
	TokensIn                *int
	TokensOut               *int
	TokensTotal             *int
	StopReason              string
	ToolCallsRequestedCount *int
	ErrorCategory           string
	ErrorCode               string
}

func (llmResponseFields) eventType() eventType { return typeLLMResponse }
func (f llmResponseFields) apply(e *event) error {
	if err := reqString(&e.Status, "status", f.Status, statusOK); err != nil {
		return err
	}
	if err := reqInt(&e.DurationMS, "duration_ms", f.DurationMS, 0, maxDurationMS); err != nil {
		return err
	}
	optInt(&e.TokensIn, f.TokensIn, 0, 1_000_000_000)
	optInt(&e.TokensOut, f.TokensOut, 0, 1_000_000_000)
	optInt(&e.TokensTotal, f.TokensTotal, 0, 2_000_000_000)
	optString(&e.StopReason, f.StopReason, stopOK)
	optInt(&e.ToolCallsRequestedCount, f.ToolCallsRequestedCount, 0, 10_000)
	optString(&e.ErrorCategory, f.ErrorCategory, categoryOK)
	optString(&e.ErrorCode, f.ErrorCode, codeOK)
	return nil
}

type toolStartFields struct {
	ToolName string
}

func (toolStartFields) eventType() eventType { return typeToolStart }
func (f toolStartFields) apply(e *event) error {
	return reqString(&e.ToolName, "tool_name", f.ToolName, labelOK)
}

type toolEndFields struct {
	ToolName      string
	Status        string
	DurationMS    int64
	ErrorCategory string
	ErrorCode     string
}

func (toolEndFields) eventType() eventType { return typeToolEnd }
func (f toolEndFields) apply(e *event) error {
	if err := reqString(&e.ToolName, "tool_name", f.ToolName, labelOK); err != nil {
		return err
	}
	if err := reqString(&e.Status, "status", f.Status, statusOK); err != nil {
		return err
	}
	if err := reqInt(&e.DurationMS, "duration_ms", f.DurationMS, 0, maxDurationMS); err != nil {
		return err
	}
	optString(&e.ErrorCategory, f.ErrorCategory, categoryOK)
	optString(&e.ErrorCode, f.ErrorCode, codeOK)
	return nil
}

type errorFields struct {
	Category       string
	Code           string
	ExceptionClass string
	Retryable      *bool
}

func (errorFields) eventType() eventType { return typeError }
func (f errorFields) apply(e *event) error {
	if err := reqString(&e.Category, "category", f.Category, categoryOK); err != nil {
		return err
	}
	optString(&e.Code, f.Code, codeOK)
	optString(&e.ExceptionClass, f.ExceptionClass, classOK)
	if f.Retryable != nil {
		b := *f.Retryable
		e.Retryable = &b
	}
	return nil
}

type retryFields struct {
	Attempt        int64
	ReasonCategory string
	DelayMS        *int
}

func (retryFields) eventType() eventType { return typeRetry }
func (f retryFields) apply(e *event) error {
	if err := reqInt(&e.Attempt, "attempt", f.Attempt, 1, 1000); err != nil {
		return err
	}
	if err := reqString(&e.ReasonCategory, "reason_category", f.ReasonCategory, categoryOK); err != nil {
		return err
	}
	optInt(&e.DelayMS, f.DelayMS, 0, 3_600_000)
	return nil
}

// ── Identifiers, timestamps, building ───────────────────────────

var (
	id32RE = regexp.MustCompile(`^[0-9a-f]{32}$`)
	id16RE = regexp.MustCompile(`^[0-9a-f]{16}$`)
)

func randHex(nBytes int) string {
	b := make([]byte, nBytes)
	if _, err := rand.Read(b); err != nil {
		// crypto/rand does not fail in practice; identifiers only need to be unique.
		for i := range b {
			b[i] = byte(mrand.Intn(256))
		}
	}
	return hex.EncodeToString(b)
}

func newID() string     { return randHex(16) }
func newSpanID() string { return randHex(8) }

func isoTime(t time.Time) string {
	return t.UTC().Format("2006-01-02T15:04:05.000Z")
}

// clampMillis turns a duration into whole milliseconds inside the contract's bounds.
func clampMillis(d time.Duration) int64 {
	ms := d.Milliseconds()
	if ms < 0 {
		return 0
	}
	if ms > maxDurationMS {
		return maxDurationMS
	}
	return ms
}

type eventHeader struct {
	RunID        string
	TraceID      string
	SpanID       string
	ParentSpanID string
	Time         time.Time
}

// buildEvent builds one event, or returns an error. The error names a field
// but never carries a value.
func buildEvent(h eventHeader, f fields) (event, error) {
	switch f.eventType() {
	case typeAgentStart, typeAgentEnd, typeLLMRequest, typeLLMResponse,
		typeToolStart, typeToolEnd, typeError, typeRetry:
	default:
		return event{}, &fieldError{"type"}
	}
	if !id32RE.MatchString(h.RunID) || !id32RE.MatchString(h.TraceID) ||
		!id16RE.MatchString(h.SpanID) || (h.ParentSpanID != "" && !id16RE.MatchString(h.ParentSpanID)) {
		return event{}, errBadID
	}
	t := h.Time
	if t.IsZero() {
		t = time.Now()
	}
	e := event{
		SchemaVersion: schemaVersion,
		EventID:       newID(),
		RunID:         h.RunID,
		TraceID:       h.TraceID,
		SpanID:        h.SpanID,
		ParentSpanID:  h.ParentSpanID,
		Type:          f.eventType(),
		Timestamp:     isoTime(t),
		SDKName:       SDKName,
		SDKVersion:    SDKVersion,
	}
	if err := f.apply(&e); err != nil {
		return event{}, err
	}
	return e, nil
}
