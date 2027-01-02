"""Public RSS feeds of major outlets, plus two sources of full articles: Global Voices and The Guardian's API."""
import html
import os
import re
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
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
# Without a section, the headline decides. Each publisher offers these feeds, and its robots.txt allows reading them.
GUARDIAN, BBC = "https://www.theguardian.com", "https://feeds.bbci.co.uk/news"
SECTION_FEEDS = [
    ("The Guardian", "Sport", f"{GUARDIAN}/sport/rss"),
    ("The Guardian", "Sport", f"{GUARDIAN}/football/rss"),
    ("The Guardian", "Sport", f"{GUARDIAN}/sport/cricket/rss"),
    ("The Guardian", "Science & tech", f"{GUARDIAN}/science/rss"),
    ("The Guardian", "Science & tech", f"{GUARDIAN}/technology/rss"),
    ("The Guardian", "Health", f"{GUARDIAN}/society/health/rss"),
    ("The Guardian", "Politics", f"{GUARDIAN}/politics/rss"),
    ("The Guardian", "Economy", f"{GUARDIAN}/business/economics/rss"),
    ("The Guardian", "Climate & disasters", f"{GUARDIAN}/environment/rss"),
    ("The Guardian", "Society", f"{GUARDIAN}/global-development/rss"),
    ("The Guardian", "Society", f"{GUARDIAN}/education/rss"),
    ("BBC News", "Economy", f"{BBC}/business/rss.xml"),
    ("BBC News", "Health", f"{BBC}/health/rss.xml"),
    ("BBC News", "Science & tech", f"{BBC}/technology/rss.xml"),
    ("BBC News", "", f"{BBC}/science_and_environment/rss.xml"),
    ("BBC News", "Sport", "https://feeds.bbci.co.uk/sport/rss.xml"),
    ("BBC News", "Sport", "https://feeds.bbci.co.uk/sport/football/rss.xml"),
    ("The New York Times", "Economy", "https://rss.nytimes.com/services/xml/rss/nyt/Business.xml"),
    ("The New York Times", "Health", "https://rss.nytimes.com/services/xml/rss/nyt/Health.xml"),
    ("The New York Times", "Climate & disasters", "https://rss.nytimes.com/services/xml/rss/nyt/Climate.xml"),
    ("NPR", "Health", "https://feeds.npr.org/1128/rss.xml"),
    ("NPR", "Politics", "https://feeds.npr.org/1014/rss.xml"),
    ("Deutsche Welle", "Science & tech", "https://rss.dw.com/xml/rss-en-science"),
    ("France 24", "Economy", "https://www.france24.com/en/business-tech/rss"),
    ("France 24", "Health", "https://www.france24.com/en/health/rss"),
    ("France 24", "Sport", "https://www.france24.com/en/sport/rss"),
    ("The Hindu", "", "https://www.thehindu.com/news/international/feeder/default.rss"),
    ("The Daily Star", "Economy", "https://www.thedailystar.net/business/rss.xml"),
    ("The Daily Star", "Sport", "https://www.thedailystar.net/sports/rss.xml"),
    ("The Business Standard", "Economy", "https://www.tbsnews.net/economy/rss.xml"),
    ("CBS News", "", "https://www.cbsnews.com/latest/rss/world"),
    ("The Daily Star", "", "https://www.thedailystar.net/frontpage/rss.xml"),
    ("Prothom Alo English", "", "https://en.prothomalo.com/feed"),
    ("The Business Standard", "", "https://www.tbsnews.net/top-news/rss.xml"),
    # Asia, some with whole articles
    ("Dawn", "", "https://www.dawn.com/feeds/home"),
    ("The Express Tribune", "", "https://tribune.com.pk/feed/home"),
    ("Malay Mail", "", "https://www.malaymail.com/feed/rss/malaysia"),
    ("Rappler", "", "https://www.rappler.com/feed/"),
    ("The Korea Herald", "", "https://www.koreaherald.com/rss/newsAll"),
    ("The Korea Times", "", "https://www.koreatimes.co.kr/www/rss/rss.xml"),
    ("Yonhap", "", "https://en.yna.co.kr/RSS/news.xml"),
    ("Japan Today", "", "https://japantoday.com/feed"),
    ("South China Morning Post", "", "https://www.scmp.com/rss/3/feed"),
    ("The Straits Times", "", "https://www.straitstimes.com/news/asia/rss.xml"),
    ("VnExpress", "", "https://e.vnexpress.net/rss/news.rss"),
    ("Antara", "", "https://en.antaranews.com/rss/news.xml"),
    ("Bangkok Post", "", "https://www.bangkokpost.com/rss/data/topstories.xml"),
    ("The Times of India", "", "https://timesofindia.indiatimes.com/rssfeedstopstories.cms"),
    ("The Hindu", "Economy", "https://www.thehindu.com/business/feeder/default.rss"),
    ("The Hindu", "Science & tech", "https://www.thehindu.com/sci-tech/feeder/default.rss"),
    ("EconomyNext", "Economy", "https://economynext.com/feed/"),
    ("The Times of Central Asia", "", "https://timesca.com/feed/"),
    ("The Diplomat", "Politics", "https://thediplomat.com/feed/"),
    # Software, nature, warming, work and rights
    ("TechCrunch", "Science & tech", "https://techcrunch.com/feed/"),
    ("Rest of World", "", "https://restofworld.org/feed/latest/"),
    ("Mongabay", "Climate & disasters", "https://news.mongabay.com/feed/"),
    ("Inside Climate News", "Climate & disasters", "https://insideclimatenews.org/feed/"),
    ("The Guardian", "Economy", f"{GUARDIAN}/money/work-and-careers/rss"),
    ("Human Rights Watch", "Society", "https://www.hrw.org/rss/news"),
    ("BBC News", "", f"{BBC}/world/asia/rss.xml"),
    ("BBC News", "", f"{BBC}/world/africa/rss.xml"),
    ("BBC News", "", f"{BBC}/world/latin_america/rss.xml"),
    ("BBC News", "", f"{BBC}/world/middle_east/rss.xml"),
    # Africa and Latin America
    ("Premium Times", "", "https://www.premiumtimesng.com/feed"),
    ("AllAfrica", "", "https://allafrica.com/tools/headlines/rdf/latest/headlines.rdf"),
    ("Agência Brasil", "", "https://agenciabrasil.ebc.com.br/en/rss/ultimasnoticias/feed.xml"),
    ("MercoPress", "", "https://en.mercopress.com/rss/"),
    ("Buenos Aires Times", "", "https://www.batimes.com.ar/feed"),
    # Curious, scientific and surprising
    ("Live Science", "Science & tech", "https://www.livescience.com/feeds/all"),
    ("Space.com", "Science & tech", "https://www.space.com/feeds/all"),
    ("Popular Science", "Science & tech", "https://www.popsci.com/feed/"),
    ("Ars Technica", "Science & tech", "https://feeds.arstechnica.com/arstechnica/index"),
    ("Big Think", "", "https://bigthink.com/feed/"),
    ("Atlas Obscura", "Society", "https://www.atlasobscura.com/feeds/latest"),
    ("The Markup", "Science & tech", "https://themarkup.org/feeds/rss.xml"),
    ("360info", "", "https://360info.org/feed/"),
    # CC BY 4.0. One short piece a day about a striking number.
    ("Our World in Data", "", "https://ourworldindata.org/atom-data-insights.xml"),
]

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
    """Reads RSS 2.0, RDF and Atom feeds. full_text uses the whole article where the feed carries it."""
    items = []
    for node in ET.fromstring(raw).iter():
        if node.tag.rpartition("}")[2] not in ("item", "entry"):
            continue
        fields = {c.tag.rpartition("}")[2]: "".join(c.itertext()).strip() or c.get("href") for c in reversed(node)}
        title, url = clean(fields.get("title")), (fields.get("link") or "").strip()
        when = _date(fields.get("pubDate") or fields.get("date") or fields.get("published") or fields.get("updated"))
        if not 5 <= len(title) <= 300 or not url.startswith("https://") or not when:
            continue
        items.append({
            "outlet": outlet, "title": title, "url": url,
            # Some feeds stamp items slightly in the future.
            "published_at": min(when, now).isoformat(),
            "text": f"{title}. {clean(full_text and (fields.get('encoded') or fields.get('content')) or fields.get('description') or fields.get('summary'))}"[:12_000],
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
    now = datetime.now(timezone.utc)

    def read(feed):
        outlet, topic, url = feed
        try:
            return [{**item, **({"topic": topic} if topic else {})} for item in parse_feed(outlet, request(url), limit, now, full_text=True)], None
        except Exception as e:
            return [], f"{outlet}, {topic or 'news'}: {e}"

    with ThreadPoolExecutor(8) as pool:
        read_all = list(pool.map(read, SECTION_FEEDS))
    return [i for items, _ in read_all for i in items], [e for _, e in read_all if e]


# Words that many unrelated headlines share.
COMMON = set("""about after against ahead amid among another back before behind being best between biggest call calls century christmas come comes could country day
days dead death deaths down during early even every face faces fear fears find finds first five four from full gets give global good have help here high his home
hundreds into just killed kills know last late latest least leave left life like live long made make makes many million more most need never news next night over
part people plan plans police report reports says second seven should show shows since some still take takes tell than that their them then there these they third
this those thousands three through time today under until very want warns week weeks were what when where which while will with within without women world worst
would year years your billion percent review video watch photos opinion analysis podcast""".split())


def subject_of(title: str) -> set[str]:
    return {w.removesuffix("s") for w in re.findall(r"[^\W\d_]{4,}", re.sub(r"['\u2019]s\b", "", title).casefold())} - COMMON


def mark_trending(items: list[dict]) -> list[dict]:
    """Gives every item its "heat": how many different outlets have a headline about the same thing."""
    subjects = [(i, subject_of(i["title"])) for i in items]
    for item, words in subjects:
        same = {other["outlet"] for other, theirs in subjects if len(words & theirs) >= 2 and len(words & theirs) >= 0.3 * min(len(words), len(theirs))}
        item["heat"] = len(same | {item["outlet"]})
    return items


def fetch_global_voices() -> list[dict]:
    """Full articles under CC BY 3.0, which allows adapting them with credit.
    https://globalvoices.org/about/global-voices-attribution-policy/"""
    return parse_feed("Global Voices", request("https://globalvoices.org/feed/"), 15, datetime.now(timezone.utc), full_text=True)


# The Guardian's sections and ours. World news is sorted by its headline.
GUARDIAN_SECTIONS = {"world": "", "business": "Economy", "environment": "Climate & disasters", "global-development": "Society", "science": "Science & tech", "technology": "Science & tech",
                     "politics": "Politics", "society": "", "education": "Society", "sport": "Sport", "football": "Sport"}


def fetch_guardian(hours: int = 36) -> list[dict]:
    """Full article text for analysis. Free key: https://open-platform.theguardian.com/access/"""
    key = os.environ.get("GUARDIAN_API_KEY")
    if not key:
        return []
    since = datetime.now(timezone.utc) - timedelta(hours=hours)
    res = request_json("https://content.guardianapis.com/search?" + urlencode({
        "section": "|".join(GUARDIAN_SECTIONS),
        "from-date": since.strftime("%Y-%m-%dT%H:%M:%SZ"), "order-by": "relevance",
        "q": "percent OR million OR billion OR statistics OR figures",
        "show-fields": "bodyText", "page-size": 50, "api-key": key,
    }))
    return [{
        "outlet": "The Guardian", "title": r["webTitle"], "url": r["webUrl"],
        "published_at": r["webPublicationDate"],
        **({"topic": GUARDIAN_SECTIONS[r["sectionId"]]} if GUARDIAN_SECTIONS.get(r.get("sectionId")) else {}),
        "text": f"{r['webTitle']}. {r.get('fields', {}).get('bodyText', '')}"[:12_000],
    } for r in res["response"]["results"]]
