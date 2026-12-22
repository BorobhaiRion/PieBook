"""Any open-source model behind an OpenAI-compatible /chat/completions endpoint."""
import json
import os

from .http import request_json


class AiUnavailable(Exception):
    """Not configured, or this month's token limit is used up."""


def _limit(raw: str | None) -> int:
    """A typo in the setting must not mean "no limit"."""
    digits = (raw or "").replace("_", "").replace(",", "").strip()
    return int(digits) if digits.isdigit() else 1_000_000


class Ai:
    def __init__(self, db):
        self.db = db
        self.base = os.environ.get("AI_BASE_URL", "").rstrip("/")
        self.model = os.environ.get("AI_MODEL", "")
        self.key = os.environ.get("AI_API_KEY", "")
        self.limit = _limit(os.environ.get("AI_MONTHLY_TOKEN_LIMIT"))

    @property
    def configured(self) -> bool:
        return bool(self.base and self.model)

    def ask_json(self, purpose: str, system: str, user: str) -> dict:
        if not self.configured:
            raise AiUnavailable("AI_BASE_URL and AI_MODEL are not set")
        if int(self.db.rpc("ai_tokens_this_month")) >= self.limit:
            raise AiUnavailable("Monthly AI token limit reached")
        res = request_json(
            f"{self.base}/chat/completions",
            method="POST",
            timeout=90,
            headers={"Authorization": f"Bearer {self.key}"} if self.key else {},
            body={
                "model": self.model,
                "max_tokens": 3000,
                "temperature": 0,
                "response_format": {"type": "json_object"},
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            },
        )
        usage = res.get("usage") or {}
        self.db.insert("ai_usage", {
            "purpose": purpose,
            "model": self.model,
            # Hosts that omit usage are charged a rough estimate so the limit still works.
            "input_tokens": usage.get("prompt_tokens") or (len(system) + len(user)) // 3 + 1,
            "output_tokens": usage.get("completion_tokens") or 3000,
        })
        text = res["choices"][0]["message"]["content"] or ""
        answer = json.loads(text[text.index("{"): text.rindex("}") + 1])
        if not isinstance(answer, dict):
            raise ValueError("Model did not return a JSON object")
        return answer
