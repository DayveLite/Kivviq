
import os
import time
import requests

from kivviq import Kivviq

API_KEY = os.environ["KIVVIQ_API_KEY"]
GEMINI_API_KEY = os.environ["GEMINI_API_KEY"]
BACKEND_URL = os.environ.get(
    "KIVVIQ_BACKEND_URL", "http://localhost:8000"
)
MODEL = "gemini-3.8-flash"

kivviq = Kivviq(
    api_key=API_KEY,
    backend_url=BACKEND_URL,
)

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
    run._log_event(
        event_type="USER_INPUT",
        name="user_question",
        payload={"question": question},
    )

    start = time.perf_counter()

    response = requests.post(
        f"https://generativelanguage.googleapis.com/"
        f"v1beta/models/{MODEL}:generateContent",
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
                "thinkingConfig": {"thinkingBudget": 0},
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
        raise RuntimeError(
            "Gemini returned no response candidates."
        )

    answer = "".join(
        part.get("text", "")
        for part in candidates[0].get("content", {}).get(
            "parts", []
        )
    ).strip()

    if not answer:
        raise RuntimeError("Gemini returned empty text.")

    usage = data.get("usageMetadata", {})

    run._log_event(
        event_type="LLM_CALL",
        name="gemini_generate_content",
        payload={
            "provider": "google",
            "model": data.get("modelVersion", MODEL),
            "duration_ms": duration_ms,
            "tokens_in": usage.get("promptTokenCount"),
            "tokens_out": usage.get("candidatesTokenCount"),
            "total_tokens": usage.get("totalTokenCount"),
            "messages": [
                {"role": "user", "content": question}
            ],
            "response": answer,
            "finish_reason": candidates[0].get("finishReason"),
        },
    )

    run._log_event(
        event_type="OUTPUT",
        name="agent_response",
        payload={"response": answer},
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
    run.end(status="error", error_message=str(exc))
    print("Agent test failed:", str(exc))
