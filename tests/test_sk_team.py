"""Contract tests. All model providers replaced, no user keys or network required."""

import asyncio
import json

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from ultron import owner_lock, sk_setup, slovak, ultron_voice
from ultron.server import team, ultron_brain


@pytest.fixture
def api(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENJARVIS_HOME", str(tmp_path))
    monkeypatch.delenv("ULTRON_SK_START", raising=False)
    monkeypatch.setattr(slovak, "PREF", tmp_path / "voice")
    monkeypatch.setattr(owner_lock, "KEY", tmp_path / "owner")
    monkeypatch.setattr(team, "_session_keys", {})
    monkeypatch.setattr(team, "_load_keys", lambda: {})
    monkeypatch.setattr(ultron_brain, "LOCAL_URL", "http://127.0.0.1:11434")
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    app = FastAPI()
    app.include_router(ultron_brain.ultron_router)
    return TestClient(app, base_url="http://localhost")


ROOT = "/v1/ultron/team/"


def job(n=3):
    return {
        "agents": [
            {"provider": "ollama", "model": f"model{i}", "role": f"role{i}"}
            for i in range(n)
        ],
        "task": "Spoločný návrh",
        "lang": "sk-SK",
    }


def test_security_and_configuration(api):
    assert (
        api.get(
            ROOT + "providers", headers={"Origin": "https://unrelated.example"}
        ).status_code
        == 403
    )
    assert api.post(ROOT + "key/openrouter", json={"key": "just-a-test"}).is_success
    r = api.get(ROOT + "providers")
    assert "just-a-test" not in r.text
    assert any(p["id"] == "openrouter" and p["temporary"] for p in r.json())
    assert team._endpoints(False)["openrouter"].key != "just-a-test"
    assert api.post(ROOT + "key/ollama", json={"key": "secret"}).status_code == 403
    assert (
        api.post(ROOT + "key/openrouter", json={"key": "test\ninvalid"}).status_code
        == 422
    )
    assert api.post(ROOT + "key/openrouter", json={"key": ""}).is_success
    assert api.post(ROOT + "run", json=job(1)).status_code == 422
    assert api.post(ROOT + "run", json=job(7)).status_code == 422
    fake = job()
    fake["agents"][0]["provider"] = "fake"
    assert api.post(ROOT + "run", json=fake).status_code == 422
    fake = job()
    fake["agents"][0]["model"] = "x:cloud"
    assert api.post(ROOT + "run", json={**fake, "local_only": True}).status_code == 400
    owner_lock.enable()
    assert api.get(ROOT + "providers").status_code == 403


def test_team_stream(api, monkeypatch):
    calls = []

    async def fake(client, endpoint, target, system, prompt, limit):
        assert "Slovak" in system
        data = json.loads(prompt)
        calls.append(data)
        return target.model + " výsledok"

    monkeypatch.setattr(team, "_complete", fake)
    response = api.post(ROOT + "run", json=job())
    assert response.status_code == 200
    events = [json.loads(line) for line in response.iter_lines()]
    assert len(calls) == 8
    assert [len(x["board"]) for x in calls] == [0, 1, 1, 1, 4, 4, 4, 7]
    assert all(
        {m["agent"] for m in x["board"] if m["stage"] == "work"} == {1, 2, 3}
        for x in calls[4:]
    )
    assert events[-1] == {"stage": "end", "contributors": 3, "failed": []}
    assert events[-2]["text"] == "model0 výsledok"


def test_recover(api, monkeypatch):
    async def mock(client, endpoint, target, system, prompt, limit):
        if target.model == "model1" or (target.model == "model0" and limit == 3200):
            raise ValueError("private secret")
        return "reply"

    monkeypatch.setattr(team, "_complete", mock)
    r = api.post(ROOT + "run", json=job())
    events = [json.loads(line) for line in r.iter_lines()]
    assert "private secret" not in r.text
    assert events[-2]["agent"] == 3
    assert events[-1]["failed"] == [1, 2]
    assert events[-1]["contributors"] == 2


def test_all_failed(api, monkeypatch):
    async def fail(*args):
        raise TimeoutError

    monkeypatch.setattr(team, "_complete", fail)
    r = api.post(ROOT + "run", json=job())
    assert json.loads(r.text.splitlines()[-1])["error"] == "all_failed"
    assert api.post(
        ROOT + "check", json={"provider": "ollama", "model": "test"}
    ).json() == {"ok": False, "error": "timeout"}


def test_parallel_and_cancel():
    async def case():
        started = set()
        cancelled = set()

        async def handler(req):
            data = json.loads(req.content)
            if data["max_tokens"] == 900:
                return httpx.Response(
                    200, json={"choices": [{"message": {"content": "plan"}}]}
                )
            started.add(data["model"])
            try:
                await asyncio.sleep(10)
            finally:
                cancelled.add(data["model"])

        body = team.Job(**job())
        for a in body.agents:
            a.provider = "openrouter"
        ep = team.Endpoint("https://example.invalid/v1", "test", "", True)
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:

            async def consume():
                async for _ in team.collaborate(body, [ep] * 3, client):
                    pass

            task = asyncio.create_task(consume())
            for _ in range(100):
                await asyncio.sleep(0.005)
                if len(started) == 3:
                    break
            task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await task
            assert len(started) == 3 and started == cancelled

    asyncio.run(case())


def test_preferences(api, monkeypatch):
    from ultron import ultron_desktop

    monkeypatch.setenv("ULTRON_DESKTOP_STT", "base.en")
    monkeypatch.setenv("ULTRON_STT_LANGUAGE", "pt")
    path = "/v1/ultron/slovak"
    assert api.post(path, json={"voice": "lukas"}).is_success
    assert api.get(path).json()["voice"] == "lukas"
    assert ultron_desktop._stt_language() == "sk"
    assert "Slovak" in ultron_desktop.Brain.system_prompt()
    assert slovak.stt_model() == "small"
    assert api.post(path, json={"voice": "fake"}).status_code == 422
    assert api.post(path, json={"voice": ""}).is_success
    assert ultron_desktop._stt_language() == "pt"
    assert slovak.stt_model() == "base.en"


def test_voice_fallback(monkeypatch):
    def fail(text, voice):
        assert voice == "sk-SK-ViktoriaNeural"
        raise OSError

    monkeypatch.setattr(ultron_voice, "synth", fail)
    monkeypatch.setattr(slovak, "offline", lambda text: ("local", text))
    assert slovak.speak("Ahoj", "viktoria") == ("local", "Ahoj")


def test_offline_voice(api):
    pytest.importorskip("espeakng_loader")
    pytest.importorskip("soundfile")
    r = api.post(
        "/v1/ultron/speak",
        json={"text": "Ahoj, som Ultron.", "slovak_voice": "offline"},
    )
    assert r.content[:4] == b"RIFF" and len(r.content) > 8000


def test_cmd_preset(api, monkeypatch):
    answers = iter(["1", "", "1", "1", "Analytik", "1", "1"])
    monkeypatch.setattr("builtins.input", lambda _: next(answers))
    sk_setup.create_team()
    agents = api.get(ROOT + "preset").json()
    assert len(agents) == 2 and agents[1]["role"] == "Analytik"
    assert set(agents[0]) == {"role", "provider", "model"}


def test_primary_keeps_other_cloud_slots(api, monkeypatch):
    from ultron import first_run

    slots = [
        {"provider": "openai", "model": "one", "enabled": True},
        {"provider": "local", "model": "two", "enabled": True},
    ]
    first_run.write_keys({"ULTRON_BRAINS": json.dumps(slots)})
    target = team.Target(provider="gemini", model="three")
    monkeypatch.setattr(sk_setup, "choose_model", lambda: target)
    sk_setup.primary()
    saved = first_run.read_keys()
    assert json.loads(saved["ULTRON_BRAINS"]) == [
        {"provider": "gemini", "model": "three", "enabled": True}, *slots
    ]


def test_team_uses_edition_default_for_nvidia(api):
    from ultron.server.connection_routes import recommended_model

    assert team._endpoints(False)["nvidia"].default == recommended_model("nvidia")
