"""
Anthropic hook — wraps anthropic.resources.messages.Messages.create (sync).

Records the model name, token counts, stop reason and tool counts only.
Not covered yet: async client (AsyncMessages) and streaming.
"""

from typing import Any, Dict, Optional, Tuple

from kivviq.integrations.base import ProviderHook
from kivviq.integrations.normalize import count_items, get_field


class AnthropicHook(ProviderHook):
    provider = "anthropic"

    def resolve(self) -> Optional[Tuple[Any, str]]:
        from anthropic.resources.messages import Messages
        return Messages, "create"

    def extract_request(self, args: tuple, kwargs: dict) -> Dict[str, Any]:
        return {
            "model": kwargs.get("model"),
            "tools_available_count": count_items(kwargs.get("tools")),
        }

    def extract_response(self, response: Any) -> Dict[str, Any]:
        requested = sum(
            1 for block in (get_field(response, "content") or [])
            if get_field(block, "type") == "tool_use"
        )
        usage = get_field(response, "usage")
        return {
            "model": get_field(response, "model"),
            "tool_calls_requested_count": requested,
            "tokens_in": get_field(usage, "input_tokens"),
            "tokens_out": get_field(usage, "output_tokens"),
            "stop_reason": get_field(response, "stop_reason"),
        }
