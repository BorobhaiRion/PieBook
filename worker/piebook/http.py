"""Small HTTP helper on the standard library, so the worker has nothing to install."""
import json
import os
import urllib.error
import urllib.request
from urllib.parse import urlsplit

USER_AGENT = "PieBookBot/1.0 (news figures)"
MAX_BYTES = 5_000_000


class HttpError(Exception):
    def __init__(self, status: int, message: str, retry_after: str | None = None):
        super().__init__(f"HTTP {status}: {message}")
        self.status = status
        self.retry_after = retry_after


class _Redirect(urllib.request.HTTPRedirectHandler):
    """Follows a redirect without handing our key to another site."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        new = super().redirect_request(req, fp, code, msg, headers, newurl)
        if new and urlsplit(newurl).hostname != urlsplit(req.full_url).hostname:
            new.remove_header("Authorization")
        return new


_open = urllib.request.build_opener(_Redirect).open


def request(url: str, *, method="GET", headers=None, body=None, timeout=20, max_bytes=MAX_BYTES) -> bytes:
    if not url.startswith(("https://", "http://127.0.0.1:", "http://localhost:")):
        raise ValueError("Only https addresses are allowed")
    data = None if body is None else json.dumps(body).encode()
    all_headers = {"User-Agent": USER_AGENT, **(headers or {})}
    if data is not None:
        all_headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, method=method, headers=all_headers)
    try:
        with _open(req, timeout=timeout) as res:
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


def github_asset(repo: str, tag: str, name: str) -> bytes:
    """A file attached to a release, or to the newest one when no tag is given. Through GitHub's interface for programs,
    because its robots.txt keeps them away from the download links."""
    # Without a token GitHub allows 60 questions an hour, which its own runners share with others.
    headers = {"Authorization": f"Bearer {os.environ['GITHUB_TOKEN']}"} if os.environ.get("GITHUB_TOKEN") else {}
    release = request_json(f"https://api.github.com/repos/{repo}/releases/{f'tags/{tag}' if tag else 'latest'}", headers=headers)
    address = next((a["url"] for a in release["assets"] if a["name"] == name), None)
    if not address:
        raise ValueError(f"{name} is not there")
    return request(address, headers={**headers, "Accept": "application/octet-stream"}, timeout=60, max_bytes=20_000_000)
