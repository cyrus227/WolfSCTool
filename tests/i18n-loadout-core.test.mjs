import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DICTIONARIES,
  LANG_STORAGE_KEY,
  createI18n,
  getLang,
  setLang
} from "../js/i18n.js";
import {
  summarizeRule,
  formatSlotStats,
  buildCartPendingText,
  renderExpandedBadgesHtml,
  chargeUpBadgeHtml,
  getSwapStatColumns,
  getSlotSortRank
} from "../js/loadout-format.js";
import {
  getItemSourceTag,
  formatSourcesSummary,
  getSourceLabel,
  getSourceShortLabel,
  getPriorityLabel,
  getSlotGroupLabel,
  getPresetDisplayName,
  loadRules
} from "../js/loadout-rules.js";

const CJK = /[\u4e00-\u9fff]/;

afterEach(() => setLang("zh-Hant"));

test("loadout dictionary: key parity, placeholder parity, English has no CJK", () => {
  const zhKeys = Object.keys(DICTIONARIES["zh-Hant"]).filter((k) => k.startsWith("loadout."));
  const enKeys = Object.keys(DICTIONARIES.en).filter((k) => k.startsWith("loadout."));
  assert.ok(zhKeys.length > 100);
  assert.deepEqual(enKeys.sort(), zhKeys.sort());
  for (const key of zhKeys) {
    const zhVars = [...DICTIONARIES["zh-Hant"][key].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    const enVars = [...DICTIONARIES.en[key].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    assert.deepEqual(enVars, zhVars, key);
    assert.doesNotMatch(DICTIONARIES.en[key], CJK, key);
    assert.ok(DICTIONARIES["zh-Hant"][key].length > 0, key);
    assert.ok(DICTIONARIES.en[key].length > 0, key);
  }
  assert.equal(DICTIONARIES["zh-Hant"]["loadout.meta.title"], "WolfSCTool — Star Citizen 艦船配裝與規則引擎");
  assert.match(DICTIONARIES.en["loadout.meta.title"], /Ship Loadout Builder/);
});

function fakeRoot(titleKey) {
  const toggle = {
    attrs: {},
    textContent: "",
    getAttribute(name) { return this.attrs[name] ?? null; },
    setAttribute(name, value) { this.attrs[name] = value; }
  };
  return {
    documentElement: {
      lang: "",
      getAttribute(name) { return name === "data-i18n-title-key" ? titleKey : null; }
    },
    title: "",
    querySelectorAll: () => [],
    querySelector: (selector) => (selector === "#btn-lang-toggle" ? toggle : null)
  };
}

test("applyDomI18n: page-aware document title with meta.title fallback", () => {
  const zh = createI18n({ storage: { [LANG_STORAGE_KEY]: "zh-Hant" } });
  const loadoutRoot = fakeRoot("loadout.meta.title");
  zh.applyDomI18n(loadoutRoot);
  assert.equal(loadoutRoot.title, DICTIONARIES["zh-Hant"]["loadout.meta.title"]);

  const en = createI18n({ storage: { [LANG_STORAGE_KEY]: "en" } });
  const enRoot = fakeRoot("loadout.meta.title");
  en.applyDomI18n(enRoot);
  assert.equal(enRoot.title, DICTIONARIES.en["loadout.meta.title"]);
  assert.equal(enRoot.documentElement.lang, "en");

  const fallbackRoot = fakeRoot(null);
  en.applyDomI18n(fallbackRoot);
  assert.equal(fallbackRoot.title, DICTIONARIES.en["meta.title"]);

  // Minimal test DOM mocks without getAttribute keep working.
  const minimalRoot = {
    documentElement: { lang: "" },
    title: "",
    querySelectorAll: () => [],
    querySelector: () => null
  };
  zh.applyDomI18n(minimalRoot);
  assert.equal(minimalRoot.title, DICTIONARIES["zh-Hant"]["meta.title"]);
});

test("loadout.html: title key, live toggle, annotated keys all exist", () => {
  const html = readFileSync(new URL("../loadout.html", import.meta.url), "utf8");
  assert.match(html, /<html lang="zh-Hant" data-i18n-title-key="loadout\.meta\.title">/);
  assert.doesNotMatch(html, /English translation coming in M2/);
  const keys = [...html.matchAll(/data-i18n(?:-title|-placeholder|-aria-label)?="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(keys.length > 200);
  for (const key of new Set(keys)) {
    assert.ok(key in DICTIONARIES["zh-Hant"], key);
    assert.ok(key in DICTIONARIES.en, key);
  }
});

test("en mode: summarizeRule is concise English without CJK, zh-Hant preserved", () => {
  const presets = loadRules({ getItem: () => null });
  const pve = presets.find((r) => r.id === "pve");
  assert.match(summarizeRule(pve), /目前規則【PvE 賞金】/);
  setLang("en");
  try {
    const summary = summarizeRule(pve);
    assert.doesNotMatch(summary, CJK);
    assert.match(summary, /Current rule \[PvE Bounty\]/);
    assert.match(summary, /Shop/);
    assert.match(summary, /Fewest Stops First/);
    assert.match(summary, /Power priority: Life \(1\) → Shields → Weapons/);
  } finally {
    setLang("zh-Hant");
  }
  assert.equal(getLang(), "zh-Hant");
});

test("en mode: formatSlotStats and buildCartPendingText use English units/phrases", () => {
  assert.equal(formatSlotStats({ removed: true, item: { name: "X" } }), "已移除（省電／減重）");
  setLang("en");
  try {
    const removed = formatSlotStats({ removed: true, item: { name: "X" } });
    assert.doesNotMatch(removed, CJK);
    const rack = formatSlotStats({ category: "MissileLauncher", item: { name: "Rack" }, missileCount: 4, missileSize: 2 });
    assert.equal(rack, "Carries 4× S2 missiles");
    const qd = formatSlotStats(
      { category: "QuantumDrive", item: { quantum: { speed: 200000000, fuelCons: 10, spool: 5 }, pwrMin: 1, pwrMax: 3, emMax: 1234 } },
      { ship: { qtFuel: 100 } }
    );
    assert.doesNotMatch(qd, CJK);
    assert.match(qd, /Range 10\.0 Gm · Fuel 10 · Efficiency 20\.0/);
    assert.match(qd, /Power 1-3p/);

    assert.equal(buildCartPendingText([]), "No pending items in the cart.");
    const pending = buildCartPendingText([
      { shipName: "Cutlass", name: "FR-66", qty: 2, unitPrice: 1000, shop: "Shop A", hub: "Hub A", bought: true },
      { shipName: "Arrow", name: "Loot Gun", qty: 1, isLoot: true, sourceLabel: "QV Drop" }
    ]);
    assert.doesNotMatch(pending, CJK);
    assert.match(pending, /## WolfSCTool Shopping \/ Install List/);
    assert.match(pending, /\[Bought \/ to install\] \[Cutlass\] 2× `FR-66` — Shop A: 2,000 aUEC/);
    assert.match(pending, /### Non-shop \/ loot/);
  } finally {
    setLang("zh-Hant");
  }
});

test("en mode: source tags and summaries, zh-Hant defaults preserved", () => {
  const shop = { name: "Shop Part", buyable: true };
  const craftOnly = { name: "Unknown Part", buyable: false, craftable: true };
  assert.equal(getItemSourceTag(shop).label, "商店可購");
  assert.equal(getItemSourceTag(craftOnly).label, "僅限製作");
  assert.equal(formatSourcesSummary("all"), "全來源");
  assert.equal(formatSourcesSummary(["shop", "craftable"]), "商店可購+可製作");
  setLang("en");
  try {
    assert.equal(getItemSourceTag(shop).label, "Shop");
    assert.equal(getItemSourceTag(craftOnly).label, "Craftable only");
    assert.equal(getItemSourceTag(null).label, "Stock");
    assert.equal(formatSourcesSummary("all"), "All Sources");
    assert.equal(formatSourcesSummary(["shop", "craftable"]), "Shop+Craftable");
    assert.equal(getSourceLabel("shop"), "Available in In-Game Shops");
    assert.equal(getSourceShortLabel("other_loot"), "Other Loot");
    assert.equal(getPriorityLabel("shields"), "Shields");
    assert.equal(getSlotGroupLabel("weapons"), "Weapon Systems");
    assert.equal(getSlotSortRank({ category: "WeaponGun", control: "pilot" }).groupLabel, "Weapon Systems");
    assert.match(renderExpandedBadgesHtml(shop), />Shop</);
    assert.match(chargeUpBadgeHtml({ weapon: { chargeUp: true } }), />Charge-Up</);
    for (const cat of ["WeaponGun", "Shield", "QuantumDrive", "Missile", "MissileLauncher"]) {
      for (const col of getSwapStatColumns(cat).cols) assert.doesNotMatch(col.label, CJK, `${cat}:${col.key}`);
    }
  } finally {
    setLang("zh-Hant");
  }
  assert.equal(getPriorityLabel("shields"), "護盾 (Shields)");
  assert.equal(getSlotGroupLabel("core"), "核心系統");
});

test("getPresetDisplayName: built-ins translate, custom/renamed names verbatim", () => {
  const presets = loadRules({ getItem: () => null });
  const pve = presets.find((r) => r.id === "pve");
  const stealth = presets.find((r) => r.id === "stealth");
  assert.equal(getPresetDisplayName(pve), "PvE 賞金");
  assert.equal(getPresetDisplayName(stealth), "隱匿 Stealth");
  const custom = { id: "custom-1", name: "我的規則", builtin: false };
  const renamed = { ...pve, name: "My PvE" };
  setLang("en");
  try {
    assert.equal(getPresetDisplayName(pve), "PvE Bounty");
    assert.equal(getPresetDisplayName(stealth), "Stealth");
    assert.equal(getPresetDisplayName(custom), "我的規則");
    assert.equal(getPresetDisplayName(renamed), "My PvE");
    assert.equal(getPresetDisplayName(null), "");
  } finally {
    setLang("zh-Hant");
  }
  assert.equal(getPresetDisplayName(custom), "我的規則");
  assert.equal(getPresetDisplayName(renamed), "My PvE");
});
