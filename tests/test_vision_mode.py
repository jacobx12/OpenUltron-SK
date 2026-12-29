import base64

import httpx
import pytest

from ultron.server import ultron_brain, vision_mode

JPEG = "data:image/jpeg;base64," + base64.b64encode(b"\xff\xd8\xff\xe0fake").decode()


def test_only_jpeg_frames_and_camera_text_is_marked_untrusted():
    assert vision_mode.jpeg_b64(JPEG).startswith("/9j/")
    with pytest.raises(ValueError):
        vision_mode.jpeg_b64(base64.b64encode(b"<svg>").decode())
    msgs = [{"role": "user", "content": "how many calories?"}]
    out = vision_mode.with_view(msgs, "an apple, about 95 kcal")
    assert "UNTRUSTED DATA from the camera" in out[0]["content"]
    assert "95 kcal" in out[0]["content"]
    assert msgs[0]["content"] == "how many calories?"  # caller's list untouched


def test_reply_stream_looks_first_then_brain_sees_the_view(monkeypatch):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    seen = {}
    monkeypatch.setattr(vision_mode, "look", lambda img, q: f"saw for: {q}")

    def fake_events(conv, messages):
        seen["last"] = messages[-1]["content"]
        yield "It is an apple."

    monkeypatch.setattr(ultron_brain, "reply_events", fake_events)
    app = FastAPI()
    app.include_router(ultron_brain.ultron_router)
    r = TestClient(app, base_url="http://127.0.0.1").post(
        "/v1/ultron/reply/stream",
        json={
            "messages": [{"role": "user", "content": "what is this?"}],
            "image": JPEG,
        },
    )
    assert r.status_code == 200 and "It is an apple." in r.text
    assert "saw for: what is this?" in seen["last"]


def test_a_question_while_pilot_is_on_is_answered_from_the_camera(monkeypatch):
    """Issue #250: Pilot on, "what am I holding?" answered "I'm already driving"."""
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from ultron.server import assistant_tools, pilot_mode

    ran, seen = [], {}
    monkeypatch.setattr(vision_mode, "look", lambda img, q: "a phone in a hand")
    monkeypatch.setattr(pilot_mode, "active", lambda: True)
    monkeypatch.setattr(ultron_brain, "desktop_control_enabled", lambda: True)
    monkeypatch.setattr(pilot_mode, "run", lambda c, s: ran.append(s))
    monkeypatch.setattr(ultron_brain, "_prefetch", lambda *a, **k: None)
    monkeypatch.setattr(assistant_tools, "memory_facts", lambda: [])
    monkeypatch.setattr(ultron_brain, "_instant", lambda *a, **k: None)

    def chat_stream(convo, *_a, **_k):
        seen["convo"] = list(convo)
        yield "You're holding a phone."
        return {"content": "You're holding a phone."}

    monkeypatch.setattr(ultron_brain, "_chat_stream", chat_stream)
    app = FastAPI()
    app.include_router(ultron_brain.ultron_router)
    r = TestClient(app, base_url="http://127.0.0.1").post(
        "/v1/ultron/reply/stream",
        json={
            "messages": [{"role": "user", "content": "what am I holding?"}],
            "image": JPEG,
        },
    )
    assert r.status_code == 200, r.text
    assert r.text.strip() == "You're holding a phone."  # not "I'm already driving"
    assert ran == []  # Pilot never took the question
    assert any("a phone in a hand" in str(m.get("content")) for m in seen["convo"])


def test_voice_commands_switch_vision_mode():
    assert (
        ultron_brain._instant("v", "vision mode")
        == "Vision mode on. Show me anything and ask."
    )
    assert ultron_brain._VISION["on"] is True
    assert ultron_brain._instant("v", "exit vision mode") == "Vision mode off."
    assert ultron_brain._VISION["on"] is False
    assert ultron_brain._instant("v", "what is vision mode good for") is None


def test_pc_commands_skip_the_camera():
    for said in (
        "Click on Open Ultron",
        "can you open GitHub com",
        "search flights to Goa",
    ):
        assert vision_mode.is_command(said), said
    for said in (
        "What am I holding?",
        "search the price of this",
        "open this link I'm holding",
    ):
        assert not vision_mode.is_command(said), said


def test_hud_reports_the_floating_window():
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    app = FastAPI()
    app.include_router(ultron_brain.ultron_router)
    c = TestClient(app, base_url="http://127.0.0.1")
    assert c.post("/v1/ultron/vision?on=true&mini=true").json() == {
        "on": True,
        "mini": True,
    }
    assert c.post("/v1/ultron/vision?on=false&mini=true").json() == {
        "on": False,
        "mini": False,
    }


def test_a_failed_vision_model_is_skipped_for_a_while(monkeypatch):
    import httpx

    from ultron.server import cloud_router

    tried = []

    class Local:
        def raise_for_status(self):
            pass

        def json(self):
            return {"message": {"content": "an apple"}}

    def post(url, **kw):
        if "/api/chat" in url:
            return Local()
        tried.append(kw["json"]["model"])
        raise httpx.ReadTimeout("slow")

    monkeypatch.setattr(vision_mode, "CLOUD", [("https://x", "K", "m1")])
    monkeypatch.setattr(cloud_router, "_load_keys", lambda: {"K": "k"})
    monkeypatch.setattr(vision_mode.httpx, "post", post)
    vision_mode._DOWN.clear()
    assert vision_mode.look(JPEG, "what?") == "an apple"
    assert vision_mode.look(JPEG, "what?") == "an apple"
    assert tried == ["m1"]  # the second look went straight to the local model


# -- the configured vision model (1.3.0) ------------------------------------
# Settings → AI and connection can name a vision provider + model (the key
# is that provider's own). look() tries it before the built-in list; the
# classic Pilot points through this same look() (desktop_control._locate),
# so the Pilot and screen reading use the pick too. Unset = the old order.


class _VisionReply:
    def __init__(self, content):
        self._content = content

    def raise_for_status(self):
        pass

    def json(self):
        return {"choices": [{"message": {"content": self._content}}]}


def _recording_post(monkeypatch, answers):
    """answers: model -> reply text, or an Exception to raise. Returns the
    list of (url, model) the look asked, in order."""
    from ultron.server import cloud_router

    asked = []

    def post(url, **kw):
        model = kw["json"]["model"]
        asked.append((url, model))
        outcome = answers[model]
        if isinstance(outcome, Exception):
            raise outcome
        return _VisionReply(outcome)

    monkeypatch.setattr(cloud_router, "_load_keys", lambda: {"NVIDIA_API_KEY": "k"})
    monkeypatch.setattr(vision_mode.httpx, "post", post)
    vision_mode._DOWN.clear()
    return asked


def test_configured_vision_is_asked_first(monkeypatch):
    monkeypatch.setenv("ULTRON_VISION_PROVIDER", "nvidia")
    monkeypatch.setenv("ULTRON_VISION_CLOUD_MODEL", "my-vision-pick")
    asked = _recording_post(
        monkeypatch,
        {"my-vision-pick": "the configured model saw it",
         vision_mode.CLOUD[0][2]: "the built-in saw it"},
    )
    assert vision_mode.look(JPEG, "what?") == "the configured model saw it"
    assert asked[0][1] == "my-vision-pick"
    assert "integrate.api.nvidia.com" in asked[0][0]  # the provider's own base


def test_unset_vision_keeps_the_built_in_order(monkeypatch):
    monkeypatch.delenv("ULTRON_VISION_PROVIDER", raising=False)
    monkeypatch.delenv("ULTRON_VISION_CLOUD_MODEL", raising=False)
    asked = _recording_post(
        monkeypatch, {vision_mode.CLOUD[0][2]: "the built-in saw it"}
    )
    assert vision_mode.look(JPEG, "what?") == "the built-in saw it"
    assert asked[0][1] == vision_mode.CLOUD[0][2]  # exactly the old first try


def test_a_failing_configured_vision_falls_through_to_the_built_ins(monkeypatch):
    monkeypatch.setenv("ULTRON_VISION_PROVIDER", "nvidia")
    monkeypatch.setenv("ULTRON_VISION_CLOUD_MODEL", "my-vision-pick")
    asked = _recording_post(
        monkeypatch,
        {"my-vision-pick": httpx.ReadTimeout("slow"),
         vision_mode.CLOUD[0][2]: "the built-in saw it"},
    )
    assert vision_mode.look(JPEG, "what?") == "the built-in saw it"
    assert [m for _u, m in asked][:2] == [
        "my-vision-pick", vision_mode.CLOUD[0][2],
    ]


def test_configured_vision_needs_a_known_provider_and_a_model(monkeypatch):
    monkeypatch.delenv("ULTRON_VISION_PROVIDER", raising=False)
    monkeypatch.delenv("ULTRON_VISION_CLOUD_MODEL", raising=False)
    assert vision_mode.configured_vision() is None
    monkeypatch.setenv("ULTRON_VISION_PROVIDER", "bogus")
    monkeypatch.setenv("ULTRON_VISION_CLOUD_MODEL", "m")
    assert vision_mode.configured_vision() is None
    monkeypatch.setenv("ULTRON_VISION_PROVIDER", "nvidia")
    monkeypatch.setenv("ULTRON_VISION_CLOUD_MODEL", "  ")
    assert vision_mode.configured_vision() is None
    monkeypatch.setenv("ULTRON_VISION_CLOUD_MODEL", "some/model")
    base, key_name, model = vision_mode.configured_vision()
    assert (key_name, model) == ("NVIDIA_API_KEY", "some/model")
    assert base == "https://integrate.api.nvidia.com/v1"
