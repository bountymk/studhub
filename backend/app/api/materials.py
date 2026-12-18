import hashlib
import logging
import uuid
from pathlib import Path

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse
from sqlalchemy import delete, select, text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.spaces import _get_own_space
from app.core.config import settings
from app.core.database import get_db
from app.core.material_access import accessible_material_query, can_read_material, can_reuse_material
from app.core.material_deletion import remove_unused_materials
from app.core.material_structure import DocxTooLarge, InvalidDocx, read_docx
from app.core.security import CurrentUser, get_current_user
from app.models import Material, Space, SpaceMaterial, Subject
from app.models.space_material import SPACE_MATERIAL_UNIQUE
from app.schemas.material import (
    MaterialDuplicateRead,
    MaterialPrivacyUpdate,
    MaterialRead,
    MaterialUpdate,
)
from app.schemas.space_material import SpaceMaterialRead

logger = logging.getLogger(__name__)
router = APIRouter(tags=["materials"])

FILE_TYPES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "txt": "text/plain",
}
CHUNK_SIZE = 1024 * 1024


@router.get("/materials/upload-options", summary="Получить ограничения загрузки")
def material_upload_options(user: CurrentUser = Depends(get_current_user)):
    return {"max_size_bytes": settings.MAX_UPLOAD_SIZE_MB * CHUNK_SIZE, "allowed_extensions": list(FILE_TYPES)}


async def _get_upload_title(
    request: Request,
    title: str | None = Form(default=None, max_length=200, description="По умолчанию имя файла с расширением"),
):
    # FastAPI заменяет пустое поле формы на None; отличаем его от отсутствующего поля.
    if title is None and "title" in await request.form():
        raise HTTPException(status_code=422, detail="Название должно содержать от 1 до 200 символов")
    return title


def find_duplicate_material(file_hash: str, db: Session) -> Material | None:
    """Ищет совпадение SHA-256 среди локальных файлов всего каталога."""
    candidates = db.scalars(
        select(Material)
        .where(Material.file_url.is_not(None), Material.file_type.in_(FILE_TYPES))
        .order_by(Material.created_at, Material.id)
    )
    for candidate in candidates:
        if candidate.file_url != f"/materials/{candidate.id}/file":
            continue
        file_path = settings.upload_dir_path / f"{candidate.id}.{candidate.file_type}"
        try:
            with file_path.open("rb") as existing_file:
                existing_hash = hashlib.file_digest(existing_file, "sha256").hexdigest()
        except FileNotFoundError:
            continue
        if existing_hash == file_hash:
            return candidate
    return None


def _upload_metadata(space, user, file, title=None, authors=None, description=None):
    # Имя клиента используется только для названия, путь формируется по UUID.
    filename = Path((file.filename or "").replace("\\", "/")).name
    file_type = Path(filename).suffix.lower().lstrip(".")
    if file_type not in FILE_TYPES:
        raise HTTPException(status_code=415, detail="Поддерживаются только PDF, DOCX и TXT")
    material_title = (title if title is not None else filename).strip()
    if any(ord(c) < 32 or ord(c) == 127 for c in material_title + (authors or "")) or "\x00" in (description or ""):
        raise HTTPException(status_code=422, detail="Недопустимый символ в метаданных материала")
    if not 1 <= len(material_title) <= 200 or (title is None and not Path(filename).stem.strip()):
        raise HTTPException(status_code=422, detail="Название должно содержать от 1 до 200 символов")
    return Material(
        space_id=space.id, subject_id=space.subject_id, user_id=user.id,
        is_public=space.is_public, title=material_title, file_type=file_type,
        authors=(authors or "").strip() or "Не указан",
        description=(description or "").strip() or None,
    )


def _write_upload(material, file, created_paths):
    settings.upload_dir_path.mkdir(parents=True, exist_ok=True)
    path = settings.upload_dir_path / f"{material.id}.{material.file_type}"
    size = 0
    digest = hashlib.sha256()
    with path.open("xb") as destination:
        created_paths.append(path)
        while chunk := file.file.read(CHUNK_SIZE):
            size += len(chunk)
            if size > settings.MAX_UPLOAD_SIZE_MB * CHUNK_SIZE:
                raise HTTPException(
                    status_code=413, detail=f"Размер файла превышает {settings.MAX_UPLOAD_SIZE_MB} МБ",
                )
            destination.write(chunk)
            digest.update(chunk)
        if size == 0:
            raise HTTPException(status_code=400, detail="Файл не должен быть пустым")
    return size, digest


def _finish_upload(material, size):
    material.file_url = f"/materials/{material.id}/file"
    material.file_size_bytes = size
    return MaterialRead.model_validate(material)


def _rollback_upload(db, created_paths):
    try:
        db.rollback()
    finally:
        for path in created_paths:
            try:
                path.unlink(missing_ok=True)
            except OSError as exc:
                logger.error("Не удалось удалить файл после ошибки загрузки: %s", type(exc).__name__)


@router.post(
    "/spaces/{space_id}/materials",
    response_model=MaterialRead,
    status_code=status.HTTP_201_CREATED,
    summary="Загрузить материал в своё пространство",
    responses={
        400: {"description": "Пустой файл"},
        404: {"description": "Пространство не найдено или принадлежит другому пользователю"},
        409: {"description": "Файл с таким содержимым уже есть в каталоге"},
        413: {"description": "Превышен допустимый размер файла"},
        415: {"description": "Расширение файла не поддерживается"},
        503: {"description": "Ошибка сохранения файла или записи в БД"},
    },
)
def upload_material(
    space_id: uuid.UUID,
    file: UploadFile = File(..., description="Файл PDF, DOCX или TXT", json_schema_extra={"format": "binary"}),
    user: CurrentUser = Depends(get_current_user),
    title: str | None = Depends(_get_upload_title),
    authors: str | None = Form(default=None, max_length=500),
    description: str | None = Form(default=None, max_length=5000),
    subject_id: uuid.UUID | None = Form(default=None),
    is_public: bool | None = Form(default=None),
    db: Session = Depends(get_db),
):
    space = _get_own_space(space_id, user, db, lock=True)
    material = _upload_metadata(space, user, file, title, authors, description)
    if subject_id is not None:
        if db.get(Subject, subject_id) is None:
            raise HTTPException(status_code=422, detail="Предмет не найден")
        material.subject_id = subject_id
    if is_public is not None:
        material.is_public = is_public
    created_paths = []
    try:
        db.add(material)
        db.flush()
        size, file_hash = _write_upload(material, file, created_paths)

        # Одинаковые файлы блокируются общим ключом во всех пространствах.
        # PostgreSQL освободит блокировку при commit/rollback.
        lock_key = int.from_bytes(file_hash.digest()[:8], "big", signed=True)
        db.execute(text("SELECT pg_advisory_xact_lock(:lock_key)"), {"lock_key": lock_key})
        if find_duplicate_material(file_hash.hexdigest(), db) is not None:
            raise HTTPException(status_code=409, detail="Файл с таким содержимым уже есть в каталоге")

        # Готовим ответ до commit, чтобы после успешного сохранения не делать новый запрос к БД.
        result = _finish_upload(material, size)
        db.commit()
    except Exception as exc:
        _rollback_upload(db, created_paths)
        if isinstance(exc, (OSError, SQLAlchemyError)):
            logger.error("Не удалось сохранить материал: %s", type(exc).__name__)
            raise HTTPException(status_code=503, detail="Не удалось сохранить материал") from exc
        raise
    return result


@router.post(
    "/api/v1/materials/upload",
    response_model=list[MaterialRead],
    status_code=status.HTTP_201_CREATED,
    summary="Загрузить от 1 до 5 материалов в своё пространство одной пачкой",
    description=(
        "multipart/form-data: один space_id и повторяющееся поле files (PDF, DOCX, TXT). "
        "Названия берутся из имён файлов с расширением; автор определяется сервером. "
        "Необязательные subject_id и is_public применяются ко всей пачке; "
        "без них используются предмет и публичность выбранного пространства. "
        "Текущий лимит размера применяется к каждому файлу. Сохраняются либо все материалы, "
        "либо ни один: ошибка любого файла откатывает пачку и удаляет новые файлы. "
        "Дубли по содержимому проверяются внутри пачки и во всём каталоге. "
        "Результат возвращается в порядке переданных файлов."
    ),
    responses={
        400: {"description": "Один из файлов пустой; вся пачка отменена"},
        401: {"description": "Требуется авторизация"},
        404: {"description": "Своё пространство не найдено"},
        409: {"description": "Дубли внутри пачки или в каталоге; вся пачка отменена"},
        422: {"description": "Нужно 1–5 файлов; неверный UUID, расширение, размер или название"},
        503: {"description": "Ошибка хранилища или БД; вся пачка отменена"},
    },
)
def upload_materials(
    space_id: uuid.UUID = Form(..., description="UUID своего целевого пространства"),
    files: list[UploadFile] = File(
        ..., min_length=1, max_length=5, description="От 1 до 5 PDF, DOCX или TXT",
        json_schema_extra={"items": {"type": "string", "format": "binary"}},
    ),
    user: CurrentUser = Depends(get_current_user),
    subject_id: uuid.UUID | None = Form(default=None),
    is_public: bool | None = Form(default=None),
    db: Session = Depends(get_db),
):
    created_paths = []
    try:
        space = _get_own_space(space_id, user, db, lock=True)
        if subject_id is not None and db.get(Subject, subject_id) is None:
            raise HTTPException(status_code=422, detail="Предмет не найден")
        materials = [_upload_metadata(space, user, file) for file in files]
        for material in materials:
            if subject_id is not None:
                material.subject_id = subject_id
            if is_public is not None:
                material.is_public = is_public
        db.add_all(materials)
        db.flush()
        prepared = [
            _write_upload(material, file, created_paths)
            for material, file in zip(materials, files, strict=True)
        ]
        hashes = [digest.hexdigest() for _, digest in prepared]
        if len(set(hashes)) != len(hashes):
            raise HTTPException(status_code=409, detail="В пачке есть файлы с одинаковым содержимым")
        # Одинаковый порядок блокировок исключает взаимную блокировку пачек A,B и B,A.
        lock_keys = sorted({int.from_bytes(digest.digest()[:8], "big", signed=True) for _, digest in prepared})
        for lock_key in lock_keys:
            db.execute(text("SELECT pg_advisory_xact_lock(:lock_key)"), {"lock_key": lock_key})
        for digest in hashes:
            if find_duplicate_material(digest, db) is not None:
                raise HTTPException(status_code=409, detail="Файл с таким содержимым уже есть в каталоге")
        results = [
            _finish_upload(material, size)
            for material, (size, _) in zip(materials, prepared, strict=True)
        ]
        db.commit()
        return results
    except Exception as exc:
        _rollback_upload(db, created_paths)
        if isinstance(exc, HTTPException) and exc.status_code in (413, 415):
            raise HTTPException(status_code=422, detail=exc.detail) from None
        if isinstance(exc, (OSError, SQLAlchemyError)):
            logger.error("Не удалось сохранить пачку материалов: %s", type(exc).__name__)
            raise HTTPException(status_code=503, detail="Не удалось сохранить пачку материалов") from None
        raise


@router.post(
    "/materials/duplicates/check",
    response_model=MaterialDuplicateRead,
    summary="Проверить файл на дубли во всём каталоге",
    responses={
        400: {"description": "Пустой файл"},
        413: {"description": "Превышен допустимый размер файла"},
        415: {"description": "Расширение файла не поддерживается"},
        503: {"description": "Ошибка чтения хранилища или БД"},
    },
)
def check_material_duplicate(
    file: UploadFile = File(..., json_schema_extra={"format": "binary"}),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if Path(file.filename or "").suffix.lower().lstrip(".") not in FILE_TYPES:
        raise HTTPException(status_code=415, detail="Поддерживаются только PDF, DOCX и TXT")
    size = 0
    digest = hashlib.sha256()
    try:
        while chunk := file.file.read(CHUNK_SIZE):
            size += len(chunk)
            if size > settings.MAX_UPLOAD_SIZE_MB * CHUNK_SIZE:
                raise HTTPException(status_code=413, detail=f"Размер файла превышает {settings.MAX_UPLOAD_SIZE_MB} МБ")
            digest.update(chunk)
        if size == 0:
            raise HTTPException(status_code=400, detail="Файл не должен быть пустым")
        duplicate = find_duplicate_material(digest.hexdigest(), db)
        accessible = None
        if duplicate is not None:
            if can_reuse_material(duplicate, user, db):
                accessible = MaterialRead.model_validate(duplicate)
        return MaterialDuplicateRead(is_duplicate=duplicate is not None, material=accessible)
    except (OSError, SQLAlchemyError) as exc:
        db.rollback()
        logger.error("Не удалось проверить файл на дубли: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Не удалось проверить файл на дубли") from exc


@router.post(
    "/spaces/{space_id}/materials/{material_id}",
    response_model=SpaceMaterialRead,
    status_code=status.HTTP_201_CREATED,
    summary="Добавить существующий материал в своё пространство",
    responses={
        404: {"description": "Своё пространство или доступный материал не найден"},
        409: {"description": "Материал уже есть в пространстве"},
        503: {"description": "Ошибка сохранения связи в БД"},
    },
)
def add_existing_material(
    space_id: uuid.UUID,
    material_id: uuid.UUID,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        _get_own_space(space_id, user, db, lock=True)
        material = db.scalar(select(Material).where(Material.id == material_id).with_for_update())
        if material is None:
            raise HTTPException(status_code=404, detail="Материал не найден")
        if not can_reuse_material(material, user, db):
            raise HTTPException(status_code=404, detail="Материал не найден")
        if material.space_id == space_id:
            raise HTTPException(status_code=409, detail="Материал уже есть в пространстве")

        link = SpaceMaterial(space_id=space_id, material_id=material_id)
        db.add(link)
        # UNIQUE в БД защищает и от повторных, и от одновременных запросов.
        db.flush()
        result = SpaceMaterialRead.model_validate(link)
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        if (
            isinstance(exc, IntegrityError)
            and (getattr(exc.orig, "sqlstate", None) or getattr(exc.orig, "pgcode", None)) == "23505"
            and getattr(getattr(exc.orig, "diag", None), "constraint_name", None) == SPACE_MATERIAL_UNIQUE
        ):
            raise HTTPException(status_code=409, detail="Материал уже есть в пространстве") from exc
        logger.error("Не удалось добавить материал в пространство: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Не удалось добавить материал в пространство") from exc
    return result


@router.delete(
    "/api/v1/spaces/{space_id}/materials/{material_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Отвязать материал от своего пространства",
    responses={
        404: {"description": "Своё пространство или связь с материалом не найдены"},
        503: {"description": "Ошибка удаления связи из БД"},
    },
)
def remove_material_from_space(
    space_id: uuid.UUID,
    material_id: uuid.UUID,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        _get_own_space(space_id, user, db, lock=True)
        material = db.scalar(select(Material).where(Material.id == material_id).with_for_update())
        removed_link_id = db.scalar(
            delete(SpaceMaterial)
            .where(SpaceMaterial.space_id == space_id, SpaceMaterial.material_id == material_id)
            .returning(SpaceMaterial.id)
        )
        if removed_link_id is None:
            raise HTTPException(status_code=404, detail="Связь материала с пространством не найдена")
        with remove_unused_materials(db, [material] if material is not None else []):
            db.commit()
    except (OSError, SQLAlchemyError) as exc:
        db.rollback()
        logger.error("Не удалось отвязать материал от пространства: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Не удалось отвязать материал от пространства") from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch(
    "/api/v1/materials/{material_id}",
    response_model=MaterialRead,
    summary="Изменить метаданные, пространство и публичность своего материала",
    description=(
        "Автор в своём исходном пространстве передаёт title, authors, subject_id, space_id и/или is_public. "
        "Пустое тело, null, лишние поля и несуществующий предмет запрещены. "
        "Изменяется оригинал, поэтому новые метаданные видны во всех его привязках. "
        "space_id переносит оригинал только в своё пространство. Сохранённые другими связи остаются. "
        "Файл и автор не меняются; предмет материала изменяется только через subject_id. "
        "Все переданные изменения сохраняются одной транзакцией."
    ),
    responses={
        401: {"description": "Требуется авторизация"},
        403: {"description": "Материал не принадлежит пользователю"},
        404: {"description": "Материал не найден"},
        422: {"description": "Некорректные поля или несуществующий предмет"},
        503: {"description": "Ошибка сохранения метаданных"},
    },
)
def update_material(
    material_id: uuid.UUID,
    payload: MaterialUpdate,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        destination = (
            _get_own_space(payload.space_id, user, db, lock=True)
            if payload.space_id is not None else None
        )
        row = db.execute(
            select(Material, Space.user_id).join(Space, Space.id == Material.space_id)
            .where(Material.id == material_id).with_for_update(of=Material)
            .execution_options(populate_existing=True)
        ).one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Материал не найден")
        material, space_owner = row
        if material.user_id != user.id or space_owner != user.id:
            raise HTTPException(status_code=403, detail="Нет прав на изменение материала")
        if destination is not None and material.space_id != destination.id:
            # В новом исходном пространстве отдельная сохранённая связь избыточна.
            db.execute(delete(SpaceMaterial).where(
                SpaceMaterial.space_id == destination.id,
                SpaceMaterial.material_id == material.id,
            ))
            material.space_id = destination.id
        if payload.is_public is not None:
            material.is_public = payload.is_public
        if payload.subject_id is not None:
            if db.get(Subject, payload.subject_id) is None:
                raise HTTPException(status_code=422, detail="Предмет не найден")
            material.subject_id = payload.subject_id
        if payload.authors is not None:
            material.authors = payload.authors or "Не указан"
        if payload.title is not None:
            material.title = payload.title
        db.flush()
        result = MaterialRead.model_validate(material)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Не удалось изменить материал: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Не удалось изменить материал") from None
    return result


@router.patch(
    "/api/v1/materials/{material_id}/privacy",
    response_model=MaterialRead,
    summary="Изменить приватность своего материала",
    description=(
        "Принимает только is_public: true/false. Публикация файла не публикует его пространство. "
        "Каталог читает флаг из БД: после commit материал сразу появляется или исчезает из выдачи. "
        "Приватный материал доступен только автору; подписки, привязки и ранее выданные ссылки "
        "не дают другим пользователям доступ к скрытому файлу. Файлы не изменяются и не удаляются."
    ),
    responses={
        401: {"description": "Требуется авторизация"},
        403: {"description": "Материал принадлежит другому пользователю"},
        404: {"description": "Материал не найден"},
        422: {"description": "Требуется JSON с булевым is_public"},
        503: {"description": "Ошибка сохранения приватности"},
    },
)
def update_material_privacy(
    material_id: uuid.UUID,
    payload: MaterialPrivacyUpdate,
    response: Response,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    try:
        material = db.scalar(select(Material).where(Material.id == material_id).with_for_update())
        if material is None or material.space_id is None:
            raise HTTPException(status_code=404, detail="Материал не найден")
        if material.user_id != user.id:
            raise HTTPException(status_code=403, detail="Нет прав на изменение приватности материала")
        material.is_public = payload.is_public
        db.flush()
        result = MaterialRead.model_validate(material)
        db.commit()
        return result
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Не удалось изменить приватность материала: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Не удалось изменить приватность материала") from None


@router.delete(
    "/materials/{material_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Удалить материал у себя и скрыть из каталога",
    description=(
        "Только автор в своём исходном пространстве. Материал исчезает у автора и из каталога. "
        "Если он добавлен в другие пространства, оригинал и файл сохраняются: space_id=null, "
        "is_public=false, читать его могут владельцы пространств с сохранёнными привязками. "
        "Без привязок запись и локальный файл удаляются физически."
    ),
    responses={
        401: {"description": "Требуется авторизация"},
        404: {"description": "Свой материал не найден"},
        503: {"description": "Ошибка удаления из хранилища или БД"},
    },
)
def delete_material(
    material_id: uuid.UUID,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        material = db.scalar(
            select(Material).join(Space, Space.id == Material.space_id)
            .where(Material.id == material_id, Material.user_id == user.id, Space.user_id == user.id)
            .with_for_update(of=Material)
        )
        if material is None:
            raise HTTPException(status_code=404, detail="Материал не найден")
        material.space_id = None
        material.is_public = False
        with remove_unused_materials(db, [material]):
            db.commit()
    except (OSError, SQLAlchemyError) as exc:
        db.rollback()
        logger.error("Не удалось удалить материал: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Не удалось удалить материал") from None
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/materials",
    response_model=list[MaterialRead],
    summary="Получить доступные материалы",
    responses={
        404: {"description": "Выбранное пространство не найдено или недоступно"},
        503: {"description": "Ошибка получения материалов из БД"},
    },
)
def list_materials(
    response: Response,
    space_id: uuid.UUID | None = Query(
        default=None, description="Своё или публичное пространство, включая добавленные материалы"
    ),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    try:
        query = accessible_material_query(user, db, space_id)
        return db.scalars(query.order_by(Material.created_at.desc(), Material.id)).all()
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Не удалось получить материалы: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Не удалось получить материалы") from exc


@router.get("/materials/{material_id}/file", summary="Скачать файл материала")
def download_material(
    material_id: uuid.UUID,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response = _material_file_response(_accessible_file_material(db, material_id, user))
    response.headers["Cache-Control"] = "no-store"
    return response


def _accessible_file_material(db, material_id, user):
    material = db.get(Material, material_id)
    if material is None:
        raise HTTPException(status_code=404, detail="Материал не найден")
    if not can_read_material(material, user, db):
        raise HTTPException(status_code=404, detail="Материал не найден")

    return material


@router.get("/materials/{material_id}/preview", summary="Получить текст документа DOCX")
def preview_document(
    material_id: uuid.UUID,
    response: Response,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    material = _accessible_file_material(db, material_id, user)
    if material.file_type != "docx":
        raise HTTPException(status_code=415, detail="Текстовый предпросмотр доступен для DOCX")
    try:
        document_text, _ = read_docx(_get_material_file_path(material))
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Файл материала не найден") from None
    except DocxTooLarge:
        raise HTTPException(status_code=413, detail="Документ слишком большой для предпросмотра") from None
    except InvalidDocx:
        raise HTTPException(status_code=422, detail="Не удалось прочитать документ DOCX") from None
    except OSError:
        raise HTTPException(status_code=503, detail="Не удалось прочитать файл материала") from None
    return {"text": document_text}



def _get_material_file_path(material: Material) -> Path:
    # Старые записи могут содержать внешние URL или не иметь загруженного файла.
    if material.file_type not in FILE_TYPES or material.file_url != f"/materials/{material.id}/file":
        raise HTTPException(status_code=404, detail="Файл материала не найден")
    file_path = settings.upload_dir_path / f"{material.id}.{material.file_type}"
    if not file_path.is_file():
        raise HTTPException(status_code=404, detail="Файл материала не найден")
    return file_path


def _material_file_response(material: Material) -> FileResponse:
    file_path = _get_material_file_path(material)
    filename = Path(material.title.replace("\\", "/")).name
    return FileResponse(
        file_path,
        media_type=FILE_TYPES[material.file_type],
        filename=filename if filename.lower().endswith(f".{material.file_type}") else f"{filename}.{material.file_type}",
    )
