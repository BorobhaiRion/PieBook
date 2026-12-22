"""Sport from open data: cricket ball by ball, men's international football since 1872, and club football.

Checked in December 2026 and left out: Jolpica and OpenF1 (Formula 1, non-commercial only), and
TheSportsDB (its free plan is only for testing), and football-data.co.uk, football-data.org, OpenLigaDB
and ClubElo (terms could not be confirmed).
"""
import csv
import io
import json
import re
import zipfile
from collections import Counter, defaultdict
from datetime import date
from functools import lru_cache
from urllib.parse import quote

from .figure import build_figure
from .http import HttpError, request, request_json
from .stats import MONTHS, parts_story, ranking_story, spoken_date, the, trend_story
from .web import fetch_text

# ----------------------------------------------------------------- cricket
# Open Data Commons Attribution License: https://cricsheet.org/licensing/
CRICKET = "https://cricsheet.org/downloads/recently_added_30_json.zip"
CRICKET_CREDIT = "Data: Cricsheet, under the Open Data Commons Attribution License."
FULL_MEMBERS = {"Afghanistan": "AFG", "Australia": "AUS", "Bangladesh": "BAN", "England": "ENG", "India": "IND", "Ireland": "IRE",
                "New Zealand": "NZ", "Pakistan": "PAK", "South Africa": "SA", "Sri Lanka": "SL", "West Indies": "WI", "Zimbabwe": "ZIM"}
FORMATS = {"T20": "T20", "IT20": "T20", "ODI": "one-day match", "ODM": "one-day match"}


@lru_cache(maxsize=1)
def _cricket() -> dict[str, dict]:
    """The matches added in the last 30 days, by their Cricsheet number."""
    with zipfile.ZipFile(io.BytesIO(request(CRICKET, max_bytes=20_000_000, timeout=60))) as archive:
        return {f.filename.removesuffix(".json"): json.loads(archive.read(f)) for f in archive.infolist()
                if f.filename.endswith(".json") and f.file_size < 10_000_000}


def _totals(innings: dict) -> tuple[list[int], int]:
    """The score after each over, starting from 0, and the wickets lost."""
    score, wickets = [0], 0
    for over in innings["overs"]:
        score.append(score[-1] + sum(ball["runs"]["total"] for ball in over["deliveries"]))
        wickets += sum(len(ball.get("wickets", [])) for ball in over["deliveries"])
    return score, wickets


def best_match(matches: dict[str, dict], gender: str, today: date) -> tuple[str, dict]:
    """The biggest recent limited-overs match with a plain result. Newest first among equals."""
    def rank(item):
        info = item[1]["info"]
        return FULL_MEMBERS.keys() >= set(info["teams"]), info.get("team_type") == "international", info["dates"][-1]

    usable = [(n, m) for n, m in matches.items()
              if m["info"]["gender"] == gender and m["info"]["match_type"] in FORMATS and len(m["innings"]) == 2
              and "winner" in m["info"]["outcome"] and {"runs", "wickets"} & set(m["info"]["outcome"].get("by", {})) and "method" not in m["info"]["outcome"]
              and (today - date.fromisoformat(m["info"]["dates"][-1])).days <= 14]
    if not usable:
        raise ValueError(f"no recent {gender} cricket match with a plain result")
    return max(usable, key=rank)


def match_story(number: str, match: dict) -> dict:
    """How both teams built their score, over by over."""
    info = match["info"]
    winner = info["outcome"]["winner"]
    loser = next(t for t in info["teams"] if t != winner)
    [(kind, margin)] = [(k, v) for k, v in info["outcome"]["by"].items() if k in ("runs", "wickets")]
    women = " women" if info["gender"] == "female" and info.get("team_type") == "international" else ""
    rows, told = [], {}
    for innings in match["innings"]:
        score, wickets = _totals(innings)
        rows += [{"x": str(over), "y": total, "series": innings["team"]} for over, total in enumerate(score)]
        told[innings["team"]] = f"{score[-1]} all out" if wickets == 10 else f"{score[-1]} for {wickets}"
    # A shorter innings must not decide the order of the overs.
    rows.sort(key=lambda r: int(r["x"]))
    where = info.get("city") or info.get("venue") or ""
    first, second = (i["team"] for i in match["innings"])
    return {
        "topic": "Sport", "url": f"https://cricsheet.org/matches/{number}.json", "excerpt": f"Cricsheet match {number}: {', '.join(info['teams'])}, {info['dates'][-1]}.",
        "title": f"{winner}{women} beat {the(loser)}{women} by {margin} {kind if margin != 1 else kind[:-1]} in a {FORMATS[info['match_type']]}{f' in {where}' if where else ''}",
        "summary": f"{first} batted first and made {told[first]}. {second} replied with {told[second]} on {spoken_date(info['dates'][-1])}. "
                   f"The figure follows both scores over by over. {CRICKET_CREDIT}",
        "figure": build_figure("line", rows, "Overs", "Runs"),
    }


def cricket_match(gender: str):
    return lambda: match_story(*best_match(_cricket(), gender, date.today()))


def top_batters(matches=None, today=None) -> dict:
    """Who scored most in recent T20s between the top nations."""
    today, runs, team, games = today or date.today(), Counter(), {}, 0
    for m in (matches or _cricket()).values():
        info = m["info"]
        if info["gender"] != "male" or not FULL_MEMBERS.keys() >= set(info["teams"]) or info.get("team_type") != "international" or FORMATS.get(info["match_type"]) != "T20" or (today - date.fromisoformat(info["dates"][-1])).days > 31:
            continue
        games += 1
        for innings in m["innings"]:
            for over in innings["overs"]:
                for ball in over["deliveries"]:
                    runs[ball["batter"]] += ball["runs"]["batter"]
                    team[ball["batter"]] = innings["team"]
    if games < 5:
        raise ValueError("too few T20s between the top nations this month")
    week = "-W".join(map(str, today.isocalendar()[:2]))
    return ranking_story([(f"{p} ({FULL_MEMBERS[team[p]]})", n) for p, n in runs.most_common(10)], axis="Runs", label="Batter", digits=0, topic="Sport",
                         title=lambda r: f"{r[0]['x'].split(' (')[0]} is the top scorer in men's T20s between leading nations this month, with {r[0]['y']} runs",
                         summary=lambda r: f"The figure shows the ten batters with the most runs in the {games} matches between the 12 full members of world cricket in the 31 days to {spoken_date(today.isoformat())}. {CRICKET_CREDIT}",
                         url=f"https://cricsheet.org/downloads/?week={week}", excerpt=f"Cricsheet, {games} men's T20 internationals.")


# ---------------------------------------------------- international football
# Public domain (CC0): https://github.com/martj42/international_results
FOOTBALL = "https://raw.githubusercontent.com/martj42/international_results/master/results.csv"
FOOTBALL_PAGE = "https://github.com/martj42/international_results"
FOOTBALL_CREDIT = "Data: the public international football results collection by Mart Jürisoo."


@lru_cache(maxsize=1)
def _football() -> list[dict]:
    rows = csv.DictReader(io.StringIO(request(FOOTBALL, max_bytes=20_000_000, timeout=40).decode("utf-8")))
    return [{**r, "home": int(r["home_score"]), "away": int(r["away_score"])} for r in rows if r["home_score"].isdigit() and r["away_score"].isdigit()]


def _newest(matches: list[dict], today: date) -> str:
    last = max(m["date"] for m in matches)
    if (today - date.fromisoformat(last)).days > 75:  # the calendar has quiet months
        raise ValueError(f"newest football result is from {last}")
    return last


def most_wins(matches=None, today=None) -> dict:
    """The countries with the most wins this year."""
    matches, today = matches or _football(), today or date.today()
    last = _newest(matches, today)
    year, wins, played = last[:4], Counter(), Counter()
    for m in matches:
        if m["date"][:4] == year:
            played.update((m["home_team"], m["away_team"]))
            if m["home"] != m["away"]:
                wins[m["home_team"] if m["home"] > m["away"] else m["away_team"]] += 1
    return ranking_story(wins.most_common(10), axis="Matches won", label="Team", digits=0, topic="Sport",
                         title=lambda r: f"{r[0]['x']} {'has' if sum(x['y'] == r[0]['y'] for x in r) == 1 else 'and others have'} won the most men's international football matches of {year}: {r[0]['y']}",
                         summary=lambda r: f"{r[0]['x']} played {played[r[0]['x']]} matches in {year}, up to {spoken_date(last)}. Friendlies count too. {FOOTBALL_CREDIT}",
                         url=f"{FOOTBALL_PAGE}?wins={last[:7]}", excerpt=f"International results of {year} up to {last}.")


def goals_per_match(matches=None, today=None) -> dict:
    """Goals in an average match, every year since 1900."""
    matches, today = matches or _football(), today or date.today()
    last, goals = _newest(matches, today), defaultdict(list)
    for m in matches:
        if m["date"] >= "1900":
            goals[m["date"][:4]].append(m["home"] + m["away"])
    points = [(y, sum(g) / len(g)) for y, g in sorted(goals.items()) if len(g) >= 20]
    story = trend_story(points, name="Goals per match in men's international football", axis="Goals per match", unit="", digits=2, topic="Sport", source="PieBook's count", today=today, project=False,
                        headline=lambda value, year: f"Men's international football sees {value} goals a match in {year}",
                        url=f"{FOOTBALL_PAGE}?goals={last[:4]}", excerpt=f"International results up to {last}.", credit=f"The {last[:4]} number runs up to {spoken_date(last)}. {FOOTBALL_CREDIT}")
    return story


def home_advantage(matches=None, today=None) -> dict:
    """Home wins, draws and away wins, every year since 1950."""
    matches, today = matches or _football(), today or date.today()
    last, count = _newest(matches, today), defaultdict(Counter)
    for m in matches:
        if m["date"] >= "1950" and m["neutral"].upper() == "FALSE":
            count[m["date"][:4]]["Home wins" if m["home"] > m["away"] else "Away wins" if m["home"] < m["away"] else "Draws"] += 1
    parts = {name: [(y, c[name] / sum(c.values()) * 100) for y, c in sorted(count.items())] for name in ("Home wins", "Draws", "Away wins")}
    return parts_story(parts, axis="Matches (%)", digits=1, topic="Sport", today=today, url=f"{FOOTBALL_PAGE}?home={last[:4]}", excerpt=f"International results up to {last}.",
                       title=lambda t: f"Home teams win {t['now']['Home wins']:.0f}% of men's international football matches in {t['last']}",
                       summary=lambda t: f"In {t['first']} it was {t['was']['Home wins']:.0f}%. Visitors won {t['now']['Away wins']:.0f}% in {t['last']}, up to {spoken_date(last)}, and the rest were draws. "
                                         f"Matches on neutral ground are left out. {FOOTBALL_CREDIT}")


def world_cup_goals(matches=None, today=None) -> dict:
    """Goals in an average match at every men's World Cup."""
    matches, today, goals = matches or _football(), today or date.today(), defaultdict(list)
    for m in matches:
        if m["tournament"] == "FIFA World Cup":
            goals[m["date"][:4]].append(m["home"] + m["away"])
    points = [(y, sum(g) / len(g)) for y, g in sorted(goals.items()) if len(g) >= 15]
    last = points[-1][0]
    if today.year - int(last) > 3:
        raise ValueError(f"newest World Cup is from {last}")
    top = max(points, key=lambda p: p[1])
    rows = [{"x": y, "y": round(v, 2)} for y, v in points]
    return {"topic": "Sport", "url": f"{FOOTBALL_PAGE}?worldcup={last}", "excerpt": f"World Cup results, {points[0][0]} to {last}.",
            "title": f"The {last} men's World Cup had {points[-1][1]:.2f} goals a match, against {points[-2][1]:.2f} in {points[-2][0]}",
            "summary": f"It had {sum(goals[last])} goals in {len(goals[last])} matches. The record is {top[1]:.2f} goals a match, in {top[0]}. The figure shows every men's World Cup. {FOOTBALL_CREDIT}",
            "figure": build_figure("column", rows, "World Cup", "Goals per match")}


# ------------------------------------------------------------- club football
# This season's tables: Wikipedia (CC BY-SA 4.0), which volunteers update within a day or two.
# Older seasons, match by match: openfootball (public domain). Its newest results lag by months.
LEAGUES = {"es.1": ("La Liga", "La_Liga"), "en.1": ("the Premier League", "Premier_League"), "it.1": ("Serie A", "Serie_A"),
           "de.1": ("the Bundesliga", "Bundesliga"), "fr.1": ("Ligue 1", "Ligue_1")}
FIRST_SEASON = 2015
CLUB_CREDIT = "This season's table is from Wikipedia (CC BY-SA 4.0)."
COLUMNS = ("played", "won", "drawn", "lost", "scored", "conceded")


def season(start: int, dash="-") -> str:
    return f"{start}{dash}{(start + 1) % 100:02d}"


def _this_season(today: date) -> int:
    return today.year if today.month >= 8 else today.year - 1


def read_table(page: str, today: date) -> tuple[list[dict], str]:
    """The league table on a Wikipedia season page, and the day it was updated."""
    teams = []
    for line in page.split("\n"):
        cells = [c.strip() for c in line.strip("| ").split(" | ")]
        if line.startswith("|") and len(cells) >= 10 and cells[0].isdigit() and all(c.isdigit() for c in cells[2:8]):
            if teams and cells[0] == "1":
                break  # another table further down
            points = re.match(r"\d+", cells[9])
            if points:
                name = re.sub(r"\s*(\([A-Z, ]+\)|\[\w+\])", "", cells[1])
                teams.append({"team": name, **dict(zip(COLUMNS, map(int, cells[2:8]))), "points": int(points[0])})
    # Anyone can edit Wikipedia, so the numbers must agree with each other.
    total = lambda key: sum(t[key] for t in teams)
    if len(teams) < 16 or total("won") != total("lost") or total("drawn") % 2 or total("scored") != total("conceded") \
            or any(t["played"] != t["won"] + t["drawn"] + t["lost"] or t["points"] > 3 * t["won"] + t["drawn"] for t in teams):
        raise ValueError("the league table does not add up")
    day, month, year = re.search(r"Updated to match\(es\) played on (\d+) (\w+) (\d{4})", page).groups()
    updated = date(int(year), MONTHS.index(month) + 1, int(day))
    if (today - updated).days > 21:
        raise ValueError(f"the league table is from {updated}")
    if teams[0]["played"] < 5:
        raise ValueError("too early in the season")
    return teams, updated.isoformat()


def _table(league: str) -> tuple[list[dict], str, str]:
    url = "https://en.wikipedia.org/wiki/" + quote(f"{season(_this_season(date.today()), '–')}_{LEAGUES[league][1]}")
    page = fetch_text(url)
    if not page:
        raise ValueError("Wikipedia could not be read")
    return *read_table(page, date.today()), url


def leader_after(matches: list[dict], games: int) -> tuple[int, str]:
    """The most points any team had after its first games, and the team."""
    points = defaultdict(list)
    for m in sorted(matches, key=lambda m: m["date"]):
        score = m.get("score")
        score = score.get("ft") if isinstance(score, dict) else score
        if score and len(score) == 2:
            for team, own, other in ((m["team1"], *score), (m["team2"], *reversed(score))):
                points[team].append(3 if own > other else int(own == other))
    return max((sum(p[:games]), team) for team, p in points.items() if len(p) >= games)


def best_start(league: str):
    """The leaders' points against every season's leaders at the same stage."""
    def make():
        teams, updated, url = _table(league)
        now, past = _this_season(date.today()), {}
        for start in range(FIRST_SEASON, now):
            try:
                res = request_json(f"https://raw.githubusercontent.com/openfootball/football.json/master/{season(start)}/{league}.json", timeout=30)
                past[start] = leader_after(res["matches"], teams[0]["played"])
            except (HttpError, KeyError, ValueError):
                continue  # a season that isn't there leaves a gap, not an error
        return start_story(teams[0], past, now, LEAGUES[league][0], updated, url)
    return make


def start_story(leader: dict, past: dict[int, tuple[int, str]], now: int, league: str, updated: str, url: str) -> dict:
    if len(past) < 5:
        raise ValueError("not enough earlier seasons")
    games, points, team = leader["played"], leader["points"], leader["team"]
    better = [y for y, (p, _) in past.items() if p >= points]
    best = max(past, key=lambda y: past[y][0])
    record = f"the best start by {league} leaders since at least {season(min(past), '–')}" if not better else f"{league} leaders' best start since {season(max(better), '–')}" if max(better) < now - 2 else ""
    rows = [{"x": season(y, "–"), "y": p} for y, (p, _) in sorted(past.items())] + [{"x": season(now, "–"), "y": points}]
    average = sum(p for p, _ in past.values()) / len(past)
    short = re.sub(r"\s+(FC|CF|AFC)$|^(FC|AFC)\s+", "", past[best][1])
    return {"topic": "Sport", "url": f"{url}?start={games}", "excerpt": f"League table updated to {updated}; earlier seasons from openfootball.",
            "title": f"{team} lead {league} with {points} points from {games} games" + (f", {record}" if record else ""),
            "summary": f"Over the {len(past)} earlier seasons shown, the leaders had {average:.0f} points on average after {games} games. The best was {short} with {past[best][0]} in {season(best, '–')}. "
                       f"The table is up to date to {spoken_date(updated)}. {CLUB_CREDIT} Earlier seasons are from openfootball.",
            "figure": build_figure("column", rows, "Season", f"Leaders' points after {games} games")}


def attack_and_defence(league: str):
    """Every team by goals scored and conceded."""
    def make():
        teams, updated, url = _table(league)
        return goals_story(teams, LEAGUES[league][0], updated, url)
    return make


def goals_story(teams: list[dict], league: str, updated: str, url: str) -> dict:
    attack, defence = max(teams, key=lambda t: t["scored"]), min(teams, key=lambda t: t["conceded"])
    # The best and worst are named first, because names that would overlap are left off.
    order = sorted(teams, key=lambda t: -abs(t["scored"] - t["conceded"]))
    rows = [{"label": t["team"], "x": t["scored"], "y": t["conceded"]} for t in order]
    return {"topic": "Sport", "url": f"{url}?goals={updated}", "excerpt": f"League table updated to {updated}.",
            "title": f"{attack['team']} have the best attack in {league}, with {attack['scored']} goals in {attack['played']} games",
            "summary": f"{defence['team']} have the best defence, with {defence['conceded']} goals conceded. In the figure, strong teams are at the bottom right: they score many and concede few. "
                       f"The table is up to date to {spoken_date(updated)}. {CLUB_CREDIT}",
            "figure": build_figure("scatter", rows, "Goals scored", "Goals conceded")}
