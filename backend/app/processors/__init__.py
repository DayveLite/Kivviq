"""
Processors — data transformation layer

Transforms raw database objects into structured output.
"""

from app.processors.run_processor import process_run

__all__ = ["process_run"]