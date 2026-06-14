"""
Runs API endpoints

POST   /api/v1/runs              Create run
GET    /api/v1/runs              List runs
GET    /api/v1/runs/{run_id}     Get run + timeline
PATCH  /api/v1/runs/{run_id}     End run
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_db, get_api_key
from app.schemas.run import RunCreate, RunUpdate, RunResponse, RunListResponse
from app.services.run_service import RunService
from app.processors.run_processor import process_run

router = APIRouter()


@router.post("/runs", response_model=RunResponse, status_code=201)
def create_run(
    body: RunCreate,
    api_key: str = Depends(get_api_key),
    db: Session = Depends(get_db)
):
    """
    Create a new agent run.

    SDK calls this when @trace starts.
    Returns run_id used for all subsequent event logging.
    """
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
    api_key: str = Depends(get_api_key),
    db: Session = Depends(get_db)
):
    """
    List all runs for this API key.
    Most recent first.
    """
    runs = RunService.get_runs(db=db, api_key=api_key, skip=skip, limit=limit)
    total = RunService.count_runs(db=db, api_key=api_key)

    return RunListResponse(runs=runs, total=total)


@router.get("/runs/{run_id}")
def get_run(
    run_id: str,
    api_key: str = Depends(get_api_key),
    db: Session = Depends(get_db)
):
    """
    Get a single run with its full event timeline.

    This is what the dashboard renders.
    This answers: "What happened inside my AI agent?"
    """
    run = RunService.get_run(db=db, run_id=run_id, api_key=api_key)

    if not run:
        raise HTTPException(
            status_code=404,
            detail=f"Run {run_id} not found"
        )

    return process_run(run)


@router.patch("/runs/{run_id}", response_model=RunResponse)
def update_run(
    run_id: str,
    body: RunUpdate,
    api_key: str = Depends(get_api_key),
    db: Session = Depends(get_db)
):
    """
    End a run by setting its final status.

    SDK calls this when @trace completes or errors.
    """
    allowed_statuses = {"success", "error"}
    if body.status not in allowed_statuses:
        raise HTTPException(
            status_code=422,
            detail=f"Status must be one of: {allowed_statuses}"
        )

    run = RunService.update_run(
        db=db,
        run_id=run_id,
        api_key=api_key,
        status=body.status,
        error_message=body.error_message
    )

    if not run:
        raise HTTPException(
            status_code=404,
            detail=f"Run {run_id} not found"
        )

    return run