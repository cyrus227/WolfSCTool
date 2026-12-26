// Customizable Build Rule Engine (per Build Type) + localStorage + JSON import/export
import { t } from "./i18n.js";

const RULES_STORAGE_KEY = "wolfsctool_loadout_rules_v1";

export const SOURCE_OPTIONS = [
  { id: "shop", label: "遊戲內商店可購", short: "商店可購", kind: "shop" },
  { id: "craftable", label: "可製作（有藍圖 🔧）", short: "可製作", kind: "craft" },
  { id: "qv_logistics", label: "QV Logistics Station (Nyx)", short: "QV", kind: "qv" },
  { id: "cz", label: "Contested Zones (Pyro)", short: "CZ", kind: "cz" },
  { id: "exec_hangar", label: "PYAM Executive Hangar (Pyro)", short: "Exec", kind: "exec" },
  { id: "hathor", label: "Hathor OLP / PAF (Stanton)", short: "Hathor", kind: "hathor" },
  { id: "other_loot", label: "其他掉落限定", short: "其他掉落", kind: "loot" }
];

export const ALL_SOURCE_IDS = SOURCE_OPTIONS.map((o) => o.id);
const SOURCE_BY_ID = new Map(SOURCE_OPTIONS.map((o) => [o.id, o]));

// Live localized labels. SOURCE_OPTIONS / PRIORITY_LABELS / DEFAULT_PRESETS
// stay as the static zh-Hant constants existing callers and tests rely on;
// dynamic renders go through these helpers so a language switch applies
// immediately without mutating saved localStorage rule names.
export function getSourceLabel(id) {
  const key = `loadout.source.${id}.label`;
  const value = t(key);
  return value === key ? (SOURCE_BY_ID.get(id)?.label || id) : value;
}

export function getSourceShortLabel(id) {
  const key = `loadout.source.${id}.short`;
  const value = t(key);
  return value === key ? (SOURCE_BY_ID.get(id)?.short || id) : value;
}

export function getPriorityLabel(key) {
  const dictKey = `loadout.priority.${key}`;
  const value = t(dictKey);
  return value === dictKey ? (PRIORITY_LABELS[key] || key) : value;
}

export function getSlotGroupLabel(groupKey) {
  const dictKey = {
    weapons: "loadout.groupWeapons",
    missiles: "loadout.groupMissiles",
    core: "loadout.groupCore",
    other: "loadout.groupOther"
  }[groupKey];
  return dictKey ? t(dictKey) : groupKey;
}

export function getPresetDisplayName(preset) {
  if (!preset) return "";
  const fallback = DEFAULT_PRESETS.find((p) => p.id === preset.id);
  // Translate built-in presets only while they still carry their default
  // name; user-created or renamed presets display verbatim in both locales.
  if (preset.builtin && fallback && preset.name === fallback.name) {
    return t(`loadout.preset.${preset.id}`);
  }
  return preset.name || "";
}

// Curated 4.x high-tier component drop pools (lowercase official item names)
const DROP_LOCATION_POOLS = {
  qv_logistics: new Set([
    "fr-66", "fr-76", "fr-86",
    "mirage", "umbra",
    "js-300", "js-400", "js-500",
    "slipstream", "eclipse", "luxcore",
    "quadracell", "quadracell mt", "quadracell mx",
    "helios ip-10", "helios ip-20", "helios ip-30",
    "vk-00", "xl-1", "ts-2", "spectre", "spicule",
    "glacier", "avalanche", "blizzard", "snowblind", "nightfall",
    "ndb-26 repeater", "ndb-28 repeater", "ndb-30 repeater",
    "ardor-2 salvaged repeater", "ardor-3 salvaged repeater"
  ]),
  cz: new Set([
    "fr-66", "fr-76", "mirage", "umbra", "veil", "sheut", "forcewall", "coverall",
    "js-300", "js-400", "slipstream", "eclipse", "luxcore",
    "quadracell", "quadracell mt", "dynaflux", "ultraflux", "fierell cascade", "bolide", "gammamax",
    "glacier", "avalanche", "snowblind", "nightfall", "polar", "permafrost", "absolutezero",
    "vk-00", "xl-1", "spectre", "spicule", "siren", "yeager",
    "ndb-26 repeater", "ndb-28 repeater", "ndb-30 repeater"
  ]),
  exec_hangar: new Set([
    "fr-66", "fr-76", "fr-86", "mirage", "umbra",
    "js-300", "js-400", "js-500", "slipstream", "eclipse", "luxcore",
    "quadracell", "quadracell mt", "quadracell mx",
    "glacier", "avalanche", "blizzard", "snowblind", "nightfall",
    "vk-00", "xl-1", "ts-2", "spectre", "spicule",
    "ndb-28 repeater", "ndb-30 repeater"
  ]),
  hathor: new Set([
    "fr-66", "fr-76", "mirage", "umbra", "veil", "sheut", "forcewall", "coverall",
    "js-300", "js-400", "slipstream", "eclipse", "luxcore", "quadracell", "quadracell mt",
    "glacier", "avalanche", "snowblind", "nightfall", "polar", "permafrost",
    "vk-00", "xl-1", "spectre", "spicule", "siren", "yeager",
    "ndb-26 repeater", "ndb-28 repeater", "ndb-30 repeater"
  ])
};

// Backwards-compatible export
const QV_LOOT_SET = DROP_LOCATION_POOLS.qv_logistics;

const PRIORITY_KEYS = ["shields", "weapons", "cooling", "engines", "radar"];

export const PRIORITY_LABELS = {
  shields: "護盾 (Shields)",
  weapons: "武器 (Weapons)",
  cooling: "冷卻 (Cooling)",
  engines: "引擎 (Engines)",
  radar: "雷達 (Radar)"
};

const DEFAULT_PRESETS = [
  {
    id: "pve",
    name: "PvE 賞金",
    builtin: true,
    description: "全能量優先，電容效率低於 95% 時自動混搭實彈（大槽優先、兩兩一組），適合 VLRT–ERT 賞金任務。",
    allowedSources: ["shop"],
    weaponStrategy: "energy_hybrid_95", // energy_hybrid_95 | all_energy | all_ballistic | keep_stock
    weaponTypePref: "any", // any | cannon | rapid | charged
    preferLowEmWeapon: false,
    nonPilotWeaponStrategy: "remove_all", // remove_all | keep_stock | follow_main
    matchVelocity: true,
    largestMissileRack: false,
    emMissilesS1S3: true,
    shieldStrategy: "high_hp_eff", // high_hp_eff | max_hp | stealth | keep_stock
    qtStrategy: "balanced", // balanced | fastest | range_stealth | military | keep_stock
    keepStockPP: true,
    keepStockCooler: true,
    removeRedundantCooler: true,
    radarStrategy: "low_pip_high_aim", // low_pip_high_aim | lowest_em | max_aim | keep_stock
    radarApplyBelowS5Only: true,
    largeShipEngineLowest: true,
    powerPriority: ["shields", "weapons", "cooling", "engines", "radar"],
    lifeSupportPips: 1,
    stealthDualMode: false,
    stealthAllowNonStealthDefense: true,
    stealthNavLowPower: false,
    routeStrategy: "fewest_stops" // fewest_stops | cheapest
  },
  {
    id: "pvp",
    name: "PvP 纏鬥",
    builtin: true,
    description: "最高彈速能量連發（CF 系列）與快速回充護盾，重視纏鬥命中與機動。",
    allowedSources: ["shop"],
    weaponStrategy: "energy_hybrid_95",
    weaponTypePref: "rapid",
    preferLowEmWeapon: false,
    nonPilotWeaponStrategy: "remove_all",
    matchVelocity: true,
    largestMissileRack: false,
    emMissilesS1S3: true,
    shieldStrategy: "high_hp_eff",
    qtStrategy: "balanced",
    keepStockPP: true,
    keepStockCooler: true,
    removeRedundantCooler: true,
    radarStrategy: "low_pip_high_aim",
    radarApplyBelowS5Only: true,
    largeShipEngineLowest: true,
    powerPriority: ["shields", "weapons", "cooling", "engines", "radar"],
    lifeSupportPips: 1,
    stealthDualMode: false,
    stealthAllowNonStealthDefense: true,
    stealthNavLowPower: false,
    routeStrategy: "fewest_stops"
  },
  {
    id: "stealth",
    name: "隱匿 Stealth",
    builtin: true,
    description: "潛行關閉武/盾/維生（引1/雷1/冷1）追求最低 EM；不限隱匿類護盾，開全電仍滿足自衛電力；潛行 NAV 亦壓低至引1/雷1/維0。",
    allowedSources: ["shop"],
    weaponStrategy: "energy_hybrid_95",
    weaponTypePref: "any",
    preferLowEmWeapon: true,
    nonPilotWeaponStrategy: "remove_all",
    matchVelocity: true,
    largestMissileRack: false,
    emMissilesS1S3: true,
    shieldStrategy: "high_hp_eff",
    qtStrategy: "range_stealth",
    keepStockPP: false,
    keepStockCooler: false,
    removeRedundantCooler: true,
    radarStrategy: "lowest_em",
    radarApplyBelowS5Only: false,
    largeShipEngineLowest: true,
    powerPriority: ["shields", "weapons", "cooling", "engines", "radar"],
    lifeSupportPips: 1,
    stealthDualMode: true,
    stealthAllowNonStealthDefense: true,
    stealthNavLowPower: true,
    routeStrategy: "fewest_stops"
  },
  {
    id: "cargo",
    name: "貨運跑商",
    builtin: true,
    description: "最速／長航程躍遷優先，搭配高血量防搶護盾，減少跑點與花費。",
    allowedSources: ["shop"],
    weaponStrategy: "energy_hybrid_95",
    weaponTypePref: "any",
    preferLowEmWeapon: false,
    nonPilotWeaponStrategy: "remove_all",
    matchVelocity: true,
    largestMissileRack: false,
    emMissilesS1S3: true,
    shieldStrategy: "high_hp_eff",
    qtStrategy: "balanced",
    keepStockPP: true,
    keepStockCooler: true,
    removeRedundantCooler: true,
    radarStrategy: "low_pip_high_aim",
    radarApplyBelowS5Only: true,
    largeShipEngineLowest: true,
    powerPriority: ["shields", "cooling", "engines", "weapons", "radar"],
    lifeSupportPips: 1,
    stealthDualMode: false,
    stealthAllowNonStealthDefense: true,
    stealthNavLowPower: false,
    routeStrategy: "fewest_stops"
  }
];

export function cloneRule(r) {
  return JSON.parse(JSON.stringify(r));
}

export function normalizeAllowedSources(input) {
  if (Array.isArray(input)) {
    const valid = input.filter((id) => SOURCE_BY_ID.has(id));
    return valid.length ? [...new Set(valid)] : ["shop"];
  }
  if (typeof input === "string") {
    if (input === "all") return [...ALL_SOURCE_IDS];
    if (input === "qv") return ["shop", "qv_logistics"];
    if (SOURCE_BY_ID.has(input)) return [input];
    return ["shop"];
  }
  if (input && typeof input === "object") {
    if (Array.isArray(input.allowedSources)) return normalizeAllowedSources(input.allowedSources);
    if (input.sourceMode) return normalizeAllowedSources(input.sourceMode);
  }
  return ["shop"];
}

export function loadRules(storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(RULES_STORAGE_KEY);
    if (!raw) return DEFAULT_PRESETS.map(cloneRule);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.length) return DEFAULT_PRESETS.map(cloneRule);
    return parsed.map((p) => {
      let ws = p.weaponStrategy || DEFAULT_PRESETS[0].weaponStrategy;
      let wt = p.weaponTypePref || "any";
      if (ws === "energy_dps" || ws === "energy_alpha_dps") ws = "energy_hybrid_95";
      else if (ws === "high_vel") { ws = "energy_hybrid_95"; if (wt === "any") wt = "rapid"; }
      else if (ws === "ballistic" || ws === "ballistic_alpha_dps") ws = "all_ballistic";
      const qtStrat = p.qtStrategy === "stealth"
        ? "range_stealth"
        : (["balanced", "fastest", "range_stealth", "military", "keep_stock"].includes(p.qtStrategy) ? p.qtStrategy : "balanced");
      const merged = {
        ...cloneRule(DEFAULT_PRESETS[0]),
        ...p,
        name: (p.id === "stealth" && p.builtin && p.name === "雙模式隱匿 Stealth") ? "隱匿 Stealth" : (p.name || DEFAULT_PRESETS[0].name),
        weaponStrategy: ws,
        weaponTypePref: wt,
        preferLowEmWeapon: p.preferLowEmWeapon !== undefined ? !!p.preferLowEmWeapon : (p.id === "stealth"),
        qtStrategy: qtStrat,
        nonPilotWeaponStrategy: ["remove_all", "keep_stock", "follow_main"].includes(p.nonPilotWeaponStrategy)
          ? p.nonPilotWeaponStrategy
          : "remove_all",
        largeShipEngineLowest: p.largeShipEngineLowest !== false,
        allowedSources: normalizeAllowedSources(p.allowedSources || p.sourceMode),
        powerPriority: Array.isArray(p.powerPriority) && p.powerPriority.length === 5
          ? p.powerPriority
          : [...DEFAULT_PRESETS[0].powerPriority]
      };
      delete merged.sourceMode;
      return merged;
    });
  } catch {
    return DEFAULT_PRESETS.map(cloneRule);
  }
}

export function saveRules(rules, storage = globalThis.localStorage) {
  if (!storage) return;
  storage.setItem(RULES_STORAGE_KEY, JSON.stringify(rules));
}

export function resetDefaultRules(storage = globalThis.localStorage) {
  const fresh = DEFAULT_PRESETS.map(cloneRule);
  saveRules(fresh, storage);
  return fresh;
}

export function getItemStockShips(item) {
  if (!item || !item.stockShips) return [];
  return Array.isArray(item.stockShips) ? item.stockShips : [item.stockShips];
}

let lootVerseAvailable = false;

export function setLootVerseAvailable(flag) {
  lootVerseAvailable = !!flag;
}

function getItemLootPools(item) {
  if (!item || !item.lootPools) return [];
  return Array.isArray(item.lootPools) ? item.lootPools : [String(item.lootPools)];
}

export function isItemLootable(item) {
  if (!item || item.buyable) return false;
  if (lootVerseAvailable) {
    return getItemLootPools(item).length > 0;
  }
  const dropLocs = getItemDropLocations(item);
  return dropLocs.length > 0 || !item.craftable;
}

function getItemDropLocations(item) {
  if (!item) return [];
  const lp = getItemLootPools(item);
  if (lootVerseAvailable) {
    if (!lp.length) return [];
    return lp
      .filter((id) => id !== "other_loot")
      .map((id) => SOURCE_BY_ID.get(id))
      .filter(Boolean);
  }
  if (lp.length) {
    const specific = lp
      .filter((id) => id !== "other_loot")
      .map((id) => SOURCE_BY_ID.get(id))
      .filter(Boolean);
    if (specific.length) return specific;
  }
  const norm = String(item.name || "").trim().toLowerCase();
  if (!norm) return [];
  const out = [];
  for (const [locId, set] of Object.entries(DROP_LOCATION_POOLS)) {
    if (set.has(norm)) {
      const opt = SOURCE_BY_ID.get(locId);
      if (opt) out.push(opt);
    }
  }
  return out;
}

function getItemSources(item) {
  if (!item) return [];
  const out = [];
  if (item.buyable) out.push("shop");
  if (item.craftable) out.push("craftable");
  const lp = getItemLootPools(item);
  if (lootVerseAvailable) {
    for (const id of lp) out.push(id);
  } else {
    const dropLocs = getItemDropLocations(item);
    for (const loc of dropLocs) out.push(loc.id);
    if (!item.buyable && dropLocs.length === 0) {
      out.push("other_loot");
    }
  }
  return out;
}

export function isItemAllowedBySource(item, allowedSourcesOrMode) {
  if (!item) return false;
  const allowed = new Set(normalizeAllowedSources(allowedSourcesOrMode));
  const itemSources = getItemSources(item);
  return itemSources.some((id) => allowed.has(id));
}

export function getItemSourceBadges(item) {
  if (!item) return [{ id: "stock", label: getSourceLabel("stock"), short: getSourceShortLabel("stock"), kind: "muted" }];
  const badges = [];
  if (item.buyable) {
    badges.push(SOURCE_BY_ID.get("shop"));
  } else {
    const dropLocs = getItemDropLocations(item);
    const lp = getItemLootPools(item);
    if (dropLocs.length) {
      badges.push(...dropLocs);
    } else if (lootVerseAvailable && lp.includes("other_loot")) {
      badges.push(SOURCE_BY_ID.get("other_loot"));
    } else if (item.craftable) {
      badges.push(SOURCE_BY_ID.get("craftable"));
    } else if (!lootVerseAvailable) {
      badges.push(SOURCE_BY_ID.get("other_loot"));
    } else {
      badges.push({ id: "stock_only", label: getSourceLabel("stock_only"), short: getSourceShortLabel("stock_only"), kind: "muted" });
    }
  }
  // Localized copies; never mutate the shared SOURCE_OPTIONS entries.
  return badges.map((b) => ({ ...b, label: getSourceLabel(b.id), short: getSourceShortLabel(b.id) }));
}

function buildItemSourceTooltip(item) {
  if (!item) return "";
  const lines = [];
  if (item.buyable) {
    lines.push(t("loadout.tooltipShop"));
  } else {
    const locs = getItemDropLocations(item);
    if (locs.length) {
      lines.push(t("loadout.tooltipDropLocations", { locations: locs.map((l) => getSourceLabel(l.id)).join(t("loadout.listJoin")) }));
    } else {
      lines.push(t("loadout.tooltipOtherLoot"));
    }
  }
  if (item.craftable) {
    lines.push(t("loadout.tooltipCraftable"));
  }
  const ships = getItemStockShips(item);
  if (ships.length) {
    const preview = ships.slice(0, 6).join(t("loadout.listJoin"));
    lines.push(t("loadout.tooltipStockShips", {
      count: ships.length,
      ships: preview,
      more: ships.length > 6 ? t("loadout.tooltipMore") : ""
    }));
  }
  return lines.join("\n");
}

export function getItemSourceTag(item) {
  if (!item) return { label: getSourceLabel("stock"), kind: "muted", title: "" };
  const title = buildItemSourceTooltip(item);
  if (item.buyable) return { label: getSourceShortLabel("shop"), kind: "shop", title };
  const dropLocs = getItemDropLocations(item);
  if (dropLocs.length === 1) {
    return { label: t("loadout.tagDropSingle", { source: getSourceShortLabel(dropLocs[0].id) }), kind: dropLocs[0].kind, title };
  }
  if (dropLocs.length > 1) {
    return { label: t("loadout.tagDropMulti", { count: dropLocs.length }), kind: "qv", title };
  }
  if (item.craftable) {
    return { label: t("loadout.tagCraftOnly"), kind: "craft", title };
  }
  return { label: t("loadout.tagLootOnly"), kind: "loot", title };
}

export function getCstoneUrl(item) {
  const id = item?.uuid || item?.bpUuid || "";
  if (!id) return "";
  return `https://finder.cstone.space/Search/${encodeURIComponent(id)}`;
}

export function getLootVerseUrl(item) {
  if (!item?.className) return "";
  return `https://loot-verse.com/#item-${encodeURIComponent(String(item.className).toLowerCase())}`;
}

export function getFleetYardsBlueprintUrl(item) {
  if (!item?.craftable) return "";
  if (item.fyBpSlug) {
    return `https://fleetyards.net/catalogue/blueprints/${encodeURIComponent(item.fyBpSlug)}/`;
  }
  if (item.name) {
    return `https://fleetyards.net/catalogue/blueprints/?q=${encodeURIComponent(item.name)}`;
  }
  return "https://fleetyards.net/catalogue/blueprints/";
}

export function formatSourcesSummary(allowedSources) {
  const arr = normalizeAllowedSources(allowedSources);
  if (arr.length === ALL_SOURCE_IDS.length) return t("loadout.sourcesAll");
  return arr.map((id) => getSourceShortLabel(id)).join("+");
}
