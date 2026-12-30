"""Per-brain instructions ("Vlastné pokyny"): each brain in the chain may
carry the user's own words, stored in the slot's "instructions" field in
ULTRON_BRAINS. When that brain is asked, its instructions lead the
messages as a system message; a brain without instructions is asked
exactly as before the field existed, one brain's instructions never
reach another brain, and a chain stored before the field existed loads
and behaves unchanged."""

from __future__ import annotations

import json

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from ultron import first_run
from ultron.server import connection_routes as cr
from ultron.server import ultron_brain as ub

ULTRA_WORDS = "Odpovedaj informáciami, nie odkazmi."
SECOND_WORDS = "Buď stručný."


def _chain(monkeypatch, slots):
    monkeypatch.setenv("ULTRON_BRAINS", json.dumps(slots))
    monkeypatch.delenv("ULTRON_REPLY_LANGUAGE", raising=False)


def _msg(text):
    return {"role": "assistant", "content": text, "tool_calls": None}


def _capturing_cloud(monkeypatch, behaviour):
    """behaviour: provider -> message dict, or an Exception to raise.
    Returns {provider: messages it was asked with}."""
    seen = {}

    def attempt(messages, tools, provider, ask):
        seen[provider] = messages
        outcome = behaviour[provider]
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    monkeypatch.setattr(ub, "_cloud_attempt", attempt)
    return seen


# -- parsing / storage shape -------------------------------------------------


def test_parse_chain_keeps_written_instructions():
    raw = json.dumps(
        [
            {
                "provider": "nvidia",
                "model": "m1",
                "enabled": True,
                "instructions": ULTRA_WORDS,
            }
        ]
    )
    slots = ub.parse_chain(raw)
    assert slots[0]["instructions"] == ULTRA_WORDS


def test_parse_chain_of_an_old_chain_has_no_instructions_key():
    # A chain stored before the field existed parses to exactly the slots
    # it always did — nothing appears, nothing changes.
    raw = json.dumps([{"provider": "nvidia", "model": "m1", "enabled": True}])
    slots = ub.parse_chain(raw)
    assert slots == [{"provider": "nvidia", "model": "m1", "enabled": True}]


def test_parse_chain_drops_empty_or_junk_instructions():
    raw = json.dumps(
        [
            {"provider": "nvidia", "model": "m1", "enabled": True,
             "instructions": "   "},
            {"provider": "openrouter", "model": "m2", "enabled": True,
             "instructions": 42},
        ]
    )
    slots = ub.parse_chain(raw)
    assert all("instructions" not in s for s in slots)


def test_slot_messages_lead_with_the_instructions_and_never_mutate():
    base = [
        {"role": "system", "content": "general"},
        {"role": "user", "content": "hi"},
    ]
    out = ub._slot_messages(base, {"instructions": ULTRA_WORDS})
    assert out[0] == {"role": "system", "content": ULTRA_WORDS}
    assert out[1:] == base
    assert len(base) == 2  # the shared list is untouched
    assert ub._slot_messages(base, {}) is base
    assert ub._slot_messages(base, {"instructions": "  "}) is base


# -- the non-streamed chain ---------------------------------------------------


def test_each_brain_is_asked_with_its_own_instructions(monkeypatch):
    _chain(
        monkeypatch,
        [
            {"provider": "nvidia", "model": "m1", "enabled": True,
             "instructions": ULTRA_WORDS},
            {"provider": "openrouter", "model": "m2", "enabled": True,
             "instructions": SECOND_WORDS},
            {"provider": "local", "model": "qwen3.5:4b", "enabled": True},
        ],
    )
    seen = _capturing_cloud(
        monkeypatch,
        {
            "nvidia": httpx.ConnectError("down"),
            "openrouter": _msg("Answer from the second brain."),
        },
    )
    local_seen = []
    monkeypatch.setattr(
        ub, "_local", lambda messages, model=None: local_seen.append(messages)
    )
    asked = [{"role": "user", "content": "najnovšie správy"}]
    out = ub._chat(asked, False)
    assert out["content"] == "Answer from the second brain."
    # The first brain got ITS instructions first, and only its own.
    assert seen["nvidia"][0] == {"role": "system", "content": ULTRA_WORDS}
    assert seen["nvidia"][1:] == asked
    # The second brain got its own — never the first brain's.
    assert seen["openrouter"][0] == {"role": "system", "content": SECOND_WORDS}
    assert all(ULTRA_WORDS not in str(m) for m in seen["openrouter"])
    # The caller's list was never mutated along the way.
    assert asked == [{"role": "user", "content": "najnovšie správy"}]
    assert local_seen == []  # the second brain answered; local never needed


def test_a_local_brains_instructions_reach_the_local_call(monkeypatch):
    _chain(
        monkeypatch,
        [
            {"provider": "nvidia", "model": "m1", "enabled": True},
            {"provider": "local", "model": "qwen3.5:4b", "enabled": True,
             "instructions": "Odpovedaj len po slovensky."},
        ],
    )
    _capturing_cloud(monkeypatch, {"nvidia": httpx.ConnectError("down")})
    local_seen = []

    def local(messages, model=None):
        local_seen.append(messages)
        return _msg("lokálna odpoveď")

    monkeypatch.setattr(ub, "_local", local)
    out = ub._chat([{"role": "user", "content": "hi"}], False)
    assert out["content"] == "lokálna odpoveď"
    assert local_seen[0][0] == {
        "role": "system",
        "content": "Odpovedaj len po slovensky.",
    }


def test_a_brain_without_instructions_is_asked_as_before(monkeypatch):
    _chain(
        monkeypatch,
        [{"provider": "nvidia", "model": "m1", "enabled": True}],
    )
    seen = _capturing_cloud(monkeypatch, {"nvidia": _msg("plain")})
    asked = [{"role": "user", "content": "hi"}]
    ub._chat(asked, False)
    assert seen["nvidia"] is asked  # literally the same messages, untouched


# -- the streamed chain --------------------------------------------------------


def test_streamed_brain_gets_its_instructions(monkeypatch):
    _chain(
        monkeypatch,
        [
            {"provider": "nvidia", "model": "m1", "enabled": True,
             "instructions": ULTRA_WORDS},
        ],
    )
    seen = {}

    def route(messages, own_browser, model, effort, waits, local_down, spare,
              provider, chain, chain_last=True):
        seen["messages"] = messages
        yield "Ahoj"
        return _msg("Ahoj")

    monkeypatch.setattr(ub, "_stream_route", route)
    monkeypatch.setattr(
        ub, "_local_stream", lambda messages, model=None: iter(())
    )
    out = list(ub._chat_stream([{"role": "user", "content": "hi"}]))
    assert out == ["Ahoj"]
    assert seen["messages"][0] == {"role": "system", "content": ULTRA_WORDS}


# -- the settings API round-trip ------------------------------------------------


@pytest.fixture()
def home(tmp_path, monkeypatch):
    import os

    saved_env = dict(os.environ)
    monkeypatch.setenv("OPENJARVIS_HOME", str(tmp_path))
    monkeypatch.setattr(first_run, "ollama_list", lambda url=None: None)
    yield tmp_path
    os.environ.clear()
    os.environ.update(saved_env)


@pytest.fixture()
def client(home):
    app = FastAPI()
    app.include_router(cr.router)
    return TestClient(app)


def test_instructions_save_and_read_back(client):
    r = client.post(
        "/v1/settings/connection",
        json={"brains": [
            {"provider": "nvidia", "model": "ultra", "enabled": True,
             "instructions": ULTRA_WORDS},
            {"provider": "local", "model": "qwen3.5:4b", "enabled": True},
        ]},
    )
    assert r.status_code == 200
    stored = json.loads(first_run.read_keys()["ULTRON_BRAINS"])
    assert stored[0]["instructions"] == ULTRA_WORDS
    # The slot saved without instructions keeps the old JSON shape.
    assert "instructions" not in stored[1]
    body = client.get("/v1/settings/connection").json()
    assert body["brains"][0]["instructions"] == ULTRA_WORDS
    assert body["brains"][1]["instructions"] == ""


def test_instructions_survive_a_legacy_palette_pick(client):
    client.post(
        "/v1/settings/connection",
        json={"brains": [
            {"provider": "nvidia", "model": "ultra", "enabled": True,
             "instructions": ULTRA_WORDS},
            {"provider": "local", "model": "qwen3.5:4b", "enabled": True},
        ]},
    )
    # A legacy-shaped save (the model palette's "set as default") folds
    # into the chain; the brain's instructions must not be folded away.
    r = client.post(
        "/v1/settings/connection",
        json={"provider": "nvidia", "brain_model": "ultra"},
    )
    assert r.status_code == 200
    body = client.get("/v1/settings/connection").json()
    assert body["brains"][0]["instructions"] == ULTRA_WORDS
