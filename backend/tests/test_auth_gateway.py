import httpx

from app.api import auth
from app.core.config import settings


def test_auth_gateway_injects_key_on_server_and_returns_session(client, monkeypatch):
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://auth.example.test")
    monkeypatch.setattr(settings, "SUPABASE_PUBLISHABLE_KEY", "server-test-key")
    async_client = httpx.AsyncClient

    def upstream(request):
        assert request.url == httpx.URL("https://auth.example.test/auth/v1/token?grant_type=password")
        assert request.headers["apikey"] == "server-test-key"
        assert "authorization" not in request.headers
        return httpx.Response(200, json={"access_token": "test-session"})

    def fake_client(**kwargs):
        assert kwargs['trust_env'] is False
        assert kwargs['follow_redirects'] is False
        return async_client(transport=httpx.MockTransport(upstream), **kwargs)

    monkeypatch.setattr(auth.httpx, "AsyncClient", fake_client)
    response = client.post(
        "/auth/v1/token?grant_type=password",
        headers={"apikey": "browser-placeholder", "Authorization": "Bearer studyhub-auth-gateway"},
        json={"email": "student@example.test", "password": "test-password"},
    )
    assert response.status_code == 200
    assert response.json() == {"access_token": "test-session"}
    assert response.headers["Cache-Control"] == "no-store"


def test_auth_gateway_only_exposes_supported_auth_actions(client):
    assert client.get("/auth/v1/token?grant_type=password").status_code == 404
    assert client.post("/auth/v1/token?grant_type=unsupported").status_code == 400
