"""
Shared machinery for LLM provider hooks.

A provider hook patches one SDK method (for example Anthropic's
Messages.create), times each call, and records an LLM_REQUEST and an
LLM_RESPONSE event. Adding a provider means implementing three small methods:

    resolve()           -> (class, "method_name") to wrap
    extract_request()   -> model name and how many tools were offered
    extract_response()  -> model name, token counts, stop reason and how many
                           tool calls were requested

These methods read operational numbers and names only. They never read
messages, prompts, completions or tool arguments, and the event builder has
no field that could carry them.

Rules every hook follows:
  * never raise into the developer's code because of telemetry
  * always re-raise the provider's own exceptions untouched
  * record a call once, even if wrappers are nested
"""

import contextvars
import functools
import logging
import time
from typing import Any, Dict, Optional, Tuple


logger = logging.getLogger("kivviq")

# True while one of our wrappers is mid-call. A wrapped method reached from
# inside another wrapped method (a framework layer, or hooks installed by
# nested traced functions) is passed through instead of recorded twice.
_recording = contextvars.ContextVar("kivviq_llm_recording", default=False)


class ProviderHook:
    provider = "unknown"

    def __init__(self, run: Any):
        self.run = run
        self._owner: Any = None
        self._attr: Optional[str] = None
        self._wrapper: Any = None
        self._state: Optional[Dict[str, bool]] = None

    # ── Implemented by each provider ────────────────

    def resolve(self) -> Optional[Tuple[Any, str]]:
        raise NotImplementedError

    def extract_request(self, args: tuple, kwargs: dict) -> Dict[str, Any]:
        raise NotImplementedError

    def extract_response(self, response: Any) -> Dict[str, Any]:
        raise NotImplementedError

    # ── Install / uninstall ─────────────────────────

    def install(self) -> bool:
        """Returns False (silently) if the provider SDK is not installed."""
        if self._wrapper is not None:
            return True
        try:
            target = self.resolve()
        except Exception as exc:  # ImportError, or the SDK layout changed
            logger.debug("Kivviq: %s hook unavailable: %s", self.provider, exc)
            return False
        if not target:
            return False

        owner, attr = target
        original = getattr(owner, attr, None)
        if original is None:
            return False

        hook = self
        state = {"disabled": False}

        @functools.wraps(original)
        def wrapper(*args: Any, **kwargs: Any) -> Any:
            if state["disabled"] or _recording.get():
                return original(*args, **kwargs)
            token = _recording.set(True)
            started = (time.time(), time.perf_counter())
            try:
                response = original(*args, **kwargs)
            except Exception as exc:
                hook._record(args, kwargs, None, started, exc)
                raise
            finally:
                _recording.reset(token)
            hook._record(args, kwargs, response, started, None)
            return response

        setattr(owner, attr, wrapper)
        self._owner, self._attr = owner, attr
        self._wrapper, self._original, self._state = wrapper, original, state
        return True

    def uninstall(self) -> None:
        if self._wrapper is None:
            return
        # Stop recording even if we cannot physically remove the wrapper
        # (another hook may have wrapped on top of ours since).
        if self._state is not None:
            self._state["disabled"] = True
        try:
            if getattr(self._owner, self._attr, None) is self._wrapper:
                setattr(self._owner, self._attr, self._original)
        except Exception as exc:
            logger.debug("Kivviq: could not restore %s: %s", self.provider, exc)
        self._wrapper = None

    # ── Recording ───────────────────────────────────

    def _record(
        self,
        args: tuple,
        kwargs: dict,
        response: Any,
        started: Tuple[float, float],
        error: Optional[BaseException],
    ) -> None:
        """Never raises."""
        try:
            fields = dict(self.extract_request(args, kwargs))
            if response is not None:
                for key, value in self.extract_response(response).items():
                    if value is not None:
                        fields[key] = value

            self.run.record_llm_call(
                provider=fields.pop("provider", self.provider),
                model=fields.pop("model", None),
                started_epoch=started[0],
                started_perf=started[1],
                error=error,
                **fields,
            )
        except Exception as exc:
            logger.debug("Kivviq: could not record %s call: %s", self.provider, type(exc).__name__)
