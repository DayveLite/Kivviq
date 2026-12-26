"""
OpenAI hook: intercepts OpenAI chat completions.

How it works:
1. Patches `openai.resources.chat.completions.Completions.create` at the class
   level, so every OpenAI client in the application is covered.
2. Records an LLM_REQUEST and an LLM_RESPONSE event for each call: provider,
   model name, duration, token counts, stop reason and how many tools were
   offered and requested.
3. Restores the original method when the traced function finishes.

It never reads the messages you send, the text the model returns or the
arguments of a tool call.

Not covered yet: the async client and streaming.
"""

import logging
from typing import Any, Dict, Optional, Tuple

from kivviq.integrations.base import ProviderHook
from kivviq.integrations.normalize import count_items, get_field

logger = logging.getLogger("kivviq")

# OpenAI-compatible services: the same client pointed at a different address.
_COMPATIBLE_HOSTS = {
    "api.deepseek.com":            "deepseek",
    "api.mistral.ai":              "mistral",
    "api.groq.com":                "groq",
    "api.together.xyz":            "together",
    "api.fireworks.ai":            "fireworks",
    "openrouter.ai":               "openrouter",
    "api.x.ai":                    "xai",
    "api.perplexity.ai":           "perplexity",
    "generativelanguage.googleapis.com": "gemini",
    "api.anthropic.com":           "anthropic",
}


def _provider_from_base_url(base_url) -> str:
    """Label the provider from the client's base URL. Defaults to "openai"."""
    try:
        text = str(base_url or "").lower()
        host = text.split("://", 1)[-1].split("/", 1)[0]
        hostname, _, port = host.partition(":")
        if hostname in _COMPATIBLE_HOSTS:
            return _COMPATIBLE_HOSTS[hostname]
        if port == "11434":
            return "ollama"
        if hostname.endswith(".openai.azure.com"):
            return "azure_openai"
    except Exception:
        pass
    return "openai"


class OpenAIHook(ProviderHook):
    provider = "openai"

    def resolve(self) -> Optional[Tuple[Any, str]]:
        from openai.resources.chat.completions import Completions
        return Completions, "create"

    def extract_request(self, args: tuple, kwargs: dict) -> Dict[str, Any]:
        # args[0] is the Completions resource; its client knows the base URL.
        resource = args[0] if args else None
        base_url = get_field(get_field(resource, "_client"), "base_url")
        return {
            "provider": _provider_from_base_url(base_url),
            "model": kwargs.get("model"),
            "tools_available_count": count_items(kwargs.get("tools") or kwargs.get("functions")),
        }

    def extract_response(self, response: Any) -> Dict[str, Any]:
        choices = get_field(response, "choices") or []
        choice = choices[0] if choices else None
        message = get_field(choice, "message")
        usage = get_field(response, "usage")
        model = get_field(response, "model")
        return {
            "model": model if isinstance(model, str) else None,
            "tool_calls_requested_count": count_items(get_field(message, "tool_calls")),
            "tokens_in": get_field(usage, "prompt_tokens"),
            "tokens_out": get_field(usage, "completion_tokens"),
            "stop_reason": get_field(choice, "finish_reason"),
        }
