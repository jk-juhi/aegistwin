#!/usr/bin/env python3
"""Deploy AEGISTWIN to a Hugging Face Space (Docker SDK, public URL). NOTE: Docker Spaces need a Hugging Face PRO subscription (free accounts get HTTP 402).

    uv run --no-project --with huggingface_hub python scripts/deploy_hf.py <hf-username>/<space-name> [--no-wait]

Needs a Hugging Face account and a *write* token, logged in beforehand with   uvx --from huggingface_hub hf auth login
(or the HF_TOKEN environment variable). The token is never printed or stored by this script.

What it does: creates the Space if needed (public), uploads a clean copy of the repository (no secrets, no build artefacts) with a Space README, then
waits for the Docker build and checks the public URL. Nothing is reported as deployed unless /readyz answers 200 on that URL.
"""
from __future__ import annotations

import argparse
import shutil
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

from huggingface_hub import HfApi

ROOT = Path(__file__).resolve().parents[1]
IGNORE = shutil.ignore_patterns(
    ".git", ".venv", ".pgdata", ".run", "node_modules", ".next", "__pycache__", ".pytest_cache", ".ruff_cache", "test-results", "playwright-report",
    ".auth", ".env", ".env.*", "*.tsbuildinfo", "AGENTS.md", "screenshots",
)
SPACE_README = """---
title: AEGISTWIN
emoji: 🛡️
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 7860
pinned: false
short_description: Simulated plant - predictive maintenance + cyber defence
---

# AEGISTWIN – demo Space

Industrial-intelligence platform: predictive maintenance, defensive security monitoring and a cross-domain correlation engine.
**Every machine, sensor reading and security event in this demo is simulated.** Open the app, click *Explore Live Demo* and start the guest session.

* Use the direct `*.hf.space` address, not the embedded view on huggingface.co: the login cookie is not sent inside the cross-site frame.
* The container's database is ephemeral and the free Space sleeps when idle; it starts empty again after a restart.
* Source code and documentation: https://github.com/jk-juhi/aegistwin
"""


def stage(dest: Path) -> None:
    shutil.copytree(ROOT, dest, ignore=IGNORE, dirs_exist_ok=True)
    for d in ("data/raw", "data/processed"):  # downloaded again during the image build
        shutil.rmtree(dest / d, ignore_errors=True)
    (dest / "README.md").write_text(SPACE_README, encoding="utf-8")


def probe(url: str) -> int:
    try:
        with urllib.request.urlopen(url, timeout=15) as r:  # noqa: S310 (fixed https URL built from the Space host)
            return r.status
    except urllib.error.HTTPError as e:
        return e.code
    except Exception:  # noqa: BLE001
        return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("space", help="<hf-username>/<space-name>")
    ap.add_argument("--no-wait", action="store_true", help="upload only; do not wait for the build")
    a = ap.parse_args()
    api = HfApi()
    try:
        who = api.whoami()["name"]
    except Exception as e:  # noqa: BLE001
        print(f"Not logged in to Hugging Face ({type(e).__name__}). Run: uvx --from huggingface_hub hf auth login", file=sys.stderr)
        return 2
    print(f"logged in as {who}")
    api.create_repo(a.space, repo_type="space", space_sdk="docker", private=False, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        stage(Path(tmp))
        api.upload_folder(folder_path=tmp, repo_id=a.space, repo_type="space", commit_message="Deploy AEGISTWIN (all-in-one Docker image)")
    print(f"uploaded → https://huggingface.co/spaces/{a.space}")
    if a.no_wait:
        return 0

    deadline = time.time() + 40 * 60
    last = ""
    while time.time() < deadline:
        rt = api.get_space_runtime(a.space)
        stage_name = str(rt.stage)
        if stage_name != last:
            print(f"  build/runtime stage: {stage_name}")
            last = stage_name
        if stage_name in ("RUNNING",):
            break
        if stage_name in ("BUILD_ERROR", "RUNTIME_ERROR", "CONFIG_ERROR", "NO_APP_FILE"):
            print(f"Space failed ({stage_name}). Read the build/container logs on the Space page and send me the last lines.", file=sys.stderr)
            return 1
        time.sleep(20)
    else:
        print("Timed out waiting for the Space (the first build can be slow).", file=sys.stderr)
        return 1

    info = api.space_info(a.space)
    host = (getattr(info, "host", None) or f"https://{a.space.replace('/', '-').replace('_', '-').lower()}.hf.space").rstrip("/")
    print(f"public URL: {host}")
    for path in ("/readyz", "/api/public/status", "/"):
        for _ in range(30):  # the container needs a moment after the stage flips to RUNNING
            code = probe(host + path)
            if code == 200:
                break
            time.sleep(10)
        print(f"  GET {path} -> {code}")
        if code != 200:
            print("Space is up but the URL did not answer 200; check the container logs.", file=sys.stderr)
            return 1
    print("verified: the public URL answers 200 on /readyz, /api/public/status and /")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
