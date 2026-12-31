"""Popular sports with numbers from this week: basketball, tennis, the Champions League, American football, ice hockey and Formula 1.

Checked on 1 January 2027:
- SportsDataverse (NBA, NHL), nflverse (NFL) and F1DB label their files CC BY 4.0. They collect them from the leagues' own
  sites, so look at the leagues' terms again before PieBook earns money.
- Tennis and the Champions League come from Wikipedia tables (CC BY-SA 4.0), which carry their own date.
Left out: Jeff Sackmann's tennis files and TennisDB (non-commercial only), TML-Database (no licence) and ESPN's and the
NBA's own addresses (no terms that allow it).
"""
import csv
import io
import re
import zipfile
from collections import Counter, defaultdict
from datetime import date, timedelta
from functools import lru_cache
from urllib.parse import quote

from . import sport
from .figure import build_figure
from .http import github_asset
from .stats import MONTHS, ranking_story, spoken_date, the
from .web import cells as cells_of, fetch_text, tables as tables_in

DATAVERSE = "sportsdataverse/sportsdataverse-data"
NBA_LOGS = "nba_stats_player_game_logs"
FRESH = 10  # days a game may lie back. Leagues have short breaks, but last month's scores aren't news.


def _csv(raw: bytes) -> list[dict]:
    return list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))


def _season_end(today: date) -> int:
    """Winter leagues are filed under the year they end in."""
    return today.year + (today.month >= 9)


def _recent(newest: str, today: date, days=FRESH) -> str:
    if (today - date.fromisoformat(newest[:10])).days > days:
        raise ValueError(f"the newest number is from {newest[:10]}")
    return newest[:10]


def _page(tag: str, day: str) -> str:
    return f"https://github.com/{DATAVERSE}/releases/tag/{tag}?until={day}"


def _dots(rows: list[dict], x: str, y: str, always: list[str]) -> dict:
    """Named dots whose names never cover each other, also on a phone. The most important rows come first."""
    from . import compare  # it reads official.py, which reads this file, so not at the top
    return compare.draw_dots(rows, x, y, [], always, what="Player")


def _story(title: str, summary: str, url: str, excerpt: str, chart: str, rows: list[dict], label: str, axis: str, always=()) -> dict:
    figure = _dots(rows, label, axis, list(always)) if chart == "scatter" else build_figure(chart, rows, label, axis)
    return {"topic": "Sport", "title": title, "summary": summary, "url": url, "excerpt": excerpt, "figure": figure}


# ------------------------------------------------------------------ basketball
NBA_CREDIT = "Data: SportsDataverse, CC BY 4.0."


@lru_cache(maxsize=2)
def _nba(end: int) -> list[dict]:
    """One row for each player in each regular-season game."""
    rows = _csv(github_asset(DATAVERSE, NBA_LOGS, f"player_game_logs_{end}.csv"))
    return [{"player": r["player_name"], "team": r["team_name"], "short": r["team_abbreviation"], "game": r["game_id"], "date": r["game_date"][:10], "won": r["wl"] == "W", "match": r["matchup"],
             **{k: int(float(r[f] or 0)) for k, f in (("points", "pts"), ("rebounds", "reb"), ("assists", "ast"))}} for r in rows if r["season_type"] == "regular-season"]


def _averages(rows: list[dict], least=0.6) -> dict[str, dict]:
    """Each regular player's numbers per game. Someone who played a few good games is not a leader yet."""
    games = Counter(t for t, _ in {(r["short"], r["game"]) for r in rows})
    mine = defaultdict(list)
    for r in sorted(rows, key=lambda r: r["date"]):
        mine[r["player"]].append(r)
    return {p: {"short": g[-1]["short"], "games": len(g), **{k: sum(r[k] for r in g) / len(g) for k in ("points", "rebounds", "assists")}}
            for p, g in mine.items() if len(g) >= least * games[g[-1]["short"]]}


def nba_night(rows=None, today=None) -> dict:
    """Who scored most on the latest evening of games."""
    today = today or date.today()
    rows = rows or _nba(_season_end(today))
    counts = Counter(r["date"] for r in rows)
    # The newest evening may still be missing games, and some evenings have only one.
    day = next((d for d in sorted(counts, reverse=True) if len({r["game"] for r in rows if r["date"] == d}) >= 3), "")
    _recent(day or "2000-01-01", today, 4)
    night = sorted((r for r in rows if r["date"] == day), key=lambda r: (-r["points"], r["player"]))[:8]
    best = night[0]
    # "LAL @ HOU" gives the short name of the other side.
    code = re.split(r" @ | vs\. ", best["match"])[-1]
    rival = next((r["team"] for r in rows if r["short"] == code), code)
    high = max((r["points"] for r in rows if r["date"] < day), default=0)
    note = " It is the highest score by anyone this season so far." if best["points"] > high else ""
    level = [r["player"] for r in night[1:] if r["points"] == best["points"]]
    most = f"{' and '.join(level)} scored as many" if level else "It was the most by any NBA player"
    return ranking_story([(f"{r['player']} ({r['short']})", r["points"]) for r in night], axis="Points in one game", label="Player", digits=0, topic="Sport",
                         title=lambda _: f"{best['player']} scores {best['points']} points as the {best['team']} {'beat' if best['won'] else 'lose to'} the {rival}",
                         summary=lambda _: f"{most} on {spoken_date(day)}. {best['player']} added {best['rebounds']} rebounds and {best['assists']} assists.{note} "
                                           f"The figure shows the eight highest scorers in that day's {len({r['game'] for r in rows if r['date'] == day})} games. {NBA_CREDIT}",
                         url=_page(NBA_LOGS, day), excerpt=f"SportsDataverse, NBA player game logs, {day}.")


def nba_stars(rows=None, today=None) -> dict:
    """Points against assists for the league's best scorers."""
    today = today or date.today()
    rows = rows or _nba(_season_end(today))
    day = _recent(max(r["date"] for r in rows), today)
    top = sorted(_averages(rows).items(), key=lambda p: -p[1]["points"])[:30]
    (first, a), (second, b) = top[:2]
    maker, m = max(top, key=lambda p: p[1]["assists"])
    order = sorted(top, key=lambda p: -(p[1]["points"] + 2 * p[1]["assists"]))
    return _story(f"{first} leads the NBA with {a['points']:.1f} points a game, ahead of {second} with {b['points']:.1f}",
                  f"Of the 30 best scorers, {maker} sets up the most baskets, with {m['assists']:.1f} assists a game. In the figure, players further right score more and those higher up pass more. "
                  f"Only players in at least 60% of their team's games count, up to {spoken_date(day)}. {NBA_CREDIT}",
                  _page(NBA_LOGS, f"{day}&stars"), f"SportsDataverse, NBA averages up to {day}.", "scatter",
                  [{"label": p, "x": round(s["points"], 1), "y": round(s["assists"], 1)} for p, s in order], "Points per game", "Assists per game", [first, second, maker])


def nba_leap(rows=None, before=None, today=None) -> dict:
    """Whose scoring grew most since last season."""
    today = today or date.today()
    end = _season_end(today)
    rows, before = rows or _nba(end), before or _nba(end - 1)
    day = _recent(max(r["date"] for r in rows), today)
    now, was = _averages(rows), _averages(before, 0.4)
    # Growing from 2 points to 6 means a player got off the bench. These lead their teams.
    both = {p: (was[p]["points"], now[p]["points"]) for p in now if p in was and now[p]["points"] >= 18}
    if len(both) < 8:
        raise ValueError("too few players to compare")
    most = sorted(both, key=lambda p: both[p][0] - both[p][1])
    chosen = [*most[:5], *most[-2:]]
    star, fallen = most[0], most[-1]
    names = (f"{end - 2}–{(end - 1) % 100:02d}", f"{end - 1}–{end % 100:02d}")
    drop = f" {fallen} went the other way, from {both[fallen][0]:.1f} to {both[fallen][1]:.1f}." if both[fallen][1] < both[fallen][0] - 0.5 else ""
    return _story(f"{star} jumps from {both[star][0]:.1f} to {both[star][1]:.1f} points a game, the NBA's biggest leap",
                  f"Among players who now score at least 18 points a game, nobody improved more on last season.{drop} The figure shows the five biggest rises and the two at the other end, up to {spoken_date(day)}. {NBA_CREDIT}",
                  _page(NBA_LOGS, f"{day}&leap"), f"SportsDataverse, NBA averages in {names[0]} and {names[1]}, up to {day}.", "slope",
                  [{"x": p, "y": round(v, 1), "series": s} for p in chosen for s, v in zip(names, both[p])], "Player", "Points per game")


def nba_race(rows=None, today=None) -> dict:
    """How the best teams changed places, week by week."""
    today = today or date.today()
    rows = rows or _nba(_season_end(today))
    day = _recent(max(r["date"] for r in rows), today)
    results = sorted({(r["date"], r["game"], r["team"], r["won"]) for r in rows})
    start, last = date.fromisoformat(results[0][0]), date.fromisoformat(day)
    # The first weeks say little: one lucky win makes a team first.
    stops = [last - timedelta(weeks=n) for n in range((last - start).days // 7 - 2)][::-1][-10:]
    if len(stops) < 4:
        raise ValueError("too early in the season")

    def share(until: date) -> dict[str, float]:
        won, played = Counter(), Counter()
        for when, _, team, win in results:
            if when <= until.isoformat():
                played[team] += 1
                won[team] += win
        return {t: won[t] / played[t] * 100 for t in played}
    tables = [share(s) for s in stops]
    top = sorted(tables[-1], key=lambda t: -tables[-1][t])[:6]
    won, lost = (sum(w == win for _, _, t, w in results if t == top[0]) for win in (True, False))
    climb = max(top, key=lambda t: sorted(top, key=lambda x: -tables[0][x]).index(t) - top.index(t))
    place = lambda t: sorted(tables[0], key=lambda x: -tables[0][x]).index(t) + 1
    rise = f" The {climb} climbed most, from number {place(climb)} in the league on {spoken_date(stops[0].isoformat())}." if place(climb) > top.index(climb) + 1 else ""
    return _story(f"The {top[0]} have the NBA's best record, with {won} wins and {lost} defeats",
                  f"The {top[1]} are next, having won {tables[-1][top[1]]:.0f}% of their games.{rise} The figure ranks today's six best teams by their share of games won, week by week, up to {spoken_date(day)}. {NBA_CREDIT}",
                  _page(NBA_LOGS, f"{day}&race"), f"SportsDataverse, NBA results up to {day}.", "rank",
                  [{"x": s.isoformat(), "y": round(t[team], 1), "series": team} for team in top for s, t in zip(stops, tables)], "Week to", "Games won (%)")


# ------------------------------------------------------------------ ice hockey
@lru_cache(maxsize=1)
def _nhl(end: int) -> list[dict]:
    return [r for r in _csv(github_asset(DATAVERSE, "nhl_skater_boxscores", f"skater_box_{end}.csv")) if r["game_id"][4:6] == "02"]  # the regular season


def nhl_goals(rows=None, today=None) -> dict:
    """The race for most goals, month by month."""
    today = today or date.today()
    rows = rows or _nhl(_season_end(today))
    day = _recent(max(r["game_date"] for r in rows), today)
    goals, names = defaultdict(Counter), {}
    for r in rows:
        goals[r["player_id"]][r["game_date"]] += int(r["goals"] or 0)
        names[r["player_id"]] = f"{r['player_name']} ({r['team_abbrev']})"
    top = sorted(goals, key=lambda p: -sum(goals[p].values()))[:5]
    if len({names[p] for p in top}) < 5:
        raise ValueError("two players share a name")
    first, last = date.fromisoformat(min(r["game_date"] for r in rows)), date.fromisoformat(day)
    stops = [last - timedelta(weeks=n) for n in range((last - first).days // 7 + 1)][::-1]
    total = lambda p, until=last: sum(n for when, n in goals[p].items() if when <= until.isoformat())
    a, b = top[:2]
    lead = f"{names[a].split(' (')[0]} leads the NHL with {total(a)} goals, {total(a) - total(b)} more than {names[b].split(' (')[0]}" if total(a) > total(b) else f"{names[a].split(' (')[0]} and {names[b].split(' (')[0]} share the NHL's goal lead, with {total(a)} each"
    return _story(lead, f"{names[top[2]].split(' (')[0]} is close behind with {total(top[2])}. The figure adds up the goals of the five best scorers in ice hockey's top league, week by week, up to {spoken_date(day)}. {NBA_CREDIT}",
                  _page("nhl_skater_boxscores", day), f"SportsDataverse, NHL skater box scores up to {day}.", "line",
                  [{"x": s.isoformat(), "y": total(p, s), "series": names[p]} for p in top for s in stops], "Week to", "Goals this season")


# ----------------------------------------------------------- American football
def nfl_passers(rows=None, today=None) -> dict:
    """Quarterbacks by yards and touchdowns."""
    today = today or date.today()
    year = today.year if today.month >= 9 else today.year - 1
    if not (today.month >= 10 or today.month == 1):
        raise ValueError("the regular season is over")
    rows = rows or _csv(github_asset("nflverse/nflverse-data", "stats_player", f"stats_player_reg_{year}.csv"))
    number = lambda r, k: int(float(r[k] or 0))
    top = sorted((r for r in rows if r["position"] == "QB"), key=lambda r: -number(r, "passing_yards"))[:25]
    games = max(number(r, "games") for r in top)
    if games < 4:
        raise ValueError("too early in the season")
    first, second = top[:2]
    scorer = max(top, key=lambda r: number(r, "passing_tds"))
    name = lambda r: r["player_display_name"]
    also = "The same player also leads in touchdowns" if scorer is first else f"{name(scorer)} has thrown the most touchdowns"
    return _story(f"{name(first)} leads the NFL with {number(first, 'passing_yards'):,} passing yards, ahead of {name(second)} with {number(second, 'passing_yards'):,}",
                  f"{also}, with {number(scorer, 'passing_tds')}. In the figure, passers further right gained more yards and those higher up threw more touchdowns. "
                  f"The numbers cover the {year} regular season so far, up to {games} games for each player. Data: nflverse, CC BY 4.0.",
                  f"https://github.com/nflverse/nflverse-data/releases/tag/stats_player?season={year}&games={games}", f"nflverse, player statistics, {year} regular season, {games} games.", "scatter",
                  [{"label": name(r), "x": number(r, "passing_yards"), "y": number(r, "passing_tds")} for r in top], "Passing yards", "Touchdown passes", [name(first), name(second), name(scorer)])


# ------------------------------------------------------------------- Formula 1
def _f1() -> dict[str, list[dict]]:
    archive = zipfile.ZipFile(io.BytesIO(github_asset("f1db/f1db", "", "f1db-csv.zip")))
    return {n: _csv(archive.read(f"f1db-{n}.csv")) for n in ("races", "races-driver-standings", "drivers")}


def f1_race(files=None, today=None) -> dict:
    """How the drivers changed places over the season."""
    files, today = files or _f1(), today or date.today()
    table = files["races-driver-standings"]
    year = max(r["year"] for r in table)
    races = {r["id"]: r for r in files["races"] if r["year"] == year}
    mine = [r for r in table if r["year"] == year]
    last = max(mine, key=lambda r: int(r["round"]))["round"]
    day = _recent(races[next(r["raceId"] for r in mine if r["round"] == last)]["date"], today, 45)
    names = {d["id"]: d["name"] for d in files["drivers"]}
    points = {(r["driverId"], int(r["round"])): float(r["points"]) for r in mine}
    order = [r["driverId"] for r in sorted((r for r in mine if r["round"] == last), key=lambda r: int(r["positionDisplayOrder"]))]
    # The first races shuffle everybody, so the figure starts with the fourth.
    rounds = [n for n in range(4, int(last) + 1) if all((d, n) in points for d in order[:6])]
    if len(rounds) < 4:
        raise ValueError("too early in the season")
    champion = any(r["championshipWon"] == "true" for r in mine)
    whole = lambda d: int(points[d, int(last)]) if points[d, int(last)].is_integer() else points[d, int(last)]
    a, b = order[:2]
    return _story(f"{names[a]} {'wins the' if champion else 'leads the'} {year} Formula 1 {'title' if champion else 'season'} with {whole(a)} points, {whole(a) - whole(b):g} ahead of {names[b]}",
                  f"{names[order[2]]} is third with {whole(order[2])}. The figure follows the six best drivers from race 4 to race {last}, by the points each had by then, up to {spoken_date(day)}. Data: F1DB, CC BY 4.0.",
                  f"https://github.com/f1db/f1db?season={year}&race={last}", f"F1DB, driver standings {year}, after race {last}.", "rank",
                  [{"x": f"Race {n}", "y": points[d, n], "series": names[d]} for d in order[:6] for n in rounds], "Race", "Points so far")


# ---------------------------------------------------------------- from Wikipedia
WIKI_CREDIT = "The table is from Wikipedia (CC BY-SA 4.0)."
DATED = re.compile(r"(?:as of|updated to match\(es\) played on)[^\n]{0,40}?(\d{1,2} [A-Z][a-z]+ 20\d\d|[A-Z][a-z]+ \d{1,2}, 20\d\d|[A-Z][a-z]+ 20\d\d)", re.I)


def read_dates(text: str) -> list[str]:
    """The "as of" dates in a text, as 2026-12-07. A month alone counts from its first day."""
    out = []
    for found in DATED.findall(text):
        month = next((m for m in MONTHS if m in found), None)
        if month:
            day, year = re.search(r"\b(\d{1,2})\b(?!\d)", found), re.search(r"20\d\d", found)[0]
            out.append(date(int(year), MONTHS.index(month) + 1, int(day[1]) if day else 1).isoformat())
    return out


def read_date(text: str) -> str | None:
    return next(iter(read_dates(text)), None)


@lru_cache(maxsize=16)
def wiki(title: str) -> tuple[str, str]:
    url = "https://en.wikipedia.org/wiki/" + quote(title.replace(" ", "_"))
    page = fetch_text(url)
    if not page:
        raise ValueError("Wikipedia could not be read")
    return page, url


def amount(cell: str) -> float | None:
    """The first number in a cell: "$19,982,087" or "135.1"."""
    found = re.search(r"\d[\d,]*(?:\.\d+)?", cell)
    return float(found[0].replace(",", "")) if found else None


def read_columns(page: str, head: str, name: int, value: int, today: date, days: int, fewest=8, whole_page=False) -> tuple[list[tuple[str, float]], str]:
    """Names and numbers from the first table whose heading matches, and the table's date. `head`: a pattern for its first rows.

    whole_page: the newest date anywhere on the page counts, for pages that are about this one table.
    A page can hold several such tables, for this season's race and for the ranking: the newest counts.
    Anyone can edit Wikipedia, so the numbers must run from the largest down, as such a table always does."""
    found = []
    for table in tables_in(page.split("\n")):
        start = next((i for i, row in enumerate(table[1:4], 1) if re.search(head, row)), None)
        if start is None:
            continue
        rows = []
        for row in table[start + 1:]:
            cells = cells_of(row)
            number = amount(cells[value]) if len(cells) > max(name, value) else None
            who = re.sub(r"\s*\([A-Z]{3}\)|[†‡*§]|^\"|\"$", "", cells[name]).strip() if len(cells) > name else ""
            if number is None or not re.search(r"[^\W\d_]", who):
                break
            rows.append((who[:60], number))
        if len(rows) < fewest:
            continue
        # Volunteers update one row at a time, so neighbours may be a little out of order.
        if any(b > a * 1.03 for (_, a), (_, b) in zip(rows, rows[1:])):
            raise ValueError("the table does not add up")
        rows.sort(key=lambda r: -r[1])
        numbers = [n for _, n in rows]
        if len({w for w, _ in rows}) != len(rows) or numbers[0] > 20 * numbers[min(len(numbers), 10) - 1]:
            raise ValueError("the table does not add up")
        at = page.find(table[start])
        when = max((d for d in read_dates(page) if d <= today.isoformat()), default=None) if whole_page else read_date("\n".join(table[:start + 1])) or read_date(page[max(0, at - 1500):at]) or read_date(page)
        if not when:
            raise ValueError("the table has no date")
        found.append((when, rows))
    if not found:
        raise ValueError("the table is gone")
    when, rows = max(found, key=lambda f: f[0])
    return rows, _recent(when, today, days)


def tennis_points(tour: str):
    """The world ranking."""
    def make():
        page, url = wiki(f"{tour} rankings")
        rows, day = read_columns(page, r"No\. \| Player \| Points", 1, 2, date.today(), 45)
        return ranked_story(rows, day, tour, url)
    return make


def ranked_story(rows: list[tuple[str, float]], day: str, tour: str, url: str) -> dict:
    (a, x), (b, y), (c, z) = rows[:3]
    people = "men's" if tour == "ATP" else "women's"
    return ranking_story(rows[:10], axis="Ranking points", label="Player", digits=0, topic="Sport",
                         title=lambda _: f"{a} tops the {people} tennis ranking with {x:,.0f} points, {x - y:,.0f} ahead of {b}",
                         summary=lambda _: f"{c} is third with {z:,.0f}. Players collect points over the last 52 weeks, and the figure shows the ten best of the {tour} ranking of {spoken_date(day)}. {WIKI_CREDIT}",
                         url=f"{url}?points={day}", excerpt=f"{tour} singles ranking, {day}.")


def tennis_money(today=None, pages=None) -> dict:
    """What the best men and women earned in prizes this season, place by place."""
    today = today or date.today()
    found = {}
    for tour, group in (("ATP", "Men"), ("WTA", "Women")):
        # The old season's list stands until the new one has numbers.
        for year in (today.year, today.year - 1):
            try:
                page, url = (pages or wiki)(f"{year} {tour} Tour")
                head = next(line for line in page.split("\n") if re.match(r"\| No\. \| Player \| Singles \| Doubles", line))
                found[group] = (*read_columns(page, r"No\. \| Player \| Singles \| Doubles", 1, len(cells_of(head)) - 1, today, 75), url, year)
                break
            except (ValueError, StopIteration):
                continue
    if len(found) < 2 or found["Men"][3] != found["Women"][3]:
        raise ValueError("no prize money for both tours")
    men, women = found["Men"][0], found["Women"][0]
    year, day = found["Men"][3], max(f[1] for f in found.values())
    (group, (name, most)), (other, (second, less)) = sorted((("men", men[0]), ("women", women[0])), key=lambda g: -g[1][1])
    n = min(10, len(men), len(women))
    rows = [{"x": f"No. {i + 1}", "y": round(v / 1e6, 2), "series": g} for g, list_ in (("Men", men), ("Women", women)) for i, (_, v) in enumerate(list_[:n])]
    return _story(f"{name} earned {most / 1e6:.1f} million dollars in {year}, the most prize money in tennis",
                  f"The best-paid of the {other}, {second}, won {less / 1e6:.1f} million. The figure sets the {n} best-paid men beside the {n} best-paid women, place by place. "
                  f"It counts prizes, not sponsors, up to {spoken_date(day)}. The tables are from Wikipedia (CC BY-SA 4.0).",
                  f"{found['Men'][2]}?money={day}", f"ATP and WTA prize money {year}, up to {day}.", "gap", rows, "Place on the money list", "Prize money (million US dollars)")


def champions_scorers() -> dict:
    season = sport.season(sport._this_season(date.today()), "–")
    page, url = wiki(f"{season} UEFA Champions League")
    rows, day = read_columns(page, r"Rank \| Player \| Team \| Goals", 1, 3, date.today(), 80, fewest=5)
    (a, x), (b, y) = rows[:2]
    return ranking_story(rows[:10], axis="Goals", label="Player", digits=0, topic="Sport",
                         title=lambda _: f"{a} leads the Champions League's scorers with {x:.0f} goals" + (f", {x - y:.0f} more than {b}" if x > y else f", level with {b}"),
                         summary=lambda _: f"The figure shows the players with the most goals in this season's Champions League, as the list stood on {spoken_date(day)}. {WIKI_CREDIT}",
                         url=f"{url}?scorers={day}", excerpt=f"Champions League top scorers, {day}.")


def europe_attacks(tables=None) -> dict:
    """Goals per game of every club in the five big leagues."""
    tables = tables or {league: sport._table(league) for league in sport.LEAGUES}
    clubs = {t["team"]: (t["scored"] / t["played"], league) for league, (teams, _, _) in tables.items() for t in teams}
    day = min(updated for _, updated, _ in tables.values())
    order = sorted(clubs, key=lambda c: -clubs[c][0])
    of = lambda c: sport.LEAGUES[clubs[c][1]][0]
    a, b, z = order[0], order[1], order[-1]
    return _story(f"{a} score {clubs[a][0]:.1f} goals a game, more than any other club in Europe's five big leagues",
                  f"{b} of {of(b)} follow with {clubs[b][0]:.1f}, and {z} of {of(z)} score least, with {clubs[z][0]:.1f}. Each dot is one of the {len(order)} clubs in England, Spain, Italy, Germany and France. "
                  f"The tables are from Wikipedia (CC BY-SA 4.0), up to date to {spoken_date(day)} or later.",
                  f"https://en.wikipedia.org/wiki/UEFA_coefficient?goals={day}", f"League tables of five countries, {day}.", "swarm",
                  [{"x": c, "y": round(clubs[c][0], 2)} for c in order], "Club", "Goals per game")
