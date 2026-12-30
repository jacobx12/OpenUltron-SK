"""Small opt-in preference shared by the Windows tray process and local HUD."""

from __future__ import annotations

import os
import threading
from pathlib import Path
from tempfile import NamedTemporaryFile

from ultron.core.paths import get_config_dir

PREF = get_config_dir() / "slovak-voice.txt"
VOICES = {
    "offline": "offline",
    "lukas": "sk-SK-LukasNeural",
    "viktoria": "sk-SK-ViktoriaNeural",
}


def choice() -> str:
    try:
        value = PREF.read_text(encoding="utf-8").strip()
    except OSError:
        return "lukas" if os.environ.get("ULTRON_SK_START") == "1" else ""
    return value if value in VOICES else ""


def save(value: str) -> None:
    if value and value not in VOICES:
        raise ValueError("Invalid voice")
    PREF.parent.mkdir(exist_ok=True, parents=True)
    with NamedTemporaryFile(mode="w", dir=PREF.parent, delete=False) as handle:
        handle.write(value)
    try:
        os.replace(handle.name, PREF)
    finally:
        Path(handle.name).unlink(missing_ok=True)


def stt_model() -> str:
    model = os.environ.get("ULTRON_DESKTOP_STT", "base.en")
    return "small" if choice() and model.endswith(".en") else model


_LABELS = {
    "Checking...": "Kontrola nastavení…",
    "Ultron is already running: opening its window.": "Ultron už beží. Otváram jeho okno.",
    "[!] An Ultron copy is running but isn't working (no server).": "[!] Ultron je spustený, ale server neodpovedá.",
    "    It has to stop before Ultron can start again.": "    Pred ďalším spustením musíš túto kópiu ukončiť.",
    "  Stopped.": "  Zastavené.",
    "Starting Ultron (the first start can take a minute)...": "Spúšťam Ultron. Prvé spustenie môže chvíľu trvať…",
    '[OK] Ultron is running. Say "Ultron", or click the orb.': "[OK] Ultron beží. Povedz „Ultron“ alebo klikni na guľu.",
    "     The tray icon (near the clock) has Quit and other options.": "     Ponuku vrátane ukončenia nájdeš pri hodinách.",
    "  [!] No cloud AI set up, and OmniRoute isn't installed: local model only": "  [!] Cloud a OmniRoute nie sú nastavené. Použije sa lokálny model.",
    "  [!] The Ultron window's packages aren't installed": "  [!] Chýbajú balíky rozhrania. Spusti INSTALOVAT.cmd.",
    "  [!] Node.js isn't on PATH: the Ultron window can't open": "  [!] Nenašiel som Node.js. Skontroluj inštaláciu a otvor nové okno CMD.",
    "No cloud brain set up: answering from the local model": "Cloud nie je nastavený. Odpovedá lokálny model.",
    "The Ultron server isn't running": "Server Ultron nie je spustený.",
    "Ultron didn't start. The lines above say why; desktop.log and": "Spustenie zlyhalo. Pozri chybu vyššie a súbory desktop.log a",
    "Open Ultron": "Otvoriť Ultron",
    "Hide this widget": "Skryť miniaplikáciu",
    "Floating widget": "Plávajúca miniaplikácia",
    'Listening ("Ultron")': "Počúvanie („Ultron“)",
    "Private voice (offline, robotic)": "Súkromný hlas (offline, robotický)",
    "Microphone": "Mikrofón",
    "Start with Windows": "Spúšťať so systémom Windows",
    "Start at login": "Spúšťať pri prihlásení",
    "Start Ollama with Ultron": "Spúšťať Ollamu s Ultronom",
    "Pilot mode (I drive the PC)": "Režim Pilot (ovládanie počítača)",
    "Support Ultron": "Podporiť Ultron",
    "Quit Ultron": "Ukončiť Ultron",
    "checking…": "overujem…",
    "local (this PC answers)": "lokálny model (tento počítač)",
    "hybrid (cloud, then local)": "hybridný režim (cloud a potom lokálny model)",
    "no brain (see desktop.log)": "model nedostupný (pozri desktop.log)",
    'Ultron: say "Ultron"': "Povedz „Ultron“",
    "Ultron: listening for your follow-up": "Ultron čaká na ďalšiu otázku",
    "Ultron: hearing you": "Ultron počúva",
    "Ultron: thinking": "Ultron premýšľa",
    "Ultron: speaking": "Ultron hovorí",
    "Ultron: microphone off": "Mikrofón je vypnutý",
    "Ultron: microphone problem (see desktop.log)": "Chyba mikrofónu (pozri desktop.log)",
    "Ultron: starting up": "Ultron sa spúšťa",
    "Ultron: couldn't start (see desktop.log)": "Spustenie zlyhalo (pozri desktop.log)",
    "Ultron online.": "Ultron je pripravený.",
    "Yes, sir?": "Áno, počúvam.",
    "Done.": "Hotovo.",
    "Cancelled.": "Zrušené.",
    "Brain": "Model",
}


def label(text: str) -> str:
    return _LABELS.get(text, text) if choice() else text


# eSpeak NG is an optional local fallback. Its synchronous C API shares one
# callback and voice across all calls in the process.
_speech_lock = threading.Lock()
_engine = None


def offline(text: str):
    import ctypes as c

    import espeakng_loader as loader
    import numpy as np

    from ultron.ultron_voice import fx

    global _engine
    with _speech_lock:
        if _engine is None:
            lib = loader.load_library()
            sr = lib.espeak_Initialize(2, 0, os.fsencode(loader.get_data_path()), 0)
            if sr <= 0 or lib.espeak_SetVoiceByName(b"sk") != 0:
                raise RuntimeError("Slovak eSpeak voice unavailable")
            _engine = lib, sr
        lib, sr = _engine
        chunks = []

        @c.CFUNCTYPE(c.c_int, c.c_void_p, c.c_int, c.c_void_p)
        def collect(data, count, _events):
            if data and count > 0:
                chunks.append(c.string_at(data, count * 2))
            return 0

        lib.espeak_SetSynthCallback(collect)
        try:
            raw = text.encode("utf-8")
            code = lib.espeak_Synth(
                raw, c.c_size_t(len(raw) + 1), 0, 1, 0, 1, None, None
            )
            if code or not chunks:
                raise RuntimeError("Slovak speech unavailable")
        finally:
            lib.espeak_SetSynthCallback(None)
        signal = (
            np.frombuffer(b"".join(chunks), dtype=np.int16).astype(np.float32) / 32768
        )
        return fx(signal, sr), sr


def speak(text: str, selected: str):
    from ultron import ultron_voice

    if selected != "offline":
        try:
            return ultron_voice.synth(text, VOICES[selected])
        except Exception:
            import logging

            logging.getLogger(__name__).warning(
                "Online Slovak voice unavailable, using local speech"
            )
    return offline(text)
