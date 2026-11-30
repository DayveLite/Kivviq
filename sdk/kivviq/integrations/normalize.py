"""
One payload shape for every LLM_CALL event, whatever the provider.

Each provider hook (OpenAI, Anthropic, Gemini, ...) converts its own request
and response objects into this format. Everything downstream only has to
understand a single shape.
"""

import inspect
import json
from typing import Any, Dict, List, Optional

MAX_TEXT_CHARS = 8000
MAX_MESSAGES = 50

_BINARY_BLOCK_TYPES = {
    "image", "image_url", "input_image", "audio", "input_audio", "document",
}


def get_field(obj: Any, name: str, default: Any = None) -> Any:
    """Read a field from a dict or an object, whichever it is."""
    if obj is None:
        return default
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


def clip(value: Any, limit: int = MAX_TEXT_CHARS) -> Optional[str]:
    if value is None:
        return None
    text = value if isinstance(value, str) else str(value)
    if len(text) <= limit:
        return text
    return f"{text[:limit]}...[truncated {len(text) - limit} chars]"


def _clip_block(block: Any, limit: int) -> Any:
    if isinstance(block, str):
        return clip(block, limit)
    if isinstance(block, dict):
        if block.get("type") in _BINARY_BLOCK_TYPES:
            # Never ship raw image/audio bytes into a trace
            return {"type": block["type"], "omitted": True}
        return {
            k: (clip(v, limit) if isinstance(v, str) else v)
            for k, v in block.items()
        }
    return clip(block, limit)


def clip_content(content: Any, limit: int = MAX_TEXT_CHARS) -> Any:
    if isinstance(content, (list, tuple)):
        return [_clip_block(b, limit) for b in content]
    return _clip_block(content, limit)


def clip_messages(
    messages: Any,
    limit: int = MAX_TEXT_CHARS,
    max_items: int = MAX_MESSAGES,
) -> List[Dict[str, Any]]:
    if not isinstance(messages, (list, tuple)):
        return []
    out: List[Dict[str, Any]] = []
    for m in list(messages)[-max_items:]:
        if isinstance(m, dict):
            item = {k: v for k, v in m.items() if k != "content"}
            item["content"] = clip_content(m.get("content"), limit)
            out.append(item)
        else:
            out.append({
                "role": get_field(m, "role"),
                "content": clip_content(get_field(m, "content", str(m)), limit),
            })
    return out


def _name_and_description(tool: Any) -> Optional[Dict[str, Any]]:
    if isinstance(tool, dict):
        inner = tool.get("function")
        spec = inner if isinstance(inner, dict) else tool
        name, desc = spec.get("name"), spec.get("description")
    elif callable(tool) and hasattr(tool, "__name__"):
        # Python functions passed directly as tools (Gemini allows this)
        name = tool.__name__
        desc = (inspect.getdoc(tool) or "").split("\n")[0] or None
    else:
        name = getattr(tool, "name", None)
        desc = getattr(tool, "description", None)
    if not name:
        return None
    return {"name": str(name), "description": clip(desc, 300)}


def describe_tools(tools: Any) -> List[Dict[str, Any]]:
    """Names and descriptions of the tools the model was offered."""
    if not isinstance(tools, (list, tuple)):
        return []
    out: List[Dict[str, Any]] = []
    for tool in tools:
        declarations = get_field(tool, "function_declarations")
        if declarations:
            for decl in declarations:
                item = _name_and_description(decl)
                if item:
                    out.append(item)
            continue
        item = _name_and_description(tool)
        if item:
            out.append(item)
    return out


def _json_safe(value: Any) -> Any:
    """Guarantee the payload can be sent as JSON. Unknown objects become str."""
    return json.loads(json.dumps(value, default=str))


def build_llm_payload(
    *,
    provider: str,
    model: Optional[str] = None,
    messages: Any = None,
    system_prompt: Any = None,
    tools: Any = None,
    response: Any = None,
    tool_calls: Optional[List[Dict[str, Any]]] = None,
    tokens_in: Optional[int] = None,
    tokens_out: Optional[int] = None,
    stop_reason: Any = None,
    duration_ms: Optional[int] = None,
    error: Optional[BaseException] = None,
) -> Dict[str, Any]:
    total = None
    if isinstance(tokens_in, int) and isinstance(tokens_out, int):
        total = tokens_in + tokens_out

    payload: Dict[str, Any] = {
        "provider": provider,
        "model": model,
        "system_prompt": clip(system_prompt),
        "messages": clip_messages(messages),
        "tools_available": describe_tools(tools),
        "tool_calls_requested": [
            {
                "id": get_field(c, "id"),
                "name": get_field(c, "name"),
                "arguments": get_field(c, "arguments"),
            }
            for c in (tool_calls or [])
        ],
        "response": clip(response),
        "tokens_in": tokens_in,
        "tokens_out": tokens_out,
        "tokens_total": total,
        "duration_ms": duration_ms,
        "stop_reason": clip(stop_reason, 100),
    }
    if error is not None:
        payload["error"] = {
            "type": type(error).__name__,
            "message": clip(str(error), 500),
        }
    return _json_safe(payload)
