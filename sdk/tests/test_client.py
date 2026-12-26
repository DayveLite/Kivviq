"""Kivviq client: setup, start_run, and compatibility with older code."""

import pytest

from kivviq import Kivviq
from kivviq.event import EventType
from kivviq.run import Run
from kivviq._state import get_default_client


class TestInit:

    def test_requires_an_api_key(self, monkeypatch):
        monkeypatch.delenv("KIVVIQ_API_KEY", raising=False)
        with pytest.raises(ValueError):
            Kivviq()
        with pytest.raises(ValueError):
            Kivviq(api_key="  ")

    def test_reads_the_key_from_the_environment(self, monkeypatch):
        monkeypatch.setenv("KIVVIQ_API_KEY", "kvq_env")
        assert Kivviq().api_key == "kvq_env"

    def test_registers_as_the_default_client(self):
        client = Kivviq(api_key="kvq_x")
        assert get_default_client() is client

    def test_repr_hides_the_key(self):
        assert "kvq_secret" not in repr(Kivviq(api_key="kvq_secret"))


class TestStartRun:

    def test_returns_a_run_without_touching_the_network(self, http):
        client = Kivviq(api_key="kvq_x")
        client._http = http
        run = client.start_run("agent")
        assert isinstance(run, Run)
        assert http.calls == []

    def test_environment_reaches_the_run(self, http, monkeypatch):
        monkeypatch.delenv("KIVVIQ_ENVIRONMENT", raising=False)
        client = Kivviq(api_key="kvq_x", environment="staging")
        client._http = http
        client.start_run("agent").end()
        assert http.of(EventType.AGENT_START)[0]["environment"] == "staging"

    def test_environment_from_env_var(self, http, monkeypatch):
        monkeypatch.setenv("KIVVIQ_ENVIRONMENT", "production")
        client = Kivviq(api_key="kvq_x")
        client._http = http
        client.start_run("agent").end()
        assert http.of(EventType.AGENT_START)[0]["environment"] == "production"

    def test_metadata_is_accepted_and_ignored(self, http, canaries):
        client = Kivviq(api_key="kvq_x")
        client._http = http
        client.start_run("agent", metadata={"user": canaries["email"]}).end()
        assert canaries["email"] not in http.raw

    def test_unreachable_backend_never_breaks_the_caller(self):
        from tests.conftest import FakeHTTP
        client = Kivviq(api_key="kvq_x")
        client._http = FakeHTTP(fail=True)
        assert client.start_run("agent").end() is False
