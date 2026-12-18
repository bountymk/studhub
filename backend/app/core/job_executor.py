"""Heavy work runs only in a worker process, inside an outer DB transaction."""

import json
import logging
import os
import stat
import tempfile
from uuid import UUID

from fastapi import HTTPException, Response
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core import background_jobs as queue
from app.core.database import SessionLocal, engine
from app.core.security import CurrentUser
from app.models import BackgroundJob
from app.schemas.background_job import MaterialParseResult
from app.schemas.space_summary import SummaryGenerate
from app.schemas.test import TestGenerate

logger = logging.getLogger(__name__)


def dispatch(job, db):
    user = CurrentUser(id=job.user_id, email=None)
    queue.validate_scope(job, user, db, sources=True)
    if job.kind == "summary":
        from app.api.summaries import generate_summary

        return generate_summary(
            job.space_id,
            options=SummaryGenerate.model_validate(job.payload["options"]),
            user=user,
            db=db,
        ).model_dump(mode="json")
    if job.kind == "test":
        from app.api.tests import generate_test

        return generate_test(
            job.space_id,
            options=TestGenerate.model_validate(job.payload["options"]),
            response=Response(),
            user=user,
            db=db,
        ).model_dump(mode="json")
    if job.kind == "summary_pdf":
        from app.api.summaries import export_summary_pdf

        response = export_summary_pdf(job.space_id, user=user, db=db)
        if len(response.body) > queue.MAX_RESULT_BYTES:
            raise HTTPException(status_code=413)
        directory = queue.result_directory(create=True)
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(
                dir=directory, prefix=f"{job.id}-", suffix=".tmp", delete=False
            ) as stream:
                temporary = stream.name
                stream.write(response.body)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, directory / f"{job.id}.pdf")
        finally:
            if temporary is not None:
                from pathlib import Path

                Path(temporary).unlink(missing_ok=True)
        return {"summary_id": job.payload["summary_id"]}
    if job.kind == "material_parse":
        from app.api.materials import _get_material_file_path
        from app.core.config import settings
        from app.core.material_structure import extract_structure

        material = queue.own_material(job.material_id, user, db)
        path = _get_material_file_path(material)
        info = path.lstat()
        if not stat.S_ISREG(info.st_mode):
            raise HTTPException(status_code=404)
        if info.st_size > settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024:
            raise HTTPException(status_code=413)
        structure = extract_structure(path, material.file_type)
        if structure.get("status") != "ready":
            raise HTTPException(status_code=422)
        material.preview_structure = structure
        material.page_count = structure["page_count"]
        db.flush()
        return MaterialParseResult(
            material_id=material.id,
            status="ready",
            page_count=material.page_count,
            structure=structure,
        ).model_dump(mode="json")
    raise ValueError("Unsupported stored job kind")


def execute_claimed(job_id: UUID, token: UUID, *, db_engine=None, session_factory=None):
    """Handler commits release savepoints; domain writes and job success commit together.

    A killed worker loses the outer transaction, preventing an orphaned generation
    from saving a domain result after its lease was invalidated.
    """
    db_engine = db_engine if db_engine is not None else engine
    failure_factory = session_factory if session_factory is not None else SessionLocal
    try:
        with db_engine.connect() as connection:
            transaction = connection.begin()
            try:
                with Session(bind=connection, join_transaction_mode="create_savepoint") as db:
                    job = db.scalar(
                        select(BackgroundJob).where(
                            BackgroundJob.id == job_id,
                            BackgroundJob.run_token == token,
                            BackgroundJob.status == "running",
                            BackgroundJob.expires_at > queue.now(),
                        )
                    )
                    if job is None:
                        transaction.rollback()
                        return False
                    result = dispatch(job, db)
                    if (
                        len(json.dumps(result, ensure_ascii=False).encode())
                        > queue.MAX_RESULT_BYTES
                    ):
                        raise HTTPException(status_code=413)
                    queue.validate_scope(job, CurrentUser(job.user_id, None), db, sources=True)
                    changed = db.execute(
                        update(BackgroundJob)
                        .where(
                            BackgroundJob.id == job_id,
                            BackgroundJob.run_token == token,
                            BackgroundJob.status == "running",
                            BackgroundJob.expires_at > queue.now(),
                        )
                        .values(
                            status="succeeded",
                            result=result,
                            error=None,
                            finished_at=queue.now(),
                            run_token=None,
                        )
                    ).rowcount
                    if not changed:
                        raise HTTPException(status_code=409)
                    db.commit()
                transaction.commit()
                return True
            except BaseException:
                if transaction.is_active:
                    transaction.rollback()
                raise
    except Exception as error:  # noqa: BLE001 -- every task failure needs a safe terminal status
        # Never log exception strings: parsers/provider errors may include document text.
        logger.warning("Background job %s failed (%s)", job_id, type(error).__name__)
        with failure_factory() as db:
            queue.fail_job(db, job_id, token, queue.error_from_exception(error))
        return False
