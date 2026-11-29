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
const teams = [];

table.find("tr").each((_, tr) => {
  const tds = $(tr).find("td");
  if (tds.length < 3) return;

  const pos = Number.parseInt($(tds[0]).text().replace(/\D+/g, ""), 10);
  const team = $(tds[1]).text().replace(/\s+/g, " ").trim();
  const points = Number.parseInt($(tds[2]).text().replace(/[^\d-]/g, ""), 10);

  if (!Number.isNaN(pos) && pos >= 1 && pos <= 15 && team && !Number.isNaN(points)) {
    teams.push({ pos, team, points });
  }
});

teams.sort((a, b) => a.pos - b.pos);

console.log(`Equipos extraídos: ${teams.length}`);
console.log("Resumen PTS:", teams.map((t) => `${t.pos}:${t.points}`).join(" | "));

if (teams.length === 0) {
  throw new Error("No se pudieron extraer equipos de la Tabla 0.");
}

const payload = {
  competition: "Segona Regional Valenta · Grupo 1 (FFCV)",
  season: "2026/2027",
  updatedAt: new Date().toISOString(),
  teams
};

await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
console.log(`Actualizado ${OUTPUT_PATH} con ${teams.length} equipos.`);