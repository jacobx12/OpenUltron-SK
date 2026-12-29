"""Ultron's voice: quick to start, without redoing what it says often."""

import numpy as np
import pytest

from ultron import ultron_voice as v

SR = 24000


def test_trim_leaves_a_breath_around_the_words():
    words = np.full(SR, 0.5, np.float32)
    quiet = np.zeros(SR // 2, np.float32)
    out = v.trim(np.concatenate([quiet, words, quiet]), SR)
    assert len(out) / SR == pytest.approx(1.23, abs=0.01)
    assert len(v.trim(quiet, SR)) == len(quiet)  # nothing said: nothing to cut


def test_voice_follows_the_reply_language():
    # Slovak / Hindi are told from the text itself (an English voice mangles them).
    assert v.voice_for("Aké je dnes počasie?") == v.SLOVAK_VOICE
    assert v.voice_for("नमस्ते सर") == v.HINDI_VOICE
    assert v.voice_for("What is the weather today?") == v.VOICE
    # A known reply language wins, with the English variant respected.
    assert v.voice_for("Hello.", lang="en-GB") == "en-GB-RyanNeural"
    assert v.voice_for("Hello.", lang="en-IN") == "en-IN-PrabhatNeural"
    assert v.voice_for("Hello.", lang="en-US") == v.VOICE
    assert v.voice_for("Dobrý deň.", lang="sk-SK") == v.SLOVAK_VOICE
    assert v.voice_for("Hola.", lang="es-ES") == "es-ES-AlvaroNeural"
    assert v.voice_for("Ciao.", lang="it-IT") == "it-IT-DiegoNeural"
    assert v.voice_for("Olá.", lang="pt-BR") == "pt-BR-AntonioNeural"
    # No voice known for the language: the default voice is the fallback.
    assert v.voice_for("Bonjour.", lang="fr-FR") == v.VOICE


def test_handpicked_voice_only_counts_for_its_own_language():
    assert v.voice_for("Dobrý deň.", voice="sk-SK-LukasNeural", lang="sk-SK") == "sk-SK-LukasNeural"
    # The conversation switched to English: the Slovak hand-picked voice does not follow.
    assert v.voice_for("Hello.", voice="sk-SK-LukasNeural", lang="en-US") == v.VOICE
    assert v.voice_for("Hello.", voice="en-GB-RyanNeural", lang="en-GB") == "en-GB-RyanNeural"


def test_only_short_lines_are_kept(monkeypatch):
    made = []

    def synth(text, voice):
        made.append(text)
        return np.zeros(4, np.float32), SR

    monkeypatch.setattr(v, "_synth", synth)
    v._short.cache_clear()
    for text in ("Done.", "Done.", "long " * 20, "long " * 20):
        v.synth(text)
    v._short.cache_clear()
    assert made == ["Done.", "long " * 20, "long " * 20]
