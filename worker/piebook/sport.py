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


def bangladesh_year(matches=None, today=None) -> dict:
    """How often Bangladesh's men win, year by year."""
    today = today or date.today()
    mine = sorted((m for m in matches or _football() if "Bangladesh" in (m["home_team"], m["away_team"])), key=lambda m: m["date"])
    last = _newest(mine, today)
    year, won, played = last[:4], Counter(), Counter()
    for m in mine:
        own, other = (m["home"], m["away"]) if m["home_team"] == "Bangladesh" else (m["away"], m["home"])
        played[m["date"][:4]] += 1
        won[m["date"][:4]] += own > other
    if played[year] < 4:
        raise ValueError("too few matches this year")
    newest = mine[-1]
    # Years without a match are left out, because no wins would look like defeats.
    years = [y for y in sorted(played) if int(year) - 15 <= int(y)]
    rival = newest["away_team"] if newest["home_team"] == "Bangladesh" else newest["home_team"]
    outcome = "beat" if own > other else "drew with" if own == other else "lost to"
    return {"topic": "Sport", "url": f"{FOOTBALL_PAGE}?bangladesh={last[:7]}", "excerpt": f"Bangladesh's men's international matches up to {last}.",
            "title": f"Bangladesh's men have won {won[year]} of their {played[year]} football matches in {year}",
            "summary": f"In the latest one, on {spoken_date(last)}, they {outcome} {the(rival)} {max(own, other)}–{min(own, other)} in the {newest['tournament']}. "
                       f"The figure shows how many they won each year. The number of matches differs from year to year, friendlies count too, and years without a match are left out. {FOOTBALL_CREDIT}".replace("in the Friendly", "in a friendly"),
            "figure": build_figure("column", [{"x": y, "y": won[y]} for y in years], "Year", "Matches won")}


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


@lru_cache(maxsize=len(LEAGUES))
def _page(league: str) -> tuple[str, str]:
    url = "https://en.wikipedia.org/wiki/" + quote(f"{season(_this_season(date.today()), '–')}_{LEAGUES[league][1]}")
    page = fetch_text(url)
    if not page:
        raise ValueError("Wikipedia could not be read")
    return page, url


def _table(league: str) -> tuple[list[dict], str, str]:
    page, url = _page(league)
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


def read_scorers(page: str, teams: list[dict], updated: str) -> tuple[list[dict], str]:
    """The top scorers on a Wikipedia season page, most goals first, and the day the list was updated. Goals are checked against each club's own total."""
    lines = page.split("\n")
    head = next((i for i, line in enumerate(lines) if re.fullmatch(r"\| Rank \| Player \| (Club|Team) \| Goals\s*(\[\w+\])*\s*\|?", line.strip())), None)
    if head is None:
        raise ValueError("no list of top scorers")
    scorers = []
    for line in lines[head + 1:]:
        cells = [re.sub(r"\s*\[\w+\]", "", c).strip() for c in line.strip("| ").split(" | ")]
        if not line.startswith("|") or len(cells) != 4 or not cells[0].isdigit() or not cells[3].isdigit():
            break
        scorers.append({"player": cells[1], "club": cells[2], "goals": int(cells[3])})
    scored = {t["team"]: t["scored"] for t in teams}
    goals = [p["goals"] for p in scorers]
    if len(scorers) < 5 or goals != sorted(goals, reverse=True) or len({p["player"] for p in scorers}) != len(scorers) \
            or any(p["goals"] > scored.get(p["club"], max(scored.values())) for p in scorers) or sum(p["club"] in scored for p in scorers) < len(scorers) / 2:
        raise ValueError("the list of top scorers does not add up")
    # The list has its own date, just above it. Without one, the league table's counts.
    own = re.findall(r"As of (?:matches played (?:on )?)?(\d{1,2}) (\w+) (\d{4})", "\n".join(lines[max(0, head - 10):head]))
    if own and own[-1][1] in MONTHS:
        updated = min(updated, date(int(own[-1][2]), MONTHS.index(own[-1][1]) + 1, int(own[-1][0])).isoformat())
    return scorers, updated


def _whole(scorers: list[dict], most: int) -> list[dict]:
    """The first few, without cutting through players who are level."""
    if len(scorers) <= most:
        return scorers
    kept = [p for p in scorers[:most] if p["goals"] > scorers[most]["goals"]]
    return kept if len(kept) >= 3 else scorers[:most]


def _goals(n: int) -> str:
    return f"{n} goal{'' if n == 1 else 's'}"


def scorers_story(scorers: list[dict], league: str, updated: str, url: str, games: int) -> dict:
    first, second = scorers[:2]
    ahead = first["goals"] - second["goals"]
    level = [p["player"] for p in scorers if p["goals"] == first["goals"]]
    title = f"{first['player']} leads {league}'s scorers with {first['goals']} goals, {ahead} more than {second['player']}" if ahead else \
        f"{level[0]} and {level[1]} lead {league}'s scorers with {first['goals']} goals each" if len(level) == 2 else f"{len(level)} players share the lead among {league}'s scorers, with {first['goals']} goals"
    return ranking_story([(p["player"], p["goals"]) for p in _whole(scorers, 10)], axis="Goals this season", label="Player", digits=0, topic="Sport", title=lambda _: title,
                         summary=lambda _: f"{first['player']} plays for {first['club']}, who have played {games} league games. The list is from Wikipedia (CC BY-SA 4.0), as it stood after the matches of {spoken_date(updated)}.",
                         url=f"{url}?scorers={updated}", excerpt=f"Top scorers of {league}, updated to {updated}.")


def top_scorers(league: str):
    """The race to be a league's top scorer."""
    def make():
        teams, updated, url = _table(league)
        scorers, updated = read_scorers(_page(league)[0], teams, updated)
        if (date.today() - date.fromisoformat(updated)).days > 21:
            raise ValueError(f"the list of scorers is from {updated}")
        games = next((t["played"] for t in teams if t["team"] == scorers[0]["club"]), teams[0]["played"])
        return scorers_story(scorers, LEAGUES[league][0], updated, url, games)
    return make


def europe_scorers() -> dict:
    """The best scorers of the five big leagues in one list."""
    found, dates = [], []
    for league in LEAGUES:
        teams, updated, _ = _table(league)
        scorers, updated = read_scorers(_page(league)[0], teams, updated)
        dates.append(updated)
        found += scorers
    if (date.today() - date.fromisoformat(min(dates))).days > 21:
        raise ValueError(f"one list of scorers is from {min(dates)}")
    return europe_story(found, min(dates))


def europe_story(found: list[dict], updated: str) -> dict:
    top = _whole(sorted(found, key=lambda p: -p["goals"]), 10)
    first, second = top[:2]
    lead = f"{first['player']} of {first['club']} is the top scorer in Europe's five big leagues, with {first['goals']} goals" if first["goals"] > second["goals"] else \
        f"{first['player']} and {second['player']} top the scorers in Europe's five big leagues, with {first['goals']} goals"
    return ranking_story([(f"{p['player']}, {p['club']}", p["goals"]) for p in top], axis="League goals this season", label="Player", digits=0, topic="Sport", title=lambda _: lead,
                         summary=lambda _: f"{second['player']} of {second['club']} is next with {second['goals']}. The leagues are England's, Spain's, Italy's, Germany's and France's, and they have not all played the same number of games. "
                                           f"The lists are from Wikipedia (CC BY-SA 4.0), complete up to {spoken_date(updated)} or later.",
                         url=f"https://en.wikipedia.org/wiki/European_Golden_Shoe?until={updated}", excerpt=f"Top scorers of five leagues, updated to {updated}.")


def title_race(league: str):
    """How far the leaders are ahead."""
    def make():
        teams, updated, url = _table(league)
        return race_to_title(teams, LEAGUES[league][0], updated, url)
    return make


def race_to_title(teams: list[dict], league: str, updated: str, url: str) -> dict:
    first, second = teams[:2]
    gap = first["points"] - second["points"]
    title = f"{first['team']} are {gap} point{'' if gap == 1 else 's'} clear of {second['team']} at the top of {league}" if gap else f"{first['team']} and {second['team']} are level at the top of {league}, with {first['points']} points each"
    games = f"Both have played {first['played']} games." if first["played"] == second["played"] else f"{first['team']} have played {first['played']} games and {second['team']} {second['played']}."
    return ranking_story([(t["team"], t["points"]) for t in teams[:8]], axis="Points", label="Team", digits=0, topic="Sport", title=lambda _: title,
                         summary=lambda _: f"{first['team']} have {first['points']} points and {second['team']} {second['points']}. {games} The figure shows the first eight teams. The table is up to date to {spoken_date(updated)}. {CLUB_CREDIT}",
                         url=f"{url}?race={updated}", excerpt=f"League table updated to {updated}.")

