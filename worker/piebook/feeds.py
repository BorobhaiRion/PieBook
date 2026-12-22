"""Public RSS feeds of major outlets, plus two sources of full articles: Global Voices and The Guardian's API."""
import html
import os
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlencode

from .http import request, request_json

FEEDS = {
    "BBC News": "https://feeds.bbci.co.uk/news/world/rss.xml",
    "The Guardian": "https://www.theguardian.com/world/rss",
    "The New York Times": "https://rss.nytimes.com/services/xml/rss/nyt/World.xml",
    "Al Jazeera": "https://www.aljazeera.com/xml/rss/all.xml",
    "Deutsche Welle": "https://rss.dw.com/rdf/rss-en-all",
    "NPR": "https://feeds.npr.org/1004/rss.xml",
    "France 24": "https://www.france24.com/en/rss",
}

# Read for stories only, so that quieter sections get articles too. Not part of "What top outlets are covering".
SECTION_FEEDS = {
    "Sport": "https://www.theguardian.com/sport/rss",
    "Science & tech": "https://www.theguardian.com/science/rss",
    "Health": "https://www.theguardian.com/society/health/rss",
    "Politics": "https://www.theguardian.com/politics/rss",
}

# First match wins, so more specific topics come first.
TOPICS = [
    ("Sport", r"football|soccer|cricket|tennis|olympi|world cup|premier league|\bnba\b|\bnfl\b|rugby|grand prix|champions league|/sport"),
    ("Health", r"health|hospital|\bflu\b|virus|vaccin|disease|cancer|outbreak|epidemic|pandemic|doctor|medic|ebola|measles|cholera"),
    ("Climate & disasters", r"climate|weather|storm|flood|wildfire|hurricane|cyclone|typhoon|earthquake|heatwave|drought|emission|volcan|landslide|tsunami"),
    ("War & conflict", r"\bwars?\b|attack|missile|strikes?\b|military|troops|ceasefire|bomb|drone|hostage|\bkilled in .*(?:raid|clash)|\bnato\b|israel|hezbollah|hamas|militant|rebel|army|gaza|ukrain|sudan|terror|shooting|gunm[ae]n|airstrike"),
    ("Science & tech", r"scien|space|nasa|\bai\b|artificial intelligence|tech\b|technology|robot|satellite|quantum|software|cyber|\bchips?\b|/technology|/science"),
    ("Economy", r"\beconom|inflation|\bgdp\b|tariff|trade|market|\bbanks?\b|jobs|unemployment|prices|stocks|budget|\btax|currency|\boil\b|debt|business"),
    ("Politics", r"\belect(?:ion|ed|or|s\b)|president|minister|parliament|government|\bvot|senat|congress|\bcourt|\blaws?\b|lawmaker|protest|trump|\bputin\b|\bxi\b|diplom|sanction|\bsummit|\bparty\b|\bpolicy|\bun\b|opposition|/politics|immigra|migrant|refugee|asylum|corruption|referendum|\bpm\b|\beu\b|white house"),
]


def topic_of(title: str, url: str = "") -> str:
    for text in (title.lower(), url.lower()):
        for topic, pattern in TOPICS:
            if re.search(pattern, text):
                return topic
    return "Other"


def clean(text: str | None) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", text or ""))).strip()


def _date(text: str | None) -> datetime | None:
    if not text:
        return None
    try:
        when = parsedate_to_datetime(text)
    except ValueError:
        try:
            when = datetime.fromisoformat(text.replace("Z", "+00:00"))
        except ValueError:
            return None
    return when if when.tzinfo else when.replace(tzinfo=timezone.utc)


def parse_feed(outlet: str, raw: bytes, limit: int, now: datetime, full_text=False) -> list[dict]:
    """Reads RSS 2.0 and RDF feeds. full_text uses the whole article where the feed carries it."""
    items = []
    for node in ET.fromstring(raw).iter():
        if node.tag.rpartition("}")[2] != "item":
            continue
        fields = {c.tag.rpartition("}")[2]: c.text for c in reversed(node)}
        title, url = clean(fields.get("title")), (fields.get("link") or "").strip()
        when = _date(fields.get("pubDate") or fields.get("date"))
        if not 5 <= len(title) <= 300 or not url.startswith("https://") or not when:
            continue
        items.append({
            "outlet": outlet, "title": title, "url": url,
            # Some feeds stamp items slightly in the future.
            "published_at": min(when, now).isoformat(),
            "text": f"{title}. {clean(full_text and fields.get('encoded') or fields.get('description'))}"[:12_000],
        })
        if len(items) == limit:
            break
    return items


def fetch_feeds(limit: int = 15) -> tuple[list[dict], list[str]]:
    items, errors = [], []
    now = datetime.now(timezone.utc)
    for outlet, url in FEEDS.items():
        try:
            items += parse_feed(outlet, request(url), limit, now)
        except Exception as e:  # one broken feed must not stop the others
            errors.append(f"{outlet}: {e}")
    return items, errors


def fetch_sections(limit: int = 12) -> tuple[list[dict], list[str]]:
    """Articles for the quieter sections, each marked with its section."""
    items, errors, now = [], [], datetime.now(timezone.utc)
    for topic, url in SECTION_FEEDS.items():
        try:
            items += [{**item, "topic": topic} for item in parse_feed("The Guardian", request(url), limit, now)]
        except Exception as e:
            errors.append(f"The Guardian, {topic}: {e}")
    return items, errors


def fetch_global_voices() -> list[dict]:
    """Full articles under CC BY 3.0, which allows adapting them with credit.
    https://globalvoices.org/about/global-voices-attribution-policy/"""
    return parse_feed("Global Voices", request("https://globalvoices.org/feed/"), 15, datetime.now(timezone.utc), full_text=True)


def fetch_guardian(hours: int = 36) -> list[dict]:
    """Full article text for analysis. Free key: https://open-platform.theguardian.com/access/"""
    key = os.environ.get("GUARDIAN_API_KEY")
    if not key:
        return []
    since = datetime.now(timezone.utc) - timedelta(hours=hours)
    res = request_json("https://content.guardianapis.com/search?" + urlencode({
        "section": "world|business|environment|global-development|science|technology",
        "from-date": since.strftime("%Y-%m-%dT%H:%M:%SZ"), "order-by": "relevance",
        "q": "percent OR million OR billion OR statistics OR figures",
        "show-fields": "bodyText", "page-size": 50, "api-key": key,
    }))
    return [{
        "outlet": "The Guardian", "title": r["webTitle"], "url": r["webUrl"],
        "published_at": r["webPublicationDate"],
        "text": f"{r['webTitle']}. {r.get('fields', {}).get('bodyText', '')}"[:12_000],
    } for r in res["response"]["results"]]
