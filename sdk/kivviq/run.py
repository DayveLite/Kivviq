"""
Run class — represents one active agent run.

Returned by Kivviq.start_run().
Used internally by @trace decorator.
"""

import logging
from typing import Optional, Dict, Any, TYPE_CHECKING

from kivviq.event import EventType, build_event_payload

if TYPE_CHECKING:
    from kivviq.http_client import KivviqHTTPClient

logger = logging.getLogger("kivviq")


class Run:
    """
    Wraps an active run in the Kivviq backend.

    Usage:
        run = kivviq.start_run("my-agent")
        run.log("Starting step 1")
        run.end(status="success")
    """

    def __init__(self, run_id: str, http_client: "KivviqHTTPClient"):
        self.run_id = run_id
        self._http = http_client
        self._ended = False

    # ──────────────────────────────────────────
    # Public API
    # ──────────────────────────────────────────

    def log(
        self,
        message: str,
        metadata: Optional[Dict[str, Any]] = None
    ) -> bool:
        """
        Log a custom message.
        Convenience method for developers.

        Usage:
            run.log("Calling search tool")
            run.log("Got response", metadata={"tokens": 150})
        """
        return self._log_event(
            event_type=EventType.USER_INPUT,
            name="log",
            payload={
                "message": message,
                **(metadata or {})
            }
        )

    def end(
        self,
        status: str = "success",
        error_message: Optional[str] = None
    ) -> bool:
        """
        End this run with a final status.

        Args:
            status: "success" or "error"
            error_message: Optional error description

        Returns:
            True if backend confirmed, False otherwise.
            Either way the run is marked as ended locally.
        """
        if self._ended:
            logger.warning(
                f"Kivviq: run {self.run_id} has already been ended."
            )
            return False

        self._ended = True

        response = self._http.patch(
            f"/api/v1/runs/{self.run_id}",
            {
                "status": status,
                "error_message": error_message
            }
        )

        return response is not None

    # ──────────────────────────────────────────
    # Internal
    # ──────────────────────────────────────────

    def _log_event(
        self,
        event_type: str,
        name: str,
        payload: Optional[Dict[str, Any]] = None
    ) -> bool:
        """
        Log any event to this run.
        Used internally by hooks (OpenAI, LangChain, etc.)
        """
        if self._ended:
            logger.warning(
                f"Kivviq: tried to log event to run "
                f"{self.run_id} but run has already ended."
            )
            return False

        data = build_event_payload(event_type, name, payload)

        response = self._http.post(
            f"/api/v1/runs/{self.run_id}/events",
            data
        )

        return response is not None

    def __repr__(self):
        return f"<Run id={self.run_id} ended={self._ended}>"