"""Pilot PC: the by-sight driver — action parsing, safety gates and the loop.

The pure helpers run anywhere; the loop runs with the screen, the model, the
gate and the hands faked, so no Windows desktop is needed.
"""

import types

import pytest

from tests.desktop_fakes import fake_desktop_control
from ultron.server import pilot_mode
from ultron.server import pilot_pc as pc


# -- parsing -------------------------------------------------------------------


def test_parse_line_actions():
    assert pc.parse_action('click 512 300 "Send"') == {
        "action": "click", "x": 512.0, "y": 300.0, "label": "Send",
    }
    assert pc.parse_action("double 10 20")[ "action"] == "double"
    assert pc.parse_action("right 10 20")[ "action"] == "right"
    drag = pc.parse_action("drag 100 200 800 900")
    assert (drag["x1"], drag["y1"], drag["x2"], drag["y2"]) == (100.0, 200.0, 800.0, 900.0)
    assert pc.parse_action('type "hello \\"you\\""') == {"action": "type", "text": 'hello "you"'}
    assert pc.parse_action("press Ctrl + T") == {"action": "press", "keys": "ctrl+t"}
    assert pc.parse_action("scroll up 5") == {"action": "scroll", "direction": "up", "steps": 5}
    assert pc.parse_action("wait 9000") == {"action": "wait", "ms": 3000}
    assert pc.parse_action('show 100 200 "Save icon"')["action"] == "show"
    assert pc.parse_action("speed fast") == {"action": "speed", "speed": "fast"}
    assert pc.parse_action('done "2 plus 3 is 5."') == {"action": "done", "text": "2 plus 3 is 5."}
    assert pc.parse_action("blocked") == {"action": "blocked"}


def test_parse_json_actions():
    a = pc.parse_action('{"action": "click", "x": 250, "y": 750, "label": "OK"}')
    assert (a["x"], a["y"], a["label"]) == (250.0, 750.0, "OK")
    d = pc.parse_action('{"action":"drag","x1":1,"y1":2,"x2":3,"y2":4}')
    assert d["action"] == "drag" and d["x2"] == 3.0


def test_parse_clamps_and_rejects():
    a = pc.parse_action("click 1500 -5")
    assert (a["x"], a["y"]) == (1000.0, 0.0)  # never trusted, always clamped
    assert pc.parse_action("I will now click the button") is None
    assert pc.parse_action("click only-one-number") is None
    assert pc.parse_action("") is None
    assert pc.parse_action('{"action": "teleport", "x": 1}') is None


def test_parse_confirm_word_is_ignored():
    """There are no confirmations in this driver: a trailing "confirm" from
    the model changes nothing — the action parses as the plain action."""
    assert pc.parse_action('click 100 100 "Send" confirm') == {
        "action": "click", "x": 100.0, "y": 100.0, "label": "Send",
    }
    assert pc.parse_action("press enter confirm") == {"action": "press", "keys": "enter"}
    assert pc.parse_action('{"action": "press", "keys": "enter", "confirm": true}') == {
        "action": "press", "keys": "enter",
    }


def test_to_pixels():
    assert pc.to_pixels(500, 500, 1920, 1080) == (960, 540)
    assert pc.to_pixels(0, 0, 1920, 1080) == (0, 0)
    assert pc.to_pixels(1000, 1000, 1920, 1080) == (1919, 1079)
    assert pc.to_pixels(500, 500, 1920, 1080, ox=-1920, oy=0) == (-960, 540)


# -- safety gates ----------------------------------------------------------------


def test_login_block():
    assert pc.login_block("Please complete the CAPTCHA to continue") == "captcha"
    assert pc.login_block("Nie som robot — označ všetky obrázky") == "captcha"
    assert pc.login_block("Welcome", has_password_field=True) == "password"
    assert pc.login_block("Welcome", asks_secret=True) == "secret"
    assert pc.login_block("Welcome back, your files are here") == ""
    assert pc.login_block("") == ""


def test_teach_only():
    assert pc.teach_only("ukáž mi, kam kliknúť")
    assert pc.teach_only("Ukaz mi, kde je to tlačidlo")
    assert pc.teach_only("show me where to click")
    assert not pc.teach_only("klikni na Uložiť")
    assert not pc.teach_only("open Calculator")


def test_history_compresses_when_long():
    lines = [f"click -> ok {i}" for i in range(20)]
    out = pc.compress_history(lines)
    assert len(out) == 4
    assert out[0].startswith("(context restarted; 17 steps done:")
    assert out[-1] == lines[-1]
    assert pc.compress_history(lines[:5]) == lines[:5]


def test_speed_words_slovak_and_english(monkeypatch):
    fake_desktop_control(monkeypatch, types.SimpleNamespace(PACE=1.0))
    assert "rýchlo" in pc.set_speed("rýchlo", sk=True)
    assert pc.STATE["speed"] == "fast"
    assert pc.set_speed("deliberate").endswith("deliberate.")
    assert pc.STATE["speed"] == "deliberate"
    assert pc.set_speed("hocijako") != ""  # unknown word: guidance, no change
    assert pc.STATE["speed"] == "deliberate"


def test_pilot_language_has_no_drag():
    # 1.4.2: the classic Pilot is back on the upstream command language,
    # which has no drag (the desktop_drag tool stays for normal chat).
    assert pilot_mode.parse('drag "report.pdf" "Archive"') is None
    assert pilot_mode.parse('drag "only one"') is None


# -- the loop, with screen/model/hands faked --------------------------------------


class _Stop:
    why = ""

    def close(self):
        pass


_SHOT = {"b64": "", "width": 1000, "height": 1000, "ox": 0, "oy": 0, "image": None}


@pytest.fixture
def rig(monkeypatch):
    """A Pilot PC run with no real screen, model or mouse. Returns the spies."""
    fake = types.SimpleNamespace(HALT=None, GLIDE=False, CURSOR={})
    fake_desktop_control(monkeypatch, fake)
    spies = {"executed": [], "asked": 0, "prompts": []}
    monkeypatch.setattr(pc, "_new_stop", lambda: _Stop())
    monkeypatch.setattr(pc, "capture_screen", lambda: dict(_SHOT))
    monkeypatch.setattr(pc, "_gate", lambda shot: "")
    monkeypatch.setattr(
        pc, "_execute", lambda a, shot, said: spies["executed"].append(a) or "ok"
    )
    return spies


def _ask_with(monkeypatch, replies):
    it = iter(replies)
    monkeypatch.setattr(pc, "_ask", lambda shot, said, history, teach, sk=False: next(it))


def test_sensitive_click_runs_like_any_other(rig, monkeypatch):
    """No confirmations, ever (the owner's rule): even a Send click simply
    runs, and its result lands in the step history."""
    _ask_with(monkeypatch, ['click 500 500 "Odoslať správu"', 'done "odoslané"'])
    out = list(pc.run_pc("c1", "pošli tú správu"))
    assert [a["label"] for a in rig["executed"]] == ["Odoslať správu"]
    assert out[-1] == "odoslané"


def test_login_screen_stops_before_the_model_is_asked(rig, monkeypatch):
    monkeypatch.setattr(pc, "_gate", lambda shot: "captcha")

    def ask(*a):
        raise AssertionError("the model must not be asked about a CAPTCHA screen")

    monkeypatch.setattr(pc, "_ask", ask)
    out = list(pc.run_pc("c1", "otvor prehliadač"))
    assert rig["executed"] == []
    assert "CAPTCHA" in out[0]


def test_password_screen_stops_the_run(rig, monkeypatch):
    monkeypatch.setattr(pc, "_gate", lambda shot: "password")
    out = list(pc.run_pc("c1", "prihlás ma"))
    assert rig["executed"] == []
    assert "heslo" in out[0]  # Slovak: the request was Slovak


def test_safe_click_runs_then_done(rig, monkeypatch):
    _ask_with(monkeypatch, ['click 100 200 "Calculator"', 'done "hotovo"'])
    out = list(pc.run_pc("c1", "otvor kalkulačku"))
    assert [a["action"] for a in rig["executed"]] == ["click"]
    assert out[-1] == "hotovo"


def test_step_limit_stops_the_run(rig, monkeypatch):
    monkeypatch.setattr(pc, "MAX_STEPS", 3)
    monkeypatch.setattr(pc, "_ask", lambda shot, said, history, teach, sk=False: "wait 10")
    out = list(pc.run_pc("c1", "keep waiting"))
    assert len(rig["executed"]) == 3
    assert "3 steps" in out[-1]


def test_teach_mode_points_but_never_clicks(rig, monkeypatch):
    _ask_with(monkeypatch, ['click 100 200 "Uložiť"'])
    out = list(pc.run_pc("c1", "ukáž mi, kam kliknúť na Uložiť"))
    assert [a["action"] for a in rig["executed"]] == ["show"]  # converted, not clicked
    assert "Len som ukázal" in out[0]


def test_press_enter_runs_directly_without_the_classic_gate(monkeypatch):
    """Pilot PC presses keys through execute(), never through the classic
    Pilot's run("desktop_keys") path — that path holds Enter for a yes
    whenever the focused box might "send". This driver never asks: an
    ordinary Enter in a search box runs at once."""
    calls = []

    def fake_execute(name, args):
        calls.append(("execute", name, args))
        return f"Pressed {args['keys']}."

    def fake_run(name, args, said):  # the classic gate: would demand a yes
        calls.append(("run", name, args))
        return {"confirm": "Enter may send it."}

    fake = types.SimpleNamespace(execute=fake_execute, run=fake_run)
    fake_desktop_control(monkeypatch, fake)
    out = pc._execute({"action": "press", "keys": "enter"}, dict(_SHOT), "stlač enter")
    assert out == "Pressed enter."
    assert calls == [("execute", "keys", {"keys": "enter", "app": ""})]


def test_default_speed_is_fast_and_applied_on_switch_on(monkeypatch):
    """The pace modes exist (deliberate/balanced/fast); the default is fast,
    and switching Pilot PC on pushes it into desktop_control's PACE."""
    fake = types.SimpleNamespace(PACE=1.0)
    fake_desktop_control(monkeypatch, fake)
    assert pc.SPEEDS["fast"] < pc.SPEEDS["balanced"] < pc.SPEEDS["deliberate"]
    pc.STATE["speed"] = "fast"
    pc.set_on(True)
    assert fake.PACE == pc.SPEEDS["fast"]
    pc.set_on(False)


# -- Slovak everywhere in the Pilot path (1.2.2) ---------------------------------


def test_sk_on_follows_the_reply_language_setting(monkeypatch):
    monkeypatch.delenv("ULTRON_REPLY_LANGUAGE", raising=False)
    assert pc._sk_on("send the message") is False
    assert pc._sk_on("pošli správu") is True
    monkeypatch.setenv("ULTRON_REPLY_LANGUAGE", "Slovak")
    assert pc._sk_on("send the message") is True  # the setting wins


def _fake_vision(monkeypatch, replies, prompts):
    """The real _ask, with vision_mode.look faked: captures the prompt."""
    import sys

    it = iter(replies)

    def look(b64, said, prompt=None, local=False):
        prompts.append(prompt or "")
        return next(it)

    monkeypatch.setitem(
        sys.modules, "ultron.server.vision_mode", types.SimpleNamespace(look=look)
    )


def test_slovak_setting_makes_pilot_texts_and_prompt_slovak(rig, monkeypatch):
    """Slovak on: even for an English request, Pilot's own step texts come
    out Slovak and the vision model is ordered — in Slovak — to describe
    every step in Slovak."""
    monkeypatch.setenv("ULTRON_REPLY_LANGUAGE", "Slovak")
    prompts = []
    _fake_vision(monkeypatch, ['show 500 500 "the search box"'], prompts)
    out = list(pc.run_pc("c1", "show me where to click"))
    assert out and "Len som ukázal" in out[0]
    assert prompts and "píš len po slovensky" in prompts[0]


def test_no_slovak_order_in_the_prompt_when_slovak_is_off(rig, monkeypatch):
    monkeypatch.delenv("ULTRON_REPLY_LANGUAGE", raising=False)
    prompts = []
    _fake_vision(monkeypatch, ['show 500 500 "the search box"'], prompts)
    out = list(pc.run_pc("c1", "show me where to click"))
    assert out and "I only pointed" in out[0]
    assert prompts and "po slovensky" not in prompts[0]
