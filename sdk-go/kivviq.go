// Package kivviq records what your AI agent did, step by step, as metadata.
//
// Kivviq records when things happened, how long they took, which agent, model
// and tool names were involved, token counts, stop reasons and error
// categories. It never records prompts, system prompts, model responses, tool
// arguments, tool results, error messages, retrieved documents or any other
// payload. There is no function in this package that accepts such content, and
// every value that is sent is checked against the same rules as the backend's
// schema (see docs/TELEMETRY-CONTRACT.md) before it leaves your process.
//
// Telemetry never breaks your program: methods do not panic and do not return
// telemetry errors. If the backend is down or slow, calls return normally and
// the failure goes to Options.Debug, if you set one.
//
//	c, err := kivviq.New(kivviq.Options{}) // KIVVIQ_API_KEY, KIVVIQ_BACKEND_URL
//	...
//	err = c.Trace(ctx, "support-agent", func(ctx context.Context, run *kivviq.Run) error {
//		return run.Tool(ctx, "search", func(ctx context.Context) error {
//			// ...call your model, then record the call (counts only):
//			run.LLMCall(ctx, kivviq.LLMCall{Provider: "anthropic", Model: "claude-sonnet-5-5",
//				TokensIn: kivviq.Int(120), TokensOut: kivviq.Int(48), StopReason: "end_turn",
//				Duration: time.Since(started)})
//			return nil
//		})
//	})
package kivviq

import (
	"errors"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

const (
	// SDKName is sent as sdk_name on every event.
	SDKName = "go"
	// SDKVersion is sent as sdk_version on every event.
	SDKVersion = "0.3.0"

	defaultBackend = "https://kivviq.ethiodeploy.app"
	telemetryPath  = "/api/v1/telemetry/batch"

	defaultTimeout = 5 * time.Second
	retryDelay     = 500 * time.Millisecond

	// flushAtEvents is how many buffered events trigger a send before the run ends.
	flushAtEvents = 50
	// maxBatchEvents and maxBodyBytes are the backend's limits for one batch.
	maxBatchEvents = 100
	maxBodyBytes   = 64 * 1024
)

// Options configures a Client. APIKey falls back to KIVVIQ_API_KEY, BackendURL
// to KIVVIQ_BACKEND_URL (then the hosted backend) and Environment to
// KIVVIQ_ENVIRONMENT.
type Options struct {
	APIKey     string
	BackendURL string
	// Environment is an optional plain label such as "production". Anything
	// that is not a plain label is ignored.
	Environment string
	// Timeout bounds one request to the backend. Default 5 seconds.
	Timeout time.Duration
	// HTTPClient is optional. Its Timeout is not used; Options.Timeout is.
	HTTPClient *http.Client
	// Debug receives diagnostics, in the shape of log.Printf. It is never
	// given prompts, responses, arguments, results, error messages or the
	// value of a rejected label, only fixed text, event and type names and
	// status codes. Default: no output.
	Debug func(format string, args ...any)
}

// Client sends telemetry to the Kivviq backend. It is safe for concurrent use.
type Client struct {
	apiKey      string
	base        string
	environment string
	timeout     time.Duration
	retryDelay  time.Duration
	http        *http.Client
	debug       func(format string, args ...any)

	mu     sync.Mutex
	warned map[string]bool
}

// New builds a Client. It fails only if no API key is available. It does not
// contact the backend.
func New(opts Options) (*Client, error) {
	key := strings.TrimSpace(opts.APIKey)
	if key == "" {
		key = strings.TrimSpace(os.Getenv("KIVVIQ_API_KEY"))
	}
	if key == "" {
		return nil, errors.New("kivviq: an API key is required (Options.APIKey or KIVVIQ_API_KEY)")
	}
	base := opts.BackendURL
	if base == "" {
		base = os.Getenv("KIVVIQ_BACKEND_URL")
	}
	if base == "" {
		base = defaultBackend
	}
	timeout := opts.Timeout
	if timeout <= 0 {
		timeout = defaultTimeout
	}
	hc := opts.HTTPClient
	if hc == nil {
		hc = &http.Client{}
	}
	env := opts.Environment
	if env == "" {
		env = os.Getenv("KIVVIQ_ENVIRONMENT")
	}

	c := &Client{
		apiKey:     key,
		base:       strings.TrimRight(base, "/"),
		timeout:    timeout,
		retryDelay: retryDelay,
		http:       hc,
		debug:      opts.Debug,
		warned:     map[string]bool{},
	}
	clean, rejected := cleanEnvironment(env)
	if rejected {
		c.warnOnce("environment", "the environment name was ignored because it is not a plain label")
	}
	c.environment = clean
	return c, nil
}

// Close releases idle connections. The client may still be used afterwards.
func (c *Client) Close() {
	if c == nil {
		return
	}
	defer func() { _ = recover() }()
	c.http.CloseIdleConnections()
}

// debugf sends a diagnostic to Options.Debug. Callers pass only fixed text,
// type names and status codes. A panicking logger is contained.
func (c *Client) debugf(format string, args ...any) {
	if c == nil || c.debug == nil {
		return
	}
	defer func() { _ = recover() }()
	c.debug(format, args...)
}

// warnOnce reports a problem the first time it happens. The message names what
// was replaced ("a tool name"), never its value.
func (c *Client) warnOnce(kind, message string) {
	c.mu.Lock()
	seen := c.warned[kind]
	c.warned[kind] = true
	c.mu.Unlock()
	if !seen {
		c.debugf("kivviq: %s", message)
	}
}

// Int returns a pointer to n, for the optional counts in LLMCall.
func Int(n int) *int { return &n }
