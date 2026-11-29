import fs from "node:fs/promises";
import * as cheerio from "cheerio";

const SOURCE_URL = process.env.RANKING_SOURCE_URL;
const OUTPUT_PATH = "ranking.json";
const MAX_ATTEMPTS = 3;

if (!SOURCE_URL) {
  throw new Error("Falta la variable de entorno RANKING_SOURCE_URL");
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchHtmlOnce() {
  const response = await fetch(SOURCE_URL, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; GodellaCF-RankingBot/1.0)"
    }
  });

  if (!response.ok) {
    throw new Error(`Error al descargar la clasificación: HTTP ${response.status}`);
  }

  return response.text();
}

function parseNumber(text) {
  const cleaned = String(text ?? "").trim();
  const match = cleaned.match(/-?\d+/g);
  if (!match) return NaN;
  return Number.parseInt(match[match.length - 1], 10);
}

function extractTeamsFromHtml(html) {
  const $ = cheerio.load(html);
  const candidates = [];
  const debugTables = [];

  $("table").each((idx, tbl) => {
    const $tbl = $(tbl);
    const ths = $tbl
      .find("th")
      .map((_, el) => $(el).text().replace(/\s+/g, " ").trim())
      .get();
    const thsLower = ths.map((h) => h.toLowerCase());

    const isCardsTable = thsLower.some((h) =>
      /^(am\.?|doble|roja|por partido)$/.test(h)
    );

    let posCol = -1;
    let teamCol = -1;
    let ptsCol = -1;

    $tbl.find("thead tr th, tr th, thead tr td").each((cIdx, cell) => {
      const header = $(cell).text().replace(/\s+/g, " ").trim().toLowerCase();
      if (/^(pos|posposición|puesto|#puesto|posición)$/.test(header) && posCol === -1) {
        posCol = cIdx;
      }
      if (/^(equipo|club)$/.test(header) && teamCol === -1) {
        teamCol = cIdx;
      }
      if (/^(pts|ptos|puntos)$/.test(header) && ptsCol === -1) {
        ptsCol = cIdx;
      }
    });

    if (posCol === -1) posCol = 0;
    if (teamCol === -1) teamCol = 1;

    const rows = [];
    $tbl.find("tr").each((_, tr) => {
      const tds = $(tr).find("td");
      if (tds.length < 3) return;

      const effectivePtsCol =
        ptsCol >= 0 && ptsCol < tds.length ? ptsCol : 2;

      const pos = parseNumber($(tds[posCol]).text());
      const team = $(tds[teamCol]).text().replace(/\s+/g, " ").trim();
      const points = parseNumber($(tds[effectivePtsCol]).text());

      if (!Number.isNaN(pos) && pos >= 1 && pos <= 25 && team && !Number.isNaN(points)) {
        rows.push({ pos, team, points, effectivePtsCol });
      }
    });

    debugTables.push(
      `t${idx}(rows=${rows.length}, cards=${isCardsTable}, ptsCol=${ptsCol}, th=[${ths.join("/")}])`
    );

    if (isCardsTable || rows.length === 0) return;

    let score = rows.length;
    if (idx === 0) score += 200;
    if (ptsCol >= 0) score += 300;
    if (thsLower.some((h) => /quedan|recorrido|máx\.?|max\.?/.test(h))) score += 200;
    if (rows.some((r) => /godella|vinaròs|vinaros/i.test(r.team))) score += 250;

    candidates.push({
      idx,
      ths,
      posCol,
      teamCol,
      ptsCol,
      rows: rows.map(({ pos, team, points }) => ({ pos, team, points })),
      score
    });
  });

  candidates.sort((a, b) => b.score - a.score);
  const chosen = candidates[0] || null;
  const teams = chosen ? [...chosen.rows].sort((a, b) => a.pos - b.pos) : [];

  return { chosen, teams, debugTables };
}

let chosen = null;
let teams = [];
let lastDebug = [];

for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
  const html = await fetchHtmlOnce();
  const parsed = extractTeamsFromHtml(html);
  chosen = parsed.chosen;
  teams = parsed.teams;
  lastDebug = parsed.debugTables;

  if (teams.length > 0) {
    console.log(`Datos obtenidos en el intento ${attempt}/${MAX_ATTEMPTS}.`);
    break;
  }

  if (attempt < MAX_ATTEMPTS) {
    console.warn(`Intento ${attempt}/${MAX_ATTEMPTS} sin filas; tablas: ${lastDebug.join(" | ")}`);
    await sleep(1500);
  }
}

if (chosen) {
  console.log(
    `Tabla elegida: ${chosen.idx} (score=${chosen.score}) | cols(pos=${chosen.posCol}, team=${chosen.teamCol}, pts=${chosen.ptsCol}) | th=[${chosen.ths.join(", ")}]`
  );
} else {
  console.log(`Sin tabla elegida. Tablas vistas: ${lastDebug.join(" | ")}`);
}

console.log(`Equipos extraídos: ${teams.length}`);
console.log("Resumen PTS:", teams.map((t) => `${t.pos}:${t.points}`).join(" | "));

if (teams.length === 0) {
  console.warn(
    "No se encontraron filas en este fetch; se conserva ranking.json anterior sin fallar."
  );
  process.exit(0);
}

const payload = {
  competition: "Segona Regional Valenta · Grupo 1 (FFCV)",
  season: "2026/2027",
  updatedAt: new Date().toISOString(),
  teams
};

await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
console.log(`Actualizado ${OUTPUT_PATH} con ${teams.length} equipos.`);
