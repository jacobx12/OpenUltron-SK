"""Slovak setup for Windows. No API credentials in shell arguments or team files."""

from __future__ import annotations

import asyncio
import getpass
import json
import os
import re
import tempfile

import httpx
from pydantic import TypeAdapter, ValidationError

from ultron import first_run, slovak
from ultron.core.paths import get_config_dir
from ultron.server import team

NAMES = {
    "ollama": "Ollama – model na PC",
    "openrouter": "OpenRouter",
    "gemini": "Google Gemini",
    "nvidia": "NVIDIA",
    "openai": "OpenAI",
    "claude": "Anthropic Claude",
    "deepseek": "DeepSeek",
    "glm": "Z.ai GLM",
    "omniroute": "OmniRoute – smerovač modelov",
}
ROLES = ["Koordinátor", "Analytik", "Oponent", "Vývojár", "Tester", "Editor"]


def menu(title, entries):
    print("\n" + title)
    for i, label in enumerate(entries, 1):
        print(f"  {i}. {label}")
    print("  0. Späť")
    while True:
        v = input("Tvoja voľba: ").strip()
        if v in [str(n) for n in range(len(entries) + 1)]:
            return int(v) - 1
        print("Vyber číslo zo zoznamu.")


def choose_provider(cloud=False):
    options = [p for p in NAMES if not cloud or p not in {"ollama", "omniroute"}]
    eps = team._endpoints(False)
    i = menu(
        "Vyber službu",
        [
            NAMES[p] + ("  [chýba kľúč]" if not eps[p].available else "")
            for p in options
        ],
    )
    return options[i] if i >= 0 else None


def add_key(provider):
    p = provider
    _, var, _ = first_run.providers()[p]
    link = next(c.url for c in first_run.CHOICES if c.provider == p)
    print(f"Vytvor si kľúč na {link}. Môžu sa účtovať poplatky.")
    print(
        "Uloží sa lokálne do", first_run.keys_file(), "ako bežný text. Súbor nezdieľaj."
    )
    value = getpass.getpass("Vlož kľúč (nebude ho vidieť), Enter zruší: ").strip()
    if not value:
        return False
    if not re.fullmatch(r"[!-~]{6,1024}", value):
        print("Neplatný formát kľúča.")
        return False
    keys = first_run.read_keys()
    if keys.get(var) and input("Nahradiť existujúci kľúč? [a/N] ").lower() != "a":
        return False
    first_run.write_keys({**keys, var: value})
    print("Kľúč uložený. Over ho v ponuke 5.")
    return True


def choose_model():
    p = choose_provider()
    if not p:
        return None
    ep = team._endpoints(False)[p]
    if not ep.available and not add_key(p):
        return None
    ep = team._endpoints(False)[p]
    print(f"Predvolený model: {ep.default}")
    i = menu(
        "Ako vybrať model?",
        ["Použiť predvolený", "Načítať dostupné modely", "Zadať presné ID ručne"],
    )
    if i < 0:
        return None
    model = ep.default
    if i == 1:
        try:
            r = httpx.get(ep.base + "/models", headers=ep.headers, timeout=12)
            r.raise_for_status()
            ids = sorted(
                {
                    x["id"]
                    for x in r.json()["data"]
                    if re.fullmatch(team._MODEL, x["id"])
                }
            )
        except (httpx.HTTPError, ValueError, TypeError, KeyError):
            ids = []
        if len(ids) > 30:
            phrase = (
                input("Filter (napr. :free alebo gemma, Enter zobrazí všetky): ")
                .strip()
                .lower()
            )
            ids = [v for v in ids if phrase in v.lower()]
        if not ids:
            print(
                "Bez výsledkov. Skontroluj pripojenie, API kľúč alebo zadaj ID ručne."
            )
            return None
        index = menu("Dostupné modely", ids)
        if index < 0:
            return None
        model = ids[index]
    if i == 2:
        model = input("ID modelu: ").strip()
    if re.match(r"^(sk-|nvapi-|AIza|AQ\.)", model):
        print("Sem patrí ID modelu, nie tajný kľúč.")
        return None
    return team.Target(provider=p, model=model)


def primary():
    target = choose_model()
    if not target:
        return
    p = target.provider
    keys = first_run.read_keys()
    if p == "ollama":
        if keys.get("ULTRON_BRAINS") and input(
            "Prepnúť bežný chat iba na Ollamu a vyradiť cloudové modely z reťaze? [a/N] "
        ).strip().lower() != "a":
            return
        print(
            "Týmto nastavíš lokálny model aj pre tím. Ak je spustený OmniRoute, bežné odpovede môžu stále použiť cloud. V aplikácii vyber Iba lokálne."
        )
        keys["OMNIROUTE_LOCAL_FALLBACK"] = target.model
    keys["ULTRON_PROVIDER"] = p if p not in {"ollama", "omniroute"} else ""
    keys["ULTRON_BRAIN_MODEL"] = "" if p == "ollama" else target.model
    if p == "omniroute":
        keys["OMNIROUTE_MODEL"] = target.model
    if p == "ollama" and not keys.get("ULTRON_BRAINS"):
        keys["ULTRON_BRAINS"] = json.dumps(
            [{"provider": "local", "model": target.model, "enabled": True}]
        )
    first_run.fold_chain_pick(
        keys,
        keys["ULTRON_PROVIDER"],
        None if p == "ollama" else target.model,
        target.model if p == "ollama" else None,
    )
    from ultron.server.ultron_brain import parse_chain

    slots = parse_chain(keys.get("ULTRON_BRAINS", "")) or []
    if keys.get("ULTRON_API_BASE") and not any(s["provider"] == "custom" for s in slots):
        keys["ULTRON_SK_PREVIOUS_BASE"] = keys.pop("ULTRON_API_BASE")
    first_run.write_keys(keys)
    print(
        "Uložené. Po zmene hlavného modelu ukonči Ultron cez ikonu pri hodinách a spusti ho znovu."
    )


def create_team():
    count = menu("Počet agentov", [str(i) for i in range(2, 7)])
    if count < 0:
        return
    members = []
    for i in range(count + 2):
        role = (
            input(f"Agent {i + 1}, názov roly [Enter = {ROLES[i]}]: ").strip()
            or ROLES[i]
        )
        target = choose_model()
        if not target:
            print("Zostava sa nezmenila.")
            return
        members.append(team.Member(role=role, **target.model_dump()))
    home = get_config_dir()
    home.mkdir(exist_ok=True, parents=True)
    with tempfile.NamedTemporaryFile(dir=home, delete=False) as f:
        f.write(TypeAdapter(list[team.Member]).dump_json(members, indent=2))
    os.replace(f.name, home / "team-preset.json")
    print("V aplikácii otvor Tím agentov a vyber Načítať tím z CMD.")


async def verify(target):
    ep = team._endpoints(False)[target.provider]
    try:
        async with httpx.AsyncClient(timeout=35) as client:
            await team._complete(
                client, ep, target, "Answer briefly.", "Reply with OK.", 400
            )
        print("Model odpovedal.")
    except Exception as exc:
        print("Overenie zlyhalo:", team._error(exc))


def main():
    if not first_run.keys_file().exists():
        first_run.ensure(interactive=False, say=lambda _text: None)
    print("\nOPEN ULTRON   /   Nastavenia pre Windows")
    while True:
        keys = first_run.read_keys()
        print(
            "\nHlavný poskytovateľ:",
            keys.get("ULTRON_PROVIDER") or "OmniRoute / Ollama",
        )
        print(
            "Model:",
            keys.get("ULTRON_BRAIN_MODEL")
            or keys.get("OMNIROUTE_LOCAL_FALLBACK")
            or "automatický",
        )
        print(
            "Slovenský hlas:",
            {"lukas": "Lukáš", "viktoria": "Viktória", "offline": "lokálny"}.get(
                slovak.choice(), "vypnutý"
            ),
        )
        v = menu(
            "Čo chceš nastaviť?",
            [
                "Slovenčina a hlas",
                "Pridať kľúč API",
                "Vybrať hlavný model",
                "Zostaviť tím agentov",
                "Otestovať model (1 požiadavka API)",
                "Skontrolovať inštaláciu",
            ],
        )
        try:
            if v < 0:
                return
            if v == 0:
                n = menu(
                    "Slovenský hlas",
                    [
                        "Lukáš – online, záloha offline",
                        "Viktória – online, záloha offline",
                        "Iba offline – bez odoslania textu do služby hlasu",
                        "Vypnúť slovenčinu",
                    ],
                )
                if n >= 0:
                    slovak.save(["lukas", "viktoria", "offline", ""][n])
                    print("Uložené. Ak je okno otvorené, obnov ho pomocou Ctrl+R.")
            elif v == 1:
                p = choose_provider(True)
                if p:
                    add_key(p)
            elif v == 2:
                primary()
            elif v == 3:
                create_team()
            elif v == 4:
                target = choose_model()
                if target:
                    asyncio.run(verify(target))
            elif v == 5:
                from ultron import launcher

                launcher.report(
                    launcher.check_ai(keys)
                    + launcher.check_local(keys)
                    + launcher.check_install()
                )
        except ValidationError:
            print("Skontroluj ID modelu alebo názov roly.")
        except OSError:
            print("Súbor sa nepodarilo uložiť. Skontroluj oprávnenia.")


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        print("\nKoniec.")
