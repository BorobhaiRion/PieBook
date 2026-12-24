"""Official statistics from the World Bank's open data (CC BY 4.0, no key needed)."""
from datetime import date

from .figure import build_figure
from .http import request_json
from .stats import check_fresh, check_plausible, race_story, trend_story

# code: (what it measures, axis title, text after a value, decimals, topic)
INDICATORS = {
    "FP.CPI.TOTL.ZG": ("World inflation", "Inflation (% per year)", "%", 1, "Economy"),
    "SP.DYN.LE00.IN": ("Global life expectancy", "Life expectancy (years)", " years", 1, "Health"),
    "IT.NET.USER.ZS": ("The share of people using the internet", "Internet users (% of population)", "%", 1, "Science & tech"),
    "NY.GDP.MKTP.KD.ZG": ("World economic growth", "GDP growth (% per year)", "%", 1, "Economy"),
    "SP.DYN.IMRT.IN": ("Global infant mortality", "Infant deaths per 1,000 births", " per 1,000 births", 1, "Health"),
    "SP.DYN.TFRT.IN": ("The global fertility rate", "Births per woman", " births per woman", 2, "Society"),
    "EG.ELC.ACCS.ZS": ("The share of people with electricity", "Access to electricity (% of population)", "%", 1, "Society"),
    "SP.URB.TOTL.IN.ZS": ("The share of people living in cities", "Urban population (% of total)", "%", 1, "Society"),
    "SL.UEM.TOTL.ZS": ("World unemployment", "Unemployment (% of labour force)", "%", 1, "Economy"),
    "NE.EXP.GNFS.ZS": ("The export share of the world economy", "Exports (% of GDP)", "%", 1, "Economy"),
    "SP.POP.GROW": ("World population growth", "Population growth (% per year)", "%", 2, "World"),
    "AG.LND.FRST.ZS": ("The share of land covered by forest", "Forest area (% of land)", "%", 2, "Climate & disasters"),
    "SG.GEN.PARL.ZS": ("Women's share of seats in parliaments worldwide", "Seats held by women (%)", "%", 1, "Politics"),
    "SM.POP.RHCR.EA": ("The number of refugees worldwide", "Refugees (million)", " million", 1, "War & conflict"),
    "IP.PAT.RESD": ("The number of patent applications worldwide", "Patent applications by residents (million)", " million", 2, "Science & tech"),
    "SH.IMM.MEAS": ("The share of children vaccinated against measles", "Children vaccinated (%)", "%", 1, "Health"),
    "SH.TBS.INCD": ("The world's tuberculosis rate", "New cases per 100,000 people", " cases per 100,000 people", 0, "Health"),
}
YEARS = 20
SCALE = {"SM.POP.RHCR.EA": 1e6, "IP.PAT.RESD": 1e6}

REGIONS = {"EAS": "East Asia & Pacific", "ECS": "Europe & Central Asia", "LCN": "Latin America & Caribbean", "MEA": "Middle East & North Africa",
           "NAC": "North America", "SAS": "South Asia", "SSF": "Sub-Saharan Africa"}
REGION_NOTE = "The World Bank counts Afghanistan and Pakistan with the Middle East and North Africa."
GIANTS = {"IND": "India", "CHN": "China", "USA": "United States", "IDN": "Indonesia", "PAK": "Pakistan", "NGA": "Nigeria"}
ECONOMIES = {"USA": "United States", "CHN": "China", "DEU": "Germany", "JPN": "Japan", "IND": "India", "GBR": "United Kingdom"}

# what, axis title, text after a value, decimals, topic, places, divide by
RACES = {
    "SP.POP.TOTL": ("Population", "People (million)", " million", 0, "World", GIANTS, 1e6),
    "NY.GDP.MKTP.CD": ("The size of the economy", "GDP (trillion US dollars)", " trillion dollars", 1, "World", ECONOMIES, 1e12),
    "SP.POP.GROW": ("Population growth", "Population growth (% per year)", "%", 1, "World", REGIONS, 1),
    "SG.GEN.PARL.ZS": ("Women's share of parliament seats", "Seats held by women (%)", "%", 1, "Politics", REGIONS, 1),
    "SM.POP.RHCR.EA": ("The number of refugees taken in", "Refugees (million)", " million", 1, "War & conflict",
                       {"DEU": "Germany", "TUR": "Türkiye", "IRN": "Iran", "UGA": "Uganda", "PAK": "Pakistan", "TCD": "Chad"}, 1e6),
    "SL.UEM.TOTL.ZS": ("Unemployment", "Unemployment (% of labour force)", "%", 1, "Economy", REGIONS, 1),
    "EN.GHG.CO2.PC.CE.AR5": ("CO₂ per person", "CO₂ emissions (tonnes per person)", " tonnes", 1, "Climate & disasters", ECONOMIES, 1),
    "AG.LND.FRST.ZS": ("The share of land covered by forest", "Forest area (% of land)", "%", 1, "Climate & disasters", REGIONS, 1),
    "SP.DYN.LE00.IN": ("Life expectancy", "Life expectancy (years)", " years", 1, "Health", REGIONS, 1),
    "SH.IMM.MEAS": ("Measles vaccination", "Children vaccinated (%)", "%", 1, "Health", REGIONS, 1),
    "SH.TBS.INCD": ("The tuberculosis rate", "New cases per 100,000 people", " per 100,000", 0, "Health", REGIONS, 1),
    "IT.NET.USER.ZS": ("Internet use", "Internet users (% of population)", "%", 1, "Science & tech", REGIONS, 1),
    "IP.PAT.RESD": ("The number of patent applications", "Patent applications by residents (thousand)", " thousand", 0, "Science & tech", ECONOMIES, 1e3),
    "EG.ELC.ACCS.ZS": ("Access to electricity", "People with electricity (%)", "%", 1, "Society", REGIONS, 1),
    "SP.DYN.TFRT.IN": ("The number of births per woman", "Births per woman", " births per woman", 1, "Society", REGIONS, 1),
}

# Bangladesh beside its neighbours: what (as it starts a headline), axis title, text after a value, decimals, topic, divide by
NEIGHBOURS = {"BGD": "Bangladesh", "IND": "India", "PAK": "Pakistan", "NPL": "Nepal", "LKA": "Sri Lanka"}
AT_HOME = {
    "NY.GDP.PCAP.CD": ("Income per person in Bangladesh", "GDP per person (US dollars)", " dollars", 0, "Economy", 1),
    "SP.DYN.LE00.IN": ("Life expectancy in Bangladesh", "Life expectancy (years)", " years", 1, "Health", 1),
    "BX.TRF.PWKR.CD.DT": ("Money sent home to Bangladesh by workers abroad", "Remittances received (billion US dollars)", " billion dollars", 1, "Economy", 1e9),
    "SL.TLF.CACT.FE.ZS": ("The share of women in Bangladesh who work or look for work", "Women aged 15 and over in the labour force (%)", "%", 1, "Society", 1),
    "IT.NET.USER.ZS": ("Internet use in Bangladesh", "Internet users (% of population)", "%", 1, "Science & tech", 1),
    "SP.DYN.TFRT.IN": ("The number of births per woman in Bangladesh", "Births per woman", "", 1, "Society", 1),
    "EN.GHG.CO2.PC.CE.AR5": ("CO\u2082 per person in Bangladesh", "CO\u2082 emissions (tonnes per person)", " tonnes", 2, "Climate & disasters", 1),
}


def make_story(code: str, series: list[tuple[str, float]], today=None) -> dict:
    """Builds a story from (year, value) pairs, oldest first."""
    name, axis, unit, digits, topic = INDICATORS[code]
    return trend_story(series, name=name, axis=axis, unit=unit, digits=digits, topic=topic, source="the World Bank", today=today,
                       url=f"https://data.worldbank.org/indicator/{code}?locations=1W&end={series[-1][0]}",
                       excerpt=f"World Bank indicator {code}, world total, {series[0][0]} to {series[-1][0]}.")


def fetch_story(code: str) -> dict:
    res = request_json(
        f"https://api.worldbank.org/v2/country/WLD/indicator/{code}?format=json&per_page=70", timeout=30)
    series = [(r["date"], float(r["value"]) / SCALE.get(code, 1)) for r in reversed(res[1] or []) if r["value"] is not None]
    if len(series) < 5:
        raise ValueError("not enough data")
    return make_story(code, series[-YEARS:])


def fetch_race(code: str) -> dict:
    """One indicator in several regions or countries since 2000."""
    what, axis, unit, digits, topic, places, scale = RACES[code]
    res = request_json(f"https://api.worldbank.org/v2/country/{';'.join(places)}/indicator/{code}?format=json&per_page=900&date=2000:{date.today().year}", timeout=40)
    lines = {name: [] for name in places.values()}
    for r in reversed(res[1] or []):
        name = places.get(r["countryiso3code"]) or places.get(r["country"]["id"])
        if name and r["value"] is not None:
            lines[name].append((r["date"], float(r["value"]) / scale))
    lines = {name: sorted(points) for name, points in lines.items() if len(points) >= 5}
    end = max((points[-1][0] for points in lines.values()), default="")
    return race_story(lines, what=what, axis=axis, unit=unit, digits=digits, topic=topic, source="the World Bank", note=REGION_NOTE if places is REGIONS else "",
                      url=f"https://data.worldbank.org/indicator/{code}?locations={'-'.join(places)}&end={end}", excerpt=f"World Bank indicator {code}, since 2000: {', '.join(lines)}.")


def home_story(lines: dict[str, list[tuple[str, float]]], code: str, today=None) -> dict:
    """Bangladesh against its neighbours, in the newest year all of them have."""
    what, axis, unit, digits, topic, _ = AT_HOME[code]
    shared = sorted(set.intersection(*({year for year, _ in points} for points in lines.values())))
    if len(lines) < 4 or "Bangladesh" not in lines or len(shared) < 5:
        raise ValueError("not enough data")
    first, last = shared[0], shared[-1]
    check_fresh(last, today or date.today())
    at = {name: {year: round(value, digits) for year, value in points if year in shared} for name, points in lines.items()}
    check_plausible([v for years in at.values() for v in years.values()])
    show = lambda v: f"{v:,.{digits}f}{unit}"
    order = sorted(at, key=lambda n: -at[n][last])
    here, rival = at["Bangladesh"][last], at["India"][last] if "India" in at else None
    beside = f", against {show(rival)} in India" if rival is not None else ""
    return {
        "topic": topic, "title": f"{what} was {show(here)} in {last}{beside}",
        "summary": f"{order[0]} had the highest figure of the {len(order)} South Asian countries compared, at {show(at[order[0]][last])}, and {order[-1]} the lowest, at {show(at[order[-1]][last])}. "
                   f"Bangladesh was at {show(at['Bangladesh'][first])} in {first}. Data: World Bank, CC BY 4.0.",
        "url": f"https://data.worldbank.org/indicator/{code}?locations=BD-IN-PK-NP-LK&end={last}", "excerpt": f"World Bank indicator {code}, {first} to {last}: {', '.join(at)}.",
        "figure": build_figure("line", [{"x": year, "y": at[name][year], "series": name} for name in at for year in shared], "Year", axis),
    }


def fetch_home(code: str) -> dict:
    res = request_json(f"https://api.worldbank.org/v2/country/{';'.join(NEIGHBOURS)}/indicator/{code}?format=json&per_page=900&date=2000:{date.today().year}", timeout=40)
    lines = {name: [] for name in NEIGHBOURS.values()}
    for r in res[1] or []:
        if r["value"] is not None and r["countryiso3code"] in NEIGHBOURS:
            lines[NEIGHBOURS[r["countryiso3code"]]].append((r["date"], float(r["value"]) / AT_HOME[code][5]))
    return home_story({name: sorted(points) for name, points in lines.items() if len(points) >= 5}, code)
