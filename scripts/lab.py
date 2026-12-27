"""Bring up Relay, n8n and a CRM sandbox, isolated from user workflows."""

import argparse
import contextlib
import os
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LAB = ROOT / ".relay-lab"
N8N_VERSION = "1.123.112"


def n8n_binary(install):
    local = LAB / "node_modules/.bin/n8n"
    if install and not local.exists():
        LAB.mkdir(exist_ok=True)
        subprocess.run(
            [
                "npm",
                "--prefix",
                str(LAB),
                "install",
                "--legacy-peer-deps",
                "--no-audit",
                "--no-fund",
                f"n8n@{N8N_VERSION}",
            ],
            check=True,
        )
    command = os.getenv("RELAY_N8N_BIN") or (str(local) if local.exists() else shutil.which("n8n"))
    if not command:
        raise SystemExit("Use python3 scripts/lab.py --install to install a dedicated n8n runtime.")
    return str(Path(command).resolve())


def available(port):
    try:
        with socket.socket() as server:
            server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            server.bind(("127.0.0.1", port))
    except OSError:
        raise SystemExit(f"Port {port} is busy. Stop the previous lab or preview first.") from None


@contextlib.contextmanager
def process(*args, env=None):
    worker = subprocess.Popen(args, cwd=ROOT, env=env, start_new_session=True)
    try:
        yield worker
    finally:
        if worker.poll() is None:
            os.killpg(worker.pid, signal.SIGTERM)
            try:
                worker.wait(timeout=12)
            except subprocess.TimeoutExpired:
                os.killpg(worker.pid, signal.SIGKILL)
                worker.wait()


def ready(worker, url):
    for _ in range(120):
        if worker.poll() is not None:
            raise SystemExit(f"Startup failed for {url}")
        try:
            with urllib.request.urlopen(url, timeout=2) as reply:
                if reply.status == 200:
                    return
        except (urllib.error.URLError, TimeoutError):
            pass
        time.sleep(0.5)
    raise SystemExit(f"Timed out waiting for {url}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--install",
        action="store_true",
        help="Install the pinned n8n runtime in .relay-lab on first use.",
    )
    args = parser.parse_args()
    port = int(os.getenv("PORT", "8765"))
    for p in (8766, 5679, port):
        available(p)
    binary = n8n_binary(args.install)
    with (
        tempfile.TemporaryDirectory(prefix="relay-lab-") as folder,
        contextlib.ExitStack() as stack,
    ):
        # Dedicated n8n state and inherited environment. Do not inherit account secrets.
        env = {
            key: os.environ[key] for key in ["PATH", "HOME", "TMPDIR", "LANG"] if key in os.environ
        }
        env.update(
            N8N_USER_FOLDER=folder,
            N8N_LISTEN_ADDRESS="127.0.0.1",
            N8N_HOST="127.0.0.1",
            N8N_PROTOCOL="http",
            N8N_PORT="5679",
            N8N_DIAGNOSTICS_ENABLED="false",
            N8N_VERSION_NOTIFICATIONS_ENABLED="false",
            N8N_TEMPLATES_ENABLED="false",
            N8N_PERSONALIZATION_ENABLED="false",
            N8N_COMMUNITY_PACKAGES_ENABLED="false",
            N8N_BLOCK_ENV_ACCESS_IN_NODE="true",
            N8N_GIT_NODE_DISABLE_BARE_REPOS="true",
            DB_SQLITE_POOL_SIZE="2",
            N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS="true",
        )
        subprocess.run(
            [binary, "import:workflow", "--input=" + str(ROOT / "examples/n8n.json")],
            env=env,
            check=True,
        )
        listed = (
            subprocess.check_output([binary, "list:workflow", "--onlyId"], env=env, text=True)
            .strip()
            .splitlines()
        )
        if len(listed) != 1 or not listed[0].isalnum():
            raise SystemExit("Expected a single isolated Relay workflow.")
        subprocess.run(
            [binary, "update:workflow", "--id=" + listed[0], "--active=true"], env=env, check=True
        )
        crm = stack.enter_context(process(sys.executable, "scripts/crm_sandbox.py", env=env))
        ready(crm, "http://127.0.0.1:8766/health")
        workflow = stack.enter_context(process(binary, "start", env=env))
        ready(workflow, "http://127.0.0.1:5679/healthz")
        web_env = {
            k: v
            for k, v in os.environ.items()
            if not k.startswith(("PG", "RELAY_", "DJANGO_", "GEMINI_"))
        }
        web_env.update(RELAY_N8N_LAB="1", RELAY_DEMO="1", RELAY_LOCAL_IMPORT="1")
        web = stack.enter_context(process("bash", "scripts/start.sh", env=web_env))
        ready(web, f"http://127.0.0.1:{port}/health/")
        print(f"Open http://127.0.0.1:{port} and choose Connections → Run handoff.", flush=True)
        while all(p.poll() is None for p in (crm, workflow, web)):
            time.sleep(1)
        raise SystemExit("A lab service stopped.")


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    with contextlib.suppress(KeyboardInterrupt):
        main()
