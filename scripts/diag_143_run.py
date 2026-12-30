"""Diag 1.4.3 matrix runner (GitHub Actions, windows-latest).

Starts the backend twice per mode — once with no API key configured and
once with a synthetic test key — and probes the endpoints the HUD's
System panel and Pilot button use, varying Authorization and Origin.

Modes:
  real    — the real server: `ultron serve --host 127.0.0.1 --port 8000`
            (key scenario sets OPENJARVIS_API_KEY, the env `ultron serve`
            itself reads; the no-key scenario uses a fresh OPENJARVIS_HOME
            so no config.toml key can leak in).
  harness — scripts/diag_143_harness.py (production wiring for the Ultron
            routes; key scenario sets DIAG_API_KEY).

The test key is a throwaway string invented for this run; it is not a
credential for any real service.

Output: human-readable CASE lines on stdout plus JSON files under
diag-out/. Exit code is 0 when the matrix ran (verdicts are data, not
pass/fail); 2 when a server could not be started at all.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import httpx

BASE = "http://127.0.0.1:8000"
TEST_KEY = "diag-test-key-143"
ORIGIN_OK = "http://localhost:5173"
ORIGIN_TAURI = "http://tauri.localhost"
ORIGIN_BAD = "http://localhost:9999"

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "diag-out"


def server_cmd(mode: str) -> list[str]:
    if mode == "harness":
        return [sys.executable, str(ROOT / "scripts" / "diag_143_harness.py")]
    exe_dir = Path(sys.executable).parent
    for cand in (exe_dir / "ultron.exe", exe_dir / "ultron", exe_dir / "Scripts" / "ultron.exe"):
        if cand.exists():
            return [str(cand), "serve", "--host", "127.0.0.1", "--port", "8000"]
    return ["ultron", "serve", "--host", "127.0.0.1", "--port", "8000"]


def wait_up(proc: subprocess.Popen, timeout_s: float) -> bool:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        if proc.poll() is not None:
            return False
        try:
            httpx.get(BASE + "/docs", timeout=3)
            return True  # any HTTP status means the server is listening
        except Exception:
            time.sleep(2)
    return False


def stop(proc: subprocess.Popen) -> None:
    try:
        if os.name == "nt":
            subprocess.run(
                ["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                capture_output=True, timeout=30,
            )
        else:
            proc.terminate()
            proc.wait(timeout=15)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass


def cases(with_key: bool) -> list[dict]:
    tok = {"Authorization": f"Bearer {TEST_KEY}"}
    wrong = {"Authorization": "Bearer wrong-key"}
    c = [
        ("health_naked", "GET", "/v1/ultron/health", {}),
        ("health_origin_5173", "GET", "/v1/ultron/health", {"Origin": ORIGIN_OK}),
        ("health_origin_tauri", "GET", "/v1/ultron/health", {"Origin": ORIGIN_TAURI}),
        ("health_origin_bad", "GET", "/v1/ultron/health", {"Origin": ORIGIN_BAD}),
        ("stats_naked", "GET", "/v1/ultron/stats", {}),
        ("stats_origin_5173", "GET", "/v1/ultron/stats", {"Origin": ORIGIN_OK}),
        ("stats_origin_bad", "GET", "/v1/ultron/stats", {"Origin": ORIGIN_BAD}),
        ("docs_naked", "GET", "/docs", {}),
        ("pilot_on_origin_5173", "POST", "/v1/ultron/pilot?on=true", {"Origin": ORIGIN_OK}),
        ("pilot_on_origin_bad", "POST", "/v1/ultron/pilot?on=true", {"Origin": ORIGIN_BAD}),
        ("pilot_off_origin_5173", "POST", "/v1/ultron/pilot?on=false", {"Origin": ORIGIN_OK}),
    ]
    if with_key:
        c += [
            ("health_token", "GET", "/v1/ultron/health", dict(tok)),
            ("health_token_origin_5173", "GET", "/v1/ultron/health", {**tok, "Origin": ORIGIN_OK}),
            ("health_token_origin_bad", "GET", "/v1/ultron/health", {**tok, "Origin": ORIGIN_BAD}),
            ("health_wrong_token", "GET", "/v1/ultron/health", dict(wrong)),
            ("stats_token", "GET", "/v1/ultron/stats", dict(tok)),
            ("docs_token", "GET", "/docs", dict(tok)),
            ("pilot_on_token_origin_5173", "POST", "/v1/ultron/pilot?on=true", {**tok, "Origin": ORIGIN_OK}),
            ("pilot_off_token_origin_5173", "POST", "/v1/ultron/pilot?on=false", {**tok, "Origin": ORIGIN_OK}),
        ]
    return [{"name": n, "method": m, "path": p, "headers": h} for n, m, p, h in c]


def run_scenario(mode: str, with_key: bool, timeout_s: float) -> dict:
    label = f"{mode}-{'key' if with_key else 'nokey'}"
    home = Path(tempfile.mkdtemp(prefix="diag143-home-"))
    env = dict(os.environ)
    env["OPENJARVIS_HOME"] = str(home)
    env.pop("OPENJARVIS_API_KEY", None)
    env.pop("DIAG_API_KEY", None)
    if with_key:
        env["OPENJARVIS_API_KEY"] = TEST_KEY
        env["DIAG_API_KEY"] = TEST_KEY
    log_path = OUT / f"server-{label}.log"
    OUT.mkdir(parents=True, exist_ok=True)
    result: dict = {"mode": mode, "with_key": with_key, "started": False, "cases": []}
    stub = None
    if mode == "real":
        # `ultron serve` exits at once when no inference engine answers;
        # the diag Ollama stub is the smallest healthy engine there is.
        stub_log = open(OUT / f"ollama-stub-{label}.log", "wb")
        stub = subprocess.Popen(
            [sys.executable, str(ROOT / "scripts" / "diag_143_ollama_stub.py")],
            env=env, stdout=stub_log, stderr=subprocess.STDOUT,
        )
        time.sleep(1)
    with open(log_path, "wb") as log:
        proc = subprocess.Popen(server_cmd(mode), env=env, stdout=log, stderr=subprocess.STDOUT)
        try:
            result["started"] = wait_up(proc, timeout_s)
            print(f"SERVER {label}: started={result['started']} log={log_path.name}", flush=True)
            if not result["started"]:
                return result
            # H3: what did the server publish about its port?
            for name in ("ports.json", "server.json"):
                f = home / name
                if f.exists():
                    content = f.read_text(encoding="utf-8", errors="replace")[:500]
                    result[name] = content
                    print(f"STATE {label} {name}: {content}", flush=True)
                else:
                    print(f"STATE {label} {name}: ABSENT", flush=True)
            with httpx.Client(base_url=BASE, timeout=15) as client:
                for case in cases(with_key):
                    try:
                        r = client.request(case["method"], case["path"], headers=case["headers"])
                        body = r.text.replace("\n", " ")[:300]
                        status = r.status_code
                    except Exception as exc:  # connection error is a verdict too
                        status, body = -1, f"{type(exc).__name__}: {exc}"[:300]
                    rec = {**case, "status": status, "body": body}
                    result["cases"].append(rec)
                    print(f"CASE {label} {case['name']}: {status} {body[:160]}", flush=True)
        finally:
            stop(proc)
            if stub is not None:
                stop(stub)
    (OUT / f"results-{label}.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8"
    )
    return result


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["real", "harness"], required=True)
    args = ap.parse_args()
    timeout = 240 if args.mode == "real" else 90
    any_started = False
    for with_key in (False, True):
        r = run_scenario(args.mode, with_key, timeout)
        any_started = any_started or r["started"]
    return 0 if any_started else 2


if __name__ == "__main__":
    raise SystemExit(main())
