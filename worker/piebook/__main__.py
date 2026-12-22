"""Usage: python -m piebook [--force] [--dry-run]"""
import argparse
import json
from datetime import datetime, timezone

from . import feeds, worldbank
from .ai import Ai
from .db import Db
from .pipeline import run_headlines, run_stories, stories_due

parser = argparse.ArgumentParser(prog="piebook")
parser.add_argument("--force", action="store_true", help="make stories now, even if 66 hours have not passed")
parser.add_argument("--dry-run", action="store_true", help="fetch and print, without a database or AI")
args = parser.parse_args()

if args.dry_run:
    items, errors = feeds.fetch_feeds(limit=3)
    for i in items:
        print(f"{i['outlet']:<20} {feeds.topic_of(i['title'], i['url']):<20} {i['title']}")
    print(*errors, sep="\n")
    for code in worldbank.INDICATORS:
        story = worldbank.fetch_story(code)
        print(f"{story['figure']['kind']:<12} {story['title']}")
else:
    db = Db()
    failed = False
    try:
        print("headlines", json.dumps(run_headlines(db)))
    except Exception as e:  # still try stories
        failed = True
        print("headlines failed:", e)
    if args.force or stories_due(db, datetime.now(timezone.utc)):
        print("stories", json.dumps(run_stories(db, Ai(db))))
    else:
        print("stories: not due yet (every 66 hours)")
    if failed:
        raise SystemExit(1)
