# Обработка документов, выжимка и тема

Здесь описан автономный анализ одного файла. Для общей выжимки используйте
[выжимку пространства](space-summary.md).

Реализованы Python-функция, HTTP-метод и CLI. Модель — DeepSeek через
совместимый OpenAI SDK; при отсутствии ключа работает парсинг, `/health` и тесты.

## Python

```python
from pathlib import Path
from uuid import UUID
from app.schemas.documents import SummaryOptions
from app.services.documents import process_document
from app.services.storage import AnalysisStore

path = Path("data/lecture.pdf")
result = process_document(
    path.read_bytes(),
    path.name,
    material_id=UUID("3e8cc602-e164-41d1-aa11-c3f377631e72"),
    options=SummaryOptions(length="short", max_words=100, language="ru"),
)
payload = result.model_dump(mode="json")  # готов для Backend
saved_path = AnalysisStore("artifacts/analyses").save(result)  # опционально
```

`material_id` опционален для автономного использования. Backend должен передавать
его для связи с материалом. Функция принимает `bytes`, не читает произвольные
сетевые ссылки и ничего не записывает без явного вызова хранилища.
Для тестов можно передать `provider`, реализующий протокол `StructuredSummaryProvider`.
Встроенный клиент закрывается после выполнения; переданный извне клиент принадлежит
вызывающему коду. Ошибки файлов и модели представлены `MLServiceError` с `code`,
`message`, `status_code`. Некорректные параметры `SummaryOptions` дают
`pydantic.ValidationError` при создании объекта параметров.

## HTTP

`POST /v1/documents/analyze`, `multipart/form-data`:

| Поле | Обязательность | Значение |
|---|---|---|
| `file` | да | PDF, DOCX или TXT |
| `material_id` | нет | UUID материала |
| `length` | нет | `short` (по умолчанию), `medium`, `detailed` |
| `max_words` | нет | 10–2000; переопределяет лимит выбранной длины |
| `language` | нет | `ru` по умолчанию; например, `en` |

```powershell
curl.exe -X POST http://localhost:8001/v1/documents/analyze `
  -F "file=@data/lecture.pdf" -F "length=short" -F "max_words=100"
```

При успехе HTTP 200 возвращает `DocumentAnalysisV2`. Схема находится в
[`document-analysis.v2.schema.json`](../schemas/document-analysis.v2.schema.json).
Ошибки используют один формат.

```json
{"error": {"code": "empty_document", "message": "Документ не содержит текста."}}
```

| HTTP | Коды |
|---|---|
| 413 | `file_too_large`, `document_too_long`, `too_many_pages`, `pdf_page_too_large`, `docx_too_large`, `too_many_chunks` |
| 415 | `unsupported_format` |
| 422 | `empty_document`, `invalid_document`, `invalid_encoding`, `invalid_filename`, `encrypted_pdf`, `ocr_required`, `invalid_request` |
| 502 | `provider_failed`, `invalid_model_response`, `reduction_failed` |
| 503 | `provider_not_configured`, `provider_unavailable`, `provider_rate_limited` |
| 504 | `provider_timeout` |

Маршрут возвращает готовый результат. Парсинг и обращения к модели выполняются
в пуле потоков. При будущем вызове из Backend таймаут должен учитывать число
последовательных шагов map-reduce для длинных материалов.

## Извлечение и лимиты

- TXT: UTF-8, UTF-8 BOM, UTF-16 с BOM. Другие кодировки отклоняются без угадывания.
- DOCX: абзацы и таблицы в порядке документа, включая вложенные таблицы.
  Изображения, колонтитулы, комментарии и текст исправлений не извлекаются.
- PDF: текстовый слой через pypdf. Зашифрованный файл отклоняется.
  Если текст отсутствует во всех страницах, возвращается `ocr_required`.
  При частичном извлечении номера страниц без текста перечисляются в `source.warnings`.
  Колонки, формулы и сложные PDF-таблицы могут извлекаться с нарушением порядка.

Переводы строк нормализуются, повторные горизонтальные пробелы сворачиваются,
пустые строки сохраняют границы абзацев. Конец документа не отбрасывается.

| Переменная окружения | По умолчанию |
|---|---|
| `MAX_UPLOAD_BYTES` | 20 MiB |
| `MAX_DOCUMENT_CHARS` | 300 000 символов извлечённого текста |
| `MAX_PDF_PAGES` | 200 |
| `MAX_PDF_STREAM_BYTES` | 10 MiB распакованного потока одной страницы |
| `MAX_DOCX_UNCOMPRESSED_BYTES` | 50 MiB суммарного размера записей архива |
| `SUMMARY_CHUNK_CHARS` | 12 000 символов |
| `SUMMARY_MAX_CHUNKS` | 32 исходных фрагмента |

При HTTP-загрузке прикладной код читает не больше лимита плюс один байт;
проверка выполняется до парсинга и обращения к модели. Multipart-парсер может
предварительно сохранить загрузку во временный файл. Для развёртывания Backend
и reverse proxy должны также ограничить полный размер HTTP-запроса.
Проверка размера распакованного PDF-потока происходит после декомпрессии;
она не заменяет лимиты памяти/CPU контейнера для недоверенных файлов.

## Генерация

1. Парсинг, проверка непустого текста, нормализация.
2. Разбиение всего текста по пробельным границам; очень длинное слово делится
   по границе лимита. Лимиты считаются в символах, а не токенах.
3. Для нескольких фрагментов — отдельные тема и сжатая выжимка каждого.
4. Иерархическое объединение промежуточных результатов до одного фрагмента.
5. Финальная структурированная выжимка на выбранном языке с темой, заголовками,
   ключевыми определениями и выводами.
6. Валидация JSON, непустых строк, лимитов слов и символов.

Верхние границы `short`, `medium` и `detailed` составляют 100, 250 и 500 слов.
`max_words` переопределяет границу. `word_count` считается через `str.split()`
по готовому `summary.content` с заголовками и списками.

DeepSeek вызывается с `response_format={"type":"json_object"}`, `temperature=0`,
`thinking={"type":"disabled"}` (обычный режим для выжимки),
явной JSON-структурой результата. Исходный текст передаётся как данные.
Для некорректного ответа предусмотрена одна повторная генерация. Если после
повтора промежуточная заметка превышает лимит, в объединение попадают целые
предложения в пределах бюджета. Финальный ответ проходит проверку лимита.
Транспортные повторы настраиваются
отдельно через SDK: `DEEPSEEK_MAX_RETRIES=1`; таймаут одного сетевого ожидания —
`DEEPSEEK_TIMEOUT_SECONDS=60`. Ошибки не раскрывают тело ответа провайдера и ключ.

Модель и адрес задаются `DEEPSEEK_MODEL` и `DEEPSEEK_BASE_URL`. Конкретную доступную
модель и подходящие для неё лимиты необходимо проверить при настройке ключа.
Модель по умолчанию — `deepseek-flash`, указанная в актуальной
[спецификации DeepSeek](https://api-docs.deepseek.com/api/create-chat-completion/).
Иерархическое сжатие уменьшает контекст, но может терять детали: качество
проверяется отдельно по `docs/evaluation.md`.

## Стандарт результата и сохранения

Результат — JSON UTF-8, `schema_version="2.0"`, собственный UUID и время UTC.
Содержит:

- `material_id`: связь с материалом или `null`.
- `source`: исходное имя без каталогов, формат, SHA-256 байтов файла, размер,
  объём извлечённого текста, число страниц PDF и предупреждения.
- `topic`: главная тема всего документа.
- `summary`: Markdown `content`, `sections` с заголовками и тезисами,
  `key_definitions`, `conclusions`, `length`, `language`, `word_count` и `max_words`.
- `generation`: провайдер, модель, версия пайплайна/промпта, параметры,
  число исходных фрагментов и успешно выполненных шагов генерации.

`successful_steps` не включает неудачные попытки и транспортные повторы;
его нельзя использовать как точное число HTTP-запросов или для биллинга.
SHA-256 позволяет обнаружить один и тот же исходный файл, но сам по себе
не является ключом кеша: нужно учитывать также параметры и версию генерации.

При интеграции Backend может сохранить `summary.content` и `summary.length`
вместе с `material_id` в существующей таблице `summary`.

Для экспериментов `AnalysisStore` записывает `artifacts/analyses/<UUID>.json`
в UTF-8 через временный файл и атомарную замену. Чтение поддерживает версии
`1.0` и `2.0` и повторно валидирует результат. Локальные результаты исключены из Git.

## CLI

```powershell
.\.venv\Scripts\python.exe -m app.cli data/lecture.pdf --length short --max-words 100 --output-dir artifacts/analyses
```

Без `--output-dir` JSON печатается в stdout. Ошибка возвращает ненулевой код.
В `.env` должен быть заполнен `DEEPSEEK_API_KEY`; значение не включается в результаты.
