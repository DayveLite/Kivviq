"""
Mistral hook — wraps mistralai.chat.Chat.complete (sync, mistralai v1 layout).

Records the model name, token counts, stop reason and tool counts only.
Not covered yet: async (complete_async) and streaming.
"""

from typing import Any, Dict, Optional, Tuple

from kivviq.integrations.base import ProviderHook
from kivviq.integrations.normalize import count_items, get_field


class MistralHook(ProviderHook):
    provider = "mistral"

    def resolve(self) -> Optional[Tuple[Any, str]]:
        from mistralai.chat import Chat
        return Chat, "complete"

    def extract_request(self, args: tuple, kwargs: dict) -> Dict[str, Any]:
        return {
            "model": kwargs.get("model"),
            "tools_available_count": count_items(kwargs.get("tools")),
        }

    def extract_response(self, response: Any) -> Dict[str, Any]:
        choices = get_field(response, "choices") or []
        choice = choices[0] if choices else None
        message = get_field(choice, "message")
        usage = get_field(response, "usage")
        return {
            "model": get_field(response, "model"),
            "tool_calls_requested_count": count_items(get_field(message, "tool_calls")),
            "tokens_in": get_field(usage, "prompt_tokens"),
            "tokens_out": get_field(usage, "completion_tokens"),
            "stop_reason": get_field(choice, "finish_reason"),
        }
