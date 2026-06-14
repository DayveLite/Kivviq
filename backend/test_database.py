#!/usr/bin/env python3
"""
Phase 1 — Database test script

Proves the full database layer works:
1. Connect to PostgreSQL
2. Create a Run
3. Create Events linked to that Run
4. Query everything back
5. Display timeline
6. Verify relationships
"""

import sys
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from datetime import datetime, timedelta
from app.db.session import SessionLocal
from app.models.run import Run
from app.models.event import Event


def test_database():
    print("\n" + "=" * 60)
    print("KIVVIQ — DATABASE TEST")
    print("=" * 60)

    session = SessionLocal()

    try:
        # ─────────────────────────────────────────
        # 1. Create a Run
        # ─────────────────────────────────────────
        print("\n[1] Creating Run...")

        run = Run(
            name="flight-finder-agent",
            api_key="kvq_test_abc123",
            status="running",
            run_metadata={
                "environment": "development",
                "model": "gpt-4",
                "agent_version": "1.0.0",
                "python_version": "3.11"
            },
            started_at=datetime.utcnow()
        )

        session.add(run)
        session.flush()

        run_id = run.id
        print(f"    ✅ Run created: {run_id}")
        print(f"    Name: {run.name}")
        print(f"    Status: {run.status}")

        # ─────────────────────────────────────────
        # 2. Create Events
        # ─────────────────────────────────────────
        print("\n[2] Creating Events...")

        base_time = datetime.utcnow()

        events = [
            Event(
                run_id=run_id,
                type="USER_INPUT",
                name="user_question",
                payload={
                    "message": "Find cheapest flights from NYC to LA"
                },
                timestamp=base_time
            ),
            Event(
                run_id=run_id,
                type="LLM_CALL",
                name="openai_gpt4",
                payload={
                    "model": "gpt-4",
                    "tokens_in": 125,
                    "tokens_out": 302,
                    "cost": 0.0034,
                    "latency_ms": 2300
                },
                timestamp=base_time + timedelta(seconds=1)
            ),
            Event(
                run_id=run_id,
                type="TOOL_CALL",
                name="search_flights",
                payload={
                    "tool": "search_flights",
                    "input": {"origin": "NYC", "destination": "LA"},
                    "output": {"flights": 3, "cheapest": "$245"},
                    "latency_ms": 800
                },
                timestamp=base_time + timedelta(seconds=3)
            ),
            Event(
                run_id=run_id,
                type="OUTPUT",
                name="agent_response",
                payload={
                    "message": "The cheapest flight from NYC to LA is United Airlines at $245."
                },
                timestamp=base_time + timedelta(seconds=4)
            ),
        ]

        for event in events:
            session.add(event)

        # Update run to success
        run.status = "success"
        run.ended_at = base_time + timedelta(seconds=4)

        session.commit()
        print(f"    ✅ Created {len(events)} events")

        # ─────────────────────────────────────────
        # 3. Query back
        # ─────────────────────────────────────────
        print("\n[3] Querying data back...")

        retrieved_run = session.query(Run).filter(
            Run.id == run_id
        ).first()

        assert retrieved_run is not None, "Run not found!"
        assert str(retrieved_run.id) == str(run_id), "Run ID mismatch!"
        assert retrieved_run.status == "success", "Status mismatch!"

        retrieved_events = session.query(Event).filter(
            Event.run_id == run_id
        ).order_by(Event.timestamp).all()

        assert len(retrieved_events) == 4, f"Expected 4 events, got {len(retrieved_events)}"
        print(f"    ✅ Found run with {len(retrieved_events)} events")

        # ─────────────────────────────────────────
        # 4. Display Timeline
        # ─────────────────────────────────────────
        print("\n[4] Timeline:")
        print("-" * 60)
        print(f"  Run:         {retrieved_run.name}")
        print(f"  Status:      {retrieved_run.status}")
        print(f"  API Key:     {retrieved_run.api_key}")
        print(f"  Environment: {retrieved_run.run_metadata.get('environment')}")
        print(f"  Model:       {retrieved_run.run_metadata.get('model')}")
        print(f"  Duration:    {(retrieved_run.ended_at - retrieved_run.started_at).total_seconds()}s")
        print()

        for i, event in enumerate(retrieved_events, 1):
            time_str = event.timestamp.strftime("%H:%M:%S")
            print(f"  {i}. [{time_str}] {event.type}")
            print(f"     Name: {event.name}")

            if event.type == "LLM_CALL":
                p = event.payload
                print(f"     Model: {p.get('model')} | Tokens in: {p.get('tokens_in')} | Tokens out: {p.get('tokens_out')}")
                print(f"     Cost: ${p.get('cost')} | Latency: {p.get('latency_ms')}ms")

            elif event.type == "TOOL_CALL":
                p = event.payload
                print(f"     Tool: {p.get('tool')} | Latency: {p.get('latency_ms')}ms")
                print(f"     Output: {p.get('output')}")

            elif event.type == "USER_INPUT":
                print(f"     Message: {event.payload.get('message')}")

            elif event.type == "OUTPUT":
                print(f"     Message: {event.payload.get('message')}")

            if i < len(retrieved_events):
                print("         ↓")

        print("-" * 60)

        # ─────────────────────────────────────────
        # 5. Verify Relationships
        # ─────────────────────────────────────────
        print("\n[5] Verifying relationships...")

        assert len(retrieved_run.events) == 4, "Relationship broken!"
        print(f"    ✅ run.events returns {len(retrieved_run.events)} events")

        first_event = retrieved_events[0]
        assert str(first_event.run.id) == str(run_id), "Back-reference broken!"
        print(f"    ✅ event.run returns correct run")

        # ─────────────────────────────────────────
        # 6. Verify Cascade Delete
        # ─────────────────────────────────────────
        print("\n[6] Verifying cascade delete...")

        session.delete(retrieved_run)
        session.commit()

        deleted_events = session.query(Event).filter(
            Event.run_id == run_id
        ).all()

        assert len(deleted_events) == 0, "Cascade delete failed!"
        print(f"    ✅ Deleting run also deleted all {len(events)} events")

        # ─────────────────────────────────────────
        # Done
        # ─────────────────────────────────────────
        print("\n" + "=" * 60)
        print("✅  ALL TESTS PASSED — DATABASE IS READY")
        print("=" * 60 + "\n")
        return True

    except AssertionError as e:
        print(f"\n❌  ASSERTION FAILED: {e}")
        session.rollback()
        return False

    except Exception as e:
        print(f"\n❌  ERROR: {e}")
        import traceback
        traceback.print_exc()
        session.rollback()
        return False

    finally:
        session.close()


if __name__ == "__main__":
    success = test_database()
    sys.exit(0 if success else 1)