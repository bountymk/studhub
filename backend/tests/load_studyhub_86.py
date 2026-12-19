"""Issue #86. Run against an authorized StudyHub test instance."""

import argparse
import base64
import binascii
import json
import math
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from statistics import median
from threading import Barrier
from time import perf_counter, sleep
from urllib.parse import urlsplit
from uuid import UUID

import httpx


READS = {
    "catalog": "/api/v1/materials?sort=date_desc&limit=30&offset=0",
    "spaces": "/spaces",
}


@dataclass
class Sample:
    route: str
    status: int | str
    ms: float
    ok: bool


def token_subject(token):
    # This only checks for duplicate accounts. StudyHub verifies the JWT.
    payload = token.split(".")[1]
    padded = payload + "=" * (-len(payload) % 4)
    claims = json.loads(base64.urlsafe_b64decode(padded))
    return UUID(claims["sub"])


def elapsed_ms(started):
    return (perf_counter() - started) * 1000


def request(client, samples, route, method, path, expected, **kwargs):
    started = perf_counter()
    try:
        response = client.request(method, path, **kwargs)
    except httpx.RequestError as exc:
        samples.append(
            Sample(route, type(exc).__name__, elapsed_ms(started), False)
        )
        return None

    valid = (
        response.status_code == expected
        and response.headers.get("content-type", "").startswith("application/json")
    )
    samples.append(Sample(route, response.status_code, elapsed_ms(started), valid))
    return response if valid else None


def latency(values):
    if not values:
        return None

    ordered = sorted(values)
    return {
        "p50_ms": round(median(ordered), 1),
        "p95_ms": round(ordered[math.ceil(0.95 * len(ordered)) - 1], 1),
        "max_ms": round(ordered[-1], 1),
    }


def generation(client, samples, operation, space_id, material_id, timeout):
    started = perf_counter()
    prefix = f"/api/v1/spaces/{space_id}"
    if operation == "summary":
        path = f"{prefix}/summary/jobs"
        options = {"length": "short", "max_words": 120}
    else:
        path = f"{prefix}/tests/jobs"
        options = {
            "material_ids": [material_id],
            "count": 5,
            "types": ["single"],
            "difficulty": "easy",
        }

    def outcome(state, error=None):
        return {
            "operation": operation,
            "state": state,
            "error": error,
            "end_to_end_ms": round(elapsed_ms(started), 1),
        }

    try:
        queued = request(
            client, samples, f"{operation}_enqueue", "POST", path,
            202, json=options,
        )
        if queued is None:
            return outcome("failed", "enqueue_failed")

        job_id = UUID(queued.json()["id"])
        status_path = f"/api/v1/jobs/{job_id}"
        deadline = started + timeout

        while perf_counter() < deadline:
            response = request(
                client, samples, f"{operation}_poll", "GET", status_path, 200
            )
            if response is None:
                return outcome("failed", "poll_failed")

            job = response.json()
            state = job["status"]

            if state == "failed":
                error = job.get("error") or {}
                return outcome(
                    "failed",
                    {"code": error.get("code"), "job_http_status": error.get("http_status")},
                )

            if state == "succeeded":
                result = request(
                    client, samples, f"{operation}_result", "GET",
                    f"{status_path}/result", 200,
                )
                if result is None:
                    return outcome("failed", "result_fetch_failed")

                payload = result.json()
                valid = (
                    bool(payload.get("summary"))
                    if operation == "summary"
                    else len(payload.get("questions", [])) == 5
                )
                return outcome(
                    "succeeded" if valid else "failed",
                    None if valid else "invalid_result",
                )

            if state not in {"queued", "running"}:
                return outcome("failed", "unexpected_job_status")

            sleep(2)

    except (ValueError, KeyError, TypeError, AttributeError):
        return outcome("failed", "invalid_job_response")

    return outcome("failed", "job_wait_timeout")


def worker(args, account, start, operation, target):
    samples, jobs = [], []

    with httpx.Client(
        base_url=args.base_url.rstrip("/") + "/",
        headers={"Authorization": f"Bearer {account['access_token']}"},
        timeout=15,
        trust_env=False,
    ) as client:
        start.wait()

        if operation:
            jobs.append(
                generation(client, samples, operation, *target, args.job_timeout)
            )
        else:
            for _ in range(args.rounds):
                for name, path in READS.items():
                    request(client, samples, name, "GET", path, 200)
                sleep(args.pause)

    return samples, jobs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:5173/backend")
    parser.add_argument("--accounts", required=True, type=Path)
    parser.add_argument("--users", default=5, choices=range(5, 16), type=int)
    parser.add_argument("--rounds", default=10, type=int)
    parser.add_argument("--pause", default=0.3, type=float)
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--generation-gap", default=10, type=float)
    parser.add_argument("--job-timeout", default=360, type=float)
    parser.add_argument("--output", default=Path("load-86-result.json"), type=Path)
    args = parser.parse_args()

    base = urlsplit(args.base_url)
    if base.scheme not in {"http", "https"} or not base.hostname or any(
        (base.username, base.password, base.query, base.fragment)
    ):
        parser.error("--base-url must be an HTTP(S) URL without credentials or query parameters")

    if not 1 <= args.rounds <= 100 or not 0 <= args.pause <= 30:
        parser.error("--rounds must be 1..100 and --pause must be 0..30 seconds")

    if not 1 <= args.generation_gap <= 600 or not 5 <= args.job_timeout <= 600:
        parser.error("--generation-gap must be 1..600 and --job-timeout must be 5..600 seconds")

    try:
        accounts = json.loads(args.accounts.read_text(encoding="utf-8-sig"))
        if not isinstance(accounts, list) or len(accounts) < args.users:
            raise ValueError

        accounts = accounts[:args.users]
        subjects = {token_subject(account["access_token"]) for account in accounts}
        if len(subjects) != args.users:
            raise ValueError

        first = accounts[0]
        target = (
            (str(UUID(first["space_id"])), str(UUID(first["material_id"])))
            if args.generate else None
        )
    except (OSError, ValueError, KeyError, TypeError, IndexError, AttributeError, binascii.Error):
        parser.error(
            "Provide distinct access tokens for all users and, for --generate, "
            "space_id and material_id on the first account"
        )

    if args.output.resolve() == args.accounts.resolve() or args.output.exists():
        parser.error("--output must be a new file")

    samples, jobs = [], []
    run_started = datetime.now(timezone.utc)
    phases = ("summary", "test") if args.generate else (None,)

    with ThreadPoolExecutor(max_workers=args.users) as pool:
        for operation in phases:
            barrier = Barrier(args.users, timeout=30)
            futures = [
                pool.submit(
                    worker, args, account, barrier,
                    operation if index == 0 else None, target,
                )
                for index, account in enumerate(accounts)
            ]

            for future in futures:
                user_samples, user_jobs = future.result()
                samples.extend(user_samples)
                jobs.extend(user_jobs)

            if operation == "summary":
                # Wait until the first job finishes before starting the second.
                if jobs[-1]["state"] != "succeeded" or any(not item.ok for item in samples):
                    break
                sleep(args.generation_gap)

    groups = {}
    for route in sorted({item.route for item in samples}):
        rows = [item for item in samples if item.route == route]
        groups[route] = {
            "requests": len(rows),
            "status": dict(Counter(str(row.status) for row in rows)),
            "unexpected": sum(not row.ok for row in rows),
            "latency": latency([row.ms for row in rows if isinstance(row.status, int)]),
        }

    http_5xx = sum(
        isinstance(item.status, int) and 500 <= item.status <= 599
        for item in samples
    )
    failed = any(not item.ok for item in samples) or (
        args.generate and [job["state"] for job in jobs] != ["succeeded", "succeeded"]
    )

    report = {
        "started_utc": run_started.isoformat(),
        "users": args.users,
        "reading_users": args.users - int(args.generate),
        "rounds_per_reading_user_per_phase": args.rounds,
        "generation_enabled": args.generate,
        "generation_gap_seconds": args.generation_gap if args.generate else None,
        "http_5xx": http_5xx,
        "unexpected_http_or_transport": sum(not item.ok for item in samples),
        "routes": groups,
        "generation": jobs,
        "result": "FAIL" if failed else "PASS",
    }

    output = json.dumps(report, ensure_ascii=False, indent=2)
    args.output.write_text(output + "\n", encoding="utf-8")
    print(output)
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
