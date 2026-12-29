"""Ultron's voice: a deep Edge neural voice plus a metallic, layered effect.

Used by the desktop app, the HUD (/v1/ultron/speak) and Telegram voice notes.
ponytail: plain numpy/scipy filters (comb + doubling + ring mod), no DSP library.
Tune with ULTRON_VOICE / ULTRON_PITCH / ULTRON_FX (0 = clean, 1 = default, 2 = heavy).
"""

from __future__ import annotations

import asyncio
import functools
import io
import os
import re
import threading

import numpy as np

from ultron import languages

VOICE = os.environ.get("ULTRON_VOICE", "en-US-ChristopherNeural")
PITCH = os.environ.get("ULTRON_PITCH", "-12Hz")
RATE = os.environ.get("ULTRON_RATE", "-6%")
# Hindi (Devanagari) read by an English voice comes out mangled: it gets a Hindi voice.
HINDI_VOICE = os.environ.get("ULTRON_HINDI_VOICE", languages.get("hi")["tts_voice"])
# Slovak read by an English voice comes out mangled too: it gets a Slovak voice.
SLOVAK_VOICE = os.environ.get("ULTRON_SLOVAK_VOICE", languages.get("sk")["tts_voice"])
# Hindi in Latin letters ("haan sir, koi aur baat") too: the model often writes it that
# way, and the Hindi voice reads it far better (Whisper check: 0.97 vs 0.78 match).
# ponytail: a word list, not a language model; grow it from what Ultron actually says.
_HINGLISH = set(languages.get("hi")["latin_words"])
_SLOVAK_WORDS = set(languages.get("sk")["latin_words"])

# The voice follows the language of the reply (1.4.2): a Slovak answer is read by
# a Slovak voice, an English one by an English voice of the chosen variant, and
# so on. One entry per language the HUD can speak; a full locale ("en-GB")
# beats the plain language ("en"). Tune any of them with ULTRON_VOICE_<LANG>,
# e.g. ULTRON_VOICE_ES or ULTRON_VOICE_EN_GB.
_VOICE_BY_LANG = {
    "sk": SLOVAK_VOICE,
    "hi": HINDI_VOICE,
    "en": VOICE,
    "en-GB": "en-GB-RyanNeural",
    "en-IN": "en-IN-PrabhatNeural",
    "pt": "pt-BR-AntonioNeural",
    "es": "es-ES-AlvaroNeural",
    "it": "it-IT-DiegoNeural",
}


def _voice_for_lang(key: str) -> str | None:
    env = os.environ.get("ULTRON_VOICE_" + key.replace("-", "_").upper())
    return env or _VOICE_BY_LANG.get(key)


def _locale_of(voice: str | None) -> str:
    """The locale a neural voice name starts with: 'sk-SK-LukasNeural' -> 'sk-SK'."""
    m = re.match(r"([a-z]{2,3}-[A-Z]{2})-", voice or "")
    return m.group(1) if m else ""


def voice_for(text: str, voice: str | None = None, lang: str | None = None) -> str:
    """Pick the neural voice for one reply.

    *lang* (a locale like 'sk-SK' or a plain 'sk') is the language of the reply
    when the caller knows it; without it the text itself decides for Hindi and
    Slovak (the two languages an English voice mangles beyond recognition) and
    English is the default. A hand-picked *voice* wins only for its own
    language: switch the conversation to another language and the voice
    follows the language instead of dragging the old voice along. When no
    voice is known for the reply's language, the default VOICE is the
    fallback.
    """
    locale = (lang or "").strip().replace("_", "-")
    if not locale:
        if is_hindi(text):
            locale = "hi-IN"
        elif is_slovak(text):
            locale = "sk-SK"
    if locale:
        base = locale.split("-")[0].lower()
        picked = _locale_of(voice)
        if voice and picked and picked.split("-")[0].lower() == base:
            return voice  # hand-picked, and it speaks this reply's language
        return (
            _voice_for_lang(locale)
            or _voice_for_lang(base)
            or voice
            or VOICE
        )
    return voice or VOICE
# Slovak diacritics folded to plain letters, so "prosím" matches "prosim".
_FOLD = str.maketrans("áäčďéíĺľňóôŕšťúýž", "aacdeillnoorstuyz")


def is_hindi(text: str) -> bool:
    """Devanagari, or mostly Hindi words written in Latin letters."""
    if re.search(languages.get("hi")["script"], text):
        return True
    words = re.findall(r"[a-z]+", text.lower())
    hits = sum(w in _HINGLISH for w in words)
    return hits >= 2 and hits >= 0.25 * len(words)


def is_slovak(text: str) -> bool:
    """Slovak diacritics with a Slovak word, or mostly Slovak words without them.

    One Slovak name in an English sentence doesn't make it Slovak (the frontend
    isSlovak rule), so a name like Rimavská Sobota keeps the English voice.
    """
    words = re.findall(r"[^\W\d_]+", text.lower(), re.UNICODE)
    if not words:
        return False
    hits = sum(w.translate(_FOLD) in _SLOVAK_WORDS for w in words)
    if re.search(languages.get("sk")["script"], text):
        return hits >= 1 or len(words) <= 3
    return hits >= 2 or (hits == 1 and len(words) <= 3)


def fx(audio: np.ndarray, sr: int, amount: float | None = None) -> np.ndarray:
    """Metallic resonance + a second, slightly late voice + a faint digital buzz."""
    from scipy.signal import butter, lfilter

    k = float(os.environ.get("ULTRON_FX", "1")) if amount is None else amount
    x = audio.mean(axis=1) if audio.ndim > 1 else audio
    x = x.astype(np.float32)
    if k <= 0:
        return x
    d = int(sr * 0.0085)  # ~118 Hz comb = hollow metal-mask ring
    a = np.zeros(d + 1)
    a[0], a[d] = 1.0, -0.5
    comb = lfilter([1.0], a, x)
    late = np.concatenate([np.zeros(int(sr * 0.021), np.float32), x])[
        : len(x)
    ]  # layered "many voices"
    b, a2 = butter(2, 260 / (sr / 2))
    low = lfilter(b, a2, x)
    t = np.arange(len(x)) / sr
    ring = x * np.sin(2 * np.pi * 46 * t)
    y = x + k * (0.32 * comb + 0.28 * late + 0.55 * low + 0.12 * ring)
    peak = float(np.max(np.abs(y))) or 1.0
    return (y / peak * 0.9).astype(np.float32)


def trim(audio: np.ndarray, sr: int) -> np.ndarray:
    """Cut the silence around a sentence down to a breath: Edge adds about a second,
    which was heard as Ultron being slow, before and between its sentences."""
    loud = np.flatnonzero(
        np.abs(audio if audio.ndim == 1 else audio.mean(axis=1)) > 0.01
    )
    if not len(loud):
        return audio
    return audio[max(0, loud[0] - int(sr * 0.03)) : loud[-1] + int(sr * 0.2)]


def warm() -> None:
    """Import the voice libraries in the background so the first reply isn't late.

    scipy.signal alone took ~40 s to import on a busy PC, and the HUD waited on
    it before speaking the first sentence after every server start.
    """

    def load() -> None:
        import edge_tts  # noqa: F401
        import scipy.signal  # noqa: F401
        import soundfile  # noqa: F401

    threading.Thread(target=load, name="ultron-voice-warm", daemon=True).start()


def synth(
    text: str, voice: str | None = None, lang: str | None = None
) -> tuple[np.ndarray, int]:
    """Text -> (mono float32 audio with the Ultron effect, sample rate). Needs internet
    (Edge TTS), about a second: short lines it says often ("Done.") are kept.
    The voice follows the reply's language — see voice_for."""
    voice = voice_for(text, voice, lang)
    if len(text) <= 60:
        return _short(text, voice)
    return _synth(text, voice)


@functools.lru_cache(maxsize=64)
def _short(text: str, voice: str | None) -> tuple[np.ndarray, int]:
    audio, sr = _synth(text, voice)
    audio.flags.writeable = False  # shared by every later caller
    return audio, sr


def _synth(text: str, voice: str | None) -> tuple[np.ndarray, int]:
    import edge_tts
    import soundfile as sf

    async def grab() -> bytes:
        buf = b""
        async for chunk in edge_tts.Communicate(
            text,
            voice or VOICE,
            rate=RATE,
            pitch=PITCH,
        ).stream():
            if chunk["type"] == "audio":
                buf += chunk["data"]
        return buf

    data, sr = sf.read(io.BytesIO(asyncio.run(grab())), dtype="float32")
    return fx(trim(data, sr), sr), sr


def wav_bytes(
    audio: np.ndarray, sr: int, fmt: str = "WAV", subtype: str | None = None
) -> bytes:
    import soundfile as sf

    out = io.BytesIO()
    sf.write(out, audio, sr, format=fmt, subtype=subtype)
    return out.getvalue()


if __name__ == "__main__":
    import sys

    sr = 24000
    tone = np.sin(2 * np.pi * 220 * np.arange(sr) / sr).astype(np.float32) * 0.5
    y = fx(tone, sr)
    assert (
        y.shape == tone.shape and np.max(np.abs(y)) <= 0.91 and not np.allclose(y, tone)
    )
    assert np.allclose(fx(tone, sr, 0), tone)
    assert is_hindi("Haan, sir, Vishal sir ne kiya hai. Koi aur baat?")
    assert is_hindi(
        "Aaj Hyderabad mein clear sky hai, temperature 23.7°C aur feels like 24.9°C."
    )
    assert is_hindi("नमस्ते सर")
    assert not is_hindi("It's 12:26 AM. Your latest email is from GitHub.")
    assert not is_hindi("Open my email and read the latest message to me.")
    assert is_slovak("Aké je dnes počasie v Bratislave?")
    assert is_slovak("zapni baterku a nastav hlasitost na 40")
    assert not is_slovak("Open my email and read the latest message to me.")
    assert not is_slovak("The news from Rimavská Sobota is in your inbox today.")
    # The voice follows the reply's language; a hand-picked voice only for its own.
    assert voice_for("Aké je dnes počasie?") == SLOVAK_VOICE
    assert voice_for("What is the weather today?") == VOICE
    assert voice_for("Hello.", lang="en-GB") == "en-GB-RyanNeural"
    assert voice_for("Dobrý deň.", lang="sk-SK") == SLOVAK_VOICE
    assert voice_for("Hola.", lang="es-ES") == "es-ES-AlvaroNeural"
    assert voice_for("Hello.", voice="sk-SK-LukasNeural", lang="en-US") == VOICE
    assert voice_for("Dobrý deň.", voice="sk-SK-LukasNeural", lang="sk-SK") == "sk-SK-LukasNeural"
    assert voice_for("Bonjour.", lang="fr-FR") == VOICE  # unknown language: default fallback
    print("ultron fx ok")
    if len(sys.argv) > 1:  # python -m ultron.ultron_voice out.wav "text"
        a, r = synth(
            sys.argv[2] if len(sys.argv) > 2 else "I am Ultron. How can I help, sir?"
        )
        open(sys.argv[1], "wb").write(wav_bytes(a, r))
        print("wrote", sys.argv[1])
