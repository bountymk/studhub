"""Bounded process worker for the durable queue; no automatic ML retries on restart."""

import argparse
import logging
import signal
import subprocess  # nosec B404
import sys
import tempfile
import time
from pathlib import Path
from uuid import UUID

from sqlalchemy.exc import SQLAlchemyError

from app.core import background_jobs as queue
from app.core.config import settings
from app.core.database import SessionLocal, engine
from app.core.job_executor import execute_claimed

logger = logging.getLogger(__name__)
HEALTH_FILE = Path(tempfile.gettempdir()) / "studyhub-background-worker.heartbeat"


def stop_process(process):
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)


def retire_finished(active):
    """Stop timed-out children before any database operation can fail or wait."""
    retired = []
    for identifier, (process, token, started) in list(active.items()):
        expired = time.monotonic() - started > settings.JOB_TIMEOUT_SECONDS
        if process.poll() is not None or expired:
            stop_process(process)
            del active[identifier]
            retired.append(
                (
                    identifier,
                    token,
                    queue.safe_error(
                        "job_timeout" if expired else "worker_interrupted",
                        "Время выполнения истекло." if expired else "Выполнение задачи прервано.",
                        504 if expired else 503,
                        True,
                    ),
                )
            )
    return retired


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--job", type=UUID)
    parser.add_argument("--token", type=UUID)
    arguments = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    if engine is None:
        raise SystemExit("DATABASE_URL is required")
    if arguments.job is not None:
        if arguments.token is None:
            raise SystemExit("--token is required for a claimed job")
        execute_claimed(arguments.job, arguments.token)
        return

    stopping = False
    active = {}

    def request_stop(*_):
        nonlocal stopping
        stopping = True

    signal.signal(signal.SIGTERM, request_stop)
    signal.signal(signal.SIGINT, request_stop)
    logger.info("Background worker started; concurrency=%s", settings.JOB_WORKER_CONCURRENCY)
    try:
        while not stopping:
            retired = retire_finished(active)
            try:
                with SessionLocal() as db:
                    for identifier, token, error in retired:
                        queue.fail_job(db, identifier, token, error)
                    queue.recover_stale(db)
                    queue.cleanup_expired(db)
                for identifier, (process, token, started) in list(active.items()):
                    with SessionLocal() as db:
                        alive = queue.heartbeat(db, identifier, token)
                    if not alive:
                        stop_process(process)
                        del active[identifier]
                while len(active) < settings.JOB_WORKER_CONCURRENCY and not stopping:
                    with SessionLocal() as db:
                        claim = queue.claim_next(db)
                    if claim is None:
                        break
                    identifier, token = claim
                    try:
                        process = subprocess.Popen(  # nosec B603
                            [
                                sys.executable,
                                "-m",
                                "app.job_worker",
                                "--job",
                                str(identifier),
                                "--token",
                                str(token),
                            ],
                            stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL,
                        )
                    except OSError:
                        with SessionLocal() as db:
                            queue.fail_job(
                                db,
                                identifier,
                                token,
                                queue.safe_error(
                                    "worker_unavailable",
                                    "Не удалось запустить обработку.",
                                    503,
                                    True,
                                ),
                            )
                        continue
                    active[identifier] = (process, token, time.monotonic())
                HEALTH_FILE.write_text(str(time.time()), encoding="ascii")
            except (SQLAlchemyError, OSError) as error:
                logger.warning("Background queue unavailable (%s)", type(error).__name__)
            time.sleep(settings.JOB_POLL_INTERVAL)
    finally:
        for identifier, (process, token, _) in active.items():
            stop_process(process)
            try:
                with SessionLocal() as db:
                    queue.fail_job(
                        db,
                        identifier,
                        token,
                        queue.safe_error(
                            "worker_interrupted",
                            "Worker остановлен; задача не была повторена автоматически.",
                            503,
                            True,
                        ),
                    )
            except SQLAlchemyError:
                pass  # The expired lease is handled when the database/worker returns.
        HEALTH_FILE.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
