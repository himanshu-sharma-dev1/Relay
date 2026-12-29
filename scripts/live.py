"""Run a private, loopback-only Relay profile with read-only GitHub Actions."""

import argparse
import json
import os
import secrets
import subprocess
import sys
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HOME = ROOT / ".relay-personal"
ORIGIN = "http://127.0.0.1:1654"


def configure():
    # Keep secrets, cookies and database separate from the anonymous lab.
    os.umask(0o077)
    HOME.mkdir(exist_ok=True, mode=0o700)
    if HOME.is_symlink() or HOME.stat().st_mode & 0o077:
        raise SystemExit("Use a private .relay-personal directory with permissions 700.")
    key = HOME / "django.key"
    if not key.exists():
        with key.open("x") as handle:
            handle.write(secrets.token_urlsafe(48))
    os.environ.pop("PGHOST", None)
    os.environ.update(
        DJANGO_SETTINGS_MODULE="config.settings",
        DJANGO_SECRET_KEY=key.read_text(),
        RELAY_DEMO="0",
        RELAY_PERSONAL="1",
        RELAY_EXAMPLES="0",
        RELAY_AI_PROVIDER="gemini",
        RELAY_GEMINI_MODEL=os.environ.get("RELAY_GEMINI_MODEL", "gemini-3.5-flash-lite"),
        GEMINI_API_KEY="",
        RELAY_ACTIONS_SOURCE="engineering",
        RELAY_LOCAL_IMPORT="0",
        RELAY_N8N_LAB="0",
        RELAY_HTTPS="0",
    )
    os.chdir(ROOT)
    sys.path.insert(0, str(ROOT))
    import django

    django.setup()


def git_token():
    # This is an explicit CLI option. Never run Git from an HTTP request.
    try:
        result = subprocess.run(
            ["git", "credential", "fill"],
            input="protocol=https\nhost=github.com\n\n",
            capture_output=True,
            text=True,
            check=True,
            timeout=15,
            env=dict(os.environ, GIT_TERMINAL_PROMPT="0"),
        )
        key = next(
            (
                line.partition("=")[2]
                for line in result.stdout.splitlines()
                if line.startswith("password=")
            ),
            None,
        )
    except (OSError, subprocess.SubprocessError):
        key = None
    if not key:
        raise SystemExit(
            "Git has no available GitHub credential. Use a read-only RELAY_ACTIONS_TOKEN."
        )
    return key


def account():
    from django.contrib.auth import get_user_model

    from apps.workspaces.personal import ACTOR

    return get_user_model().objects.get(username=ACTOR)


def prepare():
    from django.contrib.auth import get_user_model
    from django.core.management import call_command
    from django.db import transaction

    from apps.workspaces.models import Membership, Workspace
    from apps.workspaces.personal import ACTOR

    call_command("migrate", interactive=False, verbosity=0)
    with transaction.atomic():
        user = get_user_model().objects.filter(username=ACTOR).first()
        if user is None:
            user = get_user_model().objects.create_user(username=ACTOR, password=None)
        if user.has_usable_password() or user.is_staff or user.is_superuser or not user.is_active:
            raise SystemExit("Use a dedicated personal profile.")
        workspace, _ = Workspace.objects.get_or_create(
            source="engineering", defaults={"name": "Engineering"}
        )
        if workspace.sandbox or workspace.snapshot_at:
            raise SystemExit("Choose a clean personal database.")
        Membership.objects.get_or_create(
            user=user, workspace=workspace, defaults={"role": "manager"}
        )


def active():
    try:
        with urllib.request.urlopen(ORIGIN + "/accounts/login/", timeout=2) as r:
            return r.geturl() == ORIGIN + "/accounts/login/" and b'id="pairing"' in r.read(12000)
    except (OSError, urllib.error.URLError):
        return False


def launch():
    from apps.workspaces.personal import ticket

    webbrowser.open(ORIGIN + "/accounts/login/#pair=" + ticket(account()))


def setup(args):
    from django.conf import settings

    from apps.connectors.actions import valid

    source = HOME / "repositories.json"
    if args.repo:
        if len(args.repo) > 8 or not all(valid(r) for r in args.repo):
            raise SystemExit("Choose up to eight repositories using --repo owner/name.")
        source.write_text(
            json.dumps(
                {"repos": list(dict.fromkeys(r.lower() for r in args.repo)), "git": args.git}
            )
        )
    if not source.exists():
        if args.sync_only:
            raise SystemExit("Configure GitHub with --repo owner/name for synchronization.")
        return
    prefs = json.loads(source.read_text())
    settings.RELAY_ACTIONS_REPOSITORIES = prefs["repos"]
    if args.git or prefs["git"]:
        settings.RELAY_ACTIONS_TOKEN = git_token()
    if not settings.RELAY_ACTIONS_TOKEN:
        raise SystemExit("Set RELAY_ACTIONS_TOKEN with Actions read access, or opt into --git.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--repo", action="append", help="Replace the allowlist. Repeat for additional repositories."
    )
    parser.add_argument(
        "--git",
        action="store_true",
        help="Use the existing GitHub Git credential for allowlisted repository reads.",
    )
    parser.add_argument(
        "--open", action="store_true", help="Open the personal profile with a one-time link."
    )
    parser.add_argument("--sync-only", action="store_true")
    args = parser.parse_args()
    configure()
    if active() and not args.sync_only:
        if args.repo:
            raise SystemExit("Stop the running personal server before replacing the allowlist.")
        if args.open:
            launch()
        return
    setup(args)
    from django.core.management import call_command
    from django.core.management.base import CommandError
    from django.db import connections

    prepare()
    if not args.sync_only:
        from apps.projects.handoffs import enabled, sync
        from apps.workspaces.models import Workspace

        workspace = Workspace.objects.get(source="engineering")
        if enabled(workspace):
            sync(workspace)
    if not args.sync_only and not (ROOT / "frontend/dist/index.html").exists():
        raise SystemExit("Build the frontend first. See docs/RUNBOOK.md.")
    try:
        if (HOME / "repositories.json").exists():
            call_command("sync_builds", jobs=1)
    except CommandError:
        if args.sync_only:
            raise SystemExit("Could not refresh the build monitor.") from None
        print("Opening the last saved read. Use Sync in the monitor to try again.")
    if args.sync_only:
        return
    call_command("collectstatic", interactive=False, verbosity=0)
    connections.close_all()
    if args.open:
        subprocess.Popen(
            [sys.executable, str(ROOT / "scripts/open_live.py")],
            cwd=ROOT,
            env={
                k: v
                for k, v in os.environ.items()
                if k in {"PATH", "HOME", "USER", "LANG", "TMPDIR"}
            },
        )
    print(
        "Private Relay workspace on " + ORIGIN + " · use Relay Live.command to sign in.", flush=True
    )
    from gunicorn.app.wsgiapp import run

    sys.argv = [
        "gunicorn",
        "--bind",
        "127.0.0.1:1654",
        "--threads",
        "4",
        "--workers",
        "1",
        "--timeout",
        "90",
        "config.wsgi",
    ]
    run()


if __name__ == "__main__":
    main()
