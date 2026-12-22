"""Turns rows of numbers into a figure. Mirrors web/src/lib/figure.ts.

shared/figure-cases.json tests both, so they can't drift apart unnoticed.
"""
import math
import re

KIND = {"line": "time_series", "bar": "comparison", "pie": "direct_numbers", "forecast": "forecast"}
MIN_FORECAST_POINTS = 6
MAX_ROWS = 300


def build_figure(chart: str, rows: list[dict], x_title: str, y_title: str) -> dict:
    if chart not in KIND:
        raise ValueError(f"Unknown figure type: {chart}")
    if not 2 <= len(rows) <= MAX_ROWS:
        raise ValueError(f"Figures need 2 to {MAX_ROWS} rows")
    if chart == "forecast":
        return _build_forecast(rows, x_title, y_title)

    has_series = any(r.get("series") for r in rows)
    color = {"field": "series", "type": "nominal", "title": None}
    if chart == "pie":
        if has_series or any(r["y"] < 0 for r in rows) or len(rows) > 12:
            raise ValueError("Data does not fit a pie figure")
        spec = {
            "mark": {"type": "arc", "innerRadius": 50, "tooltip": True},
            "encoding": {
                "theta": {"field": "y", "type": "quantitative", "title": y_title, "stack": True},
                "color": {"field": "x", "type": "nominal", "title": x_title, "sort": None},
            },
        }
    elif chart == "bar":
        spec = {
            "mark": {"type": "bar", "tooltip": True},
            "encoding": {
                "y": {"field": "x", "type": "nominal", "title": x_title, "sort": None},
                "x": {"field": "y", "type": "quantitative", "title": y_title},
                **({"color": color, "yOffset": {"field": "series"}} if has_series else {}),
            },
        }
    else:
        spec = {
            "mark": {"type": "line", "point": True, "tooltip": True},
            "encoding": {
                "x": {"field": "x", "type": "ordinal", "title": x_title, "sort": None, "axis": {"labelOverlap": True}},
                "y": {"field": "y", "type": "quantitative", "title": y_title, "scale": {"zero": False}},
                **({"color": color} if has_series else {}),
            },
        }
    return {"kind": KIND[chart], "chart_spec": spec, "data": rows, "is_prediction": False}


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


def unsupported_claims(prose: str, rows: list[dict], text: str) -> list[float]:
    """Numbers in the title or summary that are in neither the source nor the figure."""
    known = numbers_in(text) | {abs(float(r[k])) for r in rows for k in ("y", "lo", "hi") if k in r}
    known |= numbers_in(" ".join(str(r["x"]) for r in rows))
    return sorted(numbers_in(prose) - known)


def missing_numbers(rows: list[dict], text: str) -> list[float]:
    """Reported numbers that don't literally appear in the source text."""
    found = numbers_in(text)
    return [r["y"] for r in rows if abs(float(r["y"])) not in found]
