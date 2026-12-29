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
    import os

    # A save syncs the changed values into os.environ (that IS the live
    # reload), which would leak the provider/model/Slovak settings into
    # every later test in the process — snapshot and restore the whole
    # environment so each test here starts from the same air.
    saved_env = dict(os.environ)
    monkeypatch.setenv("OPENJARVIS_HOME", str(tmp_path))
    # No Ollama in the test environment: say so instead of timing out.
    monkeypatch.setattr(first_run, "ollama_list", lambda url=None: None)
    yield tmp_path
    os.environ.clear()
    os.environ.update(saved_env)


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
    body = r.json()
    assert body["ok"] is True and body["detail"] == "The key works"
    # The verdict names the model it belongs to, and carries the measured
    # time of the probe, so a slow model can be told from a fast one.
    assert body["model"] == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    assert isinstance(body["ms"], int) and body["ms"] >= 0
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
    body = r.json()
    assert body["ok"] is True and body["detail"] == "The key works"
    assert body["model"] == "openai/gpt-4.1-mini"
    assert isinstance(body["ms"], int) and body["ms"] >= 0
    assert seen == {
        "base": "https://api.atlascloud.ai/v1",
        "key": "atlas-x",
        "model": "openai/gpt-4.1-mini",  # the routing prefix is stripped
    }
    r = client.post("/v1/settings/connection/test", json={"provider": "atlascloud"})
    assert r.json()["ok"] is False  # nothing saved, nothing sent


# -- the model catalog (1.2.2) ---------------------------------------------------


def _fake_get_json(payload):
    def get_json(url, headers=None):
        return payload

    return get_json


def test_catalog_openrouter_live_free_first_with_prices(client, monkeypatch):
    payload = {
        "data": [
            {"id": "paid/model", "name": "Paid Model",
             "pricing": {"prompt": "0.000003", "completion": "0.000015"}},
            {"id": "free/model:free", "name": "Free Model",
             "pricing": {"prompt": "0", "completion": "0"}},
            {"id": "zero/model", "name": "Zero Model",
             "pricing": {"prompt": "0", "completion": "0"}},
        ]
    }
    monkeypatch.setattr(cr, "_get_json", _fake_get_json(payload))
    monkeypatch.setattr(cr, "_or_cache", {"at": 0.0, "models": []})
    r = client.get("/v1/settings/connection/models", params={"provider": "openrouter"})
    assert r.status_code == 200
    body = r.json()
    assert body["source"] == "live"
    ids = [m["id"] for m in body["models"]]
    assert ids[0].endswith(":free") and "paid/model" in ids  # free ones first
    paid = next(m for m in body["models"] if m["id"] == "paid/model")
    assert paid["free"] is False
    assert paid["price_label"] == "$3 / $15 per 1M tokens"
    free = next(m for m in body["models"] if m["id"] == "free/model:free")
    assert free["free"] is True and free["name"] == "Free Model"


def test_catalog_openrouter_offline_reports_none(client, monkeypatch):
    monkeypatch.setattr(cr, "_get_json", lambda url, headers=None: None)
    monkeypatch.setattr(cr, "_or_cache", {"at": 0.0, "models": []})
    body = client.get(
        "/v1/settings/connection/models", params={"provider": "openrouter"}
    ).json()
    assert body == {"provider": "openrouter", "source": "none", "models": []}


def test_catalog_nvidia_known_list_super_vl_first(client):
    body = client.get(
        "/v1/settings/connection/models", params={"provider": "nvidia"}
    ).json()
    assert body["source"] == "known"
    assert body["models"][0]["id"] == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    assert all(m["free"] is True for m in body["models"])  # NVIDIA's tier is free


def test_catalog_live_list_with_a_saved_key(client, monkeypatch):
    first_run.write_keys({"OPENAI_API_KEY": "sk-test-123456"})
    seen = {}

    def fake_fetch(base, key, claude=False):
        seen.update(base=base, key=key)
        return ["gpt-6-luna", "gpt-6-mini"]

    monkeypatch.setattr(cr, "_fetch_model_ids", fake_fetch)
    body = client.get(
        "/v1/settings/connection/models", params={"provider": "openai"}
    ).json()
    assert body["source"] == "live"
    assert [m["id"] for m in body["models"]] == ["gpt-6-luna", "gpt-6-mini"]
    assert seen["key"] == "sk-test-123456"


def test_catalog_unknown_provider_is_422(client):
    r = client.get("/v1/settings/connection/models", params={"provider": "bogus"})
    assert r.status_code == 422


# -- live apply (1.2.2): a save reaches the running brain -------------------------


def test_save_reports_what_still_needs_a_restart(client):
    r = client.post("/v1/settings/connection", json={"provider": "nvidia"})
    assert r.json()["restart_needed_for"] == []
    r = client.post("/v1/settings/connection", json={"slovak": True})
    assert r.json()["restart_needed_for"] == ["voice"]  # ears + voice live in the orb
    r = client.post("/v1/settings/connection", json={"provider": "openrouter"})
    assert r.json()["restart_needed_for"] == []


def test_saved_provider_and_model_are_live_in_the_brain(client, monkeypatch):
    """The brain reads provider/model from the environment on every request,
    so after a save the very next _endpoint call uses the new pair — this is
    the reload the page promises, proven against the real brain module."""
    from ultron.server import ultron_brain as brain

    monkeypatch.setenv("ULTRON_PROVIDER", "openrouter")
    monkeypatch.setenv("ULTRON_BRAIN_MODEL", "some/old-model")
    client.post(
        "/v1/settings/connection",
        json={
            "provider": "nvidia",
            "api_key": SECRET,
            "brain_model": "nvidia/nemotron-3.5-super-vl-120b-a12b",
        },
    )
    import os

    assert os.environ["ULTRON_PROVIDER"] == "nvidia"
    assert brain.brain_model() == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    url, headers, model = brain._endpoint(brain.brain_model())
    assert url.startswith("https://integrate.api.nvidia.com")
    assert headers["Authorization"] == f"Bearer {SECRET}"
    assert model == "nvidia/nemotron-3.5-super-vl-120b-a12b"


def test_brain_resolvers_follow_the_environment(monkeypatch):
    from ultron.server import ultron_brain as brain

    monkeypatch.setenv("ULTRON_BRAIN_MODEL", "x/y")
    monkeypatch.setenv("OMNIROUTE_LOCAL_FALLBACK", "qwen3.5:4b")
    assert brain.brain_model() == "x/y"
    assert brain.local_model() == "qwen3.5:4b"
    monkeypatch.setenv("ULTRON_BRAIN_MODEL", "  ")
    assert brain.brain_model() == brain.BRAIN_MODEL  # blank falls back


def test_model_test_names_the_model_and_times_it(client, monkeypatch):
    monkeypatch.setattr(first_run, "check_key", lambda *a, **k: True)
    r = client.post(
        "/v1/settings/connection/test",
        json={"provider": "openrouter", "api_key": "sk-or-x",
              "model": "nvidia/nemotron-3.5-super-vl:free"},
    )
    body = r.json()
    assert body["ok"] is True
    assert body["model"] == "nvidia/nemotron-3.5-super-vl:free"
    assert isinstance(body["ms"], int)


def test_claude_test_probes_the_model_with_a_message(client, monkeypatch):
    seen = {}

    class R:
        is_success = True
        status_code = 200

    def fake_post(url, headers=None, json=None, timeout=None):
        seen.update(url=url, headers=headers, json=json)
        return R()

    monkeypatch.setattr(cr.httpx, "post", fake_post)
    r = client.post(
        "/v1/settings/connection/test",
        json={"provider": "claude", "api_key": "sk-ant-x",
              "model": "claude-haiku-5-5"},
    )
    assert r.json()["ok"] is True
    assert seen["url"].endswith("/messages")
    assert seen["json"]["model"] == "claude-haiku-5-5"
    assert seen["json"]["max_tokens"] == 1
    assert seen["headers"]["x-api-key"] == "sk-ant-x"


# -- the brain chain (1.3.0) ----------------------------------------------


def test_state_shows_the_migrated_chain_when_none_is_stored(client):
    first_run.write_keys(
        {"ULTRON_PROVIDER": "openrouter",
         "ULTRON_BRAIN_MODEL": "nvidia/nemotron-3.5-super-vl:free",
         "OMNIROUTE_LOCAL_FALLBACK": "qwen3.5:4b",
         "OPENROUTER_API_KEY": SECRET}
    )
    body = client.get("/v1/settings/connection").json()
    brains = body["brains"]
    assert [b["provider"] for b in brains] == ["openrouter", "local"]
    assert brains[0]["model"] == "nvidia/nemotron-3.5-super-vl:free"
    assert brains[0]["enabled"] is True and brains[1]["enabled"] is True
    assert brains[0]["key_set"] is True  # the provider's key, shown masked
    assert brains[0]["key_masked"] == "...CRET"
    assert SECRET not in str(brains)
    assert body["vision"] == {"provider": "", "model": ""}


def test_brains_save_roundtrip_and_legacy_keys_follow(client):
    r = client.post(
        "/v1/settings/connection",
        json={"brains": [
            {"provider": "nvidia",
             "model": "nvidia/nemotron-3.5-super-vl-120b-a12b", "enabled": True},
            {"provider": "local", "model": "qwen3.5:4b", "enabled": False},
            {"provider": "openrouter",
             "model": "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",
             "enabled": True},
        ]},
    )
    assert r.status_code == 200
    saved = first_run.read_keys()
    import json as _json

    slots = _json.loads(saved["ULTRON_BRAINS"])
    assert [s["provider"] for s in slots] == ["nvidia", "local", "openrouter"]
    assert slots[1]["enabled"] is False
    # The legacy single-brain keys follow the chain's first slots, so the
    # parts of the app that still read them see the same setup.
    assert saved["ULTRON_PROVIDER"] == "nvidia"
    assert saved["ULTRON_BRAIN_MODEL"] == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    assert saved["OMNIROUTE_LOCAL_FALLBACK"] == "qwen3.5:4b"
    body = client.get("/v1/settings/connection").json()
    assert [b["provider"] for b in body["brains"]] == [
        "nvidia", "local", "openrouter",
    ]


def test_brains_save_rejects_too_many_and_unknown_providers(client):
    r = client.post(
        "/v1/settings/connection",
        json={"brains": [
            {"provider": "nvidia", "model": "m", "enabled": True},
        ] * 6},
    )
    assert r.status_code == 422
    r = client.post(
        "/v1/settings/connection",
        json={"brains": [{"provider": "bogus", "model": "m", "enabled": True}]},
    )
    assert r.status_code == 422


def test_local_brain_test_checks_ollama_and_the_model(client, monkeypatch):
    monkeypatch.setattr(
        first_run,
        "ollama_list",
        lambda url=None: [
            first_run.LocalModel("qwen3.5:4b", 4.0, True),
            first_run.LocalModel("llama3.2:3b", 2.0, False),
        ],
    )
    r = client.post(
        "/v1/settings/connection/test",
        json={"provider": "local", "model": "qwen3.5:4b"},
    )
    body = r.json()
    assert body["ok"] is True and body["model"] == "qwen3.5:4b"
    r = client.post(
        "/v1/settings/connection/test",
        json={"provider": "local", "model": "not-pulled:1b"},
    )
    assert r.json()["ok"] is False
    monkeypatch.setattr(first_run, "ollama_list", lambda url=None: None)
    r = client.post(
        "/v1/settings/connection/test",
        json={"provider": "local", "model": "qwen3.5:4b"},
    )
    assert r.json()["ok"] is False  # Ollama itself is not answering


# -- the vision model setting (1.3.0) --------------------------------------


def test_vision_setting_saves_and_loads(client):
    r = client.post(
        "/v1/settings/connection",
        json={"vision_provider": "nvidia",
              "vision_model": "nvidia/nemotron-3.5-super-vl-120b-a12b"},
    )
    assert r.status_code == 200
    saved = first_run.read_keys()
    assert saved["ULTRON_VISION_PROVIDER"] == "nvidia"
    assert saved["ULTRON_VISION_CLOUD_MODEL"] == (
        "nvidia/nemotron-3.5-super-vl-120b-a12b"
    )
    body = client.get("/v1/settings/connection").json()
    assert body["vision"] == {
        "provider": "nvidia",
        "model": "nvidia/nemotron-3.5-super-vl-120b-a12b",
    }
    r = client.post(
        "/v1/settings/connection",
        json={"vision_provider": "bogus", "vision_model": "m"},
    )
    assert r.status_code == 422


def test_vision_test_sends_a_real_picture(client, monkeypatch):
    seen = {}

    class R:
        is_success = True
        status_code = 200

    def fake_post(url, headers=None, json=None, timeout=None):
        seen.update(url=url, headers=headers, json=json)
        return R()

    monkeypatch.setattr(cr.httpx, "post", fake_post)
    r = client.post(
        "/v1/settings/connection/test",
        json={"provider": "nvidia", "api_key": SECRET,
              "model": "nvidia/nemotron-3.5-super-vl-120b-a12b",
              "vision": True},
    )
    assert r.json()["ok"] is True
    parts = seen["json"]["messages"][0]["content"]
    assert any(
        p.get("type") == "image_url"
        and p["image_url"]["url"].startswith("data:image/jpeg;base64,")
        for p in parts
    )  # the probe really carries the test picture

    class Refused:
        is_success = False
        status_code = 401

    monkeypatch.setattr(cr.httpx, "post", lambda *a, **k: Refused())
    r = client.post(
        "/v1/settings/connection/test",
        json={"provider": "nvidia", "api_key": SECRET,
              "model": "nvidia/nemotron-3.5-super-vl-120b-a12b",
              "vision": True},
    )
    assert r.json()["ok"] is False


def test_catalog_marks_which_models_see_images(client, monkeypatch):
    body = client.get(
        "/v1/settings/connection/models", params={"provider": "nvidia"}
    ).json()
    by_id = {m["id"]: m for m in body["models"]}
    assert by_id["nvidia/nemotron-3.5-super-vl-120b-a12b"]["vision"] is True
    assert by_id["nvidia/nemotron-3.5-lightning-30b-a3b"]["vision"] is False

    payload = {"data": [{
        "id": "acme/seer:free", "name": "Seer",
        "architecture": {"input_modalities": ["text", "image"]},
        "pricing": {"prompt": "0", "completion": "0"},
    }, {
        "id": "acme/blind:free", "name": "Blind",
        "architecture": {"input_modalities": ["text"]},
        "pricing": {"prompt": "0", "completion": "0"},
    }]}
    monkeypatch.setattr(cr, "_get_json", _fake_get_json(payload))
    monkeypatch.setattr(cr, "_or_cache", {"at": 0.0, "models": []})
    body = client.get(
        "/v1/settings/connection/models", params={"provider": "openrouter"}
    ).json()
    by_id = {m["id"]: m for m in body["models"]}
    assert by_id["acme/seer:free"]["vision"] is True
    assert by_id["acme/blind:free"]["vision"] is False
