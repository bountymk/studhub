# StudyHub ML

Автономный ML-сервис StudyHub. Формирует выжимку по всем материалам пространства,
генерирует тест по выбранным файлам и разбирает ответы.

## Реализовано

- Общая выжимка по PDF, DOCX и TXT пространства с разделами, определениями и выводами.
  Для длинных материалов применяется map-reduce по всем фрагментам.
- Фоновая генерация вопросов типов `single`, `multiple` и `matching`.
- Разбор с объяснениями, цитатами и рекомендациями к повторению.
- Контракты Pydantic, JSON Schema и Swagger. Автотесты запускаются без сети.

Распределение ответственности при будущем подключении описано в [контракте интеграции](docs/integration.md).

## Локальный запуск (PowerShell)

Нужен Python 3.10 или новее. Команды выполняются из каталога `ml/` общего репозитория.
Активация виртуального окружения не обязательна.

~~~powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[ml,dev]"
if (!(Test-Path .env)) { Copy-Item .env.example .env }
~~~

Если .env уже существует, сохраните его настройки. Заполните в нём
DEEPSEEK_API_KEY. Без ключа доступны парсинг, /health, схемы и unit-тесты.

~~~powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8001
~~~

- Swagger: http://localhost:8001/docs
- Проверка запуска: http://localhost:8001/health
- Выжимка пространства — `POST /v1/spaces/{space_id}/summary`

/health проверяет запуск HTTP-приложения, не доступность модели или Redis.
Основной Backend обычно использует порт 8000, поэтому ML запускается на 8001.

## Выжимка пространства

Бэкенд передаёт `space_id` и полный набор материалов пространства. ML извлекает
текст каждого файла и возвращает одну выжимку с темой, разделами, определениями
и выводами. [Контракт и пример запроса](docs/space-summary.md)

### Автономный анализ документа

~~~powershell
.\.venv\Scripts\python.exe -m app.cli data/lecture.pdf --length short --max-words 100 --output-dir artifacts/analyses
~~~

Доступны `short` (до 100 слов), `medium` (до 250) и `detailed` (до 500).
Параметр --max-words переопределяет максимум. Язык по умолчанию — русский.
Без --output-dir результат печатается как JSON.

HTTP-запрос:

~~~powershell
curl.exe -X POST http://localhost:8001/v1/documents/analyze -F "file=@data/lecture.pdf" -F "length=short"
~~~

Ответ версии `2.0` содержит `summary.sections`, `summary.key_definitions`,
`summary.conclusions` и текст в Markdown в `summary.content`.
[Поля, лимиты и ошибки](docs/document-analysis.md) · [JSON-схема](schemas/document-analysis.v2.schema.json).

## Генерация и разбор тестов

- [Контракт генерации через job_id и разбора](docs/test-generation.md)
- [JSON-схема теста 2.0](schemas/test.v2.schema.json)
- [JSON-схема результата разбора](schemas/test-review.v1.schema.json)
- [JSON-схема теста 1.0](schemas/test.v1.schema.json)
- [Пример](schemas/examples/test.v1.json)
- [Спецификация и вопросы к Backend](docs/test-format.md)

Модели Pydantic — источник структуры схем. Сохранённые JSON Schema проверяются
на расхождение в CI:

~~~powershell
.\.venv\Scripts\python.exe -m app.schemas.export --check
~~~

Для обновления схем после изменения моделей запустите эту команду без --check.
API генерации принимает PDF/DOCX/TXT на POST /v1/tests/jobs и возвращает job_id.
Статус доступен на GET /v1/tests/jobs/{job_id}, разбор — на POST /v1/tests/review.
Генерации нужны Redis, воркер Celery и ключ DeepSeek.
На обоих маршрутах генерации необязательное multipart-поле types передаётся
повторяющимися значениями single, multiple, matching (без повторов). По умолчанию
используются все три типа; count 5–15 распределяется между выбранными типами
максимально равномерно. Основной Backend использует синхронный POST
/v1/tests/generate/batch (200) и хранит приватный ключ ответов;
напрямую отдавать TestDocumentV2 ученику нельзя.
Синхронный маршрут принимает те же файлы, material_ids, source_urls и параметры,
а также test_id (UUID, назначенный Backend). Он не обращается к Redis и Celery.
Корневой Compose запускает ML API без Redis и worker. Старые маршруты /jobs
и отдельный Compose внутри ml/ остаются самостоятельным вариантом ML-сервиса.

## Проверки

~~~powershell
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m app.evaluate --mode parse --output artifacts/parse-evaluation.json
~~~

Тесты не обращаются к DeepSeek, Redis, Supabase или PostgreSQL.
Режим parse проверяет реальные файлы выборки, но не качество выжимки.

После настройки ключа выполните live-оценку:

~~~powershell
.\.venv\Scripts\python.exe -m app.evaluate --mode live --output artifacts/deepseek-evaluation.json
~~~

Эта команда отправляет текст тестовых документов в DeepSeek. Результаты и поля
ручной проверки сохраняются локально. Предложенные метрики и ограничения:
[docs/evaluation.md](docs/evaluation.md).

Извлечение глав и страниц для модального окна описано в
[docs/document-preview.md](docs/document-preview.md).

## Docker

Для /health не нужен ключ:

~~~powershell
docker compose up --build -d
~~~

Compose поднимает API, Redis и воркер Celery. API и воркер читают
DEEPSEEK_API_KEY, DEEPSEEK_BASE_URL, DEEPSEEK_MODEL, DEEPSEEK_TIMEOUT_SECONDS
и DEEPSEEK_MAX_RETRIES из .env. После изменения настроек пересоздайте оба
контейнера. Анализ документа доступен также через Python-функцию и CLI.
Образ использует Python 3.12 и непривилегированного пользователя.
API опубликован на localhost:8001; Redis доступен только внутри Docker-сети.

## Структура

~~~text
app/
  api/                    # health, анализ, генерация и разбор
  core/                   # настройки, ошибки, инфраструктура очереди
  parsers/                # PDF / DOCX / TXT -> нормализованный текст
  providers/deepseek.py    # JSON-ответы DeepSeek через OpenAI SDK
  schemas/                # модели контрактов и экспорт JSON Schema
  services/               # обработка, выжимка, генерация и проверка ответов
  tasks/                  # фоновая генерация тестов
  cli.py                  # анализ одного файла
  evaluate.py             # проверка выборки: parse / live
schemas/                  # зафиксированные схемы и искусственные примеры
tests/                    # unit-тесты и fixtures
scripts/                  # воспроизведение тестовых документов
docs/                     # спецификации, интеграция и критерии проверки
data/                     # локальные материалы; исключены из Git
artifacts/                # локальные результаты; исключены из Git
~~~

pyproject.toml — источник зависимостей. requirements.txt устанавливает основной
сервис и инфраструктуру [ml], requirements-dev.txt добавляет инструменты разработки.
CI запускается на Python 3.10 и 3.12.

Секреты храните в .env. Исходные пользовательские документы и результаты
генерации не включайте в Git. В tests/fixtures находятся только искусственные
материалы для воспроизводимых проверок.

Архитектура: [docs/architecture.md](docs/architecture.md).
Интеграция: [docs/integration.md](docs/integration.md).

## Документация библиотек

- [DeepSeek JSON Output](https://api-docs.deepseek.com/guides/json_mode/)
- [Pydantic JSON Schema](https://docs.pydantic.dev/latest/concepts/json_schema/)
- [pypdf: извлечение текста](https://pypdf.readthedocs.io/en/stable/user/extract-text.html)
- [python-docx: порядок абзацев и таблиц](https://python-docx.readthedocs.io/en/latest/api/document.html)
