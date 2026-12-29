"""The graphical "AI and connection" settings endpoints.

They read and write the same cloud-keys.env the console setup writes (via
ultron.first_run), never return a secret unmasked, and the test endpoint
really asks the provider (mocked here) instead of guessing.
"""

from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from ultron import first_run
from ultron.server import connection_routes as cr

SECRET = "nvapi-abcdef1234567890SECRET"
GMAIL_SECRET = "abcd efgh ijkl mnop"


@pytest.fixture()
def home(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENJARVIS_HOME", str(tmp_path))
    # No Ollama in the test environment: say so instead of timing out.
    monkeypatch.setattr(first_run, "ollama_list", lambda url=None: None)
    return tmp_path


@pytest.fixture()
def client(home):
    app = FastAPI()
    app.include_router(cr.router)
    return TestClient(app)


def test_state_masks_keys_and_never_leaks_them(client):
    first_run.write_keys(
        {"ULTRON_PROVIDER": "nvidia", "NVIDIA_API_KEY": SECRET,
         "GMAIL_ADDRESS": "a@b.sk", "GMAIL_APP_PASSWORD": GMAIL_SECRET}
    )
    r = client.get("/v1/settings/connection")
    assert r.status_code == 200
    body = r.json()
    assert SECRET not in r.text and GMAIL_SECRET not in r.text
    nvidia = next(p for p in body["providers"] if p["name"] == "nvidia")
    assert nvidia["key_set"] is True
    assert nvidia["key_masked"] == "...CRET"
    assert body["gmail_password_set"] is True
    assert body["gmail_password_masked"] == "********"
    # The pre-filled NVIDIA model is the verified Super VL, not Lightning.
    assert nvidia["recommended_model"] == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    assert body["ollama"]["reachable"] is False


def test_save_roundtrip_through_the_real_file(client):
    r = client.post(
        "/v1/settings/connection",
        json={
            "provider": "nvidia",
            "api_key": SECRET,
            "brain_model": "nvidia/nemotron-3.5-super-vl-120b-a12b",
            "slovak": True,
            "gmail_address": "a@b.sk",
            "gmail_app_password": GMAIL_SECRET,
            "ollama_fallback": "qwen3.5:4b",
            "ollama_vision_model": "qwen3.5:4b",
        },
    )
    assert r.status_code == 200
    saved = first_run.read_keys()
    assert saved["ULTRON_PROVIDER"] == "nvidia"
    assert saved["NVIDIA_API_KEY"] == SECRET
    assert saved["ULTRON_BRAIN_MODEL"] == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    assert saved["GMAIL_APP_PASSWORD"] == GMAIL_SECRET
    assert saved["OMNIROUTE_LOCAL_FALLBACK"] == "qwen3.5:4b"
    # The Slovak switch wrote all four language settings at once.
    for k, val in cr.SLOVAK_VALUES.items():
        assert saved[k] == val
    assert r.json()["slovak"] is True
    # And a fresh read (as after a restart) sees the same state.
    again = client.get("/v1/settings/connection").json()
    assert again["provider"] == "nvidia" and again["slovak"] is True


def test_save_keeps_untouched_key_and_slovak_off_clears(client):
    first_run.write_keys({"NVIDIA_API_KEY": SECRET, **cr.SLOVAK_VALUES})
    r = client.post(
        "/v1/settings/connection", json={"provider": "nvidia", "slovak": False}
    )
    assert r.status_code == 200
    saved = first_run.read_keys()
    assert saved["NVIDIA_API_KEY"] == SECRET  # api_key=None kept it
    assert all(saved[k] == "" for k in cr.SLOVAK_VALUES)
    assert r.json()["slovak"] is False


def test_save_empty_key_clears_and_unknown_provider_is_422(client):
    first_run.write_keys({"NVIDIA_API_KEY": SECRET})
    client.post(
        "/v1/settings/connection", json={"provider": "nvidia", "api_key": ""}
    )
    assert first_run.read_keys()["NVIDIA_API_KEY"] == ""
    r = client.post("/v1/settings/connection", json={"provider": "bogus"})
    assert r.status_code == 422


def test_ollama_models_are_listed_for_picking(client, monkeypatch):
    models = [
        first_run.LocalModel("qwen3.5:2b", 2.7, True),
        first_run.LocalModel("qwen3.5:4b", 3.3, True),
    ]
    monkeypatch.setattr(first_run, "ollama_list", lambda url=None: models)
    body = client.get("/v1/settings/connection").json()
    assert body["ollama"]["reachable"] is True
    assert [m["name"] for m in body["ollama"]["models"]] == [
        "qwen3.5:2b",
        "qwen3.5:4b",
    ]


def test_key_test_reports_the_provider_verdict(client, monkeypatch):
    seen = {}

    def fake_check(base, key, model=""):
        seen.update(base=base, key=key, model=model)
        return True

    monkeypatch.setattr(first_run, "check_key", fake_check)
    r = client.post(
        "/v1/settings/connection/test",
        json={"provider": "nvidia", "api_key": SECRET},
    )
    assert r.json() == {"ok": True, "detail": "The key works"}
    # NVIDIA is tested against the recommended model, not the silent default.
    assert seen["model"] == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    assert seen["key"] == SECRET

    monkeypatch.setattr(first_run, "check_key", lambda *a, **k: False)
    r = client.post(
        "/v1/settings/connection/test",
        json={"provider": "openrouter", "api_key": "sk-or-x"},
    )
    assert r.json()["ok"] is False

    monkeypatch.setattr(first_run, "check_key", lambda *a, **k: None)
    r = client.post(
        "/v1/settings/connection/test",
        json={"provider": "openrouter", "api_key": "sk-or-x"},
    )
    assert r.json()["ok"] is None


def test_key_test_without_a_key_says_so(client):
    r = client.post(
        "/v1/settings/connection/test", json={"provider": "gemini"}
    )
    assert r.json()["ok"] is False
    r = client.post(
        "/v1/settings/connection/test", json={"provider": "bogus", "api_key": "x"}
    )
    assert r.json()["ok"] is None


def test_a_key_can_be_filed_for_another_provider(client):
    """The Cloud Models panel saves a key for a provider the brain is not
    using: the key lands in the file, ULTRON_PROVIDER does not move."""
    first_run.write_keys({"ULTRON_PROVIDER": "openrouter"})
    r = client.post(
        "/v1/settings/connection",
        json={"api_key_provider": "openai", "api_key": "sk-openai-123456"},
    )
    assert r.status_code == 200
    saved = first_run.read_keys()
    assert saved["OPENAI_API_KEY"] == "sk-openai-123456"
    assert saved["ULTRON_PROVIDER"] == "openrouter"
    r = client.post(
        "/v1/settings/connection",
        json={"api_key_provider": "bogus", "api_key": "x"},
    )
    assert r.status_code == 422


def test_atlascloud_key_roundtrip_and_masked_state(client):
    secret = "atlas-abcdef1234567890KEY"
    r = client.post(
        "/v1/settings/connection", json={"atlascloud_api_key": secret}
    )
    assert r.status_code == 200
    assert first_run.read_keys()["ATLASCLOUD_API_KEY"] == secret
    body = r.json()
    assert secret not in r.text
    atlas = next(e for e in body["extra_keys"] if e["name"] == "atlascloud")
    assert atlas["key_set"] is True and atlas["key_masked"] == "...0KEY"
    # A key-only save never turns Atlas into the brain provider.
    assert body["provider"] != "atlascloud"
    client.post("/v1/settings/connection", json={"atlascloud_api_key": ""})
    assert first_run.read_keys()["ATLASCLOUD_API_KEY"] == ""


def test_atlascloud_key_test_uses_its_gateway(client, monkeypatch):
    seen = {}

    def fake_check(base, key, model=""):
        seen.update(base=base, key=key, model=model)
        return True

    monkeypatch.setattr(first_run, "check_key", fake_check)
    r = client.post(
        "/v1/settings/connection/test",
        json={"provider": "atlascloud", "api_key": "atlas-x"},
    )
    assert r.json() == {"ok": True, "detail": "The key works"}
    assert seen == {
        "base": "https://api.atlascloud.ai/v1",
        "key": "atlas-x",
        "model": "openai/gpt-4.1-mini",  # the routing prefix is stripped
    }
    r = client.post("/v1/settings/connection/test", json={"provider": "atlascloud"})
    assert r.json()["ok"] is False  # nothing saved, nothing sent
