// Command conformance is the Go side of the cross-language conformance
// scenario in schemas/conformance/SCENARIO.md. It prints one JSON line per
// request its local server captured, and nothing else, on stdout.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"sync"
	"time"

	kivviq "github.com/DayveLite/Kivviq/sdk-go"
)

type captured struct {
	Path          string          `json:"path"`
	Authorization string          `json:"authorization"`
	Body          json.RawMessage `json:"body"`
}

// ConformanceError carries the canary as its message. The SDK must never read it.
type ConformanceError struct{ msg string }

func (e *ConformanceError) Error() string { return e.msg }

// fakeProviderResponse is what a provider client would hand back: it carries
// private text and token counts. Only the counts are passed on to Kivviq.
type fakeProviderResponse struct {
	Text, System     string
	PromptTokens     int
	CompletionTokens int
	FinishReason     string
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "conformance harness failed:", err)
		os.Exit(1)
	}
}

func run() error {
	var can map[string]string
	if err := json.Unmarshal([]byte(os.Getenv("KIVVIQ_CANARIES")), &can); err != nil {
		return fmt.Errorf("KIVVIQ_CANARIES is not a JSON object: %w", err)
	}

	var mu sync.Mutex
	var requests []captured
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		mu.Lock()
		requests = append(requests, captured{Path: r.URL.Path, Authorization: r.Header.Get("Authorization"), Body: json.RawMessage(body)})
		mu.Unlock()
		var parsed struct {
			Events []json.RawMessage `json:"events"`
		}
		_ = json.Unmarshal(body, &parsed)
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]int{"accepted": len(parsed.Events)})
	})
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return err
	}
	srv := &http.Server{Handler: mux}
	go func() { _ = srv.Serve(ln) }()

	client, err := kivviq.New(kivviq.Options{
		APIKey:      "kvq_conformance",
		BackendURL:  "http://" + ln.Addr().String(),
		Environment: "test",
		Debug:       func(format string, args ...any) { fmt.Fprintf(os.Stderr, format+"\n", args...) },
	})
	if err != nil {
		return err
	}

	// This API has nowhere to put metadata or a message, so there is nothing to pass.
	ctx, runHandle := client.StartRun(context.Background(), "conformance-agent")

	search := func(prompt, arg string) string { return can["tool_result"] }
	_ = runHandle.Tool(ctx, "search_tool", func(ctx context.Context) error {
		_ = search(can["prompt"], can["tool_arg"])
		started := time.Now()
		resp := fakeProviderResponse{Text: can["response"], System: can["system"], PromptTokens: 11, CompletionTokens: 7, FinishReason: "stop"}
		runHandle.LLMCall(ctx, kivviq.LLMCall{
			Provider: "openai", Model: "gpt-4o", Operation: kivviq.OperationChat,
			Start: started, Duration: time.Since(started),
			TokensIn: kivviq.Int(resp.PromptTokens), TokensOut: kivviq.Int(resp.CompletionTokens),
			StopReason: resp.FinishReason,
		})
		return nil
	})

	toolErr := runHandle.Tool(ctx, can["email"], func(ctx context.Context) error {
		return &ConformanceError{msg: can["exception"]}
	})

	// A timeout-class error whose message is a canary: the message must never be read.
	timeoutErr := fmt.Errorf("%s: %w", can["exception"], context.DeadlineExceeded)
	runHandle.Retry(ctx, 1, timeoutErr, 250*time.Millisecond)

	started := time.Now()
	runHandle.LLMCall(ctx, kivviq.LLMCall{
		Provider: "anthropic", Model: "claude-sonnet-5-5",
		Start: started, Duration: time.Since(started),
		Err: fmt.Errorf("%s: %w", can["response"], context.DeadlineExceeded),
	})

	runHandle.End(kivviq.StatusError, toolErr)

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)

	mu.Lock()
	defer mu.Unlock()
	out := json.NewEncoder(os.Stdout)
	for _, req := range requests {
		if err := out.Encode(req); err != nil {
			return err
		}
	}
	return nil
}
