"""
Anthropic hook — wraps anthropic.resources.messages.Messages.create (sync).

Not covered yet: async client (AsyncMessages) and streaming.
"""

from typing import Any, Dict, Optional, Tuple

from kivviq.integrations.base import ProviderHook
from kivviq.integrations.normalize import get_field


def _system_text(system: Any) -> Optional[str]:
    if system is None or isinstance(system, str):
        return system
    if isinstance(system, (list, tuple)):
        return "\n".join(str(get_field(b, "text", "")) for b in system)
    return str(system)


class AnthropicHook(ProviderHook):
    provider = "anthropic"

    def resolve(self) -> Optional[Tuple[Any, str]]:
        from anthropic.resources.messages import Messages
        return Messages, "create"

    def extract_request(self, args: tuple, kwargs: dict) -> Dict[str, Any]:
        return {
            "model": kwargs.get("model"),
            "messages": kwargs.get("messages"),
            "system_prompt": _system_text(kwargs.get("system")),
            "tools": kwargs.get("tools"),
        }

    def extract_response(self, response: Any) -> Dict[str, Any]:
        text_parts, tool_calls = [], []
        for block in get_field(response, "content") or []:
            kind = get_field(block, "type")
            if kind == "text":
                text_parts.append(get_field(block, "text") or "")
            elif kind == "tool_use":
                tool_calls.append({
                    "id": get_field(block, "id"),
                    "name": get_field(block, "name"),
                    "arguments": get_field(block, "input"),
                })
        usage = get_field(response, "usage")
        return {
            "model": get_field(response, "model"),
            "response": "".join(text_parts) or None,
            "tool_calls": tool_calls,
            "tokens_in": get_field(usage, "input_tokens"),
            "tokens_out": get_field(usage, "output_tokens"),
            "stop_reason": get_field(response, "stop_reason"),
        }
