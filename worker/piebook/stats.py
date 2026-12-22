"""Builds stories from official numbers. No AI: the wording comes from the numbers themselves."""
from datetime import date

from .figure import build_figure, trend_strength

MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")


def spoken(label: str) -> str:
    """"2026-11" reads as "November 2026"; years stay as they are."""
    return f"{MONTHS[int(label[5:]) - 1]} {label[:4]}" if len(label) == 7 else label


def spoken_date(iso: str) -> str:
    """"2026-12-22T09:00:00Z" reads as "22 December 2026"."""
    return f"{int(iso[8:10])} {spoken(iso[:7])}"


def check_fresh(label: str, today: date) -> None:
    """Agencies retire datasets without removing them. Old numbers must not run as news."""
    if len(label) == 7:
        age, limit, unit = (today.year - int(label[:4])) * 12 + today.month - int(label[5:]), 4, "months"
    else:
        age, limit, unit = today.year - int(label), 3, "years"
    if age > limit:
        raise ValueError(f"newest number is from {label}, {age} {unit} ago")


def trend_story(points, *, name, axis, unit, digits, topic, source, url, excerpt, credit="", headline=None, today=None) -> dict:
    """One measure over time, from (year or month, value) pairs, oldest first.

    headline(value, when) replaces the usual "rises to" where that would mislead."""
    today = today or date.today()
    if len(points) < 5:
        raise ValueError("not enough data")
    rows = [{"x": when, "y": round(value, digits)} for when, value in points]
    first, prev, last = rows[0], rows[-2], rows[-1]
    check_fresh(last["x"], today)

    show = lambda r: f"{r['y']:,.{digits}f}{unit}"
    if last["y"] == prev["y"]:
        verb, change = "holds at", f"unchanged from {spoken(prev['x'])}"
    elif last["y"] > prev["y"]:
        verb, change = "rises to", f"up from {show(prev)} in {spoken(prev['x'])}"
    else:
        verb, change = "falls to", f"down from {show(prev)} in {spoken(prev['x'])}"
    high, low = max(rows, key=lambda r: r["y"]), min(rows, key=lambda r: r["y"])

    # Months swing too much for a straight line to mean anything, so only years are projected.
    projected = False
    if all(len(r["x"]) == 4 for r in rows):
        years = [int(r["x"]) for r in rows]
        unbroken = years == list(range(years[0], years[-1] + 1))
        projected = unbroken and len(rows) >= 12 and trend_strength([r["y"] for r in rows]) >= 0.9
    summary = (
        f"{name} was {show(last)} in {spoken(last['x'])}, {change}, according to {source}. "
        f"Since {spoken(first['x'])} the highest value was {show(high)} ({spoken(high['x'])}) and the lowest {show(low)} ({spoken(low['x'])})."
    )
    if projected:
        summary += f" The dashed forecast extends that trend. It is PieBook's estimate, not a forecast by {source}."
    return {
        "topic": topic, "url": url, "excerpt": excerpt, "summary": summary + (f" {credit}" if credit else ""),
        "title": headline(show(last), spoken(last["x"])) if headline else f"{name} {verb} {show(last)} in {spoken(last['x'])}",
        "figure": build_figure("forecast" if projected else "line", rows, "Month" if len(last["x"]) == 7 else "Year", axis),
    }


def ranking_story(values, *, title, summary, axis, label, digits, topic, url, excerpt) -> dict:
    """One measure compared across places, from (place, value) pairs. Largest first."""
    rows = sorted(({"x": place, "y": round(value, digits)} for place, value in values), key=lambda r: -r["y"])
    if len(rows) < 3 or len({r["x"] for r in rows}) != len(rows):
        raise ValueError("needs at least 3 different places")
    return {"topic": topic, "url": url, "excerpt": excerpt, "title": title(rows), "summary": summary(rows),
            "figure": build_figure("bar", rows, label, axis)}
