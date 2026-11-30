"""
Mistral hook — wraps mistralai.chat.Chat.complete (sync, mistralai v1 layout).

Not covered yet: async (complete_async) and streaming.
"""

from typing import Any, Dict, Optional, Tuple

from kivviq.integrations.base import ProviderHook
from kivviq.integrations.normalize import get_field


def _text(content: Any) -> Optional[str]:
    if content is None or isinstance(content, str):
        return content
    if isinstance(content, (list, tuple)):  # list of content chunks
        return "".join(str(get_field(c, "text", "") or "") for c in content)
    return str(content)


class MistralHook(ProviderHook):
    provider = "mistral"

    def resolve(self) -> Optional[Tuple[Any, str]]:
        from mistralai.chat import Chat
        return Chat, "complete"

    def extract_request(self, args: tuple, kwargs: dict) -> Dict[str, Any]:
        return {
            "model": kwargs.get("model"),
            "messages": kwargs.get("messages"),
            "tools": kwargs.get("tools"),
        }

    def extract_response(self, response: Any) -> Dict[str, Any]:
        choices = get_field(response, "choices") or []
        choice = choices[0] if choices else None
        message = get_field(choice, "message")
        tool_calls = []
        for call in get_field(message, "tool_calls") or []:
            fn = get_field(call, "function")
            tool_calls.append({
                "id": get_field(call, "id"),
                "name": get_field(fn, "name"),
                "arguments": get_field(fn, "arguments"),
            })
        usage = get_field(response, "usage")
        return {
            "model": get_field(response, "model"),
            "response": _text(get_field(message, "content")),
            "tool_calls": tool_calls,
            "tokens_in": get_field(usage, "prompt_tokens"),
            "tokens_out": get_field(usage, "completion_tokens"),
            "stop_reason": get_field(choice, "finish_reason"),
        }
