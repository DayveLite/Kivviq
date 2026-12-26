"""
LangChain / LangGraph support.

LLM calls made through OpenAI, Anthropic, Gemini, Mistral, Ollama or Bedrock
are already recorded by Kivviq's provider hooks, so this handler only adds what
those cannot see: tool calls. Pass it in your chain or agent config:

    from kivviq.integrations.langchain import KivviqCallbackHandler

    @kivviq.trace
    def run_agent(q):
        return agent.invoke(q, config={"callbacks": [KivviqCallbackHandler()]})

Only the tool's name, how long it took and whether it failed are recorded. The
tool's input and output are not read. It records nothing outside a traced
function.
"""

import logging
import time
from typing import Any, Dict, Optional

from kivviq.integrations.context import get_current_run

logger = logging.getLogger("kivviq")

try:  # langchain-core is optional; without it the class is still importable
    from langchain_core.callbacks import BaseCallbackHandler as _Base
except Exception:  # pragma: no cover - depends on the environment
    _Base = object


class KivviqCallbackHandler(_Base):  # type: ignore[misc, valid-type]
    def __init__(self, run: Optional[Any] = None):
        self._run = run
        self._tools: Dict[Any, Dict[str, Any]] = {}

    def _active(self):
        return self._run or get_current_run()

    def on_tool_start(self, serialized, input_str, *, run_id=None, **kwargs):
        # Only the tool's name is taken. input_str is deliberately ignored.
        name = (serialized or {}).get("name") or kwargs.get("name") or "tool"
        self._tools[run_id] = {"name": name, "epoch": time.time(), "perf": time.perf_counter()}

    def on_tool_end(self, output, *, run_id=None, **kwargs):
        self._finish(run_id, error=None)

    def on_tool_error(self, error, *, run_id=None, **kwargs):
        self._finish(run_id, error=error)

    def _finish(self, run_id, error):
        info = self._tools.pop(run_id, None)
        run = self._active()
        if info is None or run is None:
            return
        try:
            run.record_tool_call(
                tool_name=info["name"],
                started_epoch=info["epoch"],
                started_perf=info["perf"],
                error=error,
            )
        except Exception as exc:
            logger.debug("Kivviq: could not record tool call: %s", type(exc).__name__)
