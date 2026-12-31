"""Turns rows of numbers into a figure. Mirrors web/src/lib/figure.ts.

shared/figure-cases.json tests both, so they can't drift apart unnoticed.
"""
import math
import re
from datetime import date, timedelta

KIND = {
    "line": "time_series", "area": "time_series", "column": "time_series", "timeline": "time_series",
    "bar": "comparison", "stacked": "comparison", "dumbbell": "comparison", "scatter": "comparison",
    "heatmap": "comparison", "histogram": "comparison", "log": "comparison", "pie": "direct_numbers", "forecast": "forecast",
    "map": "comparison", "slope": "comparison", "swarm": "comparison", "waffle": "direct_numbers",
    "rank": "time_series", "stripes": "time_series", "spotlight": "time_series", "gap": "time_series",
    "treemap": "direct_numbers", "icons": "direct_numbers", "flow": "comparison", "pyramid": "comparison", "waterfall": "comparison", "bubblemap": "comparison",
    "stream": "time_series", "calendar": "time_series", "rose": "time_series", "ridges": "time_series",
}
# Drawn by the website itself (web/src/lib/figure-special.ts). The stored figure only names them, because the
# database refuses drawing instructions that calculate or load anything.
SPECIAL = ("map", "slope", "swarm", "waffle", "rank", "stripes", "spotlight", "gap",
           "treemap", "icons", "flow", "pyramid", "waterfall", "bubblemap", "stream", "calendar", "rose", "ridges")
MAX_YEARS = 30  # earlier years are all grey, so a spotlight can have more groups than colours
MIN_FORECAST_POINTS = 6
MAX_ROWS = 300
MAX_DAYS = 370  # a calendar shows a whole year
MONTH_NAMES = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")
SEXES = ({"men", "women"}, {"male", "female"}, {"males", "females"}, {"boys", "girls"})
MAX_GROUPS = 8  # as many colours as readers can tell apart
DATE = re.compile(r"\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?")


def is_time(label: str) -> bool:
    return bool(DATE.fullmatch(label) or re.fullmatch(r"\d{4}-Q[1-4]", label))


def _groups(rows) -> list[str]:
    return list(dict.fromkeys(r["series"] for r in rows if r.get("series")))


def _end_of(label: str) -> str:
    """The moment after a period ends: "2024" gives "2025-01-01"."""
    y, m, d = ([int(p) for p in label.split("-")] + [1, 1])[:3]
    if len(label) == 4:
        return date(y + 1, 1, 1).isoformat()
    if len(label) == 7:
        return date(y + m // 12, m % 12 + 1, 1).isoformat()
    return (date(y, m, d) + timedelta(days=1)).isoformat()


def _is_whole(rows, unit: str) -> bool:
    return "%" in unit and all(r["y"] > 0 for r in rows) and abs(sum(r["y"] for r in rows) - 100) <= 2


def _is_huge_gap(rows) -> bool:
    """Is the largest over 100 times the smallest? Normal bars would hide the small ones."""
    return all(r["y"] > 0 for r in rows) and max(r["y"] for r in rows) >= 100 * min(r["y"] for r in rows)


LOG_NOTE = " (each step is 10 times more)"


def recommend(rows: list[dict], unit: str) -> str:
    """Picks the figure that shows this data best. Same rules as recommend() in figure.ts."""
    if any("start" in r for r in rows):
        return "timeline"
    if any("label" in r for r in rows):
        return "scatter"
    series, labels = _groups(rows), list(dict.fromkeys(r["x"] for r in rows))
    time, positive = all(map(is_time, labels)), all(r["y"] >= 0 for r in rows)
    months = all(x[:3].casefold() in MONTH_NAMES for x in labels)
    full = len(rows) == len(labels) * max(1, len(series))
    if not series:
        if time and len(rows) >= 60 and all(len(x) == 10 for x in labels):
            return "calendar"
        if time:
            return "column" if len(labels) <= 3 else "line"
        if months and len(rows) == 12 and positive and max(r["y"] for r in rows) >= 1.5 * min(r["y"] for r in rows):  # petals of one length say little
            return "rose"
        if _is_whole(rows, unit) and len(rows) <= 20:
            return "pie" if len(rows) <= 3 else "waffle" if len(rows) <= 6 else "treemap"
        if len(rows) > 25:
            return "swarm"
        return "log" if _is_huge_gap(rows) else "bar"
    if full and not time and len(labels) >= 4 and positive and {s.casefold() for s in series} in SEXES and all(re.match(r"\d", x) for x in labels):
        return "pyramid"
    if months and len(labels) >= 4 and 3 <= len(series) <= MAX_YEARS and all(re.fullmatch(r"\d{4}", s) for s in series):
        return "spotlight"
    if len(series) > MAX_GROUPS or (not time and len(series) > 2 and len(labels) * len(series) > 24):
        return "heatmap"
    if time:
        return "gap" if len(series) == 2 and full and len(labels) >= 6 else "line"
    if len(series) == 2 and len(labels) >= 3 and all(map(is_time, series)):
        return "slope" if full and 5 <= len(labels) <= 12 else "dumbbell"
    if len(series) > 1 and all(_is_whole([r for r in rows if r["x"] == x], unit) for x in labels):
        return "stacked"
    return "bar"


def _with_tags(rows: list[dict]) -> list[dict]:
    """Names each dot, except where the name would run into one already there."""
    w, h = (max(r[k] for r in rows) - min(r[k] for r in rows) or 1 for k in ("x", "y"))
    named, out = [], []
    for r in rows:
        free = len(named) < 20 and all(abs(n["x"] - r["x"]) / w > 0.16 or abs(n["y"] - r["y"]) / h > 0.09 for n in named)
        if free:
            named.append(r)
        out.append({**r, "tag": r["label"] if free else ""})
    return out


def build_figure(chart: str, rows: list[dict], x_title: str, y_title: str) -> dict:
    if chart == "auto":
        chart = recommend(rows, y_title)
    if chart not in KIND:
        raise ValueError(f"Unknown figure type: {chart}")
    most = MAX_DAYS if chart == "calendar" else MAX_ROWS
    if not 2 <= len(rows) <= most:
        raise ValueError(f"Figures need 2 to {most} rows")
    series = _groups(rows)
    if len(series) > (MAX_YEARS if chart == "spotlight" else MAX_GROUPS) and chart != "heatmap":
        raise ValueError(f"Use at most {MAX_GROUPS} groups, or a heatmap")
    color = {"field": "series", "type": "nominal", "title": None}

    def done(spec, data=rows):
        return {"kind": KIND[chart], "chart_spec": spec, "data": data, "is_prediction": False}

    def need(ok, problem):
        if not ok:
            raise ValueError(problem)

    if chart == "timeline":
        need(all("start" in r for r in rows), "Timelines need a start and an end on every row")
        need(all(DATE.fullmatch(r["start"]) and DATE.fullmatch(r["end"]) and _end_of(r["end"]) > r["start"] for r in rows),
             "Timelines need dates like 2024, 2024-05 or 2024-05-31, in order")
        time = {"type": "temporal", "scale": {"type": "utc"}, "title": None}
        return done({
            "mark": {"type": "bar", "tooltip": True},
            "encoding": {
                "y": {"field": "x", "type": "nominal", "title": None, "sort": None},
                "x": {"field": "start", **time}, "x2": {"field": "to"},
                **({"color": color} if series else {}),
            },
        }, [{**r, "to": _end_of(r["end"])} for r in rows])
    if chart == "scatter":
        need(all("label" in r for r in rows), "Scatter figures need a name and two numbers on every row")

        def axis(field, title):
            return {"field": field, "type": "quantitative", "title": title, "scale": {"zero": False}}
        dots = {"mark": {"type": "point", "size": 80, "tooltip": {"content": "data"}}, **({"encoding": {"color": color}} if series else {})}
        names = {"mark": {"type": "text", "dy": -11}, "encoding": {"text": {"field": "tag", "type": "nominal"}}}
        return done({"encoding": {"x": axis("x", x_title), "y": axis("y", y_title)}, "layer": [dots, names]}, _with_tags(rows))

    need(all("y" in r and "label" not in r for r in rows), "This figure needs a label and a number on every row")
    if chart == "forecast":
        return _build_forecast(rows, x_title, y_title)
    if chart == "histogram":
        need(len(rows) >= 10 and not series, "Histograms need at least 10 numbers and no groups")
        return done({
            "mark": {"type": "bar", "tooltip": True},
            "encoding": {
                "x": {"field": "y", "type": "quantitative", "bin": {"maxbins": 12}, "title": y_title},
                "y": {"aggregate": "count", "type": "quantitative", "title": f"Number of {x_title.lower()}"},
            },
        })
    need(len({(r["x"], r.get("series")) for r in rows}) == len(rows), "A label is there twice")
    positive = all(r["y"] >= 0 for r in rows)
    over_time = {"field": "x", "type": "ordinal", "title": x_title, "sort": None, "axis": {"labelOverlap": True}}
    amount = {"field": "y", "type": "quantitative", "title": y_title}
    by_name = {"field": "x", "type": "nominal", "title": x_title, "sort": None}
    bar = {"type": "bar", "tooltip": True}

    if chart in SPECIAL:
        times = list(dict.fromkeys(r["x"] for r in rows))
        full = len(rows) == len(times) * max(1, len(series))
        named = {"field": "x", "type": "nominal", "title": x_title}
        level = {**amount, "scale": {"zero": False}}
        if chart == "map":
            need(not series and len(rows) >= 10, "Maps need at least 10 countries and no groups")
            mark, encoding = "geoshape", {"detail": named, "color": amount}
        elif chart == "swarm":
            need(not series and len(rows) >= 15, "Dot crowds need at least 15 names and no groups")
            mark, encoding = "circle", {"detail": named, "x": level}
        elif chart == "waffle":
            need(not series and len(rows) <= 6 and _is_whole(rows, y_title), "Square figures need 2 to 6 shares in % that add up to 100")
            mark, encoding = "square", {"color": named, "theta": amount}
        elif chart == "slope":
            need(len(series) == 2 and full and len(times) <= 12, "Slope figures need exactly 2 groups, and up to 12 names that are in both")
            mark, encoding = "line", {"x": {"field": "series", "type": "ordinal", "title": None, "sort": None}, "y": level, "detail": named}
        elif chart == "stripes":
            need(not series and len(rows) >= 15, "Stripes need at least 15 moments and no groups")
            mark, encoding = "rect", {"x": over_time, "color": amount}
        elif chart == "spotlight":
            need(len(series) >= 3 and len(times) >= 4, "Spotlights need at least 3 groups, the newest one last, and 4 moments")
            mark, encoding = "line", {"x": over_time, "y": level, "color": {**color, "sort": None}}
        elif chart == "rank":
            need(len(series) >= 3 and full and len(times) >= 3, "Rank figures need 3 to 8 groups, each with a number at every moment")
            mark, encoding = "line", {"x": over_time, "y": amount, "color": color}
        elif chart == "treemap":
            need(not series and 4 <= len(rows) <= 30 and all(r["y"] > 0 for r in rows), "Treemaps need 4 to 30 amounts above zero and no groups")
            mark, encoding = "rect", {"detail": named, "theta": amount}
        elif chart == "icons":
            need(not series and len(rows) <= 8 and positive and any(r["y"] for r in rows), "People figures need 2 to 8 counts and no groups")
            mark, encoding = "point", {"detail": named, "theta": amount}
        elif chart == "bubblemap":
            need(not series and len(rows) >= 3 and all(r["y"] > 0 for r in rows), "Bubble maps need at least 3 countries with amounts above zero and no groups")
            mark, encoding = "circle", {"detail": named, "theta": amount}
        elif chart == "rose":
            need(not series and 5 <= len(rows) <= 24 and positive, "Rose figures need 5 to 24 moments of a cycle, such as months, and no groups")
            mark, encoding = "arc", {"detail": named, "theta": amount}
        elif chart == "waterfall":
            need(not series and 4 <= len(rows) <= 12 and abs(sum(r["y"] for r in rows[:-1]) - rows[-1]["y"]) <= 0.01 * max(abs(r["y"]) for r in rows),
                 "Waterfalls need a start, 2 to 10 changes and the end they add up to")
            mark, encoding = "bar", {"detail": named, "y": amount}
        elif chart == "calendar":
            need(not series and len(rows) >= 28 and all(len(x) == 10 and is_time(x) for x in times), "Calendars need at least 28 days, like 2027-01-31, and no groups")
            mark, encoding = "rect", {"x": over_time, "color": amount}
        elif chart == "flow":
            need(1 <= len(series) <= 6 and all(r.get("series") and r["y"] > 0 for r in rows) and len(times) <= 10, "Flows need up to 6 origins as groups, up to 10 destinations, and amounts above zero")
            mark, encoding = "trail", {"detail": named, "theta": amount, "color": color}
        elif chart == "pyramid":
            need(len(series) == 2 and full and 4 <= len(times) <= 21 and positive, "Pyramids need exactly 2 groups, such as men and women, for 4 to 21 ages")
            mark, encoding = "bar", {"y": named, "x": amount, "color": color}
        elif chart == "stream":
            need(len(series) >= 3 and full and len(times) >= 5 and positive, "Streams need 3 to 8 groups, each with an amount at every one of 5 or more moments")
            mark, encoding = "area", {"x": over_time, "y": amount, "color": color}
        elif chart == "ridges":
            need(len(series) >= 3 and full and len(times) >= 5, "Ridges need 3 to 8 groups, each with a number at every one of 5 or more moments")
            mark, encoding = "area", {"x": over_time, "y": level, "color": color}
        else:
            need(len(series) == 2 and full and len(times) >= 4, "Gap figures need exactly 2 groups, each with a number at every moment")
            mark, encoding = "area", {"x": over_time, "y": level, "color": color}
        return done({"name": chart, "mark": {"type": mark, "tooltip": True}, "encoding": encoding})

    if chart == "pie":
        need(positive and not series and len(rows) <= MAX_GROUPS, "Data does not fit a pie figure")
        return done({
            "mark": {"type": "arc", "innerRadius": 50, "tooltip": True},
            "encoding": {
                "theta": {"field": "y", "type": "quantitative", "title": y_title, "stack": True},
                "color": {"field": "x", "type": "nominal", "title": x_title, "sort": None},
            },
        })
    if chart == "bar":
        return done({"mark": bar, "encoding": {"y": by_name, "x": amount, **({"color": color, "yOffset": {"field": "series"}} if series else {})}})
    if chart == "log":
        need(not series and all(r["y"] > 0 for r in rows), "Huge-gap figures need numbers above zero and no groups")
        low = math.floor(math.log10(min(r["y"] for r in rows)))
        high = max(low + 1, math.ceil(math.log10(max(r["y"] for r in rows))))
        steps = [10**p if p >= 0 else float(f"1e{p}") for p in range(low, high + 1)]
        return done({
            "encoding": {
                "y": by_name,
                "x": {**amount, "title": y_title + LOG_NOTE, "scale": {"type": "log", "domain": [steps[0], steps[-1]]}, "axis": {"values": steps, "format": "~s"}},
            },
            "layer": [
                {"mark": {"type": "point", "size": 130, "tooltip": True}},
                {"mark": {"type": "text", "align": "left", "dx": 11}, "encoding": {"text": {"field": "y", "type": "quantitative", "format": ",~r"}}},
            ],
        })
    if chart == "stacked":
        need(positive and len(series) >= 2, "Stacked figures need at least 2 groups and no negative numbers")
        return done({"mark": bar, "encoding": {"y": by_name, "x": {**amount, "stack": "zero"}, "color": color}})
    if chart == "dumbbell":
        need(len(series) == 2, "Before-and-after figures need exactly 2 groups")
        return done({
            "encoding": {"y": by_name, "x": {**amount, "scale": {"zero": False}}},
            "layer": [
                {"mark": {"type": "line", "color": "#b8b8b8", "strokeWidth": 3}, "encoding": {"detail": {"field": "x", "type": "nominal"}}},
                {"mark": {"type": "point", "size": 120, "tooltip": True}, "encoding": {"color": {**color, "sort": None}}},
            ],
        })
    if chart == "heatmap":
        need(len(series) >= 2, "Heatmaps need at least 2 groups")
        return done({
            "mark": {"type": "rect", "tooltip": True},
            "encoding": {
                "x": {**over_time, "axis": {"labelOverlap": True, "grid": False}},
                "y": {"field": "series", "type": "nominal", "title": None, "sort": None},
                "color": {**amount, "scale": {"range": ["#cce3fd", "#0e3d7e"]}, "legend": {"title": None}},
            },
        })
    if chart == "area":
        need(positive, "Area figures can't show negative numbers")
        return done({
            "mark": {"type": "area", "opacity": 0.85 if series else 0.35, "line": not series, "tooltip": True},
            "encoding": {"x": {**over_time, "scale": {"type": "point", "padding": 0}}, "y": {**amount, "stack": "zero"},
                         **({"color": color} if series else {})},
        })
    if chart == "column":
        return done({"mark": bar, "encoding": {"x": over_time, "y": amount, **({"color": color, "xOffset": {"field": "series"}} if series else {})}})
    return done({
        "mark": {"type": "line", "point": True, "tooltip": True},
        "encoding": {"x": over_time, "y": {**amount, "scale": {"zero": False}}, **({"color": color} if series else {})},
    })


def chart_of(kind: str, spec: dict) -> str:
    """Which figure type a finished figure is. Same as chartOf() in figure.ts."""
    if kind == "forecast":
        return "forecast"
    if spec.get("name") in SPECIAL:
        return spec["name"]
    e, mark = spec.get("encoding", {}), spec.get("mark")
    mark = mark.get("type") if isinstance(mark, dict) else mark
    x, y = e.get("x", {}), e.get("y", {})
    if "theta" in e:
        return "pie"
    if "x2" in e:
        return "timeline"
    if "layer" in spec and y.get("type") != "quantitative" and x.get("scale", {}).get("type") == "log":  # a scatter figure can have uneven steps too
        return "log"
    if "layer" in spec:
        return "scatter" if x.get("type") == y.get("type") == "quantitative" else "dumbbell"
    if mark in ("rect", "area"):
        return {"rect": "heatmap", "area": "area"}[mark]
    if mark != "bar":
        return "line"
    if "bin" in x:
        return "histogram"
    if x.get("type") == "ordinal":
        return "column"
    return "stacked" if x.get("stack") else "bar"


def next_labels(labels: list[str], count: int) -> list[str]:
    month = all(re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", x) for x in labels)
    if not month and not all(re.fullmatch(r"\d{4}", x) for x in labels):
        raise ValueError("Forecasts need years or months as labels")
    index = [int(x[:4]) * 12 + int(x[5:]) - 1 if month else int(x) for x in labels]
    step = index[1] - index[0]
    if step <= 0 or any(b - a != step for a, b in zip(index, index[1:])):
        raise ValueError("Forecasts need evenly spaced dates in order, with no gaps")
    future = [index[-1] + step * (i + 1) for i in range(count)]
    return [f"{v // 12}-{v % 12 + 1:02d}" if month else str(v) for v in future]


def _t975(df: int) -> float:
    """97.5% Student-t quantile (Cornish-Fisher expansion; fine for df >= 4)."""
    z = 1.959964
    return (
        z
        + (z**3 + z) / (4 * df)
        + (5 * z**5 + 16 * z**3 + 3 * z) / (96 * df**2)
        + (3 * z**7 + 19 * z**5 + 17 * z**3 - 15 * z) / (384 * df**3)
    )


def _fit(values: list[float]):
    n = len(values)
    mx, my = (n - 1) / 2, sum(values) / n
    sxx = sum((i - mx) ** 2 for i in range(n))
    slope = sum((i - mx) * (v - my) for i, v in enumerate(values)) / sxx
    sse = sum((v - (my + slope * (i - mx))) ** 2 for i, v in enumerate(values))
    return n, mx, my, sxx, slope, sse


def trend_strength(values: list[float]) -> float:
    """R squared of a straight-line fit: 1 is a perfect trend, 0 is none."""
    _, _, my, _, _, sse = _fit(values)
    total = sum((v - my) ** 2 for v in values)
    return 0.0 if total == 0 else 1 - sse / total


def _round(v: float):
    r = float(f"{v:.6g}")
    return int(r) if r.is_integer() else r


def forecast(values: list[float], cap: float = math.inf) -> list[dict]:
    if len(values) < MIN_FORECAST_POINTS:
        raise ValueError(f"Forecasts need at least {MIN_FORECAST_POINTS} data points")
    n, mx, my, sxx, slope, sse = _fit(values)
    sigma = math.sqrt(sse / (n - 2))
    floor = 0 if all(v >= 0 for v in values) else -math.inf
    out = []
    for i in range(n, n + min(6, n // 3)):
        mid = my + slope * (i - mx)
        margin = _t975(n - 2) * sigma * math.sqrt(1 + 1 / n + (i - mx) ** 2 / sxx)
        out.append({k: _round(min(cap, max(floor, v))) for k, v in (("y", mid), ("lo", mid - margin), ("hi", mid + margin))})
    return out


def _ceiling(unit: str, values: list[float]) -> float:
    """A share of a whole can't pass 100%. Shares of GDP can."""
    return 100 if re.search(r"% of (?!gdp)", unit, re.I) and all(v <= 100 for v in values) else math.inf


def _build_forecast(rows, x_title, y_title):
    if any(r.get("series") for r in rows):
        raise ValueError("Forecast figures can't have a series column")
    values = [r["y"] for r in rows]
    points = forecast(values, _ceiling(y_title, values))
    labels = next_labels([r["x"] for r in rows], len(points))
    last = rows[-1]
    data = [{"x": r["x"], "y": r["y"], "type": "Actual"} for r in rows]
    data.append({"x": last["x"], "y": last["y"], "lo": last["y"], "hi": last["y"], "type": "Projected"})
    data += [{"x": x, **p, "type": "Projected"} for x, p in zip(labels, points)]
    x = {"field": "x", "type": "ordinal", "title": x_title, "sort": None, "axis": {"labelOverlap": True}}
    domain = ["Actual", "Projected"]
    spec = {
        "layer": [
            {
                "mark": {"type": "area", "opacity": 0.2, "color": "#f47230"},
                "encoding": {"x": x, "y": {"field": "lo", "type": "quantitative", "title": y_title, "scale": {"zero": False}}, "y2": {"field": "hi"}},
            },
            {
                "mark": {"type": "line", "point": True, "tooltip": True},
                "encoding": {
                    "x": x,
                    "y": {"field": "y", "type": "quantitative", "title": y_title, "scale": {"zero": False}},
                    "color": {"field": "type", "type": "nominal", "title": None,
                              "scale": {"domain": domain, "range": ["#257de0", "#f47230"]}},
                    "strokeDash": {"field": "type", "type": "nominal", "title": None,
                                   "scale": {"domain": domain, "range": [[1, 0], [5, 4]]}},
                },
            },
        ]
    }
    return {"kind": "forecast", "chart_spec": spec, "data": data, "is_prediction": True}


def numbers_in(text: str) -> set[float]:
    return {float(m.replace(",", "")) for m in re.findall(r"\d[\d,]*(?:\.\d+)?", text)}


def reported_numbers(rows: list[dict]) -> list[float]:
    """Numbers that must come from the source. Months are left out of dates: articles spell them."""
    out = []
    for r in rows:
        if r.get("type") == "Projected":
            continue
        if "start" in r:
            for day in (r["start"], r["end"]):
                out += [float(p) for i, p in enumerate(day.split("-")) if i != 1]
        else:
            out += [float(r[k]) for k in ("x", "y") if isinstance(r[k], (int, float))]
    return out


def unsupported_claims(prose: str, rows: list[dict], text: str) -> list[float]:
    """Numbers in the title or summary that are in neither the source nor the figure."""
    known = numbers_in(text) | {abs(float(r[k])) for r in rows for k in ("x", "y", "lo", "hi") if isinstance(r.get(k), (int, float))}
    known |= numbers_in(" ".join(str(r.get("label", r["x"])) for r in rows)) | set(map(abs, reported_numbers(rows)))
    return sorted(numbers_in(prose) - known)


def missing_numbers(rows: list[dict], text: str) -> list[float]:
    """Reported numbers that don't literally appear in the source text."""
    found = numbers_in(text)
    return [n for n in reported_numbers(rows) if abs(n) not in found]
