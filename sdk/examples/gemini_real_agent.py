"""
Kivviq + Google Gemini example.

Demonstrates a real Gemini API call with manually recorded
execution events in Kivviq.

Before running:
    1. Install dependencies:
       pip install "kivviq[gemini]" requests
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

kivviq = Kivviq()

question = (
    "Explain what an AI agent execution trace is "
    "in two short sentences."
)

run = kivviq.start_run(
    name="gemini_real_agent",
    metadata={
        "provider": "google",
        "model": MODEL,
        "test_type": "real_api_call",
    },
)

try:
    if run is None:
        raise RuntimeError("Could not start a Kivviq run.")

    run.log(
        "User question received",
        metadata={"question": question},
    )

    start = time.perf_counter()

    response = requests.post(
        f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent",
        headers={"x-goog-api-key": GEMINI_API_KEY},
        json={
            "contents": [
                {
                    "role": "user",
                    "parts": [{"text": question}],
                }
            ],
            "generationConfig": {
                "maxOutputTokens": 200,
            },
        },
        timeout=60,
    )

    duration_ms = round(
        (time.perf_counter() - start) * 1000
    )

    response.raise_for_status()
    data = response.json()

    candidates = data.get("candidates", [])

    if not candidates:
        raise RuntimeError("Gemini returned no response candidates.")

    answer = "".join(
        part.get("text", "")
        for part in candidates[0].get("content", {}).get("parts", [])
    ).strip()

    if not answer:
        raise RuntimeError("Gemini returned empty text.")

    usage = data.get("usageMetadata", {})

    run.log(
        "Gemini model call completed",
        metadata={
            "provider": "google",
            "model": data.get("modelVersion", MODEL),
            "duration_ms": duration_ms,
            "tokens_in": usage.get("promptTokenCount"),
            "tokens_out": usage.get("candidatesTokenCount"),
            "total_tokens": usage.get("totalTokenCount"),
            "question": question,
            "response": answer,
        },
    )

    run.log(
        "Agent response generated",
        metadata={"response": answer},
    )

    run.end(status="success")

    print("\nGemini real-agent test succeeded.")
    print("Provider: Google")
    print("Model:", data.get("modelVersion", MODEL))
    print("Latency:", duration_ms, "ms")
    print("Input tokens:", usage.get("promptTokenCount"))
    print("Output tokens:", usage.get("candidatesTokenCount"))
    print("\nAgent response:\n", answer)

except Exception as exc:
    if run is not None:
        run.end(
            status="error",
            error_message=f"{type(exc).__name__}: {exc}",
        )
    print("Agent test failed:", str(exc))
    raise

finally:
    kivviq.close()