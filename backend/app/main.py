"""
FastAPI application factory
"""

import logging
import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import DEBUG, ENV
from app.api.v1 import runs, events
from app.api.v1 import auth, keys, admin
from app.middleware.logger import RequestLoggerMiddleware
from app.middleware.error_handler import (
    http_exception_handler,
    validation_exception_handler,
    general_exception_handler,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%H:%M:%S",
)

logger = logging.getLogger("kivviq.api")

app = FastAPI(
    title="Kivviq API",
    description="Execution observability for AI agents",
    version="0.1.0",
    debug=DEBUG,
)

# ── CORS ──────────────────────────────────────────
# Restrict in production — update ALLOWED_ORIGINS env var

# Extra origins (for example your deployed dashboard) come from the
# ALLOWED_ORIGINS env var, comma separated.
ALLOWED_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
] + [
    origin.strip().rstrip("/")
    for origin in os.getenv("ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Request logger ────────────────────────────────
app.add_middleware(RequestLoggerMiddleware)

# ── Exception handlers ────────────────────────────
app.add_exception_handler(StarletteHTTPException, http_exception_handler)
app.add_exception_handler(RequestValidationError, validation_exception_handler)
app.add_exception_handler(Exception, general_exception_handler)

# ── Routes ───────────────────────────────────────
app.include_router(auth.router,  prefix="/api/v1", tags=["auth"])
app.include_router(keys.router,  prefix="/api/v1", tags=["keys"])
app.include_router(runs.router,  prefix="/api/v1", tags=["runs"])
app.include_router(events.router, prefix="/api/v1", tags=["events"])
app.include_router(admin.router, prefix="/api/v1")


@app.get("/health", tags=["system"])
def health_check():
    return {"status": "healthy", "service": "kivviq-api", "version": "0.1.0"}


@app.get("/", tags=["system"])
def root():
    return {"message": "Kivviq API", "docs": "/docs", "version": "0.1.0"}