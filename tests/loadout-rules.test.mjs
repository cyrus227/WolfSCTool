import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  SOURCE_OPTIONS, ALL_SOURCE_IDS, PRIORITY_LABELS, cloneRule, normalizeAllowedSources,
  loadRules, saveRules, resetDefaultRules, getItemStockShips, setLootVerseAvailable,
  isItemLootable, isItemAllowedBySource, getItemSourceBadges, getItemSourceTag,
  getCstoneUrl, getLootVerseUrl, getFleetYardsBlueprintUrl, formatSourcesSummary
} from "../js/loadout-rules.js";

const KEY = "wolfsctool_loadout_rules_v1";

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    _map: map
  };
}

afterEach(() => setLootVerseAvailable(false));

test("exports: source options, ids and priority labels", () => {
  assert.deepEqual(ALL_SOURCE_IDS, ["shop", "craftable", "qv_logistics", "cz", "exec_hangar", "hathor", "other_loot"]);
  assert.equal(SOURCE_OPTIONS.length, 7);
  assert.deepEqual(Object.keys(PRIORITY_LABELS), ["shields", "weapons", "cooling", "engines", "radar"]);
});

test("cloneRule deep-clones", () => {
  const r = { id: "x", powerPriority: ["shields"] };
  const c = cloneRule(r);
  c.powerPriority.push("weapons");
  assert.deepEqual(r.powerPriority, ["shields"]);
});

test("loadRules: empty storage returns 4 default presets", () => {
  const rules = loadRules(fakeStorage());
  assert.deepEqual(rules.map((r) => r.id), ["pve", "pvp", "stealth", "cargo"]);
  const stealth = rules.find((r) => r.id === "stealth");
  assert.equal(stealth.preferLowEmWeapon, true);
  assert.equal(stealth.qtStrategy, "range_stealth");
  // Returned presets are clones: mutating them must not leak into the next load.
  rules[0].name = "mutated";
  assert.notEqual(loadRules(fakeStorage())[0].name, "mutated");
});

test("loadRules: corrupt / non-array / empty-array storage falls back to defaults", () => {
  for (const raw of ["{not json", "{}", "[]", "42", "\"x\""]) {
    const rules = loadRules(fakeStorage({ [KEY]: raw }));
    assert.equal(rules.length, 4, raw);
    assert.equal(rules[0].id, "pve", raw);
  }
  assert.equal(loadRules(null).length, 4);
});

test("saveRules/loadRules/resetDefaultRules round-trip under the exact key", () => {
  const storage = fakeStorage();
  const custom = [{ id: "mine", name: "自訂", builtin: false, weaponStrategy: "all_energy", qtStrategy: "fastest", allowedSources: ["shop", "cz"] }];
  saveRules(custom, storage);
  assert.deepEqual([...storage._map.keys()], [KEY]);
  const loaded = loadRules(storage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].name, "自訂");
  assert.equal(loaded[0].weaponStrategy, "all_energy");
  assert.equal(loaded[0].qtStrategy, "fastest");
  assert.deepEqual(loaded[0].allowedSources, ["shop", "cz"]);

  const fresh = resetDefaultRules(storage);
  assert.equal(fresh.length, 4);
  assert.deepEqual(loadRules(storage).map((r) => r.id), ["pve", "pvp", "stealth", "cargo"]);

  // Null storage is a no-op for save/reset (guard), reset still returns defaults.
  saveRules(custom, null);
  assert.equal(resetDefaultRules(null).length, 4);
});

test("loadRules: legacy weaponStrategy migrations", () => {
  const cases = [
    [{ weaponStrategy: "energy_dps" }, "energy_hybrid_95", "any"],
    [{ weaponStrategy: "energy_alpha_dps" }, "energy_hybrid_95", "any"],
    [{ weaponStrategy: "high_vel" }, "energy_hybrid_95", "rapid"],
    [{ weaponStrategy: "high_vel", weaponTypePref: "cannon" }, "energy_hybrid_95", "cannon"],
    [{ weaponStrategy: "ballistic" }, "all_ballistic", "any"],
    [{ weaponStrategy: "ballistic_alpha_dps" }, "all_ballistic", "any"],
    [{ weaponStrategy: "keep_stock" }, "keep_stock", "any"]
  ];
  for (const [patch, ws, wt] of cases) {
    const storage = fakeStorage({ [KEY]: JSON.stringify([{ id: "a", name: "A", ...patch }]) });
    const [rule] = loadRules(storage);
    assert.equal(rule.weaponStrategy, ws, JSON.stringify(patch));
    assert.equal(rule.weaponTypePref, wt, JSON.stringify(patch));
  }
});

test("loadRules: legacy qtStrategy, sourceMode and stealth name migrations", () => {
  const storage = fakeStorage({
    [KEY]: JSON.stringify([
      { id: "stealth", name: "雙模式隱匿 Stealth", builtin: true, qtStrategy: "stealth", sourceMode: "qv" },
      { id: "b", name: "B", qtStrategy: "bogus", sourceMode: "all" },
      { id: "c", name: "雙模式隱匿 Stealth", builtin: false },
      { id: "d", name: "D", allowedSources: ["cz"], sourceMode: "all" }
    ])
  });
  const [stealth, b, c, d] = loadRules(storage);
  assert.equal(stealth.name, "隱匿 Stealth");
  assert.equal(stealth.qtStrategy, "range_stealth");
  assert.deepEqual(stealth.allowedSources, ["shop", "qv_logistics"]);
  assert.equal(stealth.preferLowEmWeapon, true); // defaults on for stealth id
  assert.equal("sourceMode" in stealth, false);
  assert.equal(b.qtStrategy, "balanced");
  assert.deepEqual(b.allowedSources, ALL_SOURCE_IDS);
  assert.equal(c.name, "雙模式隱匿 Stealth"); // only builtin stealth is renamed
  assert.deepEqual(d.allowedSources, ["cz"]); // explicit allowedSources wins over sourceMode
});

test("loadRules: merged defaults fill missing fields, invalid values sanitized", () => {
  const storage = fakeStorage({
    [KEY]: JSON.stringify([{ id: "x", name: "X", nonPilotWeaponStrategy: "bogus", powerPriority: ["shields"], largeShipEngineLowest: false }])
  });
  const [rule] = loadRules(storage);
  assert.equal(rule.nonPilotWeaponStrategy, "remove_all");
  assert.deepEqual(rule.powerPriority, ["shields", "weapons", "cooling", "engines", "radar"]);
  assert.equal(rule.largeShipEngineLowest, false);
  assert.equal(rule.lifeSupportPips, 1);
  assert.equal(rule.preferLowEmWeapon, false);
});

test("normalizeAllowedSources edge cases", () => {
  assert.deepEqual(normalizeAllowedSources(["shop", "shop", "cz", "bogus"]), ["shop", "cz"]);
  assert.deepEqual(normalizeAllowedSources(["bogus"]), ["shop"]);
  assert.deepEqual(normalizeAllowedSources([]), ["shop"]);
  assert.deepEqual(normalizeAllowedSources("all"), ALL_SOURCE_IDS);
  assert.deepEqual(normalizeAllowedSources("qv"), ["shop", "qv_logistics"]);
  assert.deepEqual(normalizeAllowedSources("hathor"), ["hathor"]);
  assert.deepEqual(normalizeAllowedSources("bogus"), ["shop"]);
  assert.deepEqual(normalizeAllowedSources({ allowedSources: ["cz"] }), ["cz"]);
  assert.deepEqual(normalizeAllowedSources({ sourceMode: "qv" }), ["shop", "qv_logistics"]);
  assert.deepEqual(normalizeAllowedSources(null), ["shop"]);
  assert.deepEqual(normalizeAllowedSources(undefined), ["shop"]);
  assert.deepEqual(normalizeAllowedSources(42), ["shop"]);
});

test("LootVerse available: exclusive lootPools, single-string normalized", () => {
  setLootVerseAvailable(true);
  const czOnly = { name: "FR-66", buyable: false, craftable: false, lootPools: "cz" };
  assert.equal(isItemLootable(czOnly), true);
  assert.deepEqual(getItemSourceBadges(czOnly).map((b) => b.id), ["cz"]);
  assert.equal(getItemSourceTag(czOnly).label, "CZ 掉落");
  assert.equal(isItemAllowedBySource(czOnly, ["cz"]), true);
  assert.equal(isItemAllowedBySource(czOnly, ["qv_logistics"]), false);

  // Curated-pool name without lootPools is NOT lootable when LootVerse data is authoritative.
  const noPools = { name: "FR-66", buyable: false, craftable: false };
  assert.equal(isItemLootable(noPools), false);
  assert.deepEqual(getItemSourceBadges(noPools).map((b) => b.id), ["stock_only"]);
  assert.equal(isItemAllowedBySource(noPools, "all"), false);

  const other = { name: "Mystery", buyable: false, craftable: false, lootPools: ["other_loot"] };
  assert.equal(isItemLootable(other), true);
  assert.deepEqual(getItemSourceBadges(other).map((b) => b.id), ["other_loot"]);

  const multi = { name: "X", buyable: false, lootPools: ["qv_logistics", "hathor"] };
  assert.equal(getItemSourceTag(multi).label, "掉落 (2 地點)");
});

test("LootVerse unavailable: legacy curated-pool fallback", () => {
  setLootVerseAvailable(false);
  const fr66 = { name: "FR-66", buyable: false, craftable: false };
  assert.equal(isItemLootable(fr66), true);
  assert.deepEqual(
    getItemSourceBadges(fr66).map((b) => b.id),
    ["qv_logistics", "cz", "exec_hangar", "hathor"]
  );
  assert.equal(getItemSourceTag(fr66).label, "掉落 (4 地點)");
  assert.equal(isItemAllowedBySource(fr66, ["hathor"]), true);
  assert.equal(isItemAllowedBySource(fr66, ["shop"]), false);

  // Unknown non-craftable item is assumed loot-only; craftable-only is not lootable.
  assert.equal(isItemLootable({ name: "Unknown Part", buyable: false, craftable: false }), true);
  assert.equal(isItemLootable({ name: "Unknown Part", buyable: false, craftable: true }), false);
  assert.deepEqual(
    getItemSourceBadges({ name: "Unknown Part", buyable: false, craftable: true }).map((b) => b.id),
    ["craftable"]
  );
  assert.equal(getItemSourceTag({ name: "Unknown Part", buyable: false, craftable: true }).label, "僅限製作");
  assert.equal(getItemSourceTag({ name: "Unknown Part", buyable: false, craftable: false }).label, "掉落限定");

  // lootPools specific entries are honoured even in legacy mode.
  const pooled = { name: "Unknown Part", buyable: false, lootPools: ["exec_hangar"] };
  assert.deepEqual(getItemSourceBadges(pooled).map((b) => b.id), ["exec_hangar"]);
});

test("buyable / null item handling", () => {
  const shop = { name: "FR-66", buyable: true, craftable: true };
  assert.equal(isItemLootable(shop), false);
  assert.deepEqual(getItemSourceBadges(shop).map((b) => b.id), ["shop"]);
  assert.equal(getItemSourceTag(shop).label, "商店可購");
  assert.equal(isItemAllowedBySource(shop, ["craftable"]), true);
  // Legacy mode also credits curated drop pools even for buyable items.
  assert.equal(isItemAllowedBySource(shop, ["cz"]), true);
  assert.equal(isItemAllowedBySource({ name: "Plain Part", buyable: true }, ["cz"]), false);

  assert.equal(isItemLootable(null), false);
  assert.equal(isItemAllowedBySource(null, "all"), false);
  assert.deepEqual(getItemSourceBadges(null).map((b) => b.id), ["stock"]);
  assert.equal(getItemSourceTag(null).label, "原廠");
});

test("getItemStockShips normalizes to array", () => {
  assert.deepEqual(getItemStockShips(null), []);
  assert.deepEqual(getItemStockShips({}), []);
  assert.deepEqual(getItemStockShips({ stockShips: "Cutlass Black" }), ["Cutlass Black"]);
  assert.deepEqual(getItemStockShips({ stockShips: ["A", "B"] }), ["A", "B"]);
});

test("URL helpers", () => {
  assert.equal(getCstoneUrl({ uuid: "abc 123" }), "https://finder.cstone.space/Search/abc%20123");
  assert.equal(getCstoneUrl({ bpUuid: "bp-1" }), "https://finder.cstone.space/Search/bp-1");
  assert.equal(getCstoneUrl({}), "");
  assert.equal(getCstoneUrl(null), "");

  assert.equal(getLootVerseUrl({ className: "SHLD_FR66" }), "https://loot-verse.com/#item-shld_fr66");
  assert.equal(getLootVerseUrl({}), "");

  assert.equal(
    getFleetYardsBlueprintUrl({ craftable: true, fyBpSlug: "fr-66" }),
    "https://fleetyards.net/catalogue/blueprints/fr-66/"
  );
  assert.equal(
    getFleetYardsBlueprintUrl({ craftable: true, name: "FR 66" }),
    "https://fleetyards.net/catalogue/blueprints/?q=FR%2066"
  );
  assert.equal(getFleetYardsBlueprintUrl({ craftable: true }), "https://fleetyards.net/catalogue/blueprints/");
  assert.equal(getFleetYardsBlueprintUrl({ craftable: false, fyBpSlug: "fr-66" }), "");
});

test("formatSourcesSummary", () => {
  assert.equal(formatSourcesSummary("all"), "全來源");
  assert.equal(formatSourcesSummary(ALL_SOURCE_IDS), "全來源");
  assert.equal(formatSourcesSummary(["shop", "craftable"]), "商店可購+可製作");
  assert.equal(formatSourcesSummary("qv"), "商店可購+QV");
  assert.equal(formatSourcesSummary(null), "商店可購");
});
