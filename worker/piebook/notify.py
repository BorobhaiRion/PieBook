"""Tells the site's owner that stories wait for approval: one GitHub issue, which GitHub turns into an email.

Only runs inside GitHub Actions, with the token every run gets for free.
"""
import os

from .http import request_json

# How the worker finds its own issue again. Readers of the issue don't see it.
MARK = "<!-- piebook: stories waiting -->"


def tell(db, new: int) -> str:
    """`new`: how many stories this run added. Returns what was done, for the log."""
    token, repo = os.environ.get("GITHUB_TOKEN"), os.environ.get("GITHUB_REPOSITORY")
    if not token or not repo:
        return "skipped: not on GitHub"
    api = f"https://api.github.com/repos/{repo}/issues"
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"}
    call = lambda method, url, body=None: request_json(url, method=method, headers=headers, body=body)

    waiting = len(db.select("stories", select="id", status="eq.pending_review"))
    # Moderators' questions that could go over the free AI limit.
    asks = len(db.select("creative_prompts", select="id", status="eq.asking"))
    issue = next((i for i in call("GET", f"{api}?state=open&creator=github-actions%5Bbot%5D&per_page=100") if MARK in (i.get("body") or "")), None)
    if not waiting and not asks:
        if issue:
            call("PATCH", f"{api}/{issue['number']}", {"state": "closed"})
        return "nothing waiting"

    title = "1 story is waiting for your approval" if waiting == 1 else f"{waiting} stories are waiting for your approval" if waiting else ""
    if asks:
        questions = "1 question for the AI needs" if asks == 1 else f"{asks} questions for the AI need"
        title += f"{', and ' if title else ''}{questions} your permission"
    if not issue:
        site = os.environ.get("SITE_URL", "").rstrip("/")
        call("POST", api, {"title": title, "assignees": [repo.split("/")[0]],
                           "body": f"Read and approve them at {site}/moderate\n{f'Allow or refuse questions that can go over your free AI limit at {site}/moderate/prompts' if asks else ''}\n\nThis issue closes by itself once nothing is waiting.\n\n{MARK}"})
        return "issue opened"
    if issue["title"] != title:
        call("PATCH", f"{api}/{issue['number']}", {"title": title})
    asked_more = asks and questions not in issue["title"]
    if new or asked_more:  # a changed title sends no email, a comment does
        call("POST", f"{api}/{issue['number']}/comments", {"body": f"{f'{new} new today. ' if new else ''}{title}."})
        return "comment added"
    return "already told"
