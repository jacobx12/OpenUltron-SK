"""The simple Slovak setup (Nastavenie.cmd): 3 questions, the rest automatic."""

from __future__ import annotations

import pytest

from ultron import first_run, simple_setup as ss


@pytest.fixture()
def home(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENJARVIS_HOME", str(tmp_path))
    return tmp_path


def models(*specs: tuple[str, float, bool | None]) -> list[first_run.LocalModel]:
    return [first_run.LocalModel(n, s, v) for n, s, v in specs]


def test_strongest_local_model_prefers_qwen35_4b():
    found = models(
        ("qwen3.5:2b", 2.7, True),
        ("qwen2.5:7b", 4.7, False),
        ("qwen3.5:4b", 3.3, True),
    )
    fallback, vision = ss.pick_local_models(found)
    assert fallback == "qwen3.5:4b"  # not the bigger but older qwen2.5:7b
    assert vision == "qwen3.5:4b"


def test_vision_pick_skips_models_that_cannot_see():
    found = models(("qwen3.5:7b", 5.0, False), ("qwen3.5:2b", 2.7, True))
    fallback, vision = ss.pick_local_models(found)
    assert fallback == "qwen3.5:7b"
    assert vision == "qwen3.5:2b"  # the only one that can read images


def test_no_ollama_models_falls_back_to_the_default():
    assert ss.pick_local_models(None) == (
        first_run.DEFAULT_LOCAL_MODEL,
        first_run.DEFAULT_LOCAL_MODEL,
    )
    assert ss.pick_local_models([]) == (
        first_run.DEFAULT_LOCAL_MODEL,
        first_run.DEFAULT_LOCAL_MODEL,
    )


def test_nvidia_gets_the_verified_model_and_slovak_sets_all_four():
    v = ss.build_values("nvidia", "nvapi-xyz", True, {}, None)
    assert v["ULTRON_PROVIDER"] == "nvidia"
    assert v["NVIDIA_API_KEY"] == "nvapi-xyz"
    assert v["ULTRON_BRAIN_MODEL"] == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    for k, val in ss.SLOVAK_VALUES.items():
        assert v[k] == val


def test_local_only_clears_the_provider_and_keeps_the_key_none_means_keep():
    existing = {
        "ULTRON_PROVIDER": "openrouter",
        "ULTRON_BRAIN_MODEL": "some/model",
        "OPENROUTER_API_KEY": "sk-or-keep",
    }
    v = ss.build_values("", None, False, existing, None)
    assert v["ULTRON_PROVIDER"] == "" and v["ULTRON_BRAIN_MODEL"] == ""
    assert v["OPENROUTER_API_KEY"] == "sk-or-keep"  # untouched

    v = ss.build_values("openrouter", None, False, existing, None)
    assert v["OPENROUTER_API_KEY"] == "sk-or-keep"  # Enter kept the saved key
    assert v["ULTRON_BRAIN_MODEL"] == ""  # provider default applies


def test_detected_ollama_models_become_the_fallback():
    found = models(("qwen3.5:2b", 2.7, True), ("qwen3.5:4b", 3.3, True))
    v = ss.build_values("gemini", "key", False, {}, found)
    assert v["OMNIROUTE_LOCAL_FALLBACK"] == "qwen3.5:4b"
    assert v["ULTRON_VISION_MODEL"] == "qwen3.5:4b"


def test_the_whole_flow_with_three_answers(home, monkeypatch):
    monkeypatch.setattr(first_run, "ollama_list", lambda url=None: models(
        ("qwen3.5:2b", 2.7, True), ("qwen3.5:4b", 3.3, True)
    ))
    monkeypatch.setattr(first_run, "check_key", lambda *a, **k: True)
    answers = iter(["1", ""])  # NVIDIA, then Slovak: Enter = áno
    said: list[str] = []
    path = ss.run_simple_setup(
        ask=lambda _q: next(answers),
        secret=lambda _q: "nvapi-newkey123456",
        say=said.append,
    )
    saved = first_run.read_keys(path)
    assert saved["ULTRON_PROVIDER"] == "nvidia"
    assert saved["NVIDIA_API_KEY"] == "nvapi-newkey123456"
    assert saved["ULTRON_BRAIN_MODEL"] == "nvidia/nemotron-3.5-super-vl-120b-a12b"
    assert saved["ULTRON_STT_LANGUAGE"] == "sk"
    assert saved["OMNIROUTE_LOCAL_FALLBACK"] == "qwen3.5:4b"
    assert any("Hotovo" in line for line in said)


def test_local_only_flow_asks_no_key(home, monkeypatch):
    monkeypatch.setattr(first_run, "ollama_list", lambda url=None: None)
    answers = iter(["4", "nie"])
    asked_secrets: list[str] = []
    ss.run_simple_setup(
        ask=lambda _q: next(answers),
        secret=lambda q: asked_secrets.append(q) or "",
        say=lambda _line: None,
    )
    assert asked_secrets == []  # no provider, no key question
    saved = first_run.read_keys()
    assert saved["ULTRON_PROVIDER"] == ""
    assert saved.get("ULTRON_STT_LANGUAGE", "") == ""  # 'nie' left it off
