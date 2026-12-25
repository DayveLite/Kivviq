package dev.kivviq;

/** The only kinds of event Kivviq records. Each has a fixed list of metadata fields. */
public enum EventType {
    AGENT_START, AGENT_END, LLM_REQUEST, LLM_RESPONSE, TOOL_START, TOOL_END, ERROR, RETRY
}
