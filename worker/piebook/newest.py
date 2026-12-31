"""Numbers by country that already include last year, when the big yearly collections still end the year before.

They are offered beside the World Bank's and Our World in Data's (compare.py), so stories about a country's past, and
creative ones, don't stop a year or two ago. All of it is CC BY 4.0. Checked on 1 January 2027.
"""
import re
from collections import defaultdict
from datetime import date

from . import globe
from .http import request_json

FIRST = 2000
MONTHS_NEEDED = 6  # a year with fewer months published says too little
SOURCES = {
    "now:inflation": (r"inflation|consumer price|cost of living|price (rise|increase|growth)", "Inflation, consumer prices", "% a year"),
    "now:unemployment": (r"unemploy|jobless|out of work", "Unemployment rate", "% of labour force"),
    "now:refugees-from": (r"refugee|asylum|displace|fled", "Refugees by country of origin", "people"),
    "now:refugees-in": (r"refugee|asylum|host", "Refugees by country where they live", "people"),
}


def offers(topic: str) -> list[dict]:
    # "Youth unemployment" and "food inflation" are other things.
    if re.search(r"\b(youth|young|female|male|women|men|food|energy|long.term)\b", topic, re.I):
        return []
    return [{"slug": slug, "title": title, "about": "", "unit": unit, "newest": date.today().year - 1, "places": 150}
            for slug, (words, title, unit) in SOURCES.items() if re.search(words, topic, re.I)]


def inflation_rows(rows: list[dict], names: dict[str, str], today: date) -> list[tuple]:
    """Each year is the average of its months."""
    months = defaultdict(list)
    for r in rows:
        if r["classif1"] == "COI_COICOP_CP01T12" and r["ref_area"] in names and r["obs_value"]:
            months[r["ref_area"], int(r["time"][:4])].append(float(r["obs_value"]))
    return [(names[c], c, y, sum(v) / len(v)) for (c, y), v in sorted(months.items()) if len(v) >= MONTHS_NEEDED and y < today.year]


def refugee_rows(rows: list[dict], side: str, names: dict[str, str], today: date) -> list[tuple]:
    people = lambda v: int(v) if str(v).isdigit() else 0
    # Zero can also mean that nobody counted.
    return [(names[r[side]], r[side], int(r["year"]), float(people(r["refugees"]))) for r in rows if r[side] in names and people(r["refugees"]) and int(r["year"]) < today.year]


def load(slug: str, names: dict[str, str]) -> dict:
    """What compare.Table needs, and what readers should know about the newest year."""
    today, (_, title, unit) = date.today(), SOURCES[slug]
    if slug == "now:inflation":
        rows = inflation_rows(globe._ilo("CPI_NCYR_COI_RT_M", FIRST, "&classif1=COI_COICOP_CP01T12"), names, today)
        credit, url, note = "International Labour Organization, CC BY 4.0", "https://ilostat.ilo.org/topics/prices/", "Each year is the average of its months; for {year}, of the months published so far."
    elif slug == "now:unemployment":
        found = globe._ilo("UNE_2EAP_SEX_AGE_RT_A", 1991, "&sex=SEX_T&classif1=AGE_YTHADULT_YGE15")
        rows = [(names[r["ref_area"]], r["ref_area"], int(r["time"]), float(r["obs_value"])) for r in found if r["ref_area"] in names and r["obs_value"] and int(r["time"]) < today.year]
        credit, url, note = "International Labour Organization, modelled estimates, CC BY 4.0", "https://ilostat.ilo.org/topics/unemployment-and-labour-underutilization/", "The numbers are estimates by the International Labour Organization."
    else:
        side = "coo" if slug.endswith("from") else "coa"
        found = request_json(f"https://api.unhcr.org/population/v1/population/?limit=20000&yearFrom={FIRST}&yearTo={today.year}&{side}_all=true", timeout=60)["items"]
        rows = refugee_rows(found, side, names, today)
        credit, url, note = "UNHCR Refugee Population Statistics Database, CC BY 4.0", globe.UNHCR, "Palestinian refugees helped by UNRWA are counted separately."
        if rows and today < date(max(r[2] for r in rows) + 1, 6, 1):
            note += " The numbers for {year} are those of the middle of the year."
    if not rows:
        raise ValueError("it has no numbers for countries")
    return {"title": title, "unit": unit, "credit": credit, "rows": rows, "url": url, "note": note.format(year=max(r[2] for r in rows))}
