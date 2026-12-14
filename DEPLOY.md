# Nasadenie

Produkcia beží na **https://swi.becode.sk** – VPS Hetzner (Ubuntu 24.04, 2 GB RAM, `89.167.0.160`),
DNS záznam A `swi` v Cloudflare (*DNS only*).

Na serveri beží Dokploy s Traefikom a ďalšie aplikácie. SWI je samostatný Docker kontajner
`swi` v sieti `dokploy-network` s obmedzenou pamäťou (384 MB), takže ostatnú prevádzku
neovplyvní. Traefik ho sprístupňuje podľa súboru `/etc/dokploy/traefik/dynamic/swi.yml`
a sám vybaví certifikát Let's Encrypt.

| Čo | Kde |
|---|---|
| SQLite databáza (aj šifrované doklady) | zväzok `swi-data` → `/data/app.db` v kontajneri |
| Tajné kľúče (`APP_SECRET`, `CRON_SECRET`, …) | `/opt/swi/swi.env` |
| Denná údržba 03:15 (mazanie dokladov, záloha) | `/opt/swi/daily.sh`, `/etc/cron.d/swi` |
| Zálohy databázy (14 dní) | `/var/backups/swi` |

Pri štarte kontajnera sa automaticky aplikujú chýbajúce migrácie (`scripts/apply-migrations.mts`).

## Nasadenie novej verzie (automaticky)

Každý push do `main` nasadí GitHub Actions (`.github/workflows/ci.yml`, úloha *Nasadenie na swi.becode.sk*):

1. prejdú lint, kontrola typov, unit testy, testy prípadov použitia a E2E testy,
2. runner zostaví Docker image (server má na build málo pamäte),
3. pošle ho cez SSH na server, kde skript `/opt/swi/deploy-image.sh` reštartuje kontajner
   a počká, kým je zdravý; ak nová verzia nenaštartuje, **vráti predchádzajúcu**,
4. overí, že https://swi.becode.sk odpovedá.

Ak niektorý test zlyhá, nasadenie sa nespustí. Výpadok pri reštarte je asi 10 sekúnd.
Priebeh je v GitHube v záložke **Actions**, na serveri v `/var/log/swi-deploy.log`.

GitHub Actions má na serveri vlastný SSH kľúč (`github-actions-swi`), ktorý smie spustiť iba
nasadzovací skript (`restrict,command="/opt/swi/deploy-image.sh"` v `authorized_keys`).
Odtlačok servera je v `deploy/known_hosts`.

### Zapnutie (raz)

```bash
./deploy/setup-ci.sh
```

Skript vytvorí kľúč `~/.ssh/swi_github_actions`, nahrá nasadzovací skript na server a povolí
kľúč. Potom v GitHube: **Settings → Secrets and variables → Actions → New repository secret**,
názov `SWI_DEPLOY_SSH_KEY`, hodnota = obsah súboru `~/.ssh/swi_github_actions`
(`pbcopy < ~/.ssh/swi_github_actions`). Bez tohto secretu sa nasadenie v CI iba preskočí.

Zrušenie: zmazať secret v GitHube a riadok `github-actions-swi` z `/root/.ssh/authorized_keys`.

### Ručné nasadenie

Z koreňa repozitára (vyžaduje Docker a vlastný SSH kľúč na serveri):

```bash
./deploy/deploy.sh
```

`./deploy/deploy.sh --seed` navyše **prepíše databázu** ukážkovými dátami.

## Príprava nového servera

Server s Dokploy (Docker Swarm + Traefik) stačí raz pripraviť:

```bash
ssh root@IP 'bash -s' < deploy/server-setup.sh
```

Vygeneruje tajné kľúče, vytvorí dátový zväzok, smerovanie v Traefiku a denné úlohy.

## Užitočné príkazy na serveri

```bash
docker ps --filter name=swi          # stav aplikácie
docker logs -f swi                   # logy aplikácie
docker stats --no-stream swi         # spotreba pamäte
cat /var/log/swi-daily.log           # výsledok dennej údržby
tail /var/log/swi-deploy.log         # história nasadení
ls /var/backups/swi                  # zálohy databázy
```

---

## Alternatíva: Vercel + Turso

Aplikácia nepotrebuje disk – databáza aj šifrované doklady sú v libSQL, takže beží na
serverless hostingu. Kroky, ktoré vyžadujú prihlásenie do tvojich účtov:

## 1. Databáza Turso

```bash
brew install tursodatabase/tap/turso
turso auth login
turso db create ubytovanie
turso db show ubytovanie --url          # libsql://ubytovanie-<user>.turso.io
turso db tokens create ubytovanie       # DATABASE_AUTH_TOKEN
```

Vytvorenie tabuliek a ukážkových dát (z tohto repozitára):

```bash
DATABASE_URL="libsql://…" DATABASE_AUTH_TOKEN="…" npm run db:deploy
DATABASE_URL="libsql://…" DATABASE_AUTH_TOKEN="…" APP_SECRET="…" npm run db:seed
```

`APP_SECRET` pri seede musí byť rovnaký ako na Verceli, inak sa ukážkové doklady nedajú dešifrovať.

## 2. Vercel

1. Na <https://vercel.com/new> importuj repozitár `martinos133/SWI` (framework Next.js sa rozpozná sám).
2. V *Environment Variables* nastav:

| Premenná | Hodnota |
|---|---|
| `DATABASE_URL` | `libsql://…` z Turso |
| `DATABASE_AUTH_TOKEN` | token z Turso |
| `APP_SECRET` | `openssl rand -base64 36` |
| `CRON_SECRET` | `openssl rand -hex 24` |
| `APP_URL` | `https://<projekt>.vercel.app` |

3. Deploy. Denný cron na mazanie dokladov po uplynutí doby uchovávania je v `vercel.json`.

Pri ďalších zmenách schémy stačí po pushnutí spustiť `npm run db:deploy` proti Turso.

## Kontrola po nasadení

- `/login` ukáže termíny konania z databázy,
- prihlásenie `novakova` cez *Prihlásiť sa univerzitným kontom* → 2FA → prehľad študenta,
- `/doklad/<id>` bez prihlásenia presmeruje na prihlásenie.
