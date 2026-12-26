package kivviq

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"
)

// canaries are unique private-looking strings. None may ever appear on the
// wire or in a log line.
var canaries = map[string]string{
	"prompt":      "CANARY-PROMPT-7f3a91",
	"system":      "CANARY-SYSTEM-2b8c44",
	"response":    "CANARY-RESPONSE-91d0e5",
	"tool_arg":    "CANARY-TOOLARG-5a6f12",
	"tool_result": "CANARY-TOOLRESULT-c3e870",
	"exception":   "CANARY-EXCEPTION-48b2d9",
	"email":       "jane.doe.CANARY@example.com",
	"label":       "CANARY customer Jane Doe",
	"panic":       "CANARY-PANIC-0d9e61",
	"stop":        "CANARY-STOP-17c3ab free text",
	"code":        "CANARY-CODE-93ab22 free text",
}

type recorded struct {
	Path, Auth, ContentType, SDKHeader string
	Body                               []byte
}

// wire is a local backend that records every request, byte for byte.
type wire struct {
	t      *testing.T
	srv    *httptest.Server
	mu     sync.Mutex
	reqs   []recorded
	script []int         // statuses for the next requests; 0 = drop the connection
	delay  time.Duration // handler sleep before answering
}

func newWire(t *testing.T) *wire {
	w := &wire{t: t}
	w.srv = httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		w.mu.Lock()
		w.reqs = append(w.reqs, recorded{r.URL.Path, r.Header.Get("Authorization"), r.Header.Get("Content-Type"), r.Header.Get("X-Kivviq-SDK-Version"), body})
		status := 200
		if len(w.script) > 0 {
			status, w.script = w.script[0], w.script[1:]
		}
		delay := w.delay
		w.mu.Unlock()
		if delay > 0 {
			time.Sleep(delay)
		}
		if status == 0 {
			if hj, ok := rw.(http.Hijacker); ok {
				conn, _, _ := hj.Hijack()
				conn.Close()
				return
			}
		}
		rw.Header().Set("Content-Type", "application/json")
		rw.WriteHeader(status)
		_, _ = rw.Write([]byte(`{"accepted":0}`))
	}))
	t.Cleanup(w.srv.Close)
	return w
}

func (w *wire) requests() []recorded {
	w.mu.Lock()
	defer w.mu.Unlock()
	return append([]recorded(nil), w.reqs...)
}

// events returns every event sent, in order, decoded loosely.
func (w *wire) events() []map[string]any {
	var out []map[string]any
	for _, r := range w.requests() {
		var b struct {
			Events []map[string]any `json:"events"`
		}
		if err := json.Unmarshal(r.Body, &b); err != nil {
			w.t.Fatalf("a request body is not JSON: %v", err)
		}
		out = append(out, b.Events...)
	}
	return out
}

func (w *wire) ofType(typ string) []map[string]any {
	var out []map[string]any
	for _, e := range w.events() {
		if e["type"] == typ {
			out = append(out, e)
		}
	}
	return out
}

func (w *wire) types() []string {
	var out []string
	for _, e := range w.events() {
		out = append(out, e["type"].(string))
	}
	return out
}

// raw is everything the backend saw: bodies, paths and headers.
func (w *wire) raw() string {
	var b strings.Builder
	for _, r := range w.requests() {
		fmt.Fprintf(&b, "%s\n%s\n%s\n%s\n%s\n", r.Path, r.Auth, r.ContentType, r.SDKHeader, r.Body)
	}
	return b.String()
}

type debugLog struct {
	mu    sync.Mutex
	lines []string
}

func (d *debugLog) log(format string, args ...any) {
	d.mu.Lock()
	d.lines = append(d.lines, fmt.Sprintf(format, args...))
	d.mu.Unlock()
}

func (d *debugLog) text() string {
	d.mu.Lock()
	defer d.mu.Unlock()
	return strings.Join(d.lines, "\n")
}

func newClient(t *testing.T, w *wire) (*Client, *debugLog) {
	t.Helper()
	d := &debugLog{}
	c, err := New(Options{APIKey: "kvq_testkey_for_unit_tests", BackendURL: w.srv.URL, Environment: "production", Debug: d.log, Timeout: 2 * time.Second})
	if err != nil {
		t.Fatal(err)
	}
	c.retryDelay = time.Millisecond
	return c, d
}

func assertNoCanaries(t *testing.T, where, haystack string) {
	t.Helper()
	for name, value := range canaries {
		if strings.Contains(haystack, value) {
			t.Errorf("canary %q leaked into %s", name, where)
		}
	}
}

// ── A small validator for schemas/telemetry-v1.schema.json ──────

func loadSchema(t *testing.T) map[string]any {
	t.Helper()
	raw, err := os.ReadFile("../schemas/telemetry-v1.schema.json")
	if err != nil {
		t.Skip("the shared schema is not next to this module: " + err.Error())
	}
	var s map[string]any
	if err := json.Unmarshal(raw, &s); err != nil {
		t.Fatal(err)
	}
	return s
}

// validateEvent checks one decoded event against the schema's definition for its type.
func validateEvent(schema map[string]any, ev map[string]any) []string {
	var problems []string
	defs := schema["$defs"].(map[string]any)
	typ, _ := ev["type"].(string)
	def, ok := defs[typ].(map[string]any)
	if !ok {
		return []string{"unknown type " + typ}
	}
	props := def["properties"].(map[string]any)
	for key := range ev {
		if _, ok := props[key]; !ok {
			problems = append(problems, typ+": field not in schema: "+key)
		}
	}
	for _, r := range def["required"].([]any) {
		if _, ok := ev[r.(string)]; !ok {
			problems = append(problems, typ+": missing required field "+r.(string))
		}
	}
	for key, value := range ev {
		spec, ok := props[key].(map[string]any)
		if !ok {
			continue
		}
		if c, has := spec["const"]; has && fmt.Sprint(c) != fmt.Sprint(value) {
			problems = append(problems, key+": const mismatch")
		}
		if en, has := spec["enum"].([]any); has {
			found := false
			for _, e := range en {
				found = found || e == value
			}
			if !found {
				problems = append(problems, key+": not in enum")
			}
		}
		switch v := value.(type) {
		case string:
			if p, has := spec["pattern"].(string); has && !regexp.MustCompile(p).MatchString(v) {
				problems = append(problems, key+": pattern mismatch")
			}
			if not, has := spec["not"].(map[string]any); has {
				for _, alt := range not["anyOf"].([]any) {
					if regexp.MustCompile(alt.(map[string]any)["pattern"].(string)).MatchString(v) {
						problems = append(problems, key+": looks like private data")
					}
				}
			}
		case float64:
			if _, isConst := spec["const"]; !isConst && spec["type"] != "integer" || v != float64(int64(v)) {
				problems = append(problems, key+": not an integer")
			}
			if min, has := spec["minimum"].(float64); has && v < min {
				problems = append(problems, key+": below minimum")
			}
			if max, has := spec["maximum"].(float64); has && v > max {
				problems = append(problems, key+": above maximum")
			}
		case bool:
			if spec["type"] != "boolean" {
				problems = append(problems, key+": not a boolean")
			}
		default:
			problems = append(problems, key+": unexpected JSON type")
		}
	}
	return problems
}

// validateBatchBody checks a whole request body.
func validateBatchBody(schema map[string]any, body []byte) []string {
	var b map[string]any
	if err := json.Unmarshal(body, &b); err != nil {
		return []string{"body is not JSON"}
	}
	var problems []string
	if len(b) != 2 || b["schema_version"] != float64(1) {
		problems = append(problems, "bad envelope")
	}
	events, _ := b["events"].([]any)
	if len(events) < 1 || len(events) > 100 {
		problems = append(problems, fmt.Sprintf("bad event count %d", len(events)))
	}
	for _, e := range events {
		m, _ := e.(map[string]any)
		problems = append(problems, validateEvent(schema, m)...)
	}
	return problems
}

func mustJSON(t *testing.T, v any) []byte {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func checkFieldNames(t *testing.T, v any, allowed map[string]bool) {
	t.Helper()
	rt := reflect.TypeOf(v)
	for i := 0; i < rt.NumField(); i++ {
		if !allowed[rt.Field(i).Name] {
			t.Errorf("%s has an unreviewed field %s", rt.Name(), rt.Field(i).Name)
		}
	}
	if rt.NumField() != len(allowed) {
		t.Errorf("%s has %d fields, the reviewed list has %d", rt.Name(), rt.NumField(), len(allowed))
	}
}

func jsonUnmarshal(b []byte, v any) error { return json.Unmarshal(b, v) }
