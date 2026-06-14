"""
SDK test configuration and shared fixtures.
"""

import pytest


@pytest.fixture(autouse=True)
def reset_global_client():
    """
    Reset the global Kivviq client after every test.
    Prevents state leaking between tests.
    """
    yield
    from kivviq._state import clear_default_client
    clear_default_client()