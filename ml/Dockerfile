FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
WORKDIR /service

COPY pyproject.toml README.md ./
COPY app ./app
RUN pip install --no-cache-dir ".[ml]" \
    && useradd --create-home --uid 10001 studyhub

USER studyhub
EXPOSE 8001
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001", "--no-access-log", "--log-config", "app/logging.json"]
