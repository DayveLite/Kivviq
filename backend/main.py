"""
FastAPI application factory
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import DEBUG
from app.api.v1 import runs, events, auth, keys   # ← add auth, keys

# Create app
app = FastAPI(
    title="Kivviq API",
    description="Execution observability for AI agents",
    version="0.1.0",
    debug=DEBUG
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(auth.router,  prefix="/api/v1", tags=["auth"])   # ← add this
app.include_router(keys.router,  prefix="/api/v1", tags=["keys"])   # ← add this
app.include_router(runs.router,  prefix="/api/v1", tags=["runs"])
app.include_router(events.router, prefix="/api/v1", tags=["events"])


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "service": "kivviq-api",
        "version": "0.1.0"
    }


@app.get("/")
def root():
    return {
        "message": "Kivviq API",
        "docs": "/docs",
        "version": "0.1.0"
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)