"""
FastAPI application factory
"""

import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import DEBUG
from app.api.v1 import runs, events
from app.middleware.logger import RequestLoggerMiddleware
from app.middleware.error_handler import (
    http_exception_handler,
    validation_exception_handler,
    general_exception_handler,
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%H:%M:%S",
)

logger = logging.getLogger("kivviq.api")

# Create app
app = FastAPI(
    title="Kivviq API",
    description="Execution observability for AI agents",
    version="0.1.0",
    debug=DEBUG,
    # Disable default exception handlers — we register our own below
    docs_url="/docs",
    redoc_url="/redoc",
)

# ──────────────────────────────────────────
# Middleware (order matters — first added = outermost)
# ──────────────────────────────────────────

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Request logger
app.add_middleware(RequestLoggerMiddleware)

# ──────────────────────────────────────────
# Exception handlers
# ──────────────────────────────────────────

app.add_exception_handler(
    StarletteHTTPException,
    http_exception_handler
)

app.add_exception_handler(
    RequestValidationError,
    validation_exception_handler
)

app.add_exception_handler(
    Exception,
    general_exception_handler
)

# ──────────────────────────────────────────
# Routers
# ──────────────────────────────────────────

app.include_router(runs.router, prefix="/api/v1", tags=["runs"])
app.include_router(events.router, prefix="/api/v1", tags=["events"])


# ──────────────────────────────────────────
# Core routes
# ──────────────────────────────────────────

@app.get("/health", tags=["system"])
def health_check():
    """Health check endpoint"""
    return {
        "status": "healthy",
        "service": "kivviq-api",
        "version": "0.1.0"
    }


@app.get("/", tags=["system"])
def root():
    """Root endpoint"""
    return {
        "message": "Kivviq API",
        "docs": "/docs",
        "version": "0.1.0"
    }