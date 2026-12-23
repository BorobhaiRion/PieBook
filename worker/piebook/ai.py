"""Any open-source model behind an OpenAI-compatible /chat/completions endpoint."""
import json
import os
import time
import urllib.error
from urllib.parse import urlsplit

from .http import HttpError, request_json


class AiUnavailable(Exception):
    """Not configured, unreachable, or out of tokens: ours for the month, or the host's for the day."""


# Free plans allow a few thousand tokens a minute. A longer wait means the day's share is gone.
LONGEST_WAIT = 120
RECONNECT_WAIT = 5
# How often to ask again when the host itself breaks. Few, because every try counts towards its daily limit.
BROKEN_TRIES = 3


def _limit(raw: str | None) -> int:
    """A typo in the setting must not mean "no limit"."""
    digits = (raw or "").replace("_", "").replace(",", "").strip()
    return int(digits) if digits.isdigit() else 1_000_000


PROVIDERS = {
    "groq.com": "Groq", "cloudflare.com": "Cloudflare", "openrouter.ai": "OpenRouter", "together.xyz": "Together AI", "together.ai": "Together AI",
    "fireworks.ai": "Fireworks AI", "deepinfra.com": "DeepInfra", "cerebras.ai": "Cerebras", "huggingface.co": "Hugging Face", "nvidia.com": "NVIDIA",
}


def provider_of(base: str) -> str:
    """The company behind an API address, for readers. Our own server is just that."""
    host = (urlsplit(base).hostname or "").lower()
    if host in ("localhost", "127.0.0.1"):
        return "PieBook's own server"
    return next((name for domain, name in PROVIDERS.items() if host == domain or host.endswith("." + domain)), host.removeprefix("api."))


class Ai:
    def __init__(self, db):
        self.db = db
        self.base = os.environ.get("AI_BASE_URL", "").rstrip("/")
        self.model = os.environ.get("AI_MODEL", "")
        self.key = os.environ.get("AI_API_KEY", "")
        # Optional second host, used only when the first is out of its free share or not answering.
        self.backup = tuple(os.environ.get(f"AI_BACKUP_{k}", "").strip() for k in ("BASE_URL", "MODEL", "API_KEY"))
        self.first_is_down = False
        self.reported: set[tuple[str, str]] = set()
        # Web search needs a model with a built-in browser. Groq has one, with its own daily allowance.
        self.search_model = os.environ.get("AI_SEARCH_MODEL") or ("openai/gpt-oss-20b" if "groq.com" in self.base else "")
        self.search_tokens = 0
        self.limit = _limit(os.environ.get("AI_MONTHLY_TOKEN_LIMIT"))

    @property
    def configured(self) -> bool:
        return bool(self.base and self.model)

    def _patiently(self, url: str, tries=BROKEN_TRIES, **kwargs) -> dict:
        """Waits when the host says to slow down, and rides out short connection losses."""
        problem = "The AI host's limit is used up for now"
        for attempt in range(6):
            try:
                return request_json(url, **kwargs)
            except HttpError as e:
                if e.status >= 500 and attempt + 1 < tries:
                    time.sleep(RECONNECT_WAIT * (attempt + 1))
                    continue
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

    def ask_json(self, purpose: str, system: str, user: str, model: str = "", max_tokens: int = 3000, effort: str = "") -> dict:
        if not self.configured:
            raise AiUnavailable("AI_BASE_URL and AI_MODEL are not set")
        if int(self.db.rpc("ai_tokens_this_month")) >= self.limit:
            raise AiUnavailable("Monthly AI token limit reached")
        body = {"max_tokens": max_tokens, "temperature": 0, "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
        used, base = model or self.model, self.base
        backup_base, backup_model, backup_key = self.backup
        has_backup = bool(backup_base and backup_model)
        res = None
        if not (self.first_is_down and has_backup):
            try:
                res = self._chat(self.base, self.key, {**body, "model": used, "response_format": {"type": "json_object"},
                                                        # Less thinking for simple picking. Only this family of models knows the setting.
                                                        **({"reasoning_effort": effort} if effort and "gpt-oss" in used else {})})
            except (AiUnavailable, HttpError) as e:
                broken = isinstance(e, AiUnavailable) or e.status >= 500 or e.status in (401, 403)
                if not (has_backup and broken):
                    raise
                # Its daily share won't come back during this run, so don't wait for it again.
                self.first_is_down = True
        if res is None:
            used, base = backup_model, backup_base
            # Not every host has a JSON setting for every model. The prompts ask for JSON, and _object() finds it.
            res = self._chat(backup_base.rstrip("/"), backup_key, {**body, "model": used})
        self._record(purpose, used, res, len(system) + len(user), base)
        return _object(res)

    def _chat(self, base: str, key: str, body: dict) -> dict:
        return self._patiently(f"{base}/chat/completions", method="POST", timeout=90, headers={"Authorization": f"Bearer {key}"} if key else {}, body=body)

    def search(self, purpose: str, query: str) -> list[str]:
        """Addresses of pages about something. The model tends to go on and open pages, which costs up to
        50 times more, so its answer is capped too tightly for that."""
        if not self.configured or not self.search_model:
            raise AiUnavailable("No AI model that can search the web is set up")
        res = self._patiently(
            f"{self.base}/chat/completions",
            tries=1,  # a search that breaks the host breaks it every time
            method="POST",
            timeout=90,
            headers={"Authorization": f"Bearer {self.key}"} if self.key else {},
            body={
                "model": self.search_model,
                "max_completion_tokens": 60,
                "temperature": 0,
                "reasoning_effort": "low",
                "tools": [{"type": "browser_search"}],
                "tool_choice": "required",
                "messages": [{"role": "system", "content": "Call browser.search once with exactly the user's query. Then stop."},
                             {"role": "user", "content": query}],
            },
        )
        self.search_tokens += self._record(purpose, self.search_model, res, 6_000, self.base)
        tools = res["choices"][0]["message"].get("executed_tools") or []
        return [page["url"] for tool in tools for page in (tool.get("search_results") or {}).get("results") or [] if page.get("url")]

    def _record(self, purpose: str, model: str, res: dict, characters: int, base: str = "") -> int:
        """Keeps count, and returns the tokens used."""
        usage = res.get("usage") or {}
        # Hosts that omit usage are charged a rough estimate so the limit still works.
        read, written = usage.get("prompt_tokens") or characters // 3 + 1, usage.get("completion_tokens") or 3000
        self.db.insert("ai_usage", {"purpose": purpose, "model": model, "input_tokens": read, "output_tokens": written})
        self._report(model, provider_of(base))
        return read + written

    def _report(self, model: str, provider: str) -> None:
        """Tells the AI's public page what it runs on, once per run for each model."""
        if (model, provider) in self.reported:
            return
        self.reported.add((model, provider))
        try:
            self.db.rpc("report_ai_model", p_model=model[:120], p_provider=provider[:80])
        except Exception as e:  # only a label on a page: never worth losing a story over
            print("Could not report the AI model:", e)


def _object(res: dict) -> dict:
    text = res["choices"][0]["message"]["content"] or ""
    if "{" not in text:
        raise ValueError("The model did not answer with data")
    answer = json.loads(text[text.index("{"): text.rindex("}") + 1])
    if not isinstance(answer, dict):
        raise ValueError("The model did not return a JSON object")
    return answer
