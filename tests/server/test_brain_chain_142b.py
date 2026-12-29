"""PC 1.4.2 (second batch): the chain is the one source of truth.

- Durability: a stored ULTRON_BRAINS survives every other writer —
  a reload, a restart (re-read + migration), a save of an unrelated
  field, a wizard run. Migration runs only when no chain is stored and
  never fills a slot's model with the provider default. Legacy sync runs
  chain -> legacy only; a legacy-shaped save (the palette's "set as
  default") is folded INTO the chain.
- Hybrid: the panel mode is derived from the chain (a legacy local
  fallback merely installed no longer makes it "hybrid"), and the local
  model answers only after the chain's cloud brains really failed or
  through a switched-on local slot — never as a hard-wired fallback
  behind a single named model.
- Presets: a fresh install (no stored chain, no usable legacy setup)
  gets DEFAULT_CHAIN; a usable legacy setup keeps migrating as before.
"""

from __future__ import annotations

import json

import httpx
import pytest

from ultron import first_run, simple_setup
from ultron.server import ultron_brain as ub
from ultron.server.connection_routes import (
    BrainSlotIn,
    ConnectionSave,
    apply_save,
)

MSGS = [{"role": "user", "content": "hi"}]

CHAIN = [
    {"provider": "nvidia", "model": "nvidia/nemotron-3.5-super-vl-120b-a12b", "enabled": True},
    {"provider": "nvidia", "model": "google/gemma-3-12b-it", "enabled": True},
    {"provider": "nvidia", "model": "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning", "enabled": True},
    {"provider": "local", "model": "qwen3.5:9b", "enabled": True},
]


def _values(chain=CHAIN, **extra):
    v = {"NVIDIA_API_KEY": "k", "ULTRON_BRAINS": json.dumps(chain)}
    v.update(extra)
    return v


# -- 1. durability -----------------------------------------------------------


def test_saved_chain_survives_reload_restart_and_unrelated_saves(tmp_path):
    path = tmp_path / "cloud-keys.env"
    saved = apply_save(_values(), ConnectionSave(brains=[BrainSlotIn(**s) for s in CHAIN]))
    first_run.write_keys(saved, path)
    on_disk = first_run.read_keys(path)["ULTRON_BRAINS"]

    # Reload + restart: the file is re-read and the chain re-derived.
    reread = first_run.read_keys(path)
    assert reread["ULTRON_BRAINS"] == on_disk
    assert ub.brain_chain(reread) == CHAIN  # stored chain wins, no rebuild

    # A save of an unrelated field leaves the chain byte-identical.
    after = apply_save(reread, ConnectionSave(gmail_address="a@b.sk", slovak=True))
    assert after["ULTRON_BRAINS"] == on_disk
    # A key-only save (the palette filing a key) does too.
    after = apply_save(
        reread,
        ConnectionSave(api_key_provider="nvidia", api_key="nvapi-new"),
    )
    assert after["ULTRON_BRAINS"] == on_disk


def test_migration_with_an_existing_chain_is_a_noop():
    """Legacy keys that disagree with the stored chain change nothing:
    migration is consulted only when there is no stored chain."""
    v = _values(
        ULTRON_PROVIDER="openrouter",
        ULTRON_BRAIN_MODEL="some/other-model",
        OMNIROUTE_LOCAL_FALLBACK="qwen3.5:2b",
    )
    assert ub.brain_chain(v) == CHAIN
    assert ub.parse_chain(v["ULTRON_BRAINS"]) == CHAIN


def test_migration_never_fills_a_slot_with_the_provider_default():
    """An empty legacy brain model stays empty in the migrated slot —
    it must not come back as NVIDIA's default (the Lightning model)."""
    slots = ub.migrate_chain(
        {"ULTRON_PROVIDER": "nvidia", "ULTRON_BRAIN_MODEL": "",
         "OMNIROUTE_LOCAL_FALLBACK": "qwen3.5:4b"}
    )
    assert slots[0] == {"provider": "nvidia", "model": "", "enabled": True}
    assert "lightning" not in json.dumps(slots)


def test_a_palette_default_pick_folds_into_the_chain():
    """The palette's legacy-shaped save {provider, brain_model} against a
    stored chain: the pick becomes slot 1, every other slot — slot 3
    included — keeps exactly the model the user saved."""
    after = apply_save(
        _values(),
        ConnectionSave(provider="openrouter", brain_model="openrouter/model-x"),
    )
    slots = json.loads(after["ULTRON_BRAINS"])
    assert slots[0] == {
        "provider": "openrouter", "model": "openrouter/model-x", "enabled": True,
    }
    assert slots[1:] == CHAIN  # nothing demoted away, nothing rewritten
    # Legacy keys follow the chain (chain -> legacy), never the reverse.
    assert after["ULTRON_PROVIDER"] == "openrouter"
    assert after["ULTRON_BRAIN_MODEL"] == "openrouter/model-x"
    assert after["OMNIROUTE_LOCAL_FALLBACK"] == "qwen3.5:9b"


def test_a_brains_save_ignores_legacy_fields_in_the_same_save():
    after = apply_save(
        _values(),
        ConnectionSave(
            brains=[BrainSlotIn(**s) for s in CHAIN],
            provider="openrouter",
            brain_model="stale/legacy-pick",
            ollama_fallback="qwen3.5:2b",
        ),
    )
    assert json.loads(after["ULTRON_BRAINS"]) == CHAIN
    assert after["ULTRON_BRAIN_MODEL"] == CHAIN[0]["model"]
    assert after["OMNIROUTE_LOCAL_FALLBACK"] == "qwen3.5:9b"


def test_simple_setup_folds_into_the_chain_instead_of_rewriting_legacy():
    """The 3-question wizard (Nastavenie.cmd) with a stored chain: its AI
    answer becomes slot 1, the rest of the chain survives untouched."""
    v = simple_setup.build_values("openrouter", None, False, _values(), None)
    slots = json.loads(v["ULTRON_BRAINS"])
    assert slots[0]["provider"] == "openrouter"
    assert slots[1:] == CHAIN
    assert v["ULTRON_PROVIDER"] == "openrouter"  # legacy follows the chain


def test_doctor_local_model_fix_keeps_the_chain_in_step(tmp_path, monkeypatch):
    from ultron.cli import doctor_cmd

    monkeypatch.setenv("OPENJARVIS_HOME", str(tmp_path))
    first_run.write_keys(_values())
    doctor_cmd._save_local_chat_model("qwen3.5:9b")  # the chain's own model
    assert first_run.read_keys()["ULTRON_BRAINS"] == _values()["ULTRON_BRAINS"]
    doctor_cmd._save_local_chat_model("qwen3.5:4b")
    slots = json.loads(first_run.read_keys()["ULTRON_BRAINS"])
    assert slots[-1] == {"provider": "local", "model": "qwen3.5:4b", "enabled": True}
    assert slots[:3] == CHAIN[:3]


# -- 3. the default chain ------------------------------------------------------


FRESH = {
    "ULTRON_PROVIDER": "",
    "ULTRON_BRAIN_MODEL": "",
    "OMNIROUTE_LOCAL_FALLBACK": "",
}


def test_fresh_install_gets_the_default_chain():
    """A fresh install's keys file is the rendered template: every legacy
    key named, every value empty — that, not a bare dict, is "fresh"."""
    assert ub.migrate_chain(FRESH) == ub.DEFAULT_CHAIN
    assert ub.brain_chain(FRESH) == ub.DEFAULT_CHAIN
    assert [(s["provider"], s["model"]) for s in ub.DEFAULT_CHAIN] == [
        ("nvidia", "nvidia/nemotron-3.5-super-vl-120b-a12b"),
        ("nvidia", "google/gemma-3-12b-it"),
        ("nvidia", "nvidia/nemotron-3.5-lightning-30b-a3b"),
        ("local", "qwen3.5:9b"),
    ]
    assert all(s["enabled"] for s in ub.DEFAULT_CHAIN)


def test_fresh_install_file_drives_the_runtime_chain(tmp_path, monkeypatch):
    """No legacy keys in the environment, a fresh rendered keys file on
    disk: the runtime chain is the default chain."""
    monkeypatch.setenv("OPENJARVIS_HOME", str(tmp_path))
    for k in ("ULTRON_BRAINS", "ULTRON_PROVIDER", "ULTRON_BRAIN_MODEL",
              "OMNIROUTE_LOCAL_FALLBACK"):
        monkeypatch.delenv(k, raising=False)
    first_run.write_keys({})  # the rendered template: legacy keys, all empty
    assert ub.brain_chain() == ub.DEFAULT_CHAIN


def test_a_usable_legacy_setup_migrates_as_before_not_the_default():
    slots = ub.migrate_chain(
        {"ULTRON_PROVIDER": "gemini", "ULTRON_BRAIN_MODEL": "gemini-x",
         "OMNIROUTE_LOCAL_FALLBACK": "qwen3.5:4b"}
    )
    assert slots == [
        {"provider": "gemini", "model": "gemini-x", "enabled": True},
        {"provider": "local", "model": "qwen3.5:4b", "enabled": True},
    ]


def test_the_default_chain_is_a_copy_not_the_shared_list():
    got = ub.default_chain()
    got[0]["model"] = "changed"
    assert ub.DEFAULT_CHAIN[0]["model"] != "changed"


# -- 2. hybrid: the chain is authoritative -------------------------------------


def _mode_env(monkeypatch, chain, *, local_models, legacy_fallback="qwen3.5:2b"):
    monkeypatch.setenv("ULTRON_BRAINS", json.dumps(chain))
    monkeypatch.setenv("ULTRON_PROVIDER", "nvidia")
    monkeypatch.setenv("NVIDIA_API_KEY", "k")
    monkeypatch.setenv("OMNIROUTE_LOCAL_FALLBACK", legacy_fallback)
    monkeypatch.setattr(ub, "ollama_models", lambda url=None: local_models)
    monkeypatch.setattr(ub, "_omniroute_models", lambda: None)
    monkeypatch.setattr(
        "ultron.server.cloud_router._load_keys", lambda: {"NVIDIA_API_KEY": "k"}
    )


def test_mode_is_cloud_when_the_chain_has_no_local_slot(monkeypatch):
    """The legacy fallback model is installed and the legacy keys name
    it — the old panel called this Hybrid. The chain has no local slot,
    so nothing local can answer: the mode is Cloud."""
    _mode_env(monkeypatch, CHAIN[:3], local_models=["qwen3.5:2b"])
    mode = ub.brain_mode()
    assert mode["mode"] == "cloud"
    assert mode["local_model"] is None


def test_mode_is_local_when_the_chain_is_local_only(monkeypatch):
    _mode_env(
        monkeypatch,
        [{"provider": "local", "model": "qwen3.5:9b", "enabled": True}],
        local_models=["qwen3.5:9b"],
    )
    mode = ub.brain_mode()
    assert mode == {"mode": "local", "provider": "Ollama", "local_model": "qwen3.5:9b"}


def test_mode_hybrid_names_the_chain_local_model_not_the_legacy_one(monkeypatch):
    _mode_env(
        monkeypatch,
        CHAIN,
        local_models=["qwen3.5:9b", "qwen3.5:4b"],
        legacy_fallback="qwen3.5:4b",
    )
    mode = ub.brain_mode()
    assert mode["mode"] == "hybrid"
    assert mode["provider"] == "NVIDIA"
    assert mode["local_model"] == "qwen3.5:9b"  # the chain slot's model


def test_named_model_failure_never_reaches_local_without_a_local_slot(monkeypatch):
    monkeypatch.setenv("ULTRON_BRAINS", json.dumps(CHAIN[:3]))  # no local slot
    monkeypatch.setenv("ULTRON_PROVIDER", "nvidia")

    def cloud(messages, tools, provider, ask, empty_ok=False):
        raise httpx.ConnectError("down")

    local_calls = []
    monkeypatch.setattr(ub, "_cloud_attempt", cloud)
    monkeypatch.setattr(ub, "_local", lambda m, model=None: local_calls.append(model))
    with pytest.raises(ub._NoBrain):
        ub._chat(MSGS, False, ask="some-model")
    assert local_calls == []


def test_named_model_failure_uses_the_chain_local_slot_and_records_why(monkeypatch):
    monkeypatch.setenv("ULTRON_BRAINS", json.dumps(CHAIN))
    monkeypatch.setenv("ULTRON_PROVIDER", "nvidia")

    def cloud(messages, tools, provider, ask, empty_ok=False):
        raise httpx.ConnectError("down")

    monkeypatch.setattr(ub, "_cloud_attempt", cloud)
    monkeypatch.setattr(
        ub, "_local", lambda m, model=None: {"role": "assistant", "content": f"local {model}"}
    )
    out = ub._chat(MSGS, False, ask="some-model")
    assert out["content"] == "local qwen3.5:9b"  # the chain slot's model
    record = ub.brain_attempts()
    assert record["attempts"][0]["result"] == "error"
    assert record["attempts"][1]["result"] == "answered"
    assert record["answered_by"].startswith("Lokálne")


def _exhaust(gen):
    try:
        while True:
            next(gen)
    except StopIteration as stop:
        return stop.value


def test_single_route_stream_fallback_follows_the_chain(monkeypatch):
    """_chat_stream with a named model (the pre-chain single route): the
    cloud fails — with no local slot in the chain the local model stays
    silent; with one, it answers and the attempt record says why."""
    monkeypatch.setattr(ub, "_OMNIROUTE_DOWN_UNTIL", 0.0)
    monkeypatch.delenv("ULTRON_PROVIDER", raising=False)

    def boom(*a, **kw):
        raise httpx.ConnectError("down")

    monkeypatch.setattr(ub.httpx, "stream", boom)
    local_calls = []

    def local(messages, model=None):
        local_calls.append(model)
        yield "local text"
        return {"role": "assistant", "content": "local text", "tool_calls": None}

    monkeypatch.setattr(ub, "_local_stream", local)

    monkeypatch.setenv("ULTRON_BRAINS", json.dumps(CHAIN[:3]))  # no local slot
    with pytest.raises(ub._NoBrain):
        _exhaust(ub._chat_stream(MSGS, model="some-model"))
    assert local_calls == []

    monkeypatch.setenv("ULTRON_BRAINS", json.dumps(CHAIN))
    out = _exhaust(ub._chat_stream(MSGS, model="some-model"))
    assert out["content"] == "local text"
    assert local_calls == ["qwen3.5:9b"]
    record = ub.brain_attempts()
    assert record["attempts"][-1]["result"] == "answered"
    assert record["answered_by"].startswith("Lokálne")
    assert record["attempts"][0]["result"] == "error"  # the cloud failure is on record
