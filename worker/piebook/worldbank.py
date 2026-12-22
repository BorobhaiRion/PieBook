"""Official statistics from the World Bank's open data (CC BY 4.0, no key needed)."""
from .figure import build_figure, trend_strength
from .http import request_json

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
    "SP.POP.GROW": ("World population growth", "Population growth (% per year)", "%", 2, "Society"),
    "AG.LND.FRST.ZS": ("The share of land covered by forest", "Forest area (% of land)", "%", 2, "Climate & disasters"),
}
YEARS = 20


def make_story(code: str, series: list[tuple[str, float]]) -> dict:
    """Builds a story from (year, value) pairs, oldest first."""
    name, axis, unit, digits, topic = INDICATORS[code]
    rows = [{"x": year, "y": round(value, digits)} for year, value in series]
    first, prev, last = rows[0], rows[-2], rows[-1]
    show = lambda r: f"{r['y']:.{digits}f}{unit}"
    if last["y"] == prev["y"]:
        verb, change = "holds at", f"unchanged from {prev['x']}"
    elif last["y"] > prev["y"]:
        verb, change = "rises to", f"up from {show(prev)} in {prev['x']}"
    else:
        verb, change = "falls to", f"down from {show(prev)} in {prev['x']}"
    high, low = max(rows, key=lambda r: r["y"]), min(rows, key=lambda r: r["y"])

    years = [int(r["x"]) for r in rows]
    unbroken = years == list(range(years[0], years[-1] + 1))
    projected = unbroken and len(rows) >= 12 and trend_strength([r["y"] for r in rows]) >= 0.9
    summary = (
        f"{name} was {show(last)} in {last['x']}, {change}, according to World Bank data. "
        f"Since {first['x']} the highest value was {show(high)} ({high['x']}) and the lowest {show(low)} ({low['x']})."
    )
    if projected:
        summary += " The dashed forecast extends that trend. It is PieBook's estimate, not a World Bank forecast."
    return {
        "topic": topic,
        "url": f"https://data.worldbank.org/indicator/{code}?locations=1W&end={last['x']}",
        "title": f"{name} {verb} {show(last)} in {last['x']}",
        "summary": summary,
        "excerpt": f"World Bank indicator {code}, world total, {first['x']} to {last['x']}.",
        "figure": build_figure("forecast" if projected else "line", rows, "Year", axis),
    }


def fetch_story(code: str) -> dict:
    res = request_json(
        f"https://api.worldbank.org/v2/country/WLD/indicator/{code}?format=json&per_page=70", timeout=30)
    series = [(r["date"], float(r["value"])) for r in reversed(res[1] or []) if r["value"] is not None]
    if len(series) < 5:
        raise ValueError(f"{code}: not enough data")
    return make_story(code, series[-YEARS:])
