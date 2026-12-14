import test from "node:test";
import assert from "node:assert/strict";
import {
  buildItemMaps, autoBuildShip, simulatePower, computeHeadlineStats, computeShoppingRoute, getRackSpec
} from "../js/loadout-engine.js";

const ship = (over = {}) => ({
  name: "Test Ship", className: "TEST_Ship", size: 2, cs: [10, 20, 30],
  power: { MaxSegments: { WeaponGun: 4, FlightController: 4, Radar: 4 } },
  wpnPoolMax: 4, emMult: 1, irMult: 1, lifeEm: 0, qtFuel: 100, loadout: [],
  ...over
});
const slot = (category, item, over = {}) => ({
  category, label: category, size: item?.size || 1, editable: true,
  stockItem: item, item, removed: false, ...over
});
const rule = (over = {}) => ({
  name: "Test", allowedSources: ["shop"], weaponStrategy: "keep_stock",
  shieldStrategy: "keep_stock", qtStrategy: "keep_stock", radarStrategy: "keep_stock",
  powerPriority: ["shields", "weapons", "cooling", "engines", "radar"],
  ...over
});

test("getRackSpec parses MSD-<rackSize><count><missileSize>", () => {
  assert.deepEqual(getRackSpec({ name: "MSD-342 Missile Rack", size: 3 }), { count: 4, mSize: 2 });
  assert.deepEqual(getRackSpec(null), { count: 1, mSize: 1 });
});

test("multi-powerplant 4.x formula: sum(round(gen/n)) + (n-1)*sum(size)", () => {
  const pp1 = { name: "PP One", className: "PP1", type: "PowerPlant", size: 1, pwrGen: 10, emMin: 0, emMax: 0 };
  const pp2 = { name: "PP Two", className: "PP2", type: "PowerPlant", size: 2, pwrGen: 13, emMin: 0, emMax: 0 };
  const sim = simulatePower(ship(), [slot("PowerPlant", pp1), slot("PowerPlant", pp2)], null, rule());
  // round(10/2) + round(13/2) + (2-1)*(1+2) = 5 + 7 + 3
  assert.equal(sim.totalGen, 15);
});

test("multi-shield cap: only first 2 shields draw power/EM/regen, #3+ HP only", () => {
  const mkShield = (n, hp, regen, em) => ({
    name: `Shield ${n}`, className: `SHD${n}`, type: "Shield", size: 1,
    pwrMin: 1, pwrMax: 2, emMin: em, emMax: em, shield: { hp, regen }
  });
  const pp = { name: "PP", className: "PP", type: "PowerPlant", size: 1, pwrGen: 20, emMin: 0, emMax: 0 };
  const s1 = mkShield(1, 100, 10, 5);
  const s2 = mkShield(2, 200, 20, 5);
  const s3 = mkShield(3, 400, 40, 9999);
  const two = [slot("PowerPlant", pp), slot("Shield", s1), slot("Shield", s2)];
  const three = [...two, slot("Shield", s3)];
  const simTwo = simulatePower(ship(), two, null, rule());
  const simThree = simulatePower(ship(), three, null, rule());
  assert.equal(simThree.max.shields, 4); // 2 shields x pwrMax 2; third adds none
  assert.equal(simThree.estEm, simTwo.estEm); // third shield emits no EM
  const stats = computeHeadlineStats(ship(), three, 1, simThree.pips);
  assert.equal(stats.shieldHp, 700); // all three contribute HP
  assert.equal(stats.shieldRegen, 30); // only first two regen
});

test('shieldStrategy "stealth": first 2 Stealth (lowest EM), #3+ max HP', () => {
  const stock = { name: "Stock Shield", className: "SHD_STOCK", type: "Shield", size: 1, buyable: true, itemClass: "Civilian", pwrMin: 1, pwrMax: 1, emMin: 50, emMax: 50, shield: { hp: 100, regen: 5 } };
  const stealthLowEm = { name: "Stealth Low EM", className: "SHD_ST_LOW", type: "Shield", size: 1, buyable: true, itemClass: "Stealth", pwrMin: 1, pwrMax: 1, emMin: 10, emMax: 10, shield: { hp: 150, regen: 5 } };
  const stealthHighHp = { name: "Stealth High HP", className: "SHD_ST_HP", type: "Shield", size: 1, buyable: true, itemClass: "Stealth", pwrMin: 1, pwrMax: 1, emMin: 20, emMax: 20, shield: { hp: 500, regen: 5 } };
  const militaryMaxHp = { name: "Military Max HP", className: "SHD_MIL", type: "Shield", size: 1, buyable: true, itemClass: "Military", pwrMin: 1, pwrMax: 1, emMin: 90, emMax: 90, shield: { hp: 999, regen: 5 } };
  const itemMaps = buildItemMaps([stock, stealthLowEm, stealthHighHp, militaryMaxHp]);
  const node = (port) => ({ type: "Shield.Small", class: "SHD_STOCK", maxSize: 1, editable: true, port });
  const slots = autoBuildShip(
    ship({ loadout: [node("p1"), node("p2"), node("p3")] }),
    itemMaps,
    rule({ shieldStrategy: "stealth" })
  );
  const shields = slots.filter((s) => s.category === "Shield");
  assert.equal(shields[0].item.className, "SHD_ST_LOW");
  assert.equal(shields[1].item.className, "SHD_ST_LOW");
  assert.equal(shields[2].item.className, "SHD_MIL");
});

test("used-based cooling demand and partial-pip cooler IR cap; Aim-Assist interpolation", () => {
  const pp = { name: "PP", className: "PP", type: "PowerPlant", size: 1, pwrGen: 20, emMin: 0, emMax: 0 };
  const cooler = { name: "Cooler", className: "COL", type: "Cooler", size: 1, pwrMin: 1, pwrMax: 4, coolGen: 10, emMin: 0, emMax: 0, irMax: 100 };
  const radar = {
    name: "Radar", className: "RAD", type: "Radar", size: 1, pwrMin: 1, pwrMax: 4, emMin: 0, emMax: 0,
    radar: { AimAssist: { DistanceMinAssignment: 1000, DistanceMaxAssignment: 3000 } }
  };
  const slots = [slot("PowerPlant", pp), slot("Cooler", cooler), slot("Radar", radar)];
  const manualPips = { life: 1, shields: 0, weapons: 0, cooling: 2, cool_0: 2, engines: 1, quantum: 0, radar: 2 };
  const sim = simulatePower(ship(), slots, null, rule(), "scm", manualPips);
  assert.equal(sim.used, 6);
  // demand = used + shields + radar + life + quantum = 6 + 0 + 2 + 1 + 0 (not totalGen 20)
  assert.equal(sim.coolDemand, 9);
  assert.equal(sim.coolGenTotal, 5); // 10 * 2/4 pips
  assert.equal(sim.coolingLoadPct, 180);
  // IR capped by pip fraction 2/4 = 0.5, below load ratio 9/10 = 0.9
  assert.equal(sim.estIr, 50);
  // Aim-Assist: 1000 + (3000-1000) * (2/4)
  assert.equal(sim.aimAssist, 2000);
});

test("preferLowEmWeapon: lowest EM among candidates at >=85% of top DPS", () => {
  const mkGun = (name, cls, dps, em) => ({
    name, className: cls, type: "WeaponGun", size: 3, buyable: true, pwrMax: 1, emMin: em, emMax: em,
    weapon: { sustainedDps: dps, burstDps: dps, alpha: 10, speed: 1000, dmgEnergy: 10, dmgPhysical: 0 }
  });
  const stock = mkGun("Stock Gun", "GUN_STOCK", 500, 300);
  const topDps = mkGun("Top DPS Gun", "GUN_TOP", 1000, 500);
  const lowEm = mkGun("Low EM Gun", "GUN_LOWEM", 900, 100); // 90% of top, qualifies
  const tooWeak = mkGun("Too Weak Gun", "GUN_WEAK", 800, 10); // 80% of top, excluded
  const itemMaps = buildItemMaps([stock, topDps, lowEm, tooWeak]);
  const slots = autoBuildShip(
    ship({ loadout: [{ type: "WeaponGun.Gun", class: "GUN_STOCK", maxSize: 3, editable: true, control: "pilot", port: "w1" }] }),
    itemMaps,
    rule({ weaponStrategy: "all_energy", preferLowEmWeapon: true })
  );
  assert.equal(slots[0].item.className, "GUN_LOWEM");
});

test("removed missile (missileItem: null) contributes 0 count and 0 damage", () => {
  const rack = { name: "MSD-342 Missile Rack", className: "RACK", type: "MissileLauncher", size: 3 };
  const missile = { name: "Test Missile", className: "MSL", type: "Missile", size: 2, missile: { damage: 100 } };
  const removed = slot("MissileLauncher", rack, { missileItem: null, stockMissile: missile, missileCount: 4, missileSize: 2 });
  const stats = computeHeadlineStats(ship(), [removed]);
  assert.equal(stats.missileTotalCount, 0);
  assert.equal(stats.missileDmg, 0);
  const loaded = slot("MissileLauncher", rack, { missileItem: missile, stockMissile: missile, missileCount: 4, missileSize: 2 });
  const loadedStats = computeHeadlineStats(ship(), [loaded]);
  assert.equal(loadedStats.missileTotalCount, 4);
  assert.equal(loadedStats.missileDmg, 400);
});

test('computeShoppingRoute "fewest_stops" consolidates to one hub over cheaper split', () => {
  const stockA = { name: "Stock A", className: "A_STOCK", type: "Shield", size: 1 };
  const stockB = { name: "Stock B", className: "B_STOCK", type: "Cooler", size: 1 };
  const itemA = {
    name: "Item A", className: "A_NEW", type: "Shield", size: 1, buyable: true,
    shops: [
      { shop: "Alpha Shop", hub: "Alpha Station", location: "Stanton", price: 100 },
      { shop: "Beta Shop", hub: "Beta Station", location: "Stanton", price: 500 }
    ]
  };
  const itemB = {
    name: "Item B", className: "B_NEW", type: "Cooler", size: 1, buyable: true,
    shops: [
      { shop: "Beta Shop", hub: "Beta Station", location: "Stanton", price: 500 },
      { shop: "Gamma Shop", hub: "Gamma Station", location: "Stanton", price: 100 }
    ]
  };
  const slots = [
    slot("Shield", itemA, { stockItem: stockA }),
    slot("Cooler", itemB, { stockItem: stockB })
  ];
  const route = computeShoppingRoute(slots, "fewest_stops");
  assert.deepEqual(route.hubs, ["Beta Station"]);
  assert.equal(route.lines.length, 2);
  assert.equal(route.totalCost, 1000);
});
