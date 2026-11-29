import fs from "node:fs/promises";
import * as cheerio from "cheerio";

const SOURCE_URL = process.env.RANKING_SOURCE_URL;
const OUTPUT_PATH = "ranking.json";

if (!SOURCE_URL) {
  throw new Error("Falta la variable de entorno RANKING_SOURCE_URL");
}

const response = await fetch(SOURCE_URL, {
  headers: {
    "User-Agent": "Mozilla/5.0 (compatible; GodellaCF-RankingBot/1.0)"
  }
});

if (!response.ok) {
  throw new Error(`Error al descargar la clasificación: HTTP ${response.status}`);
}

const html = await response.text();
const $ = cheerio.load(html);

function parseTable($tbl) {
  let posCol = 0;
  let teamCol = 1;
  let ptsCol = -1;

  $tbl.find("thead tr th, tr th, thead tr td").each((idx, cell) => {
    const header = $(cell).text().replace(/\s+/g, " ").trim().toLowerCase();
    if (/^(pos|posposición|puesto|#puesto|posición)$/.test(header)) posCol = idx;
    if (/^(equipo|club)$/.test(header)) teamCol = idx;
    if (/^(pts|ptos|puntos)$/.test(header)) ptsCol = idx;
  });

  if (ptsCol === -1) {
    ptsCol = 2;
  }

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

  const headersText = $tbl.find("th").map((_, el) => $(el).text().toLowerCase()).get().join(" ");
  const hasRankingHeaders = /equipo/.test(headersText) && /pts|ptos|puntos/.test(headersText);
  const hasKnownTeam = rows.some((r) => /godella|vinaròs|vinaros/i.test(r.team));

  return { rows, hasRankingHeaders, hasKnownTeam };
}

let best = { rows: [], score: -1 };

$("table").each((idx, tbl) => {
  const { rows, hasRankingHeaders, hasKnownTeam } = parseTable($(tbl));
  if (rows.length === 0) return;

  let score = rows.length;
  if (hasRankingHeaders) score += 100;
  if (hasKnownTeam) score += 200;
  if (idx === 0) score += 10;

  if (score > best.score) {
    best = { rows, score };
  }
});

const teams = best.rows.sort((a, b) => a.pos - b.pos);

console.log(`Equipos extraídos: ${teams.length}`);
console.log("Resumen PTS:", teams.map((t) => `${t.pos}:${t.points}`).join(" | "));

if (teams.length === 0) {
  console.warn("La página no devolvió filas en este fetch; se conserva ranking.json anterior sin fallar.");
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
