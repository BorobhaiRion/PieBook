"""Official numbers with open licences. Each entry in STORIES makes one story and needs no key.

Checked in December 2026 and left out: WHO (no commercial use, no changes) and the IMF
(commercial use needs permission, no automated bulk downloads).
"""
import csv
import io
import re
from collections import Counter
from datetime import date, timedelta
from typing import Callable, NamedTuple

from . import digs, games, globe, opendata, popular, sport, worldbank
from .figure import build_figure
from .http import request, request_json
from .stats import MONTHS, check_fresh, heat_story, parts_story, race_story, ranking_story, same_month_story, seasons_story, spoken, the, trend_story

# ----------------------------------------------------------------- Eurostat
# Reuse allowed, commercial too, with credit: https://ec.europa.eu/eurostat/help/copyright-notice
EUROSTAT = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data"
# The ten largest EU countries by population.
LARGEST = {"DE": "Germany", "FR": "France", "IT": "Italy", "ES": "Spain", "PL": "Poland",
           "RO": "Romania", "NL": "Netherlands", "BE": "Belgium", "CZ": "Czechia", "PT": "Portugal"}
INFLATION = ("prc_hicp_minr", "unit=RCH_A&coicop18=TOTAL")
UNEMPLOYMENT = ("une_rt_m", "s_adj=SA&age=TOTAL&unit=PC_ACT&sex=T")
YOUTH = ("une_rt_m", "s_adj=SA&age=Y_LT25&unit=PC_ACT&sex=T")


def read_eurostat(res: dict, by="geo") -> dict[str, dict[str, float]]:
    """JSON-stat to {country: {month: value}}. Every dimension but time and the one asked for has one entry."""
    step, steps = 1, {}
    for name, size in reversed(list(zip(res["id"], res["size"]))):
        if name not in (by, "time") and size != 1:
            raise ValueError("Eurostat changed the shape of this dataset")
        steps[name] = step
        step *= size
    index = lambda name: sorted(res["dimension"][name]["category"]["index"].items(), key=lambda i: i[1])
    at = lambda p, m: str(p * steps[by] + m * steps["time"])
    return {place: {month: res["value"][at(p, m)] for month, m in index("time") if at(p, m) in res["value"]} for place, p in index(by)}


def _eurostat(dataset, places: list[str], months: int, by="geo") -> dict:
    code, query = dataset
    wanted = "&".join([*filter(None, [query]), *(f"geo={p}" for p in places), f"lastTimePeriod={months}"])
    return read_eurostat(request_json(f"{EUROSTAT}/{code}?{wanted}", timeout=30), by)


def _eurostat_link(dataset, view: str, month: str, extra="") -> str:
    return f"https://ec.europa.eu/eurostat/databrowser/view/{dataset[0]}/default/{view}?lang=en&time={month}{extra}"


def eu_trend(dataset, name, axis, extra="", months=72):
    def make():
        points = sorted(_eurostat(dataset, ["EU27_2020"], months)["EU27_2020"].items())
        month = points[-1][0]
        return trend_story(points, name=name, axis=axis, unit="%", digits=1, topic="Economy", source="Eurostat",
                           url=_eurostat_link(dataset, "line", month, extra), excerpt=f"Eurostat dataset {dataset[0]}, European Union.")
    return make


def _top(rows) -> str:
    """"Spain has", or "Spain and Romania have" when they share first place."""
    first = [r["x"] for r in rows if r["y"] == rows[0]["y"]]
    return f"{first[0]} has" if len(first) == 1 else f"{', '.join(first[:-1])} and {first[-1]} have"


def eu_ranking(dataset, what, axis, year_ago=False):
    """Compares the largest countries; with year_ago, shows how far each has moved in a year."""
    def make():
        data = _eurostat(dataset, list(LARGEST), 18 if year_ago else 6)
        # Countries report at different speeds: use the newest month that all of them have.
        shared = sorted(set.intersection(*(set(m) for m in data.values())))
        if len(data) != len(LARGEST) or not shared:
            raise ValueError("no month with every country")
        month = shared[-1]
        check_fresh(month, date.today())
        before = f"{int(month[:4]) - 1}{month[4:]}"
        story = ranking_story(
            [(LARGEST[c], m[month]) for c, m in data.items()],
            title=lambda r: f"{_top(r)} the highest {what} among the EU's ten largest countries, at {r[0]['y']}%",
            summary=lambda r: (f"{r[0]['x']} had {what} of {r[0]['y']}% in {spoken(month)}, according to Eurostat. "
                               f"The lowest rate among the EU's ten largest countries was {r[-1]['y']}%, in {r[-1]['x']}."),
            axis=axis, label="Country", digits=1, topic="Economy", url=_eurostat_link(dataset, "bar", month),
            excerpt=f"Eurostat dataset {dataset[0]}, {month}, ten largest EU countries by population.")
        if year_ago and before in shared:
            now = story["figure"]["data"]
            then = {LARGEST[c]: round(m[before], 1) for c, m in data.items()}
            rows = [{"x": r["x"], "y": y, "series": spoken(when)} for r in now for when, y in ((before, then[r["x"]]), (month, r["y"]))]
            story["figure"] = build_figure("dumbbell", rows, "Country", axis)
            story["summary"] += f" The figure compares each country with {spoken(before)}."
        return story
    return make


def _eu_points(dataset, months: int):
    return sorted(_eurostat(dataset, ["EU27_2020"], months)["EU27_2020"].items())


def eu_seasons(dataset, name, axis, topic, scale=1.0, digits=0, unit=""):
    """This year's months against the same months of earlier years."""
    def make():
        points = [(when, value / scale) for when, value in _eu_points(dataset, 48)]
        return seasons_story(points, name=name, axis=axis, digits=digits, unit=unit, source="Eurostat", topic=topic,
                             url=_eurostat_link(dataset, "line", points[-1][0], "&compare=years"), excerpt=f"Eurostat dataset {dataset[0]}, European Union, last 4 years.")
    return make


def eu_excess_deaths():
    dataset = ("demo_mexrt", "")
    # From the start of the pandemic, the reason this dataset exists.
    points = [p for p in _eu_points(dataset, 96) if p[0] >= "2020"]
    level = lambda v: f"{abs(v):.1f}% {'above' if v >= 0 else 'below'} normal"
    return heat_story(points, axis="Deaths above normal (%)", digits=1, topic="Health", url=_eurostat_link(dataset, "line", points[-1][0]),
                      title=lambda t: f"Deaths in the EU were {level(t['now'])} in {t['when']}",
                      summary=lambda t: f"Normal means the average for the same month in 2016 to 2019, according to Eurostat. The worst month since 2020 was {t['peak_when']}, when deaths were {level(t['peak'])}. The figure shows every month.",
                      excerpt="Eurostat dataset demo_mexrt, European Union, since January 2020.")


def eu_electricity():
    dataset, names = ("nrg_cb_pem", "unit=GWH&siec=RA000&siec=CF&siec=N9000"), {"RA000": "Renewables", "N9000": "Nuclear", "CF": "Fossil fuels"}
    data = _eurostat(dataset, ["EU27_2020"], 60, by="siec")
    parts = {name: [(when, value / 1000) for when, value in sorted(data[code].items())] for code, name in names.items()}
    share = lambda t: round(t["now"]["Renewables"] / sum(t["now"].values()) * 100)
    month = max(when for when, _ in parts["Renewables"])
    return parts_story(parts, axis="Electricity (terawatt-hours)", digits=1, topic="Climate & disasters", url=_eurostat_link(dataset, "line", month),
                       title=lambda t: f"Renewables make {share(t)}% of the EU's electricity in {spoken(t['last'])}",
                       summary=lambda t: f"Renewables gave {t['now']['Renewables']:.0f} terawatt-hours, fossil fuels {t['now']['Fossil fuels']:.0f} and nuclear {t['now']['Nuclear']:.0f}, according to Eurostat. "
                                         f"Small sources that fit none of the three are left out. The figure goes back to {spoken(t['first'])}.",
                       excerpt="Eurostat dataset nrg_cb_pem, European Union.")


def eu_ukrainians():
    dataset, hosts = ("migr_asytpsm", "citizen=UA&sex=T&age=TOTAL"), {"DE": "Germany", "PL": "Poland", "CZ": "Czechia", "ES": "Spain", "RO": "Romania"}
    data = _eurostat(dataset, list(hosts), 48)
    lines = {hosts[c]: [(when, v / 1000) for when, v in sorted(m.items())] for c, m in data.items() if m}
    month = min(points[-1][0] for points in lines.values())
    return race_story(lines, what="The number of Ukrainians under EU protection", axis="People (thousand)", unit=" thousand", digits=0, topic="War & conflict", source="Eurostat",
                      url=_eurostat_link(dataset, "line", month), excerpt="Eurostat dataset migr_asytpsm, Ukrainian citizens with temporary protection.")


def eu_ai_use():
    """Companies using AI in the largest countries, newest survey against the one two years before."""
    dataset = ("isoc_eb_ai", "size_emp=GE10&indic_is=E_AI_TANY&unit=PC_ENT")
    data = {LARGEST[c]: m for c, m in _eurostat(dataset, list(LARGEST), 5).items()}
    shared = sorted(set.intersection(*(set(m) for m in data.values())))
    if len(shared) < 2:
        raise ValueError("not enough years")
    now, before = shared[-1], shared[-3] if len(shared) > 2 else shared[0]
    check_fresh(now, date.today())
    order = sorted(data, key=lambda c: -data[c][now])
    rows = [{"x": c, "y": round(data[c][year], 1), "series": year} for c in order for year in (before, now)]
    return {"topic": "Science & tech", "url": _eurostat_link(dataset, "bar", now), "excerpt": f"Eurostat dataset isoc_eb_ai, companies with 10 or more workers, {before} and {now}.",
            "title": f"{order[0]} leads the EU's ten largest countries in company use of AI, at {rows[1]['y']}%",
            "summary": f"In {order[0]}, {rows[1]['y']}% of companies with 10 or more workers used AI in {now}, up from {rows[0]['y']}% in {before}, according to Eurostat. {order[-1]} had the lowest share, at {rows[-1]['y']}%.",
            "figure": build_figure("slope", rows, "Country", "Companies using AI (%)")}


def eu_sport_jobs():
    dataset = ("sprt_emp_sex", "unit=THS_PER&sex=M&sex=F")
    data = _eurostat(dataset, ["EU27_2020"], 15, by="sex")
    total = lambda values: sum(values.values()) / 1000
    parts = {name: sorted(data[code].items()) for code, name in (("M", "Men"), ("F", "Women"))}
    year = max(when for when, _ in parts["Men"])
    return parts_story(parts, axis="People working in sport (thousand)", digits=0, topic="Sport", url=_eurostat_link(dataset, "line", year),
                       title=lambda t: f"Sport employs {total(t['now']):.1f} million people in the EU, up from {total(t['was']):.1f} million in {t['first']}" if total(t["now"]) > total(t["was"])
                       else f"Sport employs {total(t['now']):.1f} million people in the EU",
                       summary=lambda t: f"In {t['last']}, {t['now']['Women'] / sum(t['now'].values()) * 100:.0f}% of them were women, compared with {t['was']['Women'] / sum(t['was'].values()) * 100:.0f}% in {t['first']}, according to Eurostat.",
                       excerpt="Eurostat dataset sprt_emp_sex, European Union.")


def eu_sport_ranking():
    dataset = ("sprt_emp_sex", "unit=PC_EMP&sex=T")
    countries = {**LARGEST, "SE": "Sweden", "FI": "Finland", "DK": "Denmark", "IE": "Ireland", "AT": "Austria"}
    data = {c: m for c, m in _eurostat(dataset, list(countries), 3).items() if m}
    year = min(max(m) for m in data.values())
    check_fresh(year, date.today())
    return ranking_story([(countries[c], m[year]) for c, m in data.items() if year in m], axis="Share of all workers (%)", label="Country", digits=2, topic="Sport",
                         title=lambda r: f"{r[0]['x']} has the largest share of its workers in sport, at {r[0]['y']}%",
                         summary=lambda r: f"In {year}, {r[0]['y']}% of workers in {r[0]['x']} had jobs in sport, according to Eurostat. {r[-1]['x']} had the smallest share of the {len(r)} EU countries compared, at {r[-1]['y']}%.",
                         url=_eurostat_link(dataset, "bar", year), excerpt=f"Eurostat dataset sprt_emp_sex, {year}.")


# --------------------------------------------------- European Central Bank
# Free to use when the ECB is named: https://www.ecb.europa.eu/services/disclaimer/html/index.en.html
def euro_rate():
    address = "https://data-api.ecb.europa.eu/service/data/EXR/M.USD.EUR.SP00.A?lastNObservations=120&format=csvdata"
    try:
        raw = request(address, timeout=15)
    except OSError:  # often slow to wake up, so ask twice
        raw = request(address, timeout=45)
    points = [(r["TIME_PERIOD"], float(r["OBS_VALUE"])) for r in csv.DictReader(io.StringIO(raw.decode("utf-8")))]
    return trend_story(points, name="The euro", axis="US dollars per euro, monthly average", unit=" US dollars", digits=3, topic="Economy",
                       source="the European Central Bank", excerpt="ECB reference exchange rate EXR.M.USD.EUR.SP00.A.",
                       url=f"https://data.ecb.europa.eu/data/datasets/EXR/EXR.M.USD.EUR.SP00.A?month={points[-1][0]}")


# ------------------------------------------------------- Our World in Data
# Their own work is CC BY 4.0, but each original provider keeps its own terms, so check those every time.
OWID = "https://ourworldindata.org/grapher"
# Copernicus data is free for any use, commercial too, when Copernicus is credited.
OPEN_LICENCES = ("copernicus licen", "cc by 4.0", "cc by 3.0", "cc0", "creative commons by 4.0", "public domain", "open government licen")


def is_open(licence: str | None) -> bool:
    text = (licence or "").lower()
    # "CC BY-NC" and "CC BY-ND" must not pass as "CC BY".
    return "by-" not in text and text.startswith(OPEN_LICENCES)


def _owid_table(chart: str) -> tuple[list[str], list[list[str]], str]:
    """A chart's column names, its rows, and how to credit whoever made the data."""
    columns = request_json(f"{OWID}/{chart}.metadata.json")["columns"].values()
    credits = []
    for column in columns:
        if not column["fullMetadata"].startswith("https://api.ourworldindata.org/"):
            raise ValueError("unexpected metadata address")
        origins = request_json(column["fullMetadata"]).get("origins") or []
        closed = [o.get("producer") for o in origins if not is_open((o.get("license") or {}).get("name"))]
        if closed or not origins:
            raise ValueError(f"licence is not open: {closed or 'no provider named'}")
        credits.append(column["citationShort"].split(" – ")[0])
    header, *rows = csv.reader(io.StringIO(request(f"{OWID}/{chart}.csv?csvType=full", max_bytes=20_000_000, timeout=40).decode("utf-8")))
    return header, rows, f"Data: {credits[0]}, processed by Our World in Data."


def main_column(names: list[str]) -> int:
    """Which of a chart's columns holds the whole number.

    A chart can split its measure into parts: deaths by kind of conflict, or people by age. The first part once passed for
    the total, and a death rate of 258 was published as 1.54. So without one clear total, the chart is refused."""
    if len(names) == 1:
        return 0
    whole = [i for i, n in enumerate(names) if not re.search(r"\b(lower|upper)\b|\b(low|high|minimum|maximum) estimate", n, re.I)]
    if len(whole) > 1:
        whole = [i for i in whole if re.fullmatch(r"\W*(total|all( ages| causes| types)?|both sexes|(best|central) estimate)\W*", re.split(r": | - ", names[i])[-1], re.I)]
    if len(whole) != 1:
        raise ValueError(f"it splits its measure into parts: {', '.join(names)[:120]}")
    return whole[0]


def _owid(chart: str, column="") -> tuple[list[dict], str]:
    """One column of a chart: the one named, or the one with the total."""
    header, rows, credit = _owid_table(chart)
    at = header.index(column) if column else 3 + main_column(header[3:])
    # An unfinished year is not comparable with whole ones.
    data = [{"place": r[0], "code": r[1], "year": r[2], "value": float(r[at])} for r in rows
            if r[at] and r[2].isdigit() and int(r[2]) < date.today().year]
    return data, credit


def owid_parts(chart, names: dict[str, str], since, **words):
    """What a world total was made of over the years."""
    def make():
        header, rows, credit = _owid_table(chart)
        world = [r for r in rows if r[1] == "OWID_WRL" and since <= int(r[2]) < date.today().year]
        parts = {name: [(r[2], float(r[header.index(column)] or 0)) for r in world] for column, name in names.items()}
        story = parts_story(parts, digits=0, url=f"{OWID}/{chart}?tab=chart&time={since}..{world[-1][2]}&country=~OWID_WRL", excerpt=f"Our World in Data chart {chart}, world.", **words)
        story["summary"] += f" {credit}"
        return story
    return make


def warmest_month():
    """The newest month against the same month of every year since 1940."""
    chart = "average-monthly-surface-temperature"
    _, rows, credit = _owid_table(chart)
    points = sorted((r[2], float(r[3])) for r in rows if r[1] == "OWID_WRL" and r[3])
    story = same_month_story(points, what="worldwide", most="warmest", axis="Average temperature (°C)", digits=2, unit="°C", source="Copernicus", topic="Climate & disasters", chart="stripes",
                             url=f"{OWID}/{chart}?tab=chart&country=~OWID_WRL&time={points[-1][0]}", excerpt=f"Our World in Data chart {chart}, world.")
    story["summary"] += f" {credit}"
    return story


def warm_year():
    """This year's months against the twenty years before."""
    chart = "average-monthly-surface-temperature"
    _, rows, credit = _owid_table(chart)
    points = sorted((r[2], float(r[3])) for r in rows if r[1] == "OWID_WRL" and r[3] and r[2] >= str(date.today().year - 20))
    last, now = points[-1]
    check_fresh(last, date.today())
    same = sorted((value, when[:4]) for when, value in points if when[5:] == last[5:] and when != last)
    place = 1 + sum(value > now for value, _ in same)
    data = [{"x": MONTHS[int(when[5:]) - 1][:3], "y": round(value, 2), "series": when[:4]} for when, value in points]
    data.sort(key=lambda r: ([m[:3] for m in MONTHS].index(r["x"]), r["series"]))
    return {"topic": "Climate & disasters", "url": f"{OWID}/{chart}?tab=chart&country=~OWID_WRL&time={points[0][0]}..{last}", "excerpt": f"Our World in Data chart {chart}, world, since {points[0][0][:4]}.",
            "title": f"The world averaged {now:.2f}°C in {spoken(last)}, {'the warmest' if place == 1 else f'number {place} of the warmest'} for that month since {points[0][0][:4]}",
            "summary": f"The {'record before' if place == 1 else 'record'} was {same[-1][0]:.2f}°C, in {same[-1][1]}. The figure sets this year's months against every year since {points[0][0][:4]}. {credit}",
            "figure": build_figure("spotlight", data, "Month", "Average temperature (°C)")}


def owid_atlas(chart, what, axis, unit, digits, topic, scale=1.0, look="map"):
    """All countries in the newest year of one chart."""
    def make():
        data, credit = _owid(chart)
        # Real countries have three-letter codes; totals and regions don't.
        data = [d for d in data if len(d["code"]) == 3]
        reported = Counter(d["year"] for d in data)
        year = max(y for y, n in reported.items() if n >= 0.7 * max(reported.values()))
        check_fresh(year, date.today())
        rows = sorted(({"x": d["place"], "y": round(d["value"] / scale, digits)} for d in data if d["year"] == year), key=lambda r: -r["y"])
        show = lambda r: f"{r['y']:,.{digits}f}{unit}"
        home = next((f"Bangladesh was at {show(r)}. " for r in rows if r["x"] == "Bangladesh"), "")
        return {"topic": topic, "url": f"{OWID}/{chart}?tab=map&time={year}", "excerpt": f"Our World in Data chart {chart}, {len(rows)} countries, {year}.",
                "title": f"{the(rows[0]['x'])[0].upper()}{the(rows[0]['x'])[1:]} leads the world in {what}, at {show(rows[0])}",
                "summary": f"{the(rows[1]['x'])[0].upper()}{the(rows[1]['x'])[1:]} followed with {show(rows[1])} and {the(rows[2]['x'])} with {show(rows[2])} in {year}. {home}The figure compares {len(rows)} countries. {credit}",
                "figure": build_figure(look, rows, "Country", axis)}
    return make


def owid_trend(chart, name, axis, unit, digits, topic, scale=1.0, years=30, headline=None, column=""):
    def make():
        data, credit = _owid(chart, column)
        points = sorted((d["year"], d["value"] / scale) for d in data if d["code"] == "OWID_WRL")[-years:]
        if not points:
            raise ValueError("no world total")
        return trend_story(points, name=name, axis=axis, unit=unit, digits=digits, topic=topic, source="Our World in Data", credit=credit, headline=headline,
                           url=f"{OWID}/{chart}?tab=chart&time={points[0][0]}..{points[-1][0]}&country=~OWID_WRL",
                           excerpt=f"Our World in Data chart {chart}, world.")
    return make


def co2_ranking():
    data, credit = _owid("annual-co2-emissions-per-country")
    year = max(d["year"] for d in data)
    check_fresh(year, date.today())
    # Real countries have three-letter codes; totals and regions don't.
    top = sorted((d for d in data if d["year"] == year and len(d["code"]) == 3), key=lambda d: -d["value"])[:8]
    return ranking_story(
        [(d["place"], d["value"] / 1e9) for d in top],
        title=lambda r: f"{r[0]['x']} emits the most CO₂, at {r[0]['y']} billion tonnes in {year}",
        summary=lambda r: (f"{r[0]['x']} emitted {r[0]['y']} billion tonnes of CO₂ from fossil fuels and industry in {year}, "
                           f"followed by {the(r[1]['x'])} with {r[1]['y']} billion and {the(r[2]['x'])} with {r[2]['y']} billion. {credit}"),
        axis="CO₂ emissions (billion tonnes)", label="Country", digits=2, topic="Climate & disasters",
        url=f"{OWID}/annual-co2-emissions-per-country?tab=discrete-bar&time={year}",
        excerpt=f"Our World in Data chart annual-co2-emissions-per-country, {year}, eight largest emitters.")


# -------------------------------------------------------------------- USGS
# Public domain: https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits
def earthquakes():
    """The strongest earthquakes of the last full month."""
    start_of_month = date.today().replace(day=1)
    start = (start_of_month - timedelta(days=1)).replace(day=1)
    res = request_json("https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&eventtype=earthquake&orderby=magnitude"
                       f"&minmagnitude=5.5&limit=300&starttime={start}&endtime={start_of_month}", timeout=30)
    return earthquake_story([f["properties"] for f in res["features"]], start)


def earthquake_story(quakes: list[dict], start: date) -> dict:
    month = f"{start:%Y-%m}"
    strongest = {}
    for q in sorted(quakes, key=lambda q: -q["mag"]):
        # "94 km SSW of Sand Point, Alaska" is too long for a label. One bar per place: its strongest.
        strongest.setdefault((q["place"] or "Unknown").split(" of ")[-1].strip()[:40], q["mag"])
    return ranking_story(
        list(strongest.items())[:8],
        title=lambda r: f"Strongest earthquake of {spoken(month)}: magnitude {r[0]['y']} near {r[0]['x']}",
        summary=lambda r: (f"The US Geological Survey recorded {len(quakes)} earthquakes of magnitude 5.5 or more worldwide in {spoken(month)}. "
                           f"The strongest, near {r[0]['x']}, measured {r[0]['y']}. The figure shows the {len(r)} places with the strongest ones."),
        axis="Magnitude", label="Near", digits=1, topic="Climate & disasters",
        url=f"https://earthquake.usgs.gov/earthquakes/search/?month={month}",
        excerpt=f"USGS earthquake catalogue, magnitude 5.5 and above, {month}.")


# --------------------------------------------------------------------- all
class Official(NamedTuple):
    provider: str
    topic: str
    make: Callable[[], dict]


def _conflicts(t):
    return f"The world had {sum(t['now'].values()):.0f} armed conflicts in {t['last']}, compared with {sum(t['was'].values()):.0f} in {t['first']}"


# Within a section, the newest and liveliest figures come first.
STORIES = [
    # Monthly numbers about Bangladesh first: PieBook's first readers live there. Each section gets at most one of these a day.
    Official("Frankfurter", "Economy", opendata.taka_rate),
    Official("World Food Programme", "Society", opendata.bangladesh_food),
    Official("UNHCR", "World", opendata.refugees_in_bangladesh),
    Official("Eurostat", "Economy", eu_trend(INFLATION, "EU inflation", "Inflation (% per year)")),
    Official("Eurostat", "Economy", eu_trend(("prc_hicp_minr", "unit=RCH_A&coicop18=CP01"), "EU food price inflation", "Food prices (% change in a year)", "&coicop18=CP01")),
    Official("European Central Bank", "Economy", euro_rate),
    Official("World Bank", "Economy", opendata.commodity("Crude oil, Brent", "($/bbl)", "Brent crude oil", "US dollars per barrel", " US dollars a barrel", 1)),
    Official("US Treasury", "Economy", opendata.us_debt),
    Official("World Bank", "Economy", opendata.commodity("Rice, Thai 5%", "($/mt)", "The world price of rice", "US dollars per tonne, Thai 5% broken", " US dollars a tonne", 0)),
    Official("World Bank", "Economy", opendata.commodity("Gold", "($/troy oz)", "Gold", "US dollars per troy ounce", " US dollars an ounce", 0)),
    Official("World Bank", "Economy", opendata.commodity("Coffee, Arabica", "($/kg)", "The world price of arabica coffee", "US dollars per kilogram", " US dollars a kilogram", 2)),
    Official("Eurostat", "Economy", eu_ranking(INFLATION, "inflation", "Inflation (% per year)", year_ago=True)),
    Official("Eurostat", "Economy", eu_ranking(UNEMPLOYMENT, "unemployment", "Unemployment (% of labour force)")),
    Official("Eurostat", "Economy", eu_trend(YOUTH, "EU youth unemployment", "Unemployment under age 25 (% of labour force)", "&age=Y_LT25")),
    Official("Eurostat", "Economy", eu_trend(UNEMPLOYMENT, "EU unemployment", "Unemployment (% of labour force)")),
    Official("Our World in Data", "Climate & disasters", warmest_month),
    Official("US Geological Survey", "Climate & disasters", earthquakes),
    Official("Our World in Data", "Climate & disasters", warm_year),
    Official("Eurostat", "Climate & disasters", eu_electricity),
    # One year is often cooler than the last while the climate warms, so never "falls to".
    Official("Our World in Data", "Climate & disasters", owid_trend(
        "temperature-anomaly", "The global temperature above its 1861–1890 average", "Degrees above the 1861–1890 average (°C)", "°C", 2, "Climate & disasters",
        years=170, headline=lambda value, year: f"The world was {value} warmer in {year} than in the late 1800s")),
    Official("Our World in Data", "Climate & disasters", co2_ranking),
    Official("Our World in Data", "Climate & disasters", owid_trend(
        "annual-co2-emissions-per-country", "The world's yearly CO₂ output", "CO₂ emissions (billion tonnes)", " billion tonnes", 1, "Climate & disasters", 1e9)),
    Official("VoteHub", "Politics", opendata.us_approval),
    Official("Eurostat", "Politics", eu_seasons(("migr_asyappctzm", "citizen=TOTAL&sex=T&age=TOTAL&applicant=FRST"), "First-time asylum applications in the EU", "Applications", "Politics")),
    Official("Our World in Data", "Politics", owid_parts(
        "countries-democracies-autocracies-row", {"Liberal democracies": "Liberal democracies", "Electoral democracies": "Electoral democracies",
                                                  "Electoral autocracies": "Electoral autocracies", "Closed autocracies": "Closed autocracies"}, 1955,
        axis="Countries", topic="Politics",
        title=lambda t: f"Democracies number {t['now']['Liberal democracies'] + t['now']['Electoral democracies']:.0f} of the world's {sum(t['now'].values()):.0f} countries in {t['last']}",
        summary=lambda t: f"In {t['last']} there were {t['now']['Liberal democracies']:.0f} liberal and {t['now']['Electoral democracies']:.0f} electoral democracies, and {t['now']['Closed autocracies']:.0f} closed autocracies. The figure goes back to {t['first']}.")),
    Official("Uppsala Conflict Data Program", "War & conflict", opendata.conflict_deaths),
    Official("UNHCR", "World", opendata.refugee_origins),
    Official("Eurostat", "War & conflict", eu_ukrainians),
    Official("Our World in Data", "War & conflict", owid_trend(
        "deaths-in-armed-conflicts", "The number of people killed in armed conflicts", "Deaths, best estimate (thousand)", " thousand", 0, "War & conflict", 1e3, years=40, column="Best estimate")),
    Official("Our World in Data", "War & conflict", owid_parts(
        "number-of-armed-conflicts", {"Intrastate": "Within a country", "Interstate": "Between countries", "Non-state": "Between armed groups", "One-sided violence": "Against civilians"}, 1989,
        axis="Armed conflicts", topic="War & conflict", title=_conflicts,
        summary=lambda t: f"{t['now']['Between countries']:.0f} of them were between countries and {t['now']['Within a country']:.0f} within one country. Others were between armed groups, or attacks on civilians.")),
    Official("Eurostat", "Health", eu_excess_deaths),
    Official("Epoch AI", "Science & tech", opendata.ai_models),
    Official("NASA/JPL", "Science & tech", opendata.asteroids),
    Official("NASA Exoplanet Archive", "Science & tech", opendata.exoplanets),
    Official("GitHub Innovation Graph", "Science & tech", opendata.developers),
    Official("Eurostat", "Science & tech", eu_ai_use),
    Official("Our World in Data", "Society", owid_atlas("coffee-bean-production", "growing coffee", "Green coffee (million tonnes)", " million tonnes", 2, "Society", 1e6)),
    Official("Our World in Data", "Society", owid_atlas("fish-seafood-production", "fish and seafood", "Fish and seafood (million tonnes)", " million tonnes", 2, "Society", 1e6)),
    Official("Our World in Data", "Society", owid_atlas("cocoa-bean-production", "growing cocoa", "Cocoa beans (million tonnes)", " million tonnes", 2, "Society", 1e6)),
    Official("Eurostat", "Society", eu_seasons(("tour_occ_nim", "unit=NR&c_resid=TOTAL&nace_r2=I551-I553"), "Nights spent in EU tourist accommodation", "Nights (million)", "Society", 1e6, 0, " million")),
    Official("Our World in Data", "Society", owid_trend("global-meat-production", "World meat production", "Meat (million tonnes)", " million tonnes", 0, "Society", 1e6)),
    # Yearly numbers, which come out a year or two late, so they stand behind the monthly ones.
    *(Official("World Bank", about[4], lambda code=code: worldbank.fetch_home(code)) for code, about in worldbank.AT_HOME.items()),
    *(Official("World Bank", about[4], lambda code=code: worldbank.fetch_atlas(code)) for code, about in worldbank.ATLAS.items()),
    *(Official("World Bank", race[4], lambda code=code: worldbank.fetch_race(code)) for code, race in worldbank.RACES.items()),
    *(Official("World Bank", about[4], lambda code=code: worldbank.fetch_story(code)) for code, about in worldbank.INDICATORS.items()),
]

DATAVERSE = "SportsDataverse"
# Each day brings one story from three of these groups. Within a group, tables, races and crowds of dots take turns.
SPORTS = {
    "football": [
        Official("Wikipedia", "Sport", games.europe_attacks),
        Official("Wikipedia", "Sport", sport.europe_scorers),
        Official("Wikipedia", "Sport", sport.attack_and_defence("en.1")),
        Official("Wikipedia", "Sport", games.champions_scorers),
        Official("Wikipedia and openfootball", "Sport", sport.best_start("es.1")),
        Official("Wikipedia", "Sport", sport.title_race("en.1")),
        Official("International football results", "Sport", sport.bangladesh_year),
        Official("Wikipedia", "Sport", sport.attack_and_defence("es.1")),
        Official("Wikipedia", "Sport", sport.top_scorers("en.1")),
        Official("Wikipedia and openfootball", "Sport", sport.best_start("en.1")),
        Official("Wikipedia", "Sport", sport.title_race("es.1")),
        Official("International football results", "Sport", sport.home_advantage),
        Official("Wikipedia", "Sport", sport.top_scorers("es.1")),
        *(Official("Wikipedia", "Sport", make(league)) for league in ("it.1", "de.1", "fr.1") for make in (sport.attack_and_defence, sport.top_scorers, sport.title_race)),
        *(Official("Wikipedia and openfootball", "Sport", sport.best_start(league)) for league in ("it.1", "de.1", "fr.1")),
        Official("International football results", "Sport", sport.most_wins),
        Official("International football results", "Sport", sport.world_cup_goals),
        Official("International football results", "Sport", sport.goals_per_match),
    ],
    "basketball": [Official(DATAVERSE, "Sport", make) for make in (games.nba_night, games.nba_leap, games.nba_stars, games.nba_race)],
    "tennis": [Official("Wikipedia", "Sport", make) for make in (games.tennis_money, games.tennis_points("ATP"), games.tennis_points("WTA"))],
    "cricket": [Official("Cricsheet", "Sport", make) for make in (sport.cricket_match("male"), sport.top_batters, sport.cricket_match("female"))],
    "more": [Official("F1DB", "Sport", games.f1_race), Official(DATAVERSE, "Sport", games.nhl_goals), Official("nflverse", "Sport", games.nfl_passers)],
}

# What people talk about. The first list has new numbers every day, the second every month or quarter.
EVERY_DAY = [Official("Wikimedia", "World", popular.most_read), Official("PieBook's headline count", "World", popular.headline_map), Official("Frankfurter", "Economy", popular.currencies)]
EVERY_MONTH = [Official("Wikipedia", "Society", popular.spotify_artists), Official("Wikipedia", "Economy", popular.companies), Official("Wikipedia", "Society", popular.instagram_followers),
               Official("Wikipedia", "Society", popular.youtube_channels)]


# Many places and many sides of life. Each list has something from Asia, Africa, Europe and the Americas, and gives one story a day.
PEOPLE = [Official("UNHCR", "World", globe.refugee_flows), Official("World Bank", "Society", globe.ages("BGD")), Official("OCHA", "World", globe.aid_funding), Official("DATA.GOV.HK", "Society", globe.hong_kong),
          Official("UNHCR", "World", globe.refugee_hosts), Official("World Bank", "Society", globe.ages("JPN")), Official("World Bank", "World", globe.world_growth), Official("data.gov.my", "Health", globe.blood_donors),
          Official("UNHCR", "World", globe.refugees_in_asia), Official("World Bank", "Society", globe.ages("NGA")), Official("UNHCR", "World", globe.refugee_years),
          *(Official("World Bank", "Society", globe.ages(code)) for code in globe.OLD_AND_YOUNG if code not in ("BGD", "JPN", "NGA"))]
WORK = [Official("International Labour Organization", "Economy", globe.inflation_map), Official("GitHub Innovation Graph", "Science & tech", globe.languages), Official("data.gov.sg", "Economy", globe.singapore_cars),
        Official("CISA", "Science & tech", globe.software_holes), Official("International Labour Organization", "Economy", globe.youth_jobs), Official("data.gov.my", "Economy", globe.malaysia_fuel)]
_FOOD = [Official("World Food Programme", "Society", globe.food_prices(place)) for place in globe.MARKETS]
PLANET = [Official("Copernicus", "Climate & disasters", globe.warm_today()), _FOOD[1], Official("Our World in Data", "Society", globe.harvest("rice-production", "rice")), _FOOD[6], Official("Copernicus", "Climate & disasters", globe.warm_today(sea=True)),
          _FOOD[3], Official("GCAT", "Science & tech", globe.launches), _FOOD[2], Official("Our World in Data", "Climate & disasters", globe.seasons), _FOOD[4], Official("Our World in Data", "Society", globe.harvest("wheat-production", "wheat")),
          *(f for n, f in enumerate(_FOOD) if n not in (1, 2, 3, 4, 6))]


def _from(items: list, start: int) -> list:
    """The same list, beginning further on each day."""
    n = start % len(items)
    return items[n:] + items[:n]


def sport_today(today: date) -> list[list[Official]]:
    """Three lists to take one story from each: football, then basketball or tennis, then cricket or another sport.
    What a list can't give comes from the other sports."""
    day = today.toordinal()
    second, third = ("basketball", "tennis") if day % 3 else ("tennis", "basketball"), ("cricket", "more") if day % 2 else ("more", "cricket")
    return [_from(SPORTS["football"], day), *([s for name in names for s in _from(SPORTS[name], day // 2)] for names in (second, third))]


def hot_today(today: date) -> list[list[Official]]:
    """Two lists: one of today's numbers, and one from the monthly tables while they are new."""
    day = today.toordinal()
    daily = _from(EVERY_DAY, day)
    return [daily, [*_from(EVERY_MONTH, day), *daily]]


def world_today(today: date) -> list[list[Official]]:
    """Three lists: people, work and prices, and the planet with its food."""
    day = today.toordinal()
    return [_from(group, day) for group in (PEOPLE, WORK, PLANET)]


def digs_this_week(today: date) -> list[Official]:
    return [Official(provider, "Digs", make) for provider, make in digs.this_week(today)]


def every_story() -> list[Official]:
    return [*digs_this_week(date.today()), *STORIES, *PEOPLE, *WORK, *PLANET, *(s for group in SPORTS.values() for s in group), *EVERY_DAY, *EVERY_MONTH]
