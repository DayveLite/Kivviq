package kivviq

// The privacy gate.
//
// Kivviq records operational metadata only. Nothing a customer's end user
// typed, nothing a model said and nothing a tool received or returned may
// leave the application. The rules here are the Go copy of
// sdk/kivviq/sanitize.py and schemas/telemetry-v1.schema.json:
//
//   - labels (agent, tool and model names) must look like plain identifiers
//     and must not look like private data;
//   - errors are reduced to a category, a type name and a safe code. The
//     error message is never read (see errors.go);
//   - numbers are accepted only as bounded integers.
//
// None of these helpers puts a rejected value into a log line: the rejected
// value may be exactly the private text we are trying to keep out.

import (
	"regexp"
	"strings"
)

// The patterns are the contract's own. Go's RE2 has no lookahead, but none of
// these need it, so they are used unchanged. Unlike Python's "$", Go's "$"
// (without the m flag) matches only at the very end of the text, so a label
// with a trailing newline is refused.
var (
	labelRE = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,63}$`)
	envRE   = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$`)
	codeRE  = regexp.MustCompile(`^[A-Za-z0-9_.-]{1,64}$`)
	classRE = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]{0,79}$`)
)

// privatePatterns describe things that look like private data. A label or code
// matching any of them is rejected even if it is otherwise a legal identifier.
var privatePatterns = []*regexp.Regexp{
	regexp.MustCompile(`[0-9]{10,}`),                                                                  // phone, card or account numbers
	regexp.MustCompile(`eyJ[A-Za-z0-9_-]{10,}`),                                                       // JWTs
	regexp.MustCompile(`(sk|pk|rk|kvq|ghp|gho|xox[abp])[_-][A-Za-z0-9_-]{12,}`),                       // API keys
	regexp.MustCompile(`[A-Za-z0-9]{32,}`),                                                            // long opaque tokens
	regexp.MustCompile(`[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}`), // UUIDs
}

var providers = setOf(
	"openai", "anthropic", "gemini", "mistral", "ollama", "bedrock",
	"azure_openai", "deepseek", "groq", "together", "fireworks",
	"openrouter", "xai", "perplexity", "other",
)

var categories = setOf(
	"timeout", "rate_limit", "auth", "network", "provider_error",
	"validation", "tool_error", "internal", "unknown",
)

var stopReasons = setOf("stop", "length", "tool_use", "content_filter", "error", "other")

// safeErrorCodes is the fixed vocabulary of provider error codes. A code that
// is not on this list is never sent, whatever it says.
var safeErrorCodes = setOf(
	"rate_limit_exceeded", "insufficient_quota", "context_length_exceeded",
	"invalid_api_key", "invalid_request_error", "model_not_found",
	"server_error", "overloaded_error", "authentication_error",
	"permission_error", "not_found_error", "rate_limit_error", "api_error",
	"timeout", "ThrottlingException", "ValidationException",
	"AccessDeniedException", "ModelTimeoutException",
	"ServiceUnavailableException", "ModelNotReadyException",
	"InternalServerException", "ResourceNotFoundException",
)

func setOf(items ...string) map[string]struct{} {
	m := make(map[string]struct{}, len(items))
	for _, s := range items {
		m[s] = struct{}{}
	}
	return m
}

// looksPrivate reports whether text contains anything that resembles private data.
func looksPrivate(text string) bool {
	for _, p := range privatePatterns {
		if p.MatchString(text) {
			return true
		}
	}
	return false
}

// isSafe reports whether value matches pattern and does not look private.
func isSafe(value string, pattern *regexp.Regexp) bool {
	return pattern.MatchString(value) && !looksPrivate(value)
}

func isSafeLabel(value string) bool { return isSafe(value, labelRE) }

const unknownLabel = "unknown"

// cleanLabel returns value if it is a legal label, otherwise "unknown" and
// ok=false so the caller can note (without the value) that it was replaced.
func cleanLabel(value string) (clean string, ok bool) {
	if isSafeLabel(value) {
		return value, true
	}
	return unknownLabel, false
}

// cleanEnvironment returns the environment label, or "" if it is empty or not
// a plain label. rejected is true only when something non-empty was refused.
func cleanEnvironment(value string) (clean string, rejected bool) {
	if value == "" {
		return "", false
	}
	if isSafe(value, envRE) {
		return value, false
	}
	return "", true
}

func cleanProvider(value string) string {
	text := strings.ReplaceAll(strings.ToLower(value), "-", "_")
	if _, ok := providers[text]; ok {
		return text
	}
	return "other"
}

// safeInt returns v if lo <= v <= hi.
func safeInt(v int64, lo, hi int64) (int, bool) {
	if v < lo || v > hi {
		return 0, false
	}
	return int(v), true
}

var stopMap = map[string]string{
	"stop": "stop", "end_turn": "stop", "stop_sequence": "stop", "eos": "stop",
	"length": "length", "max_tokens": "length", "model_length": "length",
	"tool_calls": "tool_use", "tool_use": "tool_use", "function_call": "tool_use",
	"content_filter": "content_filter", "safety": "content_filter",
	"guardrail_intervened": "content_filter", "content_filtered": "content_filter",
	"recitation": "content_filter", "blocklist": "content_filter",
	"error": "error",
}

// normalizeStopReason maps a provider's stop reason onto the fixed vocabulary.
// It returns ok=false for an empty value. Anything unrecognised becomes "other",
// so a provider's free text can never pass through.
func normalizeStopReason(value string) (reason string, ok bool) {
	if value == "" {
		return "", false
	}
	text := value
	if i := strings.LastIndex(text, "."); i >= 0 {
		text = text[i+1:]
	}
	text = strings.ToLower(strings.TrimSpace(text))
	if text == "" {
		return "", false
	}
	if mapped, found := stopMap[text]; found {
		return mapped, true
	}
	return "other", true
}
