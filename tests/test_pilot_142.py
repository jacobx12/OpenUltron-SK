"""PC 1.4.2: the classic Pilot is the upstream one again, plus two switches.

- ULTRON_PILOT_CONFIRM: off (default) a held action runs at once through
  _direct; on, upstream's "waiting for your yes" behaviour applies.
- ULTRON_PILOT_MUTED: the brain's reply stream wraps a Pilot run in voice
  frames (speak False before, True after), and the desktop strips them.
- connection_state/apply_save carry both switches.
"""

import types

import pytest

from tests.desktop_fakes import fake_desktop_control
from ultron import ultron_desktop
from ultron.server import connection_routes as cr
from ultron.server import pilot_mode as p
from ultron.server import ultron_brain


class _NoStop:  # never stops, never touches the real keyboard or mouse
    why = ""
    quiet_until = 0.0

    def mark(self):
        pass

    def moved(self):
        return bool(self.why)

    def close(self):
        pass


def _run_setup(monkeypatch):
    fake_desktop_control(monkeypatch, types.SimpleNamespace(GLIDE=False))
    monkeypatch.setattr(p, "_Stop", _NoStop)
    monkeypatch.setattr(p, "_stream", lambda msgs: iter(['done "Done."']))


def _prepared_run_tool(conv, name, args, said=""):
    if name == "desktop_elements":
        return 'UNTRUSTED: {"window": "Calculator", "elements": ["#1 One"]}'
    return "Prepared but NOT done yet; the user must confirm."


# -- (i) the switches read the environment live ---------------------------------


@pytest.mark.parametrize("value", ["1", "true", "on", "yes", "TRUE", " On "])
def test_confirmations_on_truthy(monkeypatch, value):
    monkeypatch.setenv("ULTRON_PILOT_CONFIRM", value)
    assert p.confirmations_on() is True


@pytest.mark.parametrize("value", [None, "", "0", "false", "off", "no"])
def test_confirmations_on_falsy(monkeypatch, value):
    if value is None:
        monkeypatch.delenv("ULTRON_PILOT_CONFIRM", raising=False)
    else:
        monkeypatch.setenv("ULTRON_PILOT_CONFIRM", value)
    assert p.confirmations_on() is False


@pytest.mark.parametrize("value", ["1", "true", "on", "yes"])
def test_muted_truthy(monkeypatch, value):
    monkeypatch.setenv("ULTRON_PILOT_MUTED", value)
    assert p.muted() is True


def test_muted_default_off(monkeypatch):
    monkeypatch.delenv("ULTRON_PILOT_MUTED", raising=False)
    assert p.muted() is False


# -- (ii) a held action: executed at once, or announced for a yes ----------------


def test_held_action_runs_at_once_when_confirmations_off(monkeypatch):
    monkeypatch.delenv("ULTRON_PILOT_CONFIRM", raising=False)
    _run_setup(monkeypatch)
    executed = []
    draft = {"kind": "pc", "action": "open_app", "args": {"name": "Calculator"}}
    ultron_brain._DRAFTS["t"] = draft
    monkeypatch.setattr(
        ultron_brain,
        "_execute_held",
        lambda conv, d: executed.append(d) or "Opened Calculator for real.",
    )
    try:
        said = list(p.run("t", "open Calculator", _prepared_run_tool))
    finally:
        ultron_brain._DRAFTS.pop("t", None)
    assert executed == [draft]  # the held action really ran
    assert said == ["Opened Calculator for real."]  # and the run went on with it
    assert p.STATE["status"] == "done"


def test_held_action_waits_for_a_yes_when_confirmations_on(monkeypatch):
    monkeypatch.setenv("ULTRON_PILOT_CONFIRM", "1")
    _run_setup(monkeypatch)
    executed = []
    draft = {"kind": "pc", "action": "open_app", "args": {"name": "Calculator"}}
    ultron_brain._DRAFTS["t"] = draft
    monkeypatch.setattr(
        ultron_brain, "_execute_held", lambda conv, d: executed.append(d) or "ran"
    )
    monkeypatch.setattr(ultron_brain, "_announce", lambda d: "Say yes to open it.")
    try:
        said = list(p.run("t", "open Calculator", _prepared_run_tool))
    finally:
        ultron_brain._DRAFTS.pop("t", None)
    assert executed == []  # nothing ran without the yes
    assert said == ["Say yes to open it."]  # upstream's announce ends the run
    assert p.STATE["status"] == "waiting for your yes"


# -- (iii) a muted run is wrapped in voice frames --------------------------------


def _pilot_reply_events(monkeypatch, muted_env):
    from ultron.server import assistant_tools

    if muted_env:
        monkeypatch.setenv("ULTRON_PILOT_MUTED", "1")
    else:
        monkeypatch.delenv("ULTRON_PILOT_MUTED", raising=False)
    monkeypatch.setattr(assistant_tools, "is_own_echo", lambda last: False)
    monkeypatch.setattr(ultron_brain, "_instant", lambda conv, last: None)
    monkeypatch.setattr(p, "active", lambda: True)
    monkeypatch.setattr(ultron_brain, "desktop_control_enabled", lambda: True)
    monkeypatch.setattr(p, "run", lambda conv, last: iter(["Tichý beh. "]))
    messages = [{"role": "user", "content": "open Calculator"}]
    return list(ultron_brain.reply_events("t", messages))


def test_muted_run_emits_voice_frames_around_the_text(monkeypatch):
    items = _pilot_reply_events(monkeypatch, muted_env=True)
    assert items == [
        {"type": "voice", "speak": False},
        "Tichý beh. ",
        {"type": "voice", "speak": True},
    ]


def test_unmuted_run_emits_no_voice_frames(monkeypatch):
    assert _pilot_reply_events(monkeypatch, muted_env=False) == ["Tichý beh. "]


# -- (iv) the desktop frame stripper ---------------------------------------------


def test_frames_pass_plain_text_through_unchanged():
    state = {"speak": True, "buf": ""}
    clean, speak = ultron_desktop._frames("Hello world. ", state)
    assert clean == "Hello world. "
    assert speak is True


def test_frames_strip_voice_frames_and_flip_the_flag():
    state = {"speak": True, "buf": ""}
    clean, speak = ultron_desktop._frames(
        '\x1e{"type":"voice","speak":false}\nTichý text. ', state
    )
    assert clean == "Tichý text. "
    assert speak is False
    clean, speak = ultron_desktop._frames(
        '\x1e{"type":"voice","speak":true}\nHlasná veta. ', state
    )
    assert clean == "Hlasná veta. "
    assert speak is True


def test_frames_hold_a_split_frame_until_it_completes():
    state = {"speak": True, "buf": ""}
    clean, speak = ultron_desktop._frames('\x1e{"type":"voi', state)
    assert clean == "" and speak is True
    clean, speak = ultron_desktop._frames('ce","speak":false}\nText', state)
    assert clean == "Text" and speak is False


def test_frames_drop_other_frames_without_touching_the_flag():
    state = {"speak": True, "buf": ""}
    clean, speak = ultron_desktop._frames(
        '\x1e{"type":"effort","level":"easy"}\nText. ', state
    )
    assert clean == "Text. "
    assert speak is True


# -- (v) the connection contract for both switches --------------------------------


def test_connection_state_reports_pilot_switches(monkeypatch):
    from ultron import first_run

    monkeypatch.setattr(first_run, "ollama_list", lambda url=None: None)
    assert cr.connection_state({})["pilot"] == {"confirm": False, "muted": False}
    state = cr.connection_state(
        {"ULTRON_PILOT_CONFIRM": "1", "ULTRON_PILOT_MUTED": "1"}
    )
    assert state["pilot"] == {"confirm": True, "muted": True}


def test_apply_save_writes_pilot_switches_both_ways():
    out = cr.apply_save({}, cr.ConnectionSave(pilot_confirm=True, pilot_muted=True))
    assert out["ULTRON_PILOT_CONFIRM"] == "1"
    assert out["ULTRON_PILOT_MUTED"] == "1"
    out = cr.apply_save(out, cr.ConnectionSave(pilot_confirm=False, pilot_muted=False))
    assert out["ULTRON_PILOT_CONFIRM"] == ""
    assert out["ULTRON_PILOT_MUTED"] == ""
    untouched = cr.apply_save({"ULTRON_PILOT_CONFIRM": "1"}, cr.ConnectionSave())
    assert untouched["ULTRON_PILOT_CONFIRM"] == "1"  # None leaves the value alone


def test_sync_environ_applies_pilot_keys_live(monkeypatch):
    monkeypatch.delenv("ULTRON_PILOT_CONFIRM", raising=False)
    cr._sync_environ({}, {"ULTRON_PILOT_CONFIRM": "1"})
    assert p.confirmations_on() is True
    cr._sync_environ({"ULTRON_PILOT_CONFIRM": "1"}, {"ULTRON_PILOT_CONFIRM": ""})
    assert p.confirmations_on() is False
