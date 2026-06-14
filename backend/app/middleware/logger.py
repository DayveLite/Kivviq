"""
Request logging middleware.
Logs every request with method, path, status code, and duration.
"""

import time
import logging
from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response

logger = logging.getLogger("kivviq.api")


class RequestLoggerMiddleware(BaseHTTPMiddleware):
    """
    Logs every incoming request and its response status + duration.

    Example output:
        POST /api/v1/runs → 201 (45ms)
        GET  /api/v1/runs → 200 (12ms)
    """

    async def dispatch(self, request: Request, call_next) -> Response:
        start_time = time.time()

        try:
            response = await call_next(request)
            duration_ms = int((time.time() - start_time) * 1000)

            # Skip logging health checks to reduce noise
            if request.url.path != "/health":
                logger.info(
                    f"{request.method:<6} {request.url.path} "
                    f"→ {response.status_code} ({duration_ms}ms)"
                )

            return response

        except Exception as exc:
            duration_ms = int((time.time() - start_time) * 1000)
            logger.error(
                f"{request.method:<6} {request.url.path} "
                f"→ 500 ({duration_ms}ms) — {exc}"
            )
            raise