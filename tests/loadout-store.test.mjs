import test from "node:test";
import assert from "node:assert/strict";
import {
  LAST_LOADOUT_KEY, SAVED_LOADOUTS_KEY, CART_STORAGE_KEY,
  loadSavedLoadouts, saveSavedLoadouts, loadCart, saveCart,
  saveLastBuild, loadLastBuildRecord, applySavedChangesToSlots,
  snapshotLoadout, applySavedLoadoutToSlots
} from "../js/loadout-store.js";

const fakeStorage = (seed = {}) => {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    _map: map
  };
};

const ship = { name: "Test Ship", className: "TEST_Ship", size: 2, cs: [10, 20, 30], power: { MaxSegments: {} }, wpnPoolMax: 4, emMult: 1, irMult: 1, lifeEm: 0, qtFuel: 0 };
const rule = { id: "pve", name: "Test", allowedSources: ["shop"], powerPriority: ["shields", "weapons", "cooling", "engines", "radar"] };
const stockGun = { name: "Stock Gun", className: "GUN_STOCK", type: "WeaponGun", size: 3 };
const stockRack = { name: "MSD-221 Missile Rack", className: "RACK_STOCK", type: "MissileLauncher", size: 2 };
const newRack = { name: "MSD-342 Missile Rack", className: "RACK_NEW", type: "MissileLauncher", size: 3 };
const stockMissile = { name: "Stock Missile", className: "MSL_STOCK", type: "Missile", size: 1, missile: { damage: 50 } };
const itemMaps = { byClass: new Map([stockGun, stockRack, newRack, stockMissile].map((i) => [i.className, i])) };

const freshSlots = () => [
  { category: "WeaponGun", label: "主武器 #1", port: "w1", size: 3, stockItem: stockGun, item: stockGun, removed: false },
  {
    category: "MissileLauncher", label: "飛彈架 #1", port: "m1", size: 2,
    stockItem: stockRack, item: stockRack, removed: false,
    stockMissile, missileItem: stockMissile, missileCount: 2, missileSize: 1
  }
];

test("Last Build round-trip preserves __RM__, m{i} removal, and manualPipsByMode", () => {
  const storage = fakeStorage();
  const slots = freshSlots();
  slots[0].removed = true;
  slots[1].item = newRack;
  slots[1].missileItem = null;
  saveLastBuild({
    ship, slots, ruleId: "pve", powerMode: "nav", buildMode: "custom",
    manualPipsByMode: { scm: { weapons: 2 }, nav: { quantum: 3 } }
  }, storage);

  const raw = JSON.parse(storage._map.get(LAST_LOADOUT_KEY));
  assert.equal(raw.changes["0"], "__RM__");
  assert.equal(raw.changes["1"], "RACK_NEW");
  assert.equal(raw.changes["m1"], "__RM__");

  const record = loadLastBuildRecord(storage);
  assert.equal(record.ship, "TEST_Ship");
  assert.equal(record.mode, "nav");
  assert.deepEqual(record.manualPipsByMode, { scm: { weapons: 2 }, nav: { quantum: 3 } });

  const restored = freshSlots();
  applySavedChangesToSlots(restored, record.changes, itemMaps);
  assert.equal(restored[0].removed, true);
  assert.equal(restored[0].item, null);
  assert.equal(restored[1].item.className, "RACK_NEW");
  assert.equal(restored[1].missileCount, 4); // MSD-342 via getRackSpec
  assert.equal(restored[1].missileSize, 2);
  assert.equal(restored[1].missileItem, null);
});

test("Last Build corrupt JSON recovers to null", () => {
  const storage = fakeStorage({ [LAST_LOADOUT_KEY]: "{not json" });
  assert.equal(loadLastBuildRecord(storage), null);
});

test("My Loadouts round-trip (modern manualPipsByMode + missileRemoved)", () => {
  const storage = fakeStorage();
  const slots = freshSlots();
  slots[1].item = newRack;
  slots[1].missileItem = null;
  const snap = snapshotLoadout({
    name: "My Build", note: "", ship, slots, itemMaps, rule,
    powerMode: "scm", buildMode: "custom",
    manualPips: { weapons: 2 }, manualPipsByMode: { scm: { weapons: 2 }, nav: { quantum: 1 } }
  });
  assert.equal(snap.slotsData[1].missileRemoved, true);
  assert.equal(snap.slotsData[1].itemClass, "RACK_NEW");

  saveSavedLoadouts([snap], storage);
  const loaded = loadSavedLoadouts(storage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].name, "My Build");

  const restored = freshSlots();
  const applied = applySavedLoadoutToSlots(restored, loaded[0], itemMaps);
  assert.equal(restored[1].item.className, "RACK_NEW");
  assert.equal(restored[1].missileCount, 4);
  assert.equal(restored[1].missileSize, 2);
  assert.equal(restored[1].missileItem, null);
  assert.equal(applied.powerMode, "scm");
  assert.deepEqual(applied.manualPipsByMode, { scm: { weapons: 2 }, nav: { quantum: 1 } });
});

test("My Loadouts legacy record falls back from manualPips", () => {
  const legacy = {
    name: "Legacy", shipClass: "TEST_Ship", powerMode: "nav", buildMode: "custom",
    manualPips: { quantum: 3 },
    slotsData: [
      { port: "w1", category: "WeaponGun", removed: true, itemClass: "", missileClass: "", missileRemoved: false },
      { port: "m1", category: "MissileLauncher", removed: false, itemClass: "RACK_NEW", missileClass: "", missileRemoved: true }
    ]
  };
  const restored = freshSlots();
  const applied = applySavedLoadoutToSlots(restored, legacy, itemMaps);
  assert.equal(restored[0].removed, true);
  assert.equal(restored[1].missileItem, null);
  assert.deepEqual(applied.manualPipsByMode, { nav: { quantum: 3 } });
});

test("My Loadouts corrupt JSON recovers to empty list", () => {
  const storage = fakeStorage({ [SAVED_LOADOUTS_KEY]: "[broken" });
  assert.deepEqual(loadSavedLoadouts(storage), []);
});

test("Shopping Cart round-trip and corrupt JSON recovery", () => {
  const storage = fakeStorage();
  const cart = [{ id: "TEST_Ship::Item A", name: "Item A", qty: 2, bought: false }];
  saveCart(cart, storage);
  assert.deepEqual(loadCart(storage), cart);
  assert.ok(storage._map.has(CART_STORAGE_KEY));

  const corrupt = fakeStorage({ [CART_STORAGE_KEY]: "}{" });
  assert.deepEqual(loadCart(corrupt), []);
  const nonArray = fakeStorage({ [CART_STORAGE_KEY]: "{\"a\":1}" });
  assert.deepEqual(loadCart(nonArray), []);
});
