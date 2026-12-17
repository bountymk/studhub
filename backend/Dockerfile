FROM python:3.11-alpine3.24

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# зависимости отдельным слоем: при правке кода не переустанавливаются
COPY requirements.txt .
RUN apk upgrade --no-cache \
    && python -m pip install --upgrade pip \
    && pip install -r requirements.txt \
    && pip uninstall --yes setuptools wheel \
    && pip check \
    && pip uninstall --yes pip \
    && addgroup -S -g 10001 studyhub \
    && adduser -S -D -u 10001 -G studyhub studyhub \
    && mkdir -p /app/uploads \
    && chown studyhub:studyhub /app/uploads

COPY app ./app
COPY scripts ./scripts
COPY docker_entrypoint.py ./docker_entrypoint.py

USER 10001:10001
EXPOSE 8000

ENTRYPOINT ["python", "/app/docker_entrypoint.py"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log", "--log-config", "app/logging.json"]
