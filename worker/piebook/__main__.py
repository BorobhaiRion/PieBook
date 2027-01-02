"""Usage: python -m piebook [--force] [--dry-run]"""
import argparse
import json
from datetime import datetime, timezone

from . import feeds, notify, official
from .ai import Ai
from .db import Db
from .pipeline import HEADLINE_INTERVAL, digs_due, due, run_creative, run_digs, run_headlines, run_revisions, run_stories, stories_due

parser = argparse.ArgumentParser(prog="piebook")
parser.add_argument("--force", action="store_true", help="refresh headlines and look for stories now, whatever the schedule says")
parser.add_argument("--dry-run", action="store_true", help="fetch and print, without a database or AI")
args = parser.parse_args()

if args.dry_run:
    items, errors = feeds.fetch_feeds(limit=3)
    for i in items:
        print(f"{i['outlet']:<20} {feeds.topic_of(i['title'], i['url']):<20} {i['title']}")
    print(*errors, sep="\n")
    for item in feeds.fetch_global_voices()[:3]:
        print(f"{'Global Voices':<20} {len(item['text']):>6} characters   {item['title']}")
    for source in official.every_story():
        try:
            print(f"{source.topic:<20} {source.provider:<24} {source.make()['title']}")
        except Exception as e:
            print(f"{source.topic:<20} {source.provider:<24} FAILED: {e}")
else:
    db = Db()
    ai = Ai(db)
    now = datetime.now(timezone.utc)
    jobs = [
        ("revisions", lambda: run_revisions(db, ai), True),
        ("headlines", lambda: run_headlines(db), args.force or due(db, "headlines", HEADLINE_INTERVAL, now)),
        ("stories", lambda: run_stories(db, ai), args.force or stories_due(db, now)),
        ("digs", lambda: run_digs(db), digs_due(db, now)),
        # Last, so the daily news always gets the AI first.
        ("creative", lambda: run_creative(db, ai, args.force), True),
    ]
    failed, new = False, 0
    for name, job, is_due in jobs:
        if not is_due:
            print(f"{name}: not due yet")
            continue
        try:
            stats = job()
            print(name, json.dumps(stats))
            if stats:
                new += stats.get("submitted", 0) + (stats.get("prompt") == "done")
        except Exception as e:  # one failed job must not stop the others
            failed = True
            print(f"{name} failed:", e)
    try:
        print("notify:", notify.tell(db, new))
    except Exception as e:  # a missed email must not mark good work as failed
        print("notify failed:", e)
    if failed:
        raise SystemExit(1)
