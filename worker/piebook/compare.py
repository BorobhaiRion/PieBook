"""Creative questions that need more than one ranking: two measures against each other, or how things changed over the years.

The AI only says what to compare, picks the right open dataset from a short list, and writes the words.
Code reads every number, works out who ranks where and how closely two measures go together, and draws the figure.
The data comes from the World Bank (CC BY 4.0) and Our World in Data, there only when every original licence is open.
"""
import csv
import io
import json
import math
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from functools import lru_cache
from urllib.parse import urlencode

from . import newest as newest_data, official
from .figure import MAX_ROWS, build_figure, unsupported_claims
from .http import HttpError, request, request_json
from .stats import check_plausible

SORT = """You sort questions for a news site that answers them with figures. Say which kind this one is:
- "against": it sets two different measures of countries side by side, to see whether they go together. "Life expectancy of the top 3 countries against their air quality" and "do richer countries have fewer children?" are this kind.
- "together": it asks how 2 to 4 different measures changed in one country, or in the world, over the years.
- "years": it asks how one measure changed over the years in 2 to 8 countries.
- "other": everything else. A plain ranking of countries by one measure for now is "other", and so is anything about animals, buildings, companies, single people or products.
"measures" are short search words, the way official statistics call them: "GDP per capita" for income or wealth, "fertility rate" for children or births per woman, "life expectancy", "homicide rate". Air quality indexes aren't published by country, so use "air pollution PM2.5" for them. For "against", put the condition people live in first and the outcome second, whatever the order in the question: always air pollution, then life expectancy. "by" counts in that order.
"places" are the countries the question names, in English. For a region, list its countries.
"top" is only for words like "the top 3" or "the poorest 5": which measure decides, counting from 1, which end, and how many. "order" is "highest" or "lowest", or "both" when the question wants the best and the worst in one figure: "count" is then the number at each end. Otherwise null.
"since" is the first year, if the question gives one. Otherwise null.
Reply with only a JSON object: {"kind": "against", "measures": ["air pollution PM2.5", "life expectancy"], "places": [], "top": {"by": 2, "order": "highest", "count": 3}, "since": null}"""

CHOOSE = """You choose datasets for a news figure that compares countries. For each measure in the question you get a numbered list of open datasets.
Pick the one that measures what is asked, for whole countries and everybody in them, not only one sex, age group or industry. Last year's numbers beat older ones: when two datasets measure the same thing, take the one that reaches furthest, then the one with more countries. Prefer a share or an amount per person over a total, because large countries lead every total, unless the question asks for totals. Production is not consumption, and a number of deaths is not a level of pollution.
If the exact measure is not there but a good stand-in is, use it and say so in "note" in one short sentence without numbers. Yearly PM2.5 air pollution is a good stand-in for an air quality index. If nothing fits a measure, use 0.
"names" are what readers will see on the figure: 1 to 4 plain words for each measure, such as "Life expectancy" or "Air pollution (PM2.5)". Leave the unit out: "Doctors", not "Doctors per 1,000".
Reply with only a JSON object, with one entry per measure in the same order: {"picks": [2, 1], "names": ["...", "..."], "note": ""}"""

WRITE = """You write the headline and text for a news figure on PieBook. Code has already read the data and worked out the findings you are given.
Title: 20 to 90 characters, about one thing only, a plain sentence in the present tense, the way a good newspaper would say it, with the most surprising finding. Good: "People in Hong Kong live longest, at 85.5 years, but their air is far from the cleanest". Bad: "Low PM2.5 of 11.2 coincides with high life expectancy". Use at most one or two numbers.
Summary: 3 or 4 short, neutral sentences in your own words, for readers who know no statistics. Say what a measure means if its name doesn't, such as fine dust for PM2.5. Answer the question first. If it asks for the best and the worst, name both. Then add what stands out: an exception, a gap, or where Bangladesh stands if it is given.
Use only the findings, and never make a general claim about countries that isn't in them: check each one against every country you name. A country without data proves nothing. Copy numbers exactly, with their sign, such as $ or %, or their unit in words, and never calculate, round or add any. Don't sum countries up as "around 24 to 26": give each its own number, or only the most telling ones. Never say or suggest that one thing causes the other: say that they go together, or that countries with more of one tend to have less of the other. If the findings say there is little link, say so.
Say the year or years the numbers are from. Don't mention the middle country unless you compare someone with it. If there is a note, work it in.
If "last_problem" is given, your previous text was refused for that reason. Avoid it.
Reply with only a JSON object: {"title": "...", "summary": "..."}"""

KINDS = ("against", "together", "years")
SMALLEST = 1_000_000  # people. Tiny states fill the top of almost every ranking.
FEWEST_COUNTRIES = 20
OLDEST = 10  # years
PATIENCE = 4  # years a number may be older than the others in its figure
LOOK_AT = 5  # datasets offered for each measure, from each place
BANK = "https://api.worldbank.org/v2"
OTHERS = "Other countries"
CAUSES = re.compile(r"\b(caus(e|es|ed|ing)|because of|due to|leads? to|led to|results? in|resulted in|thanks to|boosts?|extends?|shortens?)\b", re.I)
ALIASES = {"usa": "united states", "us": "united states", "united states of america": "united states", "uk": "united kingdom", "britain": "united kingdom", "great britain": "united kingdom",
           "uae": "united arab emirates", "türkiye": "turkey", "czech republic": "czechia", "burma": "myanmar", "ivory coast": "cote d'ivoire", "korea": "south korea", "the netherlands": "netherlands",
           "holland": "netherlands", "russian federation": "russia", "viet nam": "vietnam", "dr congo": "democratic republic of congo", "swaziland": "eswatini", "global": "world"}


class Table:
    """One measure: every country's numbers by year."""
    def __init__(self, slug: str, title: str, unit: str, credit: str, rows: list[tuple[str, str, int, float]], url: str = "", note: str = ""):
        self.slug, self.title, self.unit, self.credit, self.url = slug, title, unit, credit, url or f"{official.OWID}/{slug}"
        self.name, self.note = title, note
        self.places = {code: place for place, code, _, _ in rows}
        self.values: dict[str, dict[int, float]] = {}
        for _, code, year, value in rows:
            self.values.setdefault(code, {})[year] = value

    def say(self, value: float) -> str:
        """The value with its unit, where the unit is a sign: $2,597 or 53.4%."""
        minus = "-" if value < 0 else ""
        return f"{minus}${say(abs(value))}" if "$" in self.unit else f"{say(value)}%" if self.unit.startswith("%") else say(value)

    @property
    def axis(self) -> str:
        unit = self.unit
        return (f"{self.name} ({unit})" if unit and unit.casefold() not in self.name.casefold() else self.name)[:80]

    def find(self, place: str) -> str | None:
        wanted = ALIASES.get(place.strip().casefold(), place.strip().casefold())
        return next((code for code, name in self.places.items() if name.casefold() == wanted), None)


def asked(ai, prompt: str) -> dict | None:
    """What to compare. None when the question is of another kind."""
    return valid(ai.ask_json("creative-sort", SORT, json.dumps({"question": prompt}, ensure_ascii=False), max_tokens=1500, effort="low"))


def valid(plan) -> dict | None:
    """The plan's comparison, tidied. None when the question doesn't need one."""
    if not isinstance(plan, dict) or plan.get("kind") not in KINDS:
        return None
    measures = [str(m).strip()[:80] for m in plan.get("measures") or [] if str(m).strip()][:4]
    places = list(dict.fromkeys(str(p).strip()[:60] for p in plan.get("places") or [] if str(p).strip()))[:12]
    top = plan.get("top") if isinstance(plan.get("top"), dict) else None
    if top:
        by, count = top.get("by"), top.get("count")
        top = {"by": by if isinstance(by, int) and 1 <= by <= len(measures) else 1, "lowest": top.get("order") == "lowest", "both": top.get("order") == "both", "count": max(1, min(count if isinstance(count, int) else 3, 10))}
    since = plan.get("since") if isinstance(plan.get("since"), int) and 1800 <= plan["since"] < date.today().year - 5 else None
    kind = plan["kind"]
    if kind == "against" and len(measures) < 2 or kind == "together" and (len(measures) < 2 or not places) or kind == "years" and (not measures or not places and not top):
        return None
    return {"kind": kind, "measures": measures[:2] if kind == "against" else measures[:1] if kind == "years" else measures, "places": places, "top": top, "since": since}


# --------------------------------------------------------------------- finding data
def _charts(topic: str) -> list[dict]:
    """Our World in Data's charts about something that cover many countries, are not out of date and are free to reuse."""
    found = request_json("https://ourworldindata.org/api/search?" + urlencode({"q": topic, "type": "charts", "hitsPerPage": 12}))["results"]
    slugs = {c["slug"]: c for c in found if c.get("slug") and "?" not in str(c.get("url", "")) and not re.search(r"\bvs\.?\b", str(c.get("title", "")), re.I)}

    def look(slug: str) -> dict | None:
        try:
            columns = request_json(f"{official.OWID}/{slug}.metadata.json")["columns"]
            column = list(columns.values())[official.main_column(list(columns))]
            newest = int(str(column["timespan"]).rsplit("-", 1)[-1])
            if not _open(column):
                return None
        except (HttpError, OSError, ValueError, KeyError, StopIteration, TypeError):
            return None
        chart = slugs[slug]
        if newest < date.today().year - OLDEST or len(chart.get("availableEntities") or []) < FEWEST_COUNTRIES:
            return None
        return {"slug": slug, "title": chart["title"], "about": str(chart.get("subtitle") or "")[:160], "unit": str(column.get("unit") or ""), "newest": newest, "places": len(chart.get("availableEntities") or [])}

    with ThreadPoolExecutor(6) as pool:
        return [o for o in pool.map(look, list(slugs)[:LOOK_AT + 4]) if o][:LOOK_AT]


def _open(column: dict) -> bool:
    """Does everybody whose work is in this column allow reuse?"""
    address = str(column.get("fullMetadata", ""))
    if not address.startswith("https://api.ourworldindata.org/"):
        return False
    origins = request_json(address).get("origins") or []
    return bool(origins) and all(official.is_open((o.get("license") or {}).get("name")) for o in origins)


@lru_cache(maxsize=1)
def _bank_list() -> list[dict]:
    """Every measure in the World Development Indicators, about 1,500."""
    return request_json(f"{BANK}/indicator?format=json&source=2&per_page=3000", timeout=40)[1]


def _bank(topic: str) -> list[dict]:
    """World Bank measures whose names share the most words with a topic. The plainest names come first."""
    words = {w.removesuffix("s") for w in re.findall(r"[a-z0-9.]{3,}", topic.casefold())} - {"the", "and", "per", "rate", "share", "total", "number", "average", "country", "countrie"}
    out = []
    for i in _bank_list():
        name = i["name"].casefold()
        shared = sum(w in name for w in words)
        if words and shared >= max(1, len(words) / 2):
            out.append((-shared, bool(re.search(r"\b(fe)?male\b|\bages?\b|national estimate|lcu|quintile", name)), len(name), i))
    return [{"slug": f"wb:{i['id']}", "title": i["name"], "about": "World Bank.", "unit": "", "newest": "a year or two ago", "places": 200} for *_, i in sorted(out, key=lambda o: o[:3])[:LOOK_AT]]


def offers(topic: str) -> list[dict]:
    """Open datasets about something, those with last year's numbers first. One of the places may be out of order."""
    out = newest_data.offers(topic)
    for source in (_charts, _bank):
        try:
            out += source(topic)
        except (HttpError, OSError, ValueError, KeyError, TypeError, IndexError) as e:
            print(f"No datasets from {source.__name__}: {e}")
    return out


@lru_cache(maxsize=1)
def _countries() -> dict[str, str]:
    """Real countries by code. The World Bank gives its regions codes too."""
    names = {c["id"]: c["name"] for c in request_json(f"{BANK}/country?format=json&per_page=400", timeout=30)[1] if c["region"]["id"] != "NA"}
    try:  # "South Korea" reads better than "Korea, Rep."
        names |= {code: place for code, place in load("population").places.items() if code in names}
    except (HttpError, OSError, ValueError, KeyError, StopIteration, TypeError):
        pass
    return names


def _load_bank(code: str) -> Table:
    title = next(i["name"] for i in _bank_list() if i["id"] == code)
    names = {**_countries(), "WLD": "World"}
    raw = request_json(f"{BANK}/country/all/indicator/{code}?format=json&per_page=20000&date=1960:{date.today().year - 1}", timeout=60)[1] or []
    rows = [(names[r["countryiso3code"]], "OWID_WRL" if r["countryiso3code"] == "WLD" else r["countryiso3code"], int(r["date"]), float(r["value"])) for r in raw if r["value"] is not None and r["countryiso3code"] in names]
    if not rows:
        raise ValueError("it has no numbers for countries")
    unit = re.search(r"\(([^()]*(?:\([^()]*\))?[^()]*)\)$", title)
    return Table(f"wb:{code}", title, unit[1] if unit else "", "World Bank, World Development Indicators (CC BY 4.0)", rows, f"https://data.worldbank.org/indicator/{code}")


@lru_cache(maxsize=16)
def load(slug: str) -> Table:
    """A dataset's total. Refused when it only has parts, or when whoever made it doesn't allow reuse."""
    if slug.startswith("now:"):
        return Table(slug, **newest_data.load(slug, _countries()))
    if slug.startswith("wb:"):
        return _load_bank(slug[3:])
    columns = request_json(f"{official.OWID}/{slug}.metadata.json")["columns"]
    column = list(columns.values())[official.main_column(list(columns))]
    if not _open(column):
        raise ValueError("its licence is not open")
    header, *rows = csv.reader(io.StringIO(request(f"{official.OWID}/{slug}.csv?csvType=full", max_bytes=20_000_000, timeout=40).decode("utf-8")))
    at = 3 + official.main_column(header[3:])
    # Real countries have three-letter codes. Of the totals, only the world is kept. An unfinished year isn't comparable.
    clean = [(r[0], r[1], int(r[2]), float(r[at])) for r in rows if len(r) > at and r[at] and (len(r[1]) == 3 or r[1] == "OWID_WRL") and r[2].isdigit() and int(r[2]) < date.today().year]
    if not clean:
        raise ValueError("it has no numbers for countries")
    return Table(slug, str(column.get("titleShort") or header[at]), str(column.get("unit") or ""), str(column["citationShort"]).split(" – ")[0] + ", processed by Our World in Data", clean)


def small_countries() -> set[str]:
    try:
        people = load("population")
    except (HttpError, OSError, ValueError, KeyError, StopIteration, TypeError):
        return set()
    return {code for code, years in people.values.items() if years[max(years)] < SMALLEST}


def tables_for(ai, prompt: str, measures: list[str], spare=False) -> tuple[list[Table], str]:
    """The dataset for each measure, chosen by the AI from open ones, and what readers should know about the choice."""
    lists = [offers(m) for m in measures]
    empty = next((m for m, found in zip(measures, lists) if not found), None)
    if empty:
        raise ValueError(f"No open data by country was found for “{empty}”. Try another word for it.")
    refused: set[str] = set()
    for _ in range(3):  # what is wrong with a dataset only shows once it is opened
        lists = [[o for o in found if o["slug"] not in refused] for found in lists]
        shown = [{"measure": m, "datasets": [f"{i}. {o['title']}{f' ({o['unit']})' if o['unit'] else ''}, up to {o['newest']}, {o['places']} places. {o['about']}" for i, o in enumerate(found, 1)]} for m, found in zip(measures, lists)]
        answer = ai.ask_json("creative-choose", CHOOSE, json.dumps({"question": prompt, "last_year": date.today().year - 1, "measures": shown}, ensure_ascii=False), max_tokens=1500, effort="low")
        picks, names = answer.get("picks") or [], answer.get("names") or []
        # A question about three things can still be answered with two of them.
        fits = [i for i, found in enumerate(lists) if i < len(picks) and isinstance(picks[i], int) and 1 <= picks[i] <= len(found)]
        if spare and 2 <= len(fits) < len(measures):
            measures, lists, picks, names = ([v[i] for i in fits if i < len(v)] for v in (measures, lists, picks, names))
        tables = []
        for i, (measure, found) in enumerate(zip(measures, lists)):
            n = picks[i] if i < len(picks) else 0
            if not isinstance(n, int) or isinstance(n, bool) or not 1 <= n <= len(found):
                raise ValueError(f"No open data by country fits “{measure}”. Try another word for it.")
            try:
                table = load(found[n - 1]["slug"])
            except (HttpError, OSError, ValueError, KeyError, StopIteration, TypeError):
                refused.add(found[n - 1]["slug"])
                break
            # load() keeps its tables, so a name given for one question must not stay for the next.
            copy = Table.__new__(Table)
            copy.__dict__.update(table.__dict__)
            middle = sorted(abs(v[max(v)]) for v in table.values.values())[len(table.values) // 2]
            if middle >= 1e6:  # "92.7 million people" instead of 92,719,980
                copy.values = {c: {y: n / 1e6 for y, n in v.items()} for c, v in table.values.items()}
                copy.unit = f"million {table.unit}".strip()
            copy.name = (str(names[i]).strip() if i < len(names) and str(names[i]).strip() else table.title)[:50]
            tables.append(copy)
        if len(tables) == len(measures):
            if len({t.slug for t in tables}) < len(tables):
                raise ValueError("The question compares a measure with itself. Name two different ones.")
            return tables, " ".join(filter(None, [str(answer.get("note") or "").strip()[:240], *(t.note for t in tables)]))
    raise ValueError("The data for this question isn't free to use. Try another measure.")


# ------------------------------------------------------------------------ the maths
def tidy(value: float) -> float:
    """As many digits as a reader needs: 2597, 74.9, 0.72."""
    size = abs(value)
    rounded = round(value) if size >= 100 else round(value, 1 if size >= 10 else 2)
    return int(rounded) if rounded == int(rounded) else rounded


def say(value: float) -> str:
    return f"{tidy(value):,}"


def ranks(values: list[float]) -> list[float]:
    """1 for the smallest. Equal values share the middle of their places."""
    order = sorted(values)
    first, count = {}, {}
    for i, v in enumerate(order):
        first.setdefault(v, i)
        count[v] = count.get(v, 0) + 1
    return [first[v] + (count[v] + 1) / 2 for v in values]


def go_together(a: list[float], b: list[float]) -> float:
    """Spearman's rank correlation, from -1 to 1. A few extreme countries can't bend it."""
    x, y = ranks(a), ranks(b)
    mean = (len(x) + 1) / 2
    top = sum((p - mean) * (q - mean) for p, q in zip(x, y))
    bottom = (sum((p - mean) ** 2 for p in x) * sum((q - mean) ** 2 for q in y)) ** 0.5
    return top / bottom if bottom else 0.0


def _small(name: str) -> str:
    """A name in the middle of a sentence. "GDP" keeps its capitals."""
    return name if name[1:2].isupper() else name[:1].lower() + name[1:]


def finding(r: float, x: str, y: str) -> str:
    if abs(r) < 0.3:
        return f"There is little link: a country's figure for {_small(x)} says almost nothing about its figure for {_small(y)}."
    how = "almost always" if abs(r) >= 0.8 else "usually" if abs(r) >= 0.55 else "somewhat more often than not"
    return f"Countries with a higher figure for {_small(x)} {how} have a {'higher' if r > 0 else 'lower'} one for {_small(y)}."


def _nth(n: int) -> str:
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


def place_in(values: dict[str, float], code: str) -> str:
    """"highest of 155" or "12th lowest of 155", from whichever end is nearer."""
    above, below = sum(v > values[code] for v in values.values()) + 1, sum(v < values[code] for v in values.values()) + 1
    n, end = min((above, "highest"), (below, "lowest"))
    return f"{end if n == 1 else f'{_nth(n)} {end}'} of {len(values)}"


def shared_year(a: Table, b: Table, codes: set[str]) -> int:
    """The newest year that both cover almost as well as they ever do."""
    count = {}
    for code in codes:
        for year in a.values[code].keys() & b.values[code].keys():
            count[year] = count.get(year, 0) + 1
    recent = {y: n for y, n in count.items() if y >= date.today().year - OLDEST}
    if not recent or max(recent.values()) < FEWEST_COUNTRIES:
        raise ValueError(f"“{a.name}” and “{b.name}” have no recent year in common for enough countries.")
    return max(y for y, n in recent.items() if n >= 0.8 * max(recent.values()))


def newest_by(table: Table, code: str, year: int) -> tuple[float, int] | None:
    """A country's number for that year, or its last one from the few years before. Some things aren't measured every year."""
    found = max((y for y in table.values.get(code, {}) if year - PATIENCE <= y <= year), default=None)
    return None if found is None else (table.values[code][found], found)


def _log(values: list[float]) -> bool:
    """Do most countries huddle at one end, as with income? Then each step on the axis is a multiple."""
    order = sorted(values)
    return order[0] > 0 and order[-1] / order[len(order) // 2] > 5 and order[-1] / order[0] > 30


def _wanted(ask: dict, table: Table, usable) -> tuple[list[str], list[str]]:
    """The places asked for that have data, and the names of those that don't."""
    codes, missing = [], []
    for place in ask["places"]:
        code = table.find(place)
        (codes if code in usable else missing).append(code if code in usable else place)
    return codes, missing


def _ends(top: dict, values: dict[str, float], tiny: set[str], most: int) -> dict[str, list[str]]:
    """The countries at the end of a ranking that was asked for, or at both."""
    order = sorted((c for c in values if c not in tiny), key=lambda c: values[c])
    count = min(top["count"], most, len(order) // 2) if top["both"] else top["count"]
    ends = {"Highest": order[::-1][:count], "Lowest": order[:count]}
    return ends if top["both"] else {"Lowest": ends["Lowest"]} if top["lowest"] else {"Highest": ends["Highest"]}


def against(ask: dict, a: Table, b: Table, tiny: set[str]) -> dict:
    """Two measures, one dot for each country, the ones asked about in colour."""
    both = {c for c in a.values.keys() & b.values.keys() if len(c) == 3}
    named, _ = _wanted(ask, a, both)
    codes = {c for c in both if c not in tiny or c in named}
    year = shared_year(a, b, codes)
    seen = {c: (newest_by(a, c, year), newest_by(b, c, year)) for c in codes}
    seen = {c: v for c, v in seen.items() if v[0] and v[1]}
    x, y = ({c: v[i][0] for c, v in seen.items()} for i in (0, 1))
    oldest = min(when for v in seen.values() for _, when in v)
    when = f"all numbers from {year}" if oldest == year else f"numbers from {year}, or a country's newest one since {oldest}"
    chosen, missing = _wanted(ask, a, x)
    if ask["top"]:
        by = y if ask["top"]["by"] == 2 else x
        groups = _ends(ask["top"], by, tiny, 5)
        chosen = [c for codes_in in groups.values() for c in codes_in]
        missing = []
        # Hong Kong lives longest, but if its air isn't measured the reader should know why it isn't there.
        full = b if ask["top"]["by"] == 2 else a
        ahead = [c for c in full.values if len(c) == 3 and c not in tiny and c not in x and year in full.values[c]
                 and any(full.values[c][year] > by[group[-1]] if end == "Highest" else full.values[c][year] < by[group[-1]] for end, group in groups.items())]
    else:
        ahead, groups = [], {}
    r = go_together(list(x.values()), [y[c] for c in x])
    about = _small((b if ask["top"]["by"] == 2 else a).name) if ask["top"] else ""
    groups = {f"{end} {about}": inside for end, inside in groups.items()} if ask["top"] else {"Countries in the question": chosen} if chosen else {}
    group_of = {c: name for name, inside in groups.items() for c in inside}
    extra = [c for c in ("BGD",) if c in x and c not in chosen]
    middle = sorted(x, key=lambda c: x[c])
    # Names go on the first dots that have room, so the ones that matter come first, then the edges of the cloud.
    edges = [middle[0], middle[-1], min(y, key=y.get), max(y, key=y.get)]
    order = list(dict.fromkeys([*chosen, *extra, *edges, *sorted(x, key=lambda c: -abs(x[c] - x[middle[len(middle) // 2]]))]))
    rows = [{"label": a.places[c], "x": tidy(x[c]), "y": tidy(y[c]), **({"series": group_of.get(c, OTHERS)} if chosen else {})} for c in order]
    figure = draw_dots(rows, a.axis, b.axis, list(groups), [a.places[c] for c in [*chosen, *extra]])

    line = lambda c: f"{a.places[c]}: {a.name} {a.say(x[c])} ({place_in(x, c)}), {b.name} {b.say(y[c])} ({place_in(y, c)})."
    mid = lambda t, v: t.say(sorted(v.values())[len(v) // 2])
    found = [f"{len(x)} countries, {when}. {' '.join(f'{t.name} is in {t.unit}.' for t in (a, b) if t.unit)}", finding(r, a.name, b.name), f"Typical values, with half of all countries above and half below: {a.name} {mid(a, x)}, {b.name} {mid(b, y)}.",
             *(f"{name}, number {i}: {line(c)}" if ask["top"] else line(c) for name, inside in groups.items() for i, c in enumerate(inside, 1)), *([f"For comparison, {line(c)}" for c in extra]),
             *(f"Extreme: {line(c)}" for c in dict.fromkeys(edges) if c not in chosen and c not in extra),
             *([f"Left out, because the other number is missing: {', '.join(a.places.get(c) or b.places[c] for c in ahead[:4])}."] if ahead else []),
             *([f"No data for: {', '.join(missing)}."] if missing else [])]
    notes = ["Two things that go together don't show that one causes the other.", *(["Countries with fewer than a million people are left out."] if tiny else [])]
    quote = lambda t, v: f"{year if oldest == year else f'{oldest} to {year}'}, {t.unit or t.title}: " + "; ".join(f"{a.places[c]} {t.say(v[c])}" for c in [*chosen, *extra][:12] or order[:6]) + f". {t.credit}."
    return {"figure": figure, "found": found, "notes": notes, "tables": [a, b], "quotes": [quote(a, x), quote(b, y)], "check_rows": [r for r in rows if r.get("series") != OTHERS][:14] or rows[:14], "plain": [*map(line, chosen), finding(r, a.name, b.name)],
            "title": f"How {_small(a.name)} and {_small(b.name)} go together in {len(x)} countries"}


# Where a name can stand around its dot: field, how the text is set, and its box from the dot, in parts of (its width, its height).
SIDES = (("tag", {"dy": -11}, (-0.5, 0.35)), ("tag_r", {"dx": 9, "align": "left"}, (0.06, -0.5)), ("tag_l", {"dx": -9, "align": "right"}, (-1.06, -0.5)), ("tag_b", {"dy": 13}, (-0.5, -1.35)))
MOST_NAMES = 13


def place_names(spots: list[tuple[str, float, float]], always: set[str]) -> dict[str, str]:
    """Which side each name goes on, without running into others. Names that find no room are left off, unless they must be there.

    spots: name and position, both from 0 to 1, the most important first. Measured for the small card, where room is scarcest."""
    taken, out = [], {}
    dots = [(x, y) for name, x, y in spots if name in always]
    for name, x, y in spots:
        if len(out) >= MOST_NAMES and name not in always:
            continue
        w, h = len(name) * 5.9 / 290, 13 / 150
        best = None
        for field, _, (left, low) in SIDES:
            box = (x + left * w, y + low * h, x + (left + 1) * w, y + (low + 1) * h)
            clash = sum(box[0] < t[2] and t[0] < box[2] and box[1] < t[3] and t[1] < box[3] for t in taken)
            clash += sum(box[0] < dx < box[2] and box[1] < dy < box[3] for dx, dy in dots if (dx, dy) != (x, y))
            clash += 2 * (box[0] < -0.02 or box[2] > 1.04 or box[1] < -0.02 or box[3] > 1.12)
            if best is None or clash < best[0]:
                best = (clash, field, box)
        if best[0] == 0 or name in always:
            out[name] = best[1]
            taken.append(best[2])
    return out


def draw_dots(rows: list[dict], x_title: str, y_title: str, groups: list[str], always: list[str], what="Country") -> dict:
    """rows: the most important first. They are drawn last, so nothing covers them."""
    figure = build_figure("scatter", rows, x_title, y_title)
    spec, spots = figure["chart_spec"], {}
    for axis in ("x", "y"):
        values = [r[axis] for r in rows]
        if _log(values):
            steps = [m * 10**p for p in range(-3, 9) for m in (1, 3) if min(values) <= m * 10**p <= max(values)]
            spec["encoding"][axis] |= {"scale": {"type": "log", "nice": False}, "axis": {"values": steps, "format": "~s"}}
            spec["encoding"][axis]["title"] = f"{spec['encoding'][axis]['title']}, uneven steps"
            values = [math.log(v) for v in values]
        low, wide = min(values), max(values) - min(values) or 1
        spots[axis] = [(v - low) / wide for v in values]
    dots = spec["layer"][0]
    dots["mark"]["tooltip"] = True
    dots.setdefault("encoding", {})["tooltip"] = [{"field": "label", "type": "nominal", "title": what}, *({"field": a, "type": "quantitative", "title": t} for a, t in (("x", x_title), ("y", y_title)))]
    if groups:
        # The countries in question stand out. The rest are the background they are seen against. Best and worst are blue and orange, which colour-blind readers can tell apart.
        dots["encoding"]["color"]["scale"] = {"domain": [*groups, OTHERS], "range": [*(["#1d6fd0", "#c2410c"] if len(groups) == 2 else ["#c2410c"]), "#a9b8c9"]}
        dots["encoding"]["size"] = {"field": "series", "type": "nominal", "scale": {"type": "ordinal", "domain": [*groups, OTHERS], "range": [*[130] * len(groups), 45]}, "legend": None}
    side = place_names([(r["label"], x, y) for r, x, y in zip(rows, spots["x"], spots["y"])], set(always))
    spec["layer"] = [dots, *({"mark": {"type": "text", **look}, "encoding": {"text": {"field": field, "type": "nominal"}}} for field, look, _ in SIDES if field in side.values())]
    figure["data"] = [{**r, **({side[r["label"]]: r["label"]} if r["label"] in side else {})} for r in reversed(rows)]
    return figure


def _thin(years: list[int], most: int) -> list[int]:
    """Fewer years when there are too many to draw, always with the newest."""
    step = -(-len(years) // most)
    return years[::-1][::step][::-1]


def _later(ask: dict, first: int) -> list[str]:
    """Said out loud when the numbers don't go back as far as the question does."""
    return [f"The question starts in {ask['since']}, but the numbers only go back to {first}."] if ask["since"] and first > ask["since"] + 1 else []


def together(ask: dict, tables: list[Table]) -> dict:
    """Several measures in one country over the years."""
    code = next((c for c in (t.find(ask["places"][0]) for t in tables) if c), None)
    if not code or any(code not in t.values for t in tables):
        raise ValueError(f"Not all of these are known for {ask['places'][0]}.")
    place, lines = tables[0].places[code], [t.values[code] for t in tables]
    shared = sorted(set.intersection(*(set(v) for v in lines)))
    shared = [y for y in shared if not ask["since"] or y >= ask["since"]]
    if len(shared) < 6:
        raise ValueError(f"These measures have only {len(shared)} years in common for {place}.")
    first, last = shared[0], shared[-1]
    alike = len({t.unit for t in tables}) == 1 and max(v[last] for v in lines) < 20 * max(min(v[last] for v in lines), 1e-9)
    if not alike and any(v[first] <= 0 or min(v[y] for y in shared) < 0 for v in lines):
        raise ValueError("One of these measures starts at zero, so its growth can't be compared.")
    drawn = _thin(shared, MAX_ROWS // len(tables))
    if first not in drawn:
        drawn.insert(0, first)
    rows = [{"x": str(y), "y": tidy(v[y]) if alike else round(v[y] / v[first] * 100, 1), "series": t.name} for t, v in zip(tables, lines) for y in drawn][:MAX_ROWS]
    check_plausible([r["y"] for r in rows])
    figure = build_figure("line", rows, "Year", tables[0].unit[:80] or "Value" if alike else f"Compared with {first} ({first} = 100)")

    def moved(t, v):
        change = (v[last] / v[first] - 1) * 100 if v[first] else None
        share = "" if change is None or t.unit.startswith("%") else f", {'up' if change >= 0 else 'down'} {say(abs(change))}%"
        return f"{t.name} went from {t.say(v[first])} in {first} to {t.say(v[last])} in {last} ({t.unit or t.title}){share}."
    return {"figure": figure, "found": [f"All of this is about {place}.", *(moved(t, v) for t, v in zip(tables, lines)), *_later(ask, first)], "tables": tables,
            "notes": ["Things that change together don't show that one causes the other.", *([] if alike else [f"Each line starts at 100 in {first}, so measures in different units can be compared."])],
            "quotes": [f"{place}, {t.unit or t.title}: {t.say(v[first])} in {first}, {t.say(v[last])} in {last}. {t.credit}." for t, v in zip(tables, lines)],
            "check_rows": [r for r in rows if r["x"] in (str(first), str(last))], "title": f"How {place} changed from {first} to {last}"}


def years(ask: dict, table: Table, tiny: set[str]) -> dict:
    """One measure in several countries over the years."""
    chosen, missing = _wanted(ask, table, table.values)
    if ask["top"]:
        newest = {c: max(v) for c, v in table.values.items() if len(c) == 3 and c not in tiny}
        year = max(newest.values())
        now = {c: table.values[c][year] for c, y in newest.items() if y == year}
        ends = _ends({**ask["top"], "count": min(ask["top"]["count"], 7)}, now, set(), 4)
        chosen = list(dict.fromkeys([*(c for inside in ends.values() for c in inside), *chosen]))
    chosen = chosen[:8]
    if len(chosen) < 2:
        raise ValueError(f"“{table.name}” is known for fewer than two of these places.")
    shared = sorted(set.intersection(*(set(table.values[c]) for c in chosen)))
    shared = [y for y in shared if not ask["since"] or y >= ask["since"]]
    if len(shared) < 6:
        raise ValueError(f"These places have only {len(shared)} years in common for “{table.name}”.")
    first, last = shared[0], shared[-1]
    drawn = _thin(shared, MAX_ROWS // len(chosen))
    if first not in drawn and (len(drawn) + 1) * len(chosen) <= MAX_ROWS:
        drawn.insert(0, first)
    rows = [{"x": str(y), "y": tidy(table.values[c][y]), "series": table.places[c]} for c in chosen for y in drawn]
    check_plausible([r["y"] for r in rows])
    v = table.values
    order = lambda y: sorted(chosen, key=lambda c: -v[c][y])
    passed = [(p, q) for p in chosen for q in chosen if v[p][first] < v[q][first] and v[p][last] > v[q][last]]

    def since(p, q):
        """The year from which p stayed ahead of q."""
        behind = [y for y in shared if v[p][y] <= v[q][y]]
        return shared[shared.index(behind[-1]) + 1]
    found = [f"{table.name} in {table.unit or table.title}, {first} to {last}.", *(f"{table.places[c]}: {table.say(v[c][first])} in {first}, {table.say(v[c][last])} in {last}." for c in order(last)),
             *(f"{table.places[p]} has been above {table.places[q]} since {since(p, q)}." for p, q in passed[:5]), *_later(ask, first), *([f"No data for: {', '.join(missing)}."] if missing else [])]
    return {"figure": build_figure("line", rows, "Year", table.axis), "found": found, "notes": [], "tables": [table],
            "quotes": [f"{table.unit or table.title}: " + "; ".join(f"{table.places[c]} {table.say(v[c][first])} in {first} and {table.say(v[c][last])} in {last}" for c in order(last)) + f". {table.credit}."],
            "check_rows": [r for r in rows if r["x"] in (str(first), str(last))], "title": f"{table.name} in {table.places[order(last)[0]]} and {len(chosen) - 1} other places, {first} to {last}"}


# ------------------------------------------------------------------------- the story
def answer(ai, prompt: str, ask: dict, check=None) -> dict:
    """The finished story, in the same shape as creative.to_story().

    check(story): whether another look at it finds it sound, and why not. The words get one more try when it doesn't."""
    tables, note = tables_for(ai, prompt, ask["measures"], spare=ask["kind"] == "together")
    tiny = small_countries() if ask["kind"] != "together" else set()
    result = against(ask, *tables, tiny) if ask["kind"] == "against" else together(ask, tables) if ask["kind"] == "together" else years(ask, tables[0], tiny)
    story = story_of(ai, prompt, result, note)
    if check:
        story["checked"] = check(story)
        if not story["checked"][0]:
            better = story_of(ai, prompt, result, note, story["checked"][1])
            better["checked"] = check(better)
            if better["checked"][0]:
                return better
    return story


def story_of(ai, prompt: str, result: dict, note: str, problem: str = "") -> dict:
    credit = " ".join(dict.fromkeys(f"{t.credit}." for t in result["tables"]))
    facts = "\n".join([*result["found"], *result["notes"], *([f"Note: {note}"] if note else []), *(f"{t.name}: {t.title}, {t.unit}. {t.credit}. {t.url}" for t in result["tables"])])
    ending = " ".join([*result["notes"], f"Data: {credit}"])
    title, summary = "", ""
    for _ in range(3):
        words = ai.ask_json("creative-write", WRITE, json.dumps({"question": prompt, "findings": result["found"], "note": note, **({"last_problem": problem} if problem else {})}, ensure_ascii=False), max_tokens=2500)
        title, summary = str(words.get("title") or "").strip().rstrip("."), str(words.get("summary") or "").strip()
        problem = wording_problem(title, summary, result, f"{facts} {ending} {prompt}")
        if not problem:
            break
    else:
        # The figure is right even when the words are not, so plain ones take their place.
        print("Plain words were used, because the AI's were refused:", problem)
        title, summary = result["title"], " ".join(result.get("plain") or result["found"][:4])
    return {"title": title, "summary": f"{summary} {ending}"[:2000], "figure": result["figure"], "excerpt": facts[:12_000], "measure": " and ".join(t.axis for t in result["tables"]), "check_rows": result["check_rows"],
            "sources": [{"url": t.url, "label": t.name, "quote": q[:600]} for t, q in zip(result["tables"], result["quotes"])]}


def wording_problem(title: str, summary: str, result: dict, known: str) -> str:
    if not 8 <= len(title) <= 110 or not 40 <= len(summary) <= 1200:
        return "The title or summary had the wrong length."
    cause = CAUSES.search(f"{title} {summary}")
    if cause and len(result["tables"]) > 1:
        return f"“{cause[0]}” says that one thing causes the other, which this data can't show."
    stray = unsupported_claims(f"{title} {summary}", result["check_rows"], known)
    return f"These numbers are not in the findings: {stray[:8]}." if stray else ""
