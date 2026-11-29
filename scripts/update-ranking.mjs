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

function normalizeHeader(raw, idx) {
  const clean = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return `col_${idx}`;
  if (/^pos(posición)?$/i.test(clean)) return "Pos";
  if (/^(pts|ptos|puntos)$/i.test(clean)) return "PTS";
  return clean;
}

function extractFullTableFromHtml(html) {
  const $ = cheerio.load(html);
  const candidates = [];

  $("table").each((idx, tbl) => {
    const $tbl = $(tbl);
    const rawHeaders = $tbl
      .find("thead tr th, tr th")
      .map((_, el) => $(el).text().replace(/\s+/g, " ").trim())
      .get();

    const headers = rawHeaders.map((h, cIdx) => normalizeHeader(h, cIdx));
    const lowerHeaders = headers.map((h) => h.toLowerCase());

    // Descartar tablas de disciplina / tarjetas
    const isDisciplineTable = lowerHeaders.some((h) =>
      /^(am\.?|doble|roja|por partido)$/.test(h)
    );
    if (isDisciplineTable) return;

    const posCol = lowerHeaders.findIndex((h) =>
      /^(pos|puesto|#puesto|posición)$/.test(h)
    );
    const teamCol = lowerHeaders.findIndex((h) => /^(equipo|club)$/.test(h));
    const ptsCol = lowerHeaders.findIndex((h) => /^(pts|ptos|puntos)$/.test(h));
    const pjCol = lowerHeaders.findIndex((h) => /^pj$/.test(h));

    // Exigimos columna PTS real y que no sea PJ
    if (ptsCol === -1 || ptsCol === pjCol) return;

    const safePosCol = posCol >= 0 ? posCol : 0;
    const safeTeamCol = teamCol >= 0 ? teamCol : 1;

    const teams = [];

    $tbl.find("tr").each((_, tr) => {
      const tds = $(tr).find("td");
      if (tds.length <= Math.max(safePosCol, safeTeamCol, ptsCol)) return;

      const pos = parseNumber($(tds[safePosCol]).text());
      const team = $(tds[safeTeamCol]).text().replace(/\s+/g, " ").trim();
      const points = parseNumber($(tds[ptsCol]).text());

      if (Number.isNaN(pos) || pos < 1 || pos > 25 || !team || Number.isNaN(points)) {
        return;
      }

      const rowData = {};
      tds.each((cIdx, td) => {
        const key = headers[cIdx] || `col_${cIdx}`;
        const val = $(td).text().replace(/\s+/g, " ").trim();
        rowData[key] = val;
      });

      teams.push({
        pos,
        team,
        points,
        columns: rowData
      });
    });

    if (teams.length === 0) return;

    teams.sort((a, b) => a.pos - b.pos);

    let score = teams.length;
    if (idx === 0) score += 300;
    if (lowerHeaders.some((h) => /quedan|recorrido|máx\.?|max\.?/.test(h))) {
      score += 300;
    }
    if (!lowerHeaders.includes("pj") && !lowerHeaders.includes("dg")) {
      score += 200;
    }

    const visibleHeaders = headers.filter((h, cIdx) => {
      if (cIdx >= 6 && /^col_\d+$/.test(h)) return false;
      return true;
    });

    candidates.push({
      idx,
      score,
      headers: visibleHeaders,
      teams
    });
  });

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0] || { headers: [], teams: [] };
}

let headers = [];
let teams = [];

for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
  const html = await fetchHtmlOnce();
  const parsed = extractFullTableFromHtml(html);
  headers = parsed.headers;
  teams = parsed.teams;

  if (teams.length > 0) {
    console.log(`Datos obtenidos en el intento ${attempt}/${MAX_ATTEMPTS}.`);
    break;
  }

  if (attempt < MAX_ATTEMPTS) {
    console.warn(`Intento ${attempt}/${MAX_ATTEMPTS} sin tabla válida de PTS; reintentando...`);
    await sleep(1500);
  }
}

console.log(`Equipos extraídos: ${teams.length}`);
console.log("Cabeceras:", headers.join(" | "));
console.log("Resumen PTS:", teams.map((t) => `${t.pos}:${t.points}`).join(" | "));

if (teams.length === 0) {
  console.warn(
    "No se encontró tabla válida de PTS tras los reintentos; se conserva ranking.json anterior sin fallar."
  );
  process.exit(0);
}

const payload = {
  competition: "Segona Regional Valenta · Grupo 1 (FFCV)",
  season: "2026/2027",
  updatedAt: new Date().toISOString(),
  headers,
  teams
};

await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
console.log(`Actualizado ${OUTPUT_PATH} con ${teams.length} equipos y ${headers.length} columnas.`);
