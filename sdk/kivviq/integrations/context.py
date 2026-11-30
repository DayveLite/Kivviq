"""
Which run is active right now.

install_hooks() records the run here so code inside a traced function
(for example the LangChain callback handler) can find it without being
handed the Run object.
"""

import contextvars
from typing import Any, Optional

_current: contextvars.ContextVar = contextvars.ContextVar("kivviq_current_run", default=None)
# Fallback for worker threads that do not inherit the context.
_last: Optional[Any] = None


def set_current_run(run: Any) -> None:
    global _last
    _current.set(run)
    _last = run


def clear_current_run() -> None:
    global _last
    _current.set(None)
    _last = None


def get_current_run() -> Optional[Any]:
    return _current.get() or _last
