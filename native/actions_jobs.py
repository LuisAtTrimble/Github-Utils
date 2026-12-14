#!/usr/bin/env python3
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import struct
import subprocess
import sys
import time


HOST = "com.github_utils.actions_jobs"
MAX_RUNS = 20
MAX_JOBS_PER_RUN = 500
MAX_PARALLEL_RUNS = 4
MAX_REPLY = 1024 * 1024
REPO = re.compile(r"[a-z0-9][a-z0-9-]{0,38}/[a-z0-9_.-]{1,100}", re.ASCII | re.IGNORECASE)
LOGIN = re.compile(r"[a-z0-9][a-z0-9_-]{0,38}", re.ASCII | re.IGNORECASE)


class LookupError(Exception):
    pass


def api_reader(gh):
    deadline = time.monotonic() + 18
    env = {**os.environ, "GH_PROMPT_DISABLED": "1", "GH_NO_UPDATE_NOTIFIER": "1"}
    for key in ("GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN", "GH_DEBUG"):
        env.pop(key, None)

    def api(endpoint):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise LookupError("GitHub Actions lookup timed out.")
        command = [gh, "api", "--hostname", "github.com", "--method", "GET", endpoint]
        try:
            response = subprocess.run(command, env=env, stdin=subprocess.DEVNULL, capture_output=True,
                                      check=True, timeout=remaining)
        except subprocess.TimeoutExpired as error:
            raise LookupError("GitHub Actions lookup timed out.") from error
        except (OSError, subprocess.CalledProcessError) as error:
            raise LookupError("GitHub CLI could not read GitHub Actions. Check gh auth and repository access.") from error
        return json.loads(response.stdout)

    return api


def read_run_jobs(actions, run_id, api):
    endpoint = f"{actions}/runs/{run_id}/jobs?filter=latest&per_page=100"
    first = api(f"{endpoint}&page=1")
    count = first["total_count"]
    if count > MAX_JOBS_PER_RUN:
        raise LookupError(f"A workflow run has more than {MAX_JOBS_PER_RUN} jobs.")
    entries = list(first["jobs"])
    for page in range(2, (count + 99) // 100 + 1):
        batch = api(f"{endpoint}&page={page}")
        if count != batch["total_count"]:
            raise LookupError("The workflow job list changed during lookup.")
        entries.extend(batch["jobs"])
    if len(entries) != count or len({job["id"] for job in entries}) != count:
        raise LookupError("GitHub returned an incomplete workflow job list.")

    jobs = []
    for job in entries:
        if job["status"] != "in_progress":
            continue
        job_id, runner_name, runner_id = job["id"], job["runner_name"], job["runner_id"]
        if type(job_id) is not int or job_id < 1 or job["run_id"] != run_id:
            raise LookupError("GitHub returned an invalid workflow job ID.")
        if not isinstance(runner_name, str) or not runner_name.strip():
            runner_name = None
        if type(runner_id) is not int or runner_id < 1:
            runner_id = None
        if runner_name is None and runner_id is None:
            continue
        self_hosted = any(label.lower() == "self-hosted" for label in job["labels"])
        jobs.append({"runnerId": str(runner_id) if runner_id else None,
                     "runnerName": runner_name, "runId": str(run_id), "jobId": str(job_id),
                     "selfHosted": self_hosted})
    return jobs


def read_active_jobs(request, api):
    repo = request.get("repository")
    login = request.get("login")
    if not isinstance(repo, str) or not REPO.fullmatch(repo) or repo.split("/")[1] in (".", ".."):
        raise LookupError("Invalid GitHub repository.")
    if not isinstance(login, str) or not LOGIN.fullmatch(login):
        raise LookupError("Invalid GitHub account.")
    if api("user")["login"].lower() != login.lower():
        raise LookupError("GitHub CLI and the browser are signed in to different GitHub accounts.")

    actions = f"repos/{repo}/actions"
    listing = api(f"{actions}/runs?status=in_progress&per_page={MAX_RUNS}")
    runs = listing["workflow_runs"]
    if listing["total_count"] > MAX_RUNS:
        raise LookupError(f"More than {MAX_RUNS} workflow runs are in progress.")
    run_ids = [run["id"] for run in runs]
    if any(type(run_id) is not int or run_id < 1 for run_id in run_ids):
        raise LookupError("GitHub returned an invalid workflow run ID.")
    if len(run_ids) != listing["total_count"] or len(set(run_ids)) != len(run_ids):
        raise LookupError("GitHub returned an incomplete workflow run list.")

    with ThreadPoolExecutor(max_workers=MAX_PARALLEL_RUNS) as pool:
        results = pool.map(lambda run_id: read_run_jobs(actions, run_id, api), run_ids)
        jobs = [job for result in results for job in result]
    if jobs and api("user")["login"].lower() != login.lower():
        raise LookupError("The GitHub CLI account changed during lookup.")
    return jobs


def serve(gh):
    try:
        size, = struct.unpack("=I", sys.stdin.buffer.read(4))
        if not 0 < size <= 1024:
            raise LookupError("Invalid job lookup message size.")
        payload = sys.stdin.buffer.read(size)
        if len(payload) != size:
            raise LookupError("Incomplete job lookup message.")
        request = json.loads(payload)
        if not isinstance(request, dict):
            raise LookupError("Invalid job lookup message.")
        reply = json.dumps({"jobs": read_active_jobs(request, api_reader(gh))}).encode("utf-8")
        if len(reply) > MAX_REPLY:
            raise LookupError("Too many active GitHub Actions jobs.")
    except LookupError as error:
        reply = json.dumps({"error": str(error)}).encode("utf-8")
    except (ValueError, KeyError, TypeError, AttributeError, struct.error):
        reply = b'{"error":"GitHub Actions lookup received an invalid response or request."}'
    sys.stdout.buffer.write(struct.pack("=I", len(reply)) + reply)


def install(directory, extension_id, gh):
    if not re.fullmatch(r"[a-p]{32}", extension_id):
        raise ValueError("Use the unpacked extension ID from your browser's extensions page.")
    directory = Path(directory).expanduser().resolve()
    gh = shutil.which(gh)
    if not gh or not Path(gh).is_absolute():
        raise ValueError("A GitHub CLI executable was not found. Pass its absolute path with --gh.")
    directory.mkdir(parents=True, exist_ok=True)
    launcher = directory / HOST
    helper = directory / f"{HOST}.py"
    manifest = directory / f"{HOST}.json"
    shutil.copyfile(Path(__file__).resolve(), helper)
    launcher.write_text("#!/bin/sh\nexec " + shlex.join([
        sys.executable, "-I", str(helper), "--serve", gh,
    ]) + "\n", encoding="utf-8")
    launcher.chmod(0o700)
    manifest.write_text(json.dumps({
        "name": HOST,
        "description": "Github-Utils read-only GitHub Actions jobs helper",
        "path": str(launcher),
        "type": "stdio",
        "allowed_origins": [f"chrome-extension://{extension_id}/"],
    }, indent=2) + "\n", encoding="utf-8")
    print(f"Registered {HOST} in {directory}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Github-Utils native Actions jobs helper")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--install", nargs=2, metavar=("HOST_DIRECTORY", "EXTENSION_ID"))
    mode.add_argument("--serve", metavar="GH_EXECUTABLE", help=argparse.SUPPRESS)
    parser.add_argument("--gh", default="gh", help="Path to the GitHub CLI used by the installed helper")
    args = parser.parse_args()
    if args.install:
        try:
            install(*args.install, args.gh)
        except (ValueError, OSError) as error:
            parser.exit(1, f"{error}\n")
    else:
        serve(args.serve)
