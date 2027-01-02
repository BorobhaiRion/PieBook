"""More openly licensed numbers: prices, debt, conflict, refugees, AI, developers and polls. No keys needed.

Checked on 23 December 2026. Left out because their robots.txt keeps programs away from the files:
NOAA's CO2 table, NASA's temperature table and the US Bureau of Labor Statistics.
"""
import csv
import io
import re
import statistics
import zipfile
from collections import Counter, defaultdict
from datetime import date
from functools import cache
from xml.etree import ElementTree

from .figure import build_figure
from .http import request, request_json
from .stats import check_fresh, parts_story, ranking_story, seasons_story, spoken, the, trend_story


def _table(raw: bytes) -> list[dict]:
    return list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))


def _starts(place: str) -> str:
    """The place as the first words of a sentence: "The United States"."""
    return the(place)[0].upper() + the(place)[1:]


def whole_months(points: list[tuple[str, float]], today: date) -> list[tuple[str, float]]:
    """Leaves out the month that is still running."""
    return [p for p in points if p[0] < f"{today:%Y-%m}"]


# ------------------------------------------------- World Bank commodity prices
# CC BY 4.0: https://www.worldbank.org/ext/en/legal/terms-conditions/datasets
COMMODITIES = "https://www.worldbank.org/en/research/commodity-markets"
SHEET = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def read_sheet(raw: bytes, name="") -> list[dict[str, str]]:
    """One sheet of an Excel file, the first unless named, each row as {column letters: text}."""
    book = zipfile.ZipFile(io.BytesIO(raw))
    names = [s.get("name") for s in ElementTree.fromstring(book.read("xl/workbook.xml")).iter(f"{SHEET}sheet")]
    shared = ["".join(t.text or "" for t in s.iter(f"{SHEET}t")) for s in ElementTree.fromstring(book.read("xl/sharedStrings.xml"))]
    rows = []
    for row in ElementTree.fromstring(book.read(f"xl/worksheets/sheet{names.index(name or names[0]) + 1}.xml")).iter(f"{SHEET}row"):
        cells = {}
        for cell in row:
            value = cell.find(f"{SHEET}v")
            if value is not None:
                cells[re.sub(r"\d", "", cell.get("r"))] = shared[int(value.text)] if cell.get("t") == "s" else value.text
        rows.append(cells)
    return rows


def price_series(rows: list[dict[str, str]], column: str, unit: str) -> list[tuple[str, float]]:
    """A commodity's monthly prices. Its unit must be the expected one, or the numbers would mean something else."""
    head = next(i for i, r in enumerate(rows) if column in (v.strip() for v in r.values()))
    at = next(c for c, v in rows[head].items() if v.strip() == column)
    if rows[head + 1].get(at, "").strip() != unit:
        raise ValueError(f"{column} is no longer in {unit}")
    points = []
    for r in rows[head + 2:]:
        month = re.fullmatch(r"(\d{4})M(\d\d)", r.get("A", ""))
        try:
            points.append((f"{month[1]}-{month[2]}", float(r[at])))
        except (TypeError, KeyError, ValueError):  # not a month, or "…" for a missing price
            continue
    return points


@cache
def _prices() -> list[dict[str, str]]:
    # The file's address changes every year, so read it from the page.
    link = re.search(r'https://thedocs\.worldbank\.org/[^"]+CMO-Historical-Data-Monthly\.xlsx', request(COMMODITIES).decode("utf-8"))
    if not link:
        raise ValueError("the price file is no longer linked")
    return read_sheet(request(link[0], timeout=40), "Monthly Prices")


def commodity(column, code, name, axis, unit, digits):
    def make():
        points = price_series(_prices(), column, code)[-120:]
        return trend_story(points, name=name, axis=axis, unit=unit, digits=digits, topic="Economy", source="the World Bank",
                           url=f"{COMMODITIES}?price={re.sub('[^a-z]+', '-', column.lower()).strip('-')}&month={points[-1][0]}",
                           excerpt=f"World Bank Commodity Price Data (The Pink Sheet), {column}, monthly average.",
                           credit="Prices are monthly averages, not adjusted for inflation. Data: World Bank Commodity Price Data, CC BY 4.0.")
    return make


# ---------------------------------------------------------------- US Treasury
# Free "without restriction", commercial use too: https://fiscaldata.treasury.gov/api-documentation/
def us_debt():
    today = date.today()
    res = request_json("https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/debt_to_penny"
                       f"?fields=record_date,tot_pub_debt_out_amt&filter=record_date:gte:{today.year - 10}-01-01&sort=record_date&page%5Bsize%5D=5000", timeout=40)
    # Later days replace earlier ones, which leaves each month's last working day.
    months = {r["record_date"][:7]: float(r["tot_pub_debt_out_amt"]) / 1e12 for r in res["data"]}
    points = whole_months(sorted(months.items()), today)
    return trend_story(points, name="US national debt", axis="Debt (trillion US dollars)", unit=" trillion dollars", digits=2, topic="Economy", source="the US Treasury",
                       url=f"https://fiscaldata.treasury.gov/datasets/debt-to-the-penny/debt-to-the-penny?month={points[-1][0]}",
                       excerpt="US Treasury Fiscal Data, Debt to the Penny, total public debt outstanding.", credit="Each point is the last working day of the month.")


# ---------------------------------------------------------------- Frankfurter
# Blended rates may be used commercially: https://frankfurter.dev/
def taka_rate():
    today = date.today()
    res = request_json(f"https://api.frankfurter.dev/v2/rates?base=USD&quotes=BDT&from={today.year - 10}-01-01&group=month", timeout=30)
    points = whole_months([(r["date"][:7], float(r["rate"])) for r in res], today)
    return trend_story(points, name="The US dollar", axis="Bangladeshi taka per US dollar", unit=" Bangladeshi taka", digits=2, topic="Economy", source="Frankfurter",
                       url=f"https://frankfurter.dev/currencies/bdt/?month={points[-1][0]}", excerpt="Frankfurter blended reference rate, US dollar to Bangladeshi taka, by month.",
                       credit="This is a reference rate blended from several institutions, not Bangladesh Bank's official rate.")


# ------------------------------------------------------- World Food Programme
# CC BY-IGO: https://data.humdata.org/dataset/wfp-food-prices-for-bangladesh
WFP = "https://data.humdata.org/dataset/wfp-food-prices-for-bangladesh"
STAPLES = {"Rice (coarse)": "Coarse rice", "Wheat flour": "Wheat flour", "Lentils (masur)": "Red lentils", "Eggs (brown)": "Eggs", "Oil (soybean, fortified)": "Soybean oil",
           "Oil (palm)": "Palm oil", "Sugar": "Sugar", "Meat (chicken, broiler)": "Chicken", "Garlic (imported, China)": "Garlic", "Chili (green)": "Green chilli",
           "Onions (local)": "Onions", "Potatoes (Holland, white)": "Potatoes"}


def price_changes(rows: list[dict], fewest=15) -> tuple[str, list[tuple[str, float]]]:
    """Each food's change in a year, in the newest month that enough of the same markets reported a year apart.

    The number of markets surveyed doubled in 2026, so comparing plain averages would mix prices with places."""
    seen = defaultdict(dict)
    for r in rows:
        if r["pricetype"] == "Retail" and r["priceflag"] == "actual" and r["commodity"] in STAPLES and float(r["price"]) > 0:
            seen[r["date"][:7], r["commodity"], r["unit"]][r["market_id"]] = float(r["price"])
    for month in sorted({when for when, _, _ in seen}, reverse=True):
        before, changes = f"{int(month[:4]) - 1}{month[4:]}", []
        for (when, food, unit), now in seen.items():
            then = seen.get((before, food, unit), {})
            same = now.keys() & then.keys()
            if when == month and len(same) >= fewest:
                changes.append((STAPLES[food], (statistics.median(now[m] / then[m] for m in same) - 1) * 100))
        if len(changes) >= 6:
            return month, changes
    raise ValueError("no month with enough of the same markets")


def bangladesh_food():
    files = request_json("https://data.humdata.org/api/3/action/package_show?id=wfp-food-prices-for-bangladesh", timeout=30)["result"]
    if "CC BY-IGO" not in files["license_title"]:
        raise ValueError("the licence has changed")
    address = next(f["url"] for f in files["resources"] if f["url"].endswith("wfp_food_prices_bgd.csv"))
    month, changes = price_changes(_table(request(address, timeout=40, max_bytes=20_000_000)))
    check_fresh(month, date.today())
    return food_story(month, changes)


def food_story(month: str, changes: list[tuple[str, float]]) -> dict:
    before = spoken(f"{int(month[:4]) - 1}{month[4:]}")
    moved = lambda r: f"{abs(r['y'])}% {'more' if r['y'] > 0 else 'less'}"

    def title(rows):
        most = max(rows, key=lambda r: abs(r["y"]))
        return f"{most['x']} cost {moved(most)} than a year earlier in Bangladesh's markets in {spoken(month)}"

    return ranking_story(changes, title=title, axis="Price change in a year (%)", label="Food", digits=1, topic="Society",
                         summary=lambda r: (f"Of {len(r)} foods compared, {sum(x['y'] > 0 for x in r)} cost more than in {before}. {r[0]['x']} cost {moved(r[0])} and {r[-1]['x'].lower()} {moved(r[-1])}. "
                                            "Only markets surveyed in both months are compared, using the middle change. Data: World Food Programme, CC BY-IGO."),
                         url=f"{WFP}?month={month}", excerpt=f"WFP retail food prices for Bangladesh, {month} against a year earlier, in the same markets.")


# ----------------------------------------------- Uppsala Conflict Data Program
# CC BY 4.0: https://ucdp.uu.se/downloads/
UCDP = "https://ucdp.uu.se/downloads/"


def conflict_deaths():
    """The newest monthly file, named like GEDEvent_v26_0_11.csv for November 2026."""
    found = re.findall(r"candidateged/GEDEvent_v(\d\d)_0_(\d+)\.csv", request(UCDP, timeout=40).decode("utf-8"))
    year, number = max((int(y), int(m)) for y, m in found)
    month = f"20{year}-{number:02d}"
    check_fresh(month, date.today())
    return conflict_story(_table(request(f"{UCDP}candidateged/GEDEvent_v{year}_0_{number}.csv", timeout=60, max_bytes=30_000_000)), month)


def conflict_story(events: list[dict], month: str) -> dict:
    deaths = Counter()
    for e in events:
        if (e["date_end"] or "").startswith(month) and (e["best"] or "").isdigit():
            # "Yemen (North Yemen)" and "DR Congo (Zaire)" carry their old names.
            deaths[e["country"].split(" (")[0]] += int(e["best"])
    total = sum(deaths.values())
    return ranking_story(deaths.most_common(8), axis="Deaths, best estimate", label="Country", digits=0, topic="War & conflict",
                         title=lambda r: f"{_starts(r[0]['x'])} had the most deaths in organised violence in {spoken(month)}, at {r[0]['y']:,.0f}",
                         summary=lambda r: (f"The Uppsala Conflict Data Program counted {total:,} deaths worldwide in wars, fighting between armed groups and attacks on civilians. "
                                            f"After {the(r[0]['x'])} came {the(r[1]['x'])} with {r[1]['y']:,.0f} and {the(r[2]['x'])} with {r[2]['y']:,.0f}. "
                                            "These monthly numbers are provisional and may change. Data: UCDP Candidate Events Dataset, CC BY 4.0."),
                         url=f"{UCDP}?month={month}", excerpt=f"UCDP Candidate Events Dataset, {month}, best estimates by country.")


# ---------------------------------------------------------------------- UNHCR
# CC BY 4.0, with this credit: https://www.unhcr.org/terms-use-datasets
SHORT_NAMES = {"Syrian Arab Rep.": "Syria", "Dem. Rep. of the Congo": "DR Congo", "Central African Rep.": "Central African Republic", "Iran (Islamic Rep. of)": "Iran",
               "Venezuela (Bolivarian Republic of)": "Venezuela", "Viet Nam": "Vietnam", "Russian Federation": "Russia"}


def refugee_origins():
    today = date.today()
    rows = request_json(f"https://api.unhcr.org/population/v1/population/?limit=1000&yearFrom={today.year - 1}&yearTo={today.year}&coo_all=true", timeout=40)["items"]
    return refugee_story(rows, today)


def refugee_story(rows: list[dict], today: date) -> dict:
    count = lambda r: int(r["refugees"]) if str(r["refugees"]).isdigit() else 0
    year = max(int(r["year"]) for r in rows if count(r))
    check_fresh(str(year), today)
    # Whole years come out the following June. Until then the year's numbers are those of 30 June.
    middle = today < date(year + 1, 6, 1)
    when = f"in mid-{year}" if middle else f"at the end of {year}"
    people = {SHORT_NAMES.get(r["coo_name"], r["coo_name"]): count(r) for r in rows if int(r["year"]) == year}
    unknown = {"Unknown", "Stateless", "Various", "-"}
    top = Counter({name: n for name, n in people.items() if n and name not in unknown}).most_common(8)
    return ranking_story([(name, n / 1e6) for name, n in top], axis="Refugees (million)", label="Country they fled", digits=2, topic="World",
                         title=lambda r: f"More refugees come from {the(r[0]['x'])} than from any other country: {r[0]['y']} million {when}",
                         summary=lambda r: (f"The UN refugee agency counted {sum(people.values()) / 1e6:.1f} million refugees under its mandate {when}. "
                                            f"{r[1]['x']} followed with {r[1]['y']} million and {r[2]['x']} with {r[2]['y']} million. Palestinian refugees helped by UNRWA are counted separately. "
                                            "Data: UNHCR Refugee Population Statistics Database, CC BY 4.0."),
                         url=f"https://www.unhcr.org/refugee-statistics?at={'mid' if middle else 'end'}-{year}", excerpt=f"UNHCR Refugee Population Statistics Database, refugees by country of origin, {when}.")


def refugees_in_bangladesh():
    rows = request_json(f"https://api.unhcr.org/population/v1/population/?limit=100&yearFrom=2005&yearTo={date.today().year}&coo=MMR&coa=BGD&cf_type=ISO", timeout=40)["items"]
    return rohingya_story([(str(r["year"]), int(r["refugees"])) for r in rows if str(r["refugees"]).isdigit() and int(r["refugees"])], date.today())


def rohingya_story(points: list[tuple[str, int]], today: date) -> dict:
    points = sorted(points)
    middle = today < date(int(points[-1][0]) + 1, 6, 1)  # see refugee_story
    when = f"{'in mid-' if middle else 'at the end of '}{points[-1][0]}"
    return trend_story([(year, n / 1e6) for year, n in points], name="The number of refugees from Myanmar in Bangladesh", axis="Refugees from Myanmar in Bangladesh (million)",
                       unit=" million", digits=2, topic="World", source="the UN refugee agency", today=today, project=False,
                       headline=lambda value, _: f"Bangladesh sheltered {value} refugees from Myanmar {when}",
                       url=f"https://www.unhcr.org/refugee-statistics?origin=myanmar&asylum=bangladesh&at={'mid' if middle else 'end'}-{points[-1][0]}",
                       excerpt=f"UNHCR Refugee Population Statistics Database, refugees from Myanmar in Bangladesh, {points[0][0]} to {points[-1][0]}.",
                       credit=("The newest number is from the middle of the year, the others from the end. " if middle else "") + "Data: UNHCR Refugee Population Statistics Database, CC BY 4.0.")


# ------------------------------------------------------------------- Epoch AI
# CC BY 4.0: https://epoch.ai/data/ai-models
def ai_models():
    return ai_story(_table(request("https://epoch.ai/data/notable_ai_models.csv", timeout=40, max_bytes=20_000_000)), date.today())


def ai_story(models: list[dict], today: date) -> dict:
    # In the first months of a year there is too little to compare.
    year = today.year if today.month > 4 else today.year - 1
    countries, listed = Counter(), 0
    for m in models:
        if m["Publication date"].startswith(str(year)):
            listed += 1
            countries.update({c.strip().replace("United States of America", "United States") for c in m["Country (of organization)"].split(",")} - {""})
    period = f"so far in {year}" if year == today.year else f"in {year}"
    return ranking_story(countries.most_common(6), axis="Notable AI models", label="Country", digits=0, topic="Science & tech",
                         title=lambda r: f"{_starts(r[0]['x'])} leads in notable AI models {period}, with {r[0]['y']:.0f} against {r[1]['y']:.0f} from {the(r[1]['x'])}",
                         summary=lambda r: (f"Epoch AI lists {listed} notable models {period}. It calls a model notable for reasons such as advancing the state of the art, wide use or historical importance. "
                                            "A model made in two countries counts for both, and new models can take time to be added. Data: Epoch AI, CC BY 4.0."),
                         url=f"https://epoch.ai/data/ai-models?until={today:%Y-%m}" if year == today.year else f"https://epoch.ai/data/ai-models?until={year}-12",
                         excerpt=f"Epoch AI, notable AI models by country of organisation, published {period}.")


# ---------------------------------------------------- GitHub Innovation Graph
# Public domain (CC0): https://github.com/github/innovationgraph
CODERS = {"US": "United States", "IN": "India", "CN": "China", "BR": "Brazil", "JP": "Japan", "GB": "United Kingdom", "ID": "Indonesia", "DE": "Germany", "RU": "Russia",
          "FR": "France", "CA": "Canada", "PK": "Pakistan", "BD": "Bangladesh", "NG": "Nigeria", "VN": "Vietnam", "KR": "South Korea", "PH": "Philippines", "MX": "Mexico",
          "ES": "Spain", "TR": "Türkiye", "IT": "Italy", "EG": "Egypt", "AU": "Australia", "PL": "Poland", "NL": "Netherlands", "UA": "Ukraine", "AR": "Argentina", "CO": "Colombia"}


def developers():
    return developer_story(_table(request("https://raw.githubusercontent.com/github/innovationgraph/main/data/developers.csv", timeout=30)), date.today())


def developer_story(rows: list[dict], today: date) -> dict:
    year, quarter = max((int(r["year"]), int(r["quarter"])) for r in rows)
    check_fresh(str(year), today)
    count = lambda y: {r["iso2_code"]: int(r["developers"]) / 1e6 for r in rows if (int(r["year"]), int(r["quarter"])) == (y, quarter) and r["iso2_code"] != "EU"}
    now, before = count(year), count(year - 1)
    top = sorted(now, key=lambda c: -now[c])[:8]
    fastest = max((c for c in top if c in before), key=lambda c: now[c] / before[c])
    return ranking_story([(CODERS[c], now[c]) for c in top], axis="Developers on GitHub (million)", label="Country", digits=1, topic="Science & tech",
                         title=lambda r: f"{_starts(r[0]['x'])} has the most software developers on GitHub, at {r[0]['y']} million, ahead of {the(r[1]['x'])} with {r[1]['y']} million",
                         summary=lambda r: (f"These are accounts by location in the quarter ending {('March', 'June', 'September', 'December')[quarter - 1]} {year}, not people in work. "
                                            f"Of these {len(r)} countries, {the(CODERS[fastest])} grew fastest, by {(now[fastest] / before[fastest] - 1) * 100:.0f}% in a year. Data: GitHub Innovation Graph."),
                         url=f"https://innovationgraph.github.com/global-metrics/developers?quarter={year}-{quarter}", excerpt=f"GitHub Innovation Graph, developers by economy, {year} quarter {quarter}.")


# -------------------------------------------------------------------- VoteHub
# CC BY 4.0: https://votehub.com/polls/api/
def us_approval():
    who = request_json("https://polling.votehub.com/averages/trump_approval/metadata")
    if who["poll_query"]["subject"] != "Donald Trump":
        raise ValueError("this average is about someone else now")
    return approval_story(request_json("https://polling.votehub.com/averages/trump_approval/values", timeout=30), date.today())


def approval_story(days: dict[str, dict], today: date) -> dict:
    """The poll average on the last day of each month."""
    months = dict(whole_months([(day[:7], values) for day, values in sorted(days.items())], today))
    if len(months) < 5:
        raise ValueError("not enough data")
    *_, before, last = months
    check_fresh(last, today)
    value = lambda month, side: round(months[month][side]["average"], 1)
    yes, was = value(last, "approve"), value(before, "approve")
    change = f"unchanged from {spoken(before)}" if yes == was else f"{'up' if yes > was else 'down'} from {was}% in {spoken(before)}"
    rows = [{"x": m, "y": value(m, side), "series": label} for m in months for side, label in (("approve", "Approve"), ("disapprove", "Disapprove"))]
    return {"topic": "Politics", "url": f"https://votehub.com/polls/?average=trump_approval&month={last}", "excerpt": f"VoteHub polling average of US presidential approval, end of {last}.",
            "title": f"{yes}% of Americans approve of President Trump at the end of {spoken(last)}, polls suggest",
            "summary": f"The average of polls was {change}, and {value(last, 'disapprove')}% disapproved. Each point is the average on the last day of a month. Polls have a margin of error. Data: VoteHub Polling API, CC BY 4.0.",
            "figure": build_figure("gap", rows, "Month", "Share of people polled (%)")}


# ------------------------------------------------------------------- NASA / JPL
# US government data, free to use: https://ssd-api.jpl.nasa.gov/doc/cad.html
MOON = 384_400  # kilometres


def asteroids():
    today = date.today()
    res = request_json(f"https://ssd-api.jpl.nasa.gov/cad.api?dist-max=1LD&date-min={today.year - 5}-01-01&date-max={today:%Y-%m}-01&sort=date", timeout=40)
    at = res["fields"].index("cd")
    return asteroid_story([r[at] for r in res["data"]], today)


def asteroid_story(passes: list[str], today: date) -> dict:
    """Asteroids that came closer than the Moon, by month. passes: dates like "2026-Dec-21 10:02"."""
    names = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
    count = Counter(f"{p[:4]}-{names.index(p[5:8]) + 1:02d}" for p in passes)
    points = whole_months([(f"{y}-{m:02d}", count[f"{y}-{m:02d}"]) for y in range(today.year - 5, today.year + 1) for m in range(1, 13)], today)
    story = seasons_story(points, name="Known asteroids passing closer than the Moon", axis="Asteroids closer than the Moon", digits=0, source="NASA's Jet Propulsion Laboratory", today=today, years=6,
                          topic="Science & tech", url=f"https://cneos.jpl.nasa.gov/ca/?month={points[-1][0]}", excerpt="NASA/JPL Small-Body Database, close approaches within one lunar distance.")
    # How they come and go over a year. Twelve petals show that better than six lines.
    story["figure"] = build_figure("rose", sorted(({"x": names[int(m[5:]) - 1], "y": n} for m, n in points[-12:]), key=lambda r: names.index(r["x"])), "Month", "Asteroids closer than the Moon")
    story["summary"] = re.sub(r"The figure sets this year's months beside those of the \d years before\.", "The figure shows the last 12 months.", story["summary"])
    story["summary"] += f" The Moon is about {MOON:,} kilometres away. Better telescopes find more of them, so higher counts don't mean more danger."
    return story


# ------------------------------------------------------ NASA Exoplanet Archive
# Free to use with this credit: https://exoplanetarchive.ipac.caltech.edu/docs/acknowledge.html
METHODS = {"Transit": "Dimming of a star", "Radial Velocity": "Wobble of a star", "Microlensing": "Bent light", "Imaging": "Direct picture"}


def exoplanets():
    rows = request_json("https://exoplanetarchive.ipac.caltech.edu/TAP/sync?query=select+disc_year,discoverymethod,count(*)+as+n+from+pscomppars+group+by+disc_year,discoverymethod&format=json", timeout=40)
    return exoplanet_story(rows, date.today())


def exoplanet_story(rows: list[dict], today: date) -> dict:
    """How the number of known planets around other stars grew, by the way they were found."""
    found = Counter()
    for r in rows:
        found[int(r["disc_year"]), METHODS.get(r["discoverymethod"], "Other ways")] += int(r["n"])
    ways = [w for w in [*METHODS.values(), "Other ways"] if any(k[1] == w for k in found)]
    parts = {w: [(str(y), float(sum(n for (when, way), n in found.items() if way == w and when <= y))) for y in range(2000, today.year + 1)] for w in ways}
    total, new = sum(found.values()), sum(n for (y, _), n in found.items() if y == today.year)
    return parts_story(parts, axis="Known planets around other stars", digits=0, topic="Science & tech", today=today,
                       title=lambda t: f"Astronomers now know {total:,} planets around other stars, {new:,} of them found in {today.year}",
                       summary=lambda t: f"In {t['first']} there were {sum(t['was'].values()):.0f}. Most were found because a star dims a little when a planet passes in front of it. The figure adds them up year by year. "
                                         "Data: NASA Exoplanet Archive, operated by Caltech under contract with NASA.",
                       url=f"https://exoplanetarchive.ipac.caltech.edu/docs/counts_detail.html?month={today:%Y-%m}", excerpt="NASA Exoplanet Archive, confirmed planets by year and method of discovery.")
