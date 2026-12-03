"""
Basic Kivviq SDK example.

Demonstrates a complete agent run with manually logged events.
No external LLM API key is required.

Before running:
    1. Install the SDK: pip install kivviq
    2. Set KIVVIQ_API_KEY in your environment.
    3. Run: python basic_example.py
"""

import time
from kivviq import Kivviq

kivviq = Kivviq()


def my_agent(question: str) -> str:
    """A simple agent that records its execution with Kivviq."""

    run = kivviq.start_run(
        name="my_agent",
        metadata={
            "environment": "development",
            "model": "simulation",
        },
    )

    if run is None:
        print("Kivviq backend unavailable. Running without tracing.")
        return f"The answer to '{question}' is 42."

    try:
        run.log(
            "User question received",
            metadata={"question": question},
        )

        print(f"Processing: {question}")
        time.sleep(0.3)

        answer = f"The answer to '{question}' is 42."

        run.log(
            "Simulated model call completed",
            metadata={
                "model": "simulation",
                "tokens_in": 12,
                "tokens_out": 8,
                "duration_ms": 300,
            },
        )

        run.log(
            "Agent response generated",
            metadata={"response": answer},
        )

        run.end(status="success")
        return answer

    except Exception as error:
        run.end(
            status="error",
            error_message=f"{type(error).__name__}: {error}",
        )
        raise


if __name__ == "__main__":
    try:
        print("\nRunning Kivviq example agent...")
        print("-" * 40)

        result = my_agent("What is the meaning of life?")

        print("-" * 40)
        print(f"\nResult: {result}")
        print("\nDone! Check your Kivviq dashboard for the execution trace.")

    finally:
        kivviq.close()