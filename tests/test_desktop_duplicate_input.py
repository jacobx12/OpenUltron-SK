"""1.4.2: the hands-free loop answered the same spoken sentence several times
in a row (the HUD showed one question and one near-identical answer 4x).
Ears._hear now runs every transcription through a DuplicateFilter: the same
normalized sentence inside a short window is processed once, and a repeat
while Ultron is speaking is dropped too. After the window it passes again.
"""

from __future__ import annotations

import threading
import time

import numpy as np
import pytest

ultron_desktop = pytest.importorskip("ultron.ultron_desktop")


def test_same_sentence_twice_in_window_accepted_once():
    f = ultron_desktop.DuplicateFilter()
    assert f.accept("You OK, what is the problem?", now=100.0)
    assert not f.accept("You OK, what is the problem?", now=103.0)
    # Case/punctuation/spacing differences are the same sentence.
    assert not f.accept("you ok,  what is the problem", now=105.0)
    assert not f.accept("Ultron, you OK — what is the problem?!", now=107.0)


def test_same_sentence_after_window_passes_again():
    f = ultron_desktop.DuplicateFilter()
    assert f.accept("What time is it?", now=100.0)
    assert not f.accept("What time is it?", now=100.0 + ultron_desktop.DEDUP_WINDOW_S - 1)
    assert f.accept("What time is it?", now=100.0 + ultron_desktop.DEDUP_WINDOW_S + 1)


def test_repeat_while_speaking_dropped_even_after_window():
    f = ultron_desktop.DuplicateFilter()
    assert f.accept("What time is it?", now=100.0)
    assert not f.accept("What time is it?", speaking=True, now=10_000.0)
    # A different sentence while speaking is not the filter's business
    # (barge-in / stop are handled before it).
    assert f.accept("Open my email", speaking=True, now=10_000.0)


def test_different_sentences_and_empty_input():
    f = ultron_desktop.DuplicateFilter()
    assert f.accept("First question", now=1.0)
    assert f.accept("Second question", now=1.5)
    assert not f.accept("   ", now=2.0)
    assert not f.accept("?!", now=2.0)


class _Mouth:
    speaking = False

    def echo(self, text):
        return False

    def say(self, text):
        pass

    def stop(self):
        pass


class _Brain:
    def __init__(self):
        self.asked = []

    def ask(self, text):
        self.asked.append(text)
        return ""


class _App:
    def __init__(self):
        self.s = {"pause_s": 0.01}
        self.mouth = _Mouth()
        self.brain = _Brain()
        self.conversing = False

    def set_state(self, state):
        pass


class _Stream:
    def read(self, n):
        return np.zeros((n, 1), dtype=np.int16), None


class _Stt:
    def __init__(self, text):
        self.text = text

    def transcribe(self, audio, **kwargs):
        seg = type("Seg", (), {"text": self.text})()
        return [seg], None


def _hear_once(ears, text):
    ears._hear(_Stream(), _Stt(text), [np.zeros(4, dtype=np.int16)], 100.0, wake_word=False)
    # Brain.ask runs on its own thread; give it a moment to land.
    deadline = time.time() + 2
    while time.time() < deadline:
        if not any(t.name.startswith("Thread") and t.is_alive() for t in threading.enumerate()):
            break
        time.sleep(0.01)


def test_reply_language_for_the_voice(monkeypatch):
    # The configured reply language wins; otherwise Slovak is told from the
    # message itself, and an English message leaves the choice to the voice
    # module (None).
    monkeypatch.delenv("ULTRON_REPLY_LANGUAGE", raising=False)
    assert ultron_desktop._reply_language_for("Aké je dnes počasie?") == "sk"
    assert ultron_desktop._reply_language_for("What is the weather today?") is None
    monkeypatch.setenv("ULTRON_REPLY_LANGUAGE", "Slovak")
    assert ultron_desktop._reply_language_for("What is the weather today?") == "sk"
    monkeypatch.setenv("ULTRON_REPLY_LANGUAGE", "English")
    assert ultron_desktop._reply_language_for("Aké je dnes počasie?") == "en"


def test_hear_dispatches_same_final_result_once(monkeypatch):
    monkeypatch.setattr(ultron_desktop, "owner_voice", lambda audio: True)
    app = _App()
    ears = ultron_desktop.Ears(app)
    _hear_once(ears, "You OK, what is the problem?")
    _hear_once(ears, "You OK, what is the problem?")
    assert app.brain.asked == ["You OK, what is the problem?"]
    # After the dedup window the same question is a new question again.
    ears._heard_filter._last_at -= ultron_desktop.DEDUP_WINDOW_S + 1
    _hear_once(ears, "You OK, what is the problem?")
    assert app.brain.asked == ["You OK, what is the problem?"] * 2
