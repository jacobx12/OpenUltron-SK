# OpenUltron SK • Slovenský hlas a tím agentov

## Aktualizácia z OpenUltron SK

Stiahni si [aktuálne zdrojové súbory](https://github.com/jacobx12/OpenUltron-SK/archive/refs/heads/main.zip) alebo v čistom pracovnom priečinku existujúceho klonu spusti `git pull --ff-only origin main`. Pri ZIP súbore použi nový priečinok. Potom spusti `INSTALOVAT.cmd`. Pôvodné nastavenia v domovskom priečinku zostanú zachované. Ak už máš vybraný hlavný model, môžeš v menu rovno zvoliť **4**.

**Tím agentov** rieši jednu úlohu spoločne. Existujúca **reťaz mozgov** naďalej určuje poradie modelov pre bežný chat. [Pôvodný návod pre PC](NAVOD-PC-SK.md) opisuje aj Pilota a správu záložných modelov.

## Prvé spustenie na Windows 10 alebo 11 (x64)

Najjednoduchšia cesta je dvojklik na **NAINSTALUJ-A-SPUSTI.cmd**: sám skontroluje potrebné nástroje (uv a Node.js), spustí inštaláciu cez INSTALOVAT.cmd a nakoniec program spustí cez SPUSTIT.cmd. Kroky nižšie použi vtedy, ak chceš inštaláciu prejsť ručne po častiach.

1. Ukonči starú verziu cez ikonu pri hodinách. Rozbaľ **celý ZIP** do nového krátkeho priečinka, napríklad do `C:\Ultron`. Otvor priečinok, v ktorom vidíš súbor `INSTALOVAT.cmd`. Nič nekopíruj do starého projektu. Obe verzie štandardne zdieľajú nastavenia v `%USERPROFILE%\.openjarvis`. Ak ich chceš uchovať oddelene, pozri nižšie.
2. Dvakrát klikni na **INSTALOVAT.cmd**. Skript skontroluje uv a Node.js, cez uv pripraví Python 3.12 a knižnice, cez npm rozhranie, pri dostupnom Rust zostaví pamäťový modul a nakoniec otestuje lokálny hlas. Potrebuje internet. Pri prvom spustení sa môžu doťahovať aj hlasové modely.
3. Ak chýba uv alebo Node.js, otvor CMD a spusti nasledujúce príkazy pre chýbajúce programy. Potom zatvor CMD a znova spusti **INSTALOVAT.cmd**.

```bat
winget install --id astral-sh.uv -e
winget install --id OpenJS.NodeJS.LTS -e
```

Na zostavenie pamäťového modulu potrebuješ [Rust](https://rustup.rs/) a nástroje Visual Studio Build Tools s podporou C++. Ak inštalátor modul preskočí, po doplnení nástrojov spusti inštaláciu znova.

Ak už máš starý Node.js, aktualizuj ho cez `winget upgrade --id OpenJS.NodeJS.LTS -e`. Potrebuješ Node.js 22.22 alebo novší. Bez winget použi [inštaláciu uv](https://docs.astral.sh/uv/getting-started/installation/) a [Node.js LTS](https://nodejs.org/).

4. Na konci inštalácie sa otvorí **NASTAVENIA.cmd**. Zadaj číslo a stlač Enter. Odporúčam najprv **1 → 3** pre slovenský offline hlas a potom **3** pre hlavný model. Nulu použi na návrat alebo ukončenie menu.
5. Spusť **SPUSTIT.cmd**. Počkaj na okno a klikni na guľu alebo napíš otázku. Pri problémoch sa vráť do **NASTAVENIA.cmd → 6**. Inštaláciu netreba opakovať pri každom štarte.

## Vyber si spôsob používania

| Čo chceš | Ako začať |
|---|---|
| Už mám model v Ollame | Spusť Ollamu. V CMD skús `ollama list`. V menu vyber **3 → 1 → 2** a číslo dostupného modelu. |
| Chcem lokálny model bez kľúča API | Nainštaluj [Ollamu](https://ollama.com/download) a v CMD spusti `ollama pull qwen3.5:2b`. Potom ho vyber ako v riadku vyššie. |
| Chcem OpenRouter, Gemini, NVIDIA alebo iné API | V menu vyber **3** a potom poskytovateľa. Ak kľúč chýba, menu ukáže odkaz a vyžiada si ho. Vyber model zo zoznamu alebo zadaj presné ID. |
| Chcem použiť existujúci OmniRoute | V menu **3** zvoľ OmniRoute. Musí už byť nainštalovaný a nakonfigurovaný. Bežné priame API ani Ollama ho nepotrebujú. |
| Chcem vyskúšať spoluprácu bez ďalších kľúčov | Všetkým agentom nastav jeden dostupný model a rôzne roly. |

**Súkromie.** Ak chceš odpovede na PC bez cloudu, v hlasovom okne vyber **Nastavenia → Model AI → Iba lokálne**, prepis **Súkromné (Whisper)** a hlas **offline**. Vyber skutočne lokálny model Ollama. Samotná voľba offline hlasu mení iba čítanie textu. Ďalšie funkcie, napríklad vyhľadávanie, online hlas, kamera a služby tretích strán, môžu vyžadovať pripojenie. Ak je spustený OmniRoute, môže sa naďalej zapájať do bežných požiadaviek samostatnej plávajúcej miniaplikácie.

## Menu v CMD

| Číslo | Na čo slúži |
|---|---|
| 1 | Zapnúť slovenčinu a zvoliť hlas Lukáš, Viktória alebo lokálny hlas. Po zmene obnov otvorené okno cez Ctrl+R. |
| 2 | Pridať alebo zmeniť trvalý kľúč vybraného poskytovateľa. Písanie je skryté. |
| 3 | Vybrať hlavný model. Vyber predvolený model, načítaj zoznam alebo vpíš ID. Pri dlhom zozname môžeš použiť filter, napríklad `:free`. Po zmene ukonči Ultron cez ikonu pri hodinách a spusti ho znova. |
| 4 | Nastaviť zostavu 2 až 6 agentov. Rolu prijmeš stlačením Enter alebo ju prepíšeš. V aplikácii vyber **Načítať tím z CMD**. |
| 5 | Overiť jeden model krátkou požiadavkou. Môže spotrebovať kredit. |
| 6 | Diagnostika závislostí a modelov. Ak používaš iba cloud, upozornenie o chýbajúcej Ollame je očakávané. |
| 0 | Vrátiť sa alebo zavrieť nastavenia. |

**Trvalé kľúče** sa ukladajú do `%USERPROFILE%\.openjarvis\cloud-keys.env` ako text. Súbor neodosielaj a kľúč nezadávaj do poľa pre ID modelu. Spárovanie s telefónom umožňuje pôvodnej aplikácii preniesť podporované kľúče. Zostava z CMD je v `team-preset.json` bez kľúčov.

## Nastavenia priamo v aplikácii

- V hlasovom okne klikni na ⚙ **Settings → Language you speak → Slovenčina**. Zmení sa rozhranie, jazyk prepisu, pokyny modelu a syntéza reči. Späť prepneš rovnakým výberom. V hlavnom chate je jazyk na začiatku stránky **Settings**.
- Pre hlasový modul Ultron vyskúšaj **Slovenský hlas → Vyskúšať hlas**. Lukáš a Viktória používajú online syntézu Microsoftu, ktorej sa posiela text. Pri výpadku sa skúsi eSpeak NG. Lokálny hlas znie robotickejšie a funguje bez tejto služby. Slovo na prebudenie je „Ultron“.
- Na Androide choď do **Settings → Voice and language → Slovenčina**. Telefón potrebuje slovenské rozpoznávanie reči a hlas TTS. Nový panel tímu v telefóne vyžaduje zostavenie aplikácie z aktualizovaných zdrojov. Tím potrebuje pripojenie k upravenému serveru na PC.
- Niektoré pokročilé hlásenia, systémové dialógy, dokumentácia, chyby poskytovateľov a pevné odpovede pôvodných nástrojov môžu zostať v angličtine. Pôvodné potvrdzovacie príkazy sú zachované. Pri potvrdení citlivej akcie sa riaď pôvodnou výzvou, napríklad „yes“ alebo „no“.

## Ako spustiť tím

1. Klikni na ikonu ľudí pri poli na správu alebo otvor **Nastavenia → Tím agentov · modely a API**. V hlavnom chate nájdeš rovnaké tlačidlo aj pri kľúčoch API.
2. Vyber poskytovateľa a klikni **Načítať modely**. Ak služba zoznam neposkytne, vpíš vlastné ID. V PC okne môžeš cez **Kľúč API** nastaviť aj dočasný kľúč pre celý tím na tomto PC. Platí do ukončenia servera. Neprepíše trvalý kľúč. Na trvalý použi menu CMD.
3. Prvý agent rozdeľuje prácu a spája návrhy. Šípkou posunieš iného na prvé miesto. Ďalším agentom daj rôzne úlohy. Zostava sa pamätá v danom prehliadači. Predvoľbu z CMD načítaš samostatným tlačidlom. Pri voľbe Iba lokálne sa ponúka len Ollama.
4. Klikni **Overiť modely**. Každá rôzna dvojica poskytovateľ a model dostane jednu krátku otázku. Zelené OK znamená, že prišla neprázdna odpoveď. Nehodnotí jej správnosť.
5. Do **Spoločnej úlohy** napíš napríklad „Priprav plán propagácie pizzerie na sedem dní s rozpočtom 50 €. Navrhni texty, skontroluj súčet cien a vyber tri priority.“ Zapni vzájomnú kontrolu a stlač **Spustiť tím**.
6. V **Správach medzi agentmi** rozbaľ jednotlivé návrhy a pripomienky. Pred zavretím si spoločnú odpoveď skopíruj. Diskusia žije iba v otvorenom okne. **Zastaviť** preruší ďalšie spracovanie, už odoslané požiadavky môžu byť účtované.

Tím rieši textové zadania. Nepoužíva Pilot ani automaticky nespúšťa príkazy. Vybrané modely dostanú zadanie, roly a zdieľané príspevky skrátené na prvých 3 200 znakov z každého. Cloudoví agenti pracujú súbežne, lokálna Ollama postupne kvôli pamäti. Pri výpadku sa zobrazí chyba. Ak zlyhá záverečné spojenie návrhov, môže ho skúsiť ďalší úspešný agent. Traja agenti s kontrolou bežne použijú 8 požiadaviek, najviac 9. Pred spustením skontroluj ceny a limity vybraných služieb.

## Ručná inštalácia cez CMD

V Prieskumníkovi otvor priečinok s týmto návodom. Do riadka s adresou napíš `cmd` a stlač Enter. Ak chceš mať úplne oddelené nastavenia, ešte pred prvým príkazom nastav `set "OPENJARVIS_HOME=%USERPROFILE%\.openjarvis-sk"`. Pri každom ďalšom spustení potom otvor CMD a nastav rovnakú premennú v tom istom okne.

```bat
uv sync --frozen --python 3.12 --extra desktop --extra voice --extra ultron-desktop --extra browser
cd frontend
npx -y npm@11.19.0 ci --no-audit --no-fund
cd ..
call .venv\Scripts\activate.bat
maturin develop -m rust/crates/ultron-python/Cargo.toml
NASTAVENIA.cmd
SPUSTIT.cmd
```

## Ak sa niečo nepodarí

| Čo vidíš | Ako postupovať |
|---|---|
| `ECONNREFUSED 127.0.0.1:8000` | Ukonči starú verziu a spusti celý projekt cez SPUSTIT.cmd. Samotné spustenie Vite zapína iba rozhranie. Pozri aj `%USERPROFILE%\.openjarvis\desktop-services.log` a `desktop.log`. |
| Model sa nezobrazí | Skontroluj `ollama list`, názov poskytovateľa a ID modelu. Pri cloudovej službe môže byť zoznam nedostupný aj pri funkčnom chate. |
| HTTP 401, 403 alebo 429 | Over kľúč, oprávnenia, limit a kredit. Pri zapnutom zámku vlastníka použi okno vlastníka. |
| Mikrofón nereaguje | Povoľ mikrofón vo Windows aj v prehliadači. Na začiatku vypni aktiváciu oslovením, klikni na guľu a povedz otázku. Pri prvom použití môže trvať stiahnutie viacjazyčného Whisperu. |
| Hlas nepočuť | Vyber lokálny hlas, klikni Vyskúšať hlas a skontroluj zvukové zariadenie. Ak chýbajú knižnice, po ukončení aplikácie spusti INSTALOVAT.cmd. |
