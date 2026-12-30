"""Chat watch: the transcript rules, the decide rules and one whole cycle
driven by fakes — no screen, no model, no mouse."""

from __future__ import annotations

import pytest

from ultron.server import chat_watch as cw


@pytest.fixture(autouse=True)
def _reset_state(monkeypatch):
    monkeypatch.setattr(cw, "_answered_key", "")
    monkeypatch.setattr(cw, "_blocked", False)
    monkeypatch.setattr(cw, "_pending", {"key": "", "until": 0.0})
    cw.STATE.update(on=False, status="", answered=0, last="")
    yield


THEM = {"who": "them", "text": "Ahoj, prides zajtra?"}
ME = {"who": "me", "text": "Pekny den"}


# -- parse_transcript ---------------------------------------------------------


def test_parse_two_speakers():
    text = "THEM: Ahoj\nME: Ahoj, ako sa mas?\nTHEM: Dobre, a ty?"
    assert cw.parse_transcript(text) == [
        {"who": "them", "text": "Ahoj"},
        {"who": "me", "text": "Ahoj, ako sa mas?"},
        {"who": "them", "text": "Dobre, a ty?"},
    ]


def test_parse_wrapped_line_joins_previous():
    text = "THEM: Toto je dlha sprava,\nktora pokracuje dalej"
    assert cw.parse_transcript(text) == [
        {"who": "them", "text": "Toto je dlha sprava, ktora pokracuje dalej"}
    ]


def test_parse_slovak_labels():
    assert cw.parse_transcript("ON: cau\nJA: cau") == [
        {"who": "them", "text": "cau"},
        {"who": "me", "text": "cau"},
    ]


def test_parse_blocked_and_nochat():
    assert cw.parse_transcript("BLOCKED") == "blocked"
    assert cw.parse_transcript("NOCHAT") is None
    assert cw.parse_transcript("") is None
    assert cw.parse_transcript("just some window text") is None


# -- decide -------------------------------------------------------------------


def test_decide_new_incoming_replies():
    action, msg = cw.decide([ME, THEM], "")
    assert action == "reply" and msg == THEM


def test_decide_already_answered_waits():
    action, _ = cw.decide([ME, THEM], cw._key(THEM))
    assert action == "wait"


def test_decide_own_message_last_waits():
    action, _ = cw.decide([THEM, ME], "")
    assert action == "wait"


def test_decide_nothing_waits():
    assert cw.decide([], "")[0] == "wait"
    assert cw.decide(None, "")[0] == "wait"


def test_decide_new_message_after_answered_replies():
    newer = {"who": "them", "text": "A co v piatok?"}
    action, msg = cw.decide([ME, THEM, newer], cw._key(THEM))
    assert action == "reply" and msg == newer


# -- the whole cycle, with fakes ------------------------------------------------


class FakeTools:
    """Pilot's tools, recording what the watch would do on a real PC."""

    def __init__(self, enter_result: str = "Pressed enter."):
        self.calls: list[tuple[str, dict]] = []
        self.enter_result = enter_result

    def __call__(self, conv, name, args, said=""):
        self.calls.append((name, dict(args)))
        if name == "desktop_keys":
            return self.enter_result
        return f"Did {name}."


def _read(messages):
    return lambda: (messages, "Chat")


def _compose(reply: str):
    return lambda messages: reply


def test_cycle_replies_once_to_a_new_message():
    tools = FakeTools()
    status = cw._cycle(
        run_tool=tools,
        read=_read([ME, THEM]),
        compose=_compose("Pridem, o piatej."),
    )
    names = [name for name, _ in tools.calls]
    assert names == ["desktop_point", "desktop_type", "desktop_keys"]
    typed = tools.calls[1][1]["text"]
    assert typed == "Pridem, o piatej."
    assert cw.STATE["answered"] == 1
    assert "Odpovedal" in status or "Replied" in status


def test_cycle_does_not_reply_twice_to_the_same_message():
    tools = FakeTools()
    cw._cycle(run_tool=tools, read=_read([THEM]), compose=_compose("Ok."))
    calls_after_first = len(tools.calls)
    assert calls_after_first == 3
    cw._cycle(run_tool=tools, read=_read([THEM]), compose=_compose("Ok."))
    assert len(tools.calls) == calls_after_first  # nothing more was sent


def test_cycle_waits_when_the_last_message_is_mine():
    tools = FakeTools()
    cw._cycle(run_tool=tools, read=_read([THEM, ME]), compose=_compose("Ok."))
    assert tools.calls == []


def test_cycle_blocked_screen_stops_and_sends_nothing():
    tools = FakeTools()
    status = cw._cycle(
        run_tool=tools, read=lambda: ("blocked", "Login"), compose=_compose("Ok.")
    )
    assert tools.calls == []
    assert cw.STATE["on"] is False
    assert "Zastaven" in status or "Stopped" in status


def test_cycle_held_send_is_not_counted_and_not_retried_at_once():
    tools = FakeTools(enter_result="Prepared but NOT done yet; the user must confirm.")
    cw._cycle(run_tool=tools, read=_read([THEM]), compose=_compose("Ok."))
    assert cw.STATE["answered"] == 0
    calls = len(tools.calls)
    # The held reply is pending: the next cycle must not prepare it again.
    cw._cycle(run_tool=tools, read=_read([THEM]), compose=_compose("Ok."))
    assert len(tools.calls) == calls


def test_cycle_no_reply_from_brain_sends_nothing():
    tools = FakeTools()
    cw._cycle(run_tool=tools, read=_read([THEM]), compose=_compose(""))
    assert tools.calls == []


def test_cycle_failed_point_sends_nothing():
    class PointFails(FakeTools):
        def __call__(self, conv, name, args, said=""):
            if name == "desktop_point":
                self.calls.append((name, dict(args)))
                return "I couldn't find that on the screen."
            return super().__call__(conv, name, args, said)

    tools = PointFails()
    cw._cycle(run_tool=tools, read=_read([THEM]), compose=_compose("Ok."))
    assert [name for name, _ in tools.calls] == ["desktop_point"]
    assert cw.STATE["answered"] == 0


# -- the switch ------------------------------------------------------------------


def test_watch_setting_reads_the_env(monkeypatch):
    monkeypatch.setenv("ULTRON_PILOT_WATCH", "1")
    assert cw.watch_setting() is True
    monkeypatch.setenv("ULTRON_PILOT_WATCH", "")
    assert cw.watch_setting() is False
    monkeypatch.delenv("ULTRON_PILOT_WATCH")
    assert cw.watch_setting() is False


def test_clean_reply_is_one_short_line():
    assert cw._clean_reply('  "Ahoj,\npridem o piatej."  ') == "Ahoj, pridem o piatej."
    assert len(cw._clean_reply("x" * 900)) == cw.MAX_REPLY
