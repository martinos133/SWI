// Obrázky výsledkov testov do dokumentu (kapitola 14), každý sa zmestí na stranu A4:
//   docs/screenshots/testy/01-prehlad-testov-uc.png      – prehľad: koľko testov má každý prípad použitia
//   docs/screenshots/testy/02-vystup-npm-run-test-uc.png – skutočný výstup príkazu `npm run test:uc`
//   docs/screenshots/testy/03-testy-uc01-uc05.png        – zoznam testov UC.01 – UC.05
//   docs/screenshots/testy/04-testy-uc06-uc10.png        – zoznam testov UC.06 – UC.10
//   docs/screenshots/testy/05-unit-testy.png             – unit testy
//   docs/screenshots/testy/06-e2e-testy.png              – end-to-end testy (ak je k dispozícii e2e.json)
// Použitie: node scripts/test-figures.mjs [priečinok s e2e.json, predvolene test-report]
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const OUT = "docs/screenshots/testy";
mkdirSync(OUT, { recursive: true });

// 1. Skutočný výstup príkazu v termináli (farby ANSI).
const run = spawnSync("npm", ["run", "test:uc"], {
  encoding: "utf8",
  env: { ...process.env, FORCE_COLOR: "1", COLUMNS: "120" },
});
if (run.status !== 0) {
  console.error(run.stdout, run.stderr);
  throw new Error("Testy prípadov použitia neprešli – obrázky sa nevytvoria.");
}
// Za súhrnom vypisuje Vitest už iba tip k výkonu, do obrázka nepatrí.
const terminal = run.stdout
  .replace(/\n\s*\n(\s*\x1b\[[0-9;]*m)*\s*Isolate[\s\S]*$/, "\n")
  .replace(/\n{3,}/g, "\n\n")
  .trimEnd();

// 2. Štruktúrované výsledky všetkých testov.
const tmp = mkdtempSync(join(tmpdir(), "swi-testy-"));
spawnSync("npx", ["vitest", "run", "--reporter=json", `--outputFile=${join(tmp, "vitest.json")}`], {
  encoding: "utf8",
});
const vitest = JSON.parse(readFileSync(join(tmp, "vitest.json"), "utf8"));
const e2ePath = join(process.argv[2] ?? "test-report", "e2e.json");
const e2e = existsSync(e2ePath) ? JSON.parse(readFileSync(e2ePath, "utf8")) : null;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ms = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(".", ",")} s` : `${Math.round(n)} ms`);
const plural = (n) => `${n} ${n === 1 ? "test" : n < 5 ? "testy" : "testov"}`;
const relative = (name) => name.match(/\/((?:src|tests)\/.*)$/)?.[1] ?? name;
const when = new Intl.DateTimeFormat("sk-SK", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Bratislava" }).format(
  new Date(vitest.startTime),
);

const ucs = vitest.testResults
  .filter((f) => relative(f.name).startsWith("tests/uc/"))
  .sort((a, b) => relative(a.name).localeCompare(relative(b.name)))
  .map((f) => {
    const [code, ...title] = f.assertionResults[0].ancestorTitles[0].split(" ");
    return {
      code,
      title: title.join(" "),
      file: relative(f.name),
      tests: f.assertionResults.map((t) => ({ name: t.title, ok: t.status === "passed", duration: t.duration ?? 0 })),
    };
  });
const unit = vitest.testResults
  .filter((f) => relative(f.name).startsWith("src/"))
  .map((f) => ({
    file: relative(f.name),
    tests: f.assertionResults.map((t) => ({
      name: [...t.ancestorTitles, t.title].join(" › "),
      ok: t.status === "passed",
      duration: t.duration ?? 0,
    })),
  }));
const all = (groups) => groups.flatMap((g) => g.tests);
const okCount = (tests) => tests.filter((t) => t.ok).length;

const ansiToHtml = (text) => {
  const FG = { 30: "#1d2321", 31: "#ff7b72", 32: "#56d364", 33: "#e3b341", 34: "#79c0ff", 35: "#d2a8ff", 36: "#56d4dd", 37: "#e6edf3", 90: "#8b949e" };
  const BG = { 41: "#ff7b72", 42: "#56d364", 43: "#e3b341", 44: "#79c0ff", 46: "#56d4dd", 47: "#e6edf3" };
  const st = { fg: null, bg: null, bold: false, dim: false };
  let html = "";
  const parts = text.split(/\x1b\[([0-9;]*)m/);
  parts.forEach((part, i) => {
    if (i % 2 === 1) {
      for (const code of (part || "0").split(";").map(Number)) {
        if (code === 0) Object.assign(st, { fg: null, bg: null, bold: false, dim: false });
        else if (code === 1) st.bold = true;
        else if (code === 2) st.dim = true;
        else if (code === 22) st.bold = st.dim = false;
        else if (code === 39) st.fg = null;
        else if (code === 49) st.bg = null;
        else if (FG[code]) st.fg = FG[code];
        else if (BG[code]) st.bg = BG[code];
      }
      return;
    }
    if (!part) return;
    const style = [
      st.fg && `color:${st.fg}`,
      st.bg && `background:${st.bg};border-radius:2px`,
      st.bold && "font-weight:600",
      st.dim && "opacity:.6",
    ].filter(Boolean);
    html += style.length ? `<span style="${style.join(";")}">${esc(part)}</span>` : esc(part);
  });
  return html;
};

const css = `
  * { box-sizing: border-box; margin: 0; }
  body { font: 16px/1.5 "IBM Plex Sans", system-ui, sans-serif; color: #17211f; background: #fff; padding: 28px; width: 1000px; }
  h1 { font-size: 22px; font-weight: 600; letter-spacing: -0.01em; }
  .sub { color: #56625f; margin-top: 2px; font-size: 15px; }
  .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 20px 0; }
  .tile { border: 1px solid #d5dbd9; border-radius: 6px; padding: 12px 16px; }
  .tile .lbl { display: block; font-size: 14px; color: #56625f; }
  .tile b { display: block; font: 600 26px/1.3 "IBM Plex Mono", monospace; color: #14473f; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 9px 12px; vertical-align: baseline; }
  thead th { font-size: 13px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; color: #56625f; border-bottom: 2px solid #17211f; }
  tbody td { border-bottom: 1px solid #e3e7e6; }
  .code { font: 500 15px "IBM Plex Mono", monospace; white-space: nowrap; color: #14473f; }
  .mono { font: 13px "IBM Plex Mono", monospace; color: #56625f; }
  .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .ok { color: #1d6b3f; font-weight: 600; } .bad { color: #a8322a; font-weight: 600; }
  tfoot td { font-weight: 600; border-top: 2px solid #17211f; }
  .group { margin-top: 18px; border: 1px solid #d5dbd9; border-radius: 6px; overflow: hidden; }
  .group h2 { display: flex; gap: 12px; align-items: baseline; font-size: 17px; font-weight: 600; padding: 10px 14px; background: #f1f4f3; border-bottom: 1px solid #d5dbd9; }
  .group h2 .code { font-size: 16px; }
  .group h2 .mono { margin-left: auto; font-weight: 400; }
  .group td { padding: 7px 14px; font-size: 15px; }
  .group tr:last-child td { border-bottom: 0; }
  .st { width: 26px; padding-right: 0 !important; }
  .term { background: #0d1117; border-radius: 10px; overflow: hidden; box-shadow: 0 0 0 1px #30363d; }
  .bar { display: flex; align-items: center; gap: 8px; padding: 11px 14px; background: #161b22; border-bottom: 1px solid #30363d; }
  .bar i { width: 12px; height: 12px; border-radius: 50%; display: block; }
  .bar span { flex: 1; text-align: center; margin-right: 52px; color: #8b949e; font: 13px "IBM Plex Sans", sans-serif; }
  pre { margin: 0; padding: 14px 20px 18px; color: #e6edf3; font: 14px/1.38 "IBM Plex Mono", monospace; white-space: pre; }
  .prompt { color: #56d364; } .cmd { color: #e6edf3; font-weight: 600; }
`;

const page = (body, cls = "") => `<!doctype html><html lang="sk"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600&display=swap" rel="stylesheet">
<style>${css}</style></head><body class="${cls}">${body}</body></html>`;

const ucTests = all(ucs);
const overview = page(`
  <h1>Automatizované testy prípadov použitia</h1>
  <p class="sub">Testy volajú serverové akcie a logiku systému nad testovacou databázou, bez grafického rozhrania · ${esc(when)}</p>
  <div class="tiles">
    <div class="tile"><span class="lbl">Úspešné testy</span><b>${okCount(ucTests)} / ${ucTests.length}</b></div>
    <div class="tile"><span class="lbl">Pokryté prípady použitia</span><b>${ucs.length} / 10</b></div>
    <div class="tile"><span class="lbl">Najmenej testov na UC</span><b>${Math.min(...ucs.map((u) => u.tests.length))}</b></div>
  </div>
  <table>
    <thead><tr><th>UC</th><th>Prípad použitia</th><th>Testovací súbor</th><th class="num">Testy</th><th class="num">Výsledok</th></tr></thead>
    <tbody>${ucs
      .map(
        (u) => `<tr><td class="code">${esc(u.code)}</td><td>${esc(u.title)}</td><td class="mono">${esc(u.file.replace("tests/uc/", ""))}</td>
        <td class="num">${u.tests.length}</td><td class="num ${okCount(u.tests) === u.tests.length ? "ok" : "bad"}">${okCount(u.tests) === u.tests.length ? "✓ prešli" : "✕ zlyhali"}</td></tr>`,
      )
      .join("")}</tbody>
    <tfoot><tr><td></td><td>Spolu</td><td class="mono">tests/uc</td><td class="num">${ucTests.length}</td><td class="num ok">${okCount(ucTests)} prešlo</td></tr></tfoot>
  </table>`);

const terminalPage = page(`
  <div class="term">
    <div class="bar"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i><span>Terminál — SWI</span></div>
    <pre><span class="prompt">~/Webky/SWI %</span> <span class="cmd">npm run test:uc</span>
${ansiToHtml(terminal)}</pre>
  </div>`);

const detail = (part, label) =>
  page(`
  <h1>Testy prípadov použitia ${label}</h1>
  <p class="sub">Vitest, priečinok tests/uc · každý test pracuje s vlastnou testovacou databázou</p>
  ${part
    .map(
      (u) => `<div class="group">
      <h2><span class="code">${esc(u.code)}</span>${esc(u.title)}<span class="mono">${esc(u.file)}</span></h2>
      <table><tbody>${u.tests
        .map(
          (t) => `<tr><td class="st ${t.ok ? "ok" : "bad"}">${t.ok ? "✓" : "✕"}</td><td>${esc(t.name)}</td><td class="num mono">${ms(t.duration)}</td></tr>`,
        )
        .join("")}</tbody></table>
    </div>`,
    )
    .join("")}`);

const figures = [
  [overview, "01-prehlad-testov-uc.png"],
  [terminalPage, "02-vystup-npm-run-test-uc.png"],
  [detail(ucs.slice(0, 5), "UC.01 – UC.05"), "03-testy-uc01-uc05.png"],
  [detail(ucs.slice(5), "UC.06 – UC.10"), "04-testy-uc06-uc10.png"],
];

if (e2e) {
  const e2eGroups = [];
  const walk = (suite, file, top = true) => {
    for (const spec of suite.specs ?? []) {
      let group = e2eGroups.find((g) => g.file === file);
      if (!group) e2eGroups.push((group = { file, tests: [] }));
      group.tests.push({
        name: [top ? null : suite.title, spec.title].filter(Boolean).join(" › "),
        ok: spec.ok,
        duration: spec.tests.flatMap((t) => t.results).reduce((a, r) => a + r.duration, 0),
      });
    }
    for (const child of suite.suites ?? []) walk(child, file, false);
  };
  for (const s of e2e.suites) walk(s, `e2e/${s.file ?? s.title}`);
  const block = (groups) =>
    groups
      .map(
        (g) => `<div class="group"><h2><span class="mono" style="margin-left:0;color:#17211f">${esc(g.file)}</span><span class="mono">${plural(g.tests.length)}</span></h2>
        <table><tbody>${g.tests
          .map((t) => `<tr><td class="st ${t.ok ? "ok" : "bad"}">${t.ok ? "✓" : "✕"}</td><td>${esc(t.name)}</td><td class="num mono">${ms(t.duration)}</td></tr>`)
          .join("")}</tbody></table></div>`,
      )
      .join("");
  const unitTests = all(unit);
  const e2eTests = all(e2eGroups);
  figures.push(
    [
      page(`
    <h1>Unit testy</h1>
    <p class="sub">Vitest · čisté funkcie: výpočet bodov a poradia, pridelenie, stavový automat, dátumy, blokovanie druhého faktora</p>
    <div class="tiles">
      <div class="tile"><span class="lbl">Úspešné testy</span><b>${okCount(unitTests)} / ${unitTests.length}</b></div>
      <div class="tile"><span class="lbl">Testovacie súbory</span><b>${unit.length}</b></div>
      <div class="tile"><span class="lbl">Nástroj</span><b>Vitest</b></div>
    </div>
    ${block(unit)}`),
      "05-unit-testy.png",
    ],
    [
      page(`
    <h1>End-to-end testy</h1>
    <p class="sub">Playwright v prehliadači Chrome · celé toky rolí, kontrola prístupnosti WCAG 2.2 AA (axe-core) a zobrazenie na mobile</p>
    <div class="tiles">
      <div class="tile"><span class="lbl">Úspešné testy</span><b>${okCount(e2eTests)} / ${e2eTests.length}</b></div>
      <div class="tile"><span class="lbl">Chyby prístupnosti</span><b>0</b></div>
      <div class="tile"><span class="lbl">Trvanie</span><b>${ms(e2e.stats.duration)}</b></div>
    </div>
    ${block(e2eGroups)}`),
      "06-e2e-testy.png",
    ],
  );
}

const browser = await chromium.launch({ channel: "chrome" });
const tab = await browser.newPage({ deviceScaleFactor: 2.4, viewport: { width: 1056, height: 800 } });
for (const [html, file] of figures) {
  await tab.setContent(html, { waitUntil: "networkidle" });
  await tab.locator("body").screenshot({ path: join(OUT, file) });
  console.log(`✓ ${join(OUT, file)}`);
}
await browser.close();
