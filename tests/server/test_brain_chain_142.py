"""PC 1.4.2: the chain's hard rules made provable.

- A local slot is ALWAYS tried last: even stored in the middle of the
  chain, it answers only after every cloud slot really failed.
- Every reply leaves a visible attempt record (machine_stats /
  brain_attempts): each slot tried with its outcome — answered, an error
  with a readable reason (HTTP status, a timeout), an empty answer, or
  skipped with the reason (no key) — and which brain finally answered.
- Cloud-only mode (local slot off/removed + a cloud vision model set):
  no path calls Ollama — not the brain, not the Pilot's local fallback
  through _local_stream, not vision, not the launcher's startup check.
"""

from __future__ import annotations

import json

import httpx
import pytest

from ultron import first_run, launcher
from ultron.server import ultron_brain as ub
from ultron.server import vision_mode

MSGS = [{"role": "user", "content": "hi"}]


def _chain(monkeypatch, slots):
    monkeypatch.setenv("ULTRON_BRAINS", json.dumps(slots))
    monkeypatch.delenv("ULTRON_REPLY_LANGUAGE", raising=False)


def _msg(text):
    return {"role": "assistant", "content": text, "tool_calls": None}


def _cloud_fake(monkeypatch, behaviour):
    calls = []

    def attempt(messages, tools, provider, ask):
        calls.append(provider)
        outcome = behaviour[provider]
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    monkeypatch.setattr(ub, "_cloud_attempt", attempt)
    return calls


def _local_fake(monkeypatch, outcome):
    calls = []

    def local(messages, model=None):
        calls.append(model)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    monkeypatch.setattr(ub, "_local", local)
    return calls


# -- A. local always last ---------------------------------------------------


def test_local_stored_in_the_middle_is_tried_last(monkeypatch):
    _chain(
        monkeypatch,
        [
            {"provider": "local", "model": "qwen3.5:4b", "enabled": True},
            {"provider": "nvidia", "model": "m1", "enabled": True},
            {"provider": "openrouter", "model": "m2", "enabled": True},
        ],
    )
    assert [s["provider"] for s in ub._enabled_brains()] == [
        "nvidia",
        "openrouter",
        "local",
    ]
    calls = _cloud_fake(
        monkeypatch,
        {
            "nvidia": httpx.ConnectError("down"),
            "openrouter": _msg("Cloud answer."),
        },
    )
    local_calls = _local_fake(monkeypatch, _msg("local"))
    out = ub._chat(MSGS, False)
    assert out["content"] == "Cloud answer."
    assert calls == ["nvidia", "openrouter"]
    assert local_calls == []  # a cloud answered: the local slot never runs


def test_local_answers_only_after_every_cloud_failed(monkeypatch):
    _chain(
        monkeypatch,
        [
            {"provider": "local", "model": "qwen3.5:4b", "enabled": True},
            {"provider": "nvidia", "model": "m1", "enabled": True},
        ],
    )
    _cloud_fake(monkeypatch, {"nvidia": httpx.ConnectError("down")})
    local_calls = _local_fake(monkeypatch, _msg("Local, last."))
    out = ub._chat(MSGS, False)
    assert out["content"] == "Local, last."
    assert local_calls == ["qwen3.5:4b"]


# -- B. the attempt record ----------------------------------------------------


def _status_error(status):
    req = httpx.Request("POST", "https://x.example/v1/chat/completions")
    return httpx.HTTPStatusError(
        f"error {status}", request=req, response=httpx.Response(status, request=req)
    )


def test_attempts_record_http_timeout_empty_and_the_winner(monkeypatch):
    _chain(
        monkeypatch,
        [
            {"provider": "nvidia", "model": "super-vl", "enabled": True},
            {"provider": "openrouter", "model": "m2", "enabled": True},
            {"provider": "gemini", "model": "m3", "enabled": True},
            {"provider": "local", "model": "qwen3.5:4b", "enabled": True},
        ],
    )
    _cloud_fake(
        monkeypatch,
        {
            "nvidia": _status_error(500),
            "openrouter": httpx.ReadTimeout("slow"),
            "gemini": ub._EmptyAnswer("m3"),
        },
    )
    _local_fake(monkeypatch, _msg("Local answer."))
    out = ub._chat(MSGS, False)
    assert out["content"] == "Local answer."
    record = ub.brain_attempts()
    assert record["answered_by"].startswith("Lokálne")
    got = [(a["result"], a["detail"]) for a in record["attempts"]]
    assert got[0] == ("error", "HTTP 500")
    assert got[1][0] == "error" and got[1][1].startswith("timeout")
    assert got[2] == ("empty", "")
    assert got[3] == ("answered", "")
    # …and the record rides along in what the System panel reads.
    assert ub.machine_stats(0)["brain_attempts"] == record


def test_a_keyless_slot_is_skipped_not_called_and_the_record_says_why(monkeypatch):
    _chain(
        monkeypatch,
        [
            {"provider": "gemini", "model": "g1", "enabled": True},
            {"provider": "openrouter", "model": "m2", "enabled": True},
        ],
    )
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setenv("OPENROUTER_API_KEY", "k")
    monkeypatch.setattr(
        "ultron.server.cloud_router._load_keys", lambda: {"OPENROUTER_API_KEY": "k"}
    )
    posted = []

    class Reply:
        def raise_for_status(self):
            pass

        def json(self):
            return {"choices": [{"message": {"content": "Cloud answer."}}], "model": "m2"}

    def post(url, **kw):
        posted.append(url)
        return Reply()

    monkeypatch.setattr(ub.httpx, "post", post)
    out = ub._chat(MSGS, False)
    assert out["content"] == "Cloud answer."
    assert posted and all("generativelanguage" not in u for u in posted)
    record = ub.brain_attempts()
    assert record["attempts"][0]["result"] == "skipped"
    assert record["attempts"][0]["detail"] == "chýba kľúč"
    assert record["attempts"][1]["result"] == "answered"
    assert "OpenRouter" in record["answered_by"]


def test_streaming_attempts_are_recorded_too(monkeypatch):
    _chain(
        monkeypatch,
        [
            {"provider": "nvidia", "model": "m1", "enabled": True},
            {"provider": "openrouter", "model": "m2", "enabled": True},
        ],
    )

    def route(messages, own_browser, model, effort, waits, local_down, spare,
              provider, chain, chain_last=True):
        if provider == "nvidia":
            raise httpx.ConnectError("down")
            yield  # pragma: no cover
        yield "Ahoj"
        return {"role": "assistant", "content": "Ahoj", "tool_calls": None}

    def local(messages, model=None):
        yield "local"
        return _msg("local")

    monkeypatch.setattr(ub, "_stream_route", route)
    monkeypatch.setattr(ub, "_local_stream", local)
    assert list(ub._chat_stream(MSGS)) == ["Ahoj"]
    record = ub.brain_attempts()
    assert [a["result"] for a in record["attempts"]] == ["error", "answered"]
    assert "OpenRouter" in record["answered_by"]


# -- C. cloud-only: no Ollama anywhere ---------------------------------------

CLOUD_ONLY_CHAIN = [{"provider": "nvidia", "model": "m1", "enabled": True}]


def _cloud_only(monkeypatch):
    _chain(monkeypatch, CLOUD_ONLY_CHAIN)
    monkeypatch.setenv("ULTRON_VISION_PROVIDER", "nvidia")
    monkeypatch.setenv("ULTRON_VISION_CLOUD_MODEL", "vision-model")
    assert ub.cloud_only_mode()


def test_cloud_only_local_paths_refuse_without_calling_ollama(monkeypatch):
    _cloud_only(monkeypatch)
    called = []

    def post(url, **kw):
        called.append(url)
        raise AssertionError("Ollama must not be called in cloud-only mode")

    monkeypatch.setattr(ub.httpx, "post", post)
    with pytest.raises(ub._NoBrain):
        ub._local(MSGS)
    with pytest.raises(ub._NoBrain):
        list(ub._local_stream(MSGS))  # the Pilot's local fallback path
    assert called == []


def test_cloud_only_brain_answers_from_the_cloud(monkeypatch):
    _cloud_only(monkeypatch)
    monkeypatch.setenv("NVIDIA_API_KEY", "k")
    monkeypatch.setattr("ultron.server.cloud_router._load_keys", lambda: {})
    posted = []

    class Reply:
        def raise_for_status(self):
            pass

        def json(self):
            return {"choices": [{"message": {"content": "Cloud only."}}], "model": "m1"}

    def post(url, **kw):
        posted.append(url)
        assert "11434" not in url
        return Reply()

    monkeypatch.setattr(ub.httpx, "post", post)
    out = ub._chat(MSGS, False)
    assert out["content"] == "Cloud only."
    assert posted and all("11434" not in u for u in posted)


def test_cloud_only_vision_uses_the_cloud_model_and_never_ollama(monkeypatch):
    _cloud_only(monkeypatch)
    monkeypatch.setattr(
        "ultron.server.cloud_router._load_keys", lambda: {"NVIDIA_API_KEY": "k"}
    )
    posted = []

    class Reply:
        def raise_for_status(self):
            pass

        def json(self):
            return {"choices": [{"message": {"content": "a red mug"}}]}

    def post(url, **kw):
        posted.append(url)
        assert "11434" not in url
        return Reply()

    monkeypatch.setattr(vision_mode.httpx, "post", post)
    vision_mode._DOWN.clear()
    jpeg = "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////"
    assert vision_mode.look(jpeg, "what?") == "a red mug"
    assert posted and "integrate.api.nvidia.com" in posted[0]


def test_vision_without_a_local_slot_and_no_cloud_vision_says_so(monkeypatch):
    # Local slot removed, no cloud vision picked: an honest sentence, not
    # a silent Ollama attempt.
    _chain(monkeypatch, CLOUD_ONLY_CHAIN)
    monkeypatch.delenv("ULTRON_VISION_PROVIDER", raising=False)
    monkeypatch.delenv("ULTRON_VISION_CLOUD_MODEL", raising=False)
    assert not ub.local_slot_enabled()
    monkeypatch.setattr(
        "ultron.server.cloud_router._load_keys", lambda: {}
    )
    called = []

    def post(url, **kw):
        called.append(url)
        raise AssertionError("no vision call expected at all")

    monkeypatch.setattr(vision_mode.httpx, "post", post)
    jpeg = "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////"
    out = vision_mode.look(jpeg, "what?")
    assert out == vision_mode.NO_LOCAL_VISION_TEXT
    assert called == []


def test_launcher_cloud_only_reports_neutral_and_never_probes_ollama(monkeypatch):
    keys = {
        "ULTRON_BRAINS": json.dumps(
            [
                {"provider": "nvidia", "model": "m1", "enabled": True},
                {"provider": "local", "model": "q", "enabled": False},
            ]
        ),
        "ULTRON_VISION_PROVIDER": "nvidia",
        "ULTRON_VISION_CLOUD_MODEL": "vision-model",
    }
    assert first_run.cloud_only(keys)
    monkeypatch.setattr(
        first_run, "ollama_models", lambda url=None: (_ for _ in ()).throw(
            AssertionError("Ollama probed in cloud-only mode")
        )
    )
    checks = launcher.check_local(keys)
    assert len(checks) == 1 and checks[0].ok
    assert "vypnutý" in checks[0].text
    # Outside cloud-only the old warning stands.
    monkeypatch.setattr(first_run, "ollama_models", lambda url=None: None)
    checks = launcher.check_local({})
    assert checks and not checks[0].ok
