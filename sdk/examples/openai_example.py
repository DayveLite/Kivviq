"""
Kivviq + OpenAI example.

Shows automatic OpenAI interception.
Kivviq captures the LLM call with zero extra code.

Before running:
    1. Start backend:  cd backend && python main.py
    2. Activate venv:  source venv/bin/activate
    3. Install openai: pip install openai
    4. Set env vars:
       export OPENAI_API_KEY=sk-...
       export KIVVIQ_API_KEY=kvq_example_key
    5. Run: cd sdk && python examples/openai_example.py
    6. Open: http://localhost:3000
"""

import os
from openai import OpenAI
from kivviq import Kivviq

# Initialize Kivviq
kivviq = Kivviq(
    api_key=os.getenv("KIVVIQ_API_KEY", "kvq_example_key"),
    backend_url=os.getenv("KIVVIQ_BACKEND_URL", "http://localhost:8000")
)

# Initialize OpenAI — no changes needed
openai_client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))


@kivviq.trace
def my_agent(question: str) -> str:
    """
    A simple AI agent using OpenAI.

    Kivviq automatically captures the OpenAI call.
    No extra code needed.
    """
    print(f"  Question: {question}")

    # This call is automatically intercepted by Kivviq
    response = openai_client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {
                "role": "system",
                "content": "You are a helpful assistant. Be concise."
            },
            {
                "role": "user",
                "content": question
            }
        ]
    )

    answer = response.choices[0].message.content
    print(f"  Answer: {answer}")
    return answer


if __name__ == "__main__":
    print("\nRunning Kivviq + OpenAI example...")
    print("-" * 40)

    result = my_agent("What is the capital of France?")

    print("-" * 40)
    print(f"\nResult: {result}")
    print("\n✅ Done!")
    print("\nOpen http://localhost:3000 and you should see:")
    print("  → Run: my_agent (success)")
    print("  → Event: LLM_CALL [openai/gpt-4o-mini]")
    print("       tokens_in: ...")
    print("       tokens_out: ...")
    print("       duration_ms: ...")
    print("       response: Paris is the capital of France.")