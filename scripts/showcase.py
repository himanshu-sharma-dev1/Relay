"""Launch an isolated practice workspace and three SDK apps on IPv4 loopback."""

import argparse
import os
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import webbrowser
from contextlib import ExitStack, contextmanager
from pathlib import Path
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIRequestHandler, WSGIServer, make_server

import httpx

ROOT = Path(__file__).resolve().parents[1]
HOME = ROOT / ".relay-examples"


def configure(home=HOME):
    # The practice service must never inherit provider, reader or database settings.
    os.umask(0o077)
    os.chdir(ROOT)
    sys.path.insert(0, str(ROOT))
    sys.path.insert(0, str(ROOT / "clients/python"))
    for name in tuple(os.environ):
        if name.startswith(("RELAY_", "PG", "GEMINI_", "DJANGO_", "REDIS_", "CELERY_")):
            del os.environ[name]
    home.mkdir(exist_ok=True, mode=0o700)
    if home.is_symlink() or home.stat().st_mode & 0o077:
        raise SystemExit("Use a private .relay-examples directory with permissions 700.")
    key = home / "django.key"
    if not key.exists():
        with key.open("x") as handle:
            handle.write(secrets.token_urlsafe(48))
    if key.is_symlink() or key.stat().st_mode & 0o077:
        raise SystemExit("Check permissions on the practice signing key.")
    os.environ.update(
        DJANGO_SETTINGS_MODULE="config.settings",
        DJANGO_SECRET_KEY=key.read_text(),
        RELAY_PERSONAL="1",
        RELAY_EXAMPLES="1",
        RELAY_DEMO="0",
        RELAY_AI_PROVIDER="off",
        RELAY_ACTIONS_SOURCE="engineering",
        RELAY_ACTIONS_REPOSITORIES="training/parcel-console",
        RELAY_WORKFLOW_LAB="1",
    )
    for kind in ("support", "devops", "invoice"):
        os.environ["RELAY_" + kind.upper() + "_READER"] = secrets.token_urlsafe(36)
    import django
    from django.conf import settings

    settings.RELAY_EXAMPLE_HOME = home
    if home != HOME:
        settings.RELAY_EXAMPLE_PORT = 11655
        # Browsers share cookies across ports. Keep the original Practice login intact.
        settings.SESSION_COOKIE_NAME = "relay_rehearsal"
        settings.CSRF_COOKIE_NAME = "relay_rehearsal_csrf"
    settings.DATABASES["default"]["NAME"] = home / "state.sqlite3"
    settings.STATIC_ROOT = home / "static"
    django.setup()
    if not settings.RELAY_EXAMPLES or settings.RELAY_GEMINI_KEY or settings.RELAY_ACTIONS_TOKEN:
        raise SystemExit("Unexpected provider configuration. No example was started.")


def launch(port):
    from apps.workspaces.personal import ticket
    from scripts.live import account

    webbrowser.open(f"http://127.0.0.1:{port}/accounts/login/#pair=" + ticket(account()))


def check_ports(ports):
    for port in ports:
        try:
            with socket.socket() as sock:
                sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                sock.bind(("127.0.0.1", port))
        except OSError:
            raise SystemExit(f"Local port {port} is in use. No services were replaced.") from None


class Server(ThreadingMixIn, WSGIServer):
    daemon_threads = True
    request_queue_size = 50

    def setup_environ(self):
        super().setup_environ()
        self.base_environ["wsgi.multithread"] = True


class Quiet(WSGIRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def relay(port):
    from django.core.wsgi import get_wsgi_application

    with make_server("127.0.0.1", port, get_wsgi_application(), Server, Quiet) as httpd:
        thread = threading.Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            yield
        finally:
            httpd.shutdown()
            thread.join(timeout=3)


def local_env():
    return {k: v for k, v in os.environ.items() if k in {"HOME", "PATH", "LANG", "TMPDIR", "USER"}}


@contextmanager
def service(home, kind, keys):
    from django.conf import settings

    from apps.gateway.examples import healthy
    from apps.gateway.records import PORTS

    env = dict(
        local_env(),
        RELAY_PORT=str(settings.RELAY_EXAMPLE_PORT),
        RELAY_EXAMPLE_HOME=str(home / "clients"),
        RELAY_RECORDED="1",
        RELAY_CLIENT_KEY=keys["invoke"],
        RELAY_TRACE_KEY=keys["ingest"],
        RELAY_READ_KEY=settings.RELAY_RETURN_READERS[kind],
        PYTHONPATH=str(ROOT / "clients/python"),
    )
    command = (
        ["node", "examples/connected/documents.mjs"]
        if kind == "invoice"
        else [sys.executable, "-m", "examples.connected.server", kind]
    )
    with subprocess.Popen(command, cwd=ROOT, env=env) as child:
        try:
            with httpx.Client(timeout=1, trust_env=False) as client:
                for _ in range(100):
                    if child.poll() is not None:
                        break
                    if healthy(client, PORTS[kind], kind):
                        yield child
                        return
                    time.sleep(0.05)
            raise SystemExit(f"Could not start the {kind} client.")
        finally:
            if child.poll() is None:
                child.terminate()
                try:
                    child.wait(timeout=4)
                except subprocess.TimeoutExpired:
                    child.kill()


def serve(home, options):
    from django.conf import settings
    from django.core.management import call_command
    from django.db import connections

    from apps.gateway.examples import healthy
    from apps.gateway.records import PORTS
    from apps.workspaces.personal import ticket
    from scripts import example_data, live

    if options.open and home == HOME:
        with httpx.Client(timeout=1, trust_env=False) as client:
            if healthy(client, 1655, "workspace") and (home / "state.sqlite3").exists():
                launch(1655)
                return
    port = settings.RELAY_EXAMPLE_PORT
    check_ports((port, *PORTS.values()))
    if not shutil.which("node") or not all(
        (ROOT / "frontend/dist" / name).is_file() for name in ("index.html", "connected.html")
    ):
        raise SystemExit("Use Node 22.13+ and build the frontend before starting Relay Examples.")
    live.prepare()
    call_command("collectstatic", interactive=False, verbosity=0)
    keys = example_data.initialize(home)
    from scripts import example_stories

    example_stories.install(home)
    connections.close_all()
    with ExitStack() as stack:
        stack.enter_context(relay(port))
        children = [stack.enter_context(service(home, kind, keys[kind])) for kind in PORTS]
        example_data.connect(home, keys)
        print(
            f"Practice workspace ready at http://127.0.0.1:{port} · scripted responses · no provider calls",
            flush=True,
        )
        if options.exercise:
            started = time.monotonic()
            subprocess.run(
                ["node", "frontend/connected.e2e.mjs"],
                cwd=ROOT,
                check=True,
                # All seven cases and five viewport widths share this process.
                # Playwright still enforces the shorter timeout on each action.
                timeout=360,
                env=dict(
                    local_env(),
                    RELAY_TEST_PAIR=ticket(live.account()),
                    RELAY_SCREENSHOTS=options.shots or "",
                    RELAY_TEST_DOWNLOADS=str(home),
                ),
            )
            print(f"Browser rehearsal completed in {time.monotonic() - started:.1f}s", flush=True)
            from scripts.example_kits import exercise

            exercise(home, keys, local_env())
            if options.n8n_bin:
                from scripts.example_n8n import exercise_n8n

                exercise_n8n(home, options.n8n_bin, local_env())
            return
        if options.rehearse:
            print(
                "Rehearsal only · Ctrl+C stops all four servers and removes the temporary records.",
                flush=True,
            )
        if options.open:
            launch(port)
        connections.close_all()
        while all(c.poll() is None for c in children):
            time.sleep(1)
        raise SystemExit("An example app stopped. Restart the example launcher.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--open", action="store_true", help="Pair this browser with the practice workspace."
    )
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--rehearse",
        action="store_true",
        help="Open a fresh interactive practice on port 11655. Discard its temporary files on exit.",
    )
    mode.add_argument(
        "--exercise",
        action="store_true",
        help="Use a disposable directory and exercise the apps in Chromium.",
    )
    parser.add_argument("--shots", help="Save screenshots from --exercise here.")
    parser.add_argument(
        "--n8n-bin",
        type=Path,
        help="Also check four manual exports with a local n8n CLI inside the disposable exercise.",
    )
    args = parser.parse_args()
    if args.rehearse:
        args.open = True
    if args.n8n_bin:
        if not args.exercise or not args.n8n_bin.is_file() or not os.access(args.n8n_bin, os.X_OK):
            parser.error("--n8n-bin needs --exercise and the path to an installed n8n executable.")
        args.n8n_bin = args.n8n_bin.resolve()

    def stop(*args):
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, stop)
    try:
        with ExitStack() as stack:
            home = (
                Path(stack.enter_context(tempfile.TemporaryDirectory()))
                if args.exercise or args.rehearse
                else HOME
            )
            configure(home)
            serve(home, args)
    except KeyboardInterrupt:
        print("Example services stopped.", flush=True)


if __name__ == "__main__":
    main()
