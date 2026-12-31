"""Reads public web pages safely: https only, never an internal address, and only text."""
import http.client
import ipaddress
import re
import socket
import time
import urllib.error
import urllib.request
from html.parser import HTMLParser
from urllib.parse import quote, urlencode, urljoin, urlsplit

from .http import HttpError, request_json

USER_AGENT = "PieBookBot/1.0 (news figures)"
MAX_BYTES = 3_000_000
SKIP = {"script", "style", "noscript", "svg", "nav", "footer", "form", "button", "template", "iframe"}
BLOCK = {"p", "div", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "br", "section", "article", "table", "ul", "ol", "figcaption", "blockquote"}


# Sites limit how often programs may ask; Wikipedia allows some 10 requests a minute. Waiting is polite and works.
BUSY = (429, 503)
BUSY_TRIES = 4


def _wait(retry_after: str | None, attempt: int) -> None:
    time.sleep(min(float(retry_after), 60) if (retry_after or "").strip().isdigit() else 5 * 2 ** attempt)


def wikipedia(query: str) -> list[str]:
    """Wikipedia pages about something. Free, needs no key and no AI. Empty when Wikipedia can't answer."""
    address = "https://en.wikipedia.org/w/api.php?" + urlencode({"action": "query", "list": "search", "srsearch": query, "srlimit": 3, "format": "json"})
    for attempt in range(BUSY_TRIES):
        try:
            res = request_json(address)
            break
        except HttpError as e:
            if e.status not in BUSY or attempt == BUSY_TRIES - 1:
                return []
            _wait(e.retry_after, attempt)
        except OSError:
            return []
    return [f"https://en.wikipedia.org/wiki/{quote(hit['title'].replace(' ', '_'))}" for hit in res["query"]["search"] if not hit["title"].endswith("(disambiguation)")]


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_):
        return None


class _Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts, self.hidden, self.cell, self.mark = [], [], False, 0
        # Cells that reach down over several rows: column -> [rows left, text]. Without them, the next rows shift.
        self.column, self.spans, self.start, self.size = 0, {}, 0, (1, 1)

    def _fill(self):
        """Repeats the cells from above that also belong to this row."""
        while self.spans.get(self.column, [0])[0]:
            self.spans[self.column][0] -= 1
            self.parts.append(" | " + self.spans[self.column][1])
            self.column += 1

    def _close_cell(self):
        if self.cell:
            rows, columns = self.size
            text = re.sub(r"\s+", " ", "".join(self.parts[self.start:])).strip()
            for n in range(columns):
                if rows > 1:
                    self.spans[self.column + n] = [rows - 1, text]
                if n:
                    self.parts.append(" | ")
            self.column += columns
        self.cell = False

    def handle_starttag(self, tag, attrs):
        # Footnote marks: left in, "T" and "$2,257,906,828" become "T$2,257,906,828".
        if tag == "sup" and (self.mark or {"reference", "citation", "noprint"} & set((dict(attrs).get("class") or "").split())):
            self.mark += 1
        elif tag in SKIP:
            self.hidden.append(tag)
        elif tag in ("td", "th"):
            self._close_cell()  # closing tags may be left out
            self._fill()
            size = lambda name: next((min(int(v), 60) for k, v in attrs if k == name and (v or "").isdigit() and int(v)), 1)
            self.cell, self.size = True, (size("rowspan"), size("colspan"))
            self.parts.append(" | ")
            self.start = len(self.parts)
        elif tag in BLOCK:
            self._break(tag)

    def handle_endtag(self, tag):
        if tag == "sup" and self.mark:
            self.mark -= 1
        elif tag in self.hidden:  # also closes anything left open inside it
            while self.hidden.pop() != tag:
                pass
        elif tag in ("td", "th"):
            self._close_cell()
        elif tag in BLOCK:
            self._break(tag)

    def _break(self, tag):
        # A paragraph inside a table cell must not split its row.
        if tag in ("tr", "table"):
            self._close_cell()
            if self.column:
                self._fill()
            self.column = 0
            if tag == "table":
                self.spans = {}
        self.parts.append(" " if self.cell else "\n")

    def handle_data(self, data):
        if not self.hidden and not self.mark:
            self.parts.append(re.sub(r"\s+", " ", data))


def html_to_text(html: str) -> str:
    parser = _Text()
    parser.feed(html)
    lines = (re.sub(r"\s+", " ", line).strip() for line in "".join(parser.parts).split("\n"))
    # Table rows look like "| Dogs | 59,000". Skip empty lines and lists of references.
    return "\n".join(line for line in lines if line.strip("| ") and not line.startswith(("↑", "^")))


def cells(row: str) -> list[str]:
    """The cells of a table row, without footnote marks."""
    return [re.sub(r"\[(?:\d{1,3}|[a-z]{1,2}|note \d+|citation needed)\]", "", c).strip() for c in row.strip().removeprefix("|").split(" |")]


def tables(lines: list[str]) -> list[list[str]]:
    """Runs of table rows, each with the line above it, which usually says what the table is."""
    out, start = [], None
    for i, line in enumerate(lines + [""]):
        if line.startswith("|"):
            start = i if start is None else start
        elif start is not None:
            if i - start >= 3:
                out.append(lines[max(0, start - 1):i])
            start = None
    return out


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
    opener, busy = urllib.request.build_opener(_NoRedirect), 0
    for _ in range(4 + BUSY_TRIES):
        try:
            if not is_public(url):
                return None
            with opener.open(urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/html"}), timeout=15) as res:
                if not res.headers.get_content_type().startswith("text/"):
                    return None
                return html_to_text(res.read(MAX_BYTES).decode(res.headers.get_content_charset() or "utf-8", "replace"))
        except urllib.error.HTTPError as e:
            if e.code in BUSY and busy < BUSY_TRIES - 1:
                _wait(e.headers.get("retry-after"), busy)
                busy += 1
                continue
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
