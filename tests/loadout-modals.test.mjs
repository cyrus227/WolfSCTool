import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createSwapModalController } from "../js/loadout-swap-modal.js";
import { RULE_SECTION_TITLES, createRuleModalController } from "../js/loadout-rule-modal.js";
import { cartItemId, createCartSavedController } from "../js/loadout-cart-saved.js";

function fakeStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

function fakeEl() {
  const classes = new Set();
  return {
    textContent: "",
    title: "",
    value: "",
    dataset: {},
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle: (c, force) => {
        if (force === undefined) classes.has(c) ? classes.delete(c) : classes.add(c);
        else force ? classes.add(c) : classes.delete(c);
      },
      contains: (c) => classes.has(c)
    }
  };
}

let storage;
beforeEach(() => {
  storage = fakeStorage();
  globalThis.localStorage = storage;
});

function cartCtx(state, els, extra = {}) {
  return {
    state,
    $: (id) => els[id] ?? null,
    getActiveRule: () => ({ id: "pve", name: "PvE" }),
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

test("controller factories export the specified surface", () => {
  const swap = createSwapModalController({
    state: {}, $: () => null, getActiveRule: () => ({}),
    clearManualPips: () => {}, renderAll: () => {}, saveLastBuild: () => {}
  });
  assert.deepEqual(Object.keys(swap).sort(), ["bindEvents", "openSwapModal", "renderSwapList"]);

  const rule = createRuleModalController({
    state: {}, $: () => null, getActiveRule: () => ({}),
    renderPresets: () => {}, applyAutoBuild: () => {}, showToast: () => {}
  });
  assert.deepEqual(Object.keys(rule).sort(),
    ["applyRuleModalSectionFilter", "bindEvents", "openRuleModal", "saveRuleFromModal"]);

  const cart = createCartSavedController(cartCtx({ cart: [], savedLoadouts: [] }, {}));
  assert.deepEqual(Object.keys(cart).sort(), [
    "addAllRouteToCart", "addLootEntryToCart", "addShopLineToCart", "bindEvents",
    "isInCart", "openSavedModal", "renderCartModal", "renderSavedModal",
    "updateCartBadge", "updateSavedBadge"
  ]);
});

test("cartItemId joins ship class and item name with unknown fallback", () => {
  assert.equal(cartItemId("AEGS_Gladius", "CF-337 Panther Repeater"), "AEGS_Gladius::CF-337 Panther Repeater");
  assert.equal(cartItemId("", "Widget"), "unknown::Widget");
  assert.equal(cartItemId(null, null), "unknown::");
});

test("addShopLineToCart upserts, persists, updates badge; isInCart reflects it", () => {
  const badge = fakeEl();
  const toasts = [];
  const state = {
    ship: { className: "AEGS_Gladius", name: "Gladius" },
    itemMaps: { byName: new Map([["cf-337 panther repeater", { uuid: "u-1", craftable: true, fyBpSlug: "cf337" }]]) },
    cart: []
  };
  const cart = createCartSavedController(cartCtx(state, { "cart-count-badge": badge },
    { showToast: (m) => toasts.push(m) }));

  assert.equal(cart.isInCart("AEGS_Gladius", "CF-337 Panther Repeater"), false);
  cart.addShopLineToCart({ name: "CF-337 Panther Repeater", qty: 2, shop: "Shop A", hub: "Hub A", location: "Loc", unitPrice: 1000 });
  assert.equal(cart.isInCart("AEGS_Gladius", "CF-337 Panther Repeater"), true);
  assert.equal(state.cart.length, 1);
  assert.equal(state.cart[0].uuid, "u-1");
  assert.equal(state.cart[0].qty, 2);
  assert.equal(badge.textContent, "1");
  assert.match(toasts[0], /已加入購物車/);
  const saved = JSON.parse(storage.map.get("wolfsctool_loadout_cart_v1"));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].id, "AEGS_Gladius::CF-337 Panther Repeater");

  // Same id updates in place instead of duplicating.
  cart.addShopLineToCart({ name: "CF-337 Panther Repeater", qty: 4, shop: "Shop B", hub: "Hub B", location: "", unitPrice: 900 });
  assert.equal(state.cart.length, 1);
  assert.equal(state.cart[0].qty, 4);
  assert.equal(state.cart[0].shop, "Shop B");
  assert.match(toasts[1], /已更新購物車/);

  // No ship / no line is a no-op.
  const empty = createCartSavedController(cartCtx({ ship: null, cart: [] }, {}));
  empty.addShopLineToCart({ name: "X" });
  cart.addShopLineToCart(null);
  assert.equal(state.cart.length, 1);
});

test("addLootEntryToCart stores loot entry with source label", () => {
  const state = {
    ship: { className: "DRAK_Cutlass_Black", name: "Cutlass Black" },
    itemMaps: { byName: new Map() },
    cart: []
  };
  const cart = createCartSavedController(cartCtx(state, { "cart-count-badge": fakeEl() }));
  cart.addLootEntryToCart({ item: { name: "Loot Gun", craftable: true, uuid: "u-2" }, qty: 3 });
  assert.equal(state.cart.length, 1);
  const entry = state.cart[0];
  assert.equal(entry.isLoot, true);
  assert.equal(entry.qty, 3);
  assert.equal(entry.hub, "非商店／掉落取得");
  assert.equal(entry.unitPrice, 0);
  assert.ok(entry.sourceLabel.length > 0);
  assert.equal(entry.uuid, "u-2");

  cart.addLootEntryToCart({ item: null });
  cart.addLootEntryToCart(null);
  assert.equal(state.cart.length, 1);
});

test("addAllRouteToCart adds shop + loot lines once, re-renders KPIs, toasts total", () => {
  let kpiRenders = 0;
  const toasts = [];
  const state = {
    ship: { className: "AEGS_Gladius", name: "Gladius" },
    itemMaps: { byName: new Map() },
    cart: [],
    lastRoute: {
      lines: [{ name: "Gun A", qty: 1, shop: "S", hub: "H", unitPrice: 10 }],
      lootItems: [{ item: { name: "Loot B" }, qty: 1 }]
    }
  };
  const cart = createCartSavedController(cartCtx(state, { "cart-count-badge": fakeEl() }, {
    renderPowerAndKpis: () => { kpiRenders++; },
    showToast: (m) => toasts.push(m)
  }));
  cart.addAllRouteToCart();
  assert.equal(state.cart.length, 2);
  assert.equal(kpiRenders, 1);
  assert.match(toasts.at(-1), /2 項組件全部加入購物車/);

  // Empty route: toast only, no KPI render, cart untouched.
  state.lastRoute = { lines: [], lootItems: [] };
  cart.addAllRouteToCart();
  assert.equal(state.cart.length, 2);
  assert.equal(kpiRenders, 1);
  assert.equal(toasts.at(-1), "目前採購清單為空");
});

test("updateCartBadge counts uninstalled items and tolerates missing badge", () => {
  const badge = fakeEl();
  const state = { cart: [{ installed: false }, { installed: true }, { installed: false }] };
  const cart = createCartSavedController(cartCtx(state, { "cart-count-badge": badge }));
  cart.updateCartBadge();
  assert.equal(badge.textContent, "2");
  assert.match(badge.title, /共 3 項（尚餘 2 項未安裝）/);

  const noBadge = createCartSavedController(cartCtx(state, {}));
  noBadge.updateCartBadge(); // must not throw
});

test("RULE_SECTION_TITLES covers the five rule sections", () => {
  assert.deepEqual(RULE_SECTION_TITLES, {
    weapons: "武器系統規則",
    missiles: "飛彈系統規則",
    core: "核心系統規則",
    power: "Power Management 規則",
    shopping: "採購與來源規則"
  });
});

test("applyRuleModalSectionFilter toggles section vs full-modal visibility", () => {
  const weaponsEl = fakeEl(); weaponsEl.dataset.ruleSection = "weapons";
  const coreEl = fakeEl(); coreEl.dataset.ruleSection = "core shopping";
  const fullFoot = fakeEl();
  const openFullBtn = fakeEl();
  const modal = { querySelectorAll: () => [weaponsEl, coreEl] };
  const els = {
    "rule-modal-backdrop": modal,
    "rule-foot-full-actions": fullFoot,
    "btn-rule-open-full": openFullBtn
  };
  const rule = createRuleModalController({
    state: {}, $: (id) => els[id] ?? null, getActiveRule: () => ({}),
    renderPresets: () => {}, applyAutoBuild: () => {}, showToast: () => {}
  });

  rule.applyRuleModalSectionFilter("weapons");
  assert.equal(weaponsEl.classList.contains("hidden"), false);
  assert.equal(coreEl.classList.contains("hidden"), true);
  assert.equal(fullFoot.classList.contains("hidden"), true);
  assert.equal(openFullBtn.classList.contains("hidden"), false);

  rule.applyRuleModalSectionFilter(null);
  assert.equal(weaponsEl.classList.contains("hidden"), false);
  assert.equal(coreEl.classList.contains("hidden"), false);
  assert.equal(fullFoot.classList.contains("hidden"), false);
  assert.equal(openFullBtn.classList.contains("hidden"), true);

  // Unknown section behaves like full modal.
  rule.applyRuleModalSectionFilter("nope");
  assert.equal(coreEl.classList.contains("hidden"), false);
  assert.equal(openFullBtn.classList.contains("hidden"), true);
});
