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
"""

import inspect
import os
import logging
from functools import wraps

from kivviq._state import get_default_client
from kivviq.integrations import install_hooks, uninstall_hooks
from kivviq.config import DEFAULT_BACKEND_URL

logger = logging.getLogger("kivviq")


def _resolve_client():
    """
    Find or create a Kivviq client.

    Priority:
    1. Global client (set when Kivviq() was instantiated)
    2. Client created from KIVVIQ_API_KEY env var
    3. None (tracing disabled)
    """
    # Use existing global client
    client = get_default_client()
    if client is not None:
        return client

    # Try env var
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


def trace(func):
    """
    Standalone trace decorator.

    Automatically traces the decorated function as an agent run.
    Uses the global Kivviq client or falls back to env vars.

    Usage:
        from kivviq import trace

        @trace
        def my_agent():
            response = openai_client.chat.completions.create(...)
            return response
    """
    if inspect.iscoroutinefunction(func):
        @wraps(func)
        async def async_wrapper(*args, **kwargs):
            client = _resolve_client()

            if client is None:
                return await func(*args, **kwargs)

            run = client.start_run(name=func.__name__)

            if run is None:
                return await func(*args, **kwargs)

            hooks = install_hooks(run)

            try:
                result = await func(*args, **kwargs)
                run.end(status="success")
                return result

            except Exception as e:
                run.end(
                    status="error",
                    error_message=f"{type(e).__name__}: {str(e)}"
                )
                raise

            finally:
                uninstall_hooks(hooks)

        return async_wrapper

    @wraps(func)
    def wrapper(*args, **kwargs):
        client = _resolve_client()

        # No client — run function without tracing
        if client is None:
            return func(*args, **kwargs)

        # Start run
        run = client.start_run(name=func.__name__)

        # Backend unreachable — run without tracing
        if run is None:
            return func(*args, **kwargs)

        # Install integration hooks (OpenAI, etc.)
        hooks = install_hooks(run)

        try:
            result = func(*args, **kwargs)
            run.end(status="success")
            return result

        except Exception as e:
            run.end(
                status="error",
                error_message=f"{type(e).__name__}: {str(e)}"
            )
            raise  # Always re-raise

        finally:
            # Always remove hooks — even if function failed
            uninstall_hooks(hooks)

    return wrapper