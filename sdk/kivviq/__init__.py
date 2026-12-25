"""
Kivviq — Execution observability for AI agents.

What happened inside my AI agent?

Kivviq records operational metadata only: timing, model and tool names, token
counts and error categories. It never records prompts, responses, tool
arguments or tool results.

Usage:
    from kivviq import Kivviq, trace

    kivviq = Kivviq(api_key="kvq_xxxxx")

    @kivviq.trace
    def my_agent():
        pass
"""

__version__ = "0.3.0"

from kivviq.client import Kivviq
from kivviq.trace import trace
from kivviq.run import Run
from kivviq.event import EventType
from kivviq.tools import tool

__all__ = [
    "__version__",
    "Kivviq",
    "trace",
    "Run",
    "EventType",
    "tool",
]