"""Any open-source model behind an OpenAI-compatible /chat/completions endpoint."""
import json
import os
import time
import urllib.error

from .http import HttpError, request_json


class AiUnavailable(Exception):
    """Not configured, unreachable, or out of tokens: ours for the month, or the host's for the day."""


# Free plans allow a few thousand tokens a minute. A longer wait means the day's share is gone.
LONGEST_WAIT = 120
RECONNECT_WAIT = 5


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

    def _patiently(self, url: str, **kwargs) -> dict:
        """Waits when the host says to slow down, and rides out short connection losses."""
        problem = "The AI host's limit is used up for now"
        for attempt in range(6):
            try:
                return request_json(url, **kwargs)
            except HttpError as e:
                if e.status != 429:
                    raise
                try:
                    wait = float(e.retry_after)
                except (TypeError, ValueError):
                    wait = 15 * (attempt + 1)  # the host didn't say how long
                if wait > LONGEST_WAIT:
                    break
                time.sleep(wait + 0.5)
            except (urllib.error.URLError, ConnectionError, TimeoutError) as e:
                problem = f"The AI host can't be reached: {e}"
                time.sleep(RECONNECT_WAIT * (attempt + 1))
        raise AiUnavailable(problem)

    def ask_json(self, purpose: str, system: str, user: str) -> dict:
        if not self.configured:
            raise AiUnavailable("AI_BASE_URL and AI_MODEL are not set")
        if int(self.db.rpc("ai_tokens_this_month")) >= self.limit:
            raise AiUnavailable("Monthly AI token limit reached")
        res = self._patiently(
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
