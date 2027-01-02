"""Digs: odd, funny and surprising numbers, filed together once a week in their own section. Checked on 3 January 2027.

Every source is open: New York City (no restrictions on use), London Fire Brigade (Open Government Licence v3), Seattle's pet
licences (public domain), the Nobel Prize and openFDA (CC0), The Economist's Big Mac index (CC BY 4.0), Wikimedia page views (CC0),
and US government data from NASA/JPL and the US Geological Survey.

Left out: Statista's and The Pudding's charts, Visual Capitalist, FlowingData, YouGov and Guinness World Records (no changes, or no
reuse), iNaturalist, Open Food Facts and Project Gutenberg (robots.txt), Austin's animal shelter (stopped in May 2025).
"""
import csv
import io
import re
import statistics
import time
from collections import Counter, defaultdict
from datetime import date, timedelta
from urllib.parse import quote, urlencode, urljoin

from .figure import build_figure
from .http import HttpError, request, request_json
from .opendata import read_sheet
from .popular import READS
from .stats import MONTHS, spoken, spoken_date, the

DAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


def _story(title, summary, url, excerpt, chart, rows, label, axis, newest: date) -> dict:
    return {"topic": "Digs", "title": title, "summary": summary, "url": url, "excerpt": excerpt, "newest": newest.year, "figure": build_figure(chart, rows, label, axis)}


def _fresh(newest: date, today: date, days: int) -> None:
    if (today - newest).days > days:
        raise ValueError(f"the newest number is from {newest}")


def last_year(today: date) -> tuple[date, date]:
    """The last twelve whole months: their first day, and the first day after them."""
    end = today.replace(day=1)
    return end.replace(year=end.year - 1), end


def _months(start: date, end: date) -> str:
    return f"{spoken(f'{start:%Y-%m}')} to {spoken(f'{end - timedelta(days=1):%Y-%m}')}"


# ------------------------------------------------------------ New York's calls
# "There are no restrictions on the use of Open Data": https://www.nyc.gov/opendata/get-started/FAQs
NYC = "https://data.cityofnewyork.us"
CALLS = f"{NYC}/Social-Services/311-Service-Requests-from-2020-to-Present/erm2-nwe9"
NYC_CREDIT = "These are calls and reports to the city's 311 service, and one event can bring several. Data: NYC Open Data."


def _city(host: str, dataset: str, **query) -> list[dict]:
    return request_json(f"{host}/resource/{dataset}.json?" + urlencode({f"${k}": v for k, v in query.items()}), timeout=60)


def party_hours() -> dict:
    today = date.today()
    end = today - timedelta(days=today.weekday())  # four whole weeks, Monday to Sunday
    start = end - timedelta(days=28)
    rows = _city(NYC, "erm2-nwe9", select="date_extract_dow(created_date) as d,date_extract_hh(created_date) as h,count(*) as n", group="d,h", limit=200,
                 where=f"created_date >= '{start}' and created_date < '{end}' and complaint_type like 'Noise%' and descriptor = 'Loud Music/Party'")
    return party_story({(int(r["d"]), int(r["h"])): int(r["n"]) for r in rows}, start, end)


def _hour(h: int) -> str:
    return f"{h % 12 or 12} {'am' if h < 12 else 'pm'}"


def party_story(calls: dict[tuple[int, int], int], start: date, end: date) -> dict:
    """When New Yorkers complain about other people's music. The city counts days from Sunday as 0."""
    total = sum(calls.values())
    if total < 2000 or len(calls) < 150:
        raise ValueError("too few complaints")
    day = lambda d: DAYS[(d - 1) % 7]
    (d, h), most = max(calls.items(), key=lambda c: c[1])
    (qd, qh), least = min(((k, calls.get(k, 0)) for k in ((a, b) for a in range(7) for b in range(24))), key=lambda c: c[1])
    last = end - timedelta(days=1)
    night = f"That is the night from {day(d - 1)} to {day(d)}. " if h < 5 else ""
    return _story(f"{most:,} complaints about loud music in four weeks: New York's loudest hour starts on {day(d)} at {_hour(h)}",
                  f"{night}The quietest starts on {day(qd)} at {_hour(qh)}, with {least:,}. New Yorkers reported loud music or a party {total:,} times in the four weeks to {spoken_date(last.isoformat())}. {NYC_CREDIT}",
                  f"{CALLS}?music={last}", f"NYC 311, loud music or party, {start} to {last}, by weekday and hour.", "heatmap",
                  [{"x": _hour(b), "y": calls.get(((a + 1) % 7, b), 0), "series": DAYS[a]} for a in range(7) for b in range(24)], "Hour", "Complaints in four weeks", last)


def _by_month(where: str):
    start, end = last_year(date.today())
    rows = _city(NYC, "erm2-nwe9", select="date_trunc_ym(created_date) as m,count(*) as n", group="m", order="m", where=f"created_date >= '{start}' and created_date < '{end}' and {where}")
    found = {r["m"][:7]: int(r["n"]) for r in rows}
    # A month without any reports is missing from the answer.
    return {f"{start.year + (start.month + i - 1) // 12}-{(start.month + i - 1) % 12 + 1:02d}": 0 for i in range(12)} | found, start, end


def rats() -> dict:
    return season_story(*_by_month("descriptor = 'Rat Sighting'"), "rats", lambda t, top: f"New Yorkers reported {t:,} rat sightings in a year, most often in {top}", "rat sightings")


def ice_cream_trucks() -> dict:
    # The city gave this complaint a new name during 2026. Counting only one of them would invent a peak.
    return season_story(*_by_month("complaint_type = 'Noise' and upper(descriptor) like '%ICE CREAM TRUCK%'"), "ice-cream", lambda t, top: f"New Yorkers complained {t:,} times in a year about the noise of ice cream trucks, most of all in {top}", "complaints about ice cream trucks")


def season_story(months: dict[str, int], start: date, end: date, key: str, title, what: str) -> dict:
    """Twelve months as the petals of a rose."""
    total = sum(months.values())
    if len(months) != 12 or total < 300:
        raise ValueError(f"{len(months)} months, {total} reports")
    top, low = max(months, key=months.get), min(months, key=months.get)
    name = lambda m: MONTHS[int(m[5:]) - 1]
    last = end - timedelta(days=1)
    return _story(title(total, name(top)), f"{name(top)} brought {months[top]:,} {what} and {name(low)} {months[low] or 'none'}. The figure shows the twelve months from {_months(start, end)}. {NYC_CREDIT}",
                  f"{CALLS}?{key}={last:%Y-%m}", f"NYC 311, {what}, {_months(start, end)}.", "rose",
                  [{"x": name(m)[:3], "y": months[m]} for m in sorted(months, key=lambda m: m[5:])], "Month", what[0].upper() + what[1:], last)


PETS = {"Rooster": "Roosters", "Farm Animal": "Farm animals", "Turtle Under 4 Inches Long": "Tiny turtles", "Snake": "Snakes", "Iguana": "Iguanas", "Ferret": "Ferrets", "Monkey": "Monkeys"}


def forbidden_pets() -> dict:
    start, end = last_year(date.today())
    rows = _city(NYC, "erm2-nwe9", select="descriptor,count(*) as n", group="descriptor", where=f"created_date >= '{start}' and created_date < '{end}' and complaint_type = 'Illegal Animal Kept as Pet'")
    return pet_story({r["descriptor"]: int(r["n"]) for r in rows}, start, end)


def pet_story(calls: dict[str, int], start: date, end: date) -> dict:
    named = Counter({PETS.get(k, k): n for k, n in calls.items() if k not in ("Other", "N/A")})
    (a, x), (b, y) = named.most_common(2)
    if len(named) < 3 or x < 30:
        raise ValueError("too few kinds of animal")
    last = end - timedelta(days=1)
    return _story(f"{a} are the forbidden pet that New Yorkers report most: {x:,} times in a year",
                  f"{b} come second with {y:,} reports. The figure shows what people told the city about animals that may not be kept as pets, from {_months(start, end)}. {NYC_CREDIT}",
                  f"{CALLS}?pets={last:%Y-%m}", f"NYC 311, illegal animal kept as pet, {_months(start, end)}.", "bar", [{"x": k, "y": n} for k, n in named.most_common(10)], "Animal", "Reports in a year", last)


# --------------------------------------------------------- London's firefighters
# Open Government Licence v3
RESCUES = "https://data.london.gov.uk/dataset/animal-rescue-incidents-attended-by-lfb"
MANY = {"fox": "foxes", "deer": "deer", "sheep": "sheep", "fish": "fish"}
SAME = {"pigeon": "bird", "budgie": "bird", "kitten": "cat"}


def animal_rescues() -> dict:
    page = request(RESCUES, timeout=40).decode("utf-8", "replace")
    link = re.search(r'(?:https://data\.london\.gov\.uk)?/download/[^"\\ ]+?\.xlsx', page)
    if not link or "Open Government Licence" not in page.replace("\xa0", " "):
        raise ValueError("the file is no longer there, or its licence has changed")
    raw = request(urljoin(RESCUES, link[0]), timeout=60, max_bytes=20_000_000)
    return rescue_story(read_rescues(raw), date.today())


def read_rescues(raw: bytes) -> list[tuple[date, str]]:
    """When, and which animal."""
    head, *rows = read_sheet(raw)
    at = {name: column for column, name in head.items()}
    out = []
    for r in rows:
        when, animal = r.get(at["DateTimeOfCall"], ""), r.get(at["AnimalGroupParent"], "").strip().casefold()
        animal = SAME.get(animal, animal)
        if re.fullmatch(r"\d{5}(\.\d+)?", when):  # Excel counts days from 1900
            out.append((date(1899, 12, 30) + timedelta(days=int(float(when))), animal))
        elif m := re.match(r"(\d\d)/(\d\d)/(\d{4})", when):
            out.append((date(int(m[3]), int(m[2]), int(m[1])), animal))
    return out


def rescue_story(calls: list[tuple[date, str]], today: date) -> dict:
    """What had to be rescued in the newest twelve months."""
    newest = max(d for d, _ in calls)
    _fresh(newest, today, 300)
    # The newest month counts only when its last day is there.
    start, end = last_year(newest + timedelta(days=1))
    year = Counter(a for d, a in calls if start <= d < end)
    total = sum(year.values())
    plain = Counter({a: n for a, n in year.items() if not a.startswith("unknown") and a})
    (a, x), (b, y), (c, z) = plain.most_common(3)
    if total < 300 or len(plain) < 8:
        raise ValueError("too few rescues")
    many = lambda k: MANY.get(k, f"{k}s")
    shown = plain.most_common(10)
    rest = total - sum(n for _, n in shown)
    last = end - timedelta(days=1)
    return _story(f"London's firefighters were called out to help {x:,} {many(a)} in a year, one every {24 * 365 / x:.0f} hours",
                  f"They were also called to {y:,} {many(b)} and {z:,} {many(c)}. In all there were {total:,} animal rescues from {_months(start, end)}. A call can be for more than one animal. Contains data from London Fire Brigade, Open Government Licence v3.0.",
                  f"{RESCUES}?until={last:%Y-%m}", f"London Fire Brigade, animal rescues, {_months(start, end)}.", "treemap",
                  [{"x": many(k)[0].upper() + many(k)[1:], "y": n} for k, n in shown] + [{"x": "All others", "y": rest}] * (rest > 0), "Animal", "Rescues in a year", last)


# ------------------------------------------------------------------- pet names
SEATTLE = "https://data.seattle.gov"  # the dataset is marked as public domain


def pet_names() -> dict:
    rows = _city(SEATTLE, "jguv-t9rb", select="animal_s_name as name,species,count(*) as n,max(license_issue_date) as newest", group="animal_s_name,species", limit=50_000)
    return name_story([(r.get("name", ""), r.get("species", ""), int(r["n"]), r.get("newest", "")[:10]) for r in rows], date.today())


def name_story(rows: list[tuple[str, str, int, str]], today: date) -> dict:
    """The favourite names of dogs beside those of cats, as shares, because there are more dogs."""
    newest = date.fromisoformat(max(r[3] for r in rows))
    _fresh(newest, today, 270)
    count = {"Dog": Counter(), "Cat": Counter()}
    for name, species, n, _ in rows:
        if species in count and re.search(r"[A-Za-z]{2}", name) and not re.fullmatch(r"unknown|none|n/?a|no name", name, re.I):
            count[species][name.strip().title()] += n
    total = {s: sum(c.values()) for s, c in count.items()}
    if min(total.values()) < 3000:
        raise ValueError("too few pets")
    dog, cat = (count[s].most_common(1)[0][0] for s in ("Dog", "Cat"))
    share = lambda s, n: count[s][n] / total[s] * 1000
    names = sorted({n for s in count for n, _ in count[s].most_common(6)}, key=lambda n: -max(share(s, n) for s in count))[:10]
    title = f"{dog} is the favourite name for both dogs and cats in Seattle" if dog == cat else f"Seattle's dogs are most often called {dog}, and its cats {cat}"
    return _story(title, f"Of every 1,000 licensed dogs, {share('Dog', dog):.0f} are called {dog}. Of every 1,000 cats, {share('Cat', cat):.0f} are called {cat}. The city has names for {total['Dog']:,} dogs and {total['Cat']:,} cats, "
                  f"up to {spoken(f'{newest:%Y-%m}')}. Only pets with a licence count. Data: City of Seattle, public domain.",
                  f"{SEATTLE}/City-Administration/Seattle-Pet-Licenses/jguv-t9rb?names={newest:%Y}-{(newest.month - 1) // 3 + 1}", f"Seattle pet licences, names by species, up to {newest}.", "dumbbell",
                  [{"x": n, "y": round(share(s, n), 1), "series": f"{s}s"} for n in names for s in ("Dog", "Cat")], "Name", "Of every 1,000 licensed pets", newest)


# -------------------------------------------------------------- what we look up
# Wikimedia page views, CC0. Only readers' own visits, without known robots.
MOODS = {"Monday": "Monday", "Hangover": "Hangover", "Insomnia": "Insomnia", "Headache": "Headache", "Procrastination": "Procrastination", "Divorce": "Divorce", "Pizza": "Pizza", "Coffee": "Coffee"}


PAUSE = 7


def _views(wiki: str, article: str, step: str, start: date, last: date) -> list[dict]:
    address = f"{READS}/per-article/{wiki}.wikipedia/all-access/user/{quote(article, safe='')}/{step}/{start:%Y%m%d}00/{last:%Y%m%d}00"
    for wait in (60, 60, None):  # one at a time and slowly, because Wikimedia allows about ten questions a minute
        try:
            items = request_json(address, timeout=30)["items"]
            time.sleep(PAUSE)
            return items
        except HttpError as e:
            if e.status != 429 or wait is None:
                raise
            time.sleep(wait)


def weekday_moods() -> dict:
    _, end = last_year(date.today())
    start, last = end - timedelta(days=364), end - timedelta(days=1)  # 52 of each weekday
    found = [_views("en", a, "daily", start, last) for a in MOODS]
    return mood_story({a: [(date(int(i["timestamp"][:4]), int(i["timestamp"][4:6]), int(i["timestamp"][6:8])), i["views"]) for i in items] for a, items in zip(MOODS, found)}, last)


def mood_story(views: dict[str, list[tuple[date, int]]], last: date) -> dict:
    """On which weekday each subject is read about more than usual. The middle day counts, so that one busy day can't decide."""
    score = {}
    for article, days in views.items():
        by = defaultdict(list)
        for when, n in days:
            by[when.weekday()].append(n)
        if len(by) < 7 or min(map(len, by.values())) < 45:
            raise ValueError(f"days are missing for {article}")
        middle = [statistics.median(by[d]) for d in range(7)]
        average = sum(middle) / 7
        score[article] = [round(m / average * 100) for m in middle]
    top = lambda a: max(range(7), key=lambda d: score[a][d])
    day = top("Hangover")
    if score["Hangover"][day] < 115:
        raise ValueError("no weekday stands out")
    return _story(f"Wikipedia's page about hangovers is read most on {DAYS[day]}s, {score['Hangover'][day] - 100}% more than on an average day",
                  f"The page about Monday is busiest on {DAYS[top('Monday')]}s, at {score['Monday'][top('Monday')] / 100:.1f} times its average. The figure compares each page with its own average, which is 100, over the 52 weeks to {spoken_date(last.isoformat())}. "
                  "It covers English Wikipedia, without known robots. Data: Wikimedia page views, public domain.",
                  f"https://pageviews.wmcloud.org/?project=en.wikipedia.org&pages={'|'.join(MOODS)}&weekdays={last:%Y-%m}", f"Wikimedia page views of English Wikipedia by weekday, 52 weeks to {last}.", "heatmap",
                  [{"x": DAYS[d], "y": score[a][d], "series": a} for a in score for d in range(7)], "Weekday", "Readers (the page's average = 100)", last)


# Each language's page about the house cat and the dog. More than 13 bars would squeeze their names together.
CAT_DOG = {"English": ("en", "Cat", "Dog"), "German": ("de", "Hauskatze", "Haushund"), "French": ("fr", "Chat", "Chien"), "Russian": ("ru", "Кошка", "Собака"), "Japanese": ("ja", "ネコ", "イヌ"),
           "Turkish": ("tr", "Kedi", "Köpek"), "Arabic": ("ar", "قط", "كلب"), "Indonesian": ("id", "Kucing", "Anjing"), "Bangla": ("bn", "বিড়াল", "কুকুর"), "Hindi": ("hi", "बिल्ली", "कुत्ता"),
           "Italian": ("it", "Felis_silvestris_catus", "Canis_lupus_familiaris"), "Portuguese": ("pt", "Gato", "Cão"), "Chinese": ("zh", "猫", "犬")}


def cats_or_dogs() -> dict:
    start, end = last_year(date.today())

    def read(language):
        wiki, *pages = CAT_DOG[language]
        try:
            # A page's middle month. In 2026 one burst of visits gave the Hindi page about dogs more than half of its year.
            return [round(statistics.median(i["views"] for i in _views(wiki, p, "monthly", start, end - timedelta(days=1)))) for p in pages]
        except HttpError as e:
            if e.status != 404:  # one renamed page must not stop the rest
                raise
    found = {language: read(language) for language in CAT_DOG}
    return cat_dog_story({k: tuple(v) for k, v in found.items() if v}, start, end)


def cat_dog_story(views: dict[str, tuple[int, int]], start: date, end: date) -> dict:
    # A page with hardly any visits was probably renamed. Ten to one is no matter of taste either.
    seen = {k: c / (c + d) * 100 for k, (c, d) in views.items() if min(c, d) >= 300 and 0.1 < c / d < 10}
    if len(seen) < 8:
        raise ValueError("too few languages")
    cats = sorted(seen, key=lambda k: -seen[k])
    won = sum(v > 50 for v in seen.values())
    last_line = f"{cats[-1]} readers like {'dogs best' if seen[cats[-1]] < 50 else 'cats least'}: cats get {seen[cats[-1]]:.0f} of 100."
    if "Bangla" in seen and "Bangla" not in (cats[0], cats[-1]):
        last_line += f" In Bangla they get {seen['Bangla']:.0f}."
    side, n = ("cats", won) if won * 2 >= len(seen) else ("dogs", len(seen) - won)
    last = end - timedelta(days=1)
    return _story(f"Cats or dogs? Wikipedia readers look up {side} more in {n} of {len(seen)} languages",
                  f"Cats win most clearly in {cats[0]}, with {seen[cats[0]]:.0f} of every 100 visits to the two pages. {last_line} "
                  f"The figure compares a typical month for each page, from {_months(start, end)}, without known robots. Data: Wikimedia page views, public domain.",
                  f"https://pageviews.wmcloud.org/?project=en.wikipedia.org&pages=Cat|Dog&languages={last:%Y-%m}", f"Wikimedia page views of the pages about cats and dogs in {len(seen)} languages, {_months(start, end)}.", "bar",
                  [{"x": k, "y": round(seen[k], 1)} for k in cats], "Language", "Cats' share of visits to the two pages (%)", last)


# --------------------------------------------------------------------- burgers
# CC BY 4.0: https://github.com/TheEconomist/big-mac-data
BURGERS = "https://raw.githubusercontent.com/TheEconomist/big-mac-data/master/output-data/big-mac-raw-index.csv"


def big_mac() -> dict:
    return burger_story(list(csv.DictReader(io.StringIO(request(BURGERS).decode("utf-8-sig")))), date.today())


def burger_story(rows: list[dict], today: date) -> dict:
    newest = date.fromisoformat(max(r["date"] for r in rows))
    _fresh(newest, today, 270)
    price = {r["name"]: float(r["dollar_price"]) for r in rows if r["date"] == newest.isoformat()}
    order = sorted(price, key=lambda c: -price[c])
    if len(order) < 30 or price[order[0]] > 20 or price[order[-1]] < 0.5:
        raise ValueError("the prices do not add up")
    dear, cheap, home = order[0], order[-1], price["United States"]
    shown = [*order[:6], *(["United States"] if "United States" in order[6:-6] else []), *order[-6:]]
    return _story(f"One Big Mac in {the(dear)} costs as much as {price[dear] / price[cheap]:.1f} in {the(cheap)}",
                  f"It is {price[dear]:.2f} dollars in {the(dear)}, {price[cheap]:.2f} in {the(cheap)} and {home:.2f} in the United States. The Economist compares the same burger everywhere to see which currencies are cheap. "
                  f"The figure shows the six dearest and six cheapest of {len(order)} places in {spoken(f'{newest:%Y-%m}')}, at market exchange rates. Data: The Economist, Big Mac index, CC BY 4.0.",
                  f"https://www.economist.com/big-mac-index?survey={newest}", f"The Economist, Big Mac index, {len(order)} places, {newest}.", "bar",
                  [{"x": c, "y": round(price[c], 2)} for c in shown], "Country", "Price of a Big Mac (US dollars)", newest)


# ------------------------------------------------------------------ big numbers
def fireballs() -> dict:
    """NASA/JPL, US government data."""
    start, end = last_year(date.today())
    found = request_json(f"https://ssd-api.jpl.nasa.gov/fireball.api?date-min={start}&date-max={end - timedelta(days=1)}", timeout=30)
    at = {name: i for i, name in enumerate(found["fields"])}
    return fireball_story([(r[at["date"]][:10], float(r[at["impact-e"]]) * 1000) for r in found["data"] if r[at["impact-e"]]], start, end)


def fireball_story(seen: list[tuple[str, float]], start: date, end: date) -> dict:
    """Space rocks that blew up in the air, by their force. Of two on one day, the stronger counts for the figure."""
    strongest = {}
    for day, force in sorted(seen, key=lambda f: -f[1]):
        strongest.setdefault(day, force)
    top = list(strongest.items())
    if len(top) < 10:
        raise ValueError("too few fireballs")
    (day, force), (_, second) = top[:2]
    last = end - timedelta(days=1)
    size = lambda n: f"{float(f'{n:.2g}'):,.0f}"
    return _story(f"A space rock blew up in the sky on {spoken_date(day)} with the force of {size(force)} tonnes of TNT",
                  f"It was the strongest of {len(seen)} fireballs that US government sensors reported from {_months(start, end)}. The next one reached {size(second)} tonnes. Most burst high up, far from anyone. The figure shows the ten strongest. Data: NASA/JPL, Center for Near Earth Object Studies.",
                  f"https://cneos.jpl.nasa.gov/fireballs/?until={last:%Y-%m}", f"NASA/JPL fireball data, {_months(start, end)}.", "bar", [{"x": spoken_date(d), "y": float(f"{n:.2g}")} for d, n in top[:10]], "Day", "Force (tonnes of TNT)", last)


SIZES = {"Below 1": (-5, 0.99), "1 to 2": (1, 1.99), "2 to 3": (2, 2.99), "3 to 4": (3, 3.99), "4 to 5": (4, 4.99), "5 to 6": (5, 5.99), "6 and over": (6, 10)}


def tremors() -> dict:
    today = date.today()
    end = today - timedelta(days=today.weekday())
    start = end - timedelta(days=7)
    count = lambda r: int(request(f"https://earthquake.usgs.gov/fdsnws/event/1/count?eventtype=earthquake&starttime={start}&endtime={end}&minmagnitude={r[0]}&maxmagnitude={r[1]}", timeout=30))
    return tremor_story({name: count(r) for name, r in SIZES.items()}, int(request(f"https://earthquake.usgs.gov/fdsnws/event/1/count?eventtype=earthquake&starttime={start}&endtime={end}&minmagnitude=6.5", timeout=30)), end)


def tremor_story(count: dict[str, int], terrible: int, end: date) -> dict:
    """One week's earthquakes, tiny ones included."""
    if terrible:
        raise ValueError("a strong earthquake is no fun fact")
    total, felt = sum(count.values()), count["5 to 6"] + count["6 and over"]
    if total < 500:
        raise ValueError("too few earthquakes")
    last = end - timedelta(days=1)
    return _story(f"The ground shook {total:,} times in a week, and {felt} of those earthquakes reached magnitude 5",
                  f"That is how many earthquakes the US Geological Survey recorded in the week to {spoken_date(last.isoformat())}, one every {7 * 24 * 60 / total:.0f} minutes. Nobody feels most of them. The smallest are mainly recorded in and around the United States, where there are most instruments, so the real number is far higher. Data: US Geological Survey, public domain.",
                  f"https://earthquake.usgs.gov/earthquakes/search/?week={last}", f"USGS earthquake catalogue, all magnitudes, week to {last}.", "bar", [{"x": k, "y": n} for k, n in count.items() if n], "Magnitude", "Earthquakes in a week", last)


# ----------------------------------------------------------------- Nobel Prizes
# CC0: https://www.nobelprize.org/about/terms-of-use-for-api-nobelprize-org-and-data-nobelprize-org/
def nobel_ages() -> dict:
    found = request_json("https://api.nobelprize.org/2.1/laureates?limit=1500", timeout=60, max_bytes=20_000_000)["laureates"]
    return nobel_story([(int(p["awardYear"]), int(w["birth"]["date"][:4]), w["knownName"]["en"]) for w in found if w.get("birth", {}).get("date") for p in w["nobelPrizes"]], date.today())


def nobel_story(prizes: list[tuple[int, int, str]], today: date) -> dict:
    """How old winners are, by the decade of their prize."""
    year = max(y for y, *_ in prizes)
    if len(prizes) < 900 or today.year - year > 1:
        raise ValueError("prizes are missing")
    ages = defaultdict(list)
    for y, born, _ in prizes:
        ages[y // 10 * 10].append(y - born)
    mean = {d: sum(a) / len(a) for d, a in sorted(ages.items())}
    first, last = min(mean), max(mean)
    y1, b1, young = max(prizes, key=lambda p: p[1] - p[0])
    y2, b2, old = min(prizes, key=lambda p: p[1] - p[0])
    return _story(f"Nobel Prize winners are {mean[last]:.0f} years old on average in this decade, against {mean[first]:.0f} in the 1900s",
                  f"The youngest was {young}, who turned {y1 - b1} in {y1}, and the oldest {old}, who turned {y2 - b2} in {y2}. The figure shows the average age in each decade, up to the prizes of {year}, counting the birthday in the year of the prize. Data: The Nobel Prize, CC0.",
                  f"https://www.nobelprize.org/prizes/facts/?ages={year}", f"Nobel Prize API, {len(prizes)} prizes to people, 1901 to {year}.", "column",
                  [{"x": f"{d}s", "y": round(m, 1)} for d, m in mean.items()], "Decade of the prize", "Average age (years)", date(year, 12, 31))


# --------------------------------------------------------------- food called back
# CC0: https://open.fda.gov/license/
REASONS = {"Milk not on the label": r"milk|dairy|whey|casein", "Listeria": r"listeria", "Salmonella": r"salmonella", "Metal": r"metal", "Plastic": r"plastic", "Glass": r"\bglass", "Wheat not on the label": r"wheat", "Soy not on the label": r"\bsoy", "Eggs not on the label": r"\beggs?\b",
           "Peanuts not on the label": r"peanut", "Nuts not on the label": r"almond|cashew|walnut|pecan|pistachio|hazelnut|tree nut", "Sesame not on the label": r"sesame", "Lead": r"levels? of lead|lead (?:content|levels?|contamination|poisoning)", "Wood": r"\bwood"}


def food_recalls() -> dict:
    _, end = last_year(date.today())
    start = (end - timedelta(days=170)).replace(day=1)  # six whole months
    found = request_json(f"https://api.fda.gov/food/enforcement.json?search=report_date:[{start:%Y%m%d}+TO+{end - timedelta(days=1):%Y%m%d}]&limit=1000", timeout=60, max_bytes=20_000_000)
    if found["meta"]["results"]["total"] > 1000:
        raise ValueError("more recalls than one answer holds")
    return recall_story(found["results"], start, end)


def recall_story(recalls: list[dict], start: date, end: date) -> dict:
    """Why food is called back. One event can cover many products, and have more than one reason."""
    events = defaultdict(str)
    for r in recalls:
        events[r["event_id"]] += f" {r['reason_for_recall']}"
    # An allergen counts only when the label left it out.
    hidden = lambda text: re.search(r"undeclared|not declared|does not declare|not listed|label|allergen", text, re.I)
    why = Counter(name for text in events.values() for name, words in REASONS.items() if re.search(words, text, re.I) and ("label" not in name or hidden(text)))
    top = why.most_common(9)
    if len(events) < 50 or len(top) < 6:
        raise ValueError("too few recalls")
    (a, x), (b, y) = top[:2]
    last = end - timedelta(days=1)
    say = lambda k: k[0].lower() + k[1:] if "label" in k else k if k in ("Listeria", "Salmonella") else f"bits of {k.lower()}" if k in ("Metal", "Plastic", "Glass", "Wood") else k.lower()
    return _story(f"Why food is called back in the US: {say(a)} comes first, in {x} of {len(events)} recalls",
                  f"{say(b)[0].upper() + say(b)[1:]} follows with {y}. The US Food and Drug Administration reported these recalls from {_months(start, end)}. The figure shows the {len(top)} most common reasons that PieBook found in its texts. One recall can have several. Meat is checked by another agency. Data: openFDA, CC0.",
                  f"https://open.fda.gov/apis/food/enforcement/?until={last:%Y-%m}", f"openFDA food recall reports, {len(events)} recalls, {_months(start, end)}.", "bar", [{"x": k, "y": n} for k, n in top], "Reason", "Recalls in six months", last)


# (Provider, story). Different subjects follow each other. Most have new numbers every month, some every week, half year or year.
# A story that was filed before is skipped, because its address is the same until there are new numbers.
ALL = [("London Fire Brigade", animal_rescues), ("Wikimedia", weekday_moods), ("The Economist", big_mac), ("NASA/JPL", fireballs), ("NYC Open Data", party_hours),
       ("Wikimedia", cats_or_dogs), ("NYC Open Data", rats), ("The Nobel Prize", nobel_ages), ("City of Seattle", pet_names), ("openFDA", food_recalls),
       ("NYC Open Data", forbidden_pets), ("US Geological Survey", tremors), ("NYC Open Data", ice_cream_trucks)]
PER_WEEK = 5


def this_week(today: date) -> list[tuple[str, object]]:
    """All of them, beginning five further on each week."""
    n = today.toordinal() // 7 * PER_WEEK % len(ALL)
    return ALL[n:] + ALL[:n]
