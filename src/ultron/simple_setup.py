"""Jednoduché nastavenie Ultronu — 3 otázky po slovensky (OpenUltron SK).

Autorov terminálový sprievodca (``ultron.first_run``) sa pýta na všetko;
toto sa pýta len na to, čo sa samo rozhodnúť nedá:

1. ktorú AI chceš (NVIDIA / OpenRouter / Gemini / len lokálne),
2. kľúč k nej (píše sa normálne, viditeľne — používateľ si to tak
   výslovne zvolil; Enter = ponechať ten, čo už je uložený),
3. či má Ultron hovoriť a počúvať po slovensky (predvolene áno).

Zvyšok doplní samo: najsilnejší nájdený Ollama model ako zálohu aj na
čítanie obrazovky a overený predvolený model providera. Zapisuje ten istý
``cloud-keys.env`` cez ``first_run.write_keys``, takže formát aj miesto sú
rovnaké ako pri veľkom setupe. Spúšťa ho ``Nastavenie.cmd``, resp.
``python -m ultron.launcher --simple-setup``.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from pathlib import Path

from ultron import first_run

Ask = Callable[[str], str]
Say = Callable[[str], None]

# číslo -> (popis, ULTRON_PROVIDER); "" = len lokálne, bez kľúča
CHOICES: tuple[tuple[str, str], ...] = (
    ("NVIDIA Nemotron (zadarmo, odporúčané)", "nvidia"),
    ("OpenRouter (zadarmo)", "openrouter"),
    ("Google Gemini (zadarmo)", "gemini"),
    ("Len lokálne — Ollama na tomto PC, bez kľúča", ""),
)

# Pri NVIDIA sa predvolený model mozgu nepoužije: Lightning míňa rozpočet na
# skryté uvažovanie a odpovedá prázdnym textom (overené na reálnom kľúči
# 2026-12-29). Super VL odpovedal správne a rýchlo.
RECOMMENDED_MODELS = {"nvidia": "nvidia/nemotron-3.5-super-vl-120b-a12b"}

SLOVAK_VALUES = {
    "ULTRON_STT_LANGUAGE": "sk",
    "ULTRON_REPLY_LANGUAGE": "Slovak",
    "ULTRON_VOICE": "sk-SK-LukasNeural",
    "ULTRON_DESKTOP_STT": "small",
}


def _params(name: str) -> float:
    """Parameter count from a model name ('qwen3.5:4b' -> 4, 'llama3.1:8b' -> 8)."""
    m = re.search(r"(\d+(?:\.\d+)?)\s*b\b", name.lower())
    return float(m.group(1)) if m else 0.0


def _rank(model: first_run.LocalModel) -> tuple[int, float, float]:
    """Newest qwen3.5 first (it also reads images), then size in parameters,
    then size on disk: qwen3.5:4b therefore beats both qwen3.5:2b and an
    older, bigger qwen2.5:7b as the default fallback."""
    family = 1 if model.name.lower().startswith("qwen3.5") else 0
    return (family, _params(model.name), model.size_gb)


def pick_local_models(
    models: list[first_run.LocalModel] | None,
) -> tuple[str, str]:
    """(fallback, vision) model names from what Ollama has; the first_run
    default when Ollama isn't answering or has nothing."""
    if not models:
        default = first_run.DEFAULT_LOCAL_MODEL
        return default, default
    fallback = max(models, key=_rank).name
    seeing = [m for m in models if m.vision]
    vision = max(seeing, key=_rank).name if seeing else fallback
    return fallback, vision


def build_values(
    provider: str,
    key: str | None,
    slovak: bool,
    existing: dict[str, str],
    models: list[first_run.LocalModel] | None,
) -> dict[str, str]:
    """The whole keys file after the 3 answers. ``key`` None keeps the saved
    one; the Slovak 'no' leaves the language settings as they are."""
    v = dict(existing)
    if provider:
        v["ULTRON_PROVIDER"] = provider
        if key is not None:
            v[first_run.providers()[provider][1]] = key
        v["ULTRON_API_BASE"] = ""
        v["ULTRON_BRAIN_MODEL"] = RECOMMENDED_MODELS.get(provider, "")
    else:  # local only, like the big setup: no provider settings at all
        for k in first_run.PROVIDER_KEYS:
            v[k] = ""
    if slovak:
        v.update(SLOVAK_VALUES)
    fallback, vision = pick_local_models(models)
    if models is not None:
        v["OMNIROUTE_LOCAL_FALLBACK"] = fallback
        v["ULTRON_VISION_MODEL"] = vision
    # A stored brain chain stays the setup (PC 1.4.2): fold the 3 answers
    # into it and re-derive the legacy keys from the chain, instead of
    # leaving legacy keys that a later migration would rebuild the chain
    # from — undoing what the user saved in Settings.
    first_run.fold_chain_pick(
        v,
        provider,
        v.get("ULTRON_BRAIN_MODEL", "") if provider else None,
        v.get("OMNIROUTE_LOCAL_FALLBACK", "") if models is not None else None,
    )
    return v


def _ano(ask: Ask, question: str, default: bool = True) -> bool:
    hint = "[Áno/nie]" if default else "[áno/Nie]"
    while True:
        a = ask(f"{question} {hint}: ").strip().lower()
        if not a:
            return default
        if a in ("a", "á", "áno", "ano", "y", "yes"):
            return True
        if a in ("n", "nie", "no"):
            return False


def _pick_provider(ask: Ask, say: Say, current: str) -> str:
    say("")
    say("1. otázka: S ktorou AI má Ultron myslieť?")
    for i, (label, _provider) in enumerate(CHOICES, 1):
        say(f"  {i}) {label}")
    default = next(
        (i for i, (_label, p) in enumerate(CHOICES, 1) if p == current), 1
    )
    while True:
        a = ask(f"Vyber 1-{len(CHOICES)} [{default}]: ").strip()
        if not a:
            return CHOICES[default - 1][1]
        if a.isdigit() and 1 <= int(a) <= len(CHOICES):
            return CHOICES[int(a) - 1][1]
        say(f"Napíš číslo od 1 do {len(CHOICES)}.")


def _ask_key(ask: Ask, say: Say, provider: str, current: str) -> str:
    base, key_name, _default = first_run.providers()[provider]
    url = next((c.url for c in first_run.CHOICES if c.provider == provider), "")
    if url:
        say(f"Kľúč zadarmo získaš tu: {url}")
    say("Kľúč sa pri písaní normálne zobrazí — je to tvoj počítač a tvoja voľba.")
    say("Napíš ho alebo vlož (Ctrl+V, pravý klik) a potvrď Enterom.")
    shown = first_run.mask(current) if current else ""
    prompt = f"{key_name} [Enter = ponechať {shown}]: " if current else f"{key_name}: "
    while True:
        key = ask(prompt).strip()
        if not key:
            return current
        if key == "-":
            return ""
        say("Kontrolujem kľúč...")
        ok = first_run.check_key(
            base, key, RECOMMENDED_MODELS.get(provider, "") or _default
        )
        if ok:
            say("  [OK] Kľúč funguje.")
            return key
        if ok is None:
            # Not a refusal: the check could not tell (network, a silent
            # service, a gateway quirk). Never a hard no — the user decides.
            say("  [!] Kľúč sa nepodarilo overiť — internet, alebo služba práve mlčí.")
            say("      Nie je to dôkaz, že je zlý.")
            if _ano(ask, "Uložiť ho aj napriek tomu?", True):
                return key
            continue
        say("  [X] Služba tento kľúč odmietla.")
        if not _ano(ask, "Zadať ho znova?", True):
            return key


def run_simple_setup(
    ask: Ask = input,
    say: Say = print,
) -> Path:
    """The 3 questions, the automatic rest, and the save. Returns the file.

    Every answer — the key included — is typed into the same plain, visible
    prompt: the hidden getpass prompt this used before swallows Ctrl+V and
    right-click paste in the Windows console, which is exactly how a good
    key ends up typed wrong (and then "refused")."""
    existing = first_run.read_keys()
    say("Nastavenie Ultronu")
    say("-------------------")
    say("Len 3 otázky — zvyšok doplním sám.")
    provider = _pick_provider(ask, say, existing.get("ULTRON_PROVIDER", ""))
    key: str | None = None
    if provider:
        say("")
        say("2. otázka: Tvoj API kľúč k tejto AI.")
        current = existing.get(first_run.providers()[provider][1], "")
        key = _ask_key(ask, say, provider, current)
    say("")
    say("3. otázka: Slovenčina?")
    slovak = _ano(ask, "Má Ultron počúvať a odpovedať po slovensky?", True)

    if first_run.cloud_only(existing):
        # Cloud-only (1.4.2): the local model is switched off on purpose —
        # Ollama is not probed and the local picks stay as they are.
        models = None
        say("")
        say("Lokálny model je vypnutý (len cloud) — Ollamu nekontrolujem, zálohu nechávam, ako je.")
    else:
        models = first_run.ollama_list(existing.get("OLLAMA_HOST") or None)
    if models:
        fallback, vision = pick_local_models(models)
        say("")
        say(f"Ollama nájdená: záloha aj čítanie obrazovky = {fallback if fallback == vision else f'{fallback} / {vision}'}.")
    elif models is None and not first_run.cloud_only(existing):
        say("")
        say("Ollama teraz neodpovedá — zálohu nechávam, ako je.")
    values = build_values(provider, key, slovak, existing, models)
    path = first_run.write_keys(values)
    say("")
    say(f"[OK] Uložené do {path}")
    say("Hotovo. Ultron spustíš dvojklikom na Start Ultron.cmd.")
    return path
