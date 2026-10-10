#!/usr/bin/env python3
"""
Kivviq End-to-End Test Script

Tests the complete stack:
    SDK → Backend API → Database → API response

Runs against live backend at localhost:8000.
Does NOT require a browser or running frontend.

Usage:
    python scripts/test_e2e.py

Prerequisites:
    1. PostgreSQL running: docker-compose up -d
    2. Backend running: cd backend && python main.py
    3. SDK installed: pip install -e sdk/
"""

import sys
import os
import time
import uuid

# Add sdk to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "sdk"))

import requests

# ──────────────────────────────────────────
# Configuration
# ──────────────────────────────────────────

BASE_URL = os.getenv("KIVVIQ_BACKEND_URL", "http://localhost:8000")
TEST_API_KEY = f"kvq_e2e_test_{uuid.uuid4().hex[:8]}"
HEADERS = {
    "Authorization": f"Bearer {TEST_API_KEY}",
    "Content-Type": "application/json"
}

# Track pass/fail
results = []


# ──────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────

def ok(test_name: str, message: str = ""):
    results.append((True, test_name))
    msg = f"  ✅  {test_name}"
    if message:
        msg += f" — {message}"
    print(msg)


def fail(test_name: str, message: str = ""):
    results.append((False, test_name))
    msg = f"  ❌  {test_name}"
    if message:
        msg += f" — {message}"
    print(msg)


def check(condition: bool, test_name: str, message: str = ""):
    if condition:
        ok(test_name, message)
    else:
        fail(test_name, message)
    return condition


# ──────────────────────────────────────────
# Tests
# ──────────────────────────────────────────

def test_backend_health():
    print("\n── Health Check ──")
    try:
        response = requests.get(f"{BASE_URL}/health", timeout=5)
        check(
            response.status_code == 200,
            "Backend responds on /health"
        )
        data = response.json()
        check(
            data.get("status") == "healthy",
            "Health status is 'healthy'"
        )
        check(
            "version" in data,
            "Health response includes version"
        )
        return True
    except requests.exceptions.ConnectionError:
        fail(
            "Backend connection",
            f"Cannot connect to {BASE_URL}. Is the backend running?"
        )
        return False


def test_create_run():
    print("\n── POST /api/v1/runs ──")
    response = requests.post(
        f"{BASE_URL}/api/v1/runs",
        headers=HEADERS,
        json={
            "name": "e2e-test-agent",
            "metadata": {
                "environment": "test",
                "test_run": True
            }
        }
    )

    check(
        response.status_code == 201,
        "Create run returns 201",
        f"got {response.status_code}"
    )

    data = response.json()
    check(
        "id" in data,
        "Response includes run ID"
    )
    check(
        data.get("name") == "e2e-test-agent",
        "Run has correct name"
    )
    check(
        data.get("status") == "running",
        "Run status is 'running'"
    )
    check(
        data.get("ended_at") is None,
        "Run ended_at is None initially"
    )

    return data.get("id")


def test_log_events(run_id: str):
    print("\n── POST /api/v1/runs/{id}/events ──")

    events = [
        {
            "type": "USER_INPUT",
            "name": "user_question",
            "payload": {"message": "What is the capital of France?"}
        },
        {
            "type": "LLM_CALL",
            "name": "openai_gpt4",
            "payload": {
                "model": "gpt-4",
                "tokens_in": 25,
                "tokens_out": 10,
                "duration_ms": 1200,
                "response": "Paris"
            }
        },
        {
            "type": "TOOL_CALL",
            "name": "knowledge_lookup",
            "payload": {
                "tool": "knowledge_lookup",
                "input": {"query": "France capital"},
                "output": {"result": "Paris"},
                "duration_ms": 50
            }
        },
        {
            "type": "OUTPUT",
            "name": "agent_response",
            "payload": {"message": "The capital of France is Paris."}
        }
    ]

    event_ids = []

    for event in events:
        response = requests.post(
            f"{BASE_URL}/api/v1/runs/{run_id}/events",
            headers=HEADERS,
            json=event
        )
        check(
            response.status_code == 201,
            f"Log {event['type']} event returns 201",
            f"got {response.status_code}"
        )
        data = response.json()
        check(
            "event_id" in data,
            f"{event['type']} response has event_id"
        )
        if "event_id" in data:
            event_ids.append(data["event_id"])

    return event_ids


def test_end_run(run_id: str):
    print("\n── PATCH /api/v1/runs/{id} ──")

    response = requests.patch(
        f"{BASE_URL}/api/v1/runs/{run_id}",
        headers=HEADERS,
        json={"status": "success"}
    )

    check(
        response.status_code == 200,
        "End run returns 200",
        f"got {response.status_code}"
    )

    data = response.json()
    check(
        data.get("status") == "success",
        "Run status updated to 'success'"
    )
    check(
        data.get("ended_at") is not None,
        "ended_at is now set"
    )


def test_get_runs():
    print("\n── GET /api/v1/runs ──")

    response = requests.get(
        f"{BASE_URL}/api/v1/runs",
        headers=HEADERS
    )

    check(
        response.status_code == 200,
        "List runs returns 200"
    )

    data = response.json()
    check(
        "runs" in data,
        "Response has 'runs' field"
    )
    check(
        "total" in data,
        "Response has 'total' field"
    )
    check(
        data.get("total", 0) >= 1,
        "At least 1 run exists",
        f"total = {data.get('total')}"
    )


def test_get_run_detail(run_id: str):
    print("\n── GET /api/v1/runs/{id} ──")

    response = requests.get(
        f"{BASE_URL}/api/v1/runs/{run_id}",
        headers=HEADERS
    )

    check(
        response.status_code == 200,
        "Get run detail returns 200"
    )

    data = response.json()
    check(
        data.get("id") == run_id,
        "Run ID matches"
    )
    check(
        data.get("status") == "success",
        "Run status is 'success'"
    )
    check(
        "events" in data,
        "Response includes events"
    )
    check(
        len(data.get("events", [])) == 4,
        "All 4 events present",
        f"found {len(data.get('events', []))} events"
    )
    check(
        "summary" in data,
        "Response includes summary"
    )

    summary = data.get("summary", {})
    check(
        summary.get("total_events") == 4,
        "Summary total_events = 4",
        f"got {summary.get('total_events')}"
    )
    check(
        summary.get("llm_calls") == 1,
        "Summary llm_calls = 1"
    )
    check(
        summary.get("tool_calls") == 1,
        "Summary tool_calls = 1"
    )
    check(
        summary.get("errors") == 0,
        "Summary errors = 0"
    )

    # Verify event order
    events = data.get("events", [])
    if len(events) == 4:
        check(
            events[0]["type"] == "USER_INPUT",
            "First event is USER_INPUT"
        )
        check(
            events[1]["type"] == "LLM_CALL",
            "Second event is LLM_CALL"
        )
        check(
            events[2]["type"] == "TOOL_CALL",
            "Third event is TOOL_CALL"
        )
        check(
            events[3]["type"] == "OUTPUT",
            "Fourth event is OUTPUT"
        )


def test_error_cases():
    print("\n── Error Handling ──")

    # 404 for missing run
    response = requests.get(
        f"{BASE_URL}/api/v1/runs/00000000-0000-0000-0000-000000000000",
        headers=HEADERS
    )
    check(
        response.status_code == 404,
        "Non-existent run returns 404"
    )

    # 401 for bad auth
    response = requests.get(
        f"{BASE_URL}/api/v1/runs",
        headers={"Authorization": "NotBearer token"}
    )
    check(
        response.status_code == 401,
        "Invalid auth format returns 401"
    )

    # 422 for missing name
    response = requests.post(
        f"{BASE_URL}/api/v1/runs",
        headers=HEADERS,
        json={}
    )
    check(
        response.status_code == 422,
        "Missing run name returns 422"
    )

    # 422 for invalid event type
    # First create a run
    run_resp = requests.post(
        f"{BASE_URL}/api/v1/runs",
        headers=HEADERS,
        json={"name": "error-test-run"}
    )
    if run_resp.status_code == 201:
        run_id = run_resp.json()["id"]
        response = requests.post(
            f"{BASE_URL}/api/v1/runs/{run_id}/events",
            headers=HEADERS,
            json={"type": "INVALID_TYPE", "name": "test"}
        )
        check(
            response.status_code == 422,
            "Invalid event type returns 422"
        )


def test_api_key_isolation():
    print("\n── API Key Isolation ──")

    # Create run with our test key
    run_resp = requests.post(
        f"{BASE_URL}/api/v1/runs",
        headers=HEADERS,
        json={"name": "isolated-run"}
    )
    run_id = run_resp.json().get("id")

    # Try to access with different key
    other_headers = {
        "Authorization": "Bearer kvq_different_key_xyz_123",
        "Content-Type": "application/json"
    }

    response = requests.get(
        f"{BASE_URL}/api/v1/runs/{run_id}",
        headers=other_headers
    )
    check(
        response.status_code == 404,
        "Different API key cannot access run"
    )

    list_resp = requests.get(
        f"{BASE_URL}/api/v1/runs",
        headers=other_headers
    )
    list_data = list_resp.json()
    our_ids = [r["id"] for r in list_data.get("runs", [])]
    check(
        run_id not in our_ids,
        "Different API key cannot see run in list"
    )


def test_sdk_integration():
    print("\n── SDK Integration ──")

    try:
        from kivviq import Kivviq

        kivviq = Kivviq(
            api_key=TEST_API_KEY,
            backend_url=BASE_URL
        )

        run = kivviq.start_run(
            name="sdk-e2e-test",
            metadata={"environment": "e2e"}
        )

        check(
            run is not None,
            "SDK start_run returns Run object"
        )

        if run:
            result1 = run._log_event(
                event_type="USER_INPUT",
                name="test_input",
                payload={"message": "SDK test"}
            )
            check(
                result1 is True,
                "SDK _log_event returns True"
            )

            result2 = run.log("Custom log message")
            check(
                result2 is True,
                "SDK run.log returns True"
            )

            result3 = run.end(status="success")
            check(
                result3 is True,
                "SDK run.end returns True"
            )
            check(
                run._ended is True,
                "Run marked as ended after end()"
            )

    except ImportError:
        fail("SDK import", "Could not import kivviq. Run: pip install -e sdk/")


def cleanup():
    """Remove all test runs created during E2E tests."""
    try:
        response = requests.get(
            f"{BASE_URL}/api/v1/runs",
            headers=HEADERS,
            params={"limit": 100}
        )
        if response.status_code == 200:
            runs = response.json().get("runs", [])
            print(f"\n── Cleanup: removing {len(runs)} test runs ──")
    except Exception:
        pass


# ──────────────────────────────────────────
# Main
# ──────────────────────────────────────────

def main():
    print("=" * 55)
    print("KIVVIQ END-TO-END TEST")
    print(f"Backend: {BASE_URL}")
    print(f"API Key: {TEST_API_KEY}")
    print("=" * 55)

    # 1. Health check — must pass before anything else
    if not test_backend_health():
        print("\n" + "=" * 55)
        print("❌  BACKEND NOT RUNNING — ABORTING")
        print(f"\nStart backend: cd backend && python main.py")
        print("=" * 55)
        sys.exit(1)

    # 2. Create a run
    run_id = test_create_run()
    if not run_id:
        print("\n❌  Could not create run — aborting remaining tests")
        sys.exit(1)

    # 3. Log events
    test_log_events(run_id)

    # 4. End the run
    test_end_run(run_id)

    # 5. List runs
    test_get_runs()

    # 6. Get run detail + verify timeline
    test_get_run_detail(run_id)

    # 7. Error handling
    test_error_cases()

    # 8. API key isolation
    test_api_key_isolation()

    # 9. SDK integration
    test_sdk_integration()

    # Summary
    passed = sum(1 for ok, _ in results if ok)
    failed = sum(1 for ok, _ in results if not ok)
    total = len(results)

    print("\n" + "=" * 55)
    print(f"RESULTS: {passed}/{total} passed")

    if failed > 0:
        print(f"\nFailed tests:")
        for ok_flag, name in results:
            if not ok_flag:
                print(f"  ❌  {name}")

    print("=" * 55)

    if failed == 0:
        print("\n✅  ALL TESTS PASSED — KIVVIQ IS WORKING END TO END\n")
        sys.exit(0)
    else:
        print(f"\n❌  {failed} TEST(S) FAILED\n")
        sys.exit(1)


if __name__ == "__main__":
    main()