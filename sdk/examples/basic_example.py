"""
Basic Kivviq SDK example.

Shows a complete agent run with a tool call. No model API key is needed.

Kivviq records timing, names, token counts and error categories only. It never
records the question, the answer, or what the tool received or returned.

Before running:
    1. Install the SDK: pip install kivviq
    2. Set KIVVIQ_API_KEY in your environment.
    3. Run: python basic_example.py
"""

import time

from kivviq import Kivviq, tool

kivviq = Kivviq(environment="development")


@tool("lookup_answer")
def lookup_answer(question: str) -> str:
    time.sleep(0.2)  # pretend to do some work
    return "42"


@kivviq.trace
def my_agent(question: str) -> str:
    time.sleep(0.1)
    return "The answer is " + lookup_answer(question)


if __name__ == "__main__":
    try:
        print("Running example agent...")
        print("Result:", my_agent("What is the meaning of life?"))
        print("Done. Open your Kivviq dashboard to see the run.")
    finally:
        kivviq.close()
