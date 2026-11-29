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

const tables = $("table");
console.log("Tables count:", tables.length);

tables.each((tIdx, tbl) => {
  const $tbl = $(tbl);
  const rows = $tbl.find("tr");
  const ths = $tbl.find("th").map((_, el) => $(el).text().replace(/\s+/g, " ").trim()).get();
  const sampleRowTexts = [];

  rows.slice(0, 3).each((_, r) => {
    const cells = $(r).find("th, td").map((_, c) => $(c).text().replace(/\s+/g, " ").trim()).get();
    sampleRowTexts.push(cells.join(" | "));
  });

  console.log(`--- Tabla ${tIdx} (tr: ${rows.length}, th: [${ths.join(", ")}]) ---`);
  sampleRowTexts.forEach((txt, rIdx) => {
    console.log(`  fila ${rIdx}: ${txt}`);
  });
});