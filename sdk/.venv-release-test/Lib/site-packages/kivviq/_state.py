"""
Global state for the SDK.

Holds the default Kivviq client instance so:
- @trace decorator knows which client to use
- Developers don't need to pass client everywhere
"""

from typing import Optional, TYPE_CHECKING

if TYPE_CHECKING:
    from kivviq.client import Kivviq

_default_client: Optional["Kivviq"] = None


def get_default_client() -> Optional["Kivviq"]:
    """Get the global default Kivviq client"""
    return _default_client


def set_default_client(client: "Kivviq") -> None:
    """Set the global default Kivviq client"""
    global _default_client
    _default_client = client


def clear_default_client() -> None:
    """
    Reset the global client to None.
    Used in tests to clean state between tests.
    """
    global _default_client
    _default_client = None