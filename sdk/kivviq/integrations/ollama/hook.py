"""
Ollama hook — wraps ollama.Client.chat (sync).

Known limitation: the module-level shortcut `ollama.chat(...)` is bound to a
client created at import time, before Kivviq can wrap it, so it is not
recorded. Use `ollama.Client().chat(...)` (or the OpenAI-compatible endpoint
at http://localhost:11434/v1, which the OpenAI hook labels as "ollama").
Streaming is not covered yet.
"""

from typing import Any, Dict, Optional, Tuple

from kivviq.integrations.base import ProviderHook
from kivviq.integrations.normalize import get_field


class OllamaHook(ProviderHook):
    provider = "ollama"

    def resolve(self) -> Optional[Tuple[Any, str]]:
        from ollama import Client
        return Client, "chat"

    def extract_request(self, args: tuple, kwargs: dict) -> Dict[str, Any]:
        # args[0] is the Client instance
        model = kwargs.get("model") or (args[1] if len(args) > 1 else None)
        messages = kwargs.get("messages") or (args[2] if len(args) > 2 else None)
        return {"model": model, "messages": messages, "tools": kwargs.get("tools")}

    def extract_response(self, response: Any) -> Dict[str, Any]:
        message = get_field(response, "message")
        tool_calls = []
        for call in get_field(message, "tool_calls") or []:
            fn = get_field(call, "function")
            tool_calls.append({
                "name": get_field(fn, "name"),
                "arguments": get_field(fn, "arguments"),
            })
        return {
            "model": get_field(response, "model"),
            "response": get_field(message, "content") or None,
            "tool_calls": tool_calls,
            "tokens_in": get_field(response, "prompt_eval_count"),
            "tokens_out": get_field(response, "eval_count"),
            "stop_reason": get_field(response, "done_reason"),
        }
