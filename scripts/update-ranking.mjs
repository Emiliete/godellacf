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

const teams = [];

// Ajusta los selectores de tabla/celdas al HTML real de la fuente
$("table tbody tr").each((_, row) => {
  const cells = $(row).find("td");
  if (cells.length < 3) return;

  const pos = Number.parseInt($(cells[0]).text().replace(/\D+/g, ""), 10);
  const team = $(cells[1]).text().replace(/\s+/g, " ").trim();
  const points = Number.parseInt($(cells[2]).text().replace(/[^\d-]/g, ""), 10);

  if (!Number.isNaN(pos) && team && !Number.isNaN(points)) {
    teams.push({ pos, team, points });
  }
});

if (teams.length !== 15) {
  throw new Error(`Se esperaban 15 equipos y se obtuvieron ${teams.length}`);
}

teams.sort((a, b) => a.pos - b.pos);

const payload = {
  competition: "Segona Regional Valenta · Grupo 1 (FFCV)",
  season: "2026/2027",
  updatedAt: new Date().toISOString(),
  teams
};

await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
console.log(`Actualizado ${OUTPUT_PATH} con ${teams.length} equipos.`);
