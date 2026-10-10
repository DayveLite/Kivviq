"""
Runs API endpoints
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List

from app.api.deps import get_db, resolve_api_keys
from app.schemas.run import RunCreate, RunUpdate, RunResponse, RunListResponse
from app.services.run_service import RunService
from app.processors.run_processor import process_run

router = APIRouter()


@router.post("/runs", response_model=RunResponse, status_code=201)
def create_run(
    body: RunCreate,
    api_keys: List[str] = Depends(resolve_api_keys),
    db: Session = Depends(get_db)
):
    """Create a new agent run."""
    # Use the first available API key to tag the run
    api_key = api_keys[0] if api_keys else "unknown"

    run = RunService.create_run(
        db=db,
        name=body.name,
        api_key=api_key,
        metadata=body.metadata
    )
    return run


@router.get("/runs", response_model=RunListResponse)
def list_runs(
    skip: int = 0,
    limit: int = 50,
    api_keys: List[str] = Depends(resolve_api_keys),
    db: Session = Depends(get_db)
):
    """List all runs scoped to current credentials."""
    runs = RunService.get_runs_by_keys(
        db=db, api_keys=api_keys, skip=skip, limit=limit
    )
    total = RunService.count_runs_by_keys(db=db, api_keys=api_keys)
    return RunListResponse(runs=runs, total=total)


@router.get("/runs/{run_id}")
def get_run(
    run_id: str,
    api_keys: List[str] = Depends(resolve_api_keys),
    db: Session = Depends(get_db)
):
    """Get a single run with its full event timeline."""
    run = RunService.get_run_by_keys(
        db=db, run_id=run_id, api_keys=api_keys
    )
    if not run:
        raise HTTPException(status_code=404, detail=f"Run {run_id} not found")
    return process_run(run)


@router.patch("/runs/{run_id}", response_model=RunResponse)
def update_run(
    run_id: str,
    body: RunUpdate,
    api_keys: List[str] = Depends(resolve_api_keys),
    db: Session = Depends(get_db)
):
    """End a run with final status."""
    allowed = {"success", "error"}
    if body.status not in allowed:
        raise HTTPException(status_code=422, detail=f"Status must be: {allowed}")

    run = RunService.update_run_by_keys(
        db=db,
        run_id=run_id,
        api_keys=api_keys,
        status=body.status,
        error_message=body.error_message
    )
    if not run:
        raise HTTPException(status_code=404, detail=f"Run {run_id} not found")
    return run