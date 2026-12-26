"""
Kivviq — main SDK class.

Usage:
    from kivviq import Kivviq

    kivviq = Kivviq(api_key="kvq_xxxxx")

    @kivviq.trace
    def my_agent():
        pass
"""

import logging
import os
from typing import Any, Optional

from kivviq.config import DEFAULT_BACKEND_URL
from kivviq.http_client import KivviqHTTPClient
from kivviq.run import Run
from kivviq._state import set_default_client

logger = logging.getLogger("kivviq")


class Kivviq:

    def __init__(
        self,
        api_key: Optional[str] = None,
        backend_url: Optional[str] = None,
        environment: Optional[str] = None,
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

        # Optional label such as "production" or "staging".
        self.environment = environment or os.getenv("KIVVIQ_ENVIRONMENT") or None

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

    def start_run(self, name: str, metadata: Any = None) -> Run:
        """
        Start a new agent run.

        Args:
            name: A plain label for the agent, such as "support-agent"
                  (letters, digits, _ . : / -, up to 64 characters).
            metadata: Removed. Kivviq no longer records free-form data,
                  so this is accepted for older code and ignored.

        Nothing is sent until the run ends, so this never waits on the network
        and never fails because Kivviq is unreachable.
        """
        if metadata:
            _warn_metadata_ignored()
        return Run(
            http_client=self._http,
            agent_name=name,
            environment=self.environment,
        )

    def trace(self, func):
        """
        Decorator that traces a function as one agent run.

        Records the run's timing, model and tool names, token counts and
        error categories. It never records what was said or what any tool
        received or returned. Exceptions are always re-raised, and the
        function runs normally even if Kivviq is unreachable.

        Usage:
            @kivviq.trace
            def my_agent():
                ...
        """
        from kivviq.trace import traced
        return traced(func, lambda: self)

    def close(self):
        """Close the underlying HTTP session."""
        self._http.close()

    def __repr__(self):
        return (
            f"<Kivviq "
            f"api_key=[REDACTED] "
            f"backend={self.backend_url}>"
        )


_metadata_warned = False


def _warn_metadata_ignored() -> None:
    global _metadata_warned
    if not _metadata_warned:
        _metadata_warned = True
        logger.warning(
            "Kivviq: start_run(metadata=...) is ignored. Kivviq no longer "
            "records free-form data."
        )
