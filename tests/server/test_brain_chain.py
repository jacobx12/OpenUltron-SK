"""The brain chain (PC 1.3.0): brains are tried in order, a switched-off
brain is skipped, a local brain that is off or absent is never called, an
empty answer hands over to the next brain, and when every switched-on
brain fails the user is told so honestly — in Slovak when Slovak is on.
The pre-1.3.0 setup (one provider + the Ollama fallback) migrates to
slot 1 + slot 2 without losing anything."""

from __future__ import annotations

import json

import httpx
import pytest

from ultron.server import ultron_brain as ub


def _chain(monkeypatch, slots):
    monkeypatch.setenv("ULTRON_BRAINS", json.dumps(slots))
    monkeypatch.delenv("ULTRON_REPLY_LANGUAGE", raising=False)


def _cloud_fake(monkeypatch, behaviour):
    """behaviour: provider -> message dict, or an Exception to raise."""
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


def _msg(text):
    return {"role": "assistant", "content": text, "tool_calls": None}


def test_brains_are_tried_in_order_and_the_first_answer_wins(monkeypatch):
    _chain(
        monkeypatch,
        [
            {"provider": "nvidia", "model": "m1", "enabled": True},
            {"provider": "openrouter", "model": "m2", "enabled": True},
            {"provider": "local", "model": "qwen3.5:4b", "enabled": True},
        ],
    )
    calls = _cloud_fake(
        monkeypatch,
        {
            "nvidia": httpx.ConnectError("down"),
            "openrouter": _msg("Answer from the second brain."),
        },
    )
    local_calls = _local_fake(monkeypatch, _msg("local"))
    out = ub._chat([{"role": "user", "content": "hi"}], False)
    assert out["content"] == "Answer from the second brain."
    assert calls == ["nvidia", "openrouter"]  # order kept, third never needed
    assert local_calls == []
    assert "OpenRouter" in ub._BRAIN["brain"]  # the HUD can say who answered


def test_a_switched_off_brain_is_skipped(monkeypatch):
    _chain(
        monkeypatch,
        [
            {"provider": "nvidia", "model": "m1", "enabled": False},
            {"provider": "openrouter", "model": "m2", "enabled": True},
        ],
    )
    calls = _cloud_fake(monkeypatch, {"openrouter": _msg("Only brain asked.")})
    _local_fake(monkeypatch, _msg("local"))
    out = ub._chat([{"role": "user", "content": "hi"}], False)
    assert out["content"] == "Only brain asked."
    assert calls == ["openrouter"]


def test_a_switched_off_local_brain_is_never_called(monkeypatch):
    _chain(
        monkeypatch,
        [
            {"provider": "nvidia", "model": "m1", "enabled": True},
            {"provider": "local", "model": "qwen3.5:4b", "enabled": False},
        ],
    )
    _cloud_fake(monkeypatch, {"nvidia": httpx.ConnectError("down")})
    local_calls = _local_fake(monkeypatch, _msg("must not be used"))
    with pytest.raises(ub._NoBrain):
        ub._chat([{"role": "user", "content": "hi"}], False)
    assert local_calls == []  # off means off: no hard-wired local fallback


def test_a_removed_local_brain_is_never_called(monkeypatch):
    _chain(monkeypatch, [{"provider": "nvidia", "model": "m1", "enabled": True}])
    _cloud_fake(monkeypatch, {"nvidia": httpx.ConnectError("down")})
    local_calls = _local_fake(monkeypatch, _msg("must not be used"))
    with pytest.raises(ub._NoBrain):
        ub._chat([{"role": "user", "content": "hi"}], False)
    assert local_calls == []


def test_an_empty_answer_hands_over_to_the_next_brain(monkeypatch):
    _chain(
        monkeypatch,
        [
            {"provider": "nvidia", "model": "m1", "enabled": True},
            {"provider": "openrouter", "model": "m2", "enabled": True},
        ],
    )
    _cloud_fake(
        monkeypatch,
        {
            "nvidia": ub._EmptyAnswer("m1"),
            "openrouter": _msg("The real answer."),
        },
    )
    _local_fake(monkeypatch, _msg("local"))
    out = ub._chat([{"role": "user", "content": "hi"}], False)
    assert out["content"] == "The real answer."


def test_a_local_brain_in_the_chain_answers_like_any_other(monkeypatch):
    _chain(
        monkeypatch,
        [
            {"provider": "nvidia", "model": "m1", "enabled": True},
            {"provider": "local", "model": "qwen3.5:4b", "enabled": True},
        ],
    )
    _cloud_fake(monkeypatch, {"nvidia": httpx.ConnectError("down")})
    _local_fake(monkeypatch, _msg("Local answer."))
    out = ub._chat([{"role": "user", "content": "hi"}], False)
    assert out["content"] == "Local answer."
    assert "Lokálne" in ub._BRAIN["brain"]


def test_when_every_brain_fails_the_answer_says_so_in_slovak(monkeypatch):
    _chain(
        monkeypatch,
        [
            {"provider": "nvidia", "model": "m1", "enabled": True},
            {"provider": "local", "model": "qwen3.5:4b", "enabled": True},
        ],
    )
    monkeypatch.setenv("ULTRON_REPLY_LANGUAGE", "Slovak")
    _cloud_fake(monkeypatch, {"nvidia": httpx.ConnectError("down")})
    _local_fake(monkeypatch, httpx.ConnectError("down"))
    with pytest.raises(ub._NoBrain) as failed:
        ub._chat([{"role": "user", "content": "hi"}], False)
    assert "Žiadny zo zapnutých mozgov" in str(failed.value)


def test_all_brains_off_is_said_plainly(monkeypatch):
    _chain(
        monkeypatch,
        [{"provider": "nvidia", "model": "m1", "enabled": False}],
    )
    monkeypatch.setenv("ULTRON_REPLY_LANGUAGE", "Slovak")
    with pytest.raises(ub._NoBrain) as failed:
        ub._chat([{"role": "user", "content": "hi"}], False)
    assert "Všetky mozgy sú vypnuté" in str(failed.value)


# -- streaming: the hand-over only happens while nothing was said --------


def _stream_fakes(monkeypatch, cloud_gen, local_gen):
    monkeypatch.setattr(ub, "_stream_route", cloud_gen)
    monkeypatch.setattr(ub, "_local_stream", local_gen)


def test_streaming_hands_over_when_the_first_brain_says_nothing(monkeypatch):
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
            return {"role": "assistant", "content": "", "tool_calls": None}
            yield  # pragma: no cover - a generator that yields nothing
        yield "Ahoj"
        return {"role": "assistant", "content": "Ahoj", "tool_calls": None}

    def local(messages, model=None):
        yield "local"
        return _msg("local")

    _stream_fakes(monkeypatch, route, local)
    out = list(ub._chat_stream([{"role": "user", "content": "hi"}]))
    assert out == ["Ahoj"]


def test_streaming_never_hands_over_an_answer_already_started(monkeypatch):
    _chain(
        monkeypatch,
        [
            {"provider": "nvidia", "model": "m1", "enabled": True},
            {"provider": "openrouter", "model": "m2", "enabled": True},
        ],
    )
    asked = []

    def route(messages, own_browser, model, effort, waits, local_down, spare,
              provider, chain, chain_last=True):
        asked.append(provider)
        yield "Half an answer"
        raise httpx.ConnectError("died mid-answer")

    def local(messages, model=None):
        yield "local"
        return _msg("local")

    _stream_fakes(monkeypatch, route, local)
    said = []
    with pytest.raises(httpx.ConnectError):
        for piece in ub._chat_stream([{"role": "user", "content": "hi"}]):
            said.append(piece)
    assert said == ["Half an answer"]  # spoken is spoken: no second brain
    assert asked == ["nvidia"]


# -- migration of the pre-chain setup ------------------------------------


def test_the_old_setup_migrates_to_cloud_then_local(monkeypatch):
    monkeypatch.delenv("ULTRON_BRAINS", raising=False)
    monkeypatch.setenv("ULTRON_PROVIDER", "openrouter")
    monkeypatch.setenv("ULTRON_BRAIN_MODEL", "nvidia/nemotron-3.5-super-vl:free")
    monkeypatch.setenv("OMNIROUTE_LOCAL_FALLBACK", "qwen3.5:4b")
    assert ub.brain_chain() == [
        {
            "provider": "openrouter",
            "model": "nvidia/nemotron-3.5-super-vl:free",
            "enabled": True,
        },
        {"provider": "local", "model": "qwen3.5:4b", "enabled": True},
    ]


def test_migration_without_a_provider_keeps_the_omniroute_slot(monkeypatch):
    monkeypatch.delenv("ULTRON_BRAINS", raising=False)
    monkeypatch.delenv("ULTRON_PROVIDER", raising=False)
    monkeypatch.delenv("ULTRON_BRAIN_MODEL", raising=False)
    monkeypatch.setenv("OMNIROUTE_LOCAL_FALLBACK", "qwen3.5:2b")
    slots = ub.brain_chain()
    assert slots[0]["provider"] == ""  # OmniRoute, as before
    assert slots[1] == {
        "provider": "local",
        "model": "qwen3.5:2b",
        "enabled": True,
    }


def test_parse_chain_caps_at_five_and_drops_junk():
    raw = json.dumps(
        [{"provider": "nvidia", "model": f"m{i}", "enabled": True} for i in range(8)]
        + ["junk", {"model": "no provider"}]
    )
    slots = ub.parse_chain(raw)
    assert len(slots) == ub.MAX_BRAINS == 5
    assert not ub.parse_chain("not json")  # unparseable: no stored chain
    assert not ub.parse_chain("")
