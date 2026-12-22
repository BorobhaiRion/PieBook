"""One worker run. Headlines refresh every time; stories every 66 hours."""
from datetime import datetime, timedelta, timezone

from . import analyze, feeds, worldbank
from .ai import AiUnavailable
from .http import HttpError

STORY_INTERVAL = timedelta(hours=66)
# The schedule fires every 6 hours and can drift; without slack, 66 would become 72.
SLACK = timedelta(hours=1)
WORLD_BANK_PER_RUN = 3
ARTICLES_PER_RUN = 25


def stories_due(db, now: datetime) -> bool:
    last = db.select("pipeline_runs", select="started_at", kind="eq.stories", ok="is.true",
                     order="started_at.desc", limit=1)
    return not last or now - datetime.fromisoformat(last[0]["started_at"].replace("Z", "+00:00")) >= STORY_INTERVAL - SLACK


def _record(db, kind: str, work) -> dict:
    run = db.insert("pipeline_runs", {"kind": kind})[0]
    stats, ok = {"errors": []}, False
    try:
        work(stats)
        ok = True
    except Exception as e:
        stats["errors"].append(str(e))
        raise
    finally:
        stats["errors"] = [e[:300] for e in stats["errors"][:20]]
        db.update("pipeline_runs", {"ok": ok, "finished_at": datetime.now(timezone.utc).isoformat(), "stats": stats},
                  id=f"eq.{run['id']}")
    return stats


def run_headlines(db) -> dict:
    def work(stats):
        items, stats["errors"] = feeds.fetch_feeds()
        if not items:
            raise RuntimeError("Every feed failed: " + "; ".join(stats["errors"]))
        unique = {i["url"]: i for i in items}.values()
        rows = [{"outlet": i["outlet"], "title": i["title"], "url": i["url"], "published_at": i["published_at"],
                 "topic": feeds.topic_of(i["title"], i["url"])} for i in unique]
        stats["seen"], stats["new"] = len(rows), len(db.insert_new("headlines", rows, "url"))
        cutoff = datetime.now(timezone.utc) - timedelta(days=7)
        db.delete("headlines", published_at=f"lt.{cutoff.isoformat()}")
    return _record(db, "headlines", work)


def _submit(db, story: dict) -> int | None:
    """Returns the new story id, or None when it is a duplicate."""
    f = story["figure"]
    try:
        return db.rpc("submit_ai_story", p_url=story["url"], p_title=story["title"], p_summary=story["summary"],
                      p_excerpt=story["excerpt"], p_kind=f["kind"], p_spec=f["chart_spec"], p_data=f["data"],
                      p_prediction=f["is_prediction"], p_topic=story["topic"])
    except HttpError as e:
        if e.status == 409:
            return None
        raise


def run_stories(db, ai) -> dict:
    def work(stats):
        stats.update(published=0, review=0, duplicates=0, not_figurable=0)

        def file(story, verifier, passed, reasons):
            story_id = _submit(db, story)
            if story_id is None:
                stats["duplicates"] += 1
                return False
            status = db.rpc("record_verification", p_story=story_id, p_verifier=verifier, p_passed=passed, p_reasons=reasons)
            stats["published" if status == "published" else "review"] += 1
            return True

        # Official data comes straight from the publisher's API, so it needs no AI check.
        filed = 0
        for code in worldbank.INDICATORS:
            if filed == WORLD_BANK_PER_RUN:
                break
            try:
                filed += file(worldbank.fetch_story(code), "official-data", True, "Read directly from the World Bank API.")
            except Exception as e:
                stats["errors"].append(f"World Bank {code}: {e}")

        # Nothing worked: fail the run, so the next one tries again instead of waiting 66 hours.
        if len(stats["errors"]) == len(worldbank.INDICATORS):
            raise RuntimeError("The World Bank API could not be read")

        if not ai.configured:
            stats["news"] = "skipped: no AI model configured"
            return
        items, errors = feeds.fetch_feeds(limit=30)
        stats["errors"] += errors
        try:
            items = feeds.fetch_guardian() + items
        except Exception as e:
            stats["errors"].append(f"Guardian API: {e}")
        candidates = [i for i in {i["url"]: i for i in reversed(items)}.values() if analyze.worth_asking(i)]
        # Longest text first: full articles hold more usable numbers than feed blurbs.
        candidates.sort(key=lambda i: -len(i["text"]))
        stats["analyzed"] = 0
        for item in candidates[:ARTICLES_PER_RUN]:
            try:
                if db.rpc("find_duplicates", p_url=item["url"], p_title=item["title"]):
                    stats["duplicates"] += 1
                    continue
                story = analyze.analyze(ai, item)
                stats["analyzed"] += 1
                if story is None:
                    stats["not_figurable"] += 1
                    continue
                file(story, ai.model, *analyze.verify(ai, item, story))
            except AiUnavailable as e:
                stats["errors"].append(str(e))
                break
            except Exception as e:  # one bad article must not stop the rest
                stats["errors"].append(f"{item['url']}: {e}")
    return _record(db, "stories", work)
