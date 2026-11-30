"""
Kivviq — main SDK class.

Usage:
    from kivviq import Kivviq

    kivviq = Kivviq(api_key="kvq_xxxxx")

    @kivviq.trace
    def my_agent():
        pass
"""

import inspect
import logging
import os
from functools import wraps
from typing import Optional, Dict, Any

from kivviq.config import DEFAULT_BACKEND_URL
from kivviq.http_client import KivviqHTTPClient
from kivviq.run import Run
from kivviq._state import set_default_client
from kivviq.integrations import install_hooks, uninstall_hooks

logger = logging.getLogger("kivviq")


class Kivviq:

    def __init__(
        self,
        api_key: Optional[str] = None,
        backend_url: Optional[str] = None
    ):
        # If api_key explicitly passed (even empty string), use it directly.
        # Only fall back to env var if api_key was not provided at all (None).
        if api_key is not None:
            resolved_key = api_key.strip()
        else:
            resolved_key = os.getenv("KIVVIQ_API_KEY", "").strip()

        if not resolved_key:
            raise ValueError(
                "Kivviq requires an API key. "
                "Pass it directly: Kivviq(api_key='kvq_xxx') "
                "or set the KIVVIQ_API_KEY environment variable."
            )

        self.api_key = resolved_key

        # Resolve backend URL: arg → env var → default
        self.backend_url = (
            backend_url
            or os.getenv("KIVVIQ_BACKEND_URL")
            or DEFAULT_BACKEND_URL
        )

        # Create HTTP client
        self._http = KivviqHTTPClient(
            api_key=self.api_key,
            backend_url=self.backend_url
        )

        # Register as global default client
        # This allows @trace to find this instance
        set_default_client(self)

        logger.debug(f"Kivviq initialized. Backend: {self.backend_url}")

    # ──────────────────────────────────────────
    # Public API
    # ──────────────────────────────────────────

    def start_run(
        self,
        name: str,
        metadata: Optional[Dict[str, Any]] = None
    ) -> Optional[Run]:
        """
        Start a new agent run.

        Args:
            name: Name of the agent or function
            metadata: Optional context dict
                      (environment, model, version, etc.)

        Returns:
            Run object or None if backend is unreachable.
            None means tracing is disabled for this run.
            Developer code should still execute.
        """
        response = self._http.post(
            "/api/v1/runs",
            {
                "name": name,
                "metadata": metadata or {}
            }
        )

        if response is None:
            logger.warning(
                f"Kivviq: could not start run '{name}'. "
                "Tracing disabled for this execution."
            )
            return None

        run_id = response.get("id")

        if not run_id:
            logger.warning(
                "Kivviq: backend returned a response with no run ID."
            )
            return None

        return Run(run_id=str(run_id), http_client=self._http)

    def trace(self, func):
        """
        Decorator that automatically traces a function.

        What happens:
        1. Run is created in Kivviq backend
        2. Integration hooks are installed (OpenAI, etc.)
        3. Function executes
        4. Hooks are removed
        5. Run is ended with success or error status

        Guarantees:
        - Exceptions are always re-raised (never swallowed)
        - Function executes even if backend is unreachable
        - Hooks are always removed (even on exception)
        - Developer code is never affected by SDK failures

        Usage:
            @kivviq.trace
            def my_agent():
                response = openai_client.chat.completions.create(...)
                return response
        """
        if inspect.iscoroutinefunction(func):
            @wraps(func)
            async def async_wrapper(*args, **kwargs):
                run = self.start_run(name=func.__name__)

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
            run = self.start_run(name=func.__name__)

            # Backend down — still run the function without tracing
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

    def close(self):
        """Close the underlying HTTP session."""
        self._http.close()
    
    def __repr__(self):
        return (
            f"<Kivviq "
            f"api_key=[REDACTED] "
            f"backend={self.backend_url}>"
        )

