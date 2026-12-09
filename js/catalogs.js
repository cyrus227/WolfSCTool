import { db } from "./db.js";
import { cleanBlueprintName, normalizeBlueprintName } from "./parser.js";

export function normalizeRawBlueprints(rawObj, sourceName) {
  let items = null;
  if (Array.isArray(rawObj)) items = rawObj;
  else if (rawObj && typeof rawObj === "object") {
    for (const k of ["blueprints", "data", "items", "results"]) {
      if (Array.isArray(rawObj[k])) { items = rawObj[k]; break; }
    }
  }
  if (!items) return [];

  const seen = new Set();
  const out = [];
  for (const it of items) {
    let name = "";
    let id = "";
    let outputUuid = "";
    let category = "未分類";
    let subCategory = "";

    if (typeof it === "string") {
      name = it;
    } else if (it && typeof it === "object") {
      const o = it.Output || it.output;
      if (o && typeof o === "object") {
        name = o.Name || o.name || o.DisplayName || "";
        outputUuid = o.UUID || o.uuid || o.reference || "";
        category = o.Type || o.type || category;
        subCategory = o.Subtype || o.subtype || o.Class || "";
      }
      if (!name) name = it.name || it.Name || it.displayName || it.title || it.Key || "";
      id = it.UUID || it.uuid || it.id || it.Key || "";
      if (!outputUuid && it.outputUuid) outputUuid = it.outputUuid;
      if (category === "未分類") category = it.category || it.Category || it.type || it.Kind || "未分類";
      if (!subCategory) subCategory = it.subCategory || it.subType || "";
    }

    const clean = cleanBlueprintName(name);
    const norm = normalizeBlueprintName(clean);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push({
      id: id || norm,
      outputUuid: outputUuid || "",
      name: clean,
      normalizedName: norm,
      category,
      subCategory,
      source: sourceName
    });
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

export async function loadOrFetchCatalogs(versionKey, force = false) {
  const cachedBp = await db.getCatalog("blueprints");
  const cachedItems = await db.getCatalog("items");

  const needBp = force || !cachedBp || !cachedBp.count || (versionKey && versionKey !== "unknown-0" && cachedBp.versionKey !== versionKey);
  const needItems = force || !cachedItems || !cachedItems.count || (versionKey && versionKey !== "unknown-0" && cachedItems.versionKey !== versionKey);

  let bpCatalog = cachedBp || null;
  let itemCatalog = cachedItems || null;
  let bpFromCache = !needBp;
  let itemsFromCache = !needItems;

  if (needBp) {
    // 1. Try local GitHub Pages pre-compressed catalog first
    try {
      const res = await fetch("./catalogs/blueprints_catalog.json", { cache: force ? "no-cache" : "default" });
      if (res.ok) {
        const data = await res.json();
        const list = normalizeRawBlueprints(data, data.sourceName || "GitHub Pages 靜態目錄");
        if (list.length > 0) {
          bpCatalog = {
            versionKey: versionKey && versionKey !== "unknown-0" ? versionKey : (data.versionKey || "latest"),
            fetchedUtc: data.fetchedUtc || new Date().toISOString(),
            sourceName: data.sourceName || "GitHub Pages 靜態目錄",
            count: list.length,
            blueprints: list
          };
          await db.saveCatalog("blueprints", bpCatalog);
          bpFromCache = false;
        }
      }
    } catch {}

    // 2. Fallback: direct raw.githubusercontent.com
    if (!bpCatalog || (force && bpFromCache)) {
      try {
        const res = await fetch("https://raw.githubusercontent.com/StarCitizenWiki/scunpacked-data/master/blueprints.json");
        if (res.ok) {
          const raw = await res.json();
          const list = normalizeRawBlueprints(raw, "StarCitizenWiki/scunpacked-data");
          if (list.length > 0) {
            bpCatalog = {
              versionKey: versionKey && versionKey !== "unknown-0" ? versionKey : "latest",
              fetchedUtc: new Date().toISOString(),
              sourceName: "StarCitizenWiki/scunpacked-data",
              count: list.length,
              blueprints: list
            };
            await db.saveCatalog("blueprints", bpCatalog);
            bpFromCache = false;
          }
        }
      } catch {}
    }
  }

  if (needItems) {
    try {
      const res = await fetch("./catalogs/items_catalog.json", { cache: force ? "no-cache" : "default" });
      if (res.ok) {
        const data = await res.json();
        if (data && data.items && Object.keys(data.items).length > 0) {
          itemCatalog = {
            versionKey: versionKey && versionKey !== "unknown-0" ? versionKey : (data.versionKey || "latest"),
            fetchedUtc: data.fetchedUtc || new Date().toISOString(),
            sourceName: data.sourceName || "GitHub Pages 靜態物品表",
            count: Object.keys(data.items).length,
            items: data.items
          };
          await db.saveCatalog("items", itemCatalog);
          itemsFromCache = false;
        }
      }
    } catch {}
  }

  return { bpCatalog, itemCatalog, bpFromCache, itemsFromCache };
}

export async function importCustomBlueprints(jsonText, versionKey) {
  const raw = JSON.parse(jsonText);
  const list = normalizeRawBlueprints(raw, "手動匯入 JSON");
  if (list.length === 0) throw new Error("匯入的 JSON 中找不到有效的藍圖名稱欄位。");
  const catalog = {
    versionKey: versionKey || "manual-import",
    fetchedUtc: new Date().toISOString(),
    sourceName: "手動匯入 JSON",
    count: list.length,
    blueprints: list
  };
  await db.saveCatalog("blueprints", catalog);
  return catalog;
}
