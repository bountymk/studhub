# StudyHub ML

Заготовка ML-части проекта StudyHub — сервиса подготовки
к экзаменам по загруженным учебным материалам. ML Lead: Дамир Дарзиманов.

Основа взята из описания проекта в предоставленных ветках
`backend-skeleton`, `feature-init`, `feature-frontend-auth`, `feature-docker`.
Структура согласована со стеком проекта: Python, FastAPI, Pydantic,
pypdf, python-docx, Celery + Redis и DeepSeek через OpenAI SDK.

## Что готово

- Структура модулей и места для будущей реализации с TODO.
- Запуск FastAPI, `GET /health`, Swagger `/docs`.
- Конфигурация через `.env`, шаблон переменных окружения.
- Конфигурация Celery и Docker Compose с необязательным worker-профилем.
- Зависимости, Ruff, smoke-тесты и шаблон GitHub Actions.

Парсинг документов, выделение тем, генерация конспектов и тестов, API заданий
пока не реализованы. Файлы этих модулей содержат только описание назначения.
Запуск каркаса не вызывает модель и не требует ключа DeepSeek.

## Структура

```text
app/
  main.py                 # точка входа FastAPI
  api/health.py           # проверка запуска
  core/config.py          # настройки из .env
  core/celery_app.py      # конфигурация очереди
  parsers/                # PDF, DOCX, TXT — TODO
  providers/deepseek.py   # адаптер LLM — TODO
  services/               # темы, конспекты, тесты — TODO
  schemas/                # будущие Pydantic-схемы
  tasks/generation.py     # фоновые задачи — TODO
tests/                    # проверки каркаса
docs/                     # архитектура и план интеграции
data/                     # локальные материалы, исключены из Git
artifacts/                # локальные результаты, исключены из Git
.github/workflows/ci.yml  # шаблон проверок для отдельного репозитория на GitHub
```

## Локальный запуск (PowerShell)

Нужен Python 3.10 или новее. Сначала перейдите в каталог `ml/`;
все команды ниже выполняются из него.
Активация виртуального окружения не обязательна.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8001
```

- Swagger: http://localhost:8001/docs
- Проверка запуска: http://localhost:8001/health

```json
{"status": "ok", "service": "studyhub-ml"}
```

Порт 8001 выбран рядом с существующими портами бэкенда (8000)
и фронтенда (5173). `/health` проверяет только запуск HTTP-приложения.

Когда понадобятся библиотеки для ML и очереди:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
```

`pyproject.toml` — единый источник зависимостей. `requirements*.txt`
устанавливают его наборы. Версии ограничены диапазонами; полный lock-файл
следует зафиксировать после выбора рабочего окружения команды.

## Docker

Для запуска только API не нужны `.env`, ключ модели и Redis:

```powershell
docker compose up --build -d
```

Поднять также Redis и заготовку worker:

```powershell
docker compose --profile worker up --build -d
```

Worker подключается к Redis, но пользовательские задачи ещё не зарегистрированы.
Образ использует Python 3.12 и запускается от непривилегированного пользователя.
Redis доступен только внутри Docker-сети. ML API опубликован на `localhost:8001`.
Переменные очереди заданы в Compose; настройки будущей модели пока не передаются
контейнерам. Их нужно будет добавить при реализации адаптера.

```powershell
docker compose --profile worker logs -f
docker compose --profile worker down
```

Для локального Celery потребуется отдельно запущенный Redis и зависимости `[ml]`.
Worker рекомендуется запускать в Docker или Linux/WSL.

## Проверки

```powershell
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
.\.venv\Scripts\python.exe -m pytest
```

Шаблон `.github/workflows/ci.yml` предназначен для отдельного репозитория
на GitHub и проверяет Python 3.10 и 3.12. В «Сфера Код» этот файл автоматически
не запускается; CI платформы пока не настроен. Локальные проверки доступны
через команды выше.
Тесты каркаса не обращаются к DeepSeek, Redis, Supabase или PostgreSQL.

## Следующие шаги

1. Согласовать с бэкендом контракт заданий и способ передачи материала.
2. Реализовать парсеры и схемы результатов, добавить тестовые документы.
3. Добавить разбиение на темы и фрагменты текста.
4. Подключить DeepSeek, генерацию конспектов и тестов, валидацию ответа модели.
5. Добавить Celery-задачи, статусы, лимиты, обработку ошибок и тесты интеграции.

Границы ответственности: [docs/architecture.md](docs/architecture.md).
Черновик будущей интеграции: [docs/integration.md](docs/integration.md).

## Работа с Git

Секреты хранить в `.env`. Учебные материалы и результаты генерации
не коммитить. Для задач использовать ветки `feature/ml-…` или принятый
в команде формат. В командном репозитории каркас находится в каталоге `ml/`,
в ветке `ml-skeleton`.

## Документация библиотек

- [FastAPI: загрузка файлов](https://fastapi.tiangolo.com/tutorial/request-files/)
- [Celery: конфигурация](https://docs.celeryq.dev/en/stable/userguide/configuration.html)
- [OpenAI: Python SDK](https://developers.openai.com/api/docs/libraries)
- [DeepSeek: JSON Output](https://api-docs.deepseek.com/guides/json_mode/)
