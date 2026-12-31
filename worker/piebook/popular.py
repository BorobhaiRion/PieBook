"""What people talk about, in numbers that change every day or month: who is read about, which countries are in the news,
music, followers, companies and currencies. Checked on 1 January 2027.

Left out: GDELT's news volume (it turns programs away after a few questions) and box-office lists (their sources allow no reuse).
"""
import os
import re
import statistics
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from urllib.parse import quote

from . import feeds
from .figure import build_figure
from .games import WIKI_CREDIT, _recent, amount, read_columns, read_date, wiki
from .http import HttpError, request_json
from .stats import ranking_story, spoken_date, the
from .web import cells as cells_of, tables as tables_in

READS = "https://wikimedia.org/api/rest_v1/metrics/pageviews"  # public domain (CC0)
PRIVATE = re.compile(r"murder|killing|death|suicide|disappearance|rape|abuse|list of", re.I)


@lru_cache(maxsize=1)
def headlines() -> list[dict]:
    """The last two days' headlines of every outlet PieBook reads."""
    with ThreadPoolExecutor(2) as pool:
        (a, _), (b, _) = pool.map(lambda read: read(30), (feeds.fetch_feeds, feeds.fetch_sections))
    since = datetime.now(timezone.utc) - timedelta(hours=48)
    return [i for i in {i["url"]: i for i in a + b}.values() if datetime.fromisoformat(i["published_at"]) >= since]


# ------------------------------------------------------------ read about today
def in_the_news(articles: list[dict], items: list[dict], most=8) -> list[str]:
    """The most-read articles whose subject at least two outlets have in a headline. That keeps out what robots click on."""
    out = []
    for a in articles:
        name = a["article"].replace("_", " ")
        # "From (TV series)" and "Dune (novel)" would match everyday words.
        if ":" in name or "(" in name or len(name) < 4 or not name[0].isupper() or PRIVATE.search(name):
            continue
        # With its capital letters, so that "Us" isn't found in "tell us".
        if len({i["outlet"] for i in items if re.search(rf"(?<!\w){re.escape(name)}(?!\w)", i["title"])}) >= 2:
            out.append(a["article"])
        if len(out) == most:
            break
    return out


def _reads(article: str, until: date, days=30) -> list[tuple[str, int]]:
    found = request_json(f"{READS}/per-article/en.wikipedia/all-access/user/{quote(article, safe='')}/daily/{until - timedelta(days=days - 1):%Y%m%d}/{until:%Y%m%d}")["items"]
    return [(f"{i['timestamp'][:4]}-{i['timestamp'][4:6]}-{i['timestamp'][6:8]}", i["views"]) for i in found]


def most_read() -> dict:
    today = date.today()
    for back in (1, 2, 3):  # a day is counted the day after, sometimes later
        day = today - timedelta(days=back)
        try:
            top = request_json(f"{READS}/top/en.wikipedia/all-access/{day:%Y/%m/%d}")["items"][0]["articles"]
            break
        except HttpError as e:
            if e.status != 404:
                raise
    else:
        raise ValueError("Wikipedia has not counted yet")
    return reading_story({a.replace("_", " "): _reads(a, day) for a in in_the_news(top, headlines())}, day.isoformat())


def reading_story(reads: dict[str, list[tuple[str, int]]], day: str) -> dict:
    """The subject that gained most readers, among those in the news. By number, because a page nobody opened can grow a thousandfold."""
    whole = {n: r for n, r in reads.items() if len(r) >= 25 and r[-1][0] == day}
    if len(whole) < 3:
        raise ValueError("too few subjects in the news")
    usual = {n: statistics.median(v for _, v in r[:-3]) for n, r in whole.items()}
    jump = {n: r[-1][1] / max(usual[n], 1) for n, r in whole.items()}
    order = sorted(whole, key=lambda n: usual[n] - whole[n][-1][1])[:5]
    star, now = order[0], whole[order[0]][-1][1]
    if jump[star] < 1.5:
        raise ValueError("nothing stands out today")
    times = f"{jump[star]:.0f} times" if jump[star] >= 3 else f"{(jump[star] - 1) * 100:.0f}% more than"
    others = " and ".join(f"{n} ({whole[n][-1][1]:,})" for n in order[1:3])
    # Rounded to the hundred, as nobody needs the last reader.
    return {"topic": "World", "url": f"https://pageviews.wmcloud.org/?project=en.wikipedia.org&pages={quote('|'.join(n.replace(' ', '_') for n in order), safe='')}&end={day}",
            "excerpt": f"Wikimedia page views of English Wikipedia, 30 days to {day}: {', '.join(order)}.",
            "title": f"{star} is read about {times} as often as usual: {now:,} times in a day" if jump[star] >= 3 else f"{star} is read about {times} usual: {now:,} times in a day",
            "summary": f"That is how often its page on English Wikipedia was opened on {spoken_date(day)}. On a normal day in the past month it was about {usual[star]:,.0f}. Next come {others}. "
                       "The figure follows subjects that several news outlets have in their headlines, and leaves out known robots. Data: Wikimedia page views, public domain.",
            "figure": build_figure("line", [{"x": when, "y": v, "series": n} for n in order for when, v in whole[n]], "Day", "Times opened in a day")}


# --------------------------------------------------------- countries in the news
# How headlines call countries beyond their names. Cities and leaders stand for theirs only where nothing else is meant.
CALLED = {"United States": r"United States|US|U\.S\.|USA|America|Americans?|Trump|White House|Washington", "United Kingdom": r"United Kingdom|UK|U\.K\.|Britain|British|England|Scotland|Wales|London", "Russia": r"Russia[ns]*|Moscow|Kremlin|Putin",
          "Ukraine": r"Ukraine|Ukrainians?|Kyiv", "Israel": r"Israel|Israelis?|Netanyahu", "Palestine": r"Gaza|Palestin\w+|West Bank|Hamas", "China": r"China|Chinese|Beijing", "Iran": r"Iran|Iranians?|Tehran",
          "India": r"India|Indians?|Delhi|Modi", "Bangladesh": r"Bangladesh\w*|Dhaka", "Pakistan": r"Pakistan\w*", "France": r"France|French|Paris|Macron", "Germany": r"Germany|Germans?|Berlin", "Lebanon": r"Lebanon|Lebanese|Hezbollah|Beirut",
          "Syria": r"Syria\w*", "Yemen": r"Yemen\w*|Houthis?", "Sudan": r"(?<!South )Sudan|Sudanese", "Cuba": r"Cuba|Cubans?|Havana", "Venezuela": r"Venezuela\w*", "Brazil": r"Brazil\w*", "Mexico": r"(?<!New )Mexic\w+", "Canada": r"Canad\w+",
          "Australia": r"Australia\w*|Sydney", "Japan": r"Japan\w*|Tokyo", "South Korea": r"South Korea\w*|Seoul", "North Korea": r"North Korea\w*|Pyongyang", "Taiwan": r"Taiwan\w*", "Turkey": r"T[uü]rk(?:ey|iye|ish)|Erdogan|Erdoğan",
          "Italy": r"Ital(?:y|ians?)|Rome", "Spain": r"Spain|Spanish|Madrid", "Poland": r"Poland|Polish", "Greece": r"Greece|Greek", "Ireland": r"(?<!Northern )Ireland|(?<!Northern )Irish", "Netherlands": r"Netherlands|Dutch", "Sweden": r"Swed\w+", "Norway": r"Norw\w+",
          "Hungary": r"Hungar\w+", "Serbia": r"Serbia\w*", "Afghanistan": r"Afghan\w*|Taliban", "Myanmar": r"Myanmar", "Sri Lanka": r"Sri Lanka\w*", "Nepal": r"Nepal\w*", "Indonesia": r"Indonesia\w*", "Philippines": r"Philippin\w+|Filipin\w+", "Thailand": r"Thai\w*",
          "Vietnam": r"Vietnam\w*", "Malaysia": r"Malaysia\w*", "Saudi Arabia": r"Saudi\w*", "United Arab Emirates": r"UAE|Emirat\w+|Dubai", "Qatar": r"Qatar\w*", "Iraq": r"Iraq\w*", "Egypt": r"Egypt\w*", "South Africa": r"South Africa\w*", "Nigeria": r"Nigeria\w*",
          "Kenya": r"Kenya\w*", "Ethiopia": r"Ethiopia\w*", "Somalia": r"Somali\w*", "Democratic Republic of Congo": r"Congo\w*|DRC", "Argentina": r"Argentin\w+|Milei", "Colombia": r"Colombia\w*", "Peru": r"Peru\w*", "Chile": r"Chile\w*", "Haiti": r"Haiti\w*",
          "New Zealand": r"New Zealand\w*", "Singapore": r"Singapore\w*", "Greenland": r"Greenland\w*", "Denmark": r"Denmark|Danish"}


def headline_map() -> dict:
    return countries_story(headlines(), date.today(), os.environ.get("SITE_URL", "https://pie-book.vercel.app"))


def countries_story(items: list[dict], today: date, site: str) -> dict:
    """Which countries the outlets write about. A headline counts once for each country it names."""
    # Local pages of British and Bangladeshi papers would make their own countries look larger than they are.
    world = [i for i in items if not i.get("topic")]
    named = defaultdict(list)
    for i in world:
        for country, words in CALLED.items():
            if re.search(rf"(?<![\w.])(?:{words})(?![\w])", i["title"]):
                named[country].append(i)
    order = sorted(named, key=lambda c: (-len(named[c]), c))
    if len(world) < 80 or len(order) < 10:
        raise ValueError("too few headlines")
    a, b, c = order[:3]
    outlets = len({i["outlet"] for i in world})
    share = lambda k: len(named[k]) / len(world) * 100
    start = lambda k: the(k)[0].upper() + the(k)[1:]
    return {"topic": "World", "url": f"{site}/?headlines={today}", "excerpt": f"PieBook's count of {len(world)} headlines from {outlets} outlets, two days to {today}.",
            "title": f"{start(a)} is in {share(a):.0f}% of the world's headlines, {'level with' if f'{share(a):.0f}' == f'{share(b):.0f}' else 'ahead of'} {the(b)}{'' if f'{share(a):.0f}' == f'{share(b):.0f}' else f' with {share(b):.0f}%'}",
            "summary": f"PieBook counted {len(world)} headlines from {outlets} news outlets over two days, up to {spoken_date(today.isoformat())}. {start(c)} came third with {share(c):.0f}%. A headline that names two countries counts for both, "
                       "and leaders and capitals count for their country. All of them write in English and more of them are in Asia, Europe and North America than elsewhere, so the map shows their view of the world.",
            "figure": build_figure("map", [{"x": k, "y": round(share(k), 1)} for k in order], "Country", "Share of headlines (%)")}


# ------------------------------------------------------ music and social media
def spotify_artists() -> dict:
    page, url = wiki("List of most-streamed artists on Spotify")
    rows, day = read_columns(page, r"Rank \| Artist \| Monthly listeners", 1, 2, date.today(), 62, whole_page=True)
    (a, x), (b, y) = rows[:2]
    return ranking_story(rows[:10], axis="Monthly listeners (million)", label="Artist", digits=1, topic="Society",
                         title=lambda _: f"{a} has the most monthly listeners on Spotify: {x:.1f} million, ahead of {b} with {y:.1f} million",
                         summary=lambda _: f"A monthly listener is anyone who played at least one song in the last 28 days. The figure shows the ten artists with the most, as the list stood in {spoken_date(day).split(' ', 1)[1]}. {WIKI_CREDIT}",
                         url=f"{url}?listeners={day}", excerpt=f"Most monthly listeners on Spotify, {day}.")


def instagram_followers() -> dict:
    page, url = wiki("List of most-followed Instagram accounts")
    rows, day = read_columns(page, r"Username \| Owner \| Followers", 1, 2, date.today(), 95, whole_page=True)
    people = [r for r in rows if r[0] != "Instagram"]
    (a, x), (b, y) = people[:2]
    return ranking_story(people[:10], axis="Followers (million)", label="Account", digits=0, topic="Society",
                         title=lambda _: f"{a} has {x:.0f} million Instagram followers, {x - y:.0f} million more than {b}",
                         summary=lambda _: f"The figure shows the ten most-followed accounts besides Instagram's own, as the list stood in {spoken_date(day).split(' ', 1)[1]}. {WIKI_CREDIT}",
                         url=f"{url}?followers={day}", excerpt=f"Most-followed Instagram accounts, {day}.")


def youtube_channels() -> dict:
    page, url = wiki("List of most-subscribed YouTube channels")
    rows, day = read_columns(page, r"Name \| Link \| Subscribers", 0, 2, date.today(), 62, whole_page=True)
    (a, x), (b, y) = rows[:2]
    return ranking_story(rows[:10], axis="Subscribers (million)", label="Channel", digits=0, topic="Society",
                         title=lambda _: f"{a} has {x:.0f} million subscribers on YouTube, {x - y:.0f} million more than {b}",
                         summary=lambda _: f"The figure shows the ten channels with the most subscribers, as the list stood in {spoken_date(day).split(' ', 1)[1]}. {WIKI_CREDIT}",
                         url=f"{url}?subscribers={day}", excerpt=f"Most-subscribed YouTube channels, {day}.")


# ------------------------------------------------------------------- companies
def _quarters(table: list[str]) -> list[dict[str, float]]:
    """The largest companies at the end of each quarter in one year's table: "| 1 | | Nvidia 4,238 | | Nvidia 4,846 |"."""
    out = []
    for row in table:
        cells = [c for c in cells_of(row)[1:] if re.fullmatch(r"\D.* [\d,]{3,}", c)]
        for i, cell in enumerate(cells):
            name, _, value = cell.rpartition(" ")
            if len(out) <= i:
                out.append({})
            out[i][name] = amount(value) / 1000
    return out


def companies() -> dict:
    page, url = wiki("List of public corporations by market capitalization")
    return company_story(page, url, date.today())


def company_story(page: str, url: str, today: date) -> dict:
    """The most valuable companies now and a year before."""
    years = [(read_date(t[0]), _quarters(t)) for t in tables_in(page.split("\n")) if "up to date as of" in t[0]]
    years = sorted(((d, q) for d, q in years if d and q), key=lambda y: y[0], reverse=True)
    if len(years) < 2:
        raise ValueError("the tables are gone")
    (day, now), (_, before) = years[:2]
    _recent(day, today, 125)
    if len(before) < len(now):
        raise ValueError("last year's table has gaps")
    new, old = now[-1], before[len(now) - 1]
    both = [n for n in sorted(new, key=lambda n: -new[n]) if n in old]
    if len(new) < 8 or len(both) < 4 or max(new.values()) > 100:
        raise ValueError("the table does not add up")
    top, second = sorted(new, key=lambda n: -new[n])[:2]
    grew = max(both, key=lambda n: new[n] / old[n])
    year = int(day[:4])
    label = lambda y: f"{y}-{int(day[5:7]):02d}"
    return {"topic": "Economy", "url": f"{url}?quarter={day}", "excerpt": f"Largest companies by market value, {day} and a year before.",
            "title": f"{top} is the world's most valuable company, at {new[top]:.1f} trillion dollars, ahead of {second} with {new[second]:.1f} trillion",
            "summary": f"{grew} grew fastest in a year among those shown, by {(new[grew] / old[grew] - 1) * 100:.0f}%. The figure compares the largest companies that were among the top ten both times, in {spoken_date(day).split(' ', 1)[1]} and a year earlier. "
                       f"Market value is the price of all shares together. {WIKI_CREDIT}",
            "figure": build_figure("slope", [{"x": n, "y": round(v[n], 2), "series": label(y)} for n in both for y, v in ((year - 1, old), (year, new))], "Company", "Market value (trillion US dollars)")}


# ------------------------------------------------------------------ currencies
# Blended rates may be used commercially: https://frankfurter.dev/
MONEY = {"EUR": "Euro", "GBP": "British pound", "JPY": "Japanese yen", "INR": "Indian rupee", "CNY": "Chinese yuan", "BDT": "Bangladeshi taka", "PKR": "Pakistani rupee", "LKR": "Sri Lankan rupee", "NPR": "Nepalese rupee", "TRY": "Turkish lira", "RUB": "Russian rouble",
         "BRL": "Brazilian real", "ARS": "Argentine peso", "MXN": "Mexican peso", "ZAR": "South African rand", "NGN": "Nigerian naira", "EGP": "Egyptian pound", "KRW": "South Korean won", "IDR": "Indonesian rupiah", "MYR": "Malaysian ringgit", "THB": "Thai baht",
         "AUD": "Australian dollar", "CAD": "Canadian dollar", "CHF": "Swiss franc", "SEK": "Swedish krona", "PLN": "Polish zloty", "UAH": "Ukrainian hryvnia"}


def currencies() -> dict:
    today = date.today()
    rates = request_json(f"https://api.frankfurter.dev/v2/rates?base=USD&quotes={','.join(MONEY)}&from={today - timedelta(days=36)}", timeout=30)
    return currency_story(rates, today)


def currency_story(rates: list[dict], today: date) -> dict:
    """Which currencies gained and lost most against the dollar in a month."""
    days = defaultdict(dict)
    for r in rates:
        days[r["date"]][r["quote"]] = float(r["rate"])
    full = [d for d in sorted(days) if len(days[d]) >= 0.9 * len(MONEY)]
    day = _recent(full[-1] if full else "2000-01-01", today, 7)
    then = min(full, key=lambda d: abs((date.fromisoformat(day) - date.fromisoformat(d)).days - 30))
    if (date.fromisoformat(day) - date.fromisoformat(then)).days < 25:
        raise ValueError("not enough days")
    # Fewer rupees for a dollar means that the rupee gained.
    move = {MONEY[q]: (days[then][q] / days[day][q] - 1) * 100 for q in days[day] if q in days[then]}
    order = sorted(move, key=lambda m: -move[m])
    chosen = sorted({*order[:5], *order[-5:], "Bangladeshi taka"} & move.keys(), key=lambda m: -move[m])
    if max(map(abs, move.values())) > 60:
        raise ValueError("a rate looks wrong")
    up, down = order[0], order[-1]
    star, other = (up, down) if abs(move[up]) >= abs(move[down]) else (down, up)
    way = lambda m: f"{'gained' if move[m] >= 0 else 'lost'} {abs(move[m]):.1f}%"
    return {"topic": "Economy", "url": f"https://frankfurter.dev/?month={day}", "excerpt": f"Frankfurter blended reference rates against the US dollar, {then} to {day}.",
            "title": f"The {star} {way(star)} against the dollar in a month, more than any other of {len(move)} currencies",
            "summary": f"At the other end, the {other} {way(other)}. The Bangladeshi taka {way('Bangladeshi taka') if 'Bangladeshi taka' in move else 'was not counted'}. The figure compares {spoken_date(then)} with {spoken_date(day)} "
                       "and shows the biggest moves both ways. These are reference rates blended from several institutions. Data: Frankfurter.",
            "figure": build_figure("bar", [{"x": m, "y": round(move[m], 1)} for m in chosen], "Currency", "Change against the US dollar in a month (%)")}
