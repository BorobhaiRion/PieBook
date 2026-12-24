"""One worker run: fix sent-back stories, then headlines (every 6 hours) and new stories (once a day)."""
from collections import Counter
from datetime import date, datetime, timedelta, timezone

from . import analyze, creative, feeds, official
from .ai import AiUnavailable
from .http import HttpError

# Stories stay on the site for a week (0015_week_long_stories.sql). New ones still come daily, to keep it news.
# A new day starts at midnight UTC, 6 am in Bangladesh. GitHub often starts the worker hours late, so a fixed time
# of day keeps the runs from slipping later and later, and leaves the morning to approve what came in.
STORY_HOUR = 0
# Older articles were already read last time. Asking the AI about them again wastes tokens.
ARTICLE_AGE = timedelta(hours=36)
HEADLINE_INTERVAL = timedelta(hours=6)
# The schedule fires every hour and can drift; without slack, runs would slip an hour each time.
SLACK = timedelta(minutes=30)
OFFICIAL_PER_RUN = 4
# When the AI service is down, a creative prompt keeps its two tries. Research uses many tokens, so it is not
# repeated every hour, and after two days it gives up so that the next prompt gets its turn.
OUTAGE_WAIT = timedelta(hours=6)
OUTAGES_ALLOWED = 8
ARTICLES_PER_RUN = 25


def _last_good_run(db, kind: str) -> datetime | None:
    last = db.select("pipeline_runs", select="started_at", kind=f"eq.{kind}", ok="is.true",
                     order="started_at.desc", limit=1)
    return datetime.fromisoformat(last[0]["started_at"].replace("Z", "+00:00")) if last else None


def due(db, kind: str, interval: timedelta, now: datetime) -> bool:
    last = _last_good_run(db, kind)
    return not last or now - last >= interval - SLACK


def stories_due(db, now: datetime) -> bool:
    """Once a day, on the first run after STORY_HOUR."""
    start = now.replace(hour=STORY_HOUR, minute=0, second=0, microsecond=0)
    if start > now:
        start -= timedelta(days=1)
    last = _last_good_run(db, "stories")
    return not last or last < start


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


def run_revisions(db, ai) -> dict | None:
    """Fixes AI stories that moderators sent back. None when there is nothing to do."""
    sent_back = db.rpc("ai_revision_queue") if ai.configured else []
    if not sent_back:
        return None

    def work(stats):
        stats.update(resubmitted=0, handed_back=0)
        for old in sent_back:
            try:
                story, item = analyze.revise(ai, old)
                if old["topic"] == "Creative":
                    story["topic"] = "Creative"  # keeps its section, whatever the model says
                passed, reasons = analyze.verify(ai, item, story)
                db.rpc("resubmit_ai_story", p_story=old["id"], **_fields(story))
                db.rpc("record_verification", p_story=old["id"], p_verifier=ai.model, p_passed=passed, p_reasons=reasons)
                stats["resubmitted"] += 1
            except AiUnavailable as e:  # not the story's fault, so it doesn't use up a try
                stats["errors"].append(str(e))
                break
            except Exception as e:
                stats["errors"].append(f"Story {old['id']}: {e}")
                status = db.rpc("ai_revision_failed", p_story=old["id"], p_reason=str(e) or type(e).__name__,
                                p_give_up=isinstance(e, analyze.CannotFix))
                stats["handed_back"] += status == "pending_review"
    return _record(db, "revisions", work)


def _is_outage(e: Exception) -> bool:
    """The service failed, not the question."""
    return isinstance(e, AiUnavailable) or isinstance(e, HttpError) and e.status >= 500


def _outages(db, prompt_id: int) -> list[datetime]:
    """When an outage stopped this prompt before, newest first."""
    runs = db.select("pipeline_runs", select="started_at,stats", kind="eq.creative", order="started_at.desc", limit=30)
    return [datetime.fromisoformat(r["started_at"].replace("Z", "+00:00")) for r in runs if r["stats"].get("outage") == prompt_id]


def run_creative(db, ai, force=False) -> dict | None:
    """Answers today's creative prompt. None when there isn't one, or when it is too soon after an outage."""
    waiting = db.rpc("next_creative_prompt") if ai.configured else []
    if not waiting:
        return None
    prompt = waiting[0]
    outages = _outages(db, prompt["id"])
    if outages and not force and datetime.now(timezone.utc) - outages[0] < OUTAGE_WAIT - SLACK:
        return None

    def work(stats):
        try:
            story = creative.make(ai, prompt["prompt"])
            passed, reasons = creative.check(ai, prompt["prompt"], story)
        except Exception as e:
            stats["errors"].append(str(e) or type(e).__name__)
            if _is_outage(e) and len(outages) + 1 < OUTAGES_ALLOWED:
                stats["outage"] = prompt["id"]
                return
            stats["prompt"] = db.rpc("creative_failed", p_id=prompt["id"], p_reason=str(e) or type(e).__name__)
            return
        f = story["figure"]
        story_id = db.rpc("submit_creative", p_prompt=prompt["id"], p_title=story["title"], p_summary=story["summary"], p_excerpt=story["excerpt"],
                          p_kind=f["kind"], p_spec=f["chart_spec"], p_data=f["data"], p_sources=story["sources"])
        db.rpc("record_verification", p_story=story_id, p_verifier=ai.model, p_passed=passed, p_reasons=reasons)
        stats.update(prompt="done", story=story_id, sources=len(story["sources"]))
    return _record(db, "creative", work)


def _recent(item: dict) -> bool:
    when = datetime.fromisoformat(item["published_at"].replace("Z", "+00:00"))
    return datetime.now(timezone.utc) - when <= ARTICLE_AGE


def _fields(story: dict) -> dict:
    f = story["figure"]
    return {"p_url": story["url"], "p_title": story["title"], "p_summary": story["summary"], "p_excerpt": story["excerpt"],
            "p_kind": f["kind"], "p_spec": f["chart_spec"], "p_data": f["data"], "p_prediction": f["is_prediction"],
            "p_topic": story["topic"]}


def _submit(db, story: dict) -> int | None:
    """Returns the new story id, or None when it is a duplicate."""
    try:
        return db.rpc("submit_ai_story", **_fields(story))
    except HttpError as e:
        if e.status == 409:
            return None
        raise


def recent_topics(db) -> Counter:
    """How many stories each section got in the last week, as long as they stay up, so the emptiest can go first."""
    since = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
    return Counter(s["topic"] for s in db.select("stories", select="topic", status="neq.rejected", created_at=f"gte.{since}"))


def by_need(items: list, topic_of, have: Counter) -> list:
    """Takes turns between sections, starting with the ones that have the fewest stories."""
    groups = {}
    for item in items:
        groups.setdefault(topic_of(item), []).append(item)
    turns = [(have[topic] + n, i, n, topic) for i, topic in enumerate(groups) for n in range(len(groups[topic]))]
    return [groups[topic][n] for _, _, n, topic in sorted(turns)]


def run_stories(db, ai) -> dict:
    def work(stats):
        have = recent_topics(db)
        stats.update(submitted=0, duplicates=0, not_figurable=0)

        def file(story, verifier, passed, reasons):
            story_id = _submit(db, story)
            if story_id is None:
                stats["duplicates"] += 1
                return False
            db.rpc("record_verification", p_story=story_id, p_verifier=verifier, p_passed=passed, p_reasons=reasons)
            stats["submitted"] += 1
            return True

        # Official data comes straight from the publisher's API, so it needs no AI check. A moderator still approves it.
        filed = 0
        done = Counter()
        for source in by_need(official.in_turn(official.STORIES, date.today()), lambda s: s.topic, have):
            if filed == OFFICIAL_PER_RUN:
                break
            if done[source.topic]:
                continue  # one official figure a day is enough for a section
            try:
                if file(source.make(), "official-data", True, f"Read directly from {source.provider}'s data service."):
                    filed += 1
                    done[source.topic] += 1
            except Exception as e:
                stats["errors"].append(f"{source.provider}: {e}")
        have += done

        # Nothing worked: fail the run, so the next one tries again instead of waiting a day.
        if len(stats["errors"]) == len(official.STORIES):
            raise RuntimeError("No official data service could be read")

        if not ai.configured:
            stats["news"] = "skipped: no AI model configured"
            return
        items, errors = feeds.fetch_feeds(limit=30)
        stats["errors"] += errors
        extra, errors = feeds.fetch_sections()
        items += extra
        stats["errors"] += errors
        for name, fetch in (("Global Voices", feeds.fetch_global_voices), ("Guardian API", feeds.fetch_guardian)):
            try:
                items = fetch() + items
            except Exception as e:
                stats["errors"].append(f"{name}: {e}")
        candidates = [i for i in {i["url"]: i for i in reversed(items)}.values() if analyze.worth_asking(i) and _recent(i)]
        # Longest text first: full articles hold more usable numbers than feed blurbs. Then the emptiest sections first.
        candidates.sort(key=lambda i: -len(i["text"]))
        candidates = by_need(candidates, lambda i: i.get("topic") or feeds.topic_of(i["title"], i["url"]), have)
        stats["analyzed"] = 0
        for item in candidates[:ARTICLES_PER_RUN]:
            try:
                if db.rpc("find_duplicates", p_url=item["url"], p_title=item["title"], p_rejected=True):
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
