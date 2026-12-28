"""Official statistics from the World Bank's open data (CC BY 4.0, no key needed)."""
from datetime import date

from .figure import build_figure
from .http import request_json
from .stats import check_fresh, check_plausible, race_story, the, trend_story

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

# Races whose order changes over the years.
ORDERS = ("SP.POP.TOTL", "NY.GDP.MKTP.CD", "IP.PAT.RESD", "SM.POP.RHCR.EA")

# One number for every country, drawn as a map or as a crowd of dots.
# what (starts a headline), axis title, text after a value, decimals, topic, chart
ATLAS = {
    "SP.DYN.LE00.IN": ("Life expectancy", "Life expectancy (years)", " years", 1, "Health", "map"),
    "SP.DYN.TFRT.IN": ("The number of births per woman", "Births per woman", "", 1, "Society", "swarm"),
    "IT.NET.USER.ZS": ("Internet use", "Internet users (% of population)", "%", 0, "Science & tech", "map"),
    "SG.GEN.PARL.ZS": ("Women's share of parliament seats", "Seats held by women (%)", "%", 0, "Politics", "swarm"),
    "MS.MIL.XPND.GD.ZS": ("Military spending", "Military spending (% of GDP)", "% of GDP", 1, "War & conflict", "map"),
    "EN.GHG.CO2.PC.CE.AR5": ("CO\u2082 per person", "CO\u2082 emissions (tonnes per person)", " tonnes", 2, "Climate & disasters", "swarm"),
    "FP.CPI.TOTL.ZG": ("Inflation", "Inflation (% per year)", "%", 1, "Economy", "map"),
    "EN.ATM.PM25.MC.M3": ("Air pollution", "Fine dust, PM2.5 (micrograms per cubic metre)", " micrograms", 0, "Climate & disasters", "map"),
    "SP.URB.TOTL.IN.ZS": ("The share of people living in cities", "Urban population (% of total)", "%", 0, "World", "map"),
    "TX.VAL.TECH.MF.ZS": ("The high-tech share of factory exports", "High-tech goods (% of manufactured exports)", "%", 1, "Science & tech", "map"),
    "AG.LND.FRST.ZS": ("The share of land covered by forest", "Forest area (% of land)", "%", 1, "Climate & disasters", "map"),
    "SH.DYN.MORT": ("The number of children who die before the age of five", "Deaths per 1,000 births", " per 1,000 births", 0, "Health", "swarm"),
    "SL.TLF.CACT.FE.ZS": ("The share of women who work or look for work", "Women aged 15 and over in the labour force (%)", "%", 0, "Society", "map"),
    "SL.UEM.1524.ZS": ("Youth unemployment", "Unemployment, ages 15 to 24 (%)", "%", 1, "Economy", "swarm"),
    "GB.XPD.RSDV.GD.ZS": ("Spending on research", "Research and development (% of GDP)", "% of GDP", 2, "Science & tech", "swarm"),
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
    # Seven regions make seven tangled lines, so those show then and now. Among countries, the order is the story.
    return race_story(lines, chart="slope" if places is REGIONS else "rank" if code in ORDERS else "line", what=what, axis=axis, unit=unit, digits=digits, topic=topic, source="the World Bank", note=REGION_NOTE if places is REGIONS else "",
                      url=f"https://data.worldbank.org/indicator/{code}?locations={'-'.join(places)}&end={end}", excerpt=f"World Bank indicator {code}, since 2000: {', '.join(lines)}.")


RECENT = 10  # years in which overtaking a neighbour is still news


def home_headline(what: str, at: dict[str, dict[str, float]], shared: list[str], show) -> str:
    """What is most telling about Bangladesh's own numbers: a neighbour it passed lately, a record, or the latest change.

    The neighbour is whichever one the data points to, never always the same."""
    mine = at["Bangladesh"]
    years = sorted(mine)
    last, now = years[-1], mine[years[-1]]
    passed = []
    for name, theirs in at.items():
        ahead = [mine[y] > theirs[y] for y in shared]
        turn = next((n for n in range(len(shared) - 1, 0, -1) if ahead[n] != ahead[n - 1]), None) if name != "Bangladesh" else None
        # The last time they changed places, so it has held ever since. Ties are no overtaking.
        if turn is not None and int(shared[-1]) - int(shared[turn]) <= RECENT and mine[shared[-1]] != theirs[shared[-1]] and mine[shared[turn - 1]] != theirs[shared[turn - 1]]:
            passed.append((shared[turn], name, ahead[turn]))
    if passed:
        year, name, above = max(passed)
        return f"{what} {'rose above' if above else 'fell below'} {name}'s level in {year}, " + (f"at {show(now)}" if year == last else f"and stood at {show(now)} in {last}")
    before = [mine[y] for y in years[:-1]]
    if now > max(before) or now < min(before):
        return f"{what} {'reached a record' if now > max(before) else 'fell to a record low of'} {show(now)} in {last}, from {show(mine[years[0]])} in {years[0]}"
    if now == before[-1]:
        return f"{what} stayed at {show(now)} in {last}"
    return f"{what} {'rose' if now > before[-1] else 'fell'} to {show(now)} in {last}, from {show(before[-1])} a year earlier"


def home_story(lines: dict[str, list[tuple[str, float]]], code: str, today=None) -> dict:
    """Bangladesh beside its neighbours. Its own newest number counts, also when a neighbour reports later."""
    what, axis, unit, digits, topic, _ = AT_HOME[code]
    shared = sorted(set.intersection(*({year for year, _ in points} for points in lines.values())))
    if len(lines) < 4 or "Bangladesh" not in lines or len(shared) < 5:
        raise ValueError("not enough data")
    first, both = shared[0], shared[-1]
    at = {name: {year: round(value, digits) for year, value in points if year >= first} for name, points in lines.items()}
    last = max(at["Bangladesh"])
    check_fresh(last, today or date.today())
    check_plausible([v for years in at.values() for v in years.values()])
    show = lambda v: f"{v:,.{digits}f}{unit}"
    order = sorted(at, key=lambda n: -at[n][both])
    place = order.index("Bangladesh") + 1
    middle = "" if place in (1, len(order)) else f" Bangladesh was number {place}."
    return {
        "topic": topic, "newest": int(last), "title": home_headline(what, at, shared, show),
        "summary": f"In {both}, the newest year with numbers for all {len(order)} South Asian countries compared, {order[0]} had the highest figure, at {show(at[order[0]][both])}, and {order[-1]} the lowest, at {show(at[order[-1]][both])}.{middle} "
                   f"Bangladesh was at {show(at['Bangladesh'][first])} in {first}. Data: World Bank, CC BY 4.0.",
        "url": f"https://data.worldbank.org/indicator/{code}?locations=BD-IN-PK-NP-LK&end={last}", "excerpt": f"World Bank indicator {code}, {first} to {last}: {', '.join(at)}.",
        "figure": build_figure("line", [{"x": year, "y": at[name][year], "series": name} for name in at for year in sorted(at[name])], "Year", axis),
    }


def fetch_home(code: str) -> dict:
    res = request_json(f"https://api.worldbank.org/v2/country/{';'.join(NEIGHBOURS)}/indicator/{code}?format=json&per_page=900&date=2000:{date.today().year}", timeout=40)
    lines = {name: [] for name in NEIGHBOURS.values()}
    for r in res[1] or []:
        if r["value"] is not None and r["countryiso3code"] in NEIGHBOURS:
            lines[NEIGHBOURS[r["countryiso3code"]]].append((r["date"], float(r["value"]) / AT_HOME[code][5]))
    return home_story({name: sorted(points) for name, points in lines.items() if len(points) >= 5}, code)


def atlas_story(values: dict[str, float], code: str, year: str, today=None) -> dict:
    """All countries in one year. Bangladesh's place is always told."""
    what, axis, unit, digits, topic, chart = ATLAS[code]
    check_fresh(year, today or date.today())
    if len(values) < 60:
        raise ValueError(f"only {len(values)} countries have a number for {year}")
    # A few countries far from all others are often real, such as runaway inflation, so only impossible sizes are refused.
    if max(map(abs, values.values())) > 100_000:
        raise ValueError("a number looks wrong")
    rows = [{"x": name, "y": round(value, digits) if digits else round(value)} for name, value in sorted(values.items(), key=lambda v: -v[1])]
    show = lambda r: f"{r['y']:,.{digits}f}{unit}"
    top, bottom, middle = rows[0], rows[-1], rows[len(rows) // 2]
    at = next((i for i, r in enumerate(rows) if r["x"] == "Bangladesh"), None)
    alone = rows[1]["y"] < top["y"] and rows[-2]["y"] > bottom["y"]  # nobody shares first or last place
    ends = (f"is highest in {the(top['x'])}, at {show(top)}, and lowest in {the(bottom['x'])}, at {show(bottom)}" if alone
            else f"reaches {show(top)} in {the(top['x'])} and is as low as {show(bottom)} in {the(bottom['x'])}")
    home = "" if at is None else f"Bangladesh, at {show(rows[at])}, is number {at + 1} of {len(rows)} countries. "
    return {
        "topic": topic, "title": f"{what} {ends}",
        "summary": f"{home}Half of all countries were above {show(middle)} in {year}. Countries with fewer than a million people are left out. Data: World Bank, CC BY 4.0.",
        "url": f"https://data.worldbank.org/indicator/{code}?view={chart}&year={year}", "excerpt": f"World Bank indicator {code}, {len(rows)} countries, {year}.",
        "figure": build_figure(chart, rows, "Country", axis),
    }


def fetch_atlas(code: str) -> dict:
    from . import compare  # it reads this module's neighbours, so not at the top
    table, small = compare.load(f"wb:{code}"), compare.small_countries()
    years = {}
    for country, values in table.values.items():
        if len(country) == 3 and country not in small:
            for year in values:
                years.setdefault(year, []).append(country)
    # The newest year that nearly as many countries have reported as ever do.
    year = max(y for y, c in years.items() if len(c) >= 0.8 * max(map(len, years.values())))
    return atlas_story({table.places[c]: table.values[c][year] for c in years[year]}, code, str(year))
