import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { DICTIONARIES, getLang, setLang } from "../js/i18n.js";
import { buildItemMaps, extractShipSlots } from "../js/loadout-engine.js";
import { loadRules } from "../js/loadout-rules.js";
import { createSwapModalController } from "../js/loadout-swap-modal.js";
import { RULE_SECTION_TITLES, createRuleModalController } from "../js/loadout-rule-modal.js";
import { createCartSavedController } from "../js/loadout-cart-saved.js";
import {
  COMPARE_METRICS,
  getCompareMetrics,
  getModeLabel,
  buildCompareChoices,
  resolveCompareCandidate,
  computeMetricDiffs,
  computeSlotDiffs
} from "../js/loadout-compare.js";
import { buildErkulExportPayload, buildErkulBookmarkletHref } from "../js/erkul-export.js";

const CJK = /[\u4e00-\u9fff]/;
const NEW_KEY_PREFIXES = [
  "loadout.swap.", "loadout.rule.", "loadout.cart.", "loadout.saved.",
  "loadout.compare.", "loadout.erkul.", "loadout.common."
];

class FakeEl {
  constructor() {
    this.textContent = "";
    this.title = "";
    this.value = "";
    this.checked = false;
    this.disabled = false;
    this.open = false;
    this.dataset = {};
    this.style = {};
    this.children = [];
    this._innerHTML = "";
    this._classes = new Set();
    this._bySelector = new Map();
    const classes = this._classes;
    this.classList = {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle: (c, force) => {
        if (force === undefined) classes.has(c) ? classes.delete(c) : classes.add(c);
        else force ? classes.add(c) : classes.delete(c);
      },
      contains: (c) => classes.has(c)
    };
  }
  set innerHTML(v) { this._innerHTML = String(v); this.children = []; }
  get innerHTML() { return this._innerHTML; }
  appendChild(child) { this.children.push(child); return child; }
  addEventListener() {}
  setAttribute(name, value) { this[name] = value; }
  getAttribute() { return null; }
  querySelector(sel) {
    if (!this._bySelector.has(sel)) this._bySelector.set(sel, new FakeEl());
    return this._bySelector.get(sel);
  }
  querySelectorAll() { return []; }
  focus() {}
  select() {}
  click() { if (typeof this.onclick === "function") this.onclick({ currentTarget: this, target: this }); }
}

function fakeDom() {
  const els = new Map();
  const $ = (id) => {
    if (!els.has(id)) els.set(id, new FakeEl());
    return els.get(id);
  };
  const handlers = new Map();
  const win = {
    addEventListener: (type, fn) => {
      if (!handlers.has(type)) handlers.set(type, []);
      handlers.get(type).push(fn);
    },
    dispatchEvent: (event) => {
      for (const fn of handlers.get(event.type) || []) fn(event);
      return true;
    }
  };
  const doc = {
    createElement: () => new FakeEl(),
    querySelectorAll: () => [],
    querySelector: () => null,
    getElementById: $,
    activeElement: null,
    body: new FakeEl()
  };
  return { els, $, win, doc };
}

let storage;
beforeEach(() => {
  const map = new Map();
  storage = {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
  globalThis.localStorage = storage;
});

afterEach(() => {
  setLang("zh-Hant");
  delete globalThis.window;
  delete globalThis.document;
  assert.equal(getLang(), "zh-Hant");
});

function compareFixture() {
  const items = [
    {
      className: "wpn_laser_s3", name: "CF-337 Panther Repeater", type: "WeaponGun", size: 3,
      grade: 1, itemClass: "Military", buyable: true, bestPrice: 12000,
      shops: [{ hub: "New Babbage", shop: "CenterMass", location: "Stanton", price: 12000 }],
      pwrMin: 1, pwrMax: 3, emMin: 200, emMax: 600,
      weapon: { type: "Laser Repeater", burstDps: 400, sustainedDps: 300, alpha: 60, rpm: 400, ammo: 20, speed: 1800, range: 2000, capLoad: 1, dmgType: "Energy" }
    },
    {
      className: "shd_stock_s1", name: "AllStop", type: "Shield", size: 1,
      grade: 3, itemClass: "Industrial", buyable: true, bestPrice: 8000,
      shops: [{ hub: "New Babbage", shop: "Omega Pro", location: "Stanton", price: 8000 }],
      pwrMin: 1, pwrMax: 3, emMin: 120, emMax: 450,
      shield: { hp: 3000, regen: 150 }
    },
    {
      className: "shd_up_s1", name: "FR-66", type: "Shield", size: 1,
      grade: 1, itemClass: "Military", buyable: true, bestPrice: 22000,
      shops: [{ hub: "New Babbage", shop: "Omega Pro", location: "Stanton", price: 22000 }],
      pwrMin: 1, pwrMax: 3, emMin: 100, emMax: 320,
      shield: { hp: 4800, regen: 240 }
    },
    {
      className: "pp_s1", name: "JS-300", type: "PowerPlant", size: 1,
      grade: 1, itemClass: "Military", buyable: true, bestPrice: 18000,
      pwrGen: 14, emMin: 150, emMax: 400
    },
    {
      className: "cool_s1", name: "Ultra-Flow", type: "Cooler", size: 1,
      grade: 1, itemClass: "Industrial", buyable: true, bestPrice: 9000,
      pwrMin: 1, pwrMax: 3, coolGen: 20, emMin: 80, emMax: 160, irMax: 300
    },
    {
      className: "qd_s1", name: "Atlas", type: "QuantumDrive", size: 1,
      grade: 1, itemClass: "Civilian", buyable: true, bestPrice: 17000,
      pwrMin: 1, pwrMax: 2, emMin: 100, emMax: 250,
      qt: { speed: 151000, spool: 5, fuelCons: 12 }
    },
    {
      className: "rad_s1", name: "Lightfire", type: "Radar", size: 1,
      grade: 2, itemClass: "Civilian", buyable: true, bestPrice: 6000,
      pwrMin: 1, pwrMax: 2, emMin: 50, emMax: 120,
      radar: { AimAssist: { DistanceMinAssignment: 1000, DistanceMaxAssignment: 1800 } }
    }
  ];
  const ship = {
    className: "TEST_Fighter_A", name: "Test Fighter A", size: 2, qtFuel: 1200,
    emMult: 1, irMult: 1, lifeEm: 50, wpnPoolMax: 6,
    power: { MaxSegments: { WeaponGun: 6, FlightController: 4, Radar: 4 } },
    cs: [1000, 600, 1800],
    loadout: [
      { port: "hardpoint_wpn_1", type: "WeaponGun.Gun", maxSize: 3, editable: true, control: "pilot", class: "wpn_laser_s3" },
      { port: "hardpoint_shd_1", type: "Shield.Small", maxSize: 1, editable: true, class: "shd_stock_s1" },
      { port: "hardpoint_pp_1", type: "PowerPlant.Power", maxSize: 1, editable: true, class: "pp_s1" },
      { port: "hardpoint_cool_1", type: "Cooler.Cooler", maxSize: 1, editable: true, class: "cool_s1" },
      { port: "hardpoint_qd_1", type: "QuantumDrive.Drive", maxSize: 1, editable: true, class: "qd_s1" },
      { port: "hardpoint_rad_1", type: "Radar.Radar", maxSize: 1, editable: true, class: "rad_s1" }
    ]
  };
  const itemMaps = buildItemMaps(items);
  const rules = loadRules({ getItem: () => null, setItem: () => {} });
  return { items, itemMaps, ship, rules };
}

function cartCtx(state, $, extra = {}) {
  return {
    state, $,
    getActiveRule: () => ({ id: "pve", name: "PvE 賞金", builtin: true }),
    getManualPips: () => null,
    selectShip: () => {},
    renderPresets: () => {},
    renderAll: () => {},
    renderPowerAndKpis: () => {},
    saveLastBuild: () => {},
    showToast: () => {},
    ...extra
  };
}

test("new modal dictionary keys: symmetry, placeholder parity, zero CJK in en, exact zh strings", () => {
  const isNew = (k) => NEW_KEY_PREFIXES.some((p) => k.startsWith(p));
  const zhKeys = Object.keys(DICTIONARIES["zh-Hant"]).filter(isNew).sort();
  const enKeys = Object.keys(DICTIONARIES.en).filter(isNew).sort();
  assert.ok(zhKeys.length > 100, `expected >100 new keys, got ${zhKeys.length}`);
  assert.deepEqual(enKeys, zhKeys);
  for (const key of zhKeys) {
    const zhVars = [...DICTIONARIES["zh-Hant"][key].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    const enVars = [...DICTIONARIES.en[key].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    assert.deepEqual(enVars, zhVars, key);
    assert.doesNotMatch(DICTIONARIES.en[key], CJK, key);
    assert.ok(DICTIONARIES["zh-Hant"][key].length > 0, key);
  }
  const zh = DICTIONARIES["zh-Hant"];
  assert.match(zh["loadout.cart.toastAdded"], /已加入購物車/);
  assert.match(zh["loadout.cart.toastUpdated"], /已更新購物車/);
  assert.equal(zh["loadout.cart.lootHub"], "非商店／掉落取得");
  assert.match(zh["loadout.cart.toastAllAdded"], /\{count\} 項組件全部加入購物車/);
  assert.equal(zh["loadout.cart.toastRouteEmpty"], "目前採購清單為空");
  assert.equal(zh["loadout.cart.badgeTitle"], "購物車共 {total} 項（尚餘 {pending} 項未安裝）");
  assert.deepEqual(
    ["weapons", "missiles", "core", "power", "shopping"].map((k) => zh[`loadout.rule.section.${k}`]),
    ["武器系統規則", "飛彈系統規則", "核心系統規則", "Power Management 規則", "採購與來源規則"]
  );
  assert.equal(DICTIONARIES.en["loadout.cart.lootHub"], "Non-shop / Loot Drop");
});

test("compare: choices, candidates, metric and slot diffs follow the active locale", () => {
  const { itemMaps, ship, rules } = compareFixture();
  const slots = extractShipSlots(ship, itemMaps);
  slots[1].item = itemMaps.byClass.get("shd_up_s1");
  const saved = [{ id: "lo_1", name: "Saved Build", shipClass: ship.className, shipName: ship.name, ruleId: "pve", ruleName: "PvE 賞金", slotsData: [] }];
  const opts = {
    ship, slots, ships: [ship], itemMaps, rules,
    activeRule: rules[0], savedLoadouts: saved, powerMode: "scm"
  };

  // zh-Hant defaults preserved.
  assert.equal(getModeLabel("scm"), "SCM 戰鬥");
  assert.equal(getCompareMetrics()[0].label, "持續 DPS");
  const zhChoices = buildCompareChoices({ ship, rules, savedLoadouts: saved });
  assert.match(zhChoices[0].group, /目前艦船/);
  assert.match(zhChoices[0].label, /目前編輯中/);
  const zhStock = resolveCompareCandidate("stock", opts);
  const zhCur = resolveCompareCandidate("current", opts);
  assert.equal(zhCur.label, "目前配裝");
  const zhDiffs = computeMetricDiffs(zhStock, zhCur);
  assert.equal(zhDiffs.find((d) => d.key === "hubs").rightText, "1 站");
  assert.match(computeSlotDiffs(zhStock, zhCur).rows[0].label, CJK);

  setLang("en");
  assert.equal(getModeLabel("scm"), "SCM Combat");
  assert.equal(getModeLabel("sneak_nav"), "Sneak NAV");
  // Getter-backed COMPARE_METRICS reflects the switch without re-import.
  assert.equal(COMPARE_METRICS[0].label, "Sustained DPS");
  assert.equal(getCompareMetrics()[0].group, "Firepower & Weapons");

  const enChoices = buildCompareChoices({ ship, rules, savedLoadouts: saved });
  for (const c of enChoices) {
    assert.doesNotMatch(c.group, CJK, c.id);
    assert.doesNotMatch(c.label, CJK, c.id);
  }
  assert.match(enChoices.find((c) => c.id === "rule:pve").label, /Rule: PvE Bounty/);

  const enStock = resolveCompareCandidate("stock", opts);
  const enCur = resolveCompareCandidate("current", opts);
  const enRule = resolveCompareCandidate("rule:pve", opts);
  const enSaved = resolveCompareCandidate("saved:lo_1", opts);
  for (const snap of [enStock, enCur, enRule, enSaved]) {
    assert.doesNotMatch(snap.label, CJK);
    assert.doesNotMatch(snap.subLabel, CJK);
  }
  assert.equal(enCur.label, "Current Loadout");
  assert.equal(enStock.label, "Stock Loadout");

  const enDiffs = computeMetricDiffs(enStock, enCur);
  for (const d of enDiffs) {
    assert.doesNotMatch(d.group, CJK, d.key);
    assert.doesNotMatch(d.label, CJK, d.key);
    assert.doesNotMatch(d.leftText, CJK, d.key);
    assert.doesNotMatch(d.rightText, CJK, d.key);
    assert.doesNotMatch(d.deltaText, CJK, d.key);
  }
  assert.equal(enDiffs.find((d) => d.key === "hubs").rightText, "1 stops");

  const enSlotDiffs = computeSlotDiffs(enStock, enCur);
  assert.equal(enSlotDiffs.sameShip, true);
  for (const row of enSlotDiffs.rows) assert.doesNotMatch(row.label, CJK, row.port);

  setLang("zh-Hant");
  assert.equal(COMPARE_METRICS[0].label, "持續 DPS");
  assert.equal(resolveCompareCandidate("current", opts).label, "目前配裝");
});

test("erkul: payload labels and bookmarklet are localized and parse in both locales", () => {
  const ship = { name: "Test Ship", className: "TEST_Ship", size: 2, cs: [10, 20, 30], power: { MaxSegments: {} }, wpnPoolMax: 4, emMult: 1, irMult: 1, lifeEm: 0, qtFuel: 0 };
  const rule = { name: "Test", allowedSources: ["shop"], powerPriority: ["shields", "weapons", "cooling", "engines", "radar"] };
  const gun = (name, cls) => ({
    name, className: cls, type: "WeaponGun", size: 3, pwrMax: 1, emMin: 0, emMax: 0,
    weapon: { sustainedDps: 100, burstDps: 100, alpha: 10, speed: 1000, dmgEnergy: 10, dmgPhysical: 0 }
  });
  const target = gun("Target Gun", "GUN_TARGET");
  const slots = [1, 2, 3].map((n) => ({
    category: "WeaponGun", label: `主武器 #${n}`, size: 3, control: "pilot",
    stockItem: gun("Stock Gun", "GUN_STOCK"), item: target, removed: false
  }));
  const rack = { name: "MSD-342 Missile Rack", className: "RACK", type: "MissileLauncher", size: 3 };
  const stockMissile = { name: "Stock Missile", className: "MSL_STOCK", type: "Missile", size: 2, missile: { damage: 100 } };
  const missileSlots = [{
    category: "MissileLauncher", label: "飛彈架 #1", size: 3,
    stockItem: rack, item: rack, removed: false,
    stockMissile, missileItem: null, missileCount: 4, missileSize: 2
  }];
  const payloadFor = (s) => buildErkulExportPayload({
    ship, slots: s, itemMaps: null, rule, powerMode: "scm", manualPips: null
  });

  const zhPayload = payloadFor(slots);
  assert.equal(zhPayload.changes[0].label, "主武器 (全部 S3 ×3)");
  assert.equal(payloadFor(missileSlots).changes[0].label, "飛彈架 #1 飛彈");
  const zhHref = buildErkulBookmarkletHref();
  assert.ok(zhHref.startsWith("javascript:"));
  assert.doesNotThrow(() => new Function(zhHref.slice("javascript:".length)));
  assert.match(zhHref, /選取艦船/);

  setLang("en");
  const enPayload = payloadFor(slots);
  assert.equal(enPayload.changes[0].label, "Main Weapon (All S3 ×3)");
  assert.doesNotMatch(enPayload.changes[0].label, CJK);
  assert.equal(payloadFor(missileSlots).changes[0].label, "Missile Rack #1 Missiles");

  const enHref = buildErkulBookmarkletHref();
  assert.ok(enHref.startsWith("javascript:"));
  assert.doesNotThrow(() => new Function(enHref.slice("javascript:".length)));
  assert.doesNotMatch(enHref, CJK);
  assert.match(enHref, /Selecting ship/);
  // No t() call survives into the serialized runner.
  assert.doesNotMatch(enHref, /\bt\(["']loadout\./);
});

test("cart: en loot hub, empty-route toast and badge; zh exact strings restored", () => {
  const { $, els } = fakeDom();
  const toasts = [];
  const state = {
    ship: { className: "AEGS_Gladius", name: "Gladius" },
    itemMaps: { byName: new Map() },
    cart: [],
    lastRoute: { lines: [], lootItems: [] }
  };
  const cart = createCartSavedController(cartCtx(state, $, { showToast: (m) => toasts.push(m) }));

  setLang("en");
  cart.addLootEntryToCart({ item: { name: "Loot Gun", uuid: "u-2" }, qty: 2 });
  assert.equal(state.cart[0].hub, "Non-shop / Loot Drop");
  assert.doesNotMatch(toasts.at(-1), CJK);
  assert.match(toasts.at(-1), /Added to cart/);
  cart.addAllRouteToCart();
  assert.equal(toasts.at(-1), "Shopping list is currently empty");
  cart.updateCartBadge();
  assert.doesNotMatch(els.get("cart-count-badge").title, CJK);
  assert.match(els.get("cart-count-badge").title, /not yet installed/);

  setLang("zh-Hant");
  cart.addLootEntryToCart({ item: { name: "Loot Gun 2", uuid: "u-3" }, qty: 1 });
  assert.equal(state.cart.at(-1).hub, "非商店／掉落取得");
  assert.match(toasts.at(-1), /已加入購物車/);
  cart.addAllRouteToCart();
  assert.equal(toasts.at(-1), "目前採購清單為空");
  cart.updateCartBadge();
  assert.match(els.get("cart-count-badge").title, /共 2 項（尚餘 2 項未安裝）/);
});

test("cart/saved render: persisted zh loot entry and preset rule name render clean in en", () => {
  const { $, els, doc } = fakeDom();
  globalThis.document = doc;
  const state = {
    ship: { className: "AEGS_Gladius", name: "Gladius" },
    itemMaps: { byName: new Map() },
    cartGroupBy: "hub",
    cart: [{
      id: "x::Loot Gun", shipClass: "AEGS_Gladius", shipName: "Gladius", name: "Loot Gun",
      qty: 1, isLoot: true, shop: "", hub: "非商店／掉落取得", location: "",
      unitPrice: 0, sourceLabel: "掉落限定", bought: false, installed: false
    }],
    savedLoadouts: [{
      id: "lo_1", name: "Saved Build", note: "", shipName: "Gladius",
      ruleId: "pve", ruleName: "PvE 賞金", powerMode: "sneak_scm",
      summary: { sustainedDps: 100, shieldHp: 200, estEm: 300 }, savedAt: "2026-12-27T00:00:00Z"
    }]
  };
  const cart = createCartSavedController(cartCtx(state, $));

  setLang("en");
  cart.renderCartModal();
  const cartHtml = els.get("cart-summary-bar").innerHTML
    + els.get("cart-tbody").children.map((c) => c.innerHTML).join("");
  assert.doesNotMatch(cartHtml, CJK);
  assert.match(cartHtml, /Non-shop \/ Loot Drop/);

  cart.renderSavedModal();
  const savedHtml = els.get("saved-tbody").children.map((c) => c.innerHTML).join("");
  assert.doesNotMatch(savedHtml, CJK);
  assert.match(savedHtml, /PvE Bounty/);
  assert.match(savedHtml, /Sneak SCM/);
});

test("swap modal: title and remove label localize, live switch re-renders open drawer", () => {
  const { $, els, win, doc } = fakeDom();
  globalThis.window = win;
  globalThis.document = doc;
  const { items, itemMaps, ship } = compareFixture();
  const slots = extractShipSlots(ship, itemMaps);
  const state = {
    ship, slots, itemMaps,
    swapSlotId: null, swapIsMissile: false,
    swapSort: { key: "name", dir: "asc" },
    swapDmgFilter: "all", swapClassFilter: "all", swapGradeFilter: "all",
    powerMode: "scm"
  };
  const swap = createSwapModalController({
    state, $,
    getActiveRule: () => ({ allowedSources: ["shop"] }),
    clearManualPips: () => {}, renderAll: () => {}, saveLastBuild: () => {},
    getManualPips: () => null
  });
  swap.bindEvents();
  const slot = slots[0];

  swap.openSwapModal(slot, false);
  assert.match(els.get("swap-modal-title").textContent, /更換 主武器 #1/);
  assert.equal(els.get("btn-swap-remove").textContent, "卸除此武器（留空）");
  assert.equal(items.length > 0, true);

  // Live switch while open: the LANG_CHANGED_EVENT handler re-renders.
  setLang("en");
  assert.doesNotMatch(els.get("swap-modal-title").textContent, CJK);
  assert.match(els.get("swap-modal-title").textContent, /Swap Main Weapon #1 \(S3 WeaponGun\)/);
  assert.equal(els.get("btn-swap-remove").textContent, "Remove this weapon (leave empty)");
  const headHtml = els.get("swap-thead").innerHTML;
  assert.doesNotMatch(headHtml, CJK);
  assert.match(headHtml, /Component/);
  assert.match(headHtml, /Lowest Price/);

  setLang("zh-Hant");
  assert.match(els.get("swap-modal-title").textContent, /更換 主武器 #1/);
});

test("rule modal: section title, checklist, priority and save toast localize; RULE_SECTION_TITLES untouched", () => {
  const { $, els, win, doc } = fakeDom();
  globalThis.window = win;
  globalThis.document = doc;
  const rules = loadRules({ getItem: () => null, setItem: () => {} });
  const toasts = [];
  const state = { rules, activeRuleId: "pve", editPrio: [] };
  const rule = createRuleModalController({
    state, $,
    getActiveRule: () => rules.find((r) => r.id === state.activeRuleId),
    renderPresets: () => {}, applyAutoBuild: () => {},
    showToast: (m) => toasts.push(m)
  });
  rule.bindEvents();

  setLang("en");
  rule.openRuleModal(false, "weapons");
  assert.equal(els.get("rule-modal-title").textContent, "Edit Weapon System Rules: PvE Bounty");
  assert.equal(els.get("btn-rule-reset").textContent, "Reset to Defaults");
  const checklistHtml = els.get("rf-sources-checklist").children.map((c) => c.innerHTML).join("");
  assert.doesNotMatch(checklistHtml, CJK);
  assert.match(checklistHtml, /Available in In-Game Shops/);
  const prioHtml = els.get("rf-prio-list").children.map((c) => c.innerHTML).join("");
  assert.doesNotMatch(prioHtml, CJK);
  assert.match(prioHtml, /Shields/);
  assert.match(prioHtml, /aria-label="Move up"/);

  // Live switch back while open re-renders title/checklist/priority.
  setLang("zh-Hant");
  assert.equal(els.get("rule-modal-title").textContent, "編輯武器系統規則：PvE 賞金");
  assert.equal(els.get("btn-rule-reset").textContent, "還原預設");
  const zhChecklist = els.get("rf-sources-checklist").children.map((c) => c.innerHTML).join("");
  assert.match(zhChecklist, /遊戲內商店可購/);

  setLang("en");
  rule.saveRuleFromModal();
  assert.doesNotMatch(toasts.at(-1), CJK);
  assert.match(toasts.at(-1), /Saved and applied rule/);

  assert.deepEqual(RULE_SECTION_TITLES, {
    weapons: "武器系統規則",
    missiles: "飛彈系統規則",
    core: "核心系統規則",
    power: "Power Management 規則",
    shopping: "採購與來源規則"
  });
});

test("cart modal live switch: open cart re-renders and clear-all label resets in en", () => {
  const { $, els, win, doc } = fakeDom();
  globalThis.window = win;
  globalThis.document = doc;
  const state = {
    ship: { className: "AEGS_Gladius", name: "Gladius" },
    itemMaps: { byName: new Map() },
    cartGroupBy: "hub",
    cart: [{
      id: "x::Gun", shipClass: "AEGS_Gladius", shipName: "Gladius", name: "Gun",
      qty: 1, isLoot: false, shop: "Shop A", hub: "Hub A", location: "Loc",
      unitPrice: 100, sourceLabel: "", bought: false, installed: false
    }],
    savedLoadouts: []
  };
  const cart = createCartSavedController(cartCtx(state, $));
  cart.bindEvents();
  const backdrop = els.get("cart-modal-backdrop");
  backdrop.open = true;
  els.get("btn-cart-clear-all").textContent = "清空購物車";

  setLang("en");
  assert.equal(els.get("btn-cart-clear-all").textContent, "Clear Cart");
  const html = els.get("cart-summary-bar").innerHTML
    + els.get("cart-tbody").children.map((c) => c.innerHTML).join("");
  assert.doesNotMatch(html, CJK);
  assert.match(html, /Shopping location: Hub A/);

  setLang("zh-Hant");
  assert.equal(els.get("btn-cart-clear-all").textContent, "清空購物車");
});
