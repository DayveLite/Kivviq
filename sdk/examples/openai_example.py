"""
Kivviq + OpenAI example.

Demonstrates automatic OpenAI instrumentation.
Kivviq captures supported LLM activity during traced execution.

Before running:
    1. Install dependencies:
       pip install "kivviq[openai]"
    2. Set KIVVIQ_API_KEY.
    3. Set OPENAI_API_KEY.
    4. Run: python openai_example.py
"""

from openai import OpenAI
from kivviq import Kivviq

kivviq = Kivviq()
openai_client = OpenAI()


@kivviq.trace
def my_agent(question: str) -> str:
    """A simple AI agent using OpenAI."""

    print(f"Question: {question}")

    response = openai_client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[
            {
                "role": "system",
                "content": "You are a helpful assistant. Be concise.",
            },
            {
                "role": "user",
                "content": question,
            },
        ],
    )

    answer = response.choices[0].message.content
    print(f"Answer: {answer}")

    return answer


if __name__ == "__main__":
    try:
        print("\nRunning Kivviq + OpenAI example...")
        print("-" * 40)

        result = my_agent("What is the capital of France?")

        print("-" * 40)
        print(f"\nResult: {result}")
        print("\nDone! Check your Kivviq dashboard for the execution trace.")

    finally:
        kivviq.close()