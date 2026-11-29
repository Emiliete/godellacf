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

const table = $("table").first();
let pointsColIndex = -1;
let posColIndex = 0;
let teamColIndex = 1;

table.find("thead tr th, tr th, thead tr td").each((idx, cell) => {
  const headerText = $(cell).text().replace(/\s+/g, " ").trim().toLowerCase();
  if (/^(pos|puesto|posición)$/.test(headerText)) {
    posColIndex = idx;
  } else if (/^(equipo|club)$/.test(headerText)) {
    teamColIndex = idx;
  } else if (/^(pts|ptos|puntos)$/.test(headerText)) {
    pointsColIndex = idx;
  }
});

const teams = [];

table.find("tbody tr").each((_, row) => {
  const cells = $(row).find("td");
  if (cells.length < 3) return;

  const pos = Number.parseInt($(cells[posColIndex]).text().replace(/\D+/g, ""), 10);
  const team = $(cells[teamColIndex]).text().replace(/\s+/g, " ").trim();

  const rawPointsText =
    pointsColIndex >= 0 && cells.length > pointsColIndex
      ? $(cells[pointsColIndex]).text()
      : $(cells[cells.length - 1]).text();

  const match = String(rawPointsText).trim().match(/-?\d+/g);
  const points = match ? Number.parseInt(match[match.length - 1], 10) : NaN;

  if (!Number.isNaN(pos) && pos >= 1 && pos <= 15 && team && !Number.isNaN(points)) {
    teams.push({ pos, team, points });
  }
});

teams.sort((a, b) => a.pos - b.pos);

console.log(`Equipos extraídos: ${teams.length} (índice Pts: ${pointsColIndex})`);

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