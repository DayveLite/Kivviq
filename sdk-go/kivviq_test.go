package kivviq

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
)

type seen struct {
	Method, Path, Auth string
	Body               map[string]any
}

func mock(t *testing.T) (*httptest.Server, *[]seen) {
	var mu sync.Mutex
	var log []seen
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var b map[string]any
		_ = json.NewDecoder(r.Body).Decode(&b)
		mu.Lock()
		log = append(log, seen{r.Method, r.URL.Path, r.Header.Get("Authorization"), b})
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		if r.Method == http.MethodPost && r.URL.Path == "/api/v1/runs" {
			_, _ = w.Write([]byte(`{"id":"run-1"}`))
			return
		}
		_, _ = w.Write([]byte(`{}`))
	}))
	t.Cleanup(srv.Close)
	return srv, &log
}

func TestTraceSuccess(t *testing.T) {
	srv, log := mock(t)
	c, _ := New(Options{APIKey: "kvq_x", BackendURL: srv.URL})
	in, out := 5, 2
	err := c.Trace(context.Background(), "agent", func(ctx context.Context, run *Run) error {
		if RunFrom(ctx) != run {
			t.Error("run not in context")
		}
		run.LLMCall(ctx, LLMCall{Provider: "anthropic", Model: "m", Response: "hi", TokensIn: &in, TokensOut: &out})
		run.Log(ctx, "hello")
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	l := *log
	if l[0].Auth != "Bearer kvq_x" {
		t.Errorf("auth = %q", l[0].Auth)
	}
	if l[1].Body["type"] != "LLM_CALL" || l[1].Body["name"] != "anthropic/m" {
		t.Errorf("llm event = %v", l[1].Body)
	}
	if l[1].Body["payload"].(map[string]any)["tokens_total"].(float64) != 7 {
		t.Errorf("tokens_total wrong: %v", l[1].Body["payload"])
	}
	if l[2].Body["type"] != "USER_INPUT" {
		t.Errorf("log type = %v", l[2].Body["type"])
	}
	if last := l[len(l)-1]; last.Method != "PATCH" || last.Body["status"] != "success" {
		t.Errorf("end = %+v", last)
	}
}

func TestTraceErrorIsRecordedAndReturned(t *testing.T) {
	srv, log := mock(t)
	c, _ := New(Options{APIKey: "k", BackendURL: srv.URL})
	want := errors.New("tool timed out")
	got := c.Trace(context.Background(), "a", func(ctx context.Context, run *Run) error { return want })
	if got != want {
		t.Fatalf("error changed: %v", got)
	}
	l := *log
	if l[1].Body["type"] != "ERROR" || l[1].Body["payload"].(map[string]any)["message"] != "tool timed out" {
		t.Errorf("error event = %v", l[1].Body)
	}
	if l[2].Body["status"] != "error" {
		t.Errorf("end = %v", l[2].Body)
	}
}

func TestPanicIsRecordedAndReraised(t *testing.T) {
	srv, log := mock(t)
	c, _ := New(Options{APIKey: "k", BackendURL: srv.URL})
	defer func() {
		if recover() == nil {
			t.Fatal("panic was swallowed")
		}
		if (*log)[len(*log)-1].Body["status"] != "error" {
			t.Error("run not ended as error")
		}
	}()
	_ = c.Trace(context.Background(), "a", func(ctx context.Context, run *Run) error { panic("boom") })
}

func TestBackendDownNeverBreaksTheCaller(t *testing.T) {
	var reported int
	c, _ := New(Options{APIKey: "k", BackendURL: "http://127.0.0.1:1", OnError: func(error) { reported++ }})
	ran := false
	err := c.Trace(context.Background(), "a", func(ctx context.Context, run *Run) error { ran = true; return nil })
	if err != nil || !ran {
		t.Fatalf("err=%v ran=%v", err, ran)
	}
	if reported == 0 {
		t.Error("failure was not reported to OnError")
	}
}

func TestMissingKey(t *testing.T) {
	t.Setenv("KIVVIQ_API_KEY", "")
	if _, err := New(Options{}); err == nil {
		t.Fatal("expected error")
	}
}
