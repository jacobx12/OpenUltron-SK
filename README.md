# OpenUltron SK

**Aktualizácia pre PC · [Slovenský návod, inštalácia a tím agentov](README_SK.md)**

Spusti `INSTALOVAT.cmd`. V `NASTAVENIA.cmd` vyber **4** alebo v aplikácii otvor **Nastavenia → Tím agentov · modely a API**. Dvaja až šiesti agenti si rozdelia zadanie, vymenia návrhy a pripravia spoločnú odpoveď. Môžeš kombinovať rôzne modely alebo použiť jeden model vo viacerých rolách. Pre bežný chat ostáva dostupná pôvodná reťaz záložných modelov.

**OpenUltron SK** is a community edition of [OpenUltron](https://github.com/codeWithNitish01/OpenUltron)
with **full Slovak language support** and a set of **Pilot improvements**.
It is **not the official version** — it is a modified build published under the
Apache License 2.0, with its own app package (`sk.openultron.app`) and its own
signing key, so it installs side by side with the original app and never mixes
data or updates with it.

> Based on OpenUltron by codeWithNitish01 — https://github.com/codeWithNitish01/OpenUltron
> Licensed under the Apache License 2.0 (see `LICENSE` and `NOTICE`).
> The original project's README is kept at `docs/UPSTREAM-README.md`.

## What this edition adds

**Slovak, end to end**

- Slovenčina (sk-SK) in Settings: Slovak speech recognition and Slovak TTS voice
- AI replies in Slovak, and the **whole phone UI in Slovak** when Slovenčina is selected
- Slovak instant commands (with and without diacritics): alarm, timer, reminder,
  flashlight, volume, music, battery, open app/settings, calls
- Slovak routines, teach phrases, memory ("zapamätaj si…"), weather and Slovak news
- Slovak camera/look commands and Slovak Pilot confirmations (Áno/Nie)
- Slovak language pack for the PC app (`src/ultron/languages/sk.json`): Slovak
  voice phrases, yes/no confirmations, memory/reminder phrases and PC commands

**Pilot improvements** (the Accessibility assistant that taps and types for you)

- **Drag** gestures, not just taps
- **Hard stop on login and CAPTCHA screens** — Pilot stops and hands control
  back to you; the screen is never sent to the AI there
- **Screenshot-vision fallback** — when a screen exposes no controls, Pilot can
  look at a screenshot through a vision model (with your own API key)
- Slovak Pilot triggers ("ovládaj telefón", "zapni pilota")

**Simpler setup for the PC app** (new in PC 1.2.0)

- **Settings → AI and connection** in the HUD: pick a provider, paste the key
  and press **Test** (the key is really checked with the provider), pick the
  model, flip **Slovenčina** on with one switch, fill in Gmail and choose the
  Ollama fallback — Save writes the same `cloud-keys.env` as the console setup
- **`Nastavenie.cmd`**: a short Slovak setup — 3 questions (which AI, the key,
  Slovak yes/no), everything else fills itself in
- For NVIDIA the verified `nvidia/nemotron-3.5-super-vl-120b-a12b` model is
  pre-filled (the default Lightning often answers with empty text)

**Fixes in PC 1.2.1** (from live testing): keys are typed and pasted
normally everywhere — in `Nastavenie.cmd`, in Settings and in the Cloud
Models panel — with an eye toggle to check what you pasted. The key check
no longer refuses a working key (it verifies with a real request, the way
the app itself calls the provider; when a check cannot be completed, you
are asked instead of refused). The Cloud Models panel now saves its keys
into the same `cloud-keys.env` (they persist across restarts), shows a
**Test** button and an online status per provider, a **Set as default**
action per model, and **Free** badges / catalog prices next to models.

Everything else is OpenUltron as upstream ships it: the voice assistant with the
"Ultron" wake word, free AI keys (OpenRouter / NVIDIA / Google) or paid ones
(Claude / OpenAI), on-device Gemma, routines, teach mode, memory, camera vision,
and the PC link. Keys are entered only inside the app and stay on your phone.

**Update note:** the in-app update check is disabled in this edition, because the
original project's APK is a different app with a different signature. Updates of
this edition are published as new releases in this repository.

## Install the APK

1. Open the [Releases](../../releases) page and download the APK from the latest release.
2. On your phone, allow installing apps from your browser/files app when Android asks.
3. Install. The app appears as its own app (package `sk.openultron.app`); the
   original OpenUltron, if you have it, is untouched.
4. Open Settings → Voice and language → Slovenčina (sk-SK) for Slovak.

Requires an arm64 Android phone. Verified statically; please report issues with
your phone model and Android version.

## Build from source

The Android app is a Tauri 2 app (Rust + Kotlin + a TypeScript frontend).
You need: JDK 17, Android SDK platform 37 with build-tools 36/37 and NDK r27,
Rust with the `aarch64-linux-android` target, and Node.js 22+.

The exact, working recipe lives in `.github/workflows/android-release.yml`,
which builds the release APK on a GitHub runner and attaches it to the release:

1. `cd frontend && npm install && npm run build:tauri` — the frontend bundle
2. `npx tauri android build --debug --target aarch64` in `android/src-tauri` —
   builds the Rust library (its own Gradle step may fail; the `.so` is the product)
3. `./gradlew :app:assembleDebug` in `android/src-tauri/gen/android` with the
   `rustBuild*` tasks disabled (the workflow uses an init script for this)
4. zipalign and sign with your own keystore

The PC app (Python, in `src/`) runs from source with `uv` and Node.js — see
`Start Ultron.cmd` and the docs in `docs/`.

On Windows, the easiest way is to double-click **NAINSTALUJ-A-SPUSTI.cmd**: it checks the prerequisites (uv and Node.js), runs the installation via INSTALOVAT.cmd and then starts the app via SPUSTIT.cmd.

## Po slovensky

OpenUltron SK je komunitná edícia asistenta OpenUltron s **kompletnou
slovenčinou** a **vylepšeným Pilotom**. Nie je to oficiálna verzia — má vlastný
balík (`sk.openultron.app`) a vlastný podpisový kľúč, takže sa nainštaluje
vedľa originálu a nemieša s ním dáta ani aktualizácie.

Čo prináša:

- Slovenčinu všade: rozpoznávanie hlasu aj hlasové odpovede (sk-SK), AI
  odpovede po slovensky a **celé rozhranie aplikácie po slovensky**
- Slovenské okamžité príkazy s diakritikou aj bez nej, rutiny, učenie úloh,
  pamäť, počasie a slovenské správy
- Slovenský jazykový balík aj pre PC verziu
- Pilot vylepšenia: ťahanie prvkov (drag), tvrdý stop na prihlasovacích a
  CAPTCHA obrazovkách, fotkové videnie obrazovky ako záloha a slovenské
  spustenie Pilota ("ovládaj telefón")
- Jednoduché nastavenie PC verzie (1.2.0): grafická sekcia **AI a pripojenie**
  v Nastaveniach (provider, kľúč s tlačidlom Test, model, prepínač
  Slovenčina, Gmail, Ollama záloha) a skript **Nastavenie.cmd** — len
  3 otázky po slovensky, zvyšok sa doplní sám
- Opravy v PC 1.2.1: kľúče sa všade zadávajú normálne (písanie aj
  vkladanie, s okom na kontrolu), kontrola kľúča už neodmietne funkčný
  kľúč a panel Cloud Models ukladá kľúče do toho istého nastavenia —
  s Testom, stavom online, nastavením predvoleného modelu a odznakmi
  Zadarmo/cenami pri modeloch

**Inštalácia:** stiahni APK zo stránky [Releases](../../releases), povoľ
inštaláciu z prehliadača/súborov, keď sa Android spýta, a nainštaluj. Potom
v Nastaveniach → Hlas a jazyk vyber Slovenčinu (sk-SK).

Aktualizácie tejto edície vychádzajú ako nové vydania v tomto repozitári;
kontrola aktualizácií vnútri aplikácie je vypnutá, lebo originálna aplikácia
je iná aplikácia s iným podpisom.

## Inštalácia a prvý setup (Windows)

Predpoklady: Python s nástrojom `uv`, Node.js, Rust (kvôli pamäťovej časti
appky) a voliteľne Ollama (len ak chceš lokálny model).

V priečinku stiahnutej verzie nainštaluj závislosti:

```bat
uv sync --extra desktop --extra voice --extra ultron-desktop --extra browser
```

Frontend:

```bat
cd frontend
npx -y npm@11.19.0 ci --no-audit --no-fund
cd ..
```

Pamäťová časť (Rust) sa musí zostaviť raz v každom priečinku verzie:

```bat
call .venv\Scripts\activate.bat
maturin develop -m rust/crates/ultron-python/Cargo.toml
```

Overenie, že pamäťová časť funguje (má vypísať `True`):

```bat
python -c "from ultron._rust_bridge import RUST_AVAILABLE; print(RUST_AVAILABLE)"
```

Voliteľne si stiahni lokálny model (Ollama musí byť spustená):

```bat
ollama pull qwen3.5:9b
```

Prvý setup a štart (z koreňa priečinka verzie):

```bat
"Start Ultron.cmd" --setup
"Start Ultron.cmd"
```

Kľúče a nastavenia sa ukladajú do `%USERPROFILE%\.openjarvis\cloud-keys.env`
mimo priečinka verzie, takže nová verzia o ne nepríde; inštalačné kroky
vyššie však treba zopakovať v priečinku každej verzie.

## Attribution and license

- Original project: **OpenUltron** by codeWithNitish01 —
  https://github.com/codeWithNitish01/OpenUltron
- This edition changes: Slovak language end to end (phone + PC), the Pilot
  improvements listed above, a standalone package name and signing key, and
  the update check disabled. Changed files are visible in this repository.
- License: **Apache License 2.0** — see `LICENSE` and `NOTICE` in this repo.
- This edition is not affiliated with or endorsed by the original project.
