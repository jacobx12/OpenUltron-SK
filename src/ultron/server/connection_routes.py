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

import os

import httpx
from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict

from ultron import first_run
from ultron.server.ultron_brain import PROVIDERS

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


def connection_state(values: dict[str, str] | None = None) -> dict:
    """Everything the section shows, with every secret masked."""
    v = first_run.read_keys() if values is None else values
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
    host = v.get("OLLAMA_HOST", "")
    models = first_run.ollama_list(host or None)
    gmail_password = v.get("GMAIL_APP_PASSWORD", "")
    atlas_key = v.get(ATLAS_KEY_NAME, "")
    return {
        "provider": v.get("ULTRON_PROVIDER", ""),
        "brain_model": v.get("ULTRON_BRAIN_MODEL", ""),
        "api_base": v.get("ULTRON_API_BASE", ""),
        "providers": providers,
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
    slovak: bool | None = None
    gmail_address: str | None = None
    gmail_app_password: str | None = None  # None keeps, "" clears
    ollama_fallback: str | None = None
    ollama_vision_model: str | None = None


def apply_save(values: dict[str, str], save: ConnectionSave) -> dict[str, str]:
    """The values to write, given what is saved now and what the page sent."""
    v = dict(values)
    provider = v.get("ULTRON_PROVIDER", "")
    if save.provider is not None:
        provider = save.provider.strip().lower()
        if provider and provider not in PROVIDERS:
            raise ValueError(f"Unknown provider '{save.provider}'")
        v["ULTRON_PROVIDER"] = provider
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
    if save.brain_model is not None:
        v["ULTRON_BRAIN_MODEL"] = save.brain_model.strip()
    if save.slovak is not None:
        for k, val in SLOVAK_VALUES.items():
            v[k] = val if save.slovak else ""
    if save.gmail_address is not None:
        v["GMAIL_ADDRESS"] = save.gmail_address.strip()
    if save.gmail_app_password is not None:
        v["GMAIL_APP_PASSWORD"] = save.gmail_app_password.strip()
    if save.ollama_fallback is not None:
        v["OMNIROUTE_LOCAL_FALLBACK"] = save.ollama_fallback.strip()
    if save.ollama_vision_model is not None:
        v["ULTRON_VISION_MODEL"] = save.ollama_vision_model.strip()
    return v


def _sync_environ(before: dict[str, str], after: dict[str, str]) -> None:
    """Let the running server use the saved values without waiting for a
    restart where it can (the brain itself re-reads its provider at start,
    which is why the page still says to restart Ultron)."""
    for k in set(before) | set(after):
        if before.get(k) == after.get(k):
            continue
        if after.get(k):
            os.environ[k] = after[k]
        else:
            os.environ.pop(k, None)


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
    return connection_state(after)


class ConnectionTest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider: str
    api_key: str | None = None  # None = test the saved key
    model: str | None = None


def _check_claude(base: str, key: str) -> bool | None:
    """Anthropic's /models wants x-api-key, not the Bearer <redacted> check sends."""
    try:
        r = httpx.get(
            f"{base.rstrip('/')}/models",
            headers={"x-api-key": key, "anthropic-version": "2023-06-01"},
            timeout=8,
        )
    except httpx.HTTPError:
        return None
    if first_run.key_refused(r):
        return False
    return True if r.is_success else None


def run_key_test(test: ConnectionTest, values: dict[str, str] | None = None) -> dict:
    """True/False/None from the provider, as words the page can show."""
    provider = test.provider.strip().lower()
    v = first_run.read_keys() if values is None else values
    if provider == "atlascloud":
        key = (
            test.api_key.strip()
            if test.api_key is not None
            else v.get(ATLAS_KEY_NAME, "")
        )
        if not key:
            return {"ok": False, "detail": "No API key to test"}
        model = (test.model or "").strip() or ATLAS_MODEL
        ok = first_run.check_key(
            ATLAS_BASE, key, model.removeprefix("atlascloud/") or ATLAS_MODEL_FACING
        )
        return {"ok": ok, "detail": _verdict_words(ok)}
    if provider not in PROVIDERS:
        return {"ok": None, "detail": f"Unknown provider '{test.provider}'"}
    base, key_name, _default = PROVIDERS[provider]
    if provider == "custom":
        base = v.get("ULTRON_API_BASE", "")
    key = test.api_key.strip() if test.api_key is not None else v.get(key_name, "")
    if not key:
        return {"ok": False, "detail": "No API key to test"}
    if not base:
        return {"ok": None, "detail": "No service address to test against"}
    model = (test.model or "").strip() or recommended_model(provider)
    ok = (
        _check_claude(base, key)
        if provider == "claude"
        else first_run.check_key(base, key, model)
    )
    return {"ok": ok, "detail": _verdict_words(ok)}


def _verdict_words(ok: bool | None) -> str:
    return {
        True: "The key works",
        False: "The service refused this key",
        None: "Couldn't check the key (no internet, or the service didn't say)",
    }[ok]


@router.post("/v1/settings/connection/test")
def test_connection_key(test: ConnectionTest) -> dict:
    return run_key_test(test)
