// Package kivviq records what your AI agent does, step by step.
//
// Telemetry never breaks your program: if the Kivviq backend is down or
// slow, calls return normally and the failure goes to Options.OnError.
package kivviq

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

// Event types accepted by the backend. Anything else is rejected with a 422.
const (
	EventLLMCall   = "LLM_CALL"
	EventToolCall  = "TOOL_CALL"
	EventUserInput = "USER_INPUT"
	EventOutput    = "OUTPUT"
	EventError     = "ERROR"
)

// Options configures a Client. APIKey falls back to KIVVIQ_API_KEY and
// BackendURL to KIVVIQ_BACKEND_URL, then the hosted Kivviq backend.
type Options struct {
	APIKey     string
	BackendURL string
	Timeout    time.Duration
	HTTPClient *http.Client
	// OnError receives telemetry failures. Default: ignore.
	OnError func(error)
}

// Client talks to the Kivviq backend.
type Client struct {
	apiKey  string
	base    string
	http    *http.Client
	onError func(error)
}

// New builds a Client. It only fails if no API key is available.
func New(opts Options) (*Client, error) {
	key := opts.APIKey
	if key == "" {
		key = os.Getenv("KIVVIQ_API_KEY")
	}
	if key == "" {
		return nil, errors.New("kivviq: APIKey is required (or set KIVVIQ_API_KEY)")
	}
	base := opts.BackendURL
	if base == "" {
		base = os.Getenv("KIVVIQ_BACKEND_URL")
	}
	if base == "" {
		base = "https://kivviq.ethiodeploy.app"
	}
	hc := opts.HTTPClient
	if hc == nil {
		timeout := opts.Timeout
		if timeout == 0 {
			timeout = 5 * time.Second
		}
		hc = &http.Client{Timeout: timeout}
	}
	onErr := opts.OnError
	if onErr == nil {
		onErr = func(error) {}
	}
	return &Client{apiKey: key, base: strings.TrimRight(base, "/"), http: hc, onError: onErr}, nil
}

// Run is one traced execution of an agent.
type Run struct {
	client *Client
	// ID is empty when the backend could not be reached; all methods then do nothing.
	ID string
}

type ctxKey struct{}

// RunFrom returns the run active in ctx, or nil.
func RunFrom(ctx context.Context) *Run {
	r, _ := ctx.Value(ctxKey{}).(*Run)
	return r
}

// StartRun creates a run. It never returns nil.
func (c *Client) StartRun(ctx context.Context, name string, metadata map[string]any) *Run {
	var out struct {
		ID string `json:"id"`
	}
	body := map[string]any{"name": name}
	if metadata != nil {
		body["metadata"] = metadata
	}
	if err := c.do(ctx, http.MethodPost, "/api/v1/runs", body, &out); err != nil {
		c.onError(err)
	}
	return &Run{client: c, ID: out.ID}
}

// Trace runs fn as one traced run. fn's error is recorded and returned
// unchanged; a panic is recorded and re-raised.
func (c *Client) Trace(ctx context.Context, name string, fn func(ctx context.Context, run *Run) error) (err error) {
	run := c.StartRun(ctx, name, nil)
	ctx = context.WithValue(ctx, ctxKey{}, run)
	defer func() {
		if p := recover(); p != nil {
			msg := fmt.Sprint(p)
			run.Event(ctx, EventError, "panic", map[string]any{"error_type": "panic", "message": msg})
			run.End(ctx, "error", msg)
			panic(p)
		}
	}()
	err = fn(ctx, run)
	if err != nil {
		run.Event(ctx, EventError, "error", map[string]any{"error_type": fmt.Sprintf("%T", err), "message": err.Error()})
		run.End(ctx, "error", err.Error())
		return err
	}
	run.End(ctx, "success", "")
	return nil
}

// Event records one event on the run.
func (r *Run) Event(ctx context.Context, eventType, name string, payload map[string]any) {
	if r == nil || r.ID == "" {
		return
	}
	if payload == nil {
		payload = map[string]any{}
	}
	body := map[string]any{"type": eventType, "name": name, "payload": payload}
	if err := r.client.do(ctx, http.MethodPost, "/api/v1/runs/"+r.ID+"/events", body, nil); err != nil {
		r.client.onError(err)
	}
}

// Log records a free-form message.
func (r *Run) Log(ctx context.Context, message string) {
	r.Event(ctx, EventUserInput, "log", map[string]any{"message": message})
}

// ToolCall describes one tool invocation.
type ToolCall struct {
	Name       string
	Input      any
	Output     any
	Err        error
	DurationMs int64
}

// ToolCall records a tool invocation.
func (r *Run) ToolCall(ctx context.Context, t ToolCall) {
	p := map[string]any{"tool": t.Name, "input": t.Input, "output": t.Output, "duration_ms": t.DurationMs}
	if t.Err != nil {
		p["error"] = t.Err.Error()
	}
	r.Event(ctx, EventToolCall, t.Name, p)
}

// LLMCall describes one model call, in the same shape the SDKs for other
// languages produce, so every provider looks the same in the dashboard.
type LLMCall struct {
	Provider     string
	Model        string
	SystemPrompt string
	Messages     []map[string]any
	Response     string
	TokensIn     *int
	TokensOut    *int
	StopReason   string
	DurationMs   int64
	Err          error
}

// LLMCall records a model call. Use it around any provider's client.
func (r *Run) LLMCall(ctx context.Context, c LLMCall) {
	p := map[string]any{
		"provider":    c.Provider,
		"model":       c.Model,
		"messages":    c.Messages,
		"response":    c.Response,
		"stop_reason": c.StopReason,
		"duration_ms": c.DurationMs,
	}
	if c.SystemPrompt != "" {
		p["system_prompt"] = c.SystemPrompt
	}
	if c.TokensIn != nil {
		p["tokens_in"] = *c.TokensIn
	}
	if c.TokensOut != nil {
		p["tokens_out"] = *c.TokensOut
	}
	if c.TokensIn != nil || c.TokensOut != nil {
		total := 0
		if c.TokensIn != nil {
			total += *c.TokensIn
		}
		if c.TokensOut != nil {
			total += *c.TokensOut
		}
		p["tokens_total"] = total
	}
	if c.Err != nil {
		p["error"] = map[string]any{"type": fmt.Sprintf("%T", c.Err), "message": c.Err.Error()}
	}
	name := c.Provider + "/" + c.Model
	r.Event(ctx, EventLLMCall, name, p)
}

// End finishes the run. status is "success" or "error".
func (r *Run) End(ctx context.Context, status, errorMessage string) {
	if r == nil || r.ID == "" {
		return
	}
	body := map[string]any{"status": status}
	if errorMessage != "" {
		body["error_message"] = errorMessage
	}
	if err := r.client.do(ctx, http.MethodPatch, "/api/v1/runs/"+r.ID, body, nil); err != nil {
		r.client.onError(err)
	}
}

func (c *Client) do(ctx context.Context, method, path string, body, out any) error {
	raw, err := json.Marshal(body)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, method, c.base+path, bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+c.apiKey)
	res, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	data, _ := io.ReadAll(res.Body)
	if res.StatusCode >= 300 {
		return fmt.Errorf("kivviq: backend returned %d", res.StatusCode)
	}
	if out != nil {
		return json.Unmarshal(data, out)
	}
	return nil
}
