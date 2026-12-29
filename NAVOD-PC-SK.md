# OpenUltron SK — PC verzia so slovenčinou (návod)

Toto je **zdrojový balíček** forku OpenUltron 1.0.8 so slovenčinou — rovnako ako
originál, nie je to `.exe` inštalátor. Prvý štart si stiahne závislosti a modely,
preto chvíľu trvá a potrebuje internet. Všetko z originálu zostáva: orb/HUD,
wake word „Ultron“, Pilot s myšou, Gmail/Kalendár, Ollama offline model,
free AI kľúče aj ostatné jazyky. Navyše je slovenčina.

## Čo potrebuješ

- Windows 10/11 a mikrofón
- [uv](https://docs.astral.sh/uv/getting-started/installation/) (Python balíčkovač)
- [Node.js 22.22+](https://nodejs.org)
- Voliteľne [Ollama](https://ollama.com/download) pre offline model
- Voliteľne [Tailscale](https://tailscale.com/download) na spojenie s telefónom

## Inštalácia (raz)

Rozbaľ ZIP, otvor terminál v rozbalenom priečinku a spusti:

```powershell
uv sync --extra desktop --extra voice --extra ultron-desktop --extra browser
cd frontend
npx -y npm@11.19.0 install
cd ..
```

## Slovenčina

Do súboru `C:\Users\<tvoje-meno>\.openjarvis\cloud-keys.env` pridaj tieto riadky
(súbor vytvor, ak ešte neexistuje; kľúče patria len sem a do appky, nikdy do chatu):

```ini
ULTRON_STT_LANGUAGE=sk
ULTRON_REPLY_LANGUAGE=Slovak
ULTRON_VOICE=sk-SK-LukasNeural
ULTRON_DESKTOP_STT=small
```

- `ULTRON_STT_LANGUAGE=sk` — orb počúva po slovensky (Whisper).
- `ULTRON_DESKTOP_STT=small` — multilingválny Whisper model; predvolený `base.en`
  vie len anglicky. Prvýkrát sa stiahne, potom beží lokálne na tvojom PC.
- `ULTRON_REPLY_LANGUAGE=Slovak` — odpovede vždy po slovensky.
- `ULTRON_VOICE=sk-SK-LukasNeural` — slovenský neurálny hlas (Edge TTS, potrebuje
  internet; ženský variant je `sk-SK-ViktoriaNeural`).

V HUD potom vyber **Settings → Language you speak → Slovenčina**.

**Po slovensky je celé rozhranie** — nielen hlas a odpovede:
keď je zvolená Slovenčina, sú po slovensky všetky obrazovky, tlačidlá a hlášky
na PC aj v telefóne (HUD, nastavenia, chat, nástenka, agenti, záznamy, zdroje
dát, sprievodca aj chybové hlášky). Pri inom jazyku zostáva rozhranie po anglicky
ako v origináli. Vlastné mená a názvy modelov zostávajú v pôvodnom tvare.

Wake word zostáva **„Ultron“**. Potvrdenia fungujú po slovensky: **áno / nie /
zruš / zastav**, pamäť a pripomienky tiež („zapamätaj si…“, „pripomeň mi…“)
a instant príkazy bez AI („nastav hlasitosť na 40“, „ďalšia skladba“,
„zamkni počítač“, „zapni pilota“, „koľko je hodín“), s diakritikou aj bez nej.

## AI kľúč (free)

Pri prvom štarte sa Ultron spýta na AI kľúč — môžeš ho preskočiť a ísť offline
cez Ollamu. Free možnosti:

- **NVIDIA** ([build.nvidia.com](https://build.nvidia.com), kľúč začína `nvapi-`)
  cez OmniRoute router — postup je v `README.md`, kroky 3–4.
- Alebo priamo jeden provider bez routera, do `cloud-keys.env` napríklad:

  ```ini
  ULTRON_PROVIDER=gemini
  GEMINI_API_KEY=tvoj-kluc-sem
  ```

  Ďalší provideri (openai, claude, glm, deepseek, openrouter, nvidia, custom)
  sú v tabuľke v `README.md`.
- **Offline:** nainštaluj Ollamu a stiahni model `ollama pull qwen3.5:2b`.
  Bez kľúča a bez internetu odpovedá lokálny model (pomalšie).

Kľúč zadávaj len v appke / v `cloud-keys.env` na svojom PC. Nikdy ho neposielaj
do chatu ani nikomu inému.

## Štart

Dvojklik na **`Start Ultron.cmd`** v priečinku. Spustí server a HUD skryto,
ukáže ikonu pri hodinách a plávajúci orb. Potom povedz **„Ultron“** a otázku,
napríklad: „Ultron, aké je dnes počasie v Bratislave?“

- `Start Ultron.cmd --setup` — zmena AI, kľúčov a extra nastavení.
- Pilot: povedz „zapni pilota“ alebo stlač PILOT v HUD; zastavíš ho dvojitým
  Esc, pohybom myši alebo slovom „zastav“. Pred odoslaním/kúpou/mazaním sa pýta
  a čaká na tvoje „áno“.

## Spojenie s telefónom

1. Nainštaluj Tailscale na PC aj telefón a prihlás sa rovnakým účtom.
2. V HUD na PC: **Settings → Phone → Pair my phone** — ukáže QR kód.
3. V Android appke OpenUltron SK: **Settings → Your PC → Linked to my PC →
   Scan the QR code** a potvrď.

Telefón potom používa PC mozog, nástroje a zdieľaný chat; keď je PC vypnuté,
telefón pokračuje sám. Kód nikomu neposielaj — telefón cez neho dostane aj
tvoje AI kľúče z PC.

## Čo PC vie navyše oproti telefónu

- Wake word „Ultron“ bez ťukania + Voice ID (odpovedá len tvojmu hlasu).
- Pilot ovláda Windows myšou a klávesnicou, vidí obrazovku.
- Gmail (číta a pripravuje koncepty, nikdy sám neodosiela) a Google Kalendár.
- Offline Ollama model a lokálne „čo je na mojej obrazovke“.
- Telegram hlasovky, ranný briefing, ovládanie hlasitosti/jasu, súbory.

## Keď niečo nejde

- Orb nereaguje na „Ultron“: HUD záložka možno počúva (orb sa vtedy pauzne)
  alebo je zlý mikrofón. Log: `~/.openjarvis/desktop.log`.
- HUD „Network error“: otvor `http://localhost:5173`, nie `127.0.0.1`.
- Slovenčina znie anglicky: skontroluj štyri riadky vyššie v `cloud-keys.env`
  a reštartuj Ultron; v HUD musí byť vybraná Slovenčina.
- Logy: `~/.openjarvis/desktop.log` (orb) a `~/.openjarvis/server.log` (server).
  Pri hlásení chyby pošli screenshot a text chyby — bez API kľúča.
