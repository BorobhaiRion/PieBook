import io
import json
import pathlib
import subprocess
import sys
import threading
import unittest
import zipfile
from http.client import IncompleteRead
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest import mock
from urllib.error import URLError
from datetime import date, datetime, timedelta, timezone

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "worker"))

from piebook import digs, analyze, compare, creative, feeds, games, globe, history, newest, notify, official, opendata, pipeline, popular, sport, stats, web, worldbank  # noqa: E402
from piebook import ai as ai_module  # noqa: E402
from piebook.http import request  # noqa: E402
from piebook.ai import Ai, AiUnavailable, _limit  # noqa: E402
from piebook.figure import build_figure, chart_of, unsupported_claims  # noqa: E402

ITEM = {"outlet": "BBC News", "url": "https://www.bbc.com/news/a", "published_at": "2026-01-01T00:00:00Z",
        "title": "Exports", "text": "Exports were 40 in 2021, 52.5 in 2022 and 1,200 in 2023."}
ANSWER = {"figurable": True, "chart": "line", "title": "Exports keep rising", "summary": "Exports rose in each of the years reported.",
          "x_title": "Year", "y_title": "Exports", "rows": [{"x": "2021", "y": 40}, {"x": "2022", "y": 52.5}, {"x": "2023", "y": 1200}]}


def close(a, b):
    if isinstance(a, dict):
        return a.keys() == b.keys() and all(close(a[k], b[k]) for k in a)
    if isinstance(a, list):
        return len(a) == len(b) and all(map(close, a, b))
    if isinstance(a, (int, float)) and not isinstance(a, bool):
        return abs(a - b) <= 1e-4 * max(1, abs(a))
    return a == b


class Figures(unittest.TestCase):
    def test_matches_the_shared_fixtures(self):
        for c in json.loads((ROOT / "shared/figure-cases.json").read_text("utf-8")):
            built = build_figure(c["chart"], c["rows"], c["x_title"], c["y_title"])
            self.assertTrue(close(c["expected"], built), c["name"])


class Analysis(unittest.TestCase):
    def test_accepts_numbers_from_the_article(self):
        self.assertEqual(analyze.to_story(ITEM, ANSWER)["figure"]["kind"], "time_series")

    def test_rejects_invented_numbers_and_bad_shapes(self):
        for rows in ([{"x": "2021", "y": 41}, {"x": "2022", "y": 52.5}], [{"x": "2021", "y": "40"}, {"x": "2022", "y": 52.5}]):
            with self.assertRaises(ValueError):
                analyze.to_story(ITEM, {**ANSWER, "rows": rows})
        self.assertIsNone(analyze.to_story(ITEM, {"figurable": False, "reason": "no"}))


    def test_every_kind_of_row_is_read_and_checked(self):
        text = "Spain 11.2 then 10.3, Italy 6.7 then 6.1, Greece 10.1 then 8.6 in 2024 and 2025. Peru 7.1 and 76.5, Japan 34 and 84.5. Works ran 2021 to 2023 and 2022 to 2025. 51, 38 and 11 percent."
        item = {**ITEM, "text": text}
        pair = lambda c, a, b: [{"x": c, "y": a, "series": "2024"}, {"x": c, "y": b, "series": "2025"}]
        cases = {
            "dumbbell": pair("Spain", 11.2, 10.3) + pair("Italy", 6.7, 6.1) + pair("Greece", 10.1, 8.6),
            "scatter": [{"label": "Peru", "x": 7.1, "y": 76.5}, {"label": "Japan", "x": 34, "y": 84.5}],
            "timeline": [{"x": "Road", "start": "2021", "end": "2023"}, {"x": "Rail", "start": "2022", "end": "2025"}],
            "pie": [{"x": "Yes", "y": 51}, {"x": "No", "y": 38}, {"x": "Unsure", "y": 11}],
        }
        for chart, rows in cases.items():
            story = analyze.to_story(item, {**ANSWER, "chart": chart, "rows": rows, "y_title": "Share (%)"})
            self.assertEqual(chart_of(story["figure"]["kind"], story["figure"]["chart_spec"]), chart)
        for chart, rows in {"scatter": [{"label": "Peru", "x": 9.9, "y": 76.5}, cases["scatter"][1]], "timeline": [{"x": "Road", "start": "2019", "end": "2023"}, cases["timeline"][1]]}.items():
            with self.assertRaisesRegex(ValueError, "not in the article"):
                analyze.to_story(item, {**ANSWER, "chart": chart, "rows": rows})

    def test_an_unsuitable_choice_becomes_the_best_fit(self):
        item = {**ITEM, "text": "48 percent say yes and 7 percent say no."}
        rows = [{"x": "Yes", "y": 48}, {"x": "No", "y": 7}]
        for chart in ("pie", "dumbbell", "hologram"):
            f = analyze.to_story(item, {**ANSWER, "chart": chart, "rows": rows, "y_title": "Answers (%)"})["figure"]
            self.assertEqual(chart_of(f["kind"], f["chart_spec"]), "bar", chart)

    def test_one_fact_repeated_is_not_a_figure(self):
        same = {**ANSWER, "chart": "bar", "rows": [{"x": "EU", "y": 40}, {"x": "UK", "y": 40}]}
        self.assertIsNone(analyze.to_story(ITEM, same))

    def test_the_publication_date_may_be_mentioned(self):
        class Agrees:
            def ask_json(self, *_):
                return {"passed": True, "reasons": "ok"}

        story = analyze.to_story(ITEM, {**ANSWER, "summary": "Exports rose, the ministry said on 1 January 2026."})
        self.assertTrue(analyze.verify(Agrees(), ITEM, story)[0])
        self.assertFalse(analyze.verify(Agrees(), ITEM, {**story, "summary": "Exports rose, the ministry said on 14 January 2026."})[0])

    def test_topic_is_from_the_list(self):
        self.assertEqual(analyze.to_story(ITEM, {**ANSWER, "topic": "Economy"})["topic"], "Economy")
        self.assertEqual(analyze.to_story(ITEM, {**ANSWER, "topic": "Gossip"})["topic"], "World")

    def test_numbers_in_the_text_need_support_too(self):
        rows = [{"x": "2021", "y": 40}, {"x": "2022", "y": 52.5}]
        self.assertEqual(unsupported_claims("From 40 in 2021 to 52.5", rows, "nothing"), [])
        self.assertEqual(unsupported_claims("Up 31% since 2021", rows, "nothing"), [31])

    def test_a_mistyped_token_limit_is_not_unlimited(self):
        self.assertEqual([_limit(x) for x in (None, "", "lots", "50,000", "10")], [1_000_000] * 3 + [50_000, 10])


class WeakFigures(unittest.TestCase):
    """Three figures that were published in December 2026 and should not have been."""
    def refuse(self, title, rows, y_title):
        analyze.refuse_weak({"title": title, "figure": {"data": rows}}, y_title)

    def test_the_headline_number_must_be_in_the_figure(self):
        gusts = [{"x": "Estaca de Bares", "y": 156}, {"x": "Puig Sesolles", "y": 121.7}]
        with self.assertRaisesRegex(ValueError, "headline"):
            self.refuse("Storm Diane slams Spain with 21.19\u2011metre wave", gusts, "Wind gust (km/h)")
        for title in ("Storm Diane brings gusts of 156 km/h", "Storm Diane hits Spain in 2026", "Storm Diane slams Spain"):
            self.refuse(title, gusts, "Wind gust (km/h)")
        for value in (11, 11_000_000):
            self.refuse("One Nation\u2019s donations jump to $11\u202fmillion", [{"x": "Before", "y": 2.1}, {"x": "Now", "y": value}], "Donations ($)")
        self.refuse("Bridge opens after 12 years", [{"x": "Bridge", "start": "2014", "end": "2026"}], "Years open")

    def test_the_measure_must_say_what_is_counted(self):
        rows = [{"x": "People", "y": 30000}, {"x": "Businesses", "y": 6900}]
        for vague in ("Count", "Number (thousand)", "value"):
            with self.assertRaisesRegex(ValueError, "what it measures"):
                self.refuse("Hack exposes 30,000 people", rows, vague)
        self.refuse("Hack exposes 30,000 people", rows, "People affected")

    def test_words_must_agree_with_the_numbers(self):
        """The first was published on 24 December 2026."""
        for wrong in ("The price fell to $91.01 a barrel, down from $83.10 a week earlier.", "Donations rose from $11 million to $2.1 million.",
                      "Inflation falls to 4.0% from 3.7%", "Sales climbed from 3 to 1.2 million.", "Rents are up from 900 to 800 euros"):
            self.assertIsNotNone(analyze.wrong_way(wrong), wrong)
        for right in ("The price rose to $91.01 a barrel, up from $83.10 a week earlier.", "Inflation fell to 3.7% in November 2026, down from 4.0% in October 2026.",
                      "Donations rose from $2.1 million to $11 million over 12 months.", "The rate rises to 5% after falling from 7%.", "The price fell from 2024 to 2025 by 10%.",
                      "Bangladesh fell from 3rd to 5th.", "Visitors rose from 900,000 to 1.2 million.", "Sales grew from 1.2 to 3 million.",
                      "World inflation was 3.2% in 2025, up from 3.1% in 2024.", "Deaths fell to 20. Injuries rose from 5 to 9."):
            self.assertIsNone(analyze.wrong_way(right), right)

    def test_limits_are_pointed_out_to_moderators(self):
        rows = [{"x": "Early 1990s", "y": 73}, {"x": "2025", "y": 60}]
        text = "It was over 73% in the early 1990s and fell to under 60% by 2025."
        self.assertEqual(analyze.limits_drawn_as_exact(rows, text), ["over 73", "under 60"])
        self.assertEqual(analyze.limits_drawn_as_exact(rows, "It was 73% and fell to 60%, not over 60%."), [])
        self.assertEqual(analyze.limits_drawn_as_exact([{"x": "A", "y": 7}], "More than 73 of them. 7 stayed."), [])
        story = {"title": "Share falls to 60", "summary": "It fell from 73.", "figure": {"chart_spec": {}, "data": rows}}
        passed, why = analyze.verify(mock.Mock(ask_json=lambda *_: {"passed": True, "reasons": "Fine."}), {"text": text, "outlet": "X"}, story)
        self.assertFalse(passed)
        self.assertIn("over 73", why)


class Notify(unittest.TestCase):
    def run_with(self, waiting, issues, new, asks=0):
        calls = []
        def answer(url, method="GET", headers=None, body=None):
            calls.append((method, url.split("/issues")[1].split("?")[0], body))
            return issues if method == "GET" else {}
        db = mock.Mock(select=lambda table, **__: [{"id": i} for i in range(asks if table == "creative_prompts" else waiting)])
        with mock.patch.dict("os.environ", {"GITHUB_TOKEN": "t", "GITHUB_REPOSITORY": "someone/site", "SITE_URL": "https://site.test"}), mock.patch.object(notify, "request_json", answer):
            notify.tell(db, new)
        return calls[1:]

    def test_one_issue_opens_is_kept_up_to_date_and_closes(self):
        mine = {"number": 4, "title": "6 stories are waiting for your approval", "body": notify.MARK}
        other = {"number": 3, "title": "Something else", "body": None}
        (method, path, body), = self.run_with(6, [other], 6)
        self.assertEqual((method, path, body["title"], body["assignees"]), ("POST", "", mine["title"], ["someone"]))
        self.assertIn("https://site.test/moderate", body["body"])
        self.assertEqual(self.run_with(6, [other, mine], 0), [], "nobody is told twice")
        self.assertEqual([c[:2] for c in self.run_with(9, [mine], 3)], [("PATCH", "/4"), ("POST", "/4/comments")])
        self.assertEqual(self.run_with(0, [other, mine], 0), [("PATCH", "/4", {"state": "closed"})])
        self.assertEqual(self.run_with(0, [other], 0), [])

    def test_questions_that_need_permission_are_told_too(self):
        (method, _, body), = self.run_with(0, [], 0, asks=1)
        self.assertEqual((method, body["title"]), ("POST", "1 question for the AI needs your permission"))
        self.assertIn("/moderate/prompts", body["body"])
        mine = {"number": 4, "title": "6 stories are waiting for your approval", "body": notify.MARK}
        calls = self.run_with(6, [mine], 0, asks=2)
        self.assertEqual(calls[0][2]["title"], "6 stories are waiting for your approval, and 2 questions for the AI need your permission")
        self.assertEqual(calls[1][:2], ("POST", "/4/comments"), "which GitHub sends as an email")
        self.assertEqual(self.run_with(6, [{**mine, "title": calls[0][2]["title"]}], 0, asks=2), [], "nobody is told twice")

    def test_does_nothing_away_from_github(self):
        with mock.patch.dict("os.environ", {"GITHUB_TOKEN": ""}):
            self.assertIn("skipped", notify.tell(None, 1))


class Revising(unittest.TestCase):
    OLD = {"url": "https://a.example/1", "title": "Exports keep rising", "summary": "Exports rose in each of the years reported.",
           "topic": "World", "excerpt": "Exports were 40 in 2021.", "feedback": "Say what is exported.", "last_error": None,
           **{k: v for k, v in build_figure("line", [{"x": "2021", "y": 40}, {"x": "2022", "y": 52.5}], "Year", "Exports").items() if k != "is_prediction"}}

    class Ai:
        def __init__(self, **answer):
            self.answer = {**ANSWER, "rows": [{"x": "2021", "y": 40}, {"x": "2022", "y": 52.5}], **answer}

        def ask_json(self, *_):
            return self.answer

    def test_filed_numbers_can_be_kept_but_new_ones_need_the_source(self):
        story, _ = analyze.revise(self.Ai(title="Rice exports keep rising"), self.OLD)
        self.assertEqual((story["title"], story["excerpt"]), ("Rice exports keep rising", self.OLD["excerpt"]))
        with self.assertRaises(ValueError):
            analyze.revise(self.Ai(rows=[{"x": "2021", "y": 40}, {"x": "2022", "y": 99}]), self.OLD)

    def test_unchanged_or_impossible_is_reported(self):
        with self.assertRaisesRegex(ValueError, "unchanged"):
            analyze.revise(self.Ai(), self.OLD)
        with self.assertRaisesRegex(analyze.CannotFix, "No product named"):
            analyze.revise(self.Ai(figurable=False, reason="No product named"), self.OLD)


class Creative(unittest.TestCase):
    def fact(self, **change):
        return {"label": "Dogs", "value": 59000, "unit": "deaths", "year": "2023", "url": "https://who.int/rabies/",
                "quote": "rabies causes an estimated 59,000 deaths each year", **change}

    def test_only_facts_that_are_on_their_page(self):
        page = "Worldwide, rabies causes an estimated\u00a059 000 deaths each year.\nSnakes kill 100,000 and mosquitoes 1.4 million people."
        good = [self.fact(), self.fact(label="Mosquitoes", value=1400000, quote="mosquitoes 1.4 million people")]
        bad = [self.fact(value=61651610), self.fact(quote="rabies causes about 59,000 deaths"), self.fact(value="59000"), {"label": "x"}, "text"]
        # The plan says that dogs kill through rabies, which the sentence names.
        plan = [{"name": "Dogs", "means": "people who die of rabies"}]
        self.assertEqual([f["value"] for f in creative.proven_facts({"facts": good + bad}, "https://who.int/r", page, plan)], [59000, 1400000])
        self.assertEqual([f["value"] for f in creative.proven_facts({"facts": good}, "https://who.int/r", page)], [1400000], "a number about something else")

    def test_footnotes_dates_and_other_rows_are_not_the_answer(self):
        page = "Deaths per year\n| Animal | Humans killed\n| Snake[12] | 100 (2019)\n| Dog[3] | 59,000 (2021)\nMosquitoes are the deadliest. They kill 760,000 people a year."
        fact = lambda value, label="Snakes", quote="| Snake[12] | 100 (2019)", year="2019": {"label": label, "value": value, "quote": quote, "year": year}
        seen = lambda *facts: [(f["label"], f["value"]) for f in creative.proven_facts({"facts": list(facts)}, "https://x.org/", page)]
        self.assertEqual(seen(fact(100), fact(12), fact(2019), fact(100, "Humans")), [("Snakes", 100)])
        self.assertEqual(seen(fact(760000, "Mosquitoes", "They kill 760,000 people a year.", "")), [("Mosquitoes", 760000)])
        [snake] = creative.proven_facts({"facts": [fact(100)]}, "https://x.org/", page)
        self.assertEqual(snake["table"], "Deaths per year | Animal | Humans killed")
        self.assertIn("Table: Deaths per year", creative.facts_text([snake]))
        columns = "| Year | Dogs | Snakes\n| 2024 | 59 | 100"
        self.assertEqual(len(creative.proven_facts({"facts": [fact(100, "Snakes", "| 2024 | 59 | 100", "2024")]}, "https://x.org/", columns)), 1, "a column can name it")

    TABLE = ("Humans killed per year, according to different sources\n| Animal | Source | |\n| Animal | CNET[2] | BBC[4]\n| Snakes | 50,000 | 60,000\n| Mosquitoes[a] | 1,000,000 | 725,000–1,000,000\n"
             "| Dogs[b] | 25,000 |\n| Snails | 20,000+ | \n| Total | 9,000,000 | 1\n| Lions | | 22+\nOther text.")

    def test_every_row_of_a_ranking_is_read_by_code(self):
        tables = creative.best_tables(self.TABLE, {"humans", "killed", "animal"})
        read = lambda rank="highest", **pick: creative.table_facts({"tables": [{"table": 1, "names": 1, "values": 2, "unit": "deaths per year", **pick}]}, tables, "https://x.org/", rank)
        self.assertEqual([(f["label"], f["value"]) for f in read()], [("Mosquitoes", 1000000), ("Snakes", 50000), ("Dogs", 25000), ("Snails", 20000)], "no totals, no gaps, no footnotes")
        self.assertEqual([f["label"] for f in read("lowest")][0], "Snails")
        self.assertEqual([f["value"] for f in read(values=3)], [725000, 60000, 22])
        self.assertEqual(read()[0]["table"], "Humans killed per year, according to different sources: Source CNET")
        for wrong in ({"table": 9}, {"table": 0}, {"values": 1}, {"values": 7}, {"names": 0}, {"names": "x"}):
            self.assertEqual(read(**wrong), [], wrong)
        self.assertEqual([creative._amount(c) for c in ("828 m (2,717 ft)", "$713.2 billion", "−4.5", "n/a", "B52", "")], [828, 713.2e9, -4.5, None, None, None])
        self.assertTrue(creative.TOTALS.match("World (total)") and not creative.TOTALS.match("World Trade Center"))

    def test_copied_rows_lead_back_to_their_table(self):
        tables = creative.best_tables(self.TABLE, {"humans", "killed", "animal"})
        copied = lambda *rows: {"facts": [{"label": "x", "value": v, "unit": "deaths", "quote": q} for v, q in rows]}
        self.assertEqual(creative.pointed_at(copied((50000, "Snakes | 50,000"), (1000000, "Mosquitoes[a] | 1,000,000")), tables), {"table": 1, "names": 1, "values": 2, "unit": "deaths", "year": None})
        self.assertIsNone(creative.pointed_at(copied((50000, "Snakes | 50,000")), tables), "one row could be chance")
        # Numbers taken from both sources: the BBC's column has gaps, so CNET's is read.
        page = "Killed per year\n| Animal | CNET | BBC\n| Mosquitoes | 900 | 700\n| Humans | 400 |\n| Snakes | 50 | 50\n| Dogs | 25 | 25\n| Snails | 10 |"
        tables = creative.best_tables(page, {"animal", "killed"})
        mixed = copied((700, "Mosquitoes | 900 | 700"), (50, "Snakes | 50 | 50"), (25, "Dogs | 25 | 25"))
        self.assertEqual(creative.pointed_at(mixed, tables)["values"], 2)
        self.assertEqual([f["label"] for f in creative.table_facts({"tables": [creative.pointed_at(mixed, tables)]}, tables, "https://x.org/", "highest")], ["Mosquitoes", "Humans", "Snakes", "Dogs", "Snails"])
        self.assertIsNone(creative.pointed_at({"facts": ["x", {"value": True, "quote": "Snakes | 50,000"}, {}]}, tables))

    def test_a_ranking_may_not_skip_anyone_and_gets_a_second_try(self):
        facts = creative.table_facts({"tables": [{"table": 1, "names": 1, "values": 2}]}, creative.best_tables(self.TABLE, {"humans", "killed"}), "https://x.org/", "highest")
        answer = lambda *rows, title="Mosquitoes kill 1,000,000 people a year": {"figurable": True, "chart": "bar", "title": title, "summary": "A list compiled from several news sites.",
                                                                                  "x_title": "Animal", "y_title": "Deaths per year", "rows": [{"x": facts[n - 1]["label"], "fact": n} for n in rows]}
        self.assertEqual(len(creative.to_story(answer(1, 2, 3), facts, "highest")["figure"]["data"]), 3)
        with self.assertRaisesRegex(ValueError, "left out Dogs"):
            creative.to_story(answer(1, 2, 4), facts, "highest")

        for replies, tries in (([answer(1, 2, 4), answer(1, 2, 3)], 2), ([answer(1, 2, 3, title="Mosquitoes kill most since 1987"), answer(1, 2, 3)], 2), ([answer(1, 2, 3)], 1)):
            ai = mock.Mock()
            ai.ask_json.side_effect = replies
            with mock.patch.object(creative, "research", return_value=(facts, "deaths", "highest")):
                self.assertEqual(len(creative.make(ai, "Which animals kill most?")["figure"]["data"]), 3)
            self.assertEqual(ai.ask_json.call_count, tries)
            self.assertEqual("last_problem" in json.loads(ai.ask_json.call_args.args[2]), tries == 2)
        ai = mock.Mock()
        ai.ask_json.side_effect = [answer(1, 2, 4)] * 2
        with mock.patch.object(creative, "research", return_value=(facts, "deaths", "highest")):
            story = creative.make(ai, "Which animals kill most?")
        self.assertEqual([r["x"] for r in story["figure"]["data"]], ["Mosquitoes", "Snakes", "Dogs", "Snails"], "skipped twice, so code adds it")
        self.assertIn("Dogs", [s["label"] for s in story["sources"]])
        elsewhere = [*facts, self.fact(label="Dog bites", value=30000, quote="Dog bites kill 30,000", url="https://y.org/")]
        other = {**answer(1, 2, 4), "rows": [*answer(1, 2, 4)["rows"], {"x": "Dogs", "fact": 5}]}
        self.assertEqual(len(creative.to_story(other, elsewhere, "highest")["figure"]["data"]), 4, "shown with a number from another page")

    def test_values_are_copied_from_the_facts_not_typed_by_the_model(self):
        facts = [self.fact(), self.fact(label="Snakes", value=100000, quote="Snakes kill 100,000"), self.fact(label="Hippos", value=500, quote="Hippos kill 500")]
        answer = {"figurable": True, "chart": "log", "title": "Snakes kill more people than dogs", "summary": "WHO estimates how many people animals kill each year.",
                  "x_title": "Animal", "y_title": "Deaths per year", "rows": [{"x": "Hippos", "fact": 3}, {"x": "Dogs", "fact": 1, "y": 7}, {"x": "Snakes", "fact": 2}]}
        story = creative.to_story(answer, facts)
        self.assertEqual([(r["x"], r["y"]) for r in story["figure"]["data"]], [("Snakes", 100000), ("Dogs", 59000), ("Hippos", 500)], "and ranked")
        story = creative.to_story({**answer, "title": "Snakes kill 100000 people in 2024", "summary": "They kill 100,000 people, or 12345.5 by another count.", "y_title": "deaths per year"}, facts)
        self.assertEqual((story["title"], story["summary"]), ("Snakes kill 100,000 people in 2024", "They kill 100,000 people, or 12,345.5 by another count."))
        self.assertIn("Deaths per year", json.dumps(story["figure"]["chart_spec"]))
        with self.assertRaisesRegex(ValueError, "Snakes the number of Hippos"):
            creative.to_story({**answer, "rows": [{"x": "Snakes", "fact": 3}, {"x": "Dogs", "fact": 1}, {"x": "Hippos", "fact": 2}]}, facts)

    def test_passages_keep_numbers_with_their_subject(self):
        page = "Cookies help us in 2026.\nMosquitoes are the deadliest. They kill 760,000 people a year. Buy our mug for 12 dollars.\n" + "Filler with 7 people here. " * 900
        text = creative.passages(page, {"mosquitoes", "people", "kill"})
        self.assertIn("Mosquitoes are the deadliest.\nThey kill 760,000 people a year.", text)
        self.assertNotIn("Cookies", text)
        self.assertLess(len(text), creative.PAGE_CHARACTERS + 200)

    def test_tables_are_read_whole(self):
        page = "Deadliest animals as of 2023\n| Animal | Humans killed per year\n| Mosquito | 760,000\n| Snake | 100,000\nOther text.\n| Menu | 1\n| Home | 2\n| Shop | 3"
        text = creative.passages(page, {"animal", "humans", "killed"})
        self.assertIn("| Snake | 100,000", text)
        self.assertNotIn("Shop", text)
        fact = {"label": "Snakes", "value": 100000, "quote": "| Snake | 100,000"}
        self.assertEqual(len(creative.proven_facts({"facts": [fact]}, "https://x.org/", page)), 1)

    def test_chooses_reliable_pages_and_skips_the_rest(self):
        found = [["https://blog.example/a", "https://www.who.int/x", "https://notwho.int.evil.example/", "https://x.org/a.pdf"], ["https://en.wikipedia.org/wiki/A", "https://www.youtube.com/1", "http://plain.example/"]]
        self.assertEqual(creative.choose(found, {"https://blog.example/a"}, 5), ["https://en.wikipedia.org/wiki/A", "https://www.who.int/x", "https://notwho.int.evil.example/"])

    def test_searching_has_a_hard_limit(self):
        class Ai:
            search_tokens, search_model, broken = 0, "s", None

            def search(self, *_):
                if self.broken:
                    raise self.broken
                return ["web"]

        ai, original = Ai(), creative.wikipedia
        creative.wikipedia = lambda query: ["wikipedia"]
        try:
            self.assertEqual(creative.find(ai, "q"), ["web"])
            ai.search_tokens = creative.SEARCH_TOKENS
            self.assertEqual(creative.find(ai, "q"), ["wikipedia"])
            ai.search_tokens = 0
            for ai.broken in (ai_module.HttpError(500, "Internal Server Error"), AiUnavailable("limit")):
                self.assertEqual(creative.find(ai, "q"), ["wikipedia"], "a broken search doesn't end the research")
            ai.broken, ai.search_model = None, ""
            self.assertEqual(creative.find(ai, "q"), ["wikipedia"], "works without a search model")
        finally:
            creative.wikipedia = original

    def test_country_numbers_come_straight_from_open_charts(self):
        rows = [[f"Country {i}", f"C{i:02d}", "2024", str(i * 1000.4)] for i in range(1, 13)] + [["World", "OWID_WRL", "2024", "9e9"], ["Country 1", "C01", "2026", "5"], ["Country 2", "C02", "2020", "7"]]
        tables = {"closed": ValueError("licence is not open"), "open": (["Entity", "Code", "Year", "Coffee (tonnes)"], rows, "Data: FAO.")}

        def table(slug):
            if isinstance(tables[slug], Exception):
                raise tables[slug]
            return tables[slug]

        found = {"results": [{"slug": "closed", "title": "Closed"}, {"slug": "open", "title": "Coffee production"}]}
        with mock.patch.object(creative, "request_json", return_value=found), mock.patch.object(official, "_owid_table", side_effect=table):
            top = creative.chart_facts("coffee", ["Beans"], today=date(2026, 12, 23))
            named = creative.chart_facts("coffee", ["country 3", "Country 1", "Country 2"], today=date(2026, 12, 23))
            ranked = [creative.chart_facts("coffee", ["country 3", "Country 1", "Country 2"], rank, date(2026, 12, 23))[0]["label"] for rank in ("highest", "lowest")]
        self.assertEqual(([f["label"] for f in top[:2]], len(top)), (["Country 12", "Country 11"], 10))
        self.assertEqual((top[0]["value"], top[0]["year"], top[0]["unit"]), (12005, "2024", "Coffee (tonnes)"))
        self.assertIn("12005", top[0]["quote"])
        self.assertEqual(top[0]["table"], "Coffee production. Data: FAO.")
        self.assertEqual({f["label"] for f in named}, {"Country 1", "Country 2", "Country 3"})
        self.assertEqual(ranked, ["Country 12", "Country 1"], "a ranking goes by the numbers, whatever the plan expected")

    def test_never_reads_internal_addresses(self):
        for url in ("http://example.com/", "https://localhost/", "https://127.0.0.1/", "https://169.254.169.254/latest", "https://10.0.0.1/", "https://[::1]/",
                    "https://a@example.com/", "https://example.com:8443/", "file:///etc/passwd"):
            self.assertFalse(web.is_public(url), url)

    def test_reads_text_from_html(self):
        html = "<nav>Menu</nav><script>var a = 1;</script><h1>Rabies</h1><p>Kills <b>59&nbsp;000</b> people.</p><table><tr>\n<td><p>Dogs</p></td>\n<td>5</td></tr></table>"
        self.assertEqual(web.html_to_text(html), "Rabies\nKills 59 000 people.\n| Dogs | 5")

    def test_footnote_marks_are_left_out(self):
        html = '<table><tr><td>Titanic</td><td><sup class="reference"><a>T</a></sup>$2,257<sup id="x" class="noprint reference">[<b>9</b>]</sup> or 10<sup>9</sup></td></tr></table>'
        self.assertEqual(web.html_to_text(html), "| Titanic | $2,257 or 109")

    def test_merged_cells_keep_their_columns(self):
        html = ("<table><tr><th rowspan=2>Animal</th><th colspan=2>Source</th></tr><tr><th>CNET</th><th>BBC</th></tr>"
                "<tr><td>Snake</td><td>50</td><td rowspan=2>60</td></tr><tr><td>Dog</td><td>25</td></tr><tr><td>Lion<td>1<td>2</table><p>After</p>")
        self.assertEqual(web.html_to_text(html).split("\n"), ["| Animal | Source |", "| Animal | CNET | BBC", "| Snake | 50 | 60", "| Dog | 25 | 60", "| Lion | 1 | 2", "After"])

    def test_story_uses_only_the_chosen_facts(self):
        facts = [self.fact(), self.fact(label="Snakes", value=100000, quote="Snakes kill 100,000"), self.fact(label="Hippos", value=500, quote="Hippos kill 500"),
                 self.fact(label="All deaths", value=61651610, quote="World 61,651,610")]
        answer = {"figurable": True, "chart": "log", "title": "Snakes kill more people than dogs", "summary": "WHO estimates how many people animals kill each year.",
                  "x_title": "Animal", "y_title": "Deaths per year", "rows": [{"x": "Snakes", "y": 100000}, {"x": "Dogs", "y": 59000}, {"x": "Hippos", "y": 500}], "facts": [1, 2, 3]}
        story = creative.to_story(answer, facts)
        self.assertEqual([s["label"] for s in story["sources"]], ["Dogs", "Snakes", "Hippos"])
        self.assertNotIn("61651610", story["excerpt"])
        for change, reason in (({"rows": answer["rows"][:2]}, "Fewer than 3"), ({"rows": answer["rows"] + [{"x": "Lions", "y": 250}]}, "not in the facts"),
                               ({"figurable": False, "reason": "No rates found"}, "No rates found")):
            with self.assertRaisesRegex(ValueError, reason):
                creative.to_story({**answer, **change}, facts)


class Connection(unittest.TestCase):
    def setUp(self):
        self.original = ai_module.request_json, ai_module.RECONNECT_WAIT
        ai_module.RECONNECT_WAIT = 0

    def tearDown(self):
        ai_module.request_json, ai_module.RECONNECT_WAIT = self.original

    def test_short_outage_is_retried_and_a_long_one_stops_the_run(self):
        fails = [URLError("getaddrinfo failed"), TimeoutError()]

        def flaky(*_, **__):
            if fails:
                raise fails.pop()
            return "answer"

        ai_module.request_json = flaky
        self.assertEqual(Ai(None)._patiently("https://x"), "answer")
        fails.extend([URLError("down")] * 20)
        with self.assertRaisesRegex(AiUnavailable, "can't be reached"):
            Ai(None)._patiently("https://x")

    def test_backup_host_takes_over_when_the_first_is_used_up(self):
        class Db:
            used = []
            reports = []
            def rpc(self, fn, **args):
                if fn == "report_ai_model":
                    self.reports.append(args)
                return 0
            def insert(self, _, row): self.used.append(row["model"])

        calls = []

        def hosts(url, **kwargs):
            calls.append((url, kwargs["body"]["model"], "response_format" in kwargs["body"]))
            if "first" in url:
                raise ai_module.HttpError(429, "daily limit", "3000")
            return {"choices": [{"message": {"content": 'Here: {"ok": true}'}}]}

        ai_module.request_json = hosts
        ai = Ai(Db())
        ai.base, ai.model, ai.backup = "https://first/v1", "big", ("", "", "")
        with self.assertRaises(AiUnavailable):
            ai.ask_json("t", "s", "u")
        ai.backup = ("https://second/v1/", "@cf/big", "k")
        calls.clear()
        self.assertEqual([ai.ask_json("t", "s", "u"), ai.ask_json("t", "s", "u")], [{"ok": True}] * 2)
        second = ("https://second/v1/chat/completions", "@cf/big", False)
        self.assertEqual(calls, [("https://first/v1/chat/completions", "big", True), second, second], "the first is not asked again in the same run")
        self.assertEqual(Db.used, ["@cf/big"] * 2)
        self.assertEqual(Db.reports, [{"p_model": "@cf/big", "p_provider": "second"}], "reported once a run")
        self.assertEqual([ai_module.provider_of(u) for u in ("https://api.groq.com/openai/v1", "https://api.cloudflare.com/x", "http://127.0.0.1:1/v1", "https://api.new.example/v1", "https://notgroq.com")],
                         ["Groq", "Cloudflare", "PieBook's own server", "new.example", "notgroq.com"])

        # A bad request is our mistake, so another host wouldn't help.
        ai.first_is_down = False
        ai_module.request_json = lambda *_, **__: (_ for _ in ()).throw(ai_module.HttpError(400, "bad"))
        with self.assertRaises(ai_module.HttpError):
            ai.ask_json("t", "s", "u")


class Feeds(unittest.TestCase):
    NOW = datetime(2026, 1, 2, tzinfo=timezone.utc)

    def test_reads_rss_and_rdf_and_skips_unsafe_links(self):
        rss = b"""<rss><channel><item><title>Storm &amp; flood hit coast</title><link>https://a.example/1</link>
          <description>&lt;p&gt;5 towns&lt;/p&gt;</description><pubDate>Thu, 01 Jan 2026 10:00:00 GMT</pubDate></item>
          <item><title>Bad link here</title><link>javascript:alert(1)</link><pubDate>Thu, 01 Jan 2026 10:00:00 GMT</pubDate></item></channel></rss>"""
        items = feeds.parse_feed("X", rss, 10, self.NOW)
        self.assertEqual([(i["title"], i["text"]) for i in items], [("Storm & flood hit coast", "Storm & flood hit coast. 5 towns")])
        rdf = b"""<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
          <item><title>Election called</title><link>https://a.example/2</link><dc:date>2026-01-01T10:00:00Z</dc:date></item></rdf:RDF>"""
        self.assertEqual(len(feeds.parse_feed("X", rdf, 10, self.NOW)), 1)

    def test_topics(self):
        self.assertEqual(feeds.topic_of("Storm batters coast"), "Climate & disasters")
        self.assertEqual(feeds.topic_of("Parliament votes on budget"), "Economy")
        self.assertEqual(feeds.topic_of("A quiet day"), "Other")
        self.assertEqual(feeds.topic_of("Electricity returns to the island"), "Other")


class Trending(unittest.TestCase):
    ITEMS = [{"outlet": o, "title": t, "text": t, "url": f"https://a.org/{n}", "published_at": "2026-12-28T00:00:00Z"} for n, (o, t) in enumerate((
        ("BBC News", "US launches strike against Cuba, Trump says"), ("NPR", "Trump says strike on Cuba hit drones"), ("NPR", "Cuba strike: what Trump wants"),
        ("The Guardian", "Serbia elects newcomer as president"), ("France 24", "Newcomer wins Serbia presidential vote"), ("CBS News", "Parrots use play calls")))]

    def test_heat_counts_outlets_not_headlines(self):
        self.assertEqual([i["heat"] for i in feeds.mark_trending([dict(i) for i in self.ITEMS])], [2, 2, 2, 2, 2, 1])

    def test_one_event_cannot_fill_the_list(self):
        items = feeds.mark_trending([dict(i) for i in self.ITEMS])
        chosen = history.subjects(items, lambda i: "World")
        self.assertEqual(sum("Cuba" in i["title"] for i in chosen), 1)
        self.assertLessEqual(len(history.subjects([{**i, "title": f"Alpha{n}x Beta{n}x".replace(str(n), "abcdef"[n])} for n, i in enumerate(items)], lambda i: "World")), 3)

    def test_reads_atom(self):
        raw = b"""<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Poverty fell again</title><link href="https://ourworldindata.org/x"/><updated>2026-12-27T00:00:00Z</updated>
        <content type="html">&lt;p&gt;It fell from 40% to 9%.&lt;/p&gt;</content></entry></feed>"""
        item, = feeds.parse_feed("Our World in Data", raw, 5, datetime(2026, 12, 28, tzinfo=timezone.utc), full_text=True)
        self.assertEqual((item["url"], item["text"]), ("https://ourworldindata.org/x", "Poverty fell again. It fell from 40% to 9%."))

    def test_guardian_articles_come_whole_and_in_their_section(self):
        found = {"response": {"results": [{"webTitle": t, "webUrl": f"https://www.theguardian.com/{s}/x", "sectionId": s, "webPublicationDate": "2026-12-28T00:00:00Z", "fields": {"bodyText": "Goals: 3, 5, 8 and 13."}}
                                          for t, s in (("A long season", "football"), ("Storm hits Peru", "world"))]}}
        with mock.patch.dict("os.environ", {"GUARDIAN_API_KEY": "k"}), mock.patch.object(feeds, "request_json", return_value=found) as asked:
            football, world = feeds.fetch_guardian()
        self.assertEqual((football["topic"], football["text"]), ("Sport", "A long season. Goals: 3, 5, 8 and 13."))
        self.assertNotIn("topic", world)
        self.assertIn("football", asked.call_args[0][0])
        with mock.patch.dict("os.environ", {"GUARDIAN_API_KEY": ""}):
            self.assertEqual(feeds.fetch_guardian(), [])

    def test_two_numbers_are_not_a_figure(self):
        thin = {**ANSWER, "chart": "bar", "title": "Exports reach 40 in the north", "rows": [{"x": "North", "y": 40}, {"x": "South", "y": 52.5}]}
        ai = mock.Mock(ask_json=lambda *a, **k: thin)
        self.assertTrue(analyze.too_thin(analyze.analyze(ai, ITEM)["figure"]))
        two = {"text": "In 2024, 73 people died and 13 were hurt."}
        self.assertFalse(analyze.worth_asking(two))
        self.assertTrue(analyze.worth_asking({**two, "heat": 5}))  # big news may be small in numbers
        self.assertTrue(analyze.worth_asking({"text": "Prices: 12, 15, 19 and 44."}))
        self.assertFalse(analyze.too_thin(build_figure("waffle", [{"x": "A", "y": 50}, {"x": "B", "y": 30}, {"x": "C", "y": 20}], "Part", "Share (%)")))

    def test_long_articles_keep_their_numbers(self):
        text = "Start. " + "Words without any amount here. " * 600 + "Prices rose by 17 percent."
        short = analyze.shorten(text)
        self.assertLessEqual(len(short), analyze.MOST_TEXT)
        self.assertIn("17 percent", short)


class DailyMix(unittest.TestCase):
    """A whole run with made-up sources: how many plain and small figures get through."""
    def run_day(self, official_figures, articles, excerpt="e", sport=()):
        filed = []
        db = mock.Mock()
        db.insert.return_value = [{"id": 1}]
        db.select.return_value = []
        db.rpc.side_effect = lambda name, **k: (filed.append(k["p_title"]) or len(filed)) if name == "submit_ai_story" else []
        plain = build_figure("bar", [{"x": c, "y": i} for i, c in enumerate("ABCD")], "Name", "People")
        rich = build_figure("slope", [{"x": c, "y": i, "series": s} for i, c in enumerate("ABC") for s in ("Before", "After")], "Name", "People")
        story = lambda title, figure: {"topic": title, "url": "https://a.org", "title": title, "summary": "s", "excerpt": excerpt, "figure": figure}
        sources = [official.Official("X", f"{kind}{n}", lambda t=f"{kind}{n}", k=kind: story(t, rich if k == "rich" else plain)) for n, kind in enumerate(official_figures)]
        small = build_figure("bar", [{"x": "A", "y": 1}, {"x": "B", "y": 2}], "Name", "People")
        items = [{"outlet": "NPR", "title": f"Item {w}{w}{w}{w}", "url": f"https://a.org/{w}", "published_at": datetime.now(timezone.utc).isoformat(), "text": "1.5 2.5 3.5 4.5 5.5"} for w in "abcdefgh"[:articles]]
        with mock.patch.multiple(official, STORIES=sources, sport_today=lambda d: sport, hot_today=lambda d: [], world_today=lambda d: []), mock.patch.multiple(feeds, fetch_feeds=lambda limit: (items, []), fetch_sections=lambda: ([], []), fetch_global_voices=list, fetch_guardian=list), \
                mock.patch.object(history, "write_some"), mock.patch.object(analyze, "analyze", lambda ai, i: story(i["title"], small)), mock.patch.object(analyze, "verify", return_value=(True, "ok")):
            stats = pipeline.run_stories(db, mock.Mock(configured=True, model="m"))
        return filed, stats

    def test_two_places_are_kept_for_livelier_figures(self):
        filed, _ = self.run_day(["plain"] * 8 + ["rich"] * 3, 0)
        # One bar, and the rest of the places for livelier ones.
        self.assertEqual([t[:4] for t in filed], ["plai", "rich"])

    def test_each_sport_list_gives_one_story_and_none_comes_twice(self):
        figure = build_figure("bar", [{"x": c, "y": i} for i, c in enumerate("ABCD")], "Name", "Goals")
        story = lambda title: {"topic": "Sport", "url": "https://a.org", "title": title, "summary": "s", "excerpt": "e", "figure": figure}

        def broken():
            raise ValueError("no season now")
        a, b, c, bad = (official.Official("X", "Sport", m) for m in (lambda: story("a"), lambda: story("b"), lambda: story("c"), broken))
        filed, stats = self.run_day(["rich"], 0, sport=[[bad, a, b], [bad, a, c], [a]])
        self.assertEqual((filed, stats["sport"], len(stats["errors"])), (["a", "c", "rich0"], 2, 1))

    def test_the_year_a_story_ends_in(self):
        story = lambda excerpt, rows: {"excerpt": excerpt, "url": "https://a.org/SL.UEM.1524", "figure": {"data": rows}}
        self.assertEqual(pipeline.newest_year(story("World Bank, 161 countries, 2024.", [{"x": "Peru", "y": 1}])), 2024)
        self.assertEqual(pipeline.newest_year(story("Eurostat.", [{"x": "2025-11", "y": 2050}])), 2025)

    def test_old_numbers_get_one_place(self):
        filed, _ = self.run_day(["plain", "rich", "rich"], 0, excerpt="Data for 2019.")
        self.assertEqual(len(filed), 1)

    def test_older_numbers_only_when_nothing_newer_is_there(self):
        last = date.today().year - 1
        figure = build_figure("slope", [{"x": c, "y": i, "series": s} for i, c in enumerate("ABC") for s in ("Before", "After")], "Name", "People")
        story = lambda title, year: {"topic": "World", "url": "https://a.org", "title": title, "summary": "s", "excerpt": f"Data for {year}.", "figure": figure}
        old, new = official.Official("X", "World", lambda: story("old", last - 1)), official.Official("X", "World", lambda: story("new", last))
        filed, stats = self.run_day(["rich", "rich"], 0, sport=[[old, new]])
        self.assertEqual((filed[0], "old" in filed, stats["old"]), ("new", False, 0))

    def test_small_figures_are_limited(self):
        with mock.patch.object(feeds, "mark_trending", lambda items: [{**i, "heat": 1 + 4 * (n > 0)} for n, i in enumerate(items)]):
            filed, stats = self.run_day(["rich"], 7)
        self.assertNotIn("Item aaaa", filed)  # only one outlet had it
        self.assertEqual((stats["thin"], len(filed), stats["errors"]), (3, 4, []))


class Past(unittest.TestCase):
    TODAY = date(2026, 12, 28)

    def table(self):
        names = {"AAA": "Avaland", "BBB": "Borduria", "CCC": "Cascara", "DDD": "Dorne", "BGD": "Bangladesh"}
        slope = {"AAA": 3, "BBB": 1, "CCC": 2, "DDD": 0.5, "BGD": 4}
        rows = [(names[c], c, y, 20 + slope[c] * (y - 2000) - (30 if c == "BGD" else 0)) for c in names for y in range(2000, 2026)]
        rows += [(f"Land {n}", f"L{n:02d}", y, 10.0 + n) for n in range(60) for y in range(2000, 2026)]
        return compare.Table("wb:X", "Income", "%", "World Bank", rows)

    def pick(self, view, **more):
        return {"place": "Avaland", "others": ["Borduria", "Cascara", "Dorne", "Bangladesh"], "view": view, "measure": "income", **more}

    def test_every_view_draws_its_own_figure(self):
        with mock.patch.object(compare, "small_countries", return_value=set()):
            for view, chart in (("years", None), ("change", "slope"), ("race", "rank"), ("world", "swarm")):
                result = history.past(self.table(), self.pick(view), self.TODAY)
                self.assertEqual(result["figure"]["chart_spec"].get("name"), chart, view)
                self.assertIn("95%", " ".join(result["found"]))
            found = " ".join(history.past(self.table(), self.pick("years"), self.TODAY)["found"])
            self.assertIn("2025 is the highest year on record, going back to 2000.", found)
            self.assertIn("Bangladesh", " ".join(history.past(self.table(), self.pick("race"), self.TODAY)["found"]))

    def test_unknown_or_old_numbers_are_refused(self):
        with mock.patch.object(compare, "small_countries", return_value=set()):
            for pick, today in ((self.pick("years", place="Nowhere"), self.TODAY), (self.pick("years"), date(2031, 1, 1))):
                with self.assertRaises(ValueError):
                    history.past(self.table(), pick, today)

    def test_answers_that_make_no_sense_are_dropped(self):
        items = [{"title": "One"}, {"title": "Two"}]
        answer = {"picks": ["x", {"headline": 9, "measure": "gdp", "place": "Peru"}, {"headline": True, "measure": "gdp", "place": "Peru"}, {"headline": 1, "measure": "inflation", "place": "Peru", "view": "3d", "others": "Chile"},
                            {"headline": 2, "measure": "Inflation", "place": "Chile"}]}
        chosen = history.picks(mock.Mock(search_model="", ask_json=lambda *a, **k: answer), items)
        self.assertEqual([(p["place"], p["view"], p["others"]) for p in chosen], [("Peru", "years", [])])

    def test_two_a_day_and_a_second_measure_when_the_first_has_no_numbers(self):
        items = feeds.mark_trending([{"outlet": "NPR", "title": t, "text": t, "url": "https://a.org/x", "published_at": "2026-12-28T00:00:00Z"} for t in ("Alpha beta gamma", "Delta epsilon zeta", "Theta kappa lambda", "Sigma omega omicron")])
        chosen = [{"item": i, "measure": f"m{n}", "second": f"s{n}", "place": "Peru", "others": [], "view": "years"} for n, i in enumerate(items)]
        asked, filed = [], []

        def make(ai, pick, taken, old_ok):
            asked.append(pick["measure"])
            if pick["measure"] == "m0":
                raise ValueError("not known for Peru")
            return {"title": pick["measure"], "checked": (True, "fine"), "old": pick["measure"] == "s0"}
        stats = {"past": 0, "old": 0, "errors": []}
        with mock.patch.object(history, "picks", return_value=chosen), mock.patch.object(history, "make", make):
            history.write_some(None, items, lambda i: "World", lambda story, passed, reasons: filed.append(story["title"]) or True, stats, 2)
        self.assertEqual((asked, filed, stats["past"], len(stats["errors"])), (["m0", "s0", "m1"], ["s0", "m1"], 2, 1))
        self.assertEqual(stats["old"], 1)

    def test_last_year_is_wanted_once_an_older_story_is_up(self):
        with mock.patch.object(compare, "small_countries", return_value=set()):
            history.past(self.table(), self.pick("years"), date(2027, 1, 2))
            with self.assertRaisesRegex(ValueError, "ends in 2025"):
                history.past(self.table(), self.pick("years"), date(2027, 1, 2), old_ok=False)

    def test_a_story_names_its_news_and_its_dataset(self):
        item = {"outlet": "NPR", "title": "Avaland votes on wages", "url": "https://npr.org/a", "published_at": "2026-12-28T00:00:00Z"}
        words = {"title": "Income in Avaland reaches 95 %, a record", "summary": "Avaland votes on wages, and this figure looks at the background. Income there was 95 % in 2025, up from 20% in 2000."}
        ai = mock.Mock(ask_json=lambda purpose, *a, **k: {"passed": True, "reasons": "ok"} if purpose == "creative-check" else words)
        with mock.patch.object(compare, "small_countries", return_value=set()), mock.patch.object(compare, "tables_for", return_value=((self.table(),), "")):
            taken = set()
            story = history.make(ai, {**self.pick("years"), "item": item, "topic": "Economy"}, self.TODAY, taken)
            self.assertEqual((story["title"], story["checked"]), ("Income in Avaland reaches 95%, a record", (True, "ok")))
            self.assertIn("https://npr.org/a", story["excerpt"])
            with self.assertRaises(ValueError):  # one figure a day from each dataset
                history.make(ai, {**self.pick("years"), "item": item, "topic": "Economy"}, self.TODAY, taken)


class Games(unittest.TestCase):
    TODAY = date(2027, 1, 1)

    def logs(self, scores, day="2026-12-30", start="2026-11-01"):
        """Twenty games for each player: the early ones with the first number, the last one with the second."""
        rows = []
        for p, (usual, last) in enumerate(scores):
            for g in range(20):
                when = day if g == 19 else (date.fromisoformat(start) + timedelta(days=3 * g)).isoformat()
                rows.append({"player": f"Player {chr(65 + p)}", "team": f"Team {p}", "short": f"T{p}", "game": f"{g}-{p // 2}", "date": when, "won": p % 2 == 0 or g < p, "match": f"T{p} vs. T{p ^ 1}",
                             "points": last if g == 19 else usual, "rebounds": 5, "assists": p})
        return rows

    def test_the_best_of_the_night(self):
        rows = self.logs([(20, 25), (22, 41), (18, 30), (10, 12), (9, 8), (7, 6)])
        story = games.nba_night(rows, self.TODAY)
        self.assertEqual(story["title"], "Player B scores 41 points as the Team 1 lose to the Team 0")
        self.assertIn("highest score by anyone this season", story["summary"])
        level = games.nba_night(self.logs([(20, 25), (22, 41), (18, 41), (10, 12), (9, 8), (7, 6)]), self.TODAY)
        self.assertIn("Player C scored as many on 30 December 2026", level["summary"])
        with self.assertRaises(ValueError):  # last week's games are not last night's
            games.nba_night(rows, date(2027, 1, 9))

    def test_the_biggest_leap_and_who_fell(self):
        now = self.logs([(20 + n, 20 + n) for n in range(10)])
        before = self.logs([(20 + n - (9 if n == 3 else -4 if n == 5 else 1), 20 + n - (9 if n == 3 else -4 if n == 5 else 1)) for n in range(10)])
        story = games.nba_leap(now, before, self.TODAY)
        self.assertEqual(story["title"], "Player D jumps from 14.0 to 23.0 points a game, the NBA's biggest leap")
        self.assertIn("Player F went the other way, from 29.0 to 25.0", story["summary"])
        self.assertEqual({r["series"] for r in story["figure"]["data"]}, {"2025–26", "2026–27"})

    def test_a_few_good_games_make_no_leader(self):
        rows = self.logs([(20, 20)] * 4)
        rows += [{**rows[0], "player": "Guest", "points": 60}]
        self.assertNotIn("Guest", games._averages(rows))

    def test_teams_change_places_week_by_week(self):
        story = games.nba_race(self.logs([(20, 20)] * 8), self.TODAY)
        self.assertEqual(story["figure"]["chart_spec"]["name"], "rank")
        self.assertIn("with 20 wins and 0 defeats", story["title"])

    def test_formula_1_title(self):
        drivers = [f"d{n}" for n in range(7)]
        table = [{"raceId": str(r), "year": "2026", "round": str(r), "positionDisplayOrder": str(n + 1), "driverId": d, "points": str(r * (30 - 3 * n)), "championshipWon": str(r == 10 and n == 0).lower()} for r in range(1, 11) for n, d in enumerate(drivers)]
        files = {"races": [{"id": str(r), "year": "2026", "date": f"2026-{r + 1:02d}-06"} for r in range(1, 11)] , "races-driver-standings": table, "drivers": [{"id": d, "name": d.upper()} for d in drivers]}
        story = games.f1_race(files, date(2026, 11, 20))
        self.assertEqual(story["title"], "D0 wins the 2026 Formula 1 title with 300 points, 30 ahead of D1")
        with self.assertRaises(ValueError):
            games.f1_race(files, date(2027, 3, 1))

    def page(self, rows, when="7 December 2026"):
        old = ["The race", "| Race as of 9 November 2026 | | |", "| No. | Player | Points", *(f"| {n} | Old {chr(64 + n)} | {100 - n}" for n in range(1, 10))]
        return "\n".join([*old, "", "Ranking", f"| Ranking as of {when} | | |", "| No. | Player | Points", *(f"| {n} | {who} | {p}" for n, (who, p) in enumerate(rows, 1)), "end"])

    def test_the_newest_table_counts_and_must_add_up(self):
        rows = [(f"Ann {chr(64 + n)} (SRB)", f"{9000 - n * 100:,}") for n in range(1, 11)]
        read = lambda page, today=self.TODAY: games.read_columns(page, r"No\. \| Player \| Points", 1, 2, today, 45)
        found, day = read(self.page(rows))
        self.assertEqual((found[0], day), (("Ann A", 8900.0), "2026-12-07"))
        story = games.ranked_story(found, day, "WTA", "https://en.wikipedia.org/wiki/WTA_rankings")
        self.assertEqual(story["title"], "Ann A tops the women's tennis ranking with 8,900 points, 100 ahead of Ann B")
        for bad in (self.page([*rows[:5], ("Joker", "99,999"), *rows[5:]]), self.page(rows, "7 March 2026").replace("9 November", "9 January")):
            with self.assertRaises(ValueError):
                read(bad)


class Popular(unittest.TestCase):
    def test_only_subjects_in_the_news(self):
        items = [{"outlet": o, "title": t} for o, t in (("BBC", "US strikes Cuba"), ("NPR", "What Cuba wants"), ("BBC", "Tell us from where"), ("NPR", "Murder of X shocks Y"))]
        articles = [{"article": a} for a in ("Main_Page", "Special:Search", ".xxx", "Cuba", "From_(TV_series)", "Murder_of_X")]
        self.assertEqual(popular.in_the_news(articles, items), ["Cuba"])

    def test_more_readers_beat_a_larger_factor(self):
        days = [(date(2026, 12, 1) + timedelta(days=n)).isoformat() for n in range(30)]
        reads = {name: [(d, now if d == days[-1] else usual) for d in days] for name, usual, now in (("Cuba", 4000, 84000), ("Small", 1, 2000), ("India", 9000, 9100))}
        story = popular.reading_story(reads, days[-1])
        self.assertEqual(story["title"], "Cuba is read about 21 times as often as usual: 84,000 times in a day")
        with self.assertRaises(ValueError):
            popular.reading_story({n: [(d, 50) for d in days] for n in "ABC"}, days[-1])

    def test_countries_in_headlines(self):
        named = [c for c in popular.CALLED if c not in ("Cuba", "Sudan")]
        titles = ["Trump warns Cuba"] * 20 + [f"News from {c}" for c in named[:60]] + ["South Sudan talks", "New Mexico votes", "Tell us more"] + ["Nothing here"] * 30
        items = [{"outlet": f"O{n % 7}", "title": t} for n, t in enumerate(titles)] + [{"outlet": "BBC", "title": "Cuba", "topic": "Sport"}] * 50
        story = popular.countries_story(items, date(2027, 1, 1), "https://site")
        shares = {r["x"]: r["y"] for r in story["figure"]["data"]}
        self.assertEqual(shares["Cuba"], round(20 / len(titles) * 100, 1))
        self.assertNotIn("Sudan", shares)
        self.assertTrue(story["title"].startswith("The United States is in"))
        # Every name must be one the world map knows, or its country would stay grey.
        known = {n for land in json.loads((ROOT / "web/src/lib/world.json").read_text("utf-8")) for n in land["names"]}
        self.assertEqual([c for c in popular.CALLED if c not in known], [])

    def test_companies_a_year_apart(self):
        names = [f"Firm {c}" for c in "ABCDEFGHIJ"]
        table = lambda day, quarters, grow: [f"This list is up to date as of {day}.", "| Rank " + "| Quarter | " * quarters, *(f"| {n + 1} | " + " | ".join(f"| {name} {5000 - 300 * n + (grow if n == 4 else 0):,}" for _ in range(quarters)) for n, name in enumerate(names))]
        page = "\n".join([*table("1 October 2026", 3, 900), "", *table("31 December 2025", 4, 0), "end"])
        story = popular.company_story(page, "https://w", date(2027, 1, 1))
        self.assertIn("Firm A is the world's most valuable company, at 5.0 trillion dollars", story["title"])
        self.assertIn("Firm E grew fastest in a year among those shown, by 24%", story["summary"])

    def test_fewer_units_for_a_dollar_is_a_gain(self):
        rates = [{"date": d, "quote": q, "rate": 100 * (0.9 if later and q == "INR" else 1.05 if later and q == "ZAR" else 1)} for later, d in ((False, "2026-12-01"), (True, "2026-12-31")) for q in popular.MONEY]
        story = popular.currency_story(rates, date(2027, 1, 1))
        self.assertTrue(story["title"].startswith("The Indian rupee gained 11.1% against the dollar"))
        self.assertIn("the South African rand lost 4.8%", story["summary"])


class Globe(unittest.TestCase):
    TODAY = date(2027, 1, 1)

    def refugees(self):
        return [("Syria", "Turkey", 2_250_000), ("Syria", "Germany", 650_000), ("Ukraine", "Germany", 1_200_000), ("Myanmar", "Bangladesh", 1_200_000), ("Afghanistan", "Pakistan", 800_000), ("Sudan", "Chad", 1_300_000), ("Sudan", "Egypt", 40_000), ("Unknown", "Peru", 9_000_000)], 2026

    def test_refugees_from_where_to_where(self):
        story = globe.refugee_flows(self.refugees(), self.TODAY)
        self.assertEqual(story["title"], "2.25 million refugees from Syria live in Turkey, the largest such group in the world")
        self.assertIn("in mid-2026", story["summary"])
        self.assertNotIn("Unknown", {r["series"] for r in story["figure"]["data"]})
        hosts = globe.refugee_hosts(([*self.refugees()[0][:-1]], 2026), self.TODAY)
        self.assertTrue(hosts["title"].startswith("Turkey shelters 2.2 million") or hosts["title"].startswith("Turkey shelters 2.3 million"))
        self.assertEqual(hosts["figure"]["chart_spec"]["name"], "bubblemap")

    def test_unpaid_appeals(self):
        rows = [{"year": "2026", "name": f"{n} Humanitarian Needs and Response Plan 2026", "requirements": str(asked), "funding": str(paid)} for n, asked, paid in (("Yemen", 2.5e9, 6e8), ("Sudan", 4e9, 2e9), ("Ukraine", 3e9, 2e9), ("Haiti", 9e8, 3e8), ("Somalia", 1.4e9, 5e8))]
        rows += [{"year": "2026", "name": "Syria Regional Refugee Plan (3RP)", "requirements": "5000000000", "funding": "0"}, {"year": "#date", "name": "#x", "requirements": "", "funding": ""}]
        story = globe.aid_story(rows, "2026-12-31", self.TODAY)
        self.assertEqual(story["title"], "The UN's appeal for Yemen has received 24% of the money it needs for 2026")

    def test_prices_in_many_countries(self):
        names = {f"C{n:02d}": f"Land {n}" for n in range(70)} | {"BGD": "Bangladesh", "OLD": "Oldland"}
        rows = [{"ref_area": c, "classif1": "COI_COICOP_CP01T12", "time": "2026M10", "obs_value": str(n - 2)} for n, c in enumerate(names)] + [{"ref_area": "C00", "classif1": "COI_COICOP_CP01", "time": "2026M11", "obs_value": "999"}]
        rows = [{**r, "time": "2025M01"} if r["ref_area"] == "OLD" else r for r in rows]
        story = globe.inflation_story(rows, names, self.TODAY)
        self.assertEqual(story["title"], "Prices rise fastest in Bangladesh, by 68% in a year, and fall in 2 countries")
        self.assertNotIn("Oldland", {r["x"] for r in story["figure"]["data"]})

    def test_food_in_the_same_markets_without_wages(self):
        row = lambda food, month, price, market, kind="cereals": {"pricetype": "Retail", "priceflag": "actual", "category": kind, "commodity": food, "unit": "KG", "date": f"{month}-15", "market_id": str(market), "price": str(price)}
        rows = [row(food, month, price, m) for food, now in (("Onions", 25), ("Rice (local)", 9), ("Maize", 11), ("Beans", 12), ("Salt", 10)) for month, price in (("2025-11", 10), ("2026-11", now)) for m in range(6)]
        rows += [row("Gold rice", month, p, m) for month, p in (("2025-11", 1), ("2026-11", 9)) for m in range(6)]  # eightfold in a year: something else was counted
        rows += [row("Wage (casual)", month, p, m, "non-food") for month, p in (("2025-11", 1), ("2026-11", 99)) for m in range(6)]
        story = globe.food_story(rows, "nigeria", self.TODAY)
        self.assertEqual(story["title"], "The price of onions is 150% higher than a year ago in Nigeria")
        self.assertIn("Of 5 foods compared in November 2026", story["summary"])
        self.assertEqual([globe._plain(f) for f in ("Rice (local)", "Meat (chicken, broiler)", "Eggs")], ["Local rice", "Chicken meat", "Eggs"])

    def test_ages(self):
        values = [(f"SP.POP.{a}.{s}.5Y", "2025", 10.0 if n < 3 else 5.0) for n, a in enumerate(globe.AGES) for s in ("MA", "FE")]
        story = globe.ages_story(values, "BGD", self.TODAY)
        self.assertEqual((story["title"], story["figure"]["chart_spec"]["name"]), ("30% of people in Bangladesh are under 15", "pyramid"))

    def test_the_world_adds_up(self):
        people = {(c, y): (1e9 + (y - 2015) * 1e7 * (n + 1)) for n, c in enumerate(globe.REGIONS) for y in (2015, 2025)}
        people |= {("WLD", y): sum(people[c, y] for c in globe.REGIONS) for y in (2015, 2025)}
        story = globe.growth_story(people, self.TODAY)
        self.assertTrue(story["title"].startswith("Sub-Saharan Africa added 700 million people"))
        self.assertEqual(story["figure"]["data"][-1], {"x": "2025", "y": 9800})

    def test_the_same_date_in_every_year(self):
        found = [(f"{y}-12-29", 12 + (y - 1940) / 60) for y in range(1940, 2027)]
        story = globe.day_story(found, False, self.TODAY, True)
        self.assertEqual(story["title"], "The world averaged 13.43°C on 29 December, the warmest for that date since 1940")
        self.assertIn("first estimate", story["summary"])
        with self.assertRaises(ValueError):
            globe.day_story(found, False, date(2027, 2, 1))

    def test_a_month_of_launches_counts_when_the_next_has_begun(self):
        dates = [f"{y} {m}  {d} 1200" for y in range(2020, 2027) for m in ("Oct", "Nov") for d in range(1, 4 + (y == 2026))] + ["2026 Dec 28 0944:25"]
        story = globe.launch_story(dates, self.TODAY)
        self.assertIn("in November 2026 are 33% above a year earlier, at 4", story["title"])

    def test_days_in_hong_kong(self):
        days = {(date(2026, 12, 30) - timedelta(days=n)).isoformat(): 300_000 + (400_000 if n == 100 else n) for n in range(400)}
        story = globe.border_story(days, self.TODAY)
        self.assertIn("700,000 trips out of Hong Kong in one day: 21 September 2026", story["title"])
        self.assertEqual(len(story["figure"]["data"]), 364)

    def test_languages_and_permits(self):
        rows = [{"num_pushers": str(p * (3 if lang == "New" and y == 2026 else 1)), "language": lang, "language_type": "data" if lang == "HTML" else "programming", "year": str(y), "quarter": "2"} for y in (2022, 2024, 2025, 2026) for lang, p in (("HTML", 9e6), ("A", 5e6), ("B", 4e6), ("C", 3e6), ("D", 2.5e6), ("New", 2e6))]
        rows = [{**r, "num_pushers": str(int(float(r["num_pushers"])))} for r in rows]
        story = globe.language_story([{**r, "quarter": q} for r in rows for q in "1234" if (r["year"], q) <= ("2026", "2")], self.TODAY)
        self.assertTrue(story["title"].startswith("New is the most used programming language"))
        permits = [{"month": f"{2025 + n // 12}-{n % 12 + 1:02d}", "bidding_no": b, "vehicle_class": k, "premium": str(100_000 + n * 1000 + int(b))} for n in range(24) for b in "12" for k in ("Category A", "Category B")]
        self.assertIn("costs 123,002 Singapore dollars", globe.permit_story(permits, self.TODAY)["title"])

    def test_three_stories_from_around_the_world(self):
        lists = official.world_today(self.TODAY)
        self.assertEqual([len(x) for x in lists], [len(official.PEOPLE), len(official.WORK), len(official.PLANET)])
        self.assertNotEqual(lists[0][0].make, official.world_today(date(2027, 1, 2))[0][0].make)


class Modules(unittest.TestCase):
    def test_every_file_loads_on_its_own(self):
        """Files that import each other in a circle work or break depending on which one comes first."""
        names = [f.stem for f in (ROOT / "worker/piebook").glob("*.py") if not f.stem.startswith("__")]
        code = "import importlib, sys\nfor name in sys.argv[1:]:\n    for m in [m for m in sys.modules if m.startswith('piebook')]: del sys.modules[m]\n    importlib.import_module('piebook.' + name)"
        done = subprocess.run([sys.executable, "-c", code, *names], cwd=ROOT / "worker", capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, done.stderr[-600:])


class GitHubFiles(unittest.TestCase):
    def test_our_token_never_goes_to_another_site(self):
        from urllib.request import Request
        from piebook.http import _Redirect
        ask = Request("https://api.github.com/x", headers={"Authorization": "Bearer t", "Accept": "a"})
        self.assertIsNone(_Redirect().redirect_request(ask, None, 302, "", {}, "https://files.example/x").get_header("Authorization"))
        self.assertEqual(_Redirect().redirect_request(ask, None, 302, "", {}, "https://api.github.com/y").get_header("Authorization"), "Bearer t")


class NewSources(unittest.TestCase):
    def test_asteroids_by_month(self):
        passes = [f"{y}-{m}-05 10:00" for y in range(2021, 2027) for m in ("Oct", "Nov") for _ in range(4)] + ["2026-Nov-09 01:00", "2026-Dec-01 01:00"]
        story = opendata.asteroid_story(passes, date(2026, 12, 28))
        self.assertIn("in November 2026 are 25% above a year earlier, at 5", story["title"])
        self.assertEqual(story["figure"]["chart_spec"]["name"], "rose")
        self.assertIn("The figure shows the last 12 months.", story["summary"])

    def test_planets_add_up(self):
        rows = [{"disc_year": 1995, "discoverymethod": "Radial Velocity", "n": 10}, {"disc_year": 2016, "discoverymethod": "Transit", "n": 1200}, {"disc_year": 2026, "discoverymethod": "Astrometry", "n": 5}]
        story = opendata.exoplanet_story(rows, date(2026, 12, 28))
        self.assertEqual(story["title"], "Astronomers now know 1,215 planets around other stars, 5 of them found in 2026")

    def test_all_countries_in_one_figure(self):
        values = {**{f"Land {n}": 60.0 + n / 10 for n in range(100)}, "Bangladesh": 74.94}
        story = worldbank.atlas_story(values, "SP.DYN.LE00.IN", "2024", date(2026, 12, 28))
        self.assertIn("Bangladesh, at 74.9 years, is number 1 of 101 countries.", story["summary"])
        self.assertIn("is highest in Bangladesh, at 74.9 years, and lowest in Land 0, at 60.0 years", story["title"])
        shared = worldbank.atlas_story({**values, "Malta": 74.9}, "SP.DYN.LE00.IN", "2024", date(2026, 12, 28))
        self.assertIn("reaches 74.9 years in", shared["title"])
        with self.assertRaises(ValueError):
            worldbank.atlas_story({"A": 1.0}, "SP.DYN.LE00.IN", "2024", date(2026, 12, 28))


class WorldBank(unittest.TestCase):
    NOW = date(2020, 6, 1)

    def test_strong_trend_becomes_a_labelled_forecast(self):
        story = worldbank.make_story("IT.NET.USER.ZS", [(str(2005 + i), 15 + 3 * i) for i in range(15)], self.NOW)
        self.assertTrue(story["figure"]["is_prediction"])
        self.assertIn("not a forecast by the World Bank", story["summary"])

    def test_noisy_or_broken_series_stays_a_plain_line(self):
        noisy = [(str(2005 + i), 5 + (i % 3)) for i in range(15)]
        self.assertFalse(worldbank.make_story("FP.CPI.TOTL.ZG", noisy, self.NOW)["figure"]["is_prediction"])
        gap = [(str(2005 + i + (i > 7)), 15 + 3 * i) for i in range(15)]
        self.assertFalse(worldbank.make_story("IT.NET.USER.ZS", gap, self.NOW)["figure"]["is_prediction"])


class Compare(unittest.TestCase):
    """Creative questions about two measures, or about how things changed."""
    YEAR = date.today().year - 2

    def table(self, name, unit, value, years=None):
        """30 countries, C00 to C29, and Bangladesh as C05."""
        rows = [("Bangladesh" if i == 5 else f"Land {i}", "BGD" if i == 5 else f"C{i:02d}", year, float(value(i, year))) for i in range(30) for year in years or (self.YEAR - 1, self.YEAR)]
        table = compare.Table("x-" + name.lower(), name, unit, "Data House (2026)", rows)
        table.name = name
        return table

    def test_plans_are_tidied_or_refused(self):
        ok = compare.valid({"kind": "against", "measures": ["a", "b", "c"], "places": ["India", "India"], "top": {"by": 9, "order": "lowest", "count": 99}, "since": 5})
        self.assertEqual(ok, {"kind": "against", "measures": ["a", "b"], "places": ["India"], "top": {"by": 1, "lowest": True, "both": False, "count": 10}, "since": None})
        for bad in (None, "x", {"kind": "other"}, {"kind": "against", "measures": ["a"]}, {"kind": "together", "measures": ["a", "b"]}, {"kind": "years", "measures": ["a"]}, {"kind": "years", "measures": [], "places": ["India"]}):
            self.assertIsNone(compare.valid(bad), bad)

    def test_two_measures_against_each_other(self):
        dirt, life = self.table("Dirt", "grams", lambda i, y: 100 - i), self.table("Life", "years", lambda i, y: 50 + i)
        life.values["C28"] = {self.YEAR - 9: 78.0}  # too long ago to stand beside the others
        life.values["C27"] = {self.YEAR - 2: 77.0}
        ask = {"kind": "against", "measures": [], "places": [], "top": {"by": 2, "lowest": False, "both": False, "count": 3}, "since": None}
        result = compare.against(ask, dirt, life, tiny={"C29"})
        said = " ".join(result["found"])
        self.assertIn("almost always have a lower one for life", said)
        self.assertIn(f"numbers from {self.YEAR}, or a country's newest one since {self.YEAR - 2}", said)
        self.assertIn("Highest life, number 1: Land 27: Dirt 73 (lowest of 28), Life 77 (highest of 28).", said)
        self.assertIn("For comparison, Bangladesh", said)
        data = result["figure"]["data"]
        self.assertEqual({r["label"] for r in data if r["series"] != compare.OTHERS}, {"Land 27", "Land 26", "Land 25"})
        self.assertTrue(data[-1]["series"] != compare.OTHERS, "drawn last, so on top")
        self.assertNotIn("Land 29", {r["label"] for r in data}, "tiny")
        self.assertEqual(chart_of(result["figure"]["kind"], result["figure"]["chart_spec"]), "scatter")
        with self.assertRaisesRegex(ValueError, "no recent year"):
            compare.against(ask, dirt, self.table("Old", "", lambda i, y: i, years=(1990, 1991)), set())

    def test_the_best_and_the_worst_in_one_figure(self):
        dirt, life = self.table("Dirt", "", lambda i, y: 100 - i), self.table("Life", "", lambda i, y: 50 + i)
        top = compare.valid({"kind": "against", "measures": ["dirt", "life"], "top": {"by": 2, "order": "both", "count": 3}})["top"]
        result = compare.against({"places": [], "top": top, "since": None}, dirt, life, set())
        groups = {}
        for r in result["figure"]["data"]:
            groups.setdefault(r["series"], set()).add(r["label"])
        self.assertEqual(groups["Highest life"], {"Land 29", "Land 28", "Land 27"})
        self.assertEqual(groups["Lowest life"], {"Land 0", "Land 1", "Land 2"})
        self.assertIn("Lowest life, number 1: Land 0:", " ".join(result["found"]))
        scale = result["figure"]["chart_spec"]["layer"][0]["encoding"]["color"]["scale"]
        self.assertEqual((scale["domain"], len(set(scale["range"]))), (["Highest life", "Lowest life", compare.OTHERS], 3))
        named = {v for r in result["figure"]["data"] for k, v in r.items() if k.startswith("tag")}
        self.assertTrue(groups["Highest life"] | groups["Lowest life"] <= named, "all six have their names")

    def test_who_is_missing_is_said(self):
        dirt, life = self.table("Dirt", "", lambda i, y: 100 - i), self.table("Life", "", lambda i, y: 50 + i)
        del dirt.values["C29"]
        result = compare.against({"places": [], "top": {"by": 2, "lowest": False, "both": False, "count": 2}, "since": None}, dirt, life, set())
        self.assertIn("Left out, because the other number is missing: Land 29.", result["found"])

    def test_going_together(self):
        self.assertAlmostEqual(compare.go_together([1, 2, 3, 4], [10, 20, 30, 4000]), 1)
        self.assertAlmostEqual(compare.go_together([1, 2, 3, 4], [9, 7, 5, 1]), -1)
        self.assertEqual(compare.go_together([1, 2, 3], [5, 5, 5]), 0)
        self.assertEqual(compare.ranks([5, 1, 5]), [2.5, 1, 2.5])
        self.assertIn("little link", compare.finding(0.1, "a", "b"))

    def test_one_country_over_the_years(self):
        span = range(1990, 2021)
        income, life = self.table("Income", "$", lambda i, y: 100 * (1 + (y - 1990) / 10), span), self.table("Life", "years", lambda i, y: 50 + (y - 1990) / 2, span)
        result = compare.together({"places": ["bangladesh"], "since": 1980}, [income, life])
        self.assertIn("Income went from $100 in 1990 to $400 in 2020 ($), up 300%.", result["found"])
        self.assertIn("The question starts in 1980, but the numbers only go back to 1990.", result["found"])
        last = {r["series"]: r["y"] for r in result["figure"]["data"] if r["x"] == "2020"}
        self.assertEqual(last, {"Income": 400, "Life": 130}, "both start at 100")
        with self.assertRaisesRegex(ValueError, "Atlantis"):
            compare.together({"places": ["Atlantis"], "since": None}, [income, life])

    def test_countries_over_the_years_and_who_overtook_whom(self):
        life = self.table("Life", "years", lambda i, y: 60 + (y - 2000) if i == 5 else 65, range(2000, 2011))
        result = compare.years({"places": ["Bangladesh", "Land 1", "Atlantis"], "top": None, "since": None}, life, set())
        self.assertIn("Bangladesh has been above Land 1 since 2006.", result["found"])
        self.assertIn("No data for: Atlantis.", result["found"])
        self.assertLessEqual(len(compare._thin(list(range(1900, 2025)), 40)), 40)
        self.assertEqual(compare._thin(list(range(1900, 2025)), 40)[-1], 2024)

    def test_words_are_checked_and_replaced_when_they_stay_wrong(self):
        dirt, life = self.table("Dirt", "", lambda i, y: 100 - i), self.table("Life", "", lambda i, y: 50 + i)
        result = compare.against({"places": [], "top": {"by": 2, "lowest": False, "both": False, "count": 2}, "since": None}, dirt, life, set())
        good = {"title": "People in Land 29 live longest, at 79 years", "summary": "Land 29 has the highest number of all the countries compared here, and little dirt."}
        for wrong, why in (({**good, "title": "Dirt causes shorter lives in most countries"}, "causes the other"), ({**good, "summary": good["summary"] + " That is 123.4 more."}, "123.4"), ({**good, "title": "Dirt"}, "length")):
            ai = mock.Mock()
            ai.ask_json.side_effect = [wrong, good]
            story = compare.story_of(ai, "q", result, "")
            self.assertEqual(story["title"], good["title"])
            self.assertIn(why, json.loads(ai.ask_json.call_args.args[2])["last_problem"])
        ai.ask_json.side_effect = [wrong] * 3
        story = compare.story_of(ai, "q", result, "")
        self.assertEqual(story["title"], "How dirt and life go together in 30 countries")
        self.assertIn("don't show that one causes the other", story["summary"])
        self.assertEqual([s["label"] for s in story["sources"]], ["Dirt", "Life"])

    def test_the_words_get_another_try_when_the_check_objects(self):
        ask = {"kind": "years", "measures": ["life"], "places": ["Bangladesh", "Land 1"], "top": None, "since": None}
        life = self.table("Life", "years", lambda i, y: i + y - 2000, range(2000, 2011))
        words = lambda title: {"title": title, "summary": "Land 1 stays below Bangladesh in every single year that is shown here."}
        for verdicts, title, passed in (([(True, "ok")], "The first headline of the two", True), ([(False, "wrong"), (True, "ok")], "The second headline of the two", True), ([(False, "a"), (False, "b")], "The first headline of the two", False)):
            ai, check = mock.Mock(), mock.Mock(side_effect=verdicts)
            ai.ask_json.side_effect = [words("The first headline of the two"), words("The second headline of the two")]
            with mock.patch.object(compare, "tables_for", return_value=([life], "")), mock.patch.object(compare, "small_countries", return_value=set()):
                story = compare.answer(ai, "q", ask, check)
            self.assertEqual((story["title"], creative.check(ai, "q", story)[0]), (title, passed))

    def test_names_never_cover_each_other(self):
        spots = [("Japan", 0.1, 0.9), ("Hong Kong", 0.12, 0.92), ("South Korea", 0.14, 0.9), *((f"Land {i}", i / 40, 0.5) for i in range(40))]
        side = compare.place_names(spots, {"Japan", "Hong Kong", "South Korea"})
        self.assertTrue({"Japan", "Hong Kong", "South Korea"} <= side.keys())
        self.assertGreater(len({side[n] for n in ("Japan", "Hong Kong", "South Korea")}), 1, "not all above their dots")
        self.assertLessEqual(len(side), compare.MOST_NAMES)

    def test_a_dataset_that_does_not_open_is_swapped(self):
        good = self.table("Life", "years", lambda i, y: i)
        load = lambda slug: good if slug == "good" else (_ for _ in ()).throw(ValueError("its licence is not open"))
        listed = [{"slug": s, "title": s, "unit": "", "newest": 2024, "places": 200, "about": ""} for s in ("closed", "good")]
        ai = mock.Mock()
        ai.ask_json.side_effect = [{"picks": [1], "names": ["Life"]}, {"picks": [1], "names": ["Life span"], "note": "n"}]
        with mock.patch.object(compare, "offers", return_value=listed), mock.patch.object(compare, "load", side_effect=load):
            [table], note = compare.tables_for(ai, "q", ["life"])
        self.assertEqual((table.name, good.name, note), ("Life span", "Life", "n"), "a name for one question doesn't stick")
        ai.ask_json.side_effect = [{"picks": [0], "names": []}]
        with mock.patch.object(compare, "offers", return_value=listed), self.assertRaisesRegex(ValueError, "Try another word"):
            compare.tables_for(ai, "q", ["life"])

    def test_only_the_words_of_a_large_figure_are_rewritten(self):
        old = {"url": "https://x.org/", "excerpt": "Land 1 has 5.", "feedback": "Shorter title", "last_error": None, "title": "A long old title", "summary": "Land 1 has 5, more than all others.", "topic": "Creative",
               "kind": "comparison", "chart_spec": {"a": 1}, "data": [{"label": f"Land {i}", "x": i, "y": i} for i in range(60)]}
        ai = mock.Mock()
        ai.ask_json.return_value = {"possible": True, "title": "A new title", "summary": "Land 1 has 5, more than all the others."}
        story, _ = analyze.revise(ai, old)
        self.assertEqual((story["title"], story["figure"]["data"]), ("A new title", old["data"]))
        ai.ask_json.return_value = {"possible": False, "reason": "Another figure is needed"}
        with self.assertRaisesRegex(analyze.CannotFix, "Another figure"):
            analyze.revise(ai, old)


class Newest(unittest.TestCase):
    """Datasets by country that already have last year's numbers."""
    def test_offered_first_and_only_for_the_same_thing(self):
        self.assertEqual([o["slug"] for o in newest.offers("inflation rate")], ["now:inflation"])
        self.assertEqual([o["slug"] for o in newest.offers("refugees by origin")], ["now:refugees-from", "now:refugees-in"])
        self.assertEqual(newest.offers("youth unemployment") + newest.offers("food inflation") + newest.offers("life expectancy"), [])

    def test_a_year_of_inflation_needs_enough_months(self):
        row = lambda month, value, code="BGD": {"classif1": "COI_COICOP_CP01T12", "ref_area": code, "time": month, "obs_value": value}
        rows = [row(f"2026M{m:02d}", str(m)) for m in range(1, 11)] + [row("2025M01", "9"), row("2027M01", "5"), row("2026M01", "5", "X01")]
        self.assertEqual(newest.inflation_rows(rows, {"BGD": "Bangladesh"}, date(2027, 1, 1)), [("Bangladesh", "BGD", 2026, 5.5)])

    def test_refugees_without_a_count_are_left_out(self):
        rows = [{"coo": "SYR", "year": 2026, "refugees": 5}, {"coo": "ABW", "year": 2026, "refugees": "0"}, {"coo": "SYR", "year": 2027, "refugees": 6}]
        self.assertEqual(newest.refugee_rows(rows, "coo", {"SYR": "Syria", "ABW": "Aruba"}, date(2027, 1, 1)), [("Syria", "SYR", 2026, 5.0)])


class Bangladesh(unittest.TestCase):
    def test_beside_its_neighbours(self):
        years = [str(y) for y in range(2015, 2025)]
        lines = {name: [(y, start + i) for i, y in enumerate(years)] for name, start in (("Bangladesh", 60), ("India", 58), ("Pakistan", 50), ("Nepal", 55), ("Sri Lanka", 70))}
        lines["India"].append(("2025", 90))  # only one country has 2025, so 2024 is compared
        story = worldbank.home_story(lines, "SP.DYN.LE00.IN", today=date(2026, 12, 24))
        self.assertEqual(story["title"], "Life expectancy in Bangladesh reached a record 69.0 years in 2024, from 60.0 years in 2015")
        self.assertIn("Sri Lanka had the highest", story["summary"])
        self.assertIn("Bangladesh was at 60.0 years in 2015", story["summary"])
        with self.assertRaises(ValueError):
            worldbank.home_story({k: v for k, v in lines.items() if k != "Bangladesh"}, "SP.DYN.LE00.IN", today=date(2026, 12, 24))

    def test_the_numbers_choose_the_headline_not_a_fixed_neighbour(self):
        years = [str(y) for y in range(2015, 2026)]
        flat = {"Bangladesh": [50.0] * 11, "India": [70.0] * 11, "Pakistan": [40.0] * 11, "Nepal": [30.0] * 11}
        title = lambda **change: worldbank.home_story({n: list(zip(years, v)) for n, v in {**flat, **change}.items()}, "SP.DYN.LE00.IN", today=date(2026, 12, 28))["title"]
        rising = [50.0 + i for i in range(11)]
        self.assertEqual(title(Bangladesh=rising, Pakistan=[55.5] * 11), "Life expectancy in Bangladesh rose above Pakistan's level in 2021, and stood at 60.0 years in 2025")
        self.assertEqual(title(Nepal=[45.5 + i for i in range(11)]), "Life expectancy in Bangladesh fell below Nepal's level in 2020, and stood at 50.0 years in 2025")
        self.assertEqual(title(India=[40.0] * 10 + [60.0]), "Life expectancy in Bangladesh fell below India's level in 2025, at 50.0 years")
        self.assertEqual(title(Bangladesh=[52.0] + [50.0] * 9 + [51.0]), "Life expectancy in Bangladesh rose to 51.0 years in 2025, from 50.0 years a year earlier")
        self.assertEqual(title(), "Life expectancy in Bangladesh stayed at 50.0 years in 2025")
        # A neighbour that reports late doesn't hold back Bangladesh's own newest number.
        late = worldbank.home_story({n: list(zip(years, v))[:None if n == "Bangladesh" else 10] for n, v in {**flat, "Bangladesh": rising}.items()}, "SP.DYN.LE00.IN", today=date(2026, 12, 28))
        self.assertIn("60.0 years in 2025", late["title"])
        self.assertIn("In 2024, the newest year with numbers for all 4", late["summary"])

    def test_refugees_from_myanmar(self):
        points = [(str(y), 200_000 + 50_000 * i) for i, y in enumerate(range(2015, 2027))]
        story = opendata.rohingya_story(points, date(2026, 12, 24))
        self.assertEqual(story["title"], "Bangladesh sheltered 0.75 million refugees from Myanmar in mid-2026")
        self.assertIn("middle of the year", story["summary"])
        self.assertFalse(story["figure"]["is_prediction"])


class Official(unittest.TestCase):
    def test_retired_datasets_are_refused(self):
        today = date(2026, 12, 22)
        for label, ok in (("2026-11", True), ("2026-08", True), ("2025-12", False), ("2023", True), ("2022", False)):
            if ok:
                stats.check_fresh(label, today)
            else:
                with self.assertRaises(ValueError, msg=label):
                    stats.check_fresh(label, today)

    def test_a_part_never_passes_for_the_whole(self):
        kind = "Death rate in ongoing conflicts (best estimate) - Conflict type: "
        for parts in (["One-sided violence", "Non-state", "Intrastate", "Interstate"], [kind + k for k in ("one-sided violence", "non-state conflict", "intrastate", "interstate")], ["Men", "Women"]):
            with self.assertRaisesRegex(ValueError, "parts"):
                official.main_column(parts)
        self.assertEqual(official.main_column(["Anything"]), 0)
        self.assertEqual(official.main_column(["High estimate", "Best estimate", "Low estimate"]), 1)
        self.assertEqual(official.main_column(["Average", "Lower bound", "Upper bound"]), 0)
        self.assertEqual(official.main_column(["Men", "Women", "Both sexes"]), 2)

    def test_only_open_licences(self):
        for name in ("CC BY 4.0", "CC BY 3.0 IGO", "Creative Commons BY 4.0", "Open Government License v3", "Open Government Licence v3.0", "Public domain"):
            self.assertTrue(official.is_open(name), name)
        for name in (None, "", "CC BY-NC 4.0", "CC BY-ND 4.0", "CC BY-NC-SA 3.0 IGO", "© Energy Institute 2026", "Copyright © UNICEF"):
            self.assertFalse(official.is_open(name), name)

    def test_reads_eurostat_with_missing_months(self):
        res = {"id": ["unit", "geo", "time"], "size": [1, 2, 2], "value": {"0": 4.1, "2": 10.3, "3": 10.2},
               "dimension": {"geo": {"category": {"index": {"DE": 0, "ES": 1}}}, "time": {"category": {"index": {"2026-10": 0, "2026-11": 1}}}}}
        self.assertEqual(official.read_eurostat(res), {"DE": {"2026-10": 4.1}, "ES": {"2026-10": 10.3, "2026-11": 10.2}})
        with self.assertRaises(ValueError):
            official.read_eurostat({**res, "size": [5, 2, 2]})

    def test_monthly_story_reads_naturally_and_is_never_projected(self):
        points = [(f"2025-{m:02d}", 2 + m / 10) for m in range(1, 13)]
        story = stats.trend_story(points, name="EU inflation", axis="Inflation (%)", unit="%", digits=1, topic="Economy",
                                  source="Eurostat", url="https://ec.europa.eu/x", excerpt="x", today=date(2026, 1, 20))
        self.assertEqual(story["title"], "EU inflation rises to 3.2% in December 2025")
        self.assertEqual(story["figure"]["kind"], "time_series")

    def test_one_bar_per_earthquake_place(self):
        quakes = [{"mag": m, "place": p} for m, p in ((6.1, "9 km N of Hualien City, Taiwan"), (7.2, "40 km E of Hualien City, Taiwan"),
                                                      (6.5, "Banda Sea"), (5.9, "5 km S of Lae, Papua New Guinea"))]
        story = official.earthquake_story(quakes, date(2026, 11, 1))
        self.assertEqual(story["title"], "Strongest earthquake of November 2026: magnitude 7.2 near Hualien City, Taiwan")
        self.assertEqual([r["y"] for r in story["figure"]["data"]], [7.2, 6.5, 5.9])

    def test_shared_first_place(self):
        rows = [{"x": "Spain", "y": 9}, {"x": "Romania", "y": 9}, {"x": "Italy", "y": 2}]
        self.assertEqual(official._top(rows), "Spain and Romania have")

    def test_every_section_has_official_figures(self):
        self.assertEqual({s.topic for s in official.every_story()}, set(analyze.TOPICS) | {"Digs"})

    def test_impossible_numbers_are_refused(self):
        points = [(str(2010 + i), 2.0 + i / 10) for i in range(15)]
        points[4] = ("2014", 139_748_925.9)
        with self.assertRaisesRegex(ValueError, "looks wrong"):
            stats.trend_story(points, name="Research", axis="%", unit="%", digits=1, topic="World", source="x", url="https://x.org", excerpt="x", today=date(2025, 1, 1))

    WHERE = {"topic": "World", "url": "https://x.org/", "excerpt": "x"}

    def test_this_year_beside_earlier_ones(self):
        points = [(f"{y}-{m:02d}", 100 * (y - 2022) + m) for y in range(2023, 2027) for m in range(1, 13) if (y, m) <= (2026, 9)]
        story = stats.seasons_story(points, name="Visits", axis="Visits", digits=0, source="x", today=date(2026, 11, 1), **self.WHERE)
        self.assertEqual(story["title"], "Visits in September 2026 are 32% above a year earlier, at 409")
        self.assertEqual([r["x"] for r in story["figure"]["data"][:5]], ["Jan"] * 4 + ["Feb"])

    def test_same_month_through_the_years(self):
        points = [(f"{y}-11", 10 + (y - 1990) / 10) for y in range(1990, 2027)]
        tell = lambda p: stats.same_month_story(p, what="worldwide", most="warmest", axis="°C", digits=1, unit="°C", source="x", today=date(2026, 12, 1), **self.WHERE)
        self.assertEqual(tell(points)["title"], "November 2026 was the warmest November worldwide since 1990")
        self.assertIn("That beats the 13.5°C of 2025.", tell(points)["summary"])
        self.assertEqual(tell(points[:-1] + [("2026-11", 13.35)])["title"], "November 2026 was the third warmest November worldwide since 1990")

    def test_empty_sections_go_first(self):
        items = [("Economy", 1), ("Economy", 2), ("Sport", 1), ("Health", 1), ("Sport", 2)]
        order = pipeline.by_need(items, lambda i: i[0], pipeline.Counter({"Economy": 3, "Health": 1}))
        self.assertEqual(order, [("Sport", 1), ("Sport", 2), ("Health", 1), ("Economy", 1), ("Economy", 2)])

class OpenData(unittest.TestCase):
    TODAY = date(2026, 12, 23)

    def test_reads_prices_from_a_spreadsheet(self):
        space = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
        words = ["Crude oil, Brent ", "Gold", "($/bbl)", "($/troy oz)", "2026M10", "2026M11", "…"]
        s = lambda at, word: f'<c r="{at}" t="s"><v>{words.index(word)}</v></c>'
        rows = [s("B1", words[0]) + s("C1", "Gold"), s("B2", "($/bbl)") + s("C2", "($/troy oz)"),
                s("A3", "2026M10") + '<c r="B3"><v>125.5</v></c>' + s("C3", "…"), s("A4", "2026M11") + '<c r="B4"><v>95.3</v></c><c r="C4"><v>3821</v></c>']
        out = io.BytesIO()
        with zipfile.ZipFile(out, "w") as book:
            book.writestr("xl/workbook.xml", f'<workbook {space}><sheets><sheet name="Notes"/><sheet name="Monthly Prices"/></sheets></workbook>')
            book.writestr("xl/sharedStrings.xml", f"<sst {space}>{''.join(f'<si><t>{w}</t></si>' for w in words)}</sst>")
            book.writestr("xl/worksheets/sheet2.xml", f"<worksheet {space}><sheetData>{''.join(f'<row>{r}</row>' for r in rows)}</sheetData></worksheet>")
        sheet = opendata.read_sheet(out.getvalue(), "Monthly Prices")
        self.assertEqual(opendata.price_series(sheet, "Crude oil, Brent", "($/bbl)"), [("2026-10", 125.5), ("2026-11", 95.3)])
        self.assertEqual(opendata.price_series(sheet, "Gold", "($/troy oz)"), [("2026-11", 3821.0)])
        with self.assertRaisesRegex(ValueError, "no longer in"):
            opendata.price_series(sheet, "Gold", "($/kg)")

    def test_the_running_month_is_left_out(self):
        self.assertEqual(opendata.whole_months([("2026-11", 1), ("2026-12", 2)], self.TODAY), [("2026-11", 1)])

    def test_food_prices_compare_only_the_same_markets(self):
        row = lambda when, food, market, price: {"date": f"{when}-15", "commodity": food, "unit": "KG", "market_id": market, "price": str(price), "pricetype": "Retail", "priceflag": "actual"}
        foods = list(opendata.STAPLES)[:6]
        rows = [row(when, f, m, price) for f in foods for m in "abc" for when, price in (("2025-10", 100), ("2026-10", 110))]
        rows += [row("2026-10", f, "new and dear", 900) for f in foods] + [row("2026-11", f, "a", 500) for f in foods]
        month, changes = opendata.price_changes(rows, fewest=3)
        self.assertEqual(month, "2026-10")  # November has no month a year earlier to compare with
        self.assertEqual({round(change, 6) for _, change in changes}, {10.0})
        story = opendata.food_story("2026-10", [("Eggs", 6.7), ("Sugar", 4.3), ("Green chilli", -40.1)])
        self.assertEqual(story["title"], "Green chilli cost 40.1% less than a year earlier in Bangladesh's markets in October 2026")

    def test_conflict_deaths_count_one_month_and_say_provisional(self):
        event = lambda country, best, end="2026-11-20": {"country": country, "best": best, "date_end": end}
        story = opendata.conflict_story([event("Yemen (North Yemen)", "50"), event("Sudan", "30"), event("Sudan", "40", "2026-12-01"), event("Mali", "10"),
                                         event("Mali", ""), event("Mali", "5", None)], "2026-11")
        self.assertEqual(story["figure"]["data"], [{"x": "Yemen", "y": 50}, {"x": "Sudan", "y": 30}, {"x": "Mali", "y": 10}])
        self.assertIn("90 deaths worldwide", story["summary"])
        self.assertIn("provisional", story["summary"])

    def test_refugee_numbers_say_when_in_the_year(self):
        rows = [{"year": 2026, "coo_name": n, "refugees": r} for n, r in (("Ukraine", 5_190_000), ("Syrian Arab Rep.", "5010000"), ("Sudan", 2_930_000), ("Unknown", 9_000_000), ("Aruba", "-"))]
        story = opendata.refugee_story(rows, self.TODAY)
        self.assertEqual(story["title"], "More refugees come from Ukraine than from any other country: 5.19 million in mid-2026")
        self.assertEqual([r["x"] for r in story["figure"]["data"]], ["Ukraine", "Syria", "Sudan"])
        self.assertIn("at the end of 2026", opendata.refugee_story(rows, date(2027, 7, 1))["title"])

    def test_ai_models_made_in_two_countries_count_for_both(self):
        model = lambda where, when="2026-05-01": {"Publication date": when, "Country (of organization)": where}
        models = [model("United States of America")] * 3 + [model("France,United States of America"), model("China"), model("China"), model(""), model("China", "2025-01-01")]
        story = opendata.ai_story(models, self.TODAY)
        self.assertEqual(story["figure"]["data"], [{"x": "United States", "y": 4}, {"x": "China", "y": 2}, {"x": "France", "y": 1}])
        self.assertTrue(story["title"].startswith("The United States leads"))

    def test_developers_leave_out_the_eu_as_a_country(self):
        rows = [{"year": y, "quarter": "2", "iso2_code": c, "developers": n} for y, c, n in (("2026", "EU", "99000000"), ("2026", "US", "35000000"), ("2026", "IN", "29000000"),
                ("2026", "JP", "6000000"), ("2025", "US", "30000000"), ("2025", "IN", "20000000"), ("2025", "JP", "5000000"))]
        story = opendata.developer_story(rows, self.TODAY)
        self.assertEqual([r["x"] for r in story["figure"]["data"]], ["United States", "India", "Japan"])
        self.assertIn("India grew fastest, by 45%", story["summary"])

    def test_poll_average_uses_the_last_day_of_whole_months(self):
        days = {f"2026-{m:02d}-{d:02d}": {"approve": {"average": 40 - m / 10 + d / 100}, "disapprove": {"average": 58}} for m in range(6, 13) for d in (1, 20)}
        story = opendata.approval_story(days, self.TODAY)
        self.assertIn("39.1% of Americans", story["title"])
        self.assertIn("down from 39.2% in October 2026", story["summary"])
        self.assertEqual(story["figure"]["data"][-1]["x"], "2026-11")
        with self.assertRaises(ValueError):
            opendata.approval_story(days, date(2027, 6, 1))


class Outages(unittest.TestCase):
    def test_a_broken_host_is_asked_again_a_few_times(self):
        for answers, want in (([500, 503, "answer"], "answer"), ([500] * 9, None), ([400, "answer"], None)):
            left = list(answers)

            def reply(*_, **__):
                got = left.pop(0)
                if isinstance(got, int):
                    raise ai_module.HttpError(got, "broken")
                return got

            with mock.patch.object(ai_module, "request_json", reply), mock.patch.object(ai_module.time, "sleep"):
                if want:
                    self.assertEqual(Ai(None)._patiently("https://x"), want)
                else:
                    with self.assertRaises(ai_module.HttpError):
                        Ai(None)._patiently("https://x")
            self.assertEqual(len(answers) - len(left), 1 if answers[0] == 400 else 3)

    def test_an_outage_does_not_use_up_a_creative_prompt(self):
        class Db:
            def __init__(self):
                self.runs, self.failed = [], []

            def rpc(self, fn, **args):
                if fn == "creative_failed":
                    self.failed.append(args["p_reason"])
                    return "waiting"
                return [{"id": 7, "prompt": "Which animals kill the most people?"}]

            def select(self, *_, **__):
                return self.runs[::-1]

            def insert(self, *_):
                self.runs.append({"started_at": datetime.now(timezone.utc).isoformat(), "stats": {}})
                return [{"id": len(self.runs)}]

            def update(self, _, row, **__):
                self.runs[-1]["stats"] = row["stats"]

            def age(self, hours):
                for r in self.runs:
                    r["started_at"] = (datetime.fromisoformat(r["started_at"]) - timedelta(hours=hours)).isoformat()

        ai = mock.Mock(configured=True, search_model="s")
        for problem in (ai_module.HttpError(500, "Internal Server Error"), AiUnavailable("can't be reached")):
            db = Db()
            with mock.patch.object(creative, "make", side_effect=problem) as make:
                self.assertEqual(pipeline.run_creative(db, ai)["outage"], 7)
                self.assertIsNone(pipeline.run_creative(db, ai), "not again within the hour")
                self.assertIsNotNone(pipeline.run_creative(db, ai, force=True), "unless asked to")
                for _ in range(5):
                    db.age(6)
                    pipeline.run_creative(db, ai)
                self.assertEqual((make.call_count, db.failed), (7, []))
                db.age(6)
                pipeline.run_creative(db, ai)
                self.assertEqual(len(db.failed), 1, "gives the next prompt a turn after two days")
        db = Db()
        with mock.patch.object(creative, "make", side_effect=ValueError("Only 0 numbers")):
            pipeline.run_creative(db, ai)
        self.assertEqual(db.failed, ["Only 0 numbers"], "a question without an answer still counts")


class Fetching(unittest.TestCase):
    def test_a_cut_off_file_is_refused(self):
        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b"x" * 100)

            def log_message(self, *_):
                pass

        with HTTPServer(("127.0.0.1", 0), Handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            url = f"http://127.0.0.1:{server.server_port}/"
            self.assertEqual(len(request(url, max_bytes=100)), 100)
            with self.assertRaisesRegex(ValueError, "larger than"):
                request(url, max_bytes=99)
            server.shutdown()

    def test_waits_its_turn_when_wikipedia_is_busy(self):
        busy, waits = web.HttpError(429, "too many requests", "7"), []
        hits = {"query": {"search": [{"title": "List of tallest buildings"}]}}
        with mock.patch.object(web.time, "sleep", waits.append):
            with mock.patch.object(web, "request_json", side_effect=[busy, web.HttpError(429, "x"), hits]):
                self.assertEqual(web.wikipedia("tall"), ["https://en.wikipedia.org/wiki/List_of_tallest_buildings"])
            self.assertEqual(waits, [7, 10])
            with mock.patch.object(web, "request_json", side_effect=busy) as ask:
                self.assertEqual((web.wikipedia("tall"), ask.call_count), ([], web.BUSY_TRIES))
            for problem in (web.HttpError(500, "x"), URLError("offline")):
                with mock.patch.object(web, "request_json", side_effect=problem):
                    self.assertEqual(web.wikipedia("tall"), [])

    def test_one_bad_link_only_skips_that_page(self):
        for url in ("https://example.com:abc/", "https://[broken/", "http://example.com/", "https://127.0.0.1/"):
            self.assertIsNone(web.fetch_text(url), url)
        with mock.patch.object(web, "is_public", return_value=True), mock.patch("urllib.request.OpenerDirector.open", side_effect=IncompleteRead(b"")):
            self.assertIsNone(web.fetch_text("https://example.com/"))


class Sport(unittest.TestCase):
    TODAY = date(2026, 12, 22)

    def match(self, teams, day="2026-12-20", **outcome):
        over = lambda *runs: {"deliveries": [{"batter": "A", "runs": {"batter": r, "total": r}} for r in runs]}
        out = {"deliveries": [{"batter": "B", "runs": {"batter": 0, "total": 0}, "wickets": [{}]}]}
        return {"info": {"gender": "male", "match_type": "T20", "team_type": "international", "teams": teams, "dates": [day], "city": "Dhaka",
                         "outcome": outcome or {"winner": teams[0], "by": {"wickets": 1}}},
                "innings": [{"team": teams[1], "overs": [over(1, 2), out]}, {"team": teams[0], "overs": [over(4)]}]}

    def test_picks_the_biggest_recent_match_with_a_plain_result(self):
        matches = {"1": self.match(["Nepal", "Oman"], "2026-12-21"), "2": self.match(["Bangladesh", "India"]), "3": self.match(["India", "England"], "2026-11-01"),
                   "4": self.match(["Australia", "India"], "2026-12-21", result="no result")}
        self.assertEqual(sport.best_match(matches, "male", self.TODAY)[0], "2")
        with self.assertRaises(ValueError):
            sport.best_match(matches, "female", self.TODAY)

    def test_match_story(self):
        story = sport.match_story("2", self.match(["Bangladesh", "India"]))
        self.assertEqual(story["title"], "Bangladesh beat India by 1 wicket in a T20 in Dhaka")
        self.assertIn("India batted first and made 3 for 1. Bangladesh replied with 4 for 0", story["summary"])
        self.assertEqual([(r["x"], r["y"]) for r in story["figure"]["data"]], [("0", 0), ("0", 0), ("1", 3), ("1", 4), ("2", 3)])

    def test_football_counts(self):
        row = lambda day, a, h, w, b, **more: {"date": day, "home_team": a, "away_team": b, "home": h, "away": w, "neutral": "FALSE", "tournament": "Friendly", **more}
        matches = [row("2026-11-01", "Peru", 2, 0, "Chad"), row("2026-11-04", "Mali", 0, 1, "Peru"), row("2026-11-05", "Chad", 3, 1, "Mali"), row("2026-11-06", "Cuba", 1, 0, "Chad"), row("2025-01-01", "Mali", 9, 0, "Peru")]
        self.assertEqual(sport.most_wins(matches, self.TODAY)["title"], "Peru has won the most men's international football matches of 2026: 2")
        with self.assertRaisesRegex(ValueError, "newest football result"):
            sport.most_wins(matches, date(2027, 6, 1))


    def test_bangladesh_by_year(self):
        row = lambda day, a, h, w, b, cup="SAFF Cup": {"date": day, "home_team": a, "away_team": b, "home": h, "away": w, "neutral": "FALSE", "tournament": cup}
        matches = [row("2024-06-01", "Bangladesh", 1, 0, "Nepal"), row("2025-06-01", "Bangladesh", 1, 1, "Nepal"), row("2026-03-01", "Nepal", 0, 2, "Bangladesh"), row("2026-06-01", "Bangladesh", 0, 1, "India"),
                   row("2026-07-01", "Bangladesh", 3, 1, "Bhutan"), row("2026-11-01", "Pakistan", 1, 0, "Bangladesh", "Friendly"), row("2026-11-20", "Peru", 1, 0, "Chad")]
        story = sport.bangladesh_year(matches, self.TODAY)
        self.assertEqual(story["title"], "Bangladesh's men have won 2 of their 4 football matches in 2026")
        self.assertIn("on 1 November 2026, they lost to Pakistan 1–0 in a friendly", story["summary"])
        self.assertEqual([(r["x"], r["y"]) for r in story["figure"]["data"]], [("2024", 1), ("2025", 0), ("2026", 2)])

    def test_every_day_has_football_and_two_other_sports(self):
        groups = {name: {s.make for s in sources} for name, sources in official.SPORTS.items()}
        seconds = set()
        for n in range(6):
            first, second, third = official.sport_today(date(2027, 1, 1) + timedelta(days=n))
            self.assertEqual({s.make for s in first}, groups["football"])
            self.assertEqual({s.make for s in second}, groups["basketball"] | groups["tennis"])
            self.assertEqual({s.make for s in third}, groups["cricket"] | groups["more"])
            seconds.add(next(name for name in groups if second[0].make in groups[name]))
        self.assertEqual(seconds, {"basketball", "tennis"})
        self.assertNotEqual(*(official.sport_today(date(2027, 1, d))[0][0].make for d in (1, 2)))


class ClubFootball(unittest.TestCase):
    TODAY = date(2026, 12, 22)

    def page(self, *changes):
        rows = [f"| {i + 1} | Team {i}{' (C)' if i == 0 else ''} | 10 | {w} | 0 | {10 - w} | {w} | {10 - w} | x | {3 * w}{'[a]' if i == 1 else ''} | Note"
                for i, w in enumerate([9] * 4 + [7] * 4 + [3] * 4 + [1] * 4)]
        text = "\n".join(["League table", "| Pos | Team", *rows, "Updated to match(es) played on 20 December 2026. Source: x"])
        for old, new in changes:
            text = text.replace(old, new, 1)
        return text

    def test_reads_the_table(self):
        teams, updated = sport.read_table(self.page(), self.TODAY)
        self.assertEqual((len(teams), teams[0]["team"], teams[1]["points"], updated), (16, "Team 0", 27, "2026-12-20"))

    def test_shared_places_and_later_tables(self):
        teams, _ = sport.read_table(self.page(("| 10 | Team 9 ", "| 9 | Team 9 "), ("Updated to", "| 1 | Top scorer | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1\nUpdated to")), self.TODAY)
        self.assertEqual(len(teams), 16)

    def test_a_table_that_does_not_add_up_is_refused(self):
        for change in (("| 10 | 9 | 0 | 1 | 9 |", "| 10 | 9 | 0 | 1 | 99 |"), ("| 10 | 9 | 0 | 1 |", "| 10 | 10 | 0 | 0 |"), ("| 27", "| 57")):
            with self.assertRaisesRegex(ValueError, "add up"):
                sport.read_table(self.page(change), self.TODAY)
        with self.assertRaisesRegex(ValueError, "is from"):
            sport.read_table(self.page(), date(2027, 3, 1))

    LIST = "\n".join(["Top scorers", "[edit]", "| Rank | Player | Club | Goals [5]", "| 1 | Ann | Team 0 | 9", "| 2 | Bea [a] | Team 1 | 6", "| 3 | Cat | Team 2 | 5", "| 3 | Dee | Team 3 | 5", "| 5 | Eve | Team 0 | 4", "Hat-tricks"])

    def test_top_scorers_must_fit_their_clubs(self):
        teams, updated = sport.read_table(self.page(), self.TODAY)
        scorers, _ = sport.read_scorers(self.LIST, teams, updated)
        self.assertEqual(sport.read_scorers("As of 18 December 2026\n" + self.LIST, teams, updated)[1], "2026-12-18", "the list's own date")
        self.assertEqual([(p["player"], p["goals"]) for p in scorers], [("Ann", 9), ("Bea", 6), ("Cat", 5), ("Dee", 5), ("Eve", 4)])
        self.assertEqual(sport.scorers_story(scorers, "the League", updated, "https://x.org/a", 10)["title"], "Ann leads the League's scorers with 9 goals, 3 more than Bea")
        for old, new in (("Team 0 | 9", "Team 0 | 10"), ("Team 1 | 6", "Team 1 | 3"), ("| Dee", "| Cat"), ("| Rank", "| Place")):  # more than the club has, out of order, twice, no list
            with self.assertRaises(ValueError):
                sport.read_scorers(self.LIST.replace(old, new, 1), teams, updated)
        self.assertEqual([p["player"] for p in sport._whole(scorers, 3)], ["Ann", "Bea", "Cat"], "at least three")
        self.assertEqual(len(sport._whole(scorers + [{"player": "Fay", "club": "Team 1", "goals": 4}], 5)), 4, "level players stay together")

    def test_title_race(self):
        teams, updated = sport.read_table(self.page(), self.TODAY)
        race = lambda **change: sport.race_to_title([{**teams[0], **change}, *teams[1:]], "the League", updated, "https://x.org/a")["title"]
        self.assertEqual(race(), "Team 0 and Team 1 are level at the top of the League, with 27 points each")
        self.assertEqual(race(points=28), "Team 0 are 1 point clear of Team 1 at the top of the League")

    def test_start_is_compared_with_the_same_stage(self):
        games = [{"date": f"2020-01-{d:02d}", "team1": "A FC", "team2": "B", "score": {"ft": [1, 0]} if d < 4 else [0, 2]} for d in range(1, 7)]
        self.assertEqual(sport.leader_after(games, 3), (9, "A FC"))
        self.assertEqual(sport.leader_after(games, 6), (9, "B"))
        past = {y: (20 + y - 2015, "Old FC") for y in range(2015, 2026)}
        tell = lambda points: sport.start_story({"team": "New", "played": 12, "points": points}, past, 2026, "the League", "2026-12-20", "https://x.org/a")["title"]
        self.assertEqual(tell(31), "New lead the League with 31 points from 12 games, the best start by the League leaders since at least 2015–16")
        self.assertEqual(tell(28), "New lead the League with 28 points from 12 games")


class Schedule(unittest.TestCase):
    class Db:
        def __init__(self, last):
            self.last = last

        def select(self, *_, **__):
            return [{"started_at": self.last.isoformat()}] if self.last else []

    def test_headlines_every_6_hours_with_slack_for_schedule_drift(self):
        now = datetime(2026, 1, 10, tzinfo=timezone.utc)
        for hours, expected in ((None, True), (3, False), (5, False), (5.75, True), (9, True)):
            db = self.Db(now - timedelta(hours=hours) if hours else None)
            self.assertEqual(pipeline.due(db, "headlines", pipeline.HEADLINE_INTERVAL, now), expected, hours)

    def test_stories_once_a_day_on_the_first_run_after_the_hour(self):
        at = lambda day, hour, minute=0: datetime(2026, 12, day, hour, minute, tzinfo=timezone.utc)
        for last, now, expected in ((None, at(24, 3), True),
                                    (at(23, 6, 25), at(23, 23, 59), False),  # already today
                                    (at(23, 6, 25), at(24, 0, 17), True),  # a new day, though under 24 hours
                                    (at(23, 23, 50), at(24, 5), True),
                                    (at(24, 0, 0), at(24, 0, 17), False), (at(24, 5, 40), at(24, 11), False),
                                    (at(24, 5, 40), at(25, 2), True)):  # a late day doesn't make the next one late
            self.assertEqual(pipeline.stories_due(self.Db(last), now), expected, (last, now))

    def test_digs_once_a_week_from_thursday_and_only_with_their_section(self):
        class Db(self.Db):
            ready = True

            def select(self, table, **params):
                return super().select() if table == "pipeline_runs" else [{"id": 1}] if self.ready else []
        at = lambda day, hour=3: datetime(2027, 1, day, hour, tzinfo=timezone.utc)  # 7 January is a Thursday
        for last, now, expected in ((None, at(3), True), (at(3), at(6, 23), False), (at(3), at(7, 0), True), (at(7), at(13), False), (at(9), at(14), True)):
            self.assertEqual(pipeline.digs_due(Db(last), now), expected, (last, now))
        old = Db(None)
        old.ready = False
        self.assertFalse(pipeline.digs_due(old, at(7)), "0020_digs.sql has not run")


class Digs(unittest.TestCase):
    START, END = date(2026, 1, 1), date(2027, 1, 1)

    def test_every_week_begins_with_other_stories(self):
        weeks = [[m for _, m in digs.this_week(date(2027, 1, 7) + timedelta(days=7 * n))] for n in range(13)]
        self.assertTrue(all(len(set(w)) == len(digs.ALL) for w in weeks))
        first = [set(w[:digs.PER_WEEK]) for w in weeks]
        self.assertTrue(all(not a & b for a, b in zip(first, first[1:])), "nothing two weeks running")
        self.assertEqual(set.union(*first), {m for _, m in digs.ALL})

    def test_the_last_twelve_whole_months(self):
        self.assertEqual(digs.last_year(date(2027, 1, 3)), (self.START, self.END))
        self.assertEqual(digs.last_year(date(2026, 3, 31)), (date(2025, 3, 1), date(2026, 3, 1)))

    def test_the_loudest_hour_knows_that_the_city_counts_from_sunday(self):
        calls = {(d, h): 20 for d in range(7) for h in range(24)} | {(0, 0): 700, (3, 5): 2}
        story = digs.party_story(calls, date(2026, 11, 30), date(2026, 12, 28))
        self.assertEqual(story["title"], "700 complaints about loud music in four weeks: New York's loudest hour starts on Sunday at 12 am")
        self.assertIn("the night from Saturday to Sunday. The quietest starts on Wednesday at 5 am, with 2.", story["summary"])
        rows = {(r["series"], r["x"]): r["y"] for r in story["figure"]["data"]}
        self.assertEqual((len(rows), rows["Sunday", "12 am"], rows["Monday", "12 am"]), (168, 700, 20))

    def test_months_without_reports_count_as_none(self):
        with mock.patch.object(digs, "_city", lambda *_, **__: [{"m": "2026-07-01T00:00:00.000", "n": "200"}, {"m": "2026-08-01T00:00:00.000", "n": "150"}]), mock.patch.object(digs, "last_year", lambda _: (self.START, self.END)):
            story = digs.ice_cream_trucks()
        self.assertEqual(story["title"], "New Yorkers complained 350 times in a year about the noise of ice cream trucks, most of all in July")
        self.assertIn("January none", story["summary"])
        self.assertEqual([r["x"] for r in story["figure"]["data"]][:3], ["Jan", "Feb", "Mar"])

    def test_rescues_count_whole_months_only(self):
        animals = ["cat"] * 6 + ["bird"] * 3 + ["fox", "dog", "deer", "horse", "snake", "squirrel", "unknown - wild animal"]
        calls = [(date(2025 + (m > 12), (m - 1) % 12 + 1, 5), a) for m in range(9, 23) for a in animals * 2] + [(date(2026, 10, 20), "cat")]
        story = digs.rescue_story(calls, date(2027, 1, 3))  # October is not over in the file
        self.assertEqual(story["title"], "London's firefighters were called out to help 144 cats in a year, one every 61 hours")
        self.assertIn("October 2025 to September 2026", story["summary"])
        self.assertEqual(story["figure"]["data"][-1], {"x": "All others", "y": 24})
        with self.assertRaisesRegex(ValueError, "newest number"):
            digs.rescue_story(calls, date(2028, 1, 3))

    def test_pets_are_compared_by_share(self):
        rows = [("Luna", "Dog", 400, "2026-10-05"), ("LUNA", "Dog", 100, "2026-09-05"), ("Milo", "Cat", 200, "2026-09-05"), ("Unknown", "Dog", 9000, "2026-09-05"), ("Luna", "Cat", 100, "2026-09-05")]
        rows += [(f"Pet{chr(97 + i)}", s, 100, "2026-09-05") for i in range(25) for s in ("Dog", "Cat")] + [(f"More{chr(97 + i)}", s, 50, "2026-09-05") for i in range(20) for s in ("Dog", "Cat")]
        story = digs.name_story(rows, date(2027, 1, 3))
        self.assertEqual(story["title"], "Seattle's dogs are most often called Luna, and its cats Milo")
        self.assertEqual(story["figure"]["data"][0], {"x": "Luna", "y": 125.0, "series": "Dogs"})

    def test_weekday_moods(self):
        days = [date(2026, 1, 1) + timedelta(days=n) for n in range(364)]
        views = {a: [(d, 100) for d in days] for a in digs.MOODS} | {"Hangover": [(d, 160 if d.weekday() == 6 else 100) for d in days], "Monday": [(d, 300 if d.weekday() == 0 else 100) for d in days]}
        story = digs.mood_story(views, days[-1])
        self.assertEqual(story["title"], "Wikipedia's page about hangovers is read most on Sundays, 47% more than on an average day")
        self.assertIn("busiest on Mondays, at 2.3 times", story["summary"])
        with self.assertRaises(ValueError):
            digs.mood_story({**views, "Hangover": [(d, 100) for d in days]}, days[-1])

    def test_cats_or_dogs_leaves_out_renamed_pages(self):
        views = {f"Language {i}": (60_000, 40_000) for i in range(6)} | {f"Other {i}": (30_000, 70_000) for i in range(3)} | {"Renamed": (100, 90_000)}
        story = digs.cat_dog_story(views, self.START, self.END)
        self.assertEqual(story["title"], "Cats or dogs? Wikipedia readers look up cats more in 6 of 9 languages")

    def test_burgers(self):
        rows = [{"date": "2026-07-01", "name": f"Land {i}", "dollar_price": str(3 + i / 10)} for i in range(40)] + [{"date": d, "name": n, "dollar_price": p} for d, n, p in (("2026-07-01", "Switzerland", "9.04"), ("2026-07-01", "Indonesia", "2.38"), ("2026-07-01", "United States", "6.22"), ("2026-01-01", "Oldland", "19"))]
        story = digs.burger_story(rows, date(2027, 1, 3))
        self.assertEqual(story["title"], "One Big Mac in Switzerland costs as much as 3.8 in Indonesia")
        self.assertNotIn("Oldland", str(story["figure"]))

    def test_two_fireballs_on_one_day_make_one_bar(self):
        seen = [(f"2026-{m:02d}-01", 100.0 + m) for m in range(1, 13)] + [("2026-05-30", 1100.0), ("2026-05-30", 200.0)]
        story = digs.fireball_story(seen, self.START, self.END)
        self.assertEqual(story["title"], "A space rock blew up in the sky on 30 May 2026 with the force of 1,100 tonnes of TNT")
        self.assertIn("strongest of 14 fireballs", story["summary"])

    def test_no_fun_with_a_terrible_earthquake(self):
        count = {"Below 1": 410, "1 to 2": 826, "2 to 3": 555, "3 to 4": 93, "4 to 5": 120, "5 to 6": 36, "6 and over": 0}
        self.assertEqual(digs.tremor_story(count, 0, date(2026, 12, 28))["title"], "The ground shook 2,040 times in a week, and 36 of those earthquakes reached magnitude 5")
        with self.assertRaises(ValueError):
            digs.tremor_story(count, 1, date(2026, 12, 28))

    def test_an_allergen_counts_only_when_the_label_left_it_out(self):
        reasons = ["Undeclared milk"] * 30 + ["Salmonella"] * 12 + ["Milk powder may contain Salmonella"] + ["Pieces of metal"] * 9 + ["Plastic"] * 8 + ["Listeria monocytogenes"] * 7 + ["Undeclared soy"] * 3 + ["This could lead to spoilage"]
        story = digs.recall_story([{"event_id": str(i), "reason_for_recall": r} for i, r in enumerate(reasons)], date(2026, 7, 1), self.END)
        self.assertEqual(story["title"], "Why food is called back in the US: milk not on the label comes first, in 30 of 71 recalls")
        rows = {r["x"]: r["y"] for r in story["figure"]["data"]}
        self.assertEqual((rows["Salmonella"], "Lead" in rows), (13, False))

    def test_a_week_files_five_and_skips_what_it_had(self):
        filed, runs = [], []

        class Db:
            insert = lambda self, *_: [{"id": 1}]
            update = lambda self, _, row, **__: runs.append(row)

            def rpc(self, fn, **args):
                if fn == "submit_ai_story":
                    if args["p_title"] == "Had it":
                        raise pipeline.HttpError(409, "duplicate")
                    filed.append((args["p_topic"], args["p_title"]))
                    return len(filed)

        def broken():
            raise ValueError("gone")
        make = lambda title: lambda: digs._story(title, "s", "https://x.org/", "e", "bar", [{"x": "a", "y": 1}, {"x": "b", "y": 2}], "l", "a", self.START)
        with mock.patch.object(digs, "ALL", [("X", make("Had it")), ("X", broken), *(("X", make(f"New {i}")) for i in range(8))]):
            stats = pipeline.run_digs(Db())
        self.assertEqual((stats["submitted"], len(filed), {t for t, _ in filed}, runs[-1]["ok"]), (5, 5, {"Digs"}, True))
        with mock.patch.object(digs, "ALL", [("X", broken)]), self.assertRaises(RuntimeError):
            pipeline.run_digs(Db())


if __name__ == "__main__":
    unittest.main()
