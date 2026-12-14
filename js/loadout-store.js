// Loadout persistence: Last Build, My Loadouts, and Shopping Cart.
// Storage is injectable (defaults to globalThis.localStorage) so tests can
// supply an in-memory fake. On-disk formats are backwards compatible with
// the records previously written inline by loadout-app.js.

import { simulatePower, computeHeadlineStats, getRackSpec } from "./loadout-engine.js";

export const LAST_LOADOUT_KEY = "wolfsctool_last_loadout_v1";
export const SAVED_LOADOUTS_KEY = "wolfsctool_saved_loadouts_v1";
export const CART_STORAGE_KEY = "wolfsctool_loadout_cart_v1";

// --- My Loadouts (saved loadout list) ---

export function loadSavedLoadouts(storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(SAVED_LOADOUTS_KEY);
    const arr = JSON.parse(raw || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveSavedLoadouts(list, storage = globalThis.localStorage) {
  storage.setItem(SAVED_LOADOUTS_KEY, JSON.stringify(list));
}

// --- Shopping Cart ---

export function loadCart(storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(CART_STORAGE_KEY);
    const arr = JSON.parse(raw || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveCart(cart, storage = globalThis.localStorage) {
  storage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
}

// --- Last Build ---

export function serializeLastBuild({ ship, slots, ruleId, powerMode, buildMode, manualPipsByMode }) {
  if (!ship) return null;
  const changes = {};
  slots.forEach((s, i) => {
    if (s.removed) changes[i] = "__RM__";
    else if (s.item && s.item.className !== s.stockItem?.className) changes[i] = s.item.className;
    if (s.category === "MissileLauncher") {
      if (!s.missileItem && s.stockMissile) changes[`m${i}`] = "__RM__";
      else if (s.missileItem && s.missileItem.className !== s.stockMissile?.className) {
        changes[`m${i}`] = s.missileItem.className;
      }
    }
  });
  return {
    ship: ship.className,
    rule: ruleId,
    mode: powerMode,
    buildMode,
    manualPipsByMode: manualPipsByMode || {},
    changes
  };
}

export function saveLastBuild(input, storage = globalThis.localStorage) {
  const record = serializeLastBuild(input);
  if (!record) return;
  try {
    storage.setItem(LAST_LOADOUT_KEY, JSON.stringify(record));
  } catch {}
}

export function loadLastBuildRecord(storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(LAST_LOADOUT_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!saved?.ship) return null;
    return saved;
  } catch {
    return null;
  }
}

export function applySavedChangesToSlots(slots, ch, itemMaps) {
  if (!ch || typeof ch !== "object") return;
  slots.forEach((s, i) => {
    if (ch[i] === "__RM__") {
      s.removed = true;
      if (s.category === "WeaponGun") s.item = null;
    } else if (ch[i] && itemMaps.byClass.has(ch[i])) {
      s.removed = false;
      s.item = itemMaps.byClass.get(ch[i]);
      if (s.category === "MissileLauncher" && /MSD-/i.test(s.item.name || "")) {
        const spec = getRackSpec(s.item);
        s.missileCount = spec.count;
        s.missileSize = spec.mSize;
      }
    }
    if (ch[`m${i}`] === "__RM__") {
      s.missileItem = null;
    } else if (ch[`m${i}`] && itemMaps.byClass.has(ch[`m${i}`])) {
      s.missileItem = itemMaps.byClass.get(ch[`m${i}`]);
    }
  });
}

// --- My Loadouts (snapshot / apply a single record) ---

export function snapshotLoadout({ name = "", note = "", ship, slots, itemMaps, rule, powerMode, buildMode, manualPips, manualPipsByMode }) {
  if (!ship) return null;
  const sim = simulatePower(ship, slots, itemMaps, rule, powerMode, manualPips);
  const stats = computeHeadlineStats(ship, slots, sim.wpnEfficiency, sim.pips);
  const slotsData = slots.map((s) => ({
    port: s.port || "",
    category: s.category,
    removed: !!s.removed,
    itemClass: s.item?.className || "",
    missileClass: s.missileItem?.className || "",
    missileRemoved: s.category === "MissileLauncher" && !s.missileItem
  }));
  return {
    id: `lo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || `${ship.name} · ${rule.name}`,
    note: note.trim(),
    savedAt: new Date().toISOString(),
    shipClass: ship.className,
    shipName: ship.name,
    ruleId: rule.id,
    ruleName: rule.name,
    powerMode,
    buildMode,
    manualPips: manualPips ? { ...manualPips } : null,
    manualPipsByMode: JSON.parse(JSON.stringify(manualPipsByMode || {})),
    slotsData,
    summary: {
      burstDps: Math.round(stats.burstDps || 0),
      sustainedDps: Math.round(stats.sustainedDps || 0),
      shieldHp: Math.round(stats.shieldHp || 0),
      estEm: Math.round(sim.estEm || 0)
    }
  };
}

export function applySavedLoadoutToSlots(slots, rec, itemMaps) {
  const byPort = new Map();
  (rec.slotsData || []).forEach((sd, idx) => {
    if (sd.port) byPort.set(sd.port, sd);
    byPort.set(`__idx_${idx}`, sd);
  });

  slots.forEach((s, idx) => {
    const sd = (s.port && byPort.get(s.port)) || byPort.get(`__idx_${idx}`);
    if (!sd) return;
    s.removed = !!sd.removed;
    if (sd.itemClass && itemMaps.byClass.has(sd.itemClass)) {
      s.item = itemMaps.byClass.get(sd.itemClass);
      if (s.category === "MissileLauncher" && /MSD-/i.test(s.item.name || "")) {
        const spec = getRackSpec(s.item);
        s.missileCount = spec.count;
        s.missileSize = spec.mSize;
      }
    }
    if (sd.missileRemoved) {
      s.missileItem = null;
    } else if (sd.missileClass && itemMaps.byClass.has(sd.missileClass)) {
      s.missileItem = itemMaps.byClass.get(sd.missileClass);
    }
  });

  const powerMode = rec.powerMode || "scm";
  const buildMode = rec.buildMode || "custom";
  let manualPipsByMode;
  if (rec.manualPipsByMode && typeof rec.manualPipsByMode === "object") {
    manualPipsByMode = JSON.parse(JSON.stringify(rec.manualPipsByMode));
  } else {
    // Legacy records only carry a single-mode manualPips.
    manualPipsByMode = rec.manualPips ? { [powerMode]: { ...rec.manualPips } } : {};
  }
  return { powerMode, buildMode, manualPipsByMode };
}
