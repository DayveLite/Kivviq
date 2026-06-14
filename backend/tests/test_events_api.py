"""
Tests for Events API endpoint

POST /api/v1/runs/{run_id}/events
"""

import pytest
from fastapi.testclient import TestClient
from tests.conftest import AUTH_HEADERS


def create_test_run(client: TestClient) -> str:
    """Helper: create a run and return its ID"""
    response = client.post(
        "/api/v1/runs",
        json={"name": "event-test-agent"},
        headers=AUTH_HEADERS
    )
    return response.json()["id"]


class TestCreateEvent:

    def test_log_llm_call(self, client: TestClient):
        run_id = create_test_run(client)

        response = client.post(
            f"/api/v1/runs/{run_id}/events",
            json={
                "type": "LLM_CALL",
                "name": "openai_gpt4",
                "payload": {
                    "model": "gpt-4",
                    "tokens_in": 125,
                    "tokens_out": 302,
                    "cost": 0.0034,
                    "latency_ms": 2300
                }
            },
            headers=AUTH_HEADERS
        )

        assert response.status_code == 201
        data = response.json()
        assert "event_id" in data
        assert "timestamp" in data

    def test_log_tool_call(self, client: TestClient):
        run_id = create_test_run(client)

        response = client.post(
            f"/api/v1/runs/{run_id}/events",
            json={
                "type": "TOOL_CALL",
                "name": "search_flights",
                "payload": {
                    "tool": "search_flights",
                    "input": {"origin": "NYC", "destination": "LA"},
                    "output": {"flights": 3},
                    "latency_ms": 800
                }
            },
            headers=AUTH_HEADERS
        )

        assert response.status_code == 201

    def test_log_user_input(self, client: TestClient):
        run_id = create_test_run(client)

        response = client.post(
            f"/api/v1/runs/{run_id}/events",
            json={
                "type": "USER_INPUT",
                "name": "user_question",
                "payload": {"message": "Find flights NYC to LA"}
            },
            headers=AUTH_HEADERS
        )

        assert response.status_code == 201

    def test_log_error(self, client: TestClient):
        run_id = create_test_run(client)

        response = client.post(
            f"/api/v1/runs/{run_id}/events",
            json={
                "type": "ERROR",
                "name": "tool_error",
                "payload": {
                    "error_type": "TimeoutError",
                    "message": "Tool timed out after 5s",
                    "traceback": "Traceback..."
                }
            },
            headers=AUTH_HEADERS
        )

        assert response.status_code == 201

    def test_log_output(self, client: TestClient):
        run_id = create_test_run(client)

        response = client.post(
            f"/api/v1/runs/{run_id}/events",
            json={
                "type": "OUTPUT",
                "name": "agent_response",
                "payload": {"message": "Cheapest flight is $245"}
            },
            headers=AUTH_HEADERS
        )

        assert response.status_code == 201

    def test_invalid_event_type(self, client: TestClient):
        run_id = create_test_run(client)

        response = client.post(
            f"/api/v1/runs/{run_id}/events",
            json={
                "type": "INVALID_TYPE",
                "name": "test",
                "payload": {}
            },
            headers=AUTH_HEADERS
        )

        assert response.status_code == 422

    def test_event_on_missing_run(self, client: TestClient):
        fake_id = "00000000-0000-0000-0000-000000000000"

        response = client.post(
            f"/api/v1/runs/{fake_id}/events",
            json={
                "type": "LLM_CALL",
                "name": "test",
                "payload": {}
            },
            headers=AUTH_HEADERS
        )

        assert response.status_code == 404

    def test_full_agent_run_sequence(self, client: TestClient):
        """
        Integration test: simulate a complete agent run
        Creates run → logs events → ends run → verifies timeline
        """
        # 1. Start run
        run_response = client.post(
            "/api/v1/runs",
            json={
                "name": "flight-finder-agent",
                "metadata": {"environment": "test", "model": "gpt-4"}
            },
            headers=AUTH_HEADERS
        )
        assert run_response.status_code == 201
        run_id = run_response.json()["id"]

        # 2. Log user input
        client.post(
            f"/api/v1/runs/{run_id}/events",
            json={
                "type": "USER_INPUT",
                "name": "user_question",
                "payload": {"message": "Find flights NYC to LA"}
            },
            headers=AUTH_HEADERS
        )

        # 3. Log LLM call
        client.post(
            f"/api/v1/runs/{run_id}/events",
            json={
                "type": "LLM_CALL",
                "name": "openai_gpt4",
                "payload": {"model": "gpt-4", "tokens_in": 125, "tokens_out": 302}
            },
            headers=AUTH_HEADERS
        )

        # 4. Log tool call
        client.post(
            f"/api/v1/runs/{run_id}/events",
            json={
                "type": "TOOL_CALL",
                "name": "search_flights",
                "payload": {"output": {"flights": 3}}
            },
            headers=AUTH_HEADERS
        )

        # 5. Log output
        client.post(
            f"/api/v1/runs/{run_id}/events",
            json={
                "type": "OUTPUT",
                "name": "agent_response",
                "payload": {"message": "Cheapest flight is $245"}
            },
            headers=AUTH_HEADERS
        )

        # 6. End run
        client.patch(
            f"/api/v1/runs/{run_id}",
            json={"status": "success"},
            headers=AUTH_HEADERS
        )

        # 7. Verify timeline
        get_response = client.get(
            f"/api/v1/runs/{run_id}",
            headers=AUTH_HEADERS
        )

        assert get_response.status_code == 200
        data = get_response.json()

        assert data["status"] == "success"
        assert data["summary"]["total_events"] == 4
        assert data["summary"]["llm_calls"] == 1
        assert data["summary"]["tool_calls"] == 1
        assert len(data["events"]) == 4

        # Events in correct order
        assert data["events"][0]["type"] == "USER_INPUT"
        assert data["events"][1]["type"] == "LLM_CALL"
        assert data["events"][2]["type"] == "TOOL_CALL"
        assert data["events"][3]["type"] == "OUTPUT"