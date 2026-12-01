"""
Kivviq — Execution observability for AI agents.

What happened inside my AI agent?

Usage:
    from kivviq import Kivviq, trace

    kivviq = Kivviq(api_key="kvq_xxxxx")

    @kivviq.trace
    def my_agent():
        pass
"""

__version__ = "0.2.0"

from kivviq.client import Kivviq
from kivviq.trace import trace
from kivviq.run import Run
from kivviq.event import EventType

__all__ = [
    "__version__",
    "Kivviq",
    "trace",
    "Run",
    "EventType",
]