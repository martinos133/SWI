# Žiadosť o ubytovanie

Webová aplikácia na podávanie a spracovanie žiadostí o ubytovanie na univerzitných
internátoch. Návrh vychádza z dokumentu *Detailný návrh riešenia – Žiadosť o ubytovanie B*,
architektúra a rozsah riešenia sú opísané v [docs/architektura.md](docs/architektura.md).

## Spustenie

```bash
npm install
cp .env.example .env      # nastav APP_SECRET (aspoň 32 znakov)
npm run db:migrate        # vytvorí SQLite databázu
npm run db:seed           # naplní ukážkové dáta
npm run dev
```

Aplikácia beží na <http://localhost:3000>. Po zmene Prisma schémy reštartuj `npm run dev`,
inak dev server drží starého Prisma klienta.

## Demo účty

Prihlásenie je simulované univerzitné SSO, heslo netreba. Druhý faktor (6-miestny kód)
sa v ukážkovom režime zobrazí priamo na stránke overenia.

| Konto | Rola | Čo ukázať |
|---|---|---|
| `novakova` | Študentka | Ešte nemá žiadosť – celý postup od vyplnenia po podanie |
| `kollar` | Študent | Žiadosť čaká na doplnenie dokladu |
| `muha` | Martin Muha – referent (administrátor) | Posúdenie dokladov, termíny a konania, výpočet poradia a pridelenie |
| `galova` | Dóra Gálová – ubytovacia komisia | Kritériá a váhy, rozhodovanie o odvolaniach |
| `francisci` | Adrián Francisci – správca internátov | Kapacity internátov a typy izieb |

Prihlásiť sa dá aj ľubovoľným študentom zo seedu, ak do poľa zadáš jeho login (napr. `benko18`).

Termíny konania v seede sa počítajú od dňa spustenia (podávanie práve prebieha), takže ukážka
funguje kedykoľvek. Pred prezentáciou stačí `npm run db:seed`. Nové konanie na ďalší akademický
rok založí referent v časti *Termíny*.

Seed obsahuje aj uzavretý minulý akademický rok – potvrdený výpočet poradia, pridelenia,
náhradníkov, dve rozhodnuté odvolania a doklady zmazané po uplynutí doby uchovávania.
Referent ho zobrazí prepnutím konania v časti *Termíny*.

## Skripty

| Príkaz | Účel |
|---|---|
| `npm run dev` | vývojový server |
| `npm run build` | produkčný build |
| `npm test` | testy prípadov použitia UC.01 – UC.10 bez UI (`tests/uc`) a unit testy (výpočet poradia, stavový automat, dátumy, blokovanie druhého faktora) |
| `npm run test:uc` | iba testy prípadov použitia, prehľadný výpis po UC |
| `node scripts/test-figures.mjs` | obrázky výsledkov testov do dokumentu (`docs/screenshots/testy`) |
| `npm run test:e2e` | E2E testy v Playwright (Google Chrome) vrátane kontroly prístupnosti a mobilu |
| `npm run screenshots` | screenshoty celého konania do `docs/screenshots` |
| `npm run db:deploy` | migrácie na vzdialenú libSQL/Turso databázu |
| `npm run db:seed` | znova naplní databázu ukážkovými dátami |
| `npm run retencia` | zmaže doklady po uplynutí doby uchovávania |

Pri každom pushi do `main` a v pull requestoch spúšťa GitHub Actions ([ci.yml](.github/workflows/ci.yml))
lint, kontrolu typov, unit testy, audit produkčných závislostí a E2E testy.

## Štruktúra

```
prisma/              schéma, migrácie, seed
src/app/
  login, sso         prihlásenie (SSO + 2FA)
  student/           prehľad, žiadosť, doklady, odvolanie
  referent/          žiadosti, poradie a pridelenie, termíny
  komisia/           odvolania, kritériá
  spravca/           internáty a kapacity
  audit/             auditný záznam a odoslané e-maily
  doklad/[id]        stiahnutie dešifrovaného dokladu
src/lib/
  ranking.ts         výpočet bodov, poradia a návrh pridelenia (čisté funkcie)
  evaluation.ts      beh výpočtu, overenie zopakovateľnosti, potvrdenie s kontrolou kapacity
  status.ts          stavový automat žiadosti
  applications.ts    zmena stavu s auditom a e-mailom
  storage.ts         šifrované doklady v databáze (AES-256-GCM)
  ais.ts             simulácia akademického IS
tests/uc/            testy prípadov použitia UC.01 – UC.10 bez UI (serverové akcie nad SQLite)
e2e/                 end-to-end testy v prehliadači (Playwright)
```

## Dokumentácia

- [docs/architektura.md](docs/architektura.md) – technológie, rozsah a stavový automat
- [docs/DNR-kapitoly-5-6.md](docs/DNR-kapitoly-5-6.md) – dátový model a prototyp pre dokument DNR
- [docs/screenshots](docs/screenshots) – ER diagram a screenshoty
- [DEPLOY.md](DEPLOY.md) – nasadenie na server (produkcia: https://swi.becode.sk)
