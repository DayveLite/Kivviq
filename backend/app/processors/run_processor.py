"""
Run processor — transforms raw DB data into structured output

This is where raw events become a timeline.
Later this will also compute:
  - latency
  - costs
  - summaries
  - AI explanations (V2+)
"""

from typing import Optional
from app.models.run import Run


def process_run(run: Run) -> dict:
    """
    Transform a Run + its Events into a structured timeline response.

    This is what the frontend renders.
    This is what answers: "What happened inside my AI agent?"
    """

    # Sort events by timestamp
    events = sorted(run.events, key=lambda e: e.timestamp)

    # Calculate duration
    duration_ms: Optional[int] = None
    if run.started_at and run.ended_at:
        duration_ms = int(
            (run.ended_at - run.started_at).total_seconds() * 1000
        )

    # Build summary
    summary = {
        "total_events": len(events),
        "llm_calls":   len([e for e in events if e.type == "LLM_CALL"]),
        "tool_calls":  len([e for e in events if e.type == "TOOL_CALL"]),
        "errors":      len([e for e in events if e.type == "ERROR"]),
        "duration_ms": duration_ms,
    }

    # Build timeline
    timeline = [
        {
            "id":        str(event.id),
            "type":      event.type,
            "name":      event.name,
            "payload":   event.payload,
            "timestamp": event.timestamp.isoformat(),
        }
        for event in events
    ]

    return {
        "id":            str(run.id),
        "name":          run.name,
        "status":        run.status,
        "run_metadata":  run.run_metadata,
        "started_at":    run.started_at.isoformat() if run.started_at else None,
        "ended_at":      run.ended_at.isoformat() if run.ended_at else None,
        "error_message": run.error_message,
        "created_at":    run.created_at.isoformat() if run.created_at else None,
        "summary":       summary,
        "events":        timeline,
    }