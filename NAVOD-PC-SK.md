# OpenUltron SK — PC verzia so slovenčinou (návod)

Toto je **zdrojový balíček** OpenUltronu 1.4.4 so slovenčinou — rovnako ako
originál, nie je to `.exe` inštalátor. Prvý štart si stiahne závislosti a modely,
preto chvíľu trvá a potrebuje internet. Všetko z originálu zostáva: orb/HUD,
wake word „Ultron“, Pilot s myšou, Gmail/Kalendár, Ollama offline model,
free AI kľúče aj ostatné jazyky. Navyše je slovenčina.

**Nové v 1.4.4 — chyby backendu už nie sú ticho:** keď backend neodpovedá alebo odpovie chybou, panel **Systém** to ukáže na rovinu — číslo odpovede a čo znamená (401 = API token rozhrania chýba alebo neplatí, 403 = backend odmietol pôvod rozhrania, 404 = endpoint sa nenašiel, 5xx = chyba v backende, prípadne že backend vôbec neodpovedá) — namiesto večného „overujem…“ a „pripájam sa…“. Rovnako sa ohlási aj neúspešné zapnutie Pilota a chyba v SystemPulse. Keď spojenie nabehne, hláška sama zmizne. Backend, Pilot ani ďalšie funkcie sa v tejto verzii nemenia. Podrobnosti sú v sekcii „Novinky vo verzii 1.4.4" na konci návodu.

**Nové v 1.4.2 — Pilot je späť originálny a reťaz mozgov pod
kontrolou:** klasický Pilot je obnovený na presnú podobu z originálu
OpenUltronu (20 krokov, čítanie aj kreslených okien, ochrana pred
opakovaným klikaním na to isté) — v 1.4.0 bol v balíku starší a
neúplný. Potvrdzovania a hlásenia Pilota si po novom prepneš sám v
**AI a pripojenie** (predvolene: bez potvrdzovaní, hlásenia nahlas).
Reťaz mozgov sa ukladá natrvalo a nikto iný ju neprepíše, lokálny
mozog je vždy až posledný a v paneli **Systém** vidíš aj riadok
**Pokusy mozgov** — prečo sa preplo. Appka vie bežať aj čisto na
cloude bez Ollamy, hlas číta odpovede jazykom odpovede, panel
Aktivity je čitateľný a tá istá vyslovená veta sa nespracuje
dvakrát. Podrobnosti sú v sekcii „Novinky vo verzii 1.4.2" na konci
návodu.

**Nové v 1.4.1 — opravy buildu a uložených chatov:** frontend sa už
zostaví bez chýb aj príkazom `npm run build` (verzia 1.4.0 hlásila na
Windowse 3 chyby). Taliančina je doplnená medzi plnohodnotné jazyky
rozhrania a hlasu. Panel uložených chatov v telefóne teraz naozaj
funguje — chaty sa dajú prepínať, vytvárať, premenovať aj mazať a každý
si drží vlastný kontext. A appka už nepadá pri štarte tam, kde prehliadač
nemá vlastný hlas (Linux, WebView). Podrobnosti sú v sekcii „Novinky vo
verzii 1.4.1" na konci návodu.

**Nové v 1.4.0 — správy bez vymýšľania, jazyk podľa teba a poriadok
v modeloch:** odpoveď na otázku o správach skladá samotná appka z
výsledkov vyhľadávania (titulok, zdroj, dátum) — model si už nemôže
nič domyslieť a keď sa nič aktuálne nenájde, appka to povie na rovinu.
Ultron odpovedá v jazyku tvojej poslednej správy: píšeš po anglicky,
odpovie po anglicky, píšeš po slovensky, odpovie po slovensky. A v
desktop rozhraní sa cloud modely už nepokúšajú načítať cez lokálnu
Ollamu (koniec chyby „Preload failed: 404") a kľúče majú jediné
úložisko. Podrobnosti sú v sekcii „Novinky vo verzii 1.4.0" na konci
návodu.

**Nové v 1.3.0 — reťaz mozgov a návrat klasického Pilota:** v nastaveniach
je zoznam 1 až 5 mozgov v poradí — keď jeden zlyhá, odpovie ďalší v poradí
a lokálna Ollama je len jeden z nich (dá sa vypnúť aj odstrániť). Vision
model pre Pilota a čítanie obrazovky sa dá zvoliť od ľubovoľného
poskytovateľa. Pilot je opäť pôvodný klasický a kroky vykonáva rovno, bez
áno/nie potvrdzovaní. Podrobnosti sú v sekcii „Novinky vo verzii 1.3.0"
na konci návodu.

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

- **Mozgy (nové v 1.3.0)** — zoznam 1 až 5 mozgov v poradí priority.
  Každý mozog má poskytovateľa (NVIDIA, OpenRouter, Gemini, GLM, OpenAI,
  Claude, DeepSeek, iná kompatibilná služba, OmniRoute alebo
  **Lokálne — Ollama**), model zo zoznamu, vlastný **Test** aj s časom
  odpovede, prepínač zapnúť/vypnúť, posun hore/dole a odstránenie.
  Tlačidlom **Pridať mozog** pridáš ďalší, najviac 5. Tvoje doterajšie
  nastavenie (hlavný poskytovateľ + Ollama záloha) sa pri prvom spustení
  samo prevedie na mozog 1 a mozog 2 — nič sa nestratí.
  Uložená reťaz je jediný zdroj pravdy: mení sa len tu v **AI a
  pripojenie** (a vedomým klikom na model v palete, ktorý ho dá na
  1. miesto) — žiadne iné nastavenie, sprievodca ani reštart ju
  neprepíše a žiadny mozog si sám nedoplní model poskytovateľa.
- **Prednastavené reťaze (nové v 1.4.2)** — nad zoznamom mozgov sú tri
  tlačidlá: **Cloud + lokálna záloha** (NVIDIA Super VL, NVIDIA Gemma
  3 12B, NVIDIA Lightning a lokálny `qwen3.5:9b` — presne táto reťaz sa
  nastaví aj sama pri čerstvej inštalácii), **Len cloud** (tie isté tri
  cloudové mozgy bez lokálneho) a **Len lokálne** (len lokálny
  `qwen3.5:9b`). Klik len vyplní formulár — nič sa hneď neukladá,
  reťaz sa zapíše až tlačidlom **Uložiť**, a prednastavenie nikdy samo
  neprepíše reťaz, ktorú už máš uloženú.
- **API kľúč** — pri každom mozgovi je pole na kľúč jeho poskytovateľa
  a **Test**: appka kľúč skutočne overí u providera a povie, či funguje. Vedľa poľa je **oko** — prepne
  pole na viditeľný text, aby si si skontroloval, čo si vložil (to isté
  oko má aj pole hesla aplikácie Gmail). Uložený kľúč sa ukazuje len
  maskovaný (napr. `...M8K-`), celý ho nevidí nikto. Kľúč je spoločný
  pre všetkých mozgov toho istého poskytovateľa — zadáva sa raz.
- **Výber modelov (Cloud Models)** — tie isté kľúče spravuješ aj vo
  výbere modelov: pri každom providerovi je pole na kľúč, **Test** a
  stav, či je online, pri modeli tlačidlo **Nastaviť ako predvolené**
  a odznak **Zadarmo** alebo cena. Všetko sa ukladá do toho istého
  `cloud-keys.env` ako tu v Settings.
- **Model** — pri NVIDIA je predvyplnený overený
  `nvidia/nemotron-3.5-super-vl-120b-a12b` (odpovedá správne a rýchlo;
  predvolený Lightning často odpovedá prázdnym textom, appka ťa na to
  upozorní, keby si ho vybral).
- **Vision model (nové v 1.3.0)** — poskytovateľ a model, ktorým Pilot
  a čítanie obrazovky vidia (napr. NVIDIA Super VL). Ponúkajú sa len
  modely, ktoré prijímajú obrázky, kľúč sa berie z nastavení daného
  poskytovateľa (žiadne druhé zadávanie) a **Test** overí model aj
  s testovacím obrázkom. Keď pole necháš prázdne, platí doterajšie
  správanie (vstavaný zoznam, potom lokálny model).
- **Slovenčina** — jeden prepínač zapíše všetko potrebné naraz
  (počúvanie, odpovede, hlas aj Whisper model).
- **Gmail** — adresa a heslo aplikácie (to je špeciálne heslo z Google
  účtu, nie tvoje bežné heslo).
- **Model na čítanie obrazovky** — lokálny model pre čítanie obrazovky,
  keď nie je nastavený vision model vyššie.
- **Uložiť** — zapíše ten istý `cloud-keys.env` ako starý setup.
  Zmeny platia **hneď, bez reštartu** — aj reťaz mozgov.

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
- Pilot: povedz „zapni pilota“ alebo stlač **Režim Pilot** v HUD; zastavíš
  ho dvojitým Esc, pohybom myši alebo slovom „zastav“. Kroky vykonáva rovno,
  bez áno/nie potvrdzovaní (od 1.3.0 aj pri akciách, pri ktorých sa predtým
  pýtal) — jediná brzda je tvoje zastavenie.
- **Pilot PC bol v 1.3.0 odstránený.** V 1.2.2 klasického Pilota nahradil
  vision Pilot PC, v tvojom teste však nefungoval, tak je od 1.3.0 jediným
  Pilotom opäť pôvodný klasický **Režim Pilot**. Tlačidlo ani hlasový
  spúšťač na Pilot PC už v rozhraní nie sú.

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
- **Len jeden Pilot a bez potvrdzovaní:** v rozhraní je jediný Pilot a nepýta sa žiadne áno/nie potvrdenia — ani pri práci na webových stránkach; úlohu vykoná a kroky zapíše do prehľadu. (Ktorý Pilot to je, sa v 1.3.0 zmenilo — pozri novinky 1.3.0 nižšie.)
- **Slovenčina všade:** keď je zapnutá slovenčina, odpovede, hlásenia aj opisy krokov Pilota sú po slovensky — vrátane lokálnej zálohy cez Ollamu. Ak by odpoveď ušla do angličtiny, Ultron sa raz automaticky prepýta po slovensky.
- **Štartovací výpis modelov:** pri spustení cez Start Ultron sa vypíše, s čím Ultron štartuje — hlavný mozog (poskytovateľ a model), lokálna záloha, vision model pre Pilota, model rozpoznávania reči a hlas.

## Novinky vo verzii 1.3.0

- **Reťaz mozgov:** namiesto jedného mozgu s natvrdo danou lokálnou zálohou je v **Settings → AI a pripojenie** zoznam 1 až 5 mozgov v poradí priority. Ultron sa pýta zapnutých mozgov v poradí; keď jeden zlyhá (chyba, prázdna odpoveď, timeout), ide ďalší. Lokálna Ollama je len ďalší typ mozgu — dá sa vypnúť alebo úplne odstrániť a žiadna natvrdo daná záloha už neexistuje. Keď zlyhajú všetky zapnuté mozgy, Ultron to povie na rovinu (po slovensky, keď je slovenčina zapnutá). Tvoje doterajšie nastavenie sa pri prvom spustení samo prevedie na mozog 1 (cloud) + mozog 2 (lokálna Ollama, zapnutá). Panel **Systém** v HUD ukazuje, ktorý mozog práve odpovedal (napr. „Mozog: OpenRouter · Super VL“). Zmeny platia živo bez reštartu.
- **Vision model:** v AI a pripojení si zvolíš poskytovateľa a model, ktorým Pilot a čítanie obrazovky vidia — ponúkajú sa len modely so vstupom pre obrázky (pri NVIDIA odporúčaný Super VL), kľúč sa berie z nastavení poskytovateľa a Test overí model aj s testovacím obrázkom. Prázdne pole = doterajšie správanie. Štartovací výpis potom ukazuje zvolený vision model.
- **Klasický Pilot je späť:** jediný Pilot v HUD je opäť pôvodný **Režim Pilot**; vision Pilot PC je z rozhrania úplne odstránený (žiadne tlačidlo ani hlasový spúšťač). Klasický Pilot už nemá **žiadne** áno/nie potvrdenia — kroky rovno vykonáva, zastavíš ho len ty (Stop / dvojité Esc / pohyb myši). Pri zapnutej slovenčine sú jeho hlásenia a pokyn modelu po slovensky; samotné príkazové riadky modelu zostávajú v príkazovom jazyku Pilota.
- **Všetci poskytovatelia vo výbere modelov:** zoznam nainštalovaných modelov v palete (Ctrl+K) už neukazuje len modely jedného poskytovateľa — pod zoznamom pribudli skupiny všetkých nakonfigurovaných poskytovateľov (OpenAI, OpenRouter zo živého katalógu, Google, Anthropic, Atlas Cloud, NVIDIA aj lokálna Ollama) v jednom vyhľadávateľnom zozname, každý model s odznakom poskytovateľa a odznakom Zadarmo/cenou. Poskytovateľ bez uloženého kľúča je sivý s poznámkou „Chýba kľúč“ (OpenRouter katalóg je verejný, ten vidíš vždy). Klik na model z iného poskytovateľa ho nastaví ako mozog (prvý v reťazi) cez tie isté nastavenia pripojenia a platí hneď; záložka **Stiahnuť** (Ollama) zostáva bez zmeny.
- **Správy fungujú:** otázka na správy/novinky (po slovensky aj anglicky, aj s témou — napr. „najnovšie správy o Kube a USA“) ide rovno do webového vyhľadávania a odpoveď vzniká zo skutočných nájdených titulkov. Opravená je aj agentná slučka: keď model vyhľadávanie len ohlási textom namiesto volania nástroja, appka ho vykoná zaňho a výsledky mu vráti na zhrnutie. Keď vyhľadávanie nič nenájde, Ultron to povie na rovinu namiesto tichého zastavenia.

## Novinky vo verzii 1.4.0

- **Správy skladá appka, nie model:** odpoveď na otázku o správach sa skladá priamo z výsledkov webového vyhľadávania — zoznam titulkov so zdrojom a dátumom (ak ho výsledok nesie). Model odpoveď neprepisuje ani nedopĺňa, takže si nemôže domyslieť udalosti, ktoré sa nestali. Každá nová otázka na správy znamená nové vyhľadávanie; staršie odpovede v rozhovore nie sú zdrojom faktov. Keď vyhľadávanie k téme nič aktuálne neprinesie, Ultron to povie na rovinu („k tejto téme som teraz nič nové nenašiel“) namiesto vymysleného príbehu.
- **Jazyk odpovede = jazyk tvojej správy:** Ultron odpovedá v jazyku, v akom si napísal poslednú správu — po slovensky po slovensky, po anglicky po anglicky, a to aj pri zapnutom prepínači Slovenčina (ten znamená slovenské prostredie, nie zákaz angličtiny). Keď sa jazyk z krátkej správy nedá určiť, platí slovenčina. Ak model aj tak odpovie v zlom jazyku (vrátane anglickej frázy „I cannot understand your request“), Ultron sa raz prepýta a odpoveď opraví; tá fráza sa k tebe po slovensky nedostane.
- **Cloud modely sa nenačítavajú cez Ollamu:** v desktop rozhraní (paleta modelov) sa cloud modely (NVIDIA, OpenRouter, Google, OpenAI a ďalší) nastavujú rovno ako mozog cez nastavenia pripojenia — žiadne prednačítanie cez lokálnu Ollamu, takže chyba „Preload failed: 404“ je preč. Prednačítanie cez Ollamu patrí len skutočne lokálnym modelom, ktoré máš stiahnuté.
- **Jedno úložisko kľúčov:** API kľúče poskytovateľov sa ukladajú len na jedno miesto (nastavenia pripojenia na serveri — cloud-keys.env). Aj stará sekcia kľúčov v nastaveniach desktop appky číta a zapisuje tam: keď kľúč niekde zmeníš alebo odstrániš, platí to všade (nastavenia, panel Cloud Models aj výber modelov).

## Novinky vo verzii 1.4.1

- **Build frontendu bez chýb:** príkaz `npm run build` v priečinku `frontend` prebehne celý (kontrola typov aj zostavenie). Vo verzii 1.4.0 končil tromi chybami — chýbajúca taliančina v zozname jazykov a dve chyby okolo karty Pilota v telefónnom HUD.
- **Taliančina ako plnohodnotný jazyk:** taliančina (it-IT) je doplnená do zoznamu jazykov v nastaveniach — Ultron v nej odpovedá aj rozpráva rovnako ako v ostatných jazykoch. Vo verzii 1.4.0 bola v zozname hlasov, ale nie v type nastavení, a preto padal build.
- **Uložené chaty v telefóne fungujú:** v telefónnom HUD (panel Chaty) sa dajú uložené chaty prepínať, vytvárať, premenúvať a mazať; každý chat si pamätá vlastný rozhovor aj kontext pre AI. Hlavný chat zostáva zdieľaný s PC ako doteraz, ostatné zostávajú len v telefóne. Vo verzii 1.4.0 panel chýbal napojený na stránku, takže sa karta Pilota a chatov nedala správne zostaviť.
- **Karta Pilota je späť v správnej podobe:** po ťuknutí na Pilota sa ukáže karta s vysvetlením a tlačidlom štartu (rovnaká karta, akú má originál) — vykresľuje ju stránka, nie HUD.
- **Štart bez hlasu prehliadača nepadá:** na Linuxe a vo WebView, kde prehliadač nemá vlastný hlas (speechSynthesis), appka s uloženým „browser" hlasom pri štarte spadla. Po novom sa taký hlas sám prepne na hlas Ultrona.
- **Doplnená slovenčina:** chýbajúce slovenské preklady pre panel chatov a ďalšie hlášky sú doplnené; kontrola pokrytia slovníka je zelená.

## Novinky vo verzii 1.4.2

- **Pilot je obnovený na originál:** klasický Režim Pilot je presne ten z pôvodného OpenUltronu — 20 krokov na úlohu (predtým 8), čítanie textu aj z okien, ktoré si kreslia vlastné rozhranie (OCR), správne čítanie obrazovky aj pri minimalizovaných Store aplikáciách, ochrana pred opakovaným klikaním na cieľ, ktorý nereaguje, a nápoveda modelu po zlej odpovedi. Vo verzii 1.4.0 bol v balíku starší neúplný Pilot, preto nešiel ako originál. Z našich vecí zostali len slovenské hlásenia a prepínače nižšie.
- **Dva prepínače Pilota (v AI a pripojenie, sekcia Pilot):** **Potvrdzovania pred akciou** — zapnuté: Pilot sa pred krokom, ktorý niečo odošle, zmaže alebo kúpi, najprv spýta (pôvodné správanie originálu); vypnuté (predvolené): kroky idú rovno ako doteraz. **Stíšiť hlásenia Pilota** — zapnuté: Pilot počas práce nehovorí kroky nahlas; texty v chate a stavové hlásenia na obrazovke zostávajú. Oba prepínače platia hneď, bez reštartu, a štartovací výpis ich stav ukazuje.
- **Reťaz mozgov: poradie, trvalosť a Hybrid:** lokálny mozog je vždy až úplne posledný — nastúpi len po reálnom zlyhaní všetkých cloud mozgov (chyba, timeout, prázdna odpoveď), aj v Hybrid režime a aj keď je v zozname uložený v strede. Uložená reťaz je jediný zdroj pravdy: sprievodca, paleta ani reštart ju neprepíšu a žiadny mozog si sám nedoplní predvolený model poskytovateľa (to bol dôvod, prečo sa v reťazi objavoval Lightning). Režim v paneli Systém sa odvodzuje od reťaze, nie od starých sond. Nové sú aj **prednastavené reťaze** a riadok **Pokusy mozgov** — pozri časti vyššie a nižšie.
- **Hlas nasleduje jazyk odpovede:** Ultron číta odpoveď hlasom jazyka, v ktorom odpovedá — slovenskú odpoveď po slovensky, anglickú anglickým hlasom podľa zvolenej varianty (britská/americká/indická), a rovnako aj ostatné jazyky, pre ktoré má hlas. Ručne zvolený hlas platí ďalej, ale len pre svoj jazyk: keď sa jazyk rozhovoru prepne, hlas sa prepne s ním. Keď pre jazyk odpovede hlas nie je, použije sa najbližší dostupný.
- **Panel Aktivity je čitateľný:** záznamy nástrojov (napr. webové vyhľadávanie) ukazujú ľudský súhrn — čo sa hľadalo, koľko výsledkov prišlo a ich titulky so zdrojmi. Surové dáta (JSON a interné obálky) sú až v rozbaľovacom detaile „Zobraziť surové dáta".
- **Tá istá veta sa nespracuje dvakrát:** v hands-free režime sa rovnaká vyslovená veta v krátkom slede (a počas prehrávania odpovede) spracuje len raz, takže sa otázka ani odpoveď neopakujú viackrát za sebou. Po pár sekundách sa tá istá otázka dá normálne položiť znova.

## Novinky vo verzii 1.4.4

- **Panel Systém ukazuje chybu namiesto ticha:** keď volania na backend (health/stats) zlyhajú, riadky Režim, Rýchlosť a Čas behu ukážu konkrétnu odpoveď backendu — 401 (API token rozhrania chýba alebo neplatí), 403 (backend odmietol pôvod (origin) rozhrania), 404 (endpoint sa nenašiel), 5xx (chyba v backende) alebo hlášku, že backend je nedostupný. Doteraz sa chyba potichu zahodila a panel zostal visieť na „checking…“ / „connecting…“. Keď spojenie nabehne, hláška sama zmizne a panel ukazuje hodnoty ako predtým.
- **Pilot a SystemPulse hlásia chyby:** neúspešné zapnutie Pilota sa ohlási hláškou „Pilota sa nepodarilo prepnúť.“ vrátane status kódu; SystemPulse ukáže chybu kontroly bežiacich agentov ako viditeľný pás. Ďalší úspech hlášky zmaže.
- **Len frontend:** backend, Pilot (pilot_mode / desktop_control), reťaz mozgov ani vzhľad sa nemenili. Samotná príčina problémov z verzie 1.4.3 (401 alebo 403) sa touto verziou nelieči — po novom ju ale panel pomenuje, takže sa dá riešiť cielene.

## Pokusy mozgov v paneli Systém

Keď Ultron odpovie, v HUD v paneli **Systém** (vpravo) pod riadkom **Mozog** nájdeš aj riadok **Pokusy mozgov**: ktoré mozgy z reťaze sa pri poslednej odpovedi skúšali, v akom poradí a s akým výsledkom — napr. „NVIDIA · Super VL: chyba: timeout 30 s → OpenRouter · Gemma: odpovedal". Mozog, ktorý nemá kľúč, sa nevolá a je zapísaný ako „preskočený: chýba kľúč". Lokálny mozog je v poradí pokusov vždy úplne posledný — nastúpi, až keď všetky cloud mozgy reálne zlyhajú (chyba, timeout alebo prázdna odpoveď), aj keď ho máš v nastaveniach uloženého v strede zoznamu.

## Prevádzka bez lokálneho modelu (len cloud)

Ultron vie bežať čisto na cloude, bez nainštalovanej Ollamy:

1. V **Settings → AI a pripojenie** lokálny mozog v reťazi **vypni** (prepínač) alebo ho **odstráň** (ikona koša).
2. Tam istým spôsobom nastav **vision model na cloud**: poskytovateľ + cloud model (napr. NVIDIA · Super VL).

V tomto režime nič nevolá Ollamu (localhost:11434) — odpovede mozgu, Pilot, čítanie obrazovky ani štartovacie kontroly. Pri štarte sa neprítomnosť Ollamy hlási neutrálne („Lokálny model vypnutý (len cloud)"), nie ako chyba. Čo potom nefunguje: **offline odpovede bez internetu** — keď vypadne internet alebo všetky cloud mozgy, nemá kto odpovedať, lebo lokálna záloha je vypnutá. Ak vision model nenastavíš na cloud a lokálny mozog je vypnutý, čítanie obrazovky nemá model a Ultron to povie na rovinu namiesto tichého pokusu o Ollamu.
