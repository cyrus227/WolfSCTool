import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.resolve("catalogs");
fs.mkdirSync(OUT_DIR, { recursive: true });

function cleanName(raw) {
  let s = String(raw || "").trim();
  while (s.endsWith(":") || s.endsWith(" ")) s = s.slice(0, -1).trimEnd();
  return s;
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": "WolfSCTool-Actions/1.0" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function buildBlueprints() {
  const url = "https://raw.githubusercontent.com/StarCitizenWiki/scunpacked-data/master/blueprints.json";
  console.log("Fetching blueprints from", url);
  const raw = await fetchJson(url);
  const seen = new Set();
  const list = [];

  for (const it of raw) {
    const o = it.Output || {};
    const clean = cleanName(o.Name || it.Key || "");
    const norm = clean.toLowerCase();
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    list.push({
      id: it.UUID || it.Key || norm,
      outputUuid: o.UUID || "",
      name: clean,
      normalizedName: norm,
      category: o.Type || it.Kind || "未分類",
      subCategory: o.Subtype || o.Class || "",
      source: "StarCitizenWiki/scunpacked-data"
    });
  }
  list.sort((a, b) => a.name.localeCompare(b.name));

  const payload = {
    versionKey: "latest",
    fetchedUtc: new Date().toISOString(),
    sourceName: "StarCitizenWiki/scunpacked-data",
    count: list.length,
    blueprints: list
  };
  fs.writeFileSync(path.join(OUT_DIR, "blueprints_catalog.json"), JSON.stringify(payload), "utf8");
  console.log(`Wrote ${list.length} blueprints.`);
}

async function buildItems() {
  const url = "https://raw.githubusercontent.com/StarCitizenWiki/scunpacked-data/master/items.json";
  console.log("Fetching items from", url);
  const raw = await fetchJson(url);
  const items = {};
  let count = 0;

  for (const it of raw) {
    const cls = String(it.className || "").trim();
    const name = String(it.name || "").trim();
    if (!cls || !name || name.startsWith("@LOC_")) continue;
    items[cls] = {
      name,
      uuid: String(it.reference || "").trim(),
      type: String(it.type || "").trim(),
      subType: String(it.subType || "").trim()
    };
    count++;
  }

  const payload = {
    versionKey: "latest",
    fetchedUtc: new Date().toISOString(),
    sourceName: "StarCitizenWiki/scunpacked-data (items.json)",
    count,
    items
  };
  fs.writeFileSync(path.join(OUT_DIR, "items_catalog.json"), JSON.stringify(payload), "utf8");
  console.log(`Wrote ${count} compact items.`);
}

await buildBlueprints();
await buildItems();

const buildInfo = {
  builtUtc: new Date().toISOString(),
  commitSha: (process.env.GITHUB_SHA || "").slice(0, 7)
};
fs.writeFileSync(path.join(OUT_DIR, "build_info.json"), JSON.stringify(buildInfo), "utf8");
console.log("Wrote build_info.json:", buildInfo);
