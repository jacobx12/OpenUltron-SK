# OpenUltron SK — PC verzia so slovenčinou (návod)

Toto je **zdrojový balíček** OpenUltronu 1.2.2 so slovenčinou — rovnako ako
originál, nie je to `.exe` inštalátor. Prvý štart si stiahne závislosti a modely,
preto chvíľu trvá a potrebuje internet. Všetko z originálu zostáva: orb/HUD,
wake word „Ultron“, Pilot s myšou, Gmail/Kalendár, Ollama offline model,
free AI kľúče aj ostatné jazyky. Navyše je slovenčina.

**Nové v 1.2.0 — jednoduché nastavenie po svojom:** autorov anglický
terminálový sprievodca už netreba. AI, kľúč, model, slovenčinu, Gmail aj
Ollama zálohu nastavíš graficky priamo v appke (pozri „Nastavenie v appke“
nižšie), alebo dvojklikom na **`Nastavenie.cmd`** — ten sa po slovensky
spýta len na 3 veci a zvyšok doplní sám.

**Nové v 1.2.2 — opravy podľa tvojho testu:** kľúč sa v `Nastavenie.cmd`
aj v appke zadáva normálne — dá sa písať aj vkladať (Ctrl+V) a vedľa
poľa je oko, ktorým si vložený kľúč skontroluješ. Kontrola kľúča už
neodmietne dobrý kľúč (overuje sa skutočnou požiadavkou, tak ako appka
pracuje) a keď sa kľúč overiť nedá, spýta sa, či ho uložiť aj tak.
Panel **Cloud Models** vo výbere modelov je napojený na to isté
nastavenie: kľúč sa naozaj uloží (aj po reštarte), pri každom
providerovi je **Test** a stav online a modely majú odznak **Zadarmo**,
prípadne cenu podľa katalógu providera.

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

## Nastavenie v appke (nové v 1.2.0)

V HUD otvor **Settings → AI a pripojenie**. Všetko na jednom mieste,
po slovensky, bez terminálu a bez ručného editovania súborov:

- **Poskytovateľ AI** — klikací zoznam (NVIDIA, OpenRouter, Gemini, GLM,
  OpenAI, Claude, DeepSeek, iná kompatibilná služba, alebo len lokálne).
- **API kľúč** — vlož ho do poľa a stlač **Test**: appka kľúč skutočne
  overí u providera a povie, či funguje. Vedľa poľa je **oko** — prepne
  pole na viditeľný text, aby si si skontroloval, čo si vložil (to isté
  oko má aj pole hesla aplikácie Gmail). Uložený kľúč sa ukazuje len
  maskovaný (napr. `...M8K-`), celý ho nevidí nikto.
- **Výber modelov (Cloud Models)** — tie isté kľúče spravuješ aj vo
  výbere modelov: pri každom providerovi je pole na kľúč, **Test** a
  stav, či je online, pri modeli tlačidlo **Nastaviť ako predvolené**
  a odznak **Zadarmo** alebo cena. Všetko sa ukladá do toho istého
  `cloud-keys.env` ako tu v Settings.
- **Model** — pri NVIDIA je predvyplnený overený
  `nvidia/nemotron-3.5-super-vl-120b-a12b` (odpovedá správne a rýchlo;
  predvolený Lightning často odpovedá prázdnym textom, appka ťa na to
  upozorní, keby si ho vybral).
- **Slovenčina** — jeden prepínač zapíše všetko potrebné naraz
  (počúvanie, odpovede, hlas aj Whisper model).
- **Gmail** — adresa a heslo aplikácie (to je špeciálne heslo z Google
  účtu, nie tvoje bežné heslo).
- **Ollama záloha** — zoznam tvojich lokálnych modelov, záložný aj ten
  na čítanie obrazovky vyberieš klikom.
- **Uložiť** — zapíše ten istý `cloud-keys.env` ako starý setup.
  Po uložení Ultron reštartuj, aby si nastavenie načítal.

## Nastavenie.cmd (nové v 1.2.0)

Ak appka ešte nebeží, dvojklik na **`Nastavenie.cmd`** v priečinku balíka.
Po slovensky sa spýta len na 3 veci: **1)** ktorú AI chceš (NVIDIA /
OpenRouter / Gemini / len lokálne), **2)** kľúč (pri písaní sa normálne
zobrazí — je to tvoj počítač a tvoja voľba; dá sa písať aj vkladať,
Enter ponechá uložený a kľúč sa rovno overí; keď sa overiť nedá, spýta
sa, či ho uložiť aj napriek tomu), **3)** či má hovoriť po slovensky
(predvolene áno). Zvyšok doplní sám: nájde Ollamu, najsilnejší model dá
ako zálohu aj na čítanie obrazovky a pri NVIDIA predvyplní overený model.

Pôvodný anglický sprievodca zostáva dostupný cez
`Start Ultron.cmd --setup`, keby si potreboval niečo navyše (Telegram,
kalendár, vlastné meno/mesto).

## Slovenčina

Najrýchlejšie: prepínač **Slovenčina** v Settings → AI a pripojenie
(pozri vyššie), alebo otázka č. 3 v `Nastavenie.cmd`. Ručne sa to isté dá
zapísať aj do súboru `C:\Users\<tvoje-meno>\.openjarvis\cloud-keys.env`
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

Najjednoduchšie: v appke **Settings → AI a pripojenie** — vyber providera,
vlož kľúč, stlač **Test** a **Uložiť**. Alebo cez `Nastavenie.cmd`.
Ručne sa kľúč dá zapísať aj do `cloud-keys.env` (formát nižšie).
Pri prvom štarte sa Ultron na AI kľúč spýta aj sám — môžeš ho preskočiť a ísť offline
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

- `Nastavenie.cmd` — jednoduché nastavenie po slovensky (3 otázky).
- `Start Ultron.cmd --setup` — pôvodné veľké nastavenie (AI, kľúče, extra).
- Pilot: povedz „zapni pilota“ alebo stlač PILOT v HUD; zastavíš ho dvojitým
  Esc, pohybom myši alebo slovom „zastav“. Pred odoslaním/kúpou/mazaním sa pýta
  a čaká na tvoje „áno“.
- **Pilot PC** (nové v 1.1.0): ovládanie podľa zraku ako ChatGPT Skydive —
  Ultron vidí celú obrazovku a sám kliká, píše, scrolluje a ťahá. Zapneš ho
  tlačidlom **Pilot PC** v HUD alebo vetou „ovládaj počítač“ / „zapni pilot pc“,
  vypneš „vypni pilot pc“. Potrebuje vision AI kľúč (rovnaký ako pre režim
  Vízie — zadáva sa v appke, nie do súborov). Bezpečie: pred odoslaním,
  mazaním, kúpou a inštaláciou sa pýta a čaká na „áno“; na prihlasovacej
  obrazovke a pri CAPTCHA **vždy zastaví** a heslo/overenie nechá na teba;
  heslá nikdy nepíše. Zastavíš ho dvojitým Esc alebo pohybom myši. Po 25
  krokoch sa sám zastaví a pri dlhých úlohách si priebežne obnovuje kontext.
  Rýchlosť myši: „pilot pc rýchlo“ / „pilot pc pomaly“ / „myš normálne“.
  Učebný režim: „ukáž mi, kam kliknúť“ — len ukáže miesto, neklikne.
  Úprimne: je to slučka zo screenshotov (krok = fotka obrazovky + odpoveď
  modelu), nie živé video ako Skydive, takže je pomalší a pohyblivé ciele mu
  môžu ujsť.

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

## Novinky vo verzii 1.2.2

- **Výber modelu zo zoznamu:** v nastaveniach AI a pripojenia si model vyberieš zo zoznamu skutočných modelov zvoleného poskytovateľa (pri OpenRouteri z jeho živého katalógu aj s cenami a odznakom Zadarmo). Ručné zadanie vlastného modelu zostáva ako možnosť „Vlastný model".
- **Test modelu aj s časom:** pri modeli aj pri kľúči je tlačidlo Test, ktoré model reálne vyskúša a ukáže výsledok spolu s nameraným časom odpovede (napr. „Funguje · 0,8 s"). Test kľúča overuje kľúč spolu s práve vybraným modelom.
- **Zmeny platia bez reštartu:** po uložení sa nový poskytovateľ, model aj kľúč nasadia do bežiaceho Ultronu hneď — netreba ho reštartovať.
- **Len jeden Pilot a bez potvrdzovaní:** v rozhraní zostal jediný Pilot (ten, čo vidí obrazovku). Nepýta sa žiadne áno/nie potvrdenia — ani pri práci na webových stránkach; úlohu vykoná a kroky zapíše do prehľadu. Zastaví sa len na prihlasovacej, heslovej alebo CAPTCHA obrazovke, kde heslá nepíše.
- **Slovenčina všade:** keď je zapnutá slovenčina, odpovede, hlásenia aj opisy krokov Pilota sú po slovensky — vrátane lokálnej zálohy cez Ollamu. Ak by odpoveď ušla do angličtiny, Ultron sa raz automaticky prepýta po slovensky.
- **Štartovací výpis modelov:** pri spustení cez Start Ultron sa vypíše, s čím Ultron štartuje — hlavný mozog (poskytovateľ a model), lokálna záloha, vision model pre Pilota, model rozpoznávania reči a hlas.
