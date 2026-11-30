"""
LangChain / LangGraph support.

LLM calls made through OpenAI, Anthropic, Gemini, Mistral, Ollama or Bedrock
are already recorded by Kivviq's provider hooks, so this handler only adds what
those cannot see: tool calls. Pass it in your chain or agent config:

    from kivviq.integrations.langchain import KivviqCallbackHandler

    @kivviq.trace
    def run_agent(q):
        return agent.invoke({"input": q}, config={"callbacks": [KivviqCallbackHandler()]})

It records nothing outside a traced function.
"""

import logging
import time
from typing import Any, Dict, Optional

from kivviq.event import EventType
from kivviq.integrations.context import get_current_run
from kivviq.integrations.normalize import clip

logger = logging.getLogger("kivviq")

try:  # langchain-core is optional; without it the class is still importable
    from langchain_core.callbacks import BaseCallbackHandler as _Base
except Exception:  # pragma: no cover - depends on the environment
    _Base = object


def _plain(value: Any) -> Any:
    """Tool outputs may be ToolMessage objects; keep only the content."""
    content = getattr(value, "content", value)
    return clip(content if isinstance(content, str) else repr(content))


class KivviqCallbackHandler(_Base):  # type: ignore[misc, valid-type]
    def __init__(self, run: Optional[Any] = None):
        self._run = run
        self._tools: Dict[Any, Dict[str, Any]] = {}

    def _active(self):
        return self._run or get_current_run()

    def on_tool_start(self, serialized, input_str, *, run_id=None, **kwargs):
        name = (serialized or {}).get("name") or kwargs.get("name") or "tool"
        self._tools[run_id] = {"name": name, "input": clip(input_str), "t0": time.perf_counter()}

    def on_tool_end(self, output, *, run_id=None, **kwargs):
        self._finish(run_id, output=_plain(output), error=None)

    def on_tool_error(self, error, *, run_id=None, **kwargs):
        self._finish(run_id, output=None, error=error)

    def _finish(self, run_id, output, error):
        info = self._tools.pop(run_id, None)
        run = self._active()
        if info is None or run is None:
            return
        try:
            payload = {
                "tool": info["name"],
                "input": info["input"],
                "output": output,
                "duration_ms": int((time.perf_counter() - info["t0"]) * 1000),
            }
            if error is not None:
                payload["error"] = f"{type(error).__name__}: {error}"
            run._log_event(
                event_type=EventType.TOOL_CALL, name=info["name"], payload=payload
            )
        except Exception as exc:
            logger.debug("Kivviq: could not record tool call: %s", exc)
