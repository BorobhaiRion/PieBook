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


def check_plausible(values: list[float]) -> None:
    """Agencies publish typos too: one World Bank series jumped from 2 to 139,748,925 percent."""
    sizes = sorted(abs(v) for v in values if v)
    if sizes and sizes[-1] > 1000 * sizes[len(sizes) // 2]:
        raise ValueError(f"a number looks wrong: {sizes[-1]:,.0f}, when the usual is about {sizes[len(sizes) // 2]:,.2f}")


def the(place: str) -> str:
    return f"the {place}" if place.startswith("United ") else place


def record(rows: list[dict]) -> str:
    """"the highest since March 2023", when the newest value stands out in its own history."""
    *past, last = rows
    for word, beaten in (("highest", lambda r: r["y"] >= last["y"]), ("lowest", lambda r: r["y"] <= last["y"])):
        i = max((i for i, r in enumerate(past) if beaten(r)), default=-1)
        if len(past) - i > 12:  # beaten nothing for more than a year of months, or 12 years
            return f"the {word} since {spoken(past[i]['x'])}" if i >= 0 else f"the {word} since the figures here begin in {spoken(past[0]['x'])}"
    return ""


def trend_story(points, *, name, axis, unit, digits, topic, source, url, excerpt, credit="", headline=None, today=None, project=True) -> dict:
    """One measure over time, from (year or month, value) pairs, oldest first.

    headline(value, when) replaces the usual "rises to" where that would mislead."""
    today = today or date.today()
    if len(points) < 5:
        raise ValueError("not enough data")
    check_plausible([value for _, value in points])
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
    if project and all(len(r["x"]) == 4 for r in rows):
        years = [int(r["x"]) for r in rows]
        unbroken = years == list(range(years[0], years[-1] + 1))
        projected = unbroken and len(rows) >= 12 and trend_strength([r["y"] for r in rows]) >= 0.9
    summary = (
        f"{name} was {show(last)} in {spoken(last['x'])}, {change}, according to {source}. "
        f"Since {spoken(first['x'])} the highest value was {show(high)} ({spoken(high['x'])}) and the lowest {show(low)} ({spoken(low['x'])})."
    )
    if record(rows) and last["y"] not in (high["y"], low["y"]):
        summary += f" That is {record(rows)}."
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


def _story(rows, chart, *, title, summary, label, axis, topic, url, excerpt) -> dict:
    check_plausible([r["y"] for r in rows if chart != "heatmap"])
    return {"topic": topic, "url": url, "excerpt": excerpt, "title": title, "summary": summary, "figure": build_figure(chart, rows, label, axis)}


def _by_year(points) -> dict[str, dict[int, float]]:
    years = {}
    for when, value in points:
        years.setdefault(when[:4], {})[int(when[5:])] = value
    return years


def seasons_story(points, *, name, axis, digits, source, today=None, years=4, unit="", chart="spotlight", **where) -> dict:
    """This year month by month, against the years before it."""
    last = points[-1][0]
    check_fresh(last, today or date.today())
    history, month = _by_year(points), int(last[5:])
    before = history.get(str(int(last[:4]) - 1), {}).get(month)
    if not before:
        raise ValueError("no number for the same month last year")
    now = history[last[:4]][month]
    change = round((now - before) / abs(before) * 100)
    way = "about the same as" if change == 0 else f"{abs(change)}% {'above' if change > 0 else 'below'}"
    rows = [{"x": MONTHS[m - 1][:3], "y": round(history[y][m], digits), "series": y}
            for y in sorted(history)[-years:] for m in sorted(history[y])]
    # Months must come out in calendar order even when the first year starts late.
    rows.sort(key=lambda r: ([n[:3] for n in MONTHS].index(r["x"]), r["series"]))
    value = f"{now:,.{digits}f}{unit}"
    if len({r["series"] for r in rows}) < 3:
        chart = "line"  # nothing to stand out from
    return _story(rows, chart, label="Month", axis=axis,
                  title=f"{name} in {spoken(last)} are {way} a year earlier, at {value}",
                  summary=f"{name} came to {value} in {spoken(last)}, against {before:,.{digits}f}{unit} in {spoken(f'{int(last[:4]) - 1}{last[4:]}')}, according to {source}. "
                          f"The figure sets this year's months beside those of the {min(years, len(history)) - 1} years before.", **where)


def _place(n: int) -> str:
    return {1: "", 2: "second ", 3: "third "}.get(n, f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')} ")


def same_month_story(points, *, what, most, axis, digits, unit, source, today=None, chart="line", **where) -> dict:
    """The newest month against the same month in every earlier year."""
    last = points[-1][0]
    check_fresh(last, today or date.today())
    rows = [{"x": when[:4], "y": round(value, digits)} for when, value in points if when[5:] == last[5:]]
    if len(rows) < 10:
        raise ValueError("not enough years to compare")
    now, month = rows[-1], MONTHS[int(last[5:]) - 1]
    rank = 1 + sum(r["y"] > now["y"] for r in rows)
    average = sum(r["y"] for r in rows[:30]) / len(rows[:30])
    top = max(rows[:-1], key=lambda r: r["y"])
    best = f"That beats the {top['y']:.{digits}f}{unit} of {top['x']}" if rank == 1 else f"The record is {top['y']:.{digits}f}{unit}, from {top['x']}"
    return _story(rows, chart, label="Year", axis=axis,
                  title=f"{spoken(last)} was the {_place(rank)}{most} {month} {what} since {rows[0]['x']}",
                  summary=f"It averaged {now['y']:.{digits}f}{unit}, according to {source}. {best}. "
                          f"The average for {rows[0]['x']} to {rows[:30][-1]['x']} was {average:.{digits}f}{unit}. The figure shows every {month} since {rows[0]['x']}.", **where)


def heat_story(points, *, title, summary, axis, digits, today=None, **where) -> dict:
    """Every month of every year at once."""
    last, now = points[-1]
    check_fresh(last, today or date.today())
    rows = [{"x": MONTHS[int(when[5:]) - 1][:3], "y": round(value, digits), "series": when[:4]} for when, value in points]
    peak = max(points, key=lambda p: p[1])
    told = {"now": round(now, digits), "when": spoken(last), "peak": round(peak[1], digits), "peak_when": spoken(peak[0])}
    return _story(rows, "heatmap", label="Month", axis=axis, title=title(told), summary=summary(told), **where)


def parts_story(parts: dict[str, list[tuple[str, float]]], *, title, summary, axis, digits, today=None, **where) -> dict:
    """What a total was made of, over time. All parts must cover the same dates."""
    shared = sorted(set.intersection(*({when for when, _ in points} for points in parts.values())))
    if len(shared) < 5:
        raise ValueError("not enough data")
    check_fresh(shared[-1], today or date.today())
    values = {name: dict(points) for name, points in parts.items()}
    rows = [{"x": when, "y": round(values[name][when], digits), "series": name} for when in shared for name in parts]
    told = {"first": shared[0], "last": shared[-1], "was": {n: v[shared[0]] for n, v in values.items()}, "now": {n: v[shared[-1]] for n, v in values.items()}}
    return _story(rows, "area", label="Month" if len(shared[-1]) == 7 else "Year", axis=axis, title=title(told), summary=summary(told), **where)


def race_story(places: dict[str, list[tuple[str, float]]], *, what, axis, unit, digits, source, note="", today=None, chart="line", **where) -> dict:
    """The same measure in several places over time, told through the place that moved most.

    chart: "slope" shows only the first and the last moment, "rank" who overtook whom."""
    shared = sorted(set.intersection(*({when for when, _ in points} for points in places.values())))
    if len(shared) < 5 or len(places) < 3:
        raise ValueError("not enough data")
    first, last = shared[0], shared[-1]
    check_fresh(last, today or date.today())
    values = {name: dict(points) for name, points in places.items()}
    move = {name: v[last] - v[first] for name, v in values.items()}
    most = max(move, key=lambda n: abs(move[n]))
    show = lambda v: f"{v:,.{digits}f}{unit}"
    top, bottom = (pick(values, key=lambda n: values[n][last]) for pick in (max, min))
    rows = [{"x": when, "y": round(values[name][when], digits), "series": name} for name in places for when in ([first, last] if chart == "slope" else shared)]
    if chart == "slope":
        rows = [{"x": r["series"], "y": r["y"], "series": spoken(r["x"])} for r in rows]
    if chart == "rank" and len(shared) * len(places) != len(rows):
        chart = "line"
    return _story(rows, chart, label="Place" if chart == "slope" else "Month" if len(last) == 7 else "Year", axis=axis,
                  title=f"{what} {'rises' if move[most] > 0 else 'falls'} most in {the(most)}: from {show(values[most][first]) if round(values[most][first], digits) else 'almost none'} in {spoken(first)} to {show(values[most][last])}",
                  summary=f"In {spoken(last)}, {the(top)} had the highest figure at {show(values[top][last])} and {the(bottom)} the lowest at {show(values[bottom][last])}, "
                          f"according to {source}. {note}".strip(), **where)
