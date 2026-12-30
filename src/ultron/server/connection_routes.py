"""Graphical "AI and connection" settings for the HUD (OpenUltron SK edition).

The console setup (``ultron.first_run``) asks everything in a terminal; this
router backs the Settings page section instead: pick a provider, paste a key,
test it, pick a model, flip Slovenčina on, fill in Gmail, choose the Ollama
fallback — and Save writes the very same ``~/.openjarvis/cloud-keys.env`` the
console setup writes, through ``first_run.read_keys``/``write_keys``, so the
two can never drift apart.

Secrets are only ever returned masked (``first_run.mask``), and a key sent to
the test endpoint goes to that provider and nowhere else.
"""

from __future__ import annotations

import json
import os
import time

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict

from ultron import first_run
from ultron.server.ultron_brain import (
    LOCAL_PROVIDER,
    MAX_BRAINS,
    PROVIDERS,
    cloud_only_mode,
    migrate_chain,
    parse_chain,
)

router = APIRouter()

# The order the Settings page offers them in: the free ones first.
PROVIDER_ORDER = (
    "nvidia",
    "openrouter",
    "gemini",
    "glm",
    "openai",
    "claude",
    "deepseek",
    "custom",
)

# What this edition pre-fills instead of the brain's own default. NVIDIA's
# default Lightning model spends its budget on hidden reasoning and answers
# with empty text (measured on a real key, 2026-12-29); the Super VL model
# answered correctly and fast, so it is the pre-filled choice here.
RECOMMENDED_MODELS = {"nvidia": "nvidia/nemotron-3.5-super-vl-120b-a12b"}

# One click writes all four: Slovak listening, Slovak replies, the Slovak
# neural voice, and the multilingual Whisper model (the default base.en
# understands English only).
SLOVAK_VALUES = {
    "ULTRON_STT_LANGUAGE": "sk",
    "ULTRON_REPLY_LANGUAGE": "Slovak",
    "ULTRON_VOICE": "sk-SK-LukasNeural",
    "ULTRON_DESKTOP_STT": "small",
}


# Atlas Cloud is not a brain provider (the brain cannot think with it
# directly), but its models are picked in the Cloud Models panel and the
# cloud router reads ATLASCLOUD_API_KEY from the very same keys file — so
# the key is saved and tested here too, as a key-only entry, never as
# ULTRON_PROVIDER.
ATLAS_BASE = "https://api.atlascloud.ai/v1"
ATLAS_KEY_NAME = "ATLASCLOUD_API_KEY"
ATLAS_MODEL = "atlascloud/openai/gpt-4.1-mini"  # as the panel lists it
ATLAS_MODEL_FACING = "openai/gpt-4.1-mini"  # as the gateway knows it


def recommended_model(provider: str) -> str:
    if provider in RECOMMENDED_MODELS:
        return RECOMMENDED_MODELS[provider]
    return PROVIDERS.get(provider, ("", "", ""))[2]


def _chain_state(v: dict[str, str]) -> list[dict]:
    """The brain chain the page edits: the stored chain, or the migrated
    legacy setup when none is stored yet — the slots simply show filled,
    nothing announces itself. Each slot carries its provider's key state,
    so the page can show the key is saved without ever unmasking it."""
    by_name = {p["name"]: p for p in connection_providers(v)}
    out = []
    for slot in parse_chain(v.get("ULTRON_BRAINS", "")) or migrate_chain(v):
        info = by_name.get(slot["provider"])
        out.append(
            {
                **slot,
                # Always present for the page, even when the stored slot
                # predates the field (parse_chain keeps it only when set).
                "instructions": slot.get("instructions", ""),
                "key_set": bool(info and info["key_set"]),
                "key_masked": info["key_masked"] if info else "",
                "key_name": info["key_name"] if info else "",
            }
        )
    return out


def connection_providers(v: dict[str, str]) -> list[dict]:
    providers = []
    for name in PROVIDER_ORDER:
        base, key_name, default_model = PROVIDERS[name]
        key = v.get(key_name, "")
        providers.append(
            {
                "name": name,
                "key_name": key_name,
                "key_set": bool(key),
                "key_masked": first_run.mask(key) if key else "",
                "default_model": default_model,
                "recommended_model": recommended_model(name),
                "base_url": base,
            }
        )
    return providers


def connection_state(values: dict[str, str] | None = None) -> dict:
    """Everything the section shows, with every secret masked."""
    v = first_run.read_keys() if values is None else values
    providers = connection_providers(v)
    host = v.get("OLLAMA_HOST", "")
    # Cloud-only (1.4.2): the local model is off on purpose — don't even
    # probe Ollama for the Settings page; an empty list says "none here".
    models = [] if cloud_only_mode(v) else first_run.ollama_list(host or None)
    gmail_password = v.get("GMAIL_APP_PASSWORD", "")
    atlas_key = v.get(ATLAS_KEY_NAME, "")
    return {
        "provider": v.get("ULTRON_PROVIDER", ""),
        "brain_model": v.get("ULTRON_BRAIN_MODEL", ""),
        "api_base": v.get("ULTRON_API_BASE", ""),
        "providers": providers,
        "brains": _chain_state(v),
        "vision": {
            "provider": v.get("ULTRON_VISION_PROVIDER", ""),
            "model": v.get("ULTRON_VISION_CLOUD_MODEL", ""),
        },
        "extra_keys": [
            {
                "name": "atlascloud",
                "key_name": ATLAS_KEY_NAME,
                "key_set": bool(atlas_key),
                "key_masked": first_run.mask(atlas_key) if atlas_key else "",
                "base_url": ATLAS_BASE,
                "default_model": ATLAS_MODEL,
            }
        ],
        "slovak": all(v.get(k) == val for k, val in SLOVAK_VALUES.items()),
        "pilot": {
            "confirm": v.get("ULTRON_PILOT_CONFIRM") == "1",
            "muted": v.get("ULTRON_PILOT_MUTED") == "1",
        },
        "gmail_address": v.get("GMAIL_ADDRESS", ""),
        "gmail_password_set": bool(gmail_password),
        "gmail_password_masked": (
            first_run.mask(gmail_password, is_password=True) if gmail_password else ""
        ),
        "ollama": {
            "host": host,
            "reachable": models is not None,
            "models": [
                {"name": m.name, "size_gb": m.size_gb, "vision": m.vision}
                for m in models or []
            ],
            "fallback": v.get("OMNIROUTE_LOCAL_FALLBACK", ""),
            "vision_model": v.get("ULTRON_VISION_MODEL", ""),
        },
    }


class BrainSlotIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider: str  # a PROVIDERS name, "" (OmniRoute) or "local" (Ollama)
    model: str = ""
    enabled: bool = True
    # The user's own instructions for this one brain ("Vlastné pokyny");
    # empty = the brain gets no extra instructions, as before the field.
    instructions: str = ""


class ConnectionSave(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider: str | None = None  # "" = local only (Ollama)
    api_key: str | None = None  # for the provider; None keeps, "" clears
    api_key_provider: str | None = None  # file api_key under this provider
    # instead of the brain provider (the Cloud Models panel saves keys for
    # providers the brain is not currently using)
    atlascloud_api_key: str | None = None  # key-only; None keeps, "" clears
    brain_model: str | None = None
    api_base: str | None = None
    brains: list[BrainSlotIn] | None = None  # the chain, in priority order
    vision_provider: str | None = None  # "" clears the vision pick
    vision_model: str | None = None
    slovak: bool | None = None
    pilot_confirm: bool | None = None
    pilot_muted: bool | None = None
    gmail_address: str | None = None
    gmail_app_password: str | None = None  # None keeps, "" clears
    ollama_fallback: str | None = None
    ollama_vision_model: str | None = None


def _apply_brains(values: dict[str, str], slots: list[BrainSlotIn]) -> None:
    """Write the chain, and keep the legacy keys in step with it: the
    launcher's start print, the doctor and the console setup still read
    ULTRON_PROVIDER / ULTRON_BRAIN_MODEL / OMNIROUTE_LOCAL_FALLBACK, so
    they follow the first cloud slot and the first local slot."""
    if len(slots) > MAX_BRAINS:
        raise ValueError(f"At most {MAX_BRAINS} brains")
    clean = []
    for slot in slots:
        provider = slot.provider.strip().lower()
        if provider != LOCAL_PROVIDER and provider and provider not in PROVIDERS:
            raise ValueError(f"Unknown provider '{slot.provider}'")
        clean_slot: dict = {
            "provider": provider,
            "model": slot.model.strip(),
            "enabled": bool(slot.enabled),
        }
        # Instructions are stored only when written: an untouched chain
        # keeps exactly the JSON shape it always had.
        if slot.instructions.strip():
            clean_slot["instructions"] = slot.instructions.strip()
        clean.append(clean_slot)
    values["ULTRON_BRAINS"] = json.dumps(clean, ensure_ascii=False)
    cloud = next((s for s in clean if s["provider"] != LOCAL_PROVIDER), None)
    if cloud is not None:
        values["ULTRON_PROVIDER"] = cloud["provider"]
        values["ULTRON_BRAIN_MODEL"] = cloud["model"]
    else:
        values["ULTRON_PROVIDER"] = ""
        values["ULTRON_BRAIN_MODEL"] = ""
    local = next((s for s in clean if s["provider"] == LOCAL_PROVIDER), None)
    if local is not None:
        values["OMNIROUTE_LOCAL_FALLBACK"] = local["model"]


def _fold_legacy_pick(
    stored: list[dict], save: ConnectionSave
) -> list[BrainSlotIn]:
    """A legacy-shaped brain pick (provider / brain_model / ollama_fallback
    with no chain in the save — the model palette's "set as default")
    folded INTO the stored chain: the pick becomes slot 1 (switched on,
    the previous brains keep their places behind it, no duplicate), and a
    fallback pick renames the chain's local slot. Nothing here invents a
    model: a field the save doesn't carry keeps the chain's own value."""
    slots = [
        BrainSlotIn(
            provider=s["provider"],
            model=s["model"],
            enabled=s["enabled"],
            instructions=s.get("instructions", ""),
        )
        for s in stored
    ]
    if save.provider is not None or save.brain_model is not None:
        if save.provider is not None:
            provider = save.provider.strip().lower()
            if provider and provider not in PROVIDERS:
                raise ValueError(f"Unknown provider '{save.provider}'")
        else:
            provider = next(
                (s.provider for s in slots if s.provider != LOCAL_PROVIDER), ""
            )
        if save.brain_model is not None:
            model = save.brain_model.strip()
        else:
            model = next((s.model for s in slots if s.provider == provider), "")
        # The pick replaces a slot naming the same brain: its instructions
        # are that brain's own words and move up with it, not away.
        carried = next(
            (
                s.instructions
                for s in slots
                if s.provider == provider and s.model == model
            ),
            "",
        )
        rest = [
            s for s in slots if not (s.provider == provider and s.model == model)
        ]
        slots = [
            BrainSlotIn(
                provider=provider, model=model, enabled=True, instructions=carried
            ),
            *rest,
        ][:MAX_BRAINS]
    if save.ollama_fallback is not None:
        fallback = save.ollama_fallback.strip()
        done = False
        folded = []
        for s in slots:
            if s.provider == LOCAL_PROVIDER and not done:
                s = BrainSlotIn(
                    provider=s.provider,
                    model=fallback,
                    enabled=s.enabled,
                    instructions=s.instructions,
                )
                done = True
            folded.append(s)
        slots = folded
    return slots


def apply_save(values: dict[str, str], save: ConnectionSave) -> dict[str, str]:
    """The values to write, given what is saved now and what the page sent.

    One source of truth (PC 1.4.2): a stored ULTRON_BRAINS chain is the
    setup. Legacy brain fields in a save (provider / brain_model /
    ollama_fallback) never write the legacy keys directly when a chain
    exists — they are folded into the chain (see _fold_legacy_pick) and
    _apply_brains re-derives the legacy keys FROM the chain. Legacy sync
    only ever runs chain → legacy, so no save, wizard or palette pick can
    rebuild a user's chain out of stale legacy keys afterwards. Only a
    setup with no stored chain yet writes the legacy keys as-is (they are
    its setup, and migrate to a chain on read)."""
    v = dict(values)
    provider = v.get("ULTRON_PROVIDER", "")
    if save.provider is not None:
        provider = save.provider.strip().lower()
        if provider and provider not in PROVIDERS:
            raise ValueError(f"Unknown provider '{save.provider}'")
    if save.api_base is not None:
        v["ULTRON_API_BASE"] = save.api_base.strip()
    if save.api_key_provider is not None:
        key_provider = save.api_key_provider.strip().lower()
        if key_provider not in PROVIDERS:
            raise ValueError(f"Unknown provider '{save.api_key_provider}'")
        if save.api_key is not None:
            v[PROVIDERS[key_provider][1]] = save.api_key.strip()
    elif save.api_key is not None and provider in PROVIDERS:
        v[PROVIDERS[provider][1]] = save.api_key.strip()
    if save.atlascloud_api_key is not None:
        v[ATLAS_KEY_NAME] = save.atlascloud_api_key.strip()
    stored = parse_chain(values.get("ULTRON_BRAINS", ""))
    if save.brains is not None:
        _apply_brains(v, save.brains)
    elif stored is not None and (
        save.provider is not None
        or save.brain_model is not None
        or save.ollama_fallback is not None
    ):
        _apply_brains(v, _fold_legacy_pick(stored, save))
    else:
        if save.provider is not None:
            v["ULTRON_PROVIDER"] = provider
        if save.brain_model is not None:
            v["ULTRON_BRAIN_MODEL"] = save.brain_model.strip()
        if save.ollama_fallback is not None:
            v["OMNIROUTE_LOCAL_FALLBACK"] = save.ollama_fallback.strip()
    if save.vision_provider is not None:
        vision_provider = save.vision_provider.strip().lower()
        if vision_provider and vision_provider not in PROVIDERS:
            raise ValueError(f"Unknown provider '{save.vision_provider}'")
        v["ULTRON_VISION_PROVIDER"] = vision_provider
    if save.vision_model is not None:
        v["ULTRON_VISION_CLOUD_MODEL"] = save.vision_model.strip()
    if save.slovak is not None:
        for k, val in SLOVAK_VALUES.items():
            v[k] = val if save.slovak else ""
    if save.pilot_confirm is not None:
        v["ULTRON_PILOT_CONFIRM"] = "1" if save.pilot_confirm else ""
    if save.pilot_muted is not None:
        v["ULTRON_PILOT_MUTED"] = "1" if save.pilot_muted else ""
    if save.gmail_address is not None:
        v["GMAIL_ADDRESS"] = save.gmail_address.strip()
    if save.gmail_app_password is not None:
        v["GMAIL_APP_PASSWORD"] = save.gmail_app_password.strip()
    if save.ollama_vision_model is not None:
        v["ULTRON_VISION_MODEL"] = save.ollama_vision_model.strip()
    return v


def _sync_environ(before: dict[str, str], after: dict[str, str]) -> None:
    """Let the running server use the saved values at once: the brain reads
    its provider, key, base URL, model, Gmail and Ollama picks from the
    environment on every request (ultron_brain.brain_model()/local_model()
    and friends), so syncing the environment *is* the live reload — the
    next request thinks with the new settings, no restart."""
    for k in set(before) | set(after):
        if before.get(k) == after.get(k):
            continue
        if after.get(k):
            os.environ[k] = after[k]
        else:
            os.environ.pop(k, None)


# The one part a save cannot apply live: Slovak listening and the spoken
# voice live in the separate desktop (orb) process, which reads the Slovak
# settings when it starts. The server brain's reply language follows the
# environment at once; the ears and the voice need the Ultron window
# restarted, so a change to any of the Slovak values reports exactly that.


@router.get("/v1/settings/connection")
def get_connection_settings() -> dict:
    return connection_state()


@router.post("/v1/settings/connection")
def save_connection_settings(save: ConnectionSave) -> dict:
    before = first_run.read_keys()
    try:
        after = apply_save(before, save)
    except ValueError as e:
        from fastapi import HTTPException

        raise HTTPException(status_code=422, detail=str(e)) from e
    first_run.write_keys(after)
    _sync_environ(before, after)
    restart_for = (
        ["voice"]
        if any(before.get(k, "") != after.get(k, "") for k in SLOVAK_VALUES)
        else []
    )
    return {**connection_state(after), "restart_needed_for": restart_for}


class ConnectionTest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider: str
    api_key: str | None = None  # None = test the saved key
    model: str | None = None
    vision: bool = False  # test with a picture: the model must accept images


# A 1x1 white JPEG, sent with the vision probe: the verdict then proves the
# model takes images, not just that the key answers text.
_TEST_IMAGE_B64 = (
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP////////////////////////////////////"
    "//////////////////////////////////////////////////2wBDAf////////////"
    "////////////////////////////////////////////////////////////wAARCAAB"
    "AAEDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAA"
    "AAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwD"
    "AQACEQMRAD8AvwH/2Q=="
)


def _check_vision(base: str, key: str, model: str, claude: bool = False) -> bool | None:
    """A real minimal vision request: the test picture and one short line.
    Same verdict rules as the key probe — 401 (or a 400 naming the key)
    refuses the key, a 404 refuses the pair, the rest is the service
    not saying."""
    image_part: dict = (
        {
            "type": "image",
            "source": {
                "type": "base64",
                "media_type": "image/jpeg",
                "data": _TEST_IMAGE_B64,
            },
        }
        if claude
        else {
            "type": "image_url",
            "image_url": {"url": f"data:image/jpeg;base64,{_TEST_IMAGE_B64}"},
        }
    )
    text_part = {"type": "text", "text": "ping"}
    try:
        if claude:
            r = httpx.post(
                f"{base.rstrip('/')}/messages",
                headers={
                    "x-api-key": key,
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json",
                },
                json={
                    "model": model,
                    "max_tokens": 1,
                    "messages": [
                        {"role": "user", "content": [text_part, image_part]}
                    ],
                },
                timeout=20,
            )
        else:
            r = httpx.post(
                f"{base.rstrip('/')}/chat/completions",
                headers={"Authorization": f"Bearer {key}"},
                json={
                    "model": model,
                    "max_tokens": 1,
                    "messages": [
                        {"role": "user", "content": [text_part, image_part]}
                    ],
                },
                timeout=20,
            )
    except httpx.HTTPError:
        return None
    if r.is_success:
        return True
    if r.status_code in (401, 404):
        return False
    if r.status_code == 400 and first_run.key_refused(r):
        return False
    return None


def _check_local_slot(model: str, values: dict[str, str]) -> bool | None:
    """A local brain's test: Ollama answers and the model is there. Not
    answering at all is False here (not "couldn't check"): the PC is this
    machine, so silence is a verdict, not weather."""
    models = first_run.ollama_list(values.get("OLLAMA_HOST", "") or None)
    if models is None:
        return False
    if not model:
        return True
    return any(m.name == model for m in models)


def _check_claude(base: str, key: str, model: str) -> bool | None:
    """A real minimal message to the chosen model: Anthropic's key+model
    verdict. /models alone would prove the key, not that this model answers
    with it — and the page's Test promises the pair. 401: the key. 404: the
    model is not there. Both mean the pair does not work; anything else is
    the service not saying."""
    try:
        r = httpx.post(
            f"{base.rstrip('/')}/messages",
            headers={
                "x-api-key": key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={
                "model": model,
                "max_tokens": 1,
                "messages": [{"role": "user", "content": "ping"}],
            },
            timeout=20,
        )
    except httpx.HTTPError:
        return None
    if r.is_success:
        return True
    if r.status_code in (401, 404):
        return False
    if r.status_code == 400 and first_run.key_refused(r):
        return False
    return None


def run_key_test(test: ConnectionTest, values: dict[str, str] | None = None) -> dict:
    """True/False/None from the provider, as words the page can show — plus
    the model the verdict belongs to, so "the key works" always names the
    model it was tested with."""
    provider = test.provider.strip().lower()
    v = first_run.read_keys() if values is None else values
    started = time.monotonic()

    def timed(ok: bool | None, detail: str, model: str) -> dict:
        return {
            "ok": ok,
            "detail": detail,
            "model": model,
            "ms": int((time.monotonic() - started) * 1000),
        }

    if provider == LOCAL_PROVIDER:
        model = (test.model or "").strip()
        ok = _check_local_slot(model, v)
        detail = {
            True: "Ollama answers and the model is there",
            False: "Ollama is not running, or the model is not downloaded",
            None: "Couldn't check the local model",
        }[ok]
        return timed(ok, detail, model)
    if provider == "atlascloud":
        key = (
            test.api_key.strip()
            if test.api_key is not None
            else v.get(ATLAS_KEY_NAME, "")
        )
        model = (
            (test.model or "").strip().removeprefix("atlascloud/")
            or ATLAS_MODEL_FACING
        )
        if not key:
            return timed(False, "No API key to test", model)
        ok = first_run.check_key(ATLAS_BASE, key, model)
        return timed(ok, _verdict_words(ok), model)
    if provider not in PROVIDERS:
        return timed(None, f"Unknown provider '{test.provider}'", (test.model or "").strip())
    base, key_name, _default = PROVIDERS[provider]
    if provider == "custom":
        base = v.get("ULTRON_API_BASE", "")
    key = test.api_key.strip() if test.api_key is not None else v.get(key_name, "")
    model = (test.model or "").strip() or recommended_model(provider)
    if not key:
        return timed(False, "No API key to test", model)
    if not base:
        return timed(None, "No service address to test against", model)
    if test.vision:
        ok = _check_vision(base, key, model, claude=provider == "claude")
        return timed(ok, _vision_verdict_words(ok), model)
    ok = (
        _check_claude(base, key, model)
        if provider == "claude"
        else first_run.check_key(base, key, model)
    )
    return timed(ok, _verdict_words(ok), model)


def _vision_verdict_words(ok: bool | None) -> str:
    return {
        True: "The key works and the model takes pictures",
        False: "The service refused this key or model",
        None: "Couldn't check the vision model (no internet, or the service didn't say)",
    }[ok]


def _verdict_words(ok: bool | None) -> str:
    return {
        True: "The key works",
        False: "The service refused this key",
        None: "Couldn't check the key (no internet, or the service didn't say)",
    }[ok]


@router.post("/v1/settings/connection/test")
def test_connection_key(test: ConnectionTest) -> dict:
    return run_key_test(test)


# -- the model catalog (1.2.2) ---------------------------------------------------
# The Model field is a picker, not homework: each provider's real models,
# fetched live where the provider allows it, from a known list where it does
# not, and "none" when nothing honest can be offered (the page then keeps
# the plain text field, and "Custom model…" is always in the list).

OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models"
_or_cache: dict = {"at": 0.0, "models": []}
_OR_CACHE_SECONDS = 600

# NVIDIA's own list, best first: the Super VL is the one that sees the
# screen (Pilot) and answers well; the Lightning is listed too, with the
# page's warning that it often answers empty. The third item is whether the
# model takes images (the vision picker's filter): Super VL and Nano Omni
# do, Lightning is text-only.
NVIDIA_KNOWN = [
    ("nvidia/nemotron-3.5-super-vl-120b-a12b", "Nemotron 3.5 Super VL — vision, recommended", True),
    ("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning", "Nemotron 3 Nano Omni", True),
    ("nvidia/nemotron-3.5-lightning-30b-a3b", "Nemotron 3.5 Lightning 30B", False),
]
GEMINI_KNOWN = ["gemini-3.8-flash", "gemini-3.5-flash-lite"]


def _get_json(url: str, headers: dict | None = None):
    """GET a JSON document, or None when it cannot be had (offline, refused)."""
    try:
        r = httpx.get(url, headers=headers or {}, timeout=10.0)
        r.raise_for_status()
        return r.json()
    except Exception:  # noqa: BLE001 - a catalog must never break Settings
        return None


def _fetch_model_ids(base: str, key: str, claude: bool = False) -> list[str] | None:
    """The provider's own model list for this key, or None when unreachable."""
    headers = (
        {"x-api-key": key, "anthropic-version": "2023-06-01"}
        if claude
        else {"Authorization": f"Bearer {key}"}
    )
    payload = _get_json(base.rstrip("/") + "/models", headers)
    if not isinstance(payload, dict) or not isinstance(payload.get("data"), list):
        return None
    ids = []
    for item in payload["data"]:
        mid = str(item.get("id", "")).strip().removeprefix("models/")
        if mid:
            ids.append(mid)
    return ids or None


def _per_million(raw: float) -> str:
    return f"{raw * 1_000_000:g}"


def _openrouter_models() -> list[dict] | None:
    now = time.monotonic()
    if _or_cache["models"] and now - _or_cache["at"] < _OR_CACHE_SECONDS:
        return _or_cache["models"]
    payload = _get_json(OPENROUTER_MODELS_URL)  # public: no key needed
    if not isinstance(payload, dict) or not isinstance(payload.get("data"), list):
        return None
    models = []
    for item in payload["data"]:
        mid = str(item.get("id", "")).strip()
        if not mid:
            continue
        pricing = item.get("pricing") or {}
        try:
            prompt = float(pricing.get("prompt", 0) or 0)
            completion = float(pricing.get("completion", 0) or 0)
        except (TypeError, ValueError):
            prompt = completion = 0.0
        free = mid.endswith(":free") or (prompt == 0 and completion == 0)
        modalities = (item.get("architecture") or {}).get("input_modalities") or []
        models.append(
            {
                "id": mid,
                "name": str(item.get("name") or mid),
                "free": free,
                "price_label": ""
                if free
                else f"${_per_million(prompt)} / ${_per_million(completion)} per 1M tokens",
                "vision": "image" in modalities,
            }
        )
    models.sort(key=lambda m: (not m["free"], m["name"].lower()))
    _or_cache.update(at=now, models=models)
    return models


def _entry(
    mid: str, name: str = "", free: bool = False, vision: bool | None = None
) -> dict:
    """One catalog row. *vision* is True/False only where the catalog or the
    known list actually says whether the model takes images; None where
    nobody says (a provider's bare /models list) — the vision picker then
    keeps the model rather than guessing it blind."""
    return {"id": mid, "name": name or mid, "free": free, "price_label": "", "vision": vision}


def _nvidia_vision(mid: str) -> bool | None:
    for known, _label, vision in NVIDIA_KNOWN:
        if mid == known or mid.endswith(known.removeprefix("nvidia/")):
            return vision
    return None


@router.get("/v1/settings/connection/models")
def connection_models(provider: str) -> dict:
    name = provider.strip().lower()
    if name == "atlascloud":
        return {"provider": name, "source": "known", "models": [_entry(ATLAS_MODEL_FACING)]}
    if name not in PROVIDERS:
        raise HTTPException(status_code=422, detail=f"Unknown provider '{provider}'")
    base, key_name, default = PROVIDERS[name]
    v = first_run.read_keys()
    key = v.get(key_name, "")
    if name == "custom":
        base = v.get("ULTRON_API_BASE", "") or base
    if name == "openrouter":
        models = _openrouter_models()
        if models is None:
            return {"provider": name, "source": "none", "models": []}
        return {"provider": name, "source": "live", "models": models}
    if name == "nvidia":
        known = [
            _entry(mid, label, free=True, vision=vision)
            for mid, label, vision in NVIDIA_KNOWN
        ]
        if key:
            live = _fetch_model_ids(base, key)
            if live:
                seen = {m["id"] for m in known}
                merged = known + [
                    _entry(i, free=True, vision=_nvidia_vision(i))
                    for i in live
                    if i not in seen
                ]
                return {"provider": name, "source": "live", "models": merged}
        return {"provider": name, "source": "known", "models": known}
    if key and base:
        live = _fetch_model_ids(base, key, claude=name == "claude")
        if live:
            return {"provider": name, "source": "live", "models": [_entry(i) for i in live]}
    known_ids = GEMINI_KNOWN if name == "gemini" else ([default] if default else [])
    if not known_ids:
        return {"provider": name, "source": "none", "models": []}
    return {
        "provider": name,
        "source": "known",
        "models": [
            _entry(i, vision=True if name == "gemini" else None) for i in known_ids
        ],
    }
