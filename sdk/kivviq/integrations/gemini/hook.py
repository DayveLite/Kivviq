"""
Gemini hook — wraps google.genai.models.Models.generate_content (sync).
Targets the current `google-genai` package (pip install google-genai),
not the older `google-generativeai`.

Not covered yet: async client and streaming.
"""

from typing import Any, Dict, List, Optional, Tuple

from kivviq.integrations.base import ProviderHook
from kivviq.integrations.normalize import get_field


def _part_text(part: Any) -> str:
    if isinstance(part, str):
        return part
    text = get_field(part, "text")
    if text:
        return text
    call = get_field(part, "function_call")
    if call:
        return f"[function_call {get_field(call, 'name')}({get_field(call, 'args')})]"
    result = get_field(part, "function_response")
    if result:
        return f"[function_response {get_field(result, 'name')}: {get_field(result, 'response')}]"
    return "[non-text part]"


def contents_to_messages(contents: Any) -> List[Dict[str, Any]]:
    if contents is None:
        return []
    if isinstance(contents, str):
        return [{"role": "user", "content": contents}]
    if not isinstance(contents, (list, tuple)):
        contents = [contents]

    messages = []
    for item in contents:
        if isinstance(item, str):
            messages.append({"role": "user", "content": item})
            continue
        parts = get_field(item, "parts")
        if parts is None:  # a bare Part, not a Content
            messages.append({"role": "user", "content": _part_text(item)})
            continue
        messages.append({
            "role": get_field(item, "role") or "user",
            "content": "\n".join(_part_text(p) for p in parts),
        })
    return messages


class GeminiHook(ProviderHook):
    provider = "gemini"

    def resolve(self) -> Optional[Tuple[Any, str]]:
        from google.genai.models import Models
        return Models, "generate_content"

    def extract_request(self, args: tuple, kwargs: dict) -> Dict[str, Any]:
        config = kwargs.get("config")
        system = get_field(config, "system_instruction")
        return {
            "model": kwargs.get("model"),
            "messages": contents_to_messages(kwargs.get("contents")),
            "system_prompt": system if isinstance(system, str) or system is None else str(system),
            "tools": get_field(config, "tools"),
        }

    def extract_response(self, response: Any) -> Dict[str, Any]:
        try:
            text = response.text  # can raise if the reply has no text parts
        except Exception:
            text = None

        calls = [
            {
                "id": get_field(fc, "id"),
                "name": get_field(fc, "name"),
                "arguments": get_field(fc, "args"),
            }
            for fc in (get_field(response, "function_calls") or [])
        ]
        usage = get_field(response, "usage_metadata")
        candidates = get_field(response, "candidates") or []
        return {
            "model": get_field(response, "model_version"),
            "response": text,
            "tool_calls": calls,
            "tokens_in": get_field(usage, "prompt_token_count"),
            "tokens_out": get_field(usage, "candidates_token_count"),
            "stop_reason": get_field(candidates[0], "finish_reason") if candidates else None,
        }
