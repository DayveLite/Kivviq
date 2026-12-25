package kivviq

import (
	"reflect"
	"sort"
	"testing"
)

// These tests fail if this SDK and schemas/telemetry-v1.schema.json drift apart.

func schemaProps(schema map[string]any, typ string) map[string]any {
	return schema["$defs"].(map[string]any)[typ].(map[string]any)["properties"].(map[string]any)
}

func TestSchemaAndAllowlistsAgree(t *testing.T) {
	schema := loadSchema(t)
	defs := schema["$defs"].(map[string]any)
	if len(defs) != len(allowlist) {
		t.Fatalf("schema has %d event types, the SDK %d", len(defs), len(allowlist))
	}
	header := map[string]bool{}
	for _, k := range headerKeys {
		header[k] = true
	}
	for typ, want := range allowlist {
		var got []string
		for k := range schemaProps(schema, string(typ)) {
			if !header[k] {
				got = append(got, k)
			}
		}
		sort.Strings(got)
		w := append([]string(nil), want...)
		sort.Strings(w)
		if !reflect.DeepEqual(got, w) {
			t.Errorf("%s: schema fields %v, SDK allowlist %v", typ, got, w)
		}
	}
}

func TestSchemaRequiredFieldsAreRefusedWhenMissing(t *testing.T) {
	schema := loadSchema(t)
	headerOnly := map[string]bool{}
	for _, k := range headerKeys {
		headerOnly[k] = true
	}
	empty := map[eventType]fields{
		typeAgentStart: agentStartFields{}, typeAgentEnd: agentEndFields{DurationMS: -1}, typeLLMRequest: llmRequestFields{},
		typeLLMResponse: llmResponseFields{}, typeToolStart: toolStartFields{}, typeToolEnd: toolEndFields{},
		typeError: errorFields{}, typeRetry: retryFields{},
	}
	for typ, f := range empty {
		if _, err := buildEvent(testHeader, f); err == nil {
			t.Errorf("%s with no data should be refused", typ)
		}
		if len(schema["$defs"].(map[string]any)[string(typ)].(map[string]any)["required"].([]any)) <= len(headerKeys)-1 {
			t.Errorf("%s: schema has no required payload fields?", typ)
		}
	}
}

func TestPatternsAndListsMatchTheSchema(t *testing.T) {
	schema := loadSchema(t)
	patternOf := func(typ, field string) string {
		return schemaProps(schema, typ)[field].(map[string]any)["pattern"].(string)
	}
	notOf := func(typ, field string) []string {
		var out []string
		for _, alt := range schemaProps(schema, typ)[field].(map[string]any)["not"].(map[string]any)["anyOf"].([]any) {
			out = append(out, alt.(map[string]any)["pattern"].(string))
		}
		return out
	}
	enumOf := func(typ, field string) []string {
		var out []string
		for _, e := range schemaProps(schema, typ)[field].(map[string]any)["enum"].([]any) {
			out = append(out, e.(string))
		}
		sort.Strings(out)
		return out
	}
	keys := func(m map[string]struct{}) []string {
		var out []string
		for k := range m {
			out = append(out, k)
		}
		sort.Strings(out)
		return out
	}

	for name, pair := range map[string][2]string{
		"label": {patternOf("AGENT_START", "agent_name"), labelRE.String()},
		"env":   {patternOf("AGENT_START", "environment"), envRE.String()},
		"code":  {patternOf("TOOL_END", "error_code"), codeRE.String()},
		"class": {patternOf("ERROR", "exception_class"), classRE.String()},
	} {
		if pair[0] != pair[1] {
			t.Errorf("%s pattern: schema %q, SDK %q", name, pair[0], pair[1])
		}
	}
	for _, field := range [][2]string{{"AGENT_START", "agent_name"}, {"AGENT_START", "environment"}, {"LLM_REQUEST", "model"},
		{"TOOL_START", "tool_name"}, {"TOOL_END", "error_code"}, {"ERROR", "code"}} {
		got := notOf(field[0], field[1])
		var want []string
		for _, p := range privatePatterns {
			want = append(want, p.String())
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("%s.%s private-data patterns differ:\nschema %v\nSDK    %v", field[0], field[1], got, want)
		}
	}
	if !reflect.DeepEqual(enumOf("LLM_REQUEST", "provider"), keys(providers)) {
		t.Error("provider list differs from the schema")
	}
	if !reflect.DeepEqual(enumOf("ERROR", "category"), keys(categories)) {
		t.Error("category list differs from the schema")
	}
	if !reflect.DeepEqual(enumOf("LLM_RESPONSE", "stop_reason"), keys(stopReasons)) {
		t.Error("stop reason list differs from the schema")
	}
	if !reflect.DeepEqual(enumOf("LLM_REQUEST", "operation"), keys(setOf("chat", "completion", "embedding"))) {
		t.Error("operation list differs from the schema")
	}
	if !reflect.DeepEqual(enumOf("AGENT_END", "status"), keys(setOf("success", "error", "cancelled"))) {
		t.Error("status list differs from the schema")
	}
}

func TestNumericBoundsMatchTheSchema(t *testing.T) {
	schema := loadSchema(t)
	bound := func(typ, field string) (float64, float64) {
		spec := schemaProps(schema, typ)[field].(map[string]any)
		return spec["minimum"].(float64), spec["maximum"].(float64)
	}
	// Push each field to its limits through the event builder and see the same boundary the schema states.
	check := func(typ, field string, build func(v int) fields) {
		lo, hi := bound(typ, field)
		for _, v := range []int{int(lo), int(hi)} {
			e, err := buildEvent(testHeader, build(v))
			if err != nil || len(validateEvent(schema, toMap(t, e))) > 0 {
				t.Errorf("%s.%s=%d should be accepted: %v", typ, field, v, err)
			}
		}
		for _, v := range []int{int(lo) - 1, int(hi) + 1} {
			if e, err := buildEvent(testHeader, build(v)); err == nil {
				if _, present := toMap(t, e)[field]; present {
					t.Errorf("%s.%s=%d should be refused", typ, field, v)
				}
			}
		}
	}
	check("AGENT_END", "duration_ms", func(v int) fields { return agentEndFields{Status: "success", DurationMS: int64(v)} })
	check("TOOL_END", "duration_ms", func(v int) fields { return toolEndFields{ToolName: "t", Status: "success", DurationMS: int64(v)} })
	check("RETRY", "attempt", func(v int) fields { return retryFields{Attempt: int64(v), ReasonCategory: "timeout"} })
	check("RETRY", "delay_ms", func(v int) fields { return retryFields{Attempt: 1, ReasonCategory: "timeout", DelayMS: &v} })
	check("LLM_REQUEST", "tools_available_count", func(v int) fields {
		return llmRequestFields{Provider: "openai", Model: "m", Operation: "chat", ToolsAvailableCount: &v}
	})
	check("LLM_RESPONSE", "tokens_in", func(v int) fields { return llmResponseFields{Status: "success", TokensIn: &v} })
	check("LLM_RESPONSE", "tokens_total", func(v int) fields { return llmResponseFields{Status: "success", TokensTotal: &v} })
	check("LLM_RESPONSE", "tool_calls_requested_count", func(v int) fields { return llmResponseFields{Status: "success", ToolCallsRequestedCount: &v} })
}

func toMap(t *testing.T, e event) map[string]any {
	t.Helper()
	var m map[string]any
	if err := jsonUnmarshal(mustJSON(t, e), &m); err != nil {
		t.Fatal(err)
	}
	return m
}
