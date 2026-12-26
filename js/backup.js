// Unified full-site backup & restore across both WolfSCTool pages:
// - Log Dashboard (IndexedDB meta.overrides: manualBlueprints, contractRewards)
// - Wolf MFD localStorage overrides (wolfsc:contract-excluded, wolfsc:contract-category)
// - Ship Loadout Builder localStorage (rules, savedLoadouts, cart, lastBuild)
// 100% backwards-compatible with legacy v1 dashboard backups (top-level overrides / manualBlueprints).

import { db } from "./db.js";
import { loadRules, saveRules } from "./loadout-rules.js";
import {
  LAST_LOADOUT_KEY,
  SAVED_LOADOUTS_KEY,
  CART_STORAGE_KEY,
  loadSavedLoadouts,
  saveSavedLoadouts,
  loadCart,
  saveCart,
  loadLastBuildRecord
} from "./loadout-store.js";

export const BACKUP_SCHEMA_VERSION = 2;
export const MFD_EXCLUDED_KEY = "wolfsc:contract-excluded";
export const MFD_CATEGORY_KEY = "wolfsc:contract-category";

const VALID_MFD_CATEGORIES = new Set(["cargo", "salvage", "mining", "bounty", "investigation", "other"]);

function readJsonArray(storage, key) {
  try {
    const parsed = JSON.parse(storage?.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readJsonObject(storage, key) {
  try {
    const parsed = JSON.parse(storage?.getItem(key) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function sanitizeOverrides(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const manualBlueprints =
    src.manualBlueprints && typeof src.manualBlueprints === "object" && !Array.isArray(src.manualBlueprints)
      ? { ...src.manualBlueprints }
      : {};
  const contractRewards =
    src.contractRewards && typeof src.contractRewards === "object" && !Array.isArray(src.contractRewards)
      ? { ...src.contractRewards }
      : {};
  return { manualBlueprints, contractRewards };
}

function sanitizeMfd(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const excluded = Array.isArray(src.excluded)
    ? src.excluded.filter((x) => typeof x === "string" && x.trim())
    : [];
  const categories = {};
  if (src.categories && typeof src.categories === "object" && !Array.isArray(src.categories)) {
    for (const [k, v] of Object.entries(src.categories)) {
      if (typeof v === "string" && VALID_MFD_CATEGORIES.has(v)) {
        categories[k] = v;
      }
    }
  }
  return { excluded, categories };
}

export async function exportUnifiedBackup({
  storage = globalThis.localStorage,
  dbApi = db,
  overrides = null
} = {}) {
  let resolvedOverrides = overrides;
  if (!resolvedOverrides && dbApi?.getMeta) {
    try {
      resolvedOverrides = await dbApi.getMeta("overrides");
    } catch {
      resolvedOverrides = null;
    }
  }

  const mfdExcluded = readJsonArray(storage, MFD_EXCLUDED_KEY).filter((x) => typeof x === "string");
  const rawCats = readJsonObject(storage, MFD_CATEGORY_KEY);
  const mfdCategories = {};
  for (const [k, v] of Object.entries(rawCats)) {
    if (typeof v === "string" && VALID_MFD_CATEGORIES.has(v)) mfdCategories[k] = v;
  }

  const rules = loadRules(storage);
  const savedLoadouts = loadSavedLoadouts(storage);
  const cart = loadCart(storage);
  const lastBuild = loadLastBuildRecord(storage);

  return {
    source: "WolfSCTool",
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    overrides: sanitizeOverrides(resolvedOverrides),
    mfd: {
      excluded: mfdExcluded,
      categories: mfdCategories
    },
    loadout: {
      rules,
      savedLoadouts,
      cart,
      lastBuild
    }
  };
}

export async function importUnifiedBackup(
  parsed,
  { storage = globalThis.localStorage, dbApi = db } = {}
) {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("備份檔案必須為有效的 JSON 物件");
  }

  const hasOverrides =
    Boolean(parsed.overrides && typeof parsed.overrides === "object") ||
    Boolean(parsed.manualBlueprints && typeof parsed.manualBlueprints === "object") ||
    Boolean(parsed.contractRewards && typeof parsed.contractRewards === "object");
  const hasMfd = Boolean(parsed.mfd && typeof parsed.mfd === "object" && !Array.isArray(parsed.mfd));
  const hasLoadout = Boolean(
    parsed.loadout && typeof parsed.loadout === "object" && !Array.isArray(parsed.loadout)
  );

  if (!hasOverrides && !hasMfd && !hasLoadout) {
    throw new Error("無法識別的 WolfSCTool 備份檔格式");
  }

  const restoredSections = [];
  let overrides = null;

  if (hasOverrides) {
    const rawOv = parsed.overrides && typeof parsed.overrides === "object" ? parsed.overrides : parsed;
    overrides = sanitizeOverrides(rawOv);
    if (dbApi?.saveMeta) {
      await dbApi.saveMeta("overrides", overrides);
    }
    restoredSections.push("dashboard");
  }

  let mfdExcludedCount = 0;
  let mfdCategoriesCount = 0;
  if (hasMfd && storage) {
    const mfd = sanitizeMfd(parsed.mfd);
    storage.setItem(MFD_EXCLUDED_KEY, JSON.stringify(mfd.excluded));
    storage.setItem(MFD_CATEGORY_KEY, JSON.stringify(mfd.categories));
    mfdExcludedCount = mfd.excluded.length;
    mfdCategoriesCount = Object.keys(mfd.categories).length;
    restoredSections.push("mfd");
  }

  let rulesCount = 0;
  let savedLoadoutsCount = 0;
  let cartCount = 0;
  let hasLastBuild = false;

  if (hasLoadout && storage) {
    const lo = parsed.loadout;
    if (Array.isArray(lo.rules) && lo.rules.length) {
      saveRules(lo.rules, storage);
      rulesCount = loadRules(storage).length;
    }
    if (Array.isArray(lo.savedLoadouts)) {
      const validSaved = lo.savedLoadouts.filter((x) => x && x.shipClass && x.name);
      saveSavedLoadouts(validSaved, storage);
      savedLoadoutsCount = validSaved.length;
    }
    if (Array.isArray(lo.cart)) {
      const validCart = lo.cart.filter((x) => x && typeof x === "object" && x.id);
      saveCart(validCart, storage);
      cartCount = validCart.length;
    }
    if (lo.lastBuild && typeof lo.lastBuild === "object" && lo.lastBuild.ship) {
      storage.setItem(LAST_LOADOUT_KEY, JSON.stringify(lo.lastBuild));
      hasLastBuild = true;
    } else if (lo.lastBuild === null) {
      storage.removeItem(LAST_LOADOUT_KEY);
    }
    restoredSections.push("loadout");
  }

  return {
    restoredSections,
    overrides,
    mfdExcludedCount,
    mfdCategoriesCount,
    rulesCount,
    savedLoadoutsCount,
    cartCount,
    hasLastBuild
  };
}

export function formatBackupSummary(res) {
  const parts = [];
  if (res.restoredSections.includes("dashboard")) {
    const bpN = Object.keys(res.overrides?.manualBlueprints || {}).length;
    const rwN = Object.keys(res.overrides?.contractRewards || {}).length;
    parts.push(`儀表板（藍圖 ${bpN}、合約獎金 ${rwN}）`);
  }
  if (res.restoredSections.includes("mfd")) {
    parts.push(`MFD（排除 ${res.mfdExcludedCount}、分類 ${res.mfdCategoriesCount}）`);
  }
  if (res.restoredSections.includes("loadout")) {
    parts.push(`配裝器（規則 ${res.rulesCount}、配裝 ${res.savedLoadoutsCount}、購物車 ${res.cartCount}）`);
  }
  return parts.join(" · ");
}

export function downloadBackupJson(payload, prefix = "wolfsctool-backup") {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${prefix}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}
