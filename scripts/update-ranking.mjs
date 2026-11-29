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

function extractTeamsFromHtml(html) {
  const $ = cheerio.load(html);
  const candidates = [];

  $("table").each((idx, tbl) => {
    const $tbl = $(tbl);
    const ths = $tbl
      .find("th")
      .map((_, el) => $(el).text().replace(/\s+/g, " ").trim())
      .get();
    const thsLower = ths.map((h) => h.toLowerCase());

    // Descartar explícitamente tablas de tarjetas / disciplina
    if (thsLower.some((h) => /^(am\.?|doble|roja|por partido)$/.test(h))) {
      return;
    }

    let posCol = -1;
    let teamCol = -1;
    let ptsCol = -1;
    let pjCol = -1;

    $tbl.find("thead tr th, tr th, thead tr td").each((cIdx, cell) => {
      const header = $(cell).text().replace(/\s+/g, " ").trim().toLowerCase();
      if (/^(pos|posposición|puesto|#puesto|posición)$/.test(header)) posCol = cIdx;
      if (/^(equipo|club)$/.test(header)) teamCol = cIdx;
      if (/^(pts|ptos|puntos)$/.test(header)) ptsCol = cIdx;
      if (/^pj$/.test(header)) pjCol = cIdx;
    });

    // Exigimos que exista una columna real de Pts y que no coincida con PJ
    if (ptsCol === -1 || ptsCol === pjCol) return;
    if (posCol === -1) posCol = 0;
    if (teamCol === -1) teamCol = 1;

    const rows = [];
    $tbl.find("tr").each((_, tr) => {
      const tds = $(tr).find("td");
      if (tds.length <= Math.max(posCol, teamCol, ptsCol)) return;

      const pos = Number.parseInt($(tds[posCol]).text().replace(/\D+/g, ""), 10);
      const team = $(tds[teamCol]).text().replace(/\s+/g, " ").trim();
      const rawPts = $(tds[ptsCol]).text().trim();
      const match = rawPts.match(/-?\d+/g);
      const points = match ? Number.parseInt(match[match.length - 1], 10) : NaN;

      if (!Number.isNaN(pos) && pos >= 1 && pos <= 20 && team && !Number.isNaN(points)) {
        rows.push({ pos, team, points });
      }
    });

    if (rows.length === 0) return;

    let score = rows.length;
    if (idx === 0) score += 200;
    if (thsLower.some((h) => /quedan|recorrido|máx\.?|max\.?/.test(h))) score += 300;
    if (!thsLower.includes("pj") && !thsLower.includes("dg")) score += 200;

    candidates.push({
      idx,
      ths,
      posCol,
      teamCol,
      ptsCol,
      rows,
      score
    });
  });

  candidates.sort((a, b) => b.score - a.score);
  const chosen = candidates[0] || null;
  const teams = chosen ? [...chosen.rows].sort((a, b) => a.pos - b.pos) : [];

  return { chosen, teams };
}

let chosen = null;
let teams = [];

for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
  const html = await fetchHtmlOnce();
  const parsed = extractTeamsFromHtml(html);
  chosen = parsed.chosen;
  teams = parsed.teams;

  if (teams.length > 0) {
    console.log(`Datos obtenidos en el intento ${attempt}/${MAX_ATTEMPTS}.`);
    break;
  }

  if (attempt < MAX_ATTEMPTS) {
    console.warn(`Intento ${attempt}/${MAX_ATTEMPTS} sin tabla válida de Pts; reintentando...`);
    await sleep(1500);
  }
}

if (chosen) {
  console.log(
    `Tabla elegida: ${chosen.idx} (score=${chosen.score}) | cols(pos=${chosen.posCol}, team=${chosen.teamCol}, pts=${chosen.ptsCol}) | th=[${chosen.ths.join(", ")}]`
  );
}

console.log(`Equipos extraídos: ${teams.length}`);
console.log("Resumen PTS:", teams.map((t) => `${t.pos}:${t.points}`).join(" | "));

if (teams.length === 0) {
  console.warn(
    "No se encontró tabla con columna Pts válida tras los reintentos; se conserva ranking.json anterior sin fallar."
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
