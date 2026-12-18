"""Structured service logs. Access events contain route templates only."""

import json
import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from logging.config import dictConfig
from pathlib import Path
from time import perf_counter

from starlette.types import ASGIApp, Receive, Scope, Send

logger = logging.getLogger("app.http")
METHODS = frozenset({"GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"})
HEALTH_ROUTES = frozenset({"/health", "/health/db"})


def configure_worker_logging(service):
    config = json.loads(Path(__file__).with_name("logging.json").read_text(encoding="utf-8"))
    config["formatters"]["json"]["service"] = service
    dictConfig(config)


class JsonFormatter(logging.Formatter):
    def __init__(self, service):
        super().__init__()
        self.service = service

    def format(self, record):
        application_log = record.name.startswith("app.")
        payload = {
            "timestamp": datetime.fromtimestamp(record.created, timezone.utc).isoformat(),
            "service": self.service,
            "level": record.levelname,
            "logger": record.name,
            "event": getattr(record, "event", "log") if application_log else "runtime_log",
        }
        if record.exc_info and record.exc_info[0] is not None:
            payload["error_type"] = record.exc_info[0].__name__
        # Application messages are curated. Libraries can log URLs, credentials or input.
        if application_log and not record.exc_info and record.msg:
            payload["message"] = record.getMessage()
        for field in ("method", "route", "status_code", "duration_ms", "error_type"):
            if application_log and field in record.__dict__:
                payload[field] = record.__dict__[field]
        return json.dumps(payload, ensure_ascii=False)


@asynccontextmanager
async def lifespan(_app):
    logger.info("", extra={"event": "service_started"})
    try:
        yield
    finally:
        logger.info("", extra={"event": "service_stopped"})


class RequestLoggingMiddleware:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        started = perf_counter()
        status_code = 500
        error_type = None

        async def capture_status(message):
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, capture_status)
        except Exception as error:
            error_type = type(error).__name__
            raise
        finally:
            route = getattr(scope.get("route"), "path", None)
            if error_type or status_code >= 400 or route not in HEALTH_ROUTES:
                fields = {
                    "event": "http_request",
                    "method": scope["method"] if scope["method"] in METHODS else "OTHER",
                    "route": route,
                    "status_code": status_code,
                    "duration_ms": round((perf_counter() - started) * 1000, 2),
                }
                if error_type:
                    fields["error_type"] = error_type
                logger.log(logging.ERROR if error_type or status_code >= 500 else logging.INFO,
                           "", extra=fields)
