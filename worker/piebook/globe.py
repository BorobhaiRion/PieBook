"""Numbers from many parts of the world and many sides of life: people on the move, aid, jobs, prices, food, ages, warming,
software and space, with fresh figures from Asia, Africa, Latin America and Europe. Checked on 1 January 2027.

Left out: Brazil's daily fire counts (no clear open licence), sea ice, Steam and arXiv (robots.txt keeps programs away), and
Taiwan's, India's and Colombia's portals (no answer, or a key is needed).
"""
import csv
import io
import re
import statistics
from collections import Counter, defaultdict
from datetime import date, timedelta
from functools import lru_cache

from . import opendata
from .figure import build_figure
from .http import request, request_json
from .stats import MONTHS, check_fresh, seasons_story, spoken, spoken_date, the


def _csv(url: str, **more) -> list[dict]:
    return list(csv.DictReader(io.StringIO(request(url, **{"timeout": 60, "max_bytes": 20_000_000, **more}).decode("utf-8-sig"))))


def _recent(day: str, today: date, days: int) -> str:
    if (today - date.fromisoformat(day)).days > days:
        raise ValueError(f"the newest number is from {day}")
    return day


def _start(place: str) -> str:
    return the(place)[0].upper() + the(place)[1:]


def _story(topic, title, summary, url, excerpt, chart, rows, label, axis, **more) -> dict:
    return {"topic": topic, "title": title, "summary": summary, "url": url, "excerpt": excerpt, "figure": build_figure(chart, rows, label, axis), **more}


# --------------------------------------------------------- people on the move
# UNHCR, CC BY 4.0: https://www.unhcr.org/terms-use-datasets
UNHCR = "https://www.unhcr.org/refugee-statistics"
UNHCR_CREDIT = "Data: UNHCR Refugee Population Statistics Database, CC BY 4.0."
NAMES = {**opendata.SHORT_NAMES, "United States of America": "United States", "United Kingdom of Great Britain and Northern Ireland": "United Kingdom", "Türkiye": "Turkey", "Czechia": "Czech Republic", "Russian Federation": "Russia"}


def _people(value) -> int:
    return int(value) if str(value).isdigit() else 0


@lru_cache(maxsize=1)
def _refugees() -> tuple[list[tuple[str, str, int]], int]:
    """How many people from each country live as refugees in each other one."""
    for year in (date.today().year, date.today().year - 1):
        rows = request_json(f"https://api.unhcr.org/population/v1/population/?limit=20000&year={year}&coo_all=true&coa_all=true", timeout=60)["items"]
        found = [(NAMES.get(r["coo_name"], r["coo_name"]), NAMES.get(r["coa_name"], r["coa_name"]), _people(r["refugees"])) for r in rows]
        if sum(n for *_, n in found) > 5_000_000:
            return found, year
    raise ValueError("no recent refugee numbers")


def _when(year: int, today: date) -> str:
    """Whole years come out the following June. Until then the numbers are those of 30 June."""
    return f"in mid-{year}" if today < date(year + 1, 6, 1) else f"at the end of {year}"


def refugee_flows(found=None, today=None) -> dict:
    """The largest movements, from where to where."""
    (rows, year), today = found or _refugees(), today or date.today()
    origins = [o for o, _ in Counter({o: sum(n for a, _, n in rows if a == o) for o in {a for a, *_ in rows}}).most_common(9) if o not in ("Unknown", "Stateless", "Various", "-")][:5]
    largest = sorted((r for r in rows if r[0] in origins and r[2]), key=lambda r: -r[2])
    hosts = list(dict.fromkeys(b for _, b, _ in largest))[:9]
    chosen = [r for r in largest if r[1] in hosts and r[2] >= 100_000]
    (a, b, n), when = chosen[0], _when(year, today)
    total = sum(n for *_, n in rows)
    return _story("World", f"{n / 1e6:.2f} million refugees from {the(a)} live in {the(b)}, the largest such group in the world",
                  f"The UN refugee agency counted {total / 1e6:.1f} million refugees under its mandate {when}. The figure follows the largest movements from the five countries that most people fled, where at least 100,000 went to one country. {UNHCR_CREDIT}",
                  f"{UNHCR}?flows={year}{'-06' if 'mid' in when else ''}", f"UNHCR Refugee Population Statistics Database, origins and hosts, {when}.", "flow",
                  [{"x": d, "y": round(v / 1e6, 2), "series": s} for s, d, v in chosen][:30], "Now living in", "Refugees (million)")


def refugee_hosts(found=None, today=None) -> dict:
    """Which countries take in most, on a map."""
    (rows, year), today = found or _refugees(), today or date.today()
    hosts = Counter()
    for _, b, n in rows:
        hosts[b] += n
    top, when = hosts.most_common(40), _when(year, today)
    (a, x), (b, y), (c, z) = top[:3]
    here = hosts.get("Bangladesh", 0)
    return _story("World", f"{_start(a)} shelters {x / 1e6:.1f} million refugees, more than any other country",
                  f"{_start(b)} follows with {y / 1e6:.1f} million and {the(c)} with {z / 1e6:.1f} million. Bangladesh shelters {here / 1e6:.1f} million. The figure shows the 40 countries with most refugees {when}. {UNHCR_CREDIT}",
                  f"{UNHCR}?hosts={year}{'-06' if 'mid' in when else ''}", f"UNHCR Refugee Population Statistics Database, hosts, {when}.", "bubblemap",
                  [{"x": h, "y": round(n / 1e6, 2)} for h, n in top if n >= 5_000], "Country", "Refugees (million)")


ASIA = ("Pakistan", "Iran", "Bangladesh", "Turkey", "India", "Lebanon", "Jordan", "Malaysia", "Thailand", "Iraq", "Yemen", "Indonesia", "China", "Nepal")


def refugees_in_asia(found=None, today=None) -> dict:
    """The Asian countries that shelter most, counted in people."""
    (rows, year), today = found or _refugees(), today or date.today()
    hosts = Counter()
    for _, b, n in rows:
        if b in ASIA:
            hosts[b] += n
    top, when = hosts.most_common(7), _when(year, today)
    (a, x), (b, y) = top[:2]
    here = next((i for i, (c, _) in enumerate(hosts.most_common(), 1) if c == "Bangladesh"), 0)
    return _story("World", f"{_start(a)} shelters {x / 1e6:.1f} million refugees, the most in Asia, ahead of {the(b)} with {y / 1e6:.1f} million",
                  f"Bangladesh is number {here}, with {hosts['Bangladesh'] / 1e6:.1f} million, nearly all of them Rohingya from Myanmar. The figure shows the seven Asian countries with most refugees {when}. Palestinian refugees helped by UNRWA are counted separately. {UNHCR_CREDIT}",
                  f"{UNHCR}?asia={year}{'-06' if 'mid' in when else ''}", f"UNHCR Refugee Population Statistics Database, hosts in Asia, {when}.", "icons",
                  [{"x": c, "y": round(n / 1e6, 2)} for c, n in top], "Country", "Refugees (million)")


def refugee_years(today=None) -> dict:
    """Where refugees came from, year by year."""
    today = today or date.today()
    rows = request_json(f"https://api.unhcr.org/population/v1/population/?limit=20000&yearFrom=2005&yearTo={today.year}&coo_all=true", timeout=60)["items"]
    return refugee_stream([(int(r["year"]), NAMES.get(r["coo_name"], r["coo_name"]), _people(r["refugees"])) for r in rows], today)


def refugee_stream(rows: list[tuple[int, str, int]], today: date) -> dict:
    count = defaultdict(Counter)
    for year, origin, n in rows:
        count[year][origin] += n
    years = [y for y in sorted(count) if sum(count[y].values()) > 5_000_000]
    last, first = years[-1], years[0]
    check_fresh(str(last), today)
    top = [o for o, _ in count[last].most_common(9) if o not in ("Unknown", "Stateless", "Various", "-")][:6]
    grew = max(top, key=lambda o: count[last][o] - count[years[-6]][o])
    total = lambda y: sum(count[y][o] for o in top)
    return _story("World", f"Refugees from {the(grew)} grew most in five years, {f'from {count[years[-6]][grew] / 1e6:.1f}' if count[years[-6]][grew] >= 5e4 else 'from almost none'} to {count[last][grew] / 1e6:.1f} million",
                  f"People from {the(top[0])} are the largest group, at {count[last][top[0]] / 1e6:.1f} million {_when(last, today)}. Together the six countries in the figure had {total(last) / 1e6:.1f} million refugees abroad, against {total(first) / 1e6:.1f} million in {first}. {UNHCR_CREDIT}",
                  f"{UNHCR}?origins={first}-{last}", f"UNHCR Refugee Population Statistics Database, origins, {first} to {last}.", "stream",
                  [{"x": str(y), "y": round(count[y][o] / 1e6, 3), "series": o} for o in top for y in years], "Year", "Refugees (million)")


# ------------------------------------------------------------ humanitarian aid
# OCHA's Financial Tracking Service through HDX, CC BY-IGO
AID = "https://data.humdata.org/dataset/global-requirements-and-funding-data"


def aid_funding() -> dict:
    today, found = date.today(), request_json("https://data.humdata.org/api/3/action/package_show?id=global-requirements-and-funding-data", timeout=30)["result"]
    if "CC BY-IGO" not in found["license_title"]:
        raise ValueError("the licence has changed")
    return aid_story(_csv(next(r["url"] for r in found["resources"] if r["url"].endswith("fts_requirements_funding_global.csv"))), found["last_modified"][:10], today)


def aid_story(rows: list[dict], updated: str, today: date) -> dict:
    """How much of what the UN asked for has been paid, for the largest appeals."""
    _recent(updated, today, 21)
    number = lambda v: float(v) if re.fullmatch(r"\d+(\.\d+)?", v or "") else 0.0
    # In January the new appeals have hardly begun, so the year before tells more.
    year = str(today.year if today.month > 3 else today.year - 1)
    plans = {}
    for r in rows:
        # The first row under the heading only explains the columns.
        name = re.sub(r"\s*(Humanitarian (Needs and )?Response (and Priorities )?Plan|Humanitarian|Response Plan|Flash Appeal|\d{4}).*$", "", r.get("name") or "").strip(" -:")
        # Regional refugee plans keep their own books, so here they look unpaid.
        if r.get("year") == year and name and number(r.get("requirements")) >= 3e8 and number(r.get("funding")) and not re.search(r"regional|refugee", r["name"], re.I):
            plans[name] = max(plans.get(name, (0, 0)), (number(r["requirements"]), number(r.get("funding"))))
    top = sorted(plans, key=lambda n: -plans[n][0])[:9]
    if len(top) < 5:
        raise ValueError("too few appeals")
    share = {n: plans[n][1] / plans[n][0] * 100 for n in top}
    least = min(top, key=lambda n: share[n])
    asked, paid = (sum(plans[n][i] for n in top) for i in (0, 1))
    return _story("World", f"The UN's appeal for {the(least)} has received {share[least]:.0f}% of the money it needs for {year}",
                  f"It asked for {plans[least][0] / 1e9:.1f} billion dollars and got {plans[least][1] / 1e9:.1f} billion. The {len(top)} largest appeals together received {paid / asked * 100:.0f}% of {asked / 1e9:.1f} billion dollars. The figure sets what was needed beside what was paid, as recorded by {spoken_date(updated)}. Data: OCHA Financial Tracking Service, CC BY-IGO.",
                  f"{AID}?year={year}&until={updated}", f"OCHA Financial Tracking Service, appeals of {year}, {updated}.", "dumbbell",
                  [{"x": n, "y": round(plans[n][i] / 1e9, 2), "series": s} for n in top for i, s in ((1, "Received"), (0, "Needed"))], "Appeal", "Billion US dollars")


# ------------------------------------------------------------- jobs and prices
# International Labour Organization, CC BY 4.0: https://www.ilo.org/rights-and-permissions
ILO = "https://rplumber.ilo.org/data/indicator/?format=.csv&type=label"


def _ilo_month(label: str) -> str:
    return label.replace("M", "-")


@lru_cache(maxsize=4)
def _ilo(indicator: str, since: int, extra="") -> list[dict]:
    return _csv(f"https://rplumber.ilo.org/data/indicator/?id={indicator}&timefrom={since}{extra}&format=.csv")


@lru_cache(maxsize=1)
def _places() -> dict[str, str]:
    """Country names by their three-letter codes."""
    from . import compare  # it reads official.py, which reads this file, so not at the top
    return compare._countries()


def inflation_map() -> dict:
    return inflation_story(_ilo("CPI_NCYR_COI_RT_M", date.today().year - 1), _places(), date.today())


def inflation_story(rows: list[dict], names: dict[str, str], today: date) -> dict:
    """Price rises in every country that reported lately. Each has its own newest month."""
    newest = {}
    for r in rows:
        month = _ilo_month(r["time"])
        if r["classif1"] == "COI_COICOP_CP01T12" and r["ref_area"] in names and r["obs_value"] and month > newest.get(r["ref_area"], ("",))[0]:
            newest[r["ref_area"]] = (month, float(r["obs_value"]))
    limit = f"{(today - timedelta(days=135)):%Y-%m}"
    seen = {names[c]: v for c, (m, v) in newest.items() if m >= limit}
    if len(seen) < 60:
        raise ValueError(f"only {len(seen)} countries reported lately")
    order = sorted(seen, key=lambda c: -seen[c])
    falling = sum(v < 0 for v in seen.values())
    middle, last = statistics.median(seen.values()), max(m for m, _ in newest.values())
    here = f" Bangladesh had {seen['Bangladesh']:.1f}%." if "Bangladesh" in seen else ""
    return _story("Economy", f"Prices rise fastest in {the(order[0])}, by {seen[order[0]]:,.0f}% in a year, and fall in {falling} countries" if falling > 1 else f"Prices rise fastest in {the(order[0])}, by {seen[order[0]]:,.0f}% in a year",
                  f"{_start(order[1])} follows with {seen[order[1]]:,.0f}% and {the(order[2])} with {seen[order[2]]:,.0f}%. In half of the {len(seen)} countries, prices rose by less than {middle:.1f}%.{here} Each country's newest month counts, none older than {spoken(limit)}. Data: International Labour Organization, CC BY 4.0.",
                  f"https://ilostat.ilo.org/topics/prices/?month={last}", f"ILO, consumer prices, change in a year, {len(seen)} countries, up to {last}.", "map",
                  [{"x": c, "y": round(seen[c], 1)} for c in order], "Country", "Price rise in a year (%)", newest=int(last[:4]))


def youth_jobs() -> dict:
    return youth_story(_ilo("UNE_DEAP_SEX_AGE_RT_M", date.today().year - 1, "&sex=SEX_T"), _places(), date.today())


def youth_story(rows: list[dict], names: dict[str, str], today: date) -> dict:
    """Young people without work beside everybody else, where the gap is widest."""
    kinds, data = {"AGE_YTHADULT_Y15-24": "Under 25", "AGE_YTHADULT_YGE25": "25 and over"}, defaultdict(dict)
    for r in rows:
        if r["classif1"] in kinds and r["ref_area"] in names and r["obs_value"]:
            data[r["ref_area"]].setdefault(_ilo_month(r["time"]), {})[kinds[r["classif1"]]] = float(r["obs_value"])
    limit, found = f"{(today - timedelta(days=135)):%Y-%m}", {}
    for code, months in data.items():
        full = [m for m, v in months.items() if len(v) == 2 and m >= limit]
        if full:
            found[names[code]] = (max(full), months[max(full)])
    if len(found) < 12:
        raise ValueError("too few countries reported lately")
    rate = lambda c, k: found[c][1][k]
    order = sorted(found, key=lambda c: -rate(c, "Under 25"))
    top, wide = order[0], max(found, key=lambda c: rate(c, "Under 25") / max(rate(c, "25 and over"), 0.5))
    last = max(m for m, _ in found.values())
    return _story("Economy", f"{rate(top, 'Under 25'):.0f}% of young people who want work in {the(top)} have none, the most of {len(found)} countries",
                  f"Among people of 25 and over there it is {rate(top, '25 and over'):.0f}%. The gap between young and old is widest in {the(wide)}, where the young are {rate(wide, 'Under 25') / rate(wide, '25 and over'):.1f} times as likely to be out of work. The figure shows the twelve countries with most young people out of work, each in its newest month, up to {spoken(last)}. Data: International Labour Organization, CC BY 4.0.",
                  f"https://ilostat.ilo.org/topics/unemployment-and-labour-underutilization/?month={last}", f"ILO, monthly unemployment by age, {len(found)} countries, up to {last}.", "dumbbell",
                  [{"x": c, "y": round(rate(c, k), 1), "series": k} for c in order[:12] for k in ("25 and over", "Under 25")], "Country", "Out of work (% of those who want work)", newest=int(last[:4]))


# ------------------------------------------------------------------------ food
# World Food Programme through HDX, CC BY-IGO
MARKETS = {"nigeria": "Nigeria", "pakistan": "Pakistan", "ethiopia": "Ethiopia", "nepal": "Nepal", "kenya": "Kenya", "philippines": "the Philippines", "yemen": "Yemen", "myanmar": "Myanmar", "afghanistan": "Afghanistan",
           "sudan": "Sudan", "sri-lanka": "Sri Lanka", "haiti": "Haiti", "indonesia": "Indonesia", "lebanon": "Lebanon", "ghana": "Ghana", "colombia": "Colombia"}


def _plain(food: str) -> str:
    """"Rice (local)" as "Local rice" and "Meat (chicken, broiler)" as "Chicken meat"."""
    m = re.fullmatch(r"([^(]+?)\s*\(([^,)]+).*\)", food)
    name = f"{m[2]} {m[1].lower()}" if m else food
    return name[0].upper() + name[1:]


def food_prices(place: str):
    def make():
        found = request_json(f"https://data.humdata.org/api/3/action/package_show?id=wfp-food-prices-for-{place}", timeout=30)["result"]
        if "CC BY-IGO" not in found["license_title"]:
            raise ValueError("the licence has changed")
        return food_story(_csv(next(f["url"] for f in found["resources"] if re.search(r"wfp_food_prices_[a-z]{3}\.csv$", f["url"])), max_bytes=60_000_000), place, date.today())
    return make


def food_story(rows: list[dict], place: str, today: date) -> dict:
    """Each food's price against a year earlier, in the same markets."""
    seen = defaultdict(dict)
    for r in rows:
        # Wages, fuel and livestock are in the same file.
        if r["pricetype"] == "Retail" and r["priceflag"] == "actual" and r["category"] != "non-food" and "Livestock" not in r["commodity"] and float(r["price"] or 0) > 0:
            seen[r["date"][:7], r["commodity"], r["unit"]][r["market_id"]] = float(r["price"])
    limit, country = f"{(today - timedelta(days=130)):%Y-%m}", MARKETS[place]
    for month in sorted({m for m, *_ in seen if m >= limit}, reverse=True):
        before, moves = f"{int(month[:4]) - 1}{month[4:]}", {}
        for (when, food, unit), now in seen.items():
            then = seen.get((before, food, unit), {})
            same = now.keys() & then.keys()
            if when == month and len(same) >= 5:
                change = (statistics.median(now[m] / then[m] for m in same) - 1) * 100
                if abs(change) <= 150:  # more than that is nearly always a change in what was counted
                    moves[_plain(food)] = change
        if len(moves) >= 5:
            break
    else:
        raise ValueError("no recent month with enough of the same markets")
    order = sorted(moves, key=lambda f: -moves[f])
    most = max(order, key=lambda f: abs(moves[f]))
    say = lambda f: f"{abs(moves[f]):.0f}% {'higher' if moves[f] >= 0 else 'lower'}"
    return _story("Society", f"The price of {most.lower()} is {say(most)} than a year ago in {country}",
                  f"Of {len(moves)} foods compared in {spoken(month)}, {sum(v > 0 for v in moves.values())} cost more than a year earlier. {order[0]} went furthest up, {say(order[0])}, and {order[-1].lower()} ended {say(order[-1])}. Only markets surveyed in both months count, using the middle change, in local money. Data: World Food Programme, CC BY-IGO.",
                  f"https://data.humdata.org/dataset/wfp-food-prices-for-{place}?month={month}", f"WFP retail food prices, {country}, {month} against a year earlier.", "bar",
                  [{"x": f, "y": round(moves[f], 1)} for f in (order if len(order) <= 12 else [*order[:6], *order[-6:]])], "Food", "Price change in a year (%)")


def harvest(chart: str, food: str):
    """Who grows a crop, as shares of the world's harvest."""
    def make():
        from . import official  # it reads this file
        data, credit = official._owid(chart)
        year = max(d["year"] for d in data)
        check_fresh(year, date.today())
        return harvest_story({d["place"]: d["value"] for d in data if d["year"] == year and len(d["code"]) == 3}, food, year, credit, f"{official.OWID}/{chart}?tab=map&time={year}")
    return make


def harvest_story(tonnes: dict[str, float], food: str, year: str, credit: str, url: str) -> dict:
    total, order = sum(tonnes.values()), sorted(tonnes, key=lambda c: -tonnes[c])
    share = lambda c: tonnes[c] / total * 100
    a, b, top = order[0], order[1], order[:14]
    here = f" Bangladesh grew {share('Bangladesh'):.1f}%, number {order.index('Bangladesh') + 1} in the world." if share("Bangladesh") > 0.3 else ""
    rows = [{"x": c, "y": round(tonnes[c] / 1e6, 1)} for c in top] + [{"x": "All others", "y": round(sum(tonnes[c] for c in order[14:]) / 1e6, 1)}]
    return _story("Society", f"{_start(a)} and {the(b)} grow {share(a) + share(b):.0f}% of the world's {food}",
                  f"{_start(a)} harvested {tonnes[a] / 1e6:,.0f} million tonnes in {year} and {the(b)} {tonnes[b] / 1e6:,.0f} million, of {total / 1e6:,.0f} million in all.{here} Each box is as large as the country's harvest. {credit}",
                  url, f"{food} harvest by country, {year}.", "treemap", [r for r in rows if r["y"] > 0], "Country", f"{food[0].upper()}{food[1:]} harvest (million tonnes)")


# -------------------------------------------------------------- how old we are
AGES = [f"{a:02d}{a + 4:02d}" for a in range(0, 80, 5)] + ["80UP"]
OLD_AND_YOUNG = {"BGD": "Bangladesh", "JPN": "Japan", "NGA": "Nigeria", "IND": "India", "BRA": "Brazil", "ITA": "Italy", "CHN": "China", "PAK": "Pakistan", "KOR": "South Korea", "ETH": "Ethiopia", "SAU": "Saudi Arabia", "UKR": "Ukraine"}


def ages(code: str):
    def make():
        ids = ";".join(f"SP.POP.{a}.{s}{'.5Y'}" for a in AGES for s in ("MA", "FE"))
        res = request_json(f"https://api.worldbank.org/v2/country/{code}/indicator/{ids}?source=2&mrv=2&format=json&per_page=500", timeout=60)
        return ages_story([(r["indicator"]["id"], r["date"], r["value"]) for r in res[1] or [] if r["value"] is not None], code, date.today())
    return make


def ages_story(values: list[tuple[str, str, float]], code: str, today: date) -> dict:
    """Men and women by age."""
    year, place = max(y for _, y, _ in values), OLD_AND_YOUNG[code]
    check_fresh(year, today)
    share = {i: v for i, y, v in values if y == year}
    label = lambda a: "80+" if a == "80UP" else f"{int(a[:2])}–{int(a[2:])}"
    rows = [{"x": label(a), "y": round(share[f"SP.POP.{a}.{s}.5Y"], 1), "series": name} for a in AGES for s, name in (("MA", "Men"), ("FE", "Women"))]
    both = lambda ages: sum(share[f"SP.POP.{a}.{s}.5Y"] for a in ages for s in ("MA", "FE")) / 2
    young, old, largest = both(AGES[:3]), both(AGES[13:]), max(AGES, key=lambda a: both([a]))
    told = f"{young:.0f}% of people in {place} are under 15" if young >= old else f"{old:.0f}% of people in {place} are 65 or older, and only {young:.0f}% are under 15"
    return _story("Society", told, f"The largest group is aged {label(largest)}. {old:.0f}% are 65 or older. " if young >= old else f"The largest group is aged {label(largest)}. ", "", "", "pyramid", rows, "Age", "Share of all men or women (%)") | {
        "summary": f"The largest group is aged {label(largest)}." + (f" {old:.0f}% are 65 or older." if young >= old else "") + f" In the figure, a wide foot means many children, and a wide top many old people. The numbers are UN estimates for {year}. Data: World Bank, CC BY 4.0.",
        "url": f"https://data.worldbank.org/country/{code}?ages={year}", "excerpt": f"World Bank, population by age and sex, {place}, {year}."}


REGIONS = {"EAS": "East Asia & Pacific", "ECS": "Europe & Central Asia", "LCN": "Latin America", "MEA": "Middle East & N. Africa", "NAC": "North America", "SAS": "South Asia", "SSF": "Sub-Saharan Africa"}


def world_growth() -> dict:
    today = date.today()
    res = request_json(f"https://api.worldbank.org/v2/country/{';'.join([*REGIONS, 'WLD'])}/indicator/SP.POP.TOTL?date={today.year - 14}:{today.year}&format=json&per_page=500", timeout=40)
    return growth_story({(r["countryiso3code"], int(r["date"])): float(r["value"]) for r in res[1] if r["value"]}, today)


def growth_story(people: dict[tuple[str, int], float], today: date) -> dict:
    """Where the people were added in ten years."""
    last = max(y for c, y in people if c == "WLD")
    first = last - 10
    check_fresh(str(last), today)
    added = {name: (people[c, last] - people[c, first]) / 1e6 for c, name in REGIONS.items()}
    order, start, end = sorted(added, key=lambda n: -added[n]), people["WLD", first] / 1e6, people["WLD", last] / 1e6
    whole = sum(added.values())
    return _story("World", f"{order[0]} added {added[order[0]]:.0f} million people in ten years, more than any other region",
                  f"The world grew from {start / 1000:.2f} billion people in {first} to {end / 1000:.2f} billion in {last}. {order[0]} brought {added[order[0]] / whole * 100:.0f}% of the growth and {order[1]} {added[order[1]] / whole * 100:.0f}%. The figure adds up what each region gained. Data: World Bank, CC BY 4.0.",
                  f"https://data.worldbank.org/indicator/SP.POP.TOTL?growth={first}-{last}", f"World Bank, population by region, {first} and {last}.", "waterfall",
                  [{"x": str(first), "y": round(start)}, *({"x": n, "y": round(added[n])} for n in order), {"x": str(last), "y": round(start) + sum(round(added[n]) for n in order)}], "Region", "People (million)", newest=last)


# --------------------------------------------------------------- a warmer world
# Copernicus Climate Change Service. Free for any lawful use with credit: https://cds.climate.copernicus.eu/licences/licence-to-use-copernicus-products
PULSE = "https://sites.ecmwf.int/data/climatepulse/data/series/era5_daily_series_"
PULSE_CREDIT = "Data: Copernicus Climate Change Service, ERA5."


def warm_today(sea=False):
    def make():
        raw = request(f"{PULSE}{'sst_60S-60N_ocean' if sea else '2t_global'}.csv", timeout=60).decode("utf-8")
        found = [(m[1], float(m[2])) for line in raw.split("\n") if (m := re.match(r"(\d{4}-\d\d-\d\d),(-?[\d.]+),", line))]
        return day_story(found, sea, date.today(), "PRELIMINARY" in raw.strip().split("\n")[-1])
    return make


def day_story(found: list[tuple[str, float]], sea: bool, today: date, first_estimate=False) -> dict:
    """The newest day against the same date in every earlier year."""
    day, now = found[-1]
    _recent(day, today, 9)
    same = [(d[:4], v) for d, v in found if d[5:] == day[5:]]
    rank, best = 1 + sum(v > now for _, v in same), max(same[:-1], key=lambda s: s[1])
    place = {1: "the warmest", 2: "the second warmest", 3: "the third warmest"}.get(rank, f"number {rank} of the warmest")
    what, date_only = "The world's seas" if sea else "The world", spoken_date(day).rsplit(" ", 1)[0]
    normal = statistics.mean(v for y, v in same if "1991" <= y <= "2020")
    return _story("Climate & disasters", f"{what} averaged {now:.2f}°C on {date_only}, {place} for that date since {same[0][0]}",
                  f"{'The record before was' if rank == 1 else 'The record is'} {best[1]:.2f}°C, in {best[0]}. The average for {date_only} from 1991 to 2020 is {normal:.2f}°C. The figure shows every {date_only} since {same[0][0]}, {'at the surface of the seas outside the polar regions' if sea else 'two metres above land and sea'}."
                  f"{' The newest number is a first estimate.' if first_estimate else ''} {PULSE_CREDIT}",
                  f"https://pulse.climate.copernicus.eu/?{'sea' if sea else 'air'}={day}", f"Copernicus Climate Pulse, {day} and the same date since {same[0][0]}.", "stripes",
                  [{"x": y, "y": round(v, 2)} for y, v in same], "Year", f"{'Sea surface' if sea else 'Air'} temperature on {date_only} (°C)")


SEASONS = ["Bangladesh", "Norway", "Australia", "Egypt", "Brazil", "Japan", "Canada"]


def seasons() -> dict:
    """When the year is warm in seven countries."""
    from . import official  # it reads this file
    chart = "average-monthly-surface-temperature"
    _, rows, credit = official._owid_table(chart)
    return seasons_of({(r[0], r[2]): float(r[3]) for r in rows if r[0] in SEASONS and r[3]}, credit, f"{official.OWID}/{chart}", date.today())


def seasons_of(at: dict[tuple[str, str], float], credit: str, url: str, today: date) -> dict:
    last = max(m for _, m in at)
    check_fresh(last, today)
    year = int(last[:4]) if last.endswith("-12") else int(last[:4]) - 1
    value = lambda place, m: at[place, f"{year}-{m:02d}"]
    peak = {p: max(range(1, 13), key=lambda m: value(p, m)) for p in SEASONS}
    here, swing = peak["Bangladesh"], {p: max(value(p, m) for m in range(1, 13)) - min(value(p, m) for m in range(1, 13)) for p in SEASONS}
    wild = max(SEASONS, key=lambda p: swing[p])
    return _story("Climate & disasters", f"{wild}'s year swings by {swing[wild]:.0f} degrees between warm and cold, Bangladesh's by only {swing['Bangladesh']:.0f}",
                  f"Bangladesh was warmest in {MONTHS[here - 1]} {year}, at {value('Bangladesh', here):.1f}°C on average, and Australia in {MONTHS[peak['Australia'] - 1]}. The numbers compare each country's warmest and coldest month. Each hill shows one country's year, month by month. {credit}",
                  f"{url}?tab=chart&time={year}-01..{year}-12&country={'~'.join(['', 'BGD', 'NOR', 'AUS', 'EGY', 'BRA', 'JPN', 'CAN'])}", f"Average monthly temperature of seven countries, {year}.", "ridges",
                  [{"x": MONTHS[m - 1][:3], "y": round(value(p, m), 1), "series": p} for p in SEASONS for m in range(1, 13)], "Month", "Average temperature (°C)", newest=year)


# -------------------------------------------------------------------- software
def languages() -> dict:
    """GitHub Innovation Graph, public domain (CC0)."""
    return language_story(_csv("https://raw.githubusercontent.com/github/innovationgraph/main/data/languages.csv"), date.today())


def language_story(rows: list[dict], today: date) -> dict:
    """Which programming languages gained places."""
    count = defaultdict(Counter)
    for r in rows:
        # Formats such as HTML and settings files are used by everybody, whatever they program in.
        if r["language_type"] == "programming":
            count[f"{r['year']}-Q{r['quarter']}"][r["language"]] += int(r["num_pushers"])
    quarters = sorted(count)
    last = quarters[-1]
    check_fresh(last[:4], today)
    drawn = quarters[::-1][::4][::-1]  # the same quarter of each year
    top = [name for name, _ in count[last].most_common(8) if all(name in count[q] for q in drawn)][:7]
    if len(drawn) < 3 or len(top) < 5:
        raise ValueError("not enough data")
    place = lambda q, name: sorted(count[q], key=lambda n: -count[q][n]).index(name) + 1
    climber = max(top, key=lambda n: place(drawn[0], n) - place(last, n))
    first, second = top[:2]
    months = ("March", "June", "September", "December")[int(last[-1]) - 1]
    rise = f" {climber} climbed most, from number {place(drawn[0], climber)} in {drawn[0][:4]} to number {place(last, climber)}." if place(drawn[0], climber) > place(last, climber) else ""
    return _story("Science & tech", f"{first} is the most used programming language on GitHub, with {count[last][first] / 1e6:.1f} million people writing it",
                  f"{second} follows with {count[last][second] / 1e6:.1f} million in the quarter ending {months} {last[:4]}.{rise} Someone who uses two languages counts for both, and people count once for each country they work from. Data: GitHub Innovation Graph.",
                  f"https://innovationgraph.github.com/global-metrics/programming-languages?quarter={last}", f"GitHub Innovation Graph, programming languages, {drawn[0]} to {last}.", "rank",
                  [{"x": q[:4], "y": round(count[q][n] / 1e6, 2), "series": n} for n in top for q in drawn], "Year", "People writing it (million)")


def software_holes() -> dict:
    """CISA's catalogue, public domain (CC0)."""
    return holes_story(request_json("https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json", timeout=40)["vulnerabilities"], date.today())


def holes_story(found: list[dict], today: date) -> dict:
    """Whose software attackers broke into."""
    day = _recent(max(v["dateAdded"] for v in found), today, 30)
    since = (today - timedelta(days=365)).isoformat()
    makers = Counter(v["vendorProject"].strip() for v in found if v["dateAdded"] > since)
    total, top = sum(makers.values()), makers.most_common(20)
    (a, x), (b, y) = top[:2]
    return _story("Science & tech", f"Attackers used {x} holes in {a} software within a year, more than in any other maker's",
                  f"{b} follows with {y}. The US cyber security agency listed {total} security holes in the 12 months to {spoken_date(day)} that attackers really used, by {len(makers)} makers. The figure shows the 20 makers with the most. Widely used software is attacked more often, so a high number doesn't mean that it is the least safe. Data: CISA Known Exploited Vulnerabilities, public domain.",
                  f"https://www.cisa.gov/known-exploited-vulnerabilities-catalog?until={day}", f"CISA Known Exploited Vulnerabilities, 12 months to {day}.", "treemap",
                  [{"x": m, "y": n} for m, n in top], "Maker", "Security holes used by attackers")


# ----------------------------------------------------------------------- space
def launches() -> dict:
    """Jonathan McDowell's catalogue, CC BY: https://planet4589.org/space/gcat/"""
    lines = request("https://planet4589.org/space/gcat/tsv/launch/launch.tsv", timeout=70, max_bytes=20_000_000).decode("utf-8", "replace").split("\n")
    head = [h.strip() for h in lines[0].lstrip("#").split("\t")]
    rows = [dict(zip(head, (c.strip() for c in line.split("\t")))) for line in lines[-9000:] if line and not line.startswith("#")]
    return launch_story([r["Launch_Date"] for r in rows if r["LaunchCode"].startswith("O")], date.today())


def launch_story(dates: list[str], today: date) -> dict:
    """Rockets sent into orbit, this year's months beside earlier ones. dates: like "2026 Dec 28 0944:25"."""
    names = [m[:3] for m in MONTHS]
    count = Counter(f"{d[:4]}-{names.index(d[5:8]) + 1:02d}" for d in dates if d[:4].isdigit() and d[5:8] in names)
    # New launches take some days to be listed, so a month counts once a later one has begun in the list.
    newest = max(count)
    points = [(f"{y}-{m:02d}", count[f"{y}-{m:02d}"]) for y in range(int(newest[:4]) - 6, int(newest[:4]) + 1) for m in range(1, 13) if f"{y}-{m:02d}" < newest]
    year = points[-1][0][:4]
    total = lambda y: sum(n for m, n in points if m[:4] == y)
    story = seasons_story(points, name="Rocket launches into orbit", axis="Launches into orbit", digits=0, source="Jonathan McDowell's space catalogue", today=today, years=6, topic="Science & tech",
                          url=f"https://planet4589.org/space/gcat/?month={points[-1][0]}", excerpt=f"GCAT, orbital launch attempts, up to {points[-1][0]}.")
    story["summary"] += f" Up to then, {year} had {total(year)}, after {total(str(int(year) - 1))} in the whole of {int(year) - 1}. Failed launches count too. Data: GCAT by J. McDowell, CC BY."
    return story


# ------------------------------------------------------------ Asia, day by day
def hong_kong() -> dict:
    """Everyone who crosses Hong Kong's border. Free for any use with credit: https://data.gov.hk/en/terms-and-conditions"""
    days = Counter()
    for r in _csv("https://www.immd.gov.hk/opendata/eng/transport/immigration_clearance/statistics_on_daily_passenger_traffic.csv"):
        if r["Arrival / Departure"] == "Departure":
            days["-".join(r["Date"].split("-")[::-1])] += int(r["Hong Kong Residents"])
    return border_story(days, date.today())


def border_story(days: Counter, today: date) -> dict:
    """Trips out of the city by its own residents, a square for each day."""
    last = _recent(max(days), today, 14)
    window = {d: n for d, n in days.items() if d > (date.fromisoformat(last) - timedelta(days=364)).isoformat()}
    if len(window) < 300:
        raise ValueError("too many days are missing")
    top, usual = max(window, key=window.get), statistics.median(window.values())
    return _story("Society", f"{window[top]:,} trips out of Hong Kong in one day: {spoken_date(top)} was its residents' busiest in a year",
                  f"On a middling day residents make {usual:,.0f} such trips, in a city of about 7.5 million. Weekends and public holidays stand out in the figure, which shows the year to {spoken_date(last)}. Most cross the land border to mainland China. Data: Immigration Department, Hong Kong, through DATA.GOV.HK.",
                  f"https://data.gov.hk/en-data/dataset/hk-immd-set5-statistics-daily-passenger-traffic?until={last}", f"Hong Kong Immigration Department, departures of residents, year to {last}.", "calendar",
                  [{"x": d, "y": window[d]} for d in sorted(window)], "Day", "Trips out of the city by residents")


# Malaysia's open data, CC BY 4.0: https://developer.data.gov.my/faq
MALAYSIA = "https://api.data.gov.my/data-catalogue?id="


def blood_donors() -> dict:
    rows = request_json(f"{MALAYSIA}blood_donations&limit=900&filter=all@blood_type&sort=-date", timeout=40)
    return blood_story({r["date"]: int(r["donations"]) for r in rows}, date.today())


def blood_story(days: dict[str, int], today: date) -> dict:
    """Blood given in an average day of each month."""
    last = _recent(max(days), today, 21)
    months = defaultdict(list)
    for d, n in days.items():
        months[d[:7]].append(n)
    whole = opendata.whole_months(sorted((m, statistics.mean(v)) for m, v in months.items() if len(v) >= 27), today)[-12:]
    if len(whole) < 12:
        raise ValueError("not a whole year yet")
    whole.sort(key=lambda p: p[0][5:])
    high, low = max(whole, key=lambda p: p[1]), min(whole, key=lambda p: p[1])
    return _story("Health", f"Malaysians give blood most in {MONTHS[int(high[0][5:]) - 1]}: {high[1]:,.0f} donations a day",
                  f"In {spoken(low[0])} it was {low[1]:,.0f} a day, the fewest of the last 12 whole months. Fasting, holidays and school breaks move the number. The figure shows the daily average of each month. Data: Malaysia's National Blood Centre through data.gov.my, CC BY 4.0.",
                  f"https://data.gov.my/dashboard/blood-donation?until={last[:7]}", f"Blood donations in Malaysia, 12 months to {whole[-1][0]}.", "column",
                  [{"x": MONTHS[int(m[5:]) - 1][:3], "y": round(v)} for m, v in whole], "Month", "Blood donations a day")


def malaysia_fuel() -> dict:
    rows = request_json(f"{MALAYSIA}fuelprice&limit=120&filter=level@series_type&sort=-date", timeout=30)
    return fuel_story(rows, date.today())


def fuel_story(rows: list[dict], today: date) -> dict:
    """What a litre costs, week by week."""
    kinds = {"ron97": "Petrol, RON97", "ron95": "Petrol, RON95", "diesel": "Diesel"}
    weeks = {r["date"]: r for r in rows if all(r.get(k) for k in kinds)}
    last = _recent(max(weeks), today, 16)
    then = min(weeks, key=lambda d: abs((date.fromisoformat(last) - date.fromisoformat(d)).days - 364))
    move = {k: (weeks[last][k] / weeks[then][k] - 1) * 100 for k in kinds}
    most = max(kinds, key=lambda k: abs(move[k]))
    drawn = [d for d in sorted(weeks) if d >= then]
    return _story("Economy", f"{kinds[most]} costs {abs(move[most]):.0f}% {'more' if move[most] >= 0 else 'less'} than a year ago in Malaysia, at {weeks[last][most]:.2f} ringgit a litre",
                  f"Those are market prices in the week of {spoken_date(last)}. Many Malaysians pay less, because the government subsidises some fuel. A litre of RON97 costs {weeks[last]['ron97']:.2f} ringgit. The figure follows the weekly prices for a year. Data: Malaysia's Ministry of Finance through data.gov.my, CC BY 4.0.",
                  f"https://data.gov.my/data-catalogue/fuelprice?week={last}", f"Fuel prices in Malaysia, {then} to {last}.", "line",
                  [{"x": d, "y": weeks[d][k], "series": name} for k, name in kinds.items() for d in drawn], "Week", "Ringgit per litre")


def singapore_cars() -> dict:
    """Free for any use with credit: https://data.gov.sg/open-data-licence"""
    res = request_json("https://data.gov.sg/api/action/datastore_search?resource_id=d_69b3380ad7e51aff3a7dcc84eba52b8a&limit=2500", timeout=40)["result"]["records"]
    return permit_story(res, date.today())


def permit_story(rows: list[dict], today: date) -> dict:
    """What it costs to be allowed to own a car."""
    kinds = {"Category A": "Smaller cars", "Category B": "Larger cars"}
    price = {}
    for r in sorted(rows, key=lambda r: (r["month"], r["bidding_no"])):
        if r["vehicle_class"] in kinds:
            price[r["month"], r["vehicle_class"]] = int(str(r["premium"]).replace(",", ""))
    months = sorted({m for m, _ in price if all((m, k) in price for k in kinds)})
    last = months[-1]
    check_fresh(last, today)
    now, then = price[last, "Category A"], price[months[-13], "Category A"]
    way = f"{abs(now / then - 1) * 100:.0f}% {'more' if now >= then else 'less'} than a year before"
    return _story("Economy", f"The permit to own a small car costs {now:,} Singapore dollars in Singapore, before you buy the car",
                  f"That was the price in the last auction of {spoken(last)}, {way}. For larger cars it was {price[last, 'Category B']:,}. Singapore sells a limited number of ten-year permits to keep its roads clear. The figure shows the last auction of each month. Data: Land Transport Authority, through data.gov.sg.",
                  f"https://data.gov.sg/datasets/d_69b3380ad7e51aff3a7dcc84eba52b8a/view?month={last}", f"COE bidding results, Singapore, up to {last}.", "line",
                  [{"x": m, "y": price[m, k], "series": name} for k, name in kinds.items() for m in months[-120:]], "Month", "Price of a permit (Singapore dollars)")
