"""
Tests for SDK configuration values.
"""

import pytest
import kivviq.config as config


class TestConfigDefaults:

    def test_default_backend_url_is_localhost(self):
        assert "localhost" in config.DEFAULT_BACKEND_URL
        assert "8000" in config.DEFAULT_BACKEND_URL

    def test_default_backend_url_has_http(self):
        assert config.DEFAULT_BACKEND_URL.startswith("http")

    def test_request_timeout_is_positive(self):
        assert config.REQUEST_TIMEOUT_SECONDS > 0

    def test_request_timeout_is_reasonable(self):
        # Should be between 1 and 30 seconds
        assert 1 <= config.REQUEST_TIMEOUT_SECONDS <= 30

    def test_max_retries_is_non_negative(self):
        assert config.MAX_RETRIES >= 0

    def test_max_retries_is_small(self):
        # Should not retry too many times
        assert config.MAX_RETRIES <= 5

    def test_retry_delay_is_positive(self):
        assert config.RETRY_DELAY_SECONDS > 0

    def test_retry_delay_is_reasonable(self):
        # Should be between 0.1 and 5 seconds
        assert 0.1 <= config.RETRY_DELAY_SECONDS <= 5.0

    def test_sdk_version_is_string(self):
        assert isinstance(config.SDK_VERSION, str)

    def test_sdk_version_has_three_parts(self):
        parts = config.SDK_VERSION.split(".")
        assert len(parts) == 3

    def test_sdk_name_is_kivviq(self):
        assert config.SDK_NAME == "kivviq"