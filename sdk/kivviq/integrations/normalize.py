"""
Small helpers for reading provider SDK objects.

The hooks read only operational numbers and names from a provider's request
and response: the model name, token counts, the stop reason and how many tools
were offered or requested. They do not read messages, prompts, completions or
tool arguments. There is nothing in this module that could carry them out.
"""

from typing import Any, Optional


def get_field(obj: Any, name: str, default: Any = None) -> Any:
    """Read a field from a dict or an object, whichever it is."""
    if obj is None:
        return default
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


def count_items(value: Any) -> Optional[int]:
    """How many items a list holds. The items themselves are never looked at."""
    if value is None:
        return None
    try:
        return len(value)
    except TypeError:
        return None
