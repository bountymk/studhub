import json
import asyncio
import uuid
from types import SimpleNamespace

import httpx
import pytest

from app.core import password_recovery as service
from app.core.config import settings
from tests.conftest import FOREIGN_KEY, TEST_SUPABASE_URL, auth_header, make_token

REQUEST_PATH = "/auth/password/reset-request"
CONFIRM_PATH = "/auth/password/reset-confirm"
NEW_PASSWORD = "StudyHub-test!166"
FORM = {"new_password": NEW_PASSWORD, "confirm_password": NEW_PASSWORD}


@pytest.fixture
def provider(monkeypatch):
    state = SimpleNamespace(
        calls=[], status=200, exception=None, malformed=False, oversized=False,
        user_id=uuid.uuid4(), body=None, retry_after="60",
    )
    monkeypatch.setattr(settings, "SUPABASE_URL", TEST_SUPABASE_URL)
    monkeypatch.setattr(settings, "SUPABASE_PUBLISHABLE_KEY", "server-test-key")
    monkeypatch.setattr(settings, "PASSWORD_RESET_REDIRECT_URL", "https://frontend.example.test/auth/reset-password")

    def handle(request):
        state.calls.append(request)
        if state.exception:
            raise state.exception
        headers = {"Retry-After": state.retry_after}
        if state.oversized:
            return httpx.Response(state.status, content=b"x" * (service.MAX_RESPONSE_BYTES + 1), headers=headers)
        if state.malformed:
            return httpx.Response(state.status, content=b"not-json", headers=headers)
        body = state.body
        if body is None:
            body = {"id": str(state.user_id), "email": "private@example.test"} if request.method == "PUT" else {}
        return httpx.Response(state.status, json=body, headers=headers)

    monkeypatch.setattr(service, "_auth_client", lambda: httpx.AsyncClient(
        transport=httpx.MockTransport(handle), timeout=10, trust_env=False, follow_redirects=False,
    ))
    return state


def confirm(client, provider, body=None, token=None):
    return client.post(
        CONFIRM_PATH, json=FORM if body is None else body,
        headers=auth_header(token or make_token(provider.user_id)),
    )


def assert_private(response):
    assert response.headers["Cache-Control"] == "no-store"
    assert NEW_PASSWORD not in response.text
    assert "server-test-key" not in response.text
    assert "private@example.test" not in response.text
    assert "provider-private-details" not in response.text


def test_request_is_public_and_uses_server_settings_only(client, provider):
    response = client.post(
        REQUEST_PATH, json={"email": "  Student@example.test  "},
        headers={"Authorization": "Bearer caller-value", "apikey": "caller-key"},
    )
    assert response.status_code == 202
    assert response.json() == {"message": service.REQUEST_MESSAGE}
    request, = provider.calls
    assert request.method == "POST"
    assert str(request.url).startswith(TEST_SUPABASE_URL + "/auth/v1/recover?")
    assert request.url.params["redirect_to"] == settings.PASSWORD_RESET_REDIRECT_URL
    assert json.loads(request.content) == {"email": "Student@example.test"}
    assert request.headers["apikey"] == "server-test-key"
    assert "authorization" not in request.headers
    assert_private(response)


@pytest.mark.parametrize("status,body", [
    (200, {}), (200, {"user": None}), (204, {}),
    (400, {"error_code": "user_not_found"}),
    (404, {"error_code": "email_not_found"}),
    (422, {"error_code": "user_not_found"}),
    (403, {"error_code": "user_banned"}),
    (400, {"error_code": "email_not_confirmed"}),
])
def test_request_never_reveals_account_existence(client, provider, status, body):
    provider.status, provider.body = status, body
    response = client.post(REQUEST_PATH, json={"email": "unknown@example.test"})
    assert response.status_code == 202
    assert response.json() == {"message": service.REQUEST_MESSAGE}
    assert_private(response)


@pytest.mark.parametrize("body", [
    {}, {"email": ""}, {"email": "not-an-email"}, {"email": "x\r\n@example.test"},
    {"email": "a" * 255 + "@example.test"}, {"email": ["test@example.test"]},
    {"email": "test@example.test", "redirect_to": "https://attacker.example"},
    {"email": "test@example.test", "user_id": "forged"},
])
def test_request_validation_and_redirect_injection(client, provider, body):
    response = client.post(REQUEST_PATH, json=body)
    assert response.status_code == 422
    assert provider.calls == []
    assert_private(response)


@pytest.mark.parametrize("name,value", [
    ("SUPABASE_URL", ""), ("SUPABASE_URL", "https://user:credential@auth.example.test"),
    ("SUPABASE_URL", "http://remote.example.test"), ("SUPABASE_PUBLISHABLE_KEY", ""),
    ("PASSWORD_RESET_REDIRECT_URL", "https://frontend.example.test/?token=hidden"),
    ("PASSWORD_RESET_REDIRECT_URL", "https://frontend.example.test/reset#hidden"),
    ("PASSWORD_RESET_REDIRECT_URL", "javascript:alert(1)"),
    ("PASSWORD_RESET_REDIRECT_URL", "http://remote.example.test/reset"),
    ("PASSWORD_RESET_REDIRECT_URL", "https://credential@frontend.example.test/reset"),
    ("PASSWORD_RESET_REDIRECT_URL", "https://frontend.example.test/"),
])
def test_invalid_config_fails_before_contacting_provider(client, provider, monkeypatch, name, value):
    monkeypatch.setattr(settings, name, value)
    response = client.post(REQUEST_PATH, json={"email": "student@example.test"})
    assert response.status_code == 503
    assert provider.calls == []
    assert_private(response)


@pytest.mark.parametrize("redirect", [
    "http://localhost:5173/auth/reset-password", "http://127.0.0.1:5180/reset", "http://[::1]:5173/reset",
])
def test_local_http_callback_is_allowed(client, provider, monkeypatch, redirect):
    monkeypatch.setattr(settings, "PASSWORD_RESET_REDIRECT_URL", redirect)
    assert client.post(REQUEST_PATH, json={"email": "student@example.test"}).status_code == 202


def test_confirm_updates_only_user_from_valid_token(client, provider):
    token = make_token(provider.user_id)
    response = confirm(client, provider, token=token)
    assert response.status_code == 200
    assert response.json() == {"message": "Пароль изменён. Войдите с новым паролем."}
    request, = provider.calls
    assert request.method == "PUT"
    assert str(request.url) == TEST_SUPABASE_URL + "/auth/v1/user"
    assert request.headers["Authorization"] == f"Bearer {token}"
    assert request.headers["apikey"] == "server-test-key"
    assert json.loads(request.content) == {"password": NEW_PASSWORD}
    assert_private(response)


@pytest.mark.parametrize("token", [
    None, "invalid", make_token(expires_in=-60), make_token(key=FOREIGN_KEY),
    make_token(iss="https://foreign.example.test/auth/v1"),
])
def test_confirm_requires_verified_token(client, provider, token):
    response = client.post(CONFIRM_PATH, json=FORM, headers=auth_header(token) if token else {})
    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"
    assert provider.calls == []
    assert_private(response)


@pytest.mark.parametrize("body", [
    {}, {"new_password": NEW_PASSWORD},
    {**FORM, "new_password": "short"}, {**FORM, "new_password": "weaklowercase"},
    {**FORM, "new_password": "Nospecial123"},
    {**FORM, "new_password": "lowercase!123"},
    {**FORM, "new_password": "A!" + "x" * 127},
    {**FORM, "new_password": "Abcdef!\n"},
    {**FORM, "confirm_password": "Different!166"},
    {**FORM, "email": "other@example.test"}, {**FORM, "user_id": str(uuid.uuid4())},
    {**FORM, "new_password": {"nested": NEW_PASSWORD}},
])
def test_confirm_validation_does_not_echo_passwords(client, provider, body):
    response = confirm(client, provider, body=body)
    assert response.status_code == 422
    assert provider.calls == []
    assert_private(response)
    assert "Different!166" not in response.text


@pytest.mark.parametrize("size", [8, 128])
def test_confirm_password_length_boundaries(client, provider, size):
    value = "A!" + "x" * (size - 2)
    response = confirm(client, provider, body={"new_password": value, "confirm_password": value})
    assert response.status_code == 200
    assert json.loads(provider.calls[0].content) == {"password": value}


def test_malformed_json_does_not_echo_password(client, provider):
    response = client.post(
        CONFIRM_PATH, content='{"new_password":"' + NEW_PASSWORD,
        headers={**auth_header(make_token(provider.user_id)), "Content-Type": "application/json"},
    )
    assert response.status_code == 422
    assert provider.calls == []
    assert_private(response)


@pytest.mark.parametrize("operation", ["request", "confirm"])
@pytest.mark.parametrize("status,expected", [
    (400, 502), (401, 503), (403, 503), (429, 429), (500, 502), (302, 502),
])
def test_provider_errors_are_safe(client, provider, operation, status, expected):
    provider.status = status
    provider.body = {"error_code": "provider-error", "message": "provider-private-details"}
    if operation == "request":
        response = client.post(REQUEST_PATH, json={"email": "student@example.test"})
    else:
        expected = {400: 422, 401: 401, 403: 401}.get(status, expected)
        response = confirm(client, provider)
    assert response.status_code == expected
    assert len(provider.calls) == 1
    assert_private(response)
    if status == 429:
        assert response.headers["Retry-After"] == "60"


@pytest.mark.parametrize("operation", ["request", "confirm"])
@pytest.mark.parametrize("exception,status", [
    (httpx.ConnectError("provider-private-details"), 502),
    (httpx.ReadTimeout("provider-private-details"), 504),
])
def test_network_errors_are_safe(client, provider, operation, exception, status):
    provider.exception = exception
    response = client.post(REQUEST_PATH, json={"email": "student@example.test"}) if operation == "request" else confirm(client, provider)
    assert response.status_code == status
    assert_private(response)


@pytest.mark.parametrize("operation", ["request", "confirm"])
@pytest.mark.parametrize("problem", ["malformed", "oversized"])
def test_invalid_provider_response_is_rejected(client, provider, operation, problem):
    setattr(provider, problem, True)
    response = client.post(REQUEST_PATH, json={"email": "student@example.test"}) if operation == "request" else confirm(client, provider)
    assert response.status_code == 502
    assert_private(response)


@pytest.mark.parametrize("body", [{}, {"id": "invalid"}, {"id": str(uuid.uuid4())}, []])
def test_confirm_rejects_mismatched_provider_user(client, provider, body):
    provider.body = body
    response = confirm(client, provider)
    assert response.status_code == 502
    assert_private(response)


def test_rejected_supabase_session_cannot_change_password(client, provider):
    provider.status = 404
    provider.body = {"message": "provider-private-details"}
    response = confirm(client, provider)
    assert response.status_code == 401
    assert_private(response)


def test_no_provider_retry_or_untrusted_retry_header(client, provider):
    provider.status = 429
    provider.retry_after = "untrusted-provider-private-details"
    response = client.post(REQUEST_PATH, json={"email": "student@example.test"})
    assert response.status_code == 429
    assert "Retry-After" not in response.headers
    assert len(provider.calls) == 1


def test_query_cannot_override_callback(client, provider):
    response = client.post(
        REQUEST_PATH + "?redirect_to=https://attacker.example/reset",
        json={"email": "student@example.test"},
    )
    assert response.status_code == 202
    assert provider.calls[0].url.params["redirect_to"] == settings.PASSWORD_RESET_REDIRECT_URL


def test_client_disables_proxy_and_redirects():
    client = service._auth_client()
    assert client.trust_env is False
    assert client.follow_redirects is False
    assert client.timeout == httpx.Timeout(10)
    asyncio.run(client.aclose())


def test_openapi_documents_public_request_and_authenticated_confirmation(client):
    schema = client.get("/openapi.json").json()
    request = schema["paths"][REQUEST_PATH]["post"]
    confirm_operation = schema["paths"][CONFIRM_PATH]["post"]
    assert not request.get("security")
    assert confirm_operation["security"] == [{"HTTPBearer": []}]
    assert "202" in request["responses"]
    assert {"200", "401", "422", "429", "502", "503", "504"} <= confirm_operation["responses"].keys()
    fields = schema["components"]["schemas"]["PasswordResetConfirm"]["properties"]
    assert set(fields) == {"new_password", "confirm_password"}
    assert fields["new_password"]["writeOnly"] is True
    assert fields["new_password"]["format"] == "password"
