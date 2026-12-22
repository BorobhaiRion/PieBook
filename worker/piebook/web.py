"""Reads public web pages safely: https only, never an internal address, and only text."""
import http.client
import ipaddress
import re
import socket
import urllib.error
import urllib.request
from html.parser import HTMLParser
from urllib.parse import quote, urlencode, urljoin, urlsplit

from .http import request_json

USER_AGENT = "PieBookBot/1.0 (news figures)"
MAX_BYTES = 3_000_000
SKIP = {"script", "style", "noscript", "svg", "nav", "footer", "form", "button", "template", "iframe"}
BLOCK = {"p", "div", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "br", "section", "article", "table", "ul", "ol", "figcaption", "blockquote"}


def wikipedia(query: str) -> list[str]:
    """Wikipedia pages about something. Free, needs no key and no AI."""
    res = request_json("https://en.wikipedia.org/w/api.php?" + urlencode(
        {"action": "query", "list": "search", "srsearch": query, "srlimit": 3, "format": "json"}))
    return [f"https://en.wikipedia.org/wiki/{quote(hit['title'].replace(' ', '_'))}" for hit in res["query"]["search"]]


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_):
        return None


class _Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts, self.hidden, self.cell = [], [], False

    def handle_starttag(self, tag, attrs):
        if tag in SKIP:
            self.hidden.append(tag)
        elif tag in ("td", "th"):
            self.cell = True
            self.parts.append(" | ")
        elif tag in BLOCK:
            self._break(tag)

    def handle_endtag(self, tag):
        if tag in self.hidden:  # also closes anything left open inside it
            while self.hidden.pop() != tag:
                pass
        elif tag in ("td", "th"):
            self.cell = False
        elif tag in BLOCK:
            self._break(tag)

    def _break(self, tag):
        # A paragraph inside a table cell must not split its row.
        if tag in ("tr", "table"):
            self.cell = False
        self.parts.append(" " if self.cell else "\n")

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(re.sub(r"\s+", " ", data))


def html_to_text(html: str) -> str:
    parser = _Text()
    parser.feed(html)
    lines = (re.sub(r"\s+", " ", line).strip() for line in "".join(parser.parts).split("\n"))
    # Table rows look like "| Dogs | 59,000". Skip empty lines and lists of references.
    return "\n".join(line for line in lines if line.strip("| ") and not line.startswith(("↑", "^")))


def is_public(url: str) -> bool:
    """https, the normal port, no user name, and every address behind the name is on the open internet."""
    parts = urlsplit(url)
    if parts.scheme != "https" or not parts.hostname or parts.port not in (None, 443) or "@" in parts.netloc or re.search(r"[\s\\]", url):
        return False
    try:
        found = {info[4][0] for info in socket.getaddrinfo(parts.hostname, 443, type=socket.SOCK_STREAM)}
    except OSError:
        return False
    return bool(found) and all(ipaddress.ip_address(a.split("%")[0]).is_global for a in found)


def fetch_text(url: str) -> str | None:
    """The page's text, or None when it can't be read. Each redirect is checked again."""
    opener = urllib.request.build_opener(_NoRedirect)
    for _ in range(4):
        try:
            if not is_public(url):
                return None
            with opener.open(urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/html"}), timeout=15) as res:
                if not res.headers.get_content_type().startswith("text/"):
                    return None
                return html_to_text(res.read(MAX_BYTES).decode(res.headers.get_content_charset() or "utf-8", "replace"))
        except urllib.error.HTTPError as e:
            target = e.headers.get("location")
            if e.code not in (301, 302, 303, 307, 308) or not target:
                return None
            try:
                url = urljoin(url, target)
            except ValueError:
                return None
        except (OSError, ValueError, LookupError, http.client.HTTPException):
            return None
    return None
