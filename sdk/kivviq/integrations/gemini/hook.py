"""
Gemini hook — wraps google.genai.models.Models.generate_content (sync).
Targets the current `google-genai` package (pip install google-genai),
not the older `google-generativeai`.

Records the model name, token counts, stop reason and tool counts only.
Not covered yet: async client and streaming.
"""

from typing import Any, Dict, Optional, Tuple

from kivviq.integrations.base import ProviderHook
from kivviq.integrations.normalize import count_items, get_field


class GeminiHook(ProviderHook):
    provider = "gemini"

    def resolve(self) -> Optional[Tuple[Any, str]]:
        from google.genai.models import Models
        return Models, "generate_content"

    def extract_request(self, args: tuple, kwargs: dict) -> Dict[str, Any]:
        config = kwargs.get("config")
        return {
            "model": kwargs.get("model"),
            "tools_available_count": count_items(get_field(config, "tools")),
        }

    def extract_response(self, response: Any) -> Dict[str, Any]:
        usage = get_field(response, "usage_metadata")
        candidates = get_field(response, "candidates") or []
        return {
            "model": get_field(response, "model_version"),
            "tool_calls_requested_count": count_items(get_field(response, "function_calls")),
            "tokens_in": get_field(usage, "prompt_token_count"),
            "tokens_out": get_field(usage, "candidates_token_count"),
            "stop_reason": get_field(candidates[0], "finish_reason") if candidates else None,
        }
