import test from "node:test";
import assert from "node:assert/strict";
import { ERKUL_BM_VERSION, buildErkulExportPayload, buildErkulBookmarkletHref } from "../js/erkul-export.js";

const ship = { name: "Test Ship", className: "TEST_Ship", size: 2, cs: [10, 20, 30], power: { MaxSegments: {} }, wpnPoolMax: 4, emMult: 1, irMult: 1, lifeEm: 0, qtFuel: 0 };
const rule = { name: "Test", allowedSources: ["shop"], powerPriority: ["shields", "weapons", "cooling", "engines", "radar"] };
const gun = (name, cls) => ({
  name, className: cls, type: "WeaponGun", size: 3, pwrMax: 1, emMin: 0, emMax: 0,
  weapon: { sustainedDps: 100, burstDps: 100, alpha: 10, speed: 1000, dmgEnergy: 10, dmgPhysical: 0 }
});
const weaponSlot = (n, stock, item) => ({
  category: "WeaponGun", label: `主武器 #${n}`, size: 3, control: "pilot",
  stockItem: stock, item, removed: false
});
const payloadFor = (slots) => buildErkulExportPayload({
  ship, slots, itemMaps: null, rule, powerMode: "scm", manualPips: null
});

test("bookmarklet href is a parseable javascript: URI (no // truncation)", () => {
  const href = buildErkulBookmarkletHref();
  assert.ok(href.startsWith("javascript:"));
  assert.equal(ERKUL_BM_VERSION, 5);
  assert.ok(href.includes("BM_VER = 5"));
  // Parsing the whole body proves no single-line comment swallowed the rest.
  assert.doesNotThrow(() => new Function(href.slice("javascript:".length)));
});

test("uniform (cat, size) changes collapse into one bulk entry with stocks", () => {
  const target = gun("Target Gun", "GUN_TARGET");
  const slots = [
    weaponSlot(1, gun("Stock Gun A", "GUN_A"), target),
    weaponSlot(2, gun("Stock Gun B", "GUN_B"), target),
    weaponSlot(3, gun("Stock Gun A", "GUN_A"), target)
  ];
  const payload = payloadFor(slots);
  assert.equal(payload.bmVersion, 5);
  assert.equal(payload.changes.length, 1);
  const [change] = payload.changes;
  assert.equal(change.bulk, true);
  assert.equal(change.cat, "WeaponGun");
  assert.equal(change.count, 3);
  assert.equal(change.target, "Target Gun");
  assert.deepEqual(change.stocks, ["Stock Gun A", "Stock Gun B"]);
});

test("mixed-target (cat, size) changes stay individual", () => {
  const slots = [
    weaponSlot(1, gun("Stock Gun", "GUN_STOCK"), gun("Target One", "GUN_ONE")),
    weaponSlot(2, gun("Stock Gun", "GUN_STOCK"), gun("Target Two", "GUN_TWO"))
  ];
  const payload = payloadFor(slots);
  assert.equal(payload.changes.length, 2);
  assert.ok(payload.changes.every((c) => c.bulk === false));
  assert.deepEqual(payload.changes.map((c) => c.target), ["Target One", "Target Two"]);
});

test("removed missiles emit a removed Missile change with empty target", () => {
  const rack = { name: "MSD-342 Missile Rack", className: "RACK", type: "MissileLauncher", size: 3 };
  const stockMissile = { name: "Stock Missile", className: "MSL_STOCK", type: "Missile", size: 2, missile: { damage: 100 } };
  const slots = [{
    category: "MissileLauncher", label: "飛彈架 #1", size: 3,
    stockItem: rack, item: rack, removed: false,
    stockMissile, missileItem: null, missileCount: 4, missileSize: 2
  }];
  const payload = payloadFor(slots);
  assert.equal(payload.changes.length, 1);
  assert.deepEqual(
    { cat: payload.changes[0].cat, removed: payload.changes[0].removed, target: payload.changes[0].target },
    { cat: "Missile", removed: true, target: "" }
  );
});

test("no ship returns null payload", () => {
  assert.equal(buildErkulExportPayload({ ship: null, slots: [], itemMaps: null, rule, powerMode: "scm", manualPips: null }), null);
});
