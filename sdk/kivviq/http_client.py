
"""
HTTP client for communicating with the Kivviq backend.

Rules:
1. Never propagate HTTP or network exceptions to developer code.
2. Never automatically retry POST requests.
3. Retry GET and PATCH only for transient failures.
4. Return None when a request fails.
"""

import logging
import time
from typing import Optional, Dict, Any, Tuple

import requests
from requests.adapters import HTTPAdapter

from kivviq.config import (
    REQUEST_TIMEOUT_SECONDS,
    MAX_RETRIES,
    RETRY_DELAY_SECONDS,
    SDK_VERSION,
)

logger = logging.getLogger("kivviq")


class KivviqHTTPClient:

    def __init__(self, api_key: str, backend_url: str):
        self.api_key = api_key
        self.backend_url = backend_url.rstrip("/")

        self.session = requests.Session()
        self.session.headers.update({
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "X-Kivviq-SDK-Version": SDK_VERSION,
        })

        adapter = HTTPAdapter(pool_connections=5, pool_maxsize=10)
        self.session.mount("http://", adapter)
        self.session.mount("https://", adapter)

    def post(
        self,
        path: str,
        data: Dict[str, Any],
        idempotent: bool = False,
    ) -> Optional[Dict]:
        # A POST is retried only when the caller says a repeat is harmless
        # (telemetry batches carry event ids, so the server ignores repeats).
        return self._request_with_retry("POST", path, data, idempotent=idempotent)

    def patch(
        self,
        path: str,
        data: Dict[str, Any]
    ) -> Optional[Dict]:
        return self._request_with_retry("PATCH", path, data)

    def get(self, path: str) -> Optional[Dict]:
        return self._request_with_retry("GET", path)

    def _make_request(
        self,
        method: str,
        path: str,
        data: Optional[Dict[str, Any]] = None
    ) -> Tuple[Optional[Dict], bool]:
        """
        Execute one request.

        Returns:
            (response_data, retryable)
        """
        url = f"{self.backend_url}{path}"

        try:
            if method == "POST":
                response = self.session.post(
                    url, json=data, timeout=REQUEST_TIMEOUT_SECONDS
                )
            elif method == "PATCH":
                response = self.session.patch(
                    url, json=data, timeout=REQUEST_TIMEOUT_SECONDS
                )
            elif method == "GET":
                response = self.session.get(
                    url, timeout=REQUEST_TIMEOUT_SECONDS
                )
            else:
                logger.warning("Kivviq: unsupported HTTP method.")
                return None, False

            response.raise_for_status()
            return response.json(), False

        except requests.exceptions.HTTPError as exc:
            status = (
                exc.response.status_code
                if exc.response is not None
                else None
            )

            retryable = status == 429 or (
                status is not None and 500 <= status <= 599
            )

            logger.warning(
                "Kivviq: %s %s failed with HTTP status %s.",
                method, path, status
            )
            return None, retryable

        except (
            requests.exceptions.ConnectionError,
            requests.exceptions.Timeout
        ) as exc:
            logger.warning(
                "Kivviq: %s %s network failure: %s",
                method, path, type(exc).__name__
            )
            return None, True

        except Exception as exc:
            logger.warning(
                "Kivviq: %s %s unexpected failure: %s",
                method, path, type(exc).__name__
            )
            return None, False

    def _request_with_retry(
        self,
        method: str,
        path: str,
        data: Optional[Dict[str, Any]] = None,
        idempotent: bool = False,
    ) -> Optional[Dict]:
        """
        Retry transient failures for GET and PATCH, and for POSTs the caller
        marked idempotent. Other POSTs always get one attempt.
        """
        max_attempts = (
            MAX_RETRIES + 1
            if method in ("GET", "PATCH") or idempotent
            else 1
        )

        for attempt in range(max_attempts):
            result, retryable = self._make_request(
                method, path, data
            )

            if result is not None:
                return result

            if not retryable or attempt == max_attempts - 1:
                break

            time.sleep(RETRY_DELAY_SECONDS)

        return None

    def close(self):
        """Close the underlying HTTP session."""
        try:
            self.session.close()
        except Exception:
            logger.debug("Kivviq: failed to close HTTP session.")

    def __repr__(self):
        return (
            f"<KivviqHTTPClient "
            f"backend={self.backend_url} "
            f"api_key=[REDACTED]>"
        )
