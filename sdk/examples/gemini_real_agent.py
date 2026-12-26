"""
Kivviq + Google Gemini example (plain HTTP, no provider package).

Shows how to record a model call yourself when no provider hook applies.
Kivviq records the model name, duration, token counts and stop reason only.
The question and the answer are never sent to Kivviq.

Before running:
    1. Install dependencies:
       pip install kivviq requests
    2. Set KIVVIQ_API_KEY.
    3. Set GEMINI_API_KEY.
    4. Run: python gemini_real_agent.py
"""

import os
import time

import requests

from kivviq import Kivviq

GEMINI_API_KEY = os.environ["GEMINI_API_KEY"]
MODEL = "gemini-2.5-flash"

kivviq = Kivviq(environment="development")

question = "Explain what an AI agent execution trace is in two short sentences."

run = kivviq.start_run("gemini_real_agent")
started_epoch, started_perf = time.time(), time.perf_counter()

try:
    response = requests.post(
        f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent",
        headers={"x-goog-api-key": GEMINI_API_KEY},
        json={
            "contents": [{"role": "user", "parts": [{"text": question}]}],
            "generationConfig": {"maxOutputTokens": 200},
        },
        timeout=60,
    )
    response.raise_for_status()
    data = response.json()

    usage = data.get("usageMetadata", {})
    candidates = data.get("candidates", [])

    # Record the call: model, timing, tokens and stop reason. Not the text.
    run.record_llm_call(
        provider="gemini",
        model=data.get("modelVersion", MODEL),
        started_epoch=started_epoch,
        started_perf=started_perf,
        tokens_in=usage.get("promptTokenCount"),
        tokens_out=usage.get("candidatesTokenCount"),
        stop_reason=candidates[0].get("finishReason") if candidates else None,
    )

    answer = "".join(
        part.get("text", "") for part in candidates[0].get("content", {}).get("parts", [])
    ).strip()
    run.end(status="success")

    print("Model:", data.get("modelVersion", MODEL))
    print("Input tokens:", usage.get("promptTokenCount"))
    print("Output tokens:", usage.get("candidatesTokenCount"))
    print("\nAgent response:\n", answer)

except Exception as exc:
    # Pass the exception. Kivviq records its category and class name, never its message.
    run.record_llm_call("gemini", MODEL, started_epoch, started_perf, error=exc)
    run.end(status="error", error=exc)
    print("Agent test failed:", type(exc).__name__)
    raise

finally:
    kivviq.close()
