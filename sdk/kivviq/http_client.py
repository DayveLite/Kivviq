"""
HTTP client for communicating with Kivviq backend.

Critical rules:
1. NEVER raise exceptions — developer code must always run.
2. Retry once before giving up.
3. Return None on all failures.
"""

import time
import logging
from typing import Optional, Dict, Any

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
    """
    Thin HTTP wrapper around the Kivviq backend API.

    All methods:
    - Return dict on success
    - Return None on any failure (network, timeout, HTTP error, etc.)
    - Never raise exceptions
    - Retry once before giving up
    """

    def __init__(self, api_key: str, backend_url: str):
        self.api_key = api_key
        self.backend_url = backend_url.rstrip("/")

        # Create persistent session with auth headers
        self.session = requests.Session()
        self.session.headers.update({
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "X-Kivviq-SDK-Version": SDK_VERSION,
        })

        # Connection pool
        adapter = HTTPAdapter(pool_connections=5, pool_maxsize=10)
        self.session.mount("http://", adapter)
        self.session.mount("https://", adapter)

    def post(
        self,
        path: str,
        data: Dict[str, Any]
    ) -> Optional[Dict]:
        """
        POST request to backend.
        Retries once on failure.
        Returns response dict or None.
        """
        return self._request_with_retry("POST", path, data)

    def patch(
        self,
        path: str,
        data: Dict[str, Any]
    ) -> Optional[Dict]:
        """
        PATCH request to backend.
        Retries once on failure.
        Returns response dict or None.
        """
        return self._request_with_retry("PATCH", path, data)

    def get(self, path: str) -> Optional[Dict]:
        """
        GET request to backend.
        Retries once on failure.
        Returns response dict or None.
        """
        return self._request_with_retry("GET", path)

    # ──────────────────────────────────────────
    # Internal
    # ──────────────────────────────────────────

    def _request_with_retry(
        self,
        method: str,
        path: str,
        data: Optional[Dict[str, Any]] = None
    ) -> Optional[Dict]:
        """
        Make an HTTP request with one retry on failure.

        Attempts: MAX_RETRIES + 1 total.
        Waits RETRY_DELAY_SECONDS between attempts.

        Returns:
            Response dict on success.
            None if all attempts fail.
        """
        last_error = None

        for attempt in range(MAX_RETRIES + 1):
            try:
                result = self._make_request(method, path, data)
                if result is not None:
                    return result

                # result is None — request failed but didn't raise
                # Retry if we have attempts left
                if attempt < MAX_RETRIES:
                    logger.debug(
                        f"Kivviq: {method} {path} failed "
                        f"(attempt {attempt + 1}/{MAX_RETRIES + 1}). "
                        f"Retrying in {RETRY_DELAY_SECONDS}s..."
                    )
                    time.sleep(RETRY_DELAY_SECONDS)

            except Exception as e:
                last_error = e
                if attempt < MAX_RETRIES:
                    time.sleep(RETRY_DELAY_SECONDS)

        if last_error:
            logger.warning(
                f"Kivviq: {method} {path} failed after "
                f"{MAX_RETRIES + 1} attempts: {last_error}"
            )

        return None

    def _make_request(
        self,
        method: str,
        path: str,
        data: Optional[Dict[str, Any]] = None
    ) -> Optional[Dict]:
        """
        Make a single HTTP request.
        Returns dict on success, None on any failure.
        Never raises.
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
                logger.warning(f"Kivviq: Unknown HTTP method: {method}")
                return None

            response.raise_for_status()
            return response.json()

        except requests.exceptions.ConnectionError:
            logger.warning(
                f"Kivviq: cannot connect to backend at {self.backend_url}. "
                "Is the backend running?"
            )
            return None

        except requests.exceptions.Timeout:
            logger.warning(
                f"Kivviq: {method} {path} timed out "
                f"after {REQUEST_TIMEOUT_SECONDS}s."
            )
            return None

        except requests.exceptions.HTTPError as e:
            logger.warning(
                f"Kivviq: {method} {path} failed with HTTP error: {e}"
            )
            return None

        except Exception as e:
            logger.warning(
                f"Kivviq: {method} {path} unexpected error: {e}"
            )
            return None

    def __repr__(self):
        return (
            f"<KivviqHTTPClient "
            f"backend={self.backend_url} "
            f"api_key={self.api_key[:8]}...>"
        )