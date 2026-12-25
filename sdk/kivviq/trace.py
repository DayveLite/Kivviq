"""
Standalone @trace decorator.

Works with or without explicit Kivviq initialization.

Option 1 — Explicit init (recommended):
    kivviq = Kivviq(api_key="kvq_xxx")

    @kivviq.trace
    def my_agent(): ...

Option 2 — Env var:
    # Set KIVVIQ_API_KEY=kvq_xxx in environment
    from kivviq import trace

    @trace
    def my_agent(): ...

Option 3 — No init, no env var:
    @trace
    def my_agent(): ...
    # Function runs normally, tracing silently disabled

What is recorded: when the run started and ended, which model and tool names
were involved, token counts, durations and error categories. What is never
recorded: the function's arguments, its return value, prompts, responses, and
the text of any exception.
"""

import asyncio
import inspect
import os
import logging
from functools import wraps
from typing import Any, Callable, Optional

from kivviq._state import get_default_client
from kivviq.integrations import install_hooks, uninstall_hooks
from kivviq.config import DEFAULT_BACKEND_URL

logger = logging.getLogger("kivviq")

_CANCELLATIONS = (asyncio.CancelledError, KeyboardInterrupt, SystemExit, GeneratorExit)


def _resolve_client():
    """
    Find or create a Kivviq client.

    Priority:
    1. Global client (set when Kivviq() was instantiated)
    2. Client created from KIVVIQ_API_KEY env var
    3. None (tracing disabled)
    """
    client = get_default_client()
    if client is not None:
        return client

    api_key = os.getenv("KIVVIQ_API_KEY")
    if api_key:
        from kivviq.client import Kivviq  # Lazy import: avoid circular
        backend_url = os.getenv("KIVVIQ_BACKEND_URL", DEFAULT_BACKEND_URL)
        return Kivviq(api_key=api_key, backend_url=backend_url)

    logger.debug(
        "Kivviq: @trace called but no client configured. "
        "Running without tracing. "
        "Call Kivviq(api_key='kvq_xxx') or set KIVVIQ_API_KEY to enable."
    )
    return None


def _end_run(run, exc: Optional[BaseException]) -> None:
    """End the run from the outcome of the traced function. Never raises."""
    try:
        if exc is None:
            run.end(status="success")
        elif isinstance(exc, _CANCELLATIONS):
            run.end(status="cancelled")
        else:
            run.end(status="error", error=exc)
    except Exception as err:
        logger.debug("Kivviq: could not end run: %s", type(err).__name__)


def traced(func: Callable, get_client: Callable[[], Any]) -> Callable:
    """Wrap func so each call is one run. Shared by trace() and Kivviq.trace()."""

    if inspect.iscoroutinefunction(func):
        @wraps(func)
        async def async_wrapper(*args, **kwargs):
            client = get_client()
            if client is None:
                return await func(*args, **kwargs)

            run = client.start_run(name=func.__name__)
            hooks = install_hooks(run)
            exc: Optional[BaseException] = None
            try:
                return await func(*args, **kwargs)
            except BaseException as e:
                exc = e
                raise  # Always re-raise
            finally:
                uninstall_hooks(hooks)
                _end_run(run, exc)

        return async_wrapper

    @wraps(func)
    def wrapper(*args, **kwargs):
        client = get_client()
        if client is None:
            return func(*args, **kwargs)

        run = client.start_run(name=func.__name__)
        hooks = install_hooks(run)
        exc: Optional[BaseException] = None
        try:
            return func(*args, **kwargs)
        except BaseException as e:
            exc = e
            raise  # Always re-raise
        finally:
            # Always remove hooks, even if the function failed.
            uninstall_hooks(hooks)
            _end_run(run, exc)

    return wrapper


def trace(func):
    """
    Standalone trace decorator.

    Automatically traces the decorated function as an agent run.
    Uses the global Kivviq client or falls back to env vars.
    """
    return traced(func, _resolve_client)
