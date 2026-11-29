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

console.log("Tables count:", $("table").length);
console.log("HTML preview:", html.replace(/\s+/g, " ").slice(0, 1200));

const table = $("table").filter((_, el) => $(el).find("tbody tr").length >= 10).first();
const targetTable = table.length ? table : $("table").first();

let posCol = 0;
let teamCol = 1;
let ptsCol = -1;

targetTable.find("thead tr th, tr th, thead tr td").each((idx, el) => {
  const txt = $(el).text().replace(/\s+/g, " ").trim().toLowerCase();
  if (/^(pos|puesto|posición)$/.test(txt)) posCol = idx;
  if (/^(equipo|club)$/.test(txt)) teamCol = idx;
  if (/^(pts|ptos|puntos)$/.test(txt)) ptsCol = idx;
});

const teams = [];

targetTable.find("tbody tr").each((_, tr) => {
  const tds = $(tr).find("td");
  if (tds.length < 3) return;

  const pos = Number.parseInt($(tds[posCol]).text().replace(/\D+/g, ""), 10);
  const team = $(tds[teamCol]).text().replace(/\s+/g, " ").trim();

  const ptsCell = ptsCol >= 0 && tds.length > ptsCol ? $(tds[ptsCol]) : $(tds).last();
  const rawPts = ptsCell.text().trim();
  const match = rawPts.match(/-?\d+/g);
  const points = match ? Number.parseInt(match[match.length - 1], 10) : NaN;

  if (!Number.isNaN(pos) && pos >= 1 && pos <= 15 && team && !Number.isNaN(points)) {
    teams.push({ pos, team, points });
  }
});

teams.sort((a, b) => a.pos - b.pos);

console.log(`Equipos extraídos: ${teams.length} (índice Pts: ${ptsCol})`);
console.log("Resumen PTS:", teams.map((t) => `${t.pos}:${t.points}`).join(" | "));

if (teams.length > 0) {
  const payload = {
    competition: "Segona Regional Valenta · Grupo 1 (FFCV)",
    season: "2026/2027",
    updatedAt: new Date().toISOString(),
    teams
  };

  await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  console.log(`Actualizado ${OUTPUT_PATH} con ${teams.length} equipos.`);
} else {
  console.warn("No se encontraron filas de clasificación en el HTML; se conserva ranking.json anterior.");
}