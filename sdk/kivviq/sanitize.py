"""
The privacy gate.

Kivviq records operational metadata only. Nothing a customer's end user typed,
nothing a model said and nothing a tool received or returned may leave the
application. This module holds the rules that make that true:

  * labels (agent, tool and model names) must look like plain identifiers and
    must not look like private data;
  * exceptions are reduced to a category, a class name and a safe code. The
    exception message is never read;
  * numbers are accepted only as bounded integers.

The same rules are written down in schemas/telemetry-v1.schema.json, and the
backend enforces them again. This file is the SDK's copy.

None of these helpers ever put a rejected value into a log line, because the
rejected value may be exactly the private text we are trying to keep out.
"""

import logging
import re
from typing import Any, Dict, Optional

logger = logging.getLogger("kivviq")

LABEL_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,63}\Z")
ENV_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}\Z")
CODE_RE = re.compile(r"^[A-Za-z0-9_.-]{1,64}\Z")
CLASS_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,79}\Z")

# Things that look like private data. A label or code matching any of these is
# rejected even if it is otherwise a legal identifier.
_PRIVATE_PATTERNS = [
    re.compile(p)
    for p in (
        r"[0-9]{10,}",                                     # phone, card or account numbers
        r"eyJ[A-Za-z0-9_-]{10,}",                          # JWTs
        r"(sk|pk|rk|kvq|ghp|gho|xox[abp])[_-][A-Za-z0-9_-]{12,}",  # API keys
        r"[A-Za-z0-9]{32,}",                               # long opaque tokens
        r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}",  # UUIDs
    )
]

PROVIDERS = frozenset({
    "openai", "anthropic", "gemini", "mistral", "ollama", "bedrock",
    "azure_openai", "deepseek", "groq", "together", "fireworks",
    "openrouter", "xai", "perplexity", "other",
})

CATEGORIES = frozenset({
    "timeout", "rate_limit", "auth", "network", "provider_error",
    "validation", "tool_error", "internal", "unknown",
})

STOP_REASONS = frozenset({"stop", "length", "tool_use", "content_filter", "error", "other"})

# Provider error codes that are fixed vocabulary, never free text.
SAFE_ERROR_CODES = frozenset({
    "rate_limit_exceeded", "insufficient_quota", "context_length_exceeded",
    "invalid_api_key", "invalid_request_error", "model_not_found",
    "server_error", "overloaded_error", "authentication_error",
    "permission_error", "not_found_error", "rate_limit_error", "api_error",
    "timeout", "ThrottlingException", "ValidationException",
    "AccessDeniedException", "ModelTimeoutException",
    "ServiceUnavailableException", "ModelNotReadyException",
    "InternalServerException", "ResourceNotFoundException",
})

_warned = set()


def _warn_once(kind: str, message: str) -> None:
    if kind not in _warned:
        _warned.add(kind)
        logger.warning("Kivviq: %s", message)


def looks_private(text: str) -> bool:
    return any(p.search(text) for p in _PRIVATE_PATTERNS)


def is_safe_label(value: Any, pattern: "re.Pattern" = LABEL_RE) -> bool:
    return (
        isinstance(value, str)
        and bool(pattern.match(value))
        and not looks_private(value)
    )


def clean_label(value: Any, what: str, fallback: str = "unknown") -> str:
    """
    Return value if it is a legal label, otherwise the fallback.

    The warning names what was rejected ("tool name") but never shows it.
    """
    if is_safe_label(value):
        return value
    _warn_once(
        "label:" + what,
        "a %s was replaced with '%s' because it is not a plain label "
        "(letters, digits, _ . : / -, up to 64 characters) or it looks like "
        "private data. Kivviq never records free text." % (what, fallback),
    )
    return fallback


def clean_environment(value: Any) -> Optional[str]:
    if value is None or value == "":
        return None
    if is_safe_label(value, ENV_RE):
        return value
    _warn_once(
        "environment",
        "the environment name was ignored because it is not a plain label.",
    )
    return None


def clean_provider(value: Any) -> str:
    text = str(value or "").lower().replace("-", "_")
    return text if text in PROVIDERS else "other"


def safe_int(value: Any, hi: int, lo: int = 0) -> Optional[int]:
    """A bounded integer, or None. Booleans and floats with fractions are refused."""
    if isinstance(value, bool):
        return None
    if isinstance(value, float):
        if value != value or value in (float("inf"), float("-inf")) or value != int(value):
            return None
        value = int(value)
    if isinstance(value, int) and lo <= value <= hi:
        return value
    return None


_STOP_MAP = {
    "stop": "stop", "end_turn": "stop", "stop_sequence": "stop", "eos": "stop",
    "length": "length", "max_tokens": "length", "model_length": "length",
    "tool_calls": "tool_use", "tool_use": "tool_use", "function_call": "tool_use",
    "content_filter": "content_filter", "safety": "content_filter",
    "guardrail_intervened": "content_filter", "content_filtered": "content_filter",
    "recitation": "content_filter", "blocklist": "content_filter",
    "error": "error",
}


def normalize_stop_reason(value: Any) -> Optional[str]:
    if value is None or value == "":
        return None
    # Enum members (google.genai FinishReason) and plain strings both end up here.
    text = getattr(value, "name", None) or str(value)
    text = text.rsplit(".", 1)[-1].strip().lower()
    return _STOP_MAP.get(text, "other")


# ── Exceptions → category, class name, code ─────────────────────────────

def _http_status(exc: BaseException) -> Optional[int]:
    candidates = []
    for attr in ("status_code", "http_status", "status"):
        candidates.append(getattr(exc, attr, None))
    response = getattr(exc, "response", None)
    if response is not None:
        if isinstance(response, dict):  # botocore ClientError
            meta = response.get("ResponseMetadata")
            if isinstance(meta, dict):
                candidates.append(meta.get("HTTPStatusCode"))
        else:
            candidates.append(getattr(response, "status_code", None))
    for c in candidates:
        n = safe_int(c, 599, 100)
        if n is not None:
            return n
    return None


def _provider_code(exc: BaseException) -> Optional[str]:
    """A provider's own error code, but only if it is in the fixed vocabulary."""
    found = []
    for attr in ("code", "type"):
        found.append(getattr(exc, attr, None))
    body = getattr(exc, "body", None)
    if isinstance(body, dict):
        inner = body.get("error") if isinstance(body.get("error"), dict) else body
        found.extend([inner.get("code"), inner.get("type")])
    response = getattr(exc, "response", None)
    if isinstance(response, dict):  # botocore ClientError
        err = response.get("Error")
        if isinstance(err, dict):
            found.append(err.get("Code"))
    for c in found:
        if isinstance(c, str) and c in SAFE_ERROR_CODES:
            return c
    return None


def _category_from_status(status: int) -> Optional[str]:
    if status in (401, 403):
        return "auth"
    if status in (408, 504):
        return "timeout"
    if status == 429:
        return "rate_limit"
    if status in (400, 404, 409, 413, 422):
        return "validation"
    if 500 <= status <= 599:
        return "provider_error"
    return None


def _category_from_name(exc: BaseException) -> Optional[str]:
    names = [c.__name__.lower() for c in type(exc).__mro__]
    joined = " ".join(names)
    if "timeout" in joined or "timedout" in joined:
        return "timeout"
    if "ratelimit" in joined or "throttl" in joined or "toomanyrequests" in joined:
        return "rate_limit"
    if any(k in joined for k in ("authentication", "unauthorized", "forbidden", "permissiondenied", "accessdenied")):
        return "auth"
    if any(k in joined for k in ("connectionerror", "connecterror", "networkerror", "dnserror", "sslerror", "socketerror", "brokenpipe", "connectionreset")):
        return "network"
    if "validation" in joined or isinstance(exc, (ValueError, TypeError)):
        return "validation"
    return None


def categorize_exception(exc: BaseException, context: str = "internal") -> Dict[str, Any]:
    """
    Reduce an exception to what Kivviq may record.

    context is "llm", "tool" or "internal" and only decides the generic bucket
    used when nothing more specific is known. The exception's message, args
    and traceback are never read.

    Returns {"category", "exception_class", "code" (optional), "retryable"}.
    """
    status = _http_status(exc)
    category = (_category_from_status(status) if status else None) or _category_from_name(exc)
    if category is None:
        category = {"llm": "provider_error", "tool": "tool_error"}.get(context, "unknown")
    elif category == "validation" and context == "tool" and status is None:
        category = "tool_error"

    cls = type(exc).__name__
    if not (CLASS_RE.match(cls) and not looks_private(cls)):
        cls = "Exception"

    code = None
    if status:
        code = str(status)
    else:
        provider_code = _provider_code(exc)
        if provider_code:
            code = provider_code

    out: Dict[str, Any] = {
        "category": category,
        "exception_class": cls,
        "retryable": category in ("timeout", "rate_limit", "network")
        or (status is not None and (status == 429 or 500 <= status <= 599)),
    }
    if code:
        out["code"] = code
    return out
