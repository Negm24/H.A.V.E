import os
from pathlib import Path
import httpx
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[2] / ".env")

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
GROQ_MODEL = os.getenv("LLM_MODEL", "openai/gpt-oss-120b")
GROQ_URL = os.getenv(
    "GROQ_BASE_URL",
    "https://api.groq.com/openai/v1"
)

def generate(system_prompt, user_prompt):
    if not GROQ_API_KEY:
        raise ValueError("GROQ_API_KEY is missing from .env")

    response = httpx.post(
        f"{GROQ_URL}/chat/completions",
        headers={"Authorization": f"Bearer {GROQ_API_KEY}"},
        json={
            "model": GROQ_MODEL,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt}
            ],
            "temperature": 0,
            "response_format": {"type": "json_object"}
        },
        timeout=60
    )

    if response.status_code == 429:
        raise RuntimeError(
            f"Groq Rate Limit: {response.text}\n"
            f"Retry-After: {response.headers.get('retry-after')}\n"
            f"Rate Limit Headers: {dict(response.headers)}"
        )

    response.raise_for_status()

    result = response.json()
    return result["choices"][0]["message"]["content"]