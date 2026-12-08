#!/usr/bin/env python3
"""Build the weekly repo health digest and post it as ONE issue.

Needs the `gh` CLI authenticated (GH_TOKEN or `gh auth login`) and Python 3.11+.
Run from the repo root:

    python3 scripts/weekly-digest.py --dry-run      # print the digest, post nothing
    python3 scripts/weekly-digest.py                # create/update the issue

The issue titled "Weekly repo health digest" is created once and its body is
replaced on every later run, so there is never more than one.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TITLE = "Weekly repo health digest"
STALE_DAYS = 30
MAINTAINER_ASSOCIATIONS = {"OWNER", "MEMBER", "COLLABORATOR"}
SEVERITIES = ("critical", "high", "medium", "low")


class GhError(Exception):
    def __init__(self, stderr: str):
        super().__init__(stderr.strip())
        self.stderr = stderr


def gh(*args: str, input: str | None = None) -> str:
    r = subprocess.run(["gh", *args], capture_output=True, text=True, input=input)
    if r.returncode != 0:
        raise GhError(r.stderr)
    return r.stdout


def gh_json(*args: str):
    return json.loads(gh(*args) or "null")


def gh_paginated(path: str) -> list:
    # --slurp wraps each page in an outer array.
    pages = gh_json("api", "--paginate", "--slurp", path)
    return [item for page in pages for item in page]


def graphql_all(query: str, owner: str, name: str, conn: str) -> list:
    nodes, cursor = [], None
    while True:
        args = ["api", "graphql", "-f", f"query={query}", "-F", f"owner={owner}", "-F", f"name={name}"]
        if cursor:
            args += ["-F", f"cursor={cursor}"]
        data = gh_json(*args)["data"]["repository"][conn]
        nodes += data["nodes"]
        if not data["pageInfo"]["hasNextPage"]:
            return nodes
        cursor = data["pageInfo"]["endCursor"]


def parse_ts(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


PRS_QUERY = """
query($owner: String!, $name: String!, $cursor: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, first: 50, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number title url createdAt isDraft headRefName authorAssociation
        author { login }
        comments(last: 100) { nodes { author { login } authorAssociation } }
        reviews(last: 100) { nodes { author { login } authorAssociation } }
      }
    }
  }
}"""

BRANCHES_QUERY = """
query($owner: String!, $name: String!, $cursor: String) {
  repository(owner: $owner, name: $name) {
    refs(refPrefix: "refs/heads/", first: 100, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes {
        name
        target { ... on Commit { committedDate } }
        associatedPullRequests(states: OPEN, first: 1) { totalCount }
      }
    }
  }
}"""


def section_prs(owner: str, name: str, now: datetime) -> tuple[list[str], list[dict]]:
    prs = graphql_all(PRS_QUERY, owner, name, "pullRequests")
    cutoff = now - timedelta(days=STALE_DAYS)
    unanswered = []
    for pr in prs:
        if parse_ts(pr["createdAt"]) > cutoff:
            continue
        # Maintainers' own PRs are excluded: this list is for outside contributors
        # waiting on a reply. Old maintainer PRs still show in the "older than" count.
        if pr["authorAssociation"] in MAINTAINER_ASSOCIATIONS:
            continue
        author = (pr["author"] or {}).get("login")
        responders = [
            n for n in pr["comments"]["nodes"] + pr["reviews"]["nodes"]
            if n["authorAssociation"] in MAINTAINER_ASSOCIATIONS and (n["author"] or {}).get("login") != author
        ]
        if not responders:
            unanswered.append(pr)
    unanswered.sort(key=lambda p: p["createdAt"])
    auto = [p for p in prs if p["headRefName"].startswith("auto/")]
    drafts = sum(p["isDraft"] for p in prs)
    old = sum(parse_ts(p["createdAt"]) <= cutoff for p in prs)

    out = [
        "## Pull requests",
        "",
        f"- Open PRs: **{len(prs)}** ({drafts} draft, {old} older than {STALE_DAYS} days)",
        f"- Open auto-generated skills PRs (`auto/*` branches): **{len(auto)}**"
        + (" (" + ", ".join(f"#{p['number']}" for p in auto) + ")" if auto else ""),
        f"- PRs from non-maintainers older than {STALE_DAYS} days with no maintainer comment or review: "
        f"**{len(unanswered)}**",
    ]
    if unanswered:
        out += ["", "| PR | Opened | Author | Title |", "| --- | --- | --- | --- |"]
        for p in unanswered:
            # Break `@` so a mention in a PR title doesn't ping anyone every week.
            title = p["title"].replace("|", "\\|").replace("@", "@\u200b")
            out.append(f"| #{p['number']} | {p['createdAt'][:10]} | {(p['author'] or {}).get('login', '?')} | {title} |")
    return out, prs


def section_branches(owner: str, name: str, now: datetime, default_branch: str) -> list[str]:
    refs = graphql_all(BRANCHES_QUERY, owner, name, "refs")
    cutoff = now - timedelta(days=STALE_DAYS)
    stale = [
        r for r in refs
        if r["name"] != default_branch
        and r["associatedPullRequests"]["totalCount"] == 0
        and (r["target"] or {}).get("committedDate")
        and parse_ts(r["target"]["committedDate"]) <= cutoff
    ]
    stale.sort(key=lambda r: r["target"]["committedDate"])
    out = [
        "## Stale branches",
        "",
        f"Branches with no commit in {STALE_DAYS} days and no open PR: **{len(stale)}** of {len(refs)}.",
    ]
    if stale:
        out += ["", "<details><summary>List</summary>", ""]
        out += [f"- `{r['name']}` (last commit {r['target']['committedDate'][:10]})" for r in stale]
        out += ["", "</details>"]
    return out


def unavailable(e: GhError) -> bool:
    return any(code in e.stderr for code in ("HTTP 403", "HTTP 404", "HTTP 401"))


def section_alerts(repo: str) -> list[str]:
    out = ["## Security alerts", ""]
    try:
        alerts = gh_paginated(f"repos/{repo}/dependabot/alerts?state=open&per_page=100")
        counts = Counter(a["security_advisory"]["severity"] for a in alerts)
        out.append(
            f"- Open Dependabot alerts: **{len(alerts)}**"
            + (" (" + ", ".join(f"{s}: {counts[s]}" for s in SEVERITIES if counts[s]) + ")" if alerts else "")
        )
    except GhError as e:
        if not unavailable(e):
            raise
        out.append("- Open Dependabot alerts: not available with GITHUB_TOKEN")
    try:
        alerts = gh_paginated(f"repos/{repo}/code-scanning/alerts?state=open&per_page=100")
        counts = Counter((a.get("rule") or {}).get("security_severity_level") or (a.get("rule") or {}).get("severity") or "unknown" for a in alerts)
        out.append(
            f"- Open code-scanning alerts: **{len(alerts)}**"
            + (" (" + ", ".join(f"{k}: {v}" for k, v in counts.most_common()) + ")" if alerts else "")
        )
    except GhError as e:
        if not unavailable(e):
            raise
        out.append("- Open code-scanning alerts: not available (code scanning off, or token lacks `security-events: read`)")
    return out


def section_registry() -> list[str]:
    r = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "check-versions.py"), "--registry"],
        capture_output=True, text=True, cwd=ROOT,
    )
    table = r.stdout.strip() if r.returncode == 0 else f"_check-versions.py failed: {r.stderr.strip()}_"
    return ["## Published vs main", "", table]


def build(repo: str) -> str:
    owner, name = repo.split("/")
    now = datetime.now(timezone.utc)
    default_branch = gh_json("api", f"repos/{repo}", "--jq", "{d: .default_branch}")["d"]
    pr_lines, _ = section_prs(owner, name, now)
    parts = [
        f"_Generated {now:%Y-%m-%d %H:%M} UTC by `scripts/weekly-digest.py`. "
        "This issue is updated in place every week; see `.github/MAINTAINING.md`._",
        "",
        *pr_lines,
        "",
        *section_branches(owner, name, now, default_branch),
        "",
        *section_alerts(repo),
        "",
        *section_registry(),
    ]
    run_url = os.environ.get("RUN_URL")
    if run_url:
        parts += ["", f"[Workflow run]({run_url})"]
    return "\n".join(parts) + "\n"


def post(repo: str, body: str) -> None:
    issues = gh_json(
        # Only trust issues this workflow opened: anyone can open one with this title.
        "issue", "list", "-R", repo, "--state", "open", "--author", "app/github-actions",
        "--search", f'in:title "{TITLE}"',
        "--json", "number,title",
    )
    existing = [i["number"] for i in issues if i["title"] == TITLE]
    if existing:
        gh("issue", "edit", str(existing[0]), "-R", repo, "--body-file", "-", input=body)
        print(f"Updated issue #{existing[0]}")
    else:
        print(gh("issue", "create", "-R", repo, "--title", TITLE, "--body-file", "-", input=body).strip())


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY", "team-telnyx/ai"))
    ap.add_argument("--dry-run", action="store_true", help="print the digest instead of posting it")
    args = ap.parse_args()

    body = build(args.repo)
    if args.dry_run:
        print(body)
    else:
        post(args.repo, body)
    return 0


if __name__ == "__main__":
    sys.exit(main())
