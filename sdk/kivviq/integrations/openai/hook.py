"""
OpenAI hook — intercepts OpenAI API calls.

How it works:
1. Patches `openai.resources.chat.completions.Completions.create`
   at the class level (affects all OpenAI client instances)
2. Captures: model, tokens, latency, prompt, response
3. Logs as LLM_CALL event to the active run
4. Restores original method when uninstall() is called

Developer writes:
    @kivviq.trace
    def my_agent():
        response = client.chat.completions.create(...)

Kivviq automatically logs:
    LLM_CALL event {
        model: "gpt-4",
        tokens_in: 150,
        tokens_out: 302,
        duration_ms: 2300,
        messages: [...],
        response: "..."
    }
"""

import time
import logging
from typing import Optional, TYPE_CHECKING

if TYPE_CHECKING:
    from kivviq.run import Run

logger = logging.getLogger("kivviq")

# Max characters to store for prompt/response content
# Prevents huge payloads for long conversations
_MAX_CONTENT_LENGTH = 2000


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
            return "azure-openai"
    except Exception:
        pass
    return "openai"


class OpenAIHook:
    """
    Intercepts OpenAI chat completions and logs them as LLM_CALL events.

    Patches at the class level so ALL OpenAI client instances
    created in the developer's code are captured automatically.
    """

    def __init__(self, run: "Run"):
        self._run = run
        self._original_create = None
        self._installed = False

    def install(self) -> bool:
        """
        Install the interception hook.

        Returns:
            True if installed successfully.
            False if openai is not installed or hook failed.
        """
        try:
            from openai.resources.chat.completions import Completions

            # Save the original method before patching
            self._original_create = Completions.create

            # Capture variables for the closure
            original = self._original_create
            run = self._run

            def patched_create(self_client, *args, **kwargs):
                """
                Replacement for Completions.create.
                Calls the original and captures the result.
                """
                start_time = time.time()
                response = None
                error = None

                try:
                    response = original(self_client, *args, **kwargs)
                    return response

                except Exception as e:
                    error = e
                    raise

                finally:
                    # Always log — even if the call failed
                    duration_ms = int((time.time() - start_time) * 1000)
                    _capture_llm_call(
                        run=run,
                        kwargs=kwargs,
                        response=response,
                        error=error,
                        duration_ms=duration_ms,
                        base_url=getattr(
                            getattr(self_client, "_client", None),
                            "base_url", None
                        ),
                    )

            # Apply patch at class level
            Completions.create = patched_create
            self._installed = True
            return True

        except ImportError:
            logger.debug(
                "Kivviq: openai not installed — OpenAI hook skipped. "
                "Install with: pip install openai"
            )
            return False

        except Exception as e:
            logger.warning(f"Kivviq: failed to install OpenAI hook: {e}")
            return False

    def uninstall(self) -> None:
        """
        Remove the hook and restore the original method.
        Always called after a traced function completes.
        """
        if not self._installed:
            return

        try:
            from openai.resources.chat.completions import Completions

            if self._original_create is not None:
                Completions.create = self._original_create

            self._installed = False
            logger.debug("Kivviq: OpenAI hook removed")

        except Exception as e:
            logger.warning(f"Kivviq: failed to uninstall OpenAI hook: {e}")

    def __repr__(self):
        return f"<OpenAIHook installed={self._installed}>"


def _capture_llm_call(
    run: "Run",
    kwargs: dict,
    response,
    error: Optional[Exception],
    duration_ms: int,
    base_url=None,
) -> None:
    """
    Build and log an LLM_CALL event from OpenAI call data.

    Called in the `finally` block of patched_create.
    Always runs — whether the call succeeded or failed.
    Never raises — a logging failure must not crash developer code.
    """
    try:
        model = kwargs.get("model", "unknown")

        provider = _provider_from_base_url(base_url)

        payload = {
            "provider":    provider,
            "model":       model,
            "duration_ms": duration_ms,
        }

        # Capture input messages
        messages = kwargs.get("messages", [])
        if messages:
            payload["messages"] = [
                {
                    "role":    m.get("role", "unknown"),
                    "content": _truncate(str(m.get("content", "")))
                }
                for m in messages
                if isinstance(m, dict)
            ]

        # Capture token usage
        if response is not None:
            usage = getattr(response, "usage", None)
            if usage is not None:
                payload["tokens_in"]    = getattr(usage, "prompt_tokens",     0)
                payload["tokens_out"]   = getattr(usage, "completion_tokens", 0)
                payload["tokens_total"] = getattr(usage, "total_tokens",      0)

            # Capture response content
            choices = getattr(response, "choices", None)
            if choices:
                first_choice = choices[0]
                message = getattr(first_choice, "message", None)
                if message is not None:
                    content = getattr(message, "content", "") or ""
                    payload["response"] = _truncate(content)

        # Capture error if call failed
        if error is not None:
            payload["error"] = f"{type(error).__name__}: {str(error)}"

        run._log_event(
            event_type="LLM_CALL",
            name=f"{provider}/{model}",
            payload=payload
        )

    except Exception as e:
        # Hook logging must never crash developer code
        logger.warning(f"Kivviq: failed to capture OpenAI call details: {e}")


def _truncate(text: str, max_length: int = _MAX_CONTENT_LENGTH) -> str:
    """
    Truncate long strings to avoid huge event payloads.

    Args:
        text: String to truncate
        max_length: Maximum characters to keep

    Returns:
        Original text if short enough, truncated version otherwise.
    """
    if len(text) <= max_length:
        return text
    return text[:max_length] + f"... [truncated — {len(text)} chars total]"