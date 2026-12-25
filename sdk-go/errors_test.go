package kivviq

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
	"strings"
	"testing"
)

type statusMethodErr struct{ code int }

func (e *statusMethodErr) Error() string   { return "body text that must never be read" }
func (e *statusMethodErr) StatusCode() int { return e.code }

// apiError mirrors the shape of provider SDK errors: exported fields, no methods that matter.
type apiError struct {
	StatusCode int
	Code       string
	Type       string
	Message    string
}

func (e *apiError) Error() string { return e.Message }

type rateLimitError struct{}

func (rateLimitError) Error() string { return "x" }

type conformanceErr struct{ msg string }

func (e *conformanceErr) Error() string { return e.msg }

type netTimeoutErr struct{}

func (netTimeoutErr) Error() string   { return "x" }
func (netTimeoutErr) Timeout() bool   { return true }
func (netTimeoutErr) Temporary() bool { return true }

type netOtherErr struct{}

func (netOtherErr) Error() string   { return "x" }
func (netOtherErr) Timeout() bool   { return false }
func (netOtherErr) Temporary() bool { return true }

type weirdErr struct{}

func (weirdErr) Error() string { return "x" }

type validationFailure struct{}

func (validationFailure) Error() string { return "x" }

// tripwire records whether anything asked for its message.
type tripwire struct {
	read  *bool
	inner error
}

func (e tripwire) Error() string  { *e.read = true; return strings.Join(valuesOf(canaries), " ") }
func (e tripwire) String() string { *e.read = true; return canaries["exception"] }
func (e tripwire) Unwrap() error  { return e.inner }

func valuesOf(m map[string]string) []string {
	var out []string
	for _, v := range m {
		out = append(out, v)
	}
	return out
}

type panickyStatus struct{}

func (panickyStatus) Error() string   { return "x" }
func (panickyStatus) StatusCode() int { panic("probe exploded") }

type jane_doe_08012345678 struct{}

func (jane_doe_08012345678) Error() string { return "x" }

func TestStatusFromInterfaceAndField(t *testing.T) {
	for name, err := range map[string]error{
		"method":  &statusMethodErr{429},
		"field":   &apiError{StatusCode: 429, Message: canaries["exception"]},
		"wrapped": fmt.Errorf("calling model: %w: %s", &statusMethodErr{429}, canaries["prompt"]),
	} {
		info := categorizeError(err, ctxLLM)
		if info.Category != "rate_limit" || info.Code != "429" || !info.Retryable {
			t.Errorf("%s: got %+v", name, info)
		}
	}
}

func TestStatusMapping(t *testing.T) {
	for status, want := range map[int]string{
		401: "auth", 403: "auth", 408: "timeout", 504: "timeout", 429: "rate_limit",
		400: "validation", 404: "validation", 422: "validation", 500: "provider_error", 503: "provider_error",
	} {
		info := categorizeError(&statusMethodErr{status}, ctxLLM)
		if info.Category != want || info.Code != fmt.Sprint(status) {
			t.Errorf("status %d -> %+v, want %s", status, info, want)
		}
	}
	// An out-of-range or odd status is ignored rather than sent.
	for _, status := range []int{0, 99, 600, -5, 1 << 40} {
		if info := categorizeError(&statusMethodErr{status}, ctxLLM); info.Code != "" {
			t.Errorf("status %d produced code %q", status, info.Code)
		}
	}
	// 418 has a code but no category of its own, so the context bucket applies.
	if info := categorizeError(&statusMethodErr{418}, ctxTool); info.Category != "tool_error" || info.Code != "418" {
		t.Errorf("418: %+v", info)
	}
}

func TestRetryableFollowsCategoryAndStatus(t *testing.T) {
	if !categorizeError(&statusMethodErr{503}, ctxLLM).Retryable {
		t.Error("503 is retryable")
	}
	if categorizeError(&statusMethodErr{401}, ctxLLM).Retryable {
		t.Error("401 is not retryable")
	}
	if !categorizeError(context.DeadlineExceeded, ctxLLM).Retryable {
		t.Error("a timeout is retryable")
	}
}

func TestTimeoutsAndNetwork(t *testing.T) {
	cases := map[string]struct {
		err  error
		want string
	}{
		"deadline":         {context.DeadlineExceeded, "timeout"},
		"wrapped deadline": {fmt.Errorf("%s: %w", canaries["exception"], context.DeadlineExceeded), "timeout"},
		"joined deadline":  {errors.Join(errors.New("a"), context.DeadlineExceeded), "timeout"},
		"os deadline":      {os.ErrDeadlineExceeded, "timeout"},
		"timeout method":   {netTimeoutErr{}, "timeout"},
		"net.Error other":  {netOtherErr{}, "network"},
		"op error":         {&net.OpError{Op: "dial", Err: errors.New("refused")}, "network"},
		"url error":        {&url.Error{Op: "Post", URL: "http://x", Err: &net.OpError{Op: "dial", Err: errors.New("x")}}, "network"},
		"dns error":        {&net.DNSError{Err: "no such host", Name: "x"}, "network"},
		"by name":          {rateLimitError{}, "rate_limit"},
	}
	for name, c := range cases {
		if got := categorizeError(c.err, ctxInternal).Category; got != c.want {
			t.Errorf("%s: got %s, want %s", name, got, c.want)
		}
	}
}

func TestGenericBucketDependsOnContext(t *testing.T) {
	for ctx, want := range map[errContext]string{ctxLLM: "provider_error", ctxTool: "tool_error", ctxInternal: "unknown"} {
		if got := categorizeError(weirdErr{}, ctx).Category; got != want {
			t.Errorf("context %d: got %s, want %s", ctx, got, want)
		}
	}
	if got := categorizeError(validationFailure{}, ctxTool).Category; got != "tool_error" {
		t.Errorf("a validation-named error in a tool is a tool_error, got %s", got)
	}
	if got := categorizeError(validationFailure{}, ctxLLM).Category; got != "validation" {
		t.Errorf("got %s", got)
	}
	if got := categorizeError(nil, ctxTool); got.Category != "tool_error" {
		t.Errorf("nil: %+v", got)
	}
}

func TestClassNameComesFromTheConcreteType(t *testing.T) {
	cases := map[string]struct {
		err  error
		want string
	}{
		"pointer type": {&conformanceErr{"x"}, "conformanceErr"},
		"value type":   {weirdErr{}, "weirdErr"},
		"wrapped":      {fmt.Errorf("ctx: %w", weirdErr{}), "weirdErr"},
		"errors.New":   {errors.New("x"), "errorString"},
		"joined":       {errors.Join(weirdErr{}, errors.New("b")), "weirdErr"},
		"private name": {jane_doe_08012345678{}, "Error"},
		"panic":        {panicSignal{}, "panic"},
	}
	for name, c := range cases {
		if got := categorizeError(c.err, ctxInternal).Class; got != c.want {
			t.Errorf("%s: class %q, want %q", name, got, c.want)
		}
	}
}

func TestMessageIsNeverRead(t *testing.T) {
	read := false
	trip := tripwire{read: &read}
	errs := []error{
		trip,
		fmt.Errorf("wrapped: %w", tripwire{read: &read, inner: &statusMethodErr{500}}),
		errors.Join(trip, context.DeadlineExceeded),
		tripwire{read: &read, inner: &apiError{StatusCode: 429, Code: "rate_limit_exceeded", Message: canaries["prompt"]}},
	}
	read = false // building the wrapped errors above formats them; only categorizeError is under test
	for _, e := range errs {
		for _, ctx := range []errContext{ctxInternal, ctxLLM, ctxTool} {
			out := mustJSON(t, categorizeError(e, ctx))
			assertNoCanaries(t, "categorizeError output", string(out))
		}
	}
	if read {
		t.Fatal("categorizeError asked an error for its message")
	}
}

func TestProviderCodeOnlyFromTheFixedVocabulary(t *testing.T) {
	if got := categorizeError(&apiError{Code: "rate_limit_exceeded"}, ctxLLM).Code; got != "rate_limit_exceeded" {
		t.Errorf("code %q", got)
	}
	if got := categorizeError(&apiError{Type: "overloaded_error"}, ctxLLM).Code; got != "overloaded_error" {
		t.Errorf("type %q", got)
	}
	for _, free := range []string{canaries["code"], "please contact jane@example.com", "rate_limit_exceeded please"} {
		info := categorizeError(&apiError{Code: free, Type: free}, ctxLLM)
		if info.Code != "" {
			t.Errorf("free text %q became code %q", free, info.Code)
		}
		assertNoCanaries(t, "error info", string(mustJSON(t, info)))
	}
}

func TestProbingNeverPanics(t *testing.T) {
	var nilPtr *statusMethodErr
	for name, err := range map[string]error{"panicking probe": panickyStatus{}, "typed nil": nilPtr} {
		info := categorizeError(err, ctxTool)
		if info.Category == "" || info.Class == "" {
			t.Errorf("%s: empty result %+v", name, info)
		}
	}
}

func TestErrorInfoIsJSONSafe(t *testing.T) {
	info := categorizeError(&apiError{StatusCode: 500, Message: canaries["exception"]}, ctxLLM)
	var back map[string]any
	if err := json.Unmarshal(mustJSON(t, info), &back); err != nil {
		t.Fatal(err)
	}
}
