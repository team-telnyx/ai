#!/usr/bin/env python3
"""Check that the versions of the packages this repo publishes agree.

Run from the repo root (Python 3.11+, no dependencies):

    python3 scripts/check-versions.py                    # agreement gate (fails on mismatch)
    python3 scripts/check-versions.py --bump-check REF   # warn if shipped files changed since REF without a version bump
    python3 scripts/check-versions.py --registry         # npm/PyPI `latest` vs the version on this checkout

The agreement gate fails when:
  * the toolkit versions differ between tools/typescript/package.json,
    tools/python/pyproject.toml and telnyx_agent_toolkit/__init__.py, or
  * a package's package-lock.json root version differs from its package.json.

Plugin-manifest versions (plugin.json, .claude-plugin/marketplace.json,
gemini-extension.json, agent.json) are only reported, never enforced. See the
TODO in report_plugin_manifests().

The bump check and the plugin-manifest report only print `::warning::` /
`::notice::` annotations; they never change the exit code.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import tomllib
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


@dataclass(frozen=True)
class Package:
    key: str  # release-tag prefix, see .github/bin/release-target
    npm_dir: str | None  # directory holding package.json / package-lock.json
    npm_name: str | None
    pypi_name: str | None = None
    shipped: tuple[str, ...] = field(default_factory=tuple)  # paths whose changes ship to users


PACKAGES: tuple[Package, ...] = (
    Package(
        key="agent-toolkit",
        npm_dir="tools/typescript",
        npm_name="@telnyx/agent-toolkit",
        pypi_name="telnyx-agent-toolkit",
        shipped=("tools/typescript/src", "tools/python/telnyx_agent_toolkit"),
    ),
    Package(
        key="agent-cli",
        npm_dir="cli",
        npm_name="@telnyx/agent-cli",
        shipped=("cli/src", "cli/bin"),
    ),
    Package(
        key="mcp",
        npm_dir="tools/mcp",
        npm_name="@telnyx/mcp",
        shipped=("tools/mcp/src",),
    ),
    Package(
        key="opencode",
        npm_dir="plugins/opencode",
        npm_name="@telnyx/opencode",
        shipped=("plugins/opencode/src",),
    ),
)

PYPROJECT = "tools/python/pyproject.toml"
PY_INIT = "tools/python/telnyx_agent_toolkit/__init__.py"


def ann(level: str, msg: str, file: str | None = None) -> None:
    """Print a GitHub Actions annotation (plain text elsewhere)."""
    loc = f" file={file}" if file else ""
    print(f"::{level}{loc}::{msg}")


# --- version readers -------------------------------------------------------
# Each reader takes file text so it works on the working tree and on `git show`.


def npm_version(text: str) -> str | None:
    return json.loads(text).get("version")


def lock_root_version(text: str) -> str | None:
    data = json.loads(text)
    return (data.get("packages", {}).get("", {}) or {}).get("version") or data.get("version")


def pyproject_version(text: str) -> str | None:
    return tomllib.loads(text).get("project", {}).get("version")


def init_version(text: str) -> str | None:
    m = re.search(r"""^__version__\s*=\s*["']([^"']+)["']""", text, re.M)
    return m.group(1) if m else None


def read(path: str) -> str | None:
    p = ROOT / path
    return p.read_text() if p.exists() else None


def main_version(pkg: Package, reader=read) -> str | None:
    text = reader(f"{pkg.npm_dir}/package.json")
    return npm_version(text) if text else None


# --- 1. agreement gate -----------------------------------------------------


def check_agreement() -> list[str]:
    errors: list[str] = []

    ts = npm_version(read("tools/typescript/package.json") or "{}")
    py = pyproject_version(read(PYPROJECT) or "")
    init = init_version(read(PY_INIT) or "")
    print(f"agent-toolkit: package.json={ts} pyproject.toml={py} __init__.py={init}")
    if not (ts and ts == py == init):
        errors.append(
            f"agent-toolkit versions disagree: tools/typescript/package.json={ts}, "
            f"{PYPROJECT}={py}, {PY_INIT} __version__={init}. They release together and must match."
        )

    for pkg in PACKAGES:
        pj = read(f"{pkg.npm_dir}/package.json")
        lock = read(f"{pkg.npm_dir}/package-lock.json")
        if pj is None:
            errors.append(f"{pkg.npm_dir}/package.json is missing")
            continue
        v = npm_version(pj)
        lv = lock_root_version(lock) if lock else None
        print(f"{pkg.key}: package.json={v} package-lock.json={lv}")
        if lock is None:
            errors.append(f"{pkg.npm_dir}/package-lock.json is missing")
        elif v != lv:
            errors.append(
                f"{pkg.npm_dir}/package-lock.json root version is {lv} but package.json is {v}. "
                f"Run `npm install --package-lock-only` in {pkg.npm_dir}."
            )
    return errors


def report_plugin_manifests() -> None:
    """Report plugin-manifest versions without enforcing them.

    TODO: these manifests carry independent, currently inconsistent versions
    (plugin.json, the Claude marketplace entry, gemini-extension.json and
    agent.json each differ). A version policy for them is pending: decide
    whether they track the skills bundle, a package release, or each other,
    then turn this report into a failing check.
    """
    found: list[tuple[str, str]] = []

    def add(label: str, path: str, getter) -> None:
        text = read(path)
        if text is None:
            return
        try:
            v = getter(json.loads(text))
        except (KeyError, TypeError, IndexError, json.JSONDecodeError):
            v = None
        if v:
            found.append((label, str(v)))

    add("plugin.json", "plugin.json", lambda d: d["version"])
    add(".claude-plugin/marketplace.json (metadata)", ".claude-plugin/marketplace.json", lambda d: d["metadata"]["version"])
    add("gemini-extension.json", "gemini-extension.json", lambda d: d["version"])
    add("agent.json", "agent.json", lambda d: d["version"])

    print("\nPlugin-manifest versions (report only, no policy yet):")
    for label, v in found:
        print(f"  {label:45} {v}")
    distinct = sorted({v for _, v in found})
    if len(distinct) > 1:
        ann(
            "notice",
            "Plugin-manifest versions differ (" + ", ".join(f"{l}={v}" for l, v in found)
            + "). Not enforced until a version policy exists.",
        )


# --- 2. bump check ---------------------------------------------------------


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout


def bump_check(base: str) -> None:
    def at_base(path: str) -> str | None:
        try:
            return git("show", f"{base}:{path}")
        except subprocess.CalledProcessError:
            return None

    for pkg in PACKAGES:
        try:
            diff = git("diff", "--name-only", f"{base}...HEAD", "--", *pkg.shipped)
        except subprocess.CalledProcessError as e:
            # Warning-only check: a missing base (shallow clone, force-push) must not fail the job.
            ann("warning", f"Bump check skipped: cannot diff against {base}: {e.stderr.strip()}")
            return
        changed = [f for f in diff.splitlines() if f]
        if not changed:
            continue
        old, new = main_version(pkg, at_base), main_version(pkg)
        if old == new:
            ann(
                "warning",
                f"{pkg.npm_name}: {len(changed)} shipped file(s) changed ({', '.join(pkg.shipped)}) "
                f"but the version is still {new}. Bump it in this PR or in a release PR before tagging "
                f"{pkg.key}-v<version>.",
                file=f"{pkg.npm_dir}/package.json",
            )
        else:
            print(f"{pkg.key}: shipped files changed, version {old} -> {new}")


# --- 3. registry vs checkout -----------------------------------------------


def fetch_json(url: str) -> dict | None:
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "check-versions"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.load(r)
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
        return None


PRE_RANK = {"a": 0, "alpha": 0, "b": 1, "beta": 1, "c": 2, "rc": 2, "pre": 2, "preview": 2}


def vkey(v: str) -> tuple:
    """Sort key for npm semver (0.5.0-beta.10) and PEP 440 (0.5.0b10, 0.5.0rc1) versions.

    Releases sort after their pre-releases; pre-release numbers compare
    numerically (beta.2 < beta.10); alpha < beta < rc.
    """
    m = re.match(r"^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?[-.]?(.*)$", v.strip())
    if not m:
        return (-1, v)
    nums = tuple(int(x or 0) for x in m.group(1, 2, 3))
    pre = m.group(4)
    if not pre:
        return nums + ((1,),)
    pm = re.match(r"^([A-Za-z]+)[.-]?(\d*)", pre)
    label, num = (pm.group(1).lower(), int(pm.group(2) or 0)) if pm else (pre.lower(), 0)
    rank = PRE_RANK.get(label)
    return nums + (((0, rank, num) if rank is not None else (0, 3, label, num)),)


def registry_rows() -> list[dict]:
    rows = []
    for pkg in PACKAGES:
        repo_v = main_version(pkg)
        tags = fetch_json(f"https://registry.npmjs.org/-/package/{urllib.parse.quote(pkg.npm_name, safe='@')}/dist-tags")
        rows.append({"package": pkg.npm_name, "registry": "npm", "latest": (tags or {}).get("latest"), "repo": repo_v})
        if pkg.pypi_name:
            info = fetch_json(f"https://pypi.org/pypi/{pkg.pypi_name}/json")
            rows.append({
                "package": pkg.pypi_name,
                "registry": "PyPI",
                "latest": (info or {}).get("info", {}).get("version"),
                "repo": pyproject_version(read(PYPROJECT) or ""),
            })
    for r in rows:
        if not r["latest"]:
            r["status"] = "registry lookup failed"
        elif not r["repo"]:
            r["status"] = "no version in repo"
        elif r["latest"] == r["repo"]:
            r["status"] = "in sync"
        elif vkey(r["repo"]) > vkey(r["latest"]):
            r["status"] = "unreleased bump on main"
        else:
            r["status"] = "registry ahead of main"
    return rows


def print_registry(fmt: str) -> None:
    rows = registry_rows()
    if fmt == "json":
        print(json.dumps(rows, indent=2))
        return
    print("| Package | Registry | `latest` | This checkout | Status |")
    print("| --- | --- | --- | --- | --- |")
    for r in rows:
        print(f"| `{r['package']}` | {r['registry']} | {r['latest'] or '?'} | {r['repo'] or '?'} | {r['status']} |")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--bump-check", metavar="BASE_REF", help="warn when shipped files changed since BASE_REF without a version bump")
    ap.add_argument("--registry", action="store_true", help="compare npm/PyPI `latest` with this checkout")
    ap.add_argument("--format", choices=("markdown", "json"), default="markdown", help="output format for --registry")
    args = ap.parse_args()

    if args.registry:
        print_registry(args.format)
        return 0
    if args.bump_check:
        bump_check(args.bump_check)
        return 0

    errors = check_agreement()
    report_plugin_manifests()
    for e in errors:
        ann("error", e)
    if errors:
        return 1
    print("\nAll package versions agree.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
