import json
import pathlib
import sys
import unittest
from datetime import datetime, timedelta, timezone

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "worker"))

from piebook import analyze, feeds, pipeline, worldbank  # noqa: E402
from piebook.ai import _limit  # noqa: E402
from piebook.figure import build_figure, unsupported_claims  # noqa: E402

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


    def test_topic_is_from_the_list(self):
        self.assertEqual(analyze.to_story(ITEM, {**ANSWER, "topic": "Economy"})["topic"], "Economy")
        self.assertEqual(analyze.to_story(ITEM, {**ANSWER, "topic": "Gossip"})["topic"], "World")

    def test_numbers_in_the_text_need_support_too(self):
        rows = [{"x": "2021", "y": 40}, {"x": "2022", "y": 52.5}]
        self.assertEqual(unsupported_claims("From 40 in 2021 to 52.5", rows, "nothing"), [])
        self.assertEqual(unsupported_claims("Up 31% since 2021", rows, "nothing"), [31])

    def test_a_mistyped_token_limit_is_not_unlimited(self):
        self.assertEqual([_limit(x) for x in (None, "", "lots", "50,000", "10")], [1_000_000] * 3 + [50_000, 10])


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


class WorldBank(unittest.TestCase):
    def test_strong_trend_becomes_a_labelled_forecast(self):
        story = worldbank.make_story("IT.NET.USER.ZS", [(str(2005 + i), 15 + 3 * i) for i in range(15)])
        self.assertTrue(story["figure"]["is_prediction"])
        self.assertIn("not a World Bank forecast", story["summary"])

    def test_noisy_or_broken_series_stays_a_plain_line(self):
        noisy = [(str(2005 + i), 5 + (i % 3)) for i in range(15)]
        self.assertFalse(worldbank.make_story("FP.CPI.TOTL.ZG", noisy)["figure"]["is_prediction"])
        gap = [(str(2005 + i + (i > 7)), 15 + 3 * i) for i in range(15)]
        self.assertFalse(worldbank.make_story("IT.NET.USER.ZS", gap)["figure"]["is_prediction"])


class Schedule(unittest.TestCase):
    def test_every_66_hours_with_slack_for_schedule_drift(self):
        now = datetime(2026, 1, 10, tzinfo=timezone.utc)

        class Db:
            hours = None

            def select(self, *_, **__):
                return [] if self.hours is None else [{"started_at": (now - timedelta(hours=self.hours)).isoformat()}]

        db = Db()
        for hours, due in ((None, True), (6, False), (60, False), (65.5, True), (72, True)):
            db.hours = hours
            self.assertEqual(pipeline.stories_due(db, now), due, hours)


if __name__ == "__main__":
    unittest.main()
