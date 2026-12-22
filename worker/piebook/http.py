"""Small HTTP helper on the standard library, so the worker has nothing to install."""
import json
import urllib.error
import urllib.request

USER_AGENT = "PieBookBot/1.0 (news figures)"
MAX_BYTES = 5_000_000


class HttpError(Exception):
    def __init__(self, status: int, message: str, retry_after: str | None = None):
        super().__init__(f"HTTP {status}: {message}")
        self.status = status
        self.retry_after = retry_after


def request(url: str, *, method="GET", headers=None, body=None, timeout=20, max_bytes=MAX_BYTES) -> bytes:
    if not url.startswith(("https://", "http://127.0.0.1:", "http://localhost:")):
        raise ValueError("Only https addresses are allowed")
    data = None if body is None else json.dumps(body).encode()
    all_headers = {"User-Agent": USER_AGENT, **(headers or {})}
    if data is not None:
        all_headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, method=method, headers=all_headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            data = res.read(max_bytes + 1)
            # Part of a file would make a figure from part of the numbers.
            if len(data) > max_bytes:
                raise ValueError(f"the file is larger than {max_bytes // 1_000_000} MB")
            return data
    except urllib.error.HTTPError as e:
        raise HttpError(e.code, e.read(500).decode("utf-8", "replace"), e.headers.get("retry-after")) from None


def request_json(url: str, **kwargs):
    raw = request(url, **kwargs)
    return json.loads(raw) if raw else None
