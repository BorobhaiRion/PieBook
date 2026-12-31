"""A private copy of the live database, kept on your own computer. Run it once a week:

    python tools/backup.py

It only reads. It uses the addresses and keys in web/.env.live, which never leave this computer, and saves one zip file in
"PieBook backups" in your user folder, never inside the project, because the project is public. The newest 12 are kept.
The zip has people's email addresses in it, so don't share it. Passwords can't be read, so they are not in it.
"""
import json
import re
import sys
import zipfile
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

PROJECT = Path(__file__).resolve().parent.parent
FOLDER = Path.home() / "PieBook backups"
KEEP = 12
PAGE = 1000


def tables() -> list[str]:
    """Every table the migrations make."""
    text = "\n".join(p.read_text(encoding="utf-8") for p in sorted((PROJECT / "supabase" / "migrations").glob("*.sql")))
    return sorted(set(re.findall(r"^create table (?:if not exists )?(?:public\.)?(\w+)", text, re.M | re.I)))


def settings() -> tuple[str, str]:
    path = PROJECT / "web" / ".env.live"
    if not path.exists():
        sys.exit("web/.env.live is missing. It holds the address and the secret key of the live database.")
    env = dict(line.strip().split("=", 1) for line in path.read_text(encoding="utf-8").splitlines() if "=" in line and not line.startswith("#"))
    url = env.get("NEXT_PUBLIC_SUPABASE_URL", "").strip("\"' ")
    key = env.get("SUPABASE_SERVICE_ROLE_KEY", "").strip("\"' ")
    if urlsplit(url).scheme != "https" or not key:
        sys.exit("web/.env.live needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.")
    return url.rstrip("/"), key


def read(url: str, key: str, path: str):
    with urlopen(Request(url + path, headers={"apikey": key, "Authorization": f"Bearer {key}"}), timeout=60) as r:
        return json.load(r)


def whole_table(url: str, key: str, name: str) -> list[dict]:
    first = read(url, key, f"/rest/v1/{name}?select=*&limit=1")
    if not first:
        return []
    # Always in the same order, so no row is missed or read twice between pages.
    order, rows = "id" if "id" in first[0] else ",".join(c for c, v in first[0].items() if not isinstance(v, (dict, list))), []
    while True:
        page = read(url, key, f"/rest/v1/{name}?select=*&order={order}&limit={PAGE}&offset={len(rows)}")
        rows += page
        if len(page) < PAGE:
            return rows


def main() -> None:
    url, key = settings()
    FOLDER.mkdir(exist_ok=True)
    target = FOLDER / f"piebook-{datetime.now():%Y-%m-%d-%H%M}.zip"
    unfinished = target.with_suffix(".part")
    counts = {}
    with zipfile.ZipFile(unfinished, "w", zipfile.ZIP_DEFLATED) as z:
        def add(name, rows):
            z.writestr(f"{name}.json", json.dumps(rows, ensure_ascii=False))
            counts[name] = len(rows)
        for name in tables():
            add(name, whole_table(url, key, name))
        people, page = [], 1
        while found := read(url, key, f"/auth/v1/admin/users?per_page=200&page={page}")["users"]:
            people += [{k: u.get(k) for k in ("id", "email", "created_at", "email_confirmed_at", "user_metadata")} for u in found]
            page += 1
        add("accounts", people)
    with zipfile.ZipFile(unfinished) as z:
        if z.testzip() or not counts["stories"] or not people:
            sys.exit("The backup is not complete, so the older ones were left as they are.")
    unfinished.replace(target)
    for old in sorted(FOLDER.glob("piebook-????-??-??-????.zip"))[:-KEEP]:
        old.unlink()
    print(f"Saved {target} ({target.stat().st_size / 1024:.0f} KB): " + ", ".join(f"{n} {name}" for name, n in counts.items() if n))


if __name__ == "__main__":
    main()
