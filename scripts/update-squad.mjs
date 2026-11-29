import fs from "node:fs/promises";
import * as cheerio from "cheerio";

const SOURCE_URL = process.env.SQUAD_SOURCE_URL || process.env.RANKING_SOURCE_URL;
const OUTPUT_PATH = "squad.json";

if (!SOURCE_URL) {
  throw new Error("Falta la variable de entorno SQUAD_SOURCE_URL (o RANKING_SOURCE_URL)");
}

const response = await fetch(SOURCE_URL, {
  headers: {
    "User-Agent": "Mozilla/5.0 (compatible; GodellaCF-SquadBot/1.0)"
  }
});

if (!response.ok) {
  throw new Error(`Error al descargar la plantilla: HTTP ${response.status}`);
}

const html = await response.text();
const $ = cheerio.load(html);

const players = [];

$("ul li").each((index, li) => {
  const link = $(li).find("a").first();
  if (!link.length) return;

  const name = link.find("span.truncate").first().text().replace(/\s+/g, " ").trim();
  if (!name) return;

  const rawRole = link.find("span.text-ink-soft").not(".tabular-nums").first().text().replace(/\s+/g, " ").trim();
  const rawNumber = link.find("span.tabular-nums").first().text().replace(/\D+/g, "").trim();
  const dorsal = rawNumber ? Number.parseInt(rawNumber, 10) : index + 1;

  players.push({
    id: `p${String(players.length + 1).padStart(2, "0")}`,
    dorsal,
    name,
    rawRole
  });
});

if (players.length === 0) {
  throw new Error("No se encontraron jugadoras en la estructura esperada (ul > li > a > span.truncate).");
}

const payload = {
  team: "Godella C.F. 'A'",
  competition: "Segona Regional Valenta · Grupo 1 (FFCV)",
  season: "2026/2027",
  updatedAt: new Date().toISOString(),
  players
};

await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
console.log(`Actualizado ${OUTPUT_PATH} con ${players.length} jugadoras.`);