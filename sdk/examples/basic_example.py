"""
Basic Kivviq SDK example.

Demonstrates a full agent run with events logged manually.
No OpenAI key needed.

Before running:
    1. Start backend: cd backend && python main.py
    2. Activate venv: venv\Scripts\activate
    3. Run: cd sdk && python examples/basic_example.py
    4. Open: http://localhost:3000
"""

import os
import time
from kivviq import Kivviq

# Initialize
kivviq = Kivviq(
    api_key=os.getenv("KIVVIQ_API_KEY", "kvq_test_123456"),
    backend_url=os.getenv("KIVVIQ_BACKEND_URL", "http://localhost:8000")
)


def my_agent(question: str) -> str:
    """
    A simple example agent that logs every step manually.
    Shows exactly what Kivviq captures in the timeline.
    """

    # Start run manually so we can log events
    run = kivviq.start_run(
        name="my_agent",
        metadata={
            "environment": "development",
            "model": "simulation",
            "python_version": "3.9"
        }
    )

    if run is None:
        print("  ⚠️  Backend not reachable — running without tracing")
        return f"The answer to '{question}' is 42."

    try:
        # Log user input event
        run._log_event(
            event_type="USER_INPUT",
            name="user_question",
            payload={"message": question}
        )
        print(f"  → Logged USER_INPUT: {question}")

        # Simulate LLM thinking
        time.sleep(0.3)

        # Log LLM call event
        run._log_event(
            event_type="LLM_CALL",
            name="simulated_llm",
            payload={
                "model": "simulation",
                "tokens_in": 12,
                "tokens_out": 8,
                "duration_ms": 300,
                "messages": [
                    {"role": "user", "content": question}
                ],
                "response": "The answer is 42."
            }
        )
        print("  → Logged LLM_CALL: tokens_in=12 tokens_out=8")

        # Simulate tool call
        time.sleep(0.1)

        run._log_event(
            event_type="TOOL_CALL",
            name="knowledge_base_lookup",
            payload={
                "tool": "knowledge_base_lookup",
                "input": {"query": question},
                "output": {"result": "42 is the answer to life, the universe, and everything."},
                "duration_ms": 100
            }
        )
        print("  → Logged TOOL_CALL: knowledge_base_lookup")

        # Build answer
        answer = f"The answer to '{question}' is 42."

        # Log output event
        run._log_event(
            event_type="OUTPUT",
            name="agent_response",
            payload={"message": answer}
        )
        print(f"  → Logged OUTPUT: {answer}")

        # End run successfully
        run.end(status="success")
        return answer

    except Exception as e:
        run.end(
            status="error",
            error_message=f"{type(e).__name__}: {str(e)}"
        )
        raise


if __name__ == "__main__":
    print("\nRunning Kivviq example agent...")
    print("-" * 40)

    result = my_agent("What is the meaning of life?")

    print("-" * 40)
    print(f"\nResult: {result}")
    print("\n✅ Done!")
    print("\nOpen http://localhost:3000 to see the trace.")
    print("\nYou should see:")
    print("  → USER_INPUT   — What is the meaning of life?")
    print("  → LLM_CALL     — simulation (12 in / 8 out tokens)")
    print("  → TOOL_CALL    — knowledge_base_lookup")
    print("  → OUTPUT       — The answer to ... is 42.")