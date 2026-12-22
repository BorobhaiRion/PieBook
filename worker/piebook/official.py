"""Official numbers with open licences. Each entry in STORIES makes one story and needs no key.

Checked in December 2026 and left out: WHO (no commercial use, no changes) and the IMF
(commercial use needs permission, no automated bulk downloads).
"""
import csv
import io
from datetime import date, timedelta
from itertools import zip_longest

from . import worldbank
from .figure import build_figure
from .http import request, request_json
from .stats import check_fresh, ranking_story, spoken, trend_story

# ----------------------------------------------------------------- Eurostat
# Reuse allowed, commercial too, with credit: https://ec.europa.eu/eurostat/help/copyright-notice
EUROSTAT = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data"
# The ten largest EU countries by population.
LARGEST = {"DE": "Germany", "FR": "France", "IT": "Italy", "ES": "Spain", "PL": "Poland",
           "RO": "Romania", "NL": "Netherlands", "BE": "Belgium", "CZ": "Czechia", "PT": "Portugal"}
INFLATION = ("prc_hicp_minr", "unit=RCH_A&coicop18=TOTAL")
UNEMPLOYMENT = ("une_rt_m", "s_adj=SA&age=TOTAL&unit=PC_ACT&sex=T")
YOUTH = ("une_rt_m", "s_adj=SA&age=Y_LT25&unit=PC_ACT&sex=T")


def read_eurostat(res: dict) -> dict[str, dict[str, float]]:
    """JSON-stat to {country: {month: value}}. Every dimension but place and time has one entry."""
    places, months = (sorted(res["dimension"][d]["category"]["index"].items(), key=lambda i: i[1]) for d in ("geo", "time"))
    if res["size"][-2:] != [len(places), len(months)] or any(n != 1 for n in res["size"][:-2]):
        raise ValueError("Eurostat changed the shape of this dataset")
    return {place: {month: res["value"][str(p * len(months) + m)] for month, m in months if str(p * len(months) + m) in res["value"]}
            for place, p in places}


def _eurostat(dataset, places: list[str], months: int) -> dict:
    code, query = dataset
    geo = "&".join(f"geo={p}" for p in places)
    return read_eurostat(request_json(f"{EUROSTAT}/{code}?{query}&{geo}&lastTimePeriod={months}", timeout=30))


def _eurostat_link(dataset, view: str, month: str, extra="") -> str:
    return f"https://ec.europa.eu/eurostat/databrowser/view/{dataset[0]}/default/{view}?lang=en&time={month}{extra}"


def eu_trend(dataset, name, axis, extra=""):
    def make():
        points = sorted(_eurostat(dataset, ["EU27_2020"], 24)["EU27_2020"].items())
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


# --------------------------------------------------- European Central Bank
# Free to use when the ECB is named: https://www.ecb.europa.eu/services/disclaimer/html/index.en.html
def euro_rate():
    raw = request("https://data-api.ecb.europa.eu/service/data/EXR/M.USD.EUR.SP00.A?lastNObservations=24&format=csvdata", timeout=30)
    points = [(r["TIME_PERIOD"], float(r["OBS_VALUE"])) for r in csv.DictReader(io.StringIO(raw.decode("utf-8")))]
    return trend_story(points, name="The euro", axis="US dollars per euro, monthly average", unit=" US dollars", digits=3, topic="Economy",
                       source="the European Central Bank", excerpt="ECB reference exchange rate EXR.M.USD.EUR.SP00.A.",
                       url=f"https://data.ecb.europa.eu/data/datasets/EXR/EXR.M.USD.EUR.SP00.A?month={points[-1][0]}")


# ------------------------------------------------------- Our World in Data
# Their own work is CC BY 4.0, but each original provider keeps its own terms, so check those every time.
OWID = "https://ourworldindata.org/grapher"
OPEN_LICENCES = ("cc by 4.0", "cc by 3.0", "creative commons by 4.0", "public domain", "open government licen")


def is_open(licence: str | None) -> bool:
    text = (licence or "").lower()
    # "CC BY-NC" and "CC BY-ND" must not pass as "CC BY".
    return "by-" not in text and text.startswith(OPEN_LICENCES)


def _owid(chart: str) -> tuple[list[dict], str]:
    """A chart's rows, and how to credit whoever made the data."""
    column = next(iter(request_json(f"{OWID}/{chart}.metadata.json")["columns"].values()))
    if not column["fullMetadata"].startswith("https://api.ourworldindata.org/"):
        raise ValueError("unexpected metadata address")
    origins = request_json(column["fullMetadata"]).get("origins") or []
    closed = [o.get("producer") for o in origins if not is_open((o.get("license") or {}).get("name"))]
    if closed or not origins:
        raise ValueError(f"licence is not open: {closed or 'no provider named'}")
    rows = csv.reader(io.StringIO(request(f"{OWID}/{chart}.csv?csvType=full").decode("utf-8")))
    next(rows)
    # An unfinished year is not comparable with whole ones.
    data = [{"place": r[0], "code": r[1], "year": r[2], "value": float(r[3])} for r in rows
            if r[3] and r[2].isdigit() and int(r[2]) < date.today().year]
    credit = column["citationShort"].split(" – ")[0]
    return data, f"Data: {credit}, processed by Our World in Data."


def owid_trend(chart, name, axis, unit, digits, topic, scale=1.0, years=30, headline=None):
    def make():
        data, credit = _owid(chart)
        points = sorted((d["year"], d["value"] / scale) for d in data if d["code"] == "OWID_WRL")[-years:]
        if not points:
            raise ValueError("no world total")
        return trend_story(points, name=name, axis=axis, unit=unit, digits=digits, topic=topic, source="Our World in Data", credit=credit, headline=headline,
                           url=f"{OWID}/{chart}?tab=chart&time={points[0][0]}..{points[-1][0]}&country=~OWID_WRL",
                           excerpt=f"Our World in Data chart {chart}, world.")
    return make


def _the(country: str) -> str:
    return f"the {country}" if country.startswith("United ") else country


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
                           f"followed by {_the(r[1]['x'])} with {r[1]['y']} billion and {_the(r[2]['x'])} with {r[2]['y']} billion. {credit}"),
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
PROVIDERS = {
    "Eurostat": [
        eu_trend(INFLATION, "EU inflation", "Inflation (% per year)"),
        eu_ranking(UNEMPLOYMENT, "unemployment", "Unemployment (% of labour force)"),
        eu_trend(UNEMPLOYMENT, "EU unemployment", "Unemployment (% of labour force)"),
        eu_ranking(INFLATION, "inflation", "Inflation (% per year)", year_ago=True),
        eu_trend(YOUTH, "EU youth unemployment", "Unemployment under age 25 (% of labour force)", "&age=Y_LT25"),
    ],
    "European Central Bank": [euro_rate],
    "US Geological Survey": [earthquakes],
    "Our World in Data": [
        # One year is often cooler than the last while the climate warms, so never "falls to".
        owid_trend("temperature-anomaly", "The global temperature above its 1861–1890 average", "Degrees above the 1861–1890 average (°C)", "°C", 2, "Climate & disasters",
                   years=50, headline=lambda value, year: f"The world was {value} warmer in {year} than in the late 1800s"),
        co2_ranking,
        owid_trend("annual-co2-emissions-per-country", "The world's yearly CO₂ output", "CO₂ emissions (billion tonnes)", " billion tonnes", 1, "Climate & disasters", 1e9),
        owid_trend("global-meat-production", "World meat production", "Meat (million tonnes)", " million tonnes", 0, "Society", 1e6),
    ],
    "World Bank": [lambda code=code: worldbank.fetch_story(code) for code in worldbank.INDICATORS],
}

# Taking turns gives each run a mix instead of five stories from one provider.
STORIES = [pair for turn in zip_longest(*([(name, make) for make in makers] for name, makers in PROVIDERS.items())) for pair in turn if pair]
