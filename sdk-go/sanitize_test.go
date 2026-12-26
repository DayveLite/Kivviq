package kivviq

import (
	"strings"
	"testing"
)

func TestPlainLabelsPass(t *testing.T) {
	for _, v := range []string{
		"support-agent", "web_search", "gpt-4o-mini-2024-07-18", "llama3.1:8b",
		"claude-sonnet-4-5-20250929", "models/gemini-2.0-flash",
		"us.anthropic.claude-3-5-sonnet-20241022-v2:0", "A", strings.Repeat("ab-", 21) + "a", "unknown",
	} {
		if !isSafeLabel(v) {
			t.Errorf("%q should be a safe label", v)
		}
	}
}

func TestPrivateLookingOrMalformedLabelsFail(t *testing.T) {
	for _, v := range []string{
		"", " ", "customer Jane Doe", "jane@example.com", strings.Repeat("x", 65), "-leading-dash",
		strings.Repeat("ab-", 22), "summary of the quarterly report", "trailing\n", "new\nline", "tab\there",
		"call_08012345678", "sk-proj-abcdefghijklmnop", "pk_abcdefghijklmnop", "rk-abcdefghijklmnop",
		"kvq_abcdefghijklmnopqrstuv", "ghp_abcdefghijklmnop", "gho_abcdefghijklmnop",
		"xoxb-abcdefghijklmnop", "xoxa-abcdefghijklmnop", "xoxp_abcdefghijklmnop",
		"eyJhbGciOiJIUzI1NiJ9abc", strings.Repeat("a", 32), "550e8400-e29b-41d4-a716-446655440000",
		"名前", "naïve",
	} {
		if isSafeLabel(v) {
			t.Errorf("%q should not be a safe label", v)
		}
	}
}

func TestLooksPrivateEachPattern(t *testing.T) {
	yes := []string{
		"1234567890", "id9999999999x", "eyJabcdefghij", "sk-abcdefghijkl", "kvq_abcdefghijkl",
		"ghp_abcdefghijkl", "xoxb-abcdefghijkl", strings.Repeat("Z9", 16),
		"123e4567-e89b-12d3-a456-426614174000",
	}
	no := []string{"123456789", "eyJshort", "sk-short", "xoxz-abcdefghijkl", strings.Repeat("a", 31), "hello-world"}
	for _, v := range yes {
		if !looksPrivate(v) {
			t.Errorf("%q should look private", v)
		}
	}
	for _, v := range no {
		if looksPrivate(v) {
			t.Errorf("%q should not look private", v)
		}
	}
}

func TestCleanLabel(t *testing.T) {
	if got, ok := cleanLabel("web_search"); got != "web_search" || !ok {
		t.Fatal("a plain label must pass")
	}
	for _, bad := range []string{canaries["label"], canaries["email"], ""} {
		if got, ok := cleanLabel(bad); got != "unknown" || ok {
			t.Fatalf("%q became %q", bad, got)
		}
	}
}

func TestEnvironment(t *testing.T) {
	for in, want := range map[string]string{"production": "production", "": "", "my secret env": "", strings.Repeat("x", 33): "", "x.y-z_1": "x.y-z_1"} {
		if got, _ := cleanEnvironment(in); got != want {
			t.Errorf("environment %q -> %q, want %q", in, got, want)
		}
	}
	if _, rejected := cleanEnvironment("my secret env"); !rejected {
		t.Error("a refused environment should be reported as rejected")
	}
	if _, rejected := cleanEnvironment(""); rejected {
		t.Error("an empty environment is not a rejection")
	}
}

func TestSafeInt(t *testing.T) {
	if n, ok := safeInt(5, 0, 10); !ok || n != 5 {
		t.Error("5 should pass")
	}
	for _, v := range []int64{-1, 11, 1 << 62, -(1 << 62)} {
		if _, ok := safeInt(v, 0, 10); ok {
			t.Errorf("%d should be refused", v)
		}
	}
}

func TestProviderNames(t *testing.T) {
	for in, want := range map[string]string{
		"azure-openai": "azure_openai", "OpenAI": "openai", "anthropic": "anthropic",
		"some customer's provider": "other", "": "other", canaries["label"]: "other",
	} {
		if got := cleanProvider(in); got != want {
			t.Errorf("provider %q -> %q, want %q", in, got, want)
		}
	}
}

func TestStopReasons(t *testing.T) {
	cases := map[string]string{
		"stop": "stop", "end_turn": "stop", "max_tokens": "length", "tool_calls": "tool_use", "STOP": "stop",
		"SAFETY": "content_filter", "guardrail_intervened": "content_filter", "who knows": "other",
		"FinishReason.MAX_TOKENS": "length", "  stop  ": "stop", canaries["stop"]: "other",
	}
	for in, want := range cases {
		if got, ok := normalizeStopReason(in); !ok || got != want {
			t.Errorf("stop reason %q -> %q (%v), want %q", in, got, ok, want)
		}
	}
	if _, ok := normalizeStopReason(""); ok {
		t.Error("an empty stop reason is unknown")
	}
}
