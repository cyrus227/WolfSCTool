import test from "node:test";
import assert from "node:assert/strict";
import { buildItemMaps, extractShipSlots } from "../js/loadout-engine.js";
import { loadRules } from "../js/loadout-rules.js";
import {
  buildCompareChoices,
  resolveCompareCandidate,
  computeMetricDiffs,
  computeSlotDiffs,
  createCompareModalController
} from "../js/loadout-compare.js";

function makeFixture() {
  const items = [
    {
      className: "wpn_laser_s3", name: "CF-337 Panther Repeater", type: "WeaponGun", size: 3,
      grade: 1, itemClass: "Military", buyable: true, bestPrice: 12000,
      shops: [{ hub: "New Babbage", shop: "CenterMass", location: "Stanton", price: 12000 }],
      pwrMin: 1, pwrMax: 3, emMin: 200, emMax: 600,
      weapon: { type: "Laser Repeater", burstDps: 400, sustainedDps: 300, alpha: 60, rpm: 400, ammo: 20, speed: 1800, range: 2000, capLoad: 1, dmgType: "Energy" }
    },
    {
      className: "wpn_bal_s3", name: "Mantis GT-220", type: "WeaponGun", size: 3,
      grade: 1, itemClass: "Military", buyable: true, bestPrice: 15000,
      shops: [{ hub: "New Babbage", shop: "CenterMass", location: "Stanton", price: 15000 }],
      pwrMin: 1, pwrMax: 1, emMin: 80, emMax: 180,
      weapon: { type: "Ballistic Gatling", burstDps: 650, sustainedDps: 520, alpha: 45, rpm: 850, ammo: 0, speed: 1600, range: 1800, capLoad: 0, dmgType: "Ballistic" }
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

  const shipA = {
    className: "TEST_Fighter_A",
    name: "Test Fighter A",
    size: 2,
    qtFuel: 1200,
    emMult: 1,
    irMult: 1,
    lifeEm: 50,
    wpnPoolMax: 6,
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

  const shipB = {
    ...shipA,
    className: "TEST_Fighter_B",
    name: "Test Fighter B",
    cs: [1400, 900, 2200]
  };

  const itemMaps = buildItemMaps(items);
  const rules = loadRules({ getItem: () => null, setItem: () => {} });
  return { items, itemMaps, shipA, shipB, rules };
}

test("buildCompareChoices lists current, stock, rule presets, and saved loadouts", () => {
  const { shipA, rules } = makeFixture();
  const choices = buildCompareChoices({
    ship: shipA,
    rules,
    savedLoadouts: [{ id: "lo_1", name: "PvP 測試", shipClass: "TEST_Fighter_B", shipName: "Test Fighter B" }]
  });
  assert.equal(choices[0].id, "current");
  assert.equal(choices[1].id, "stock");
  assert.ok(choices.some((c) => c.id === "rule:pve"));
  assert.ok(choices.some((c) => c.id === "saved:lo_1"));
});

test("computeMetricDiffs scores higher-is-better and lower-is-better metrics accurately", () => {
  const { itemMaps, shipA, rules } = makeFixture();
  const curSlots = extractShipSlots(shipA, itemMaps);
  // Upgrade weapon to higher-DPS lower-EM ballistic and shield to FR-66
  curSlots[0].item = itemMaps.byClass.get("wpn_bal_s3");
  curSlots[1].item = itemMaps.byClass.get("shd_up_s1");

  const opts = {
    ship: shipA,
    slots: curSlots,
    ships: [shipA],
    itemMaps,
    rules,
    activeRule: rules[0],
    savedLoadouts: [],
    powerMode: "scm"
  };

  const stockSnap = resolveCompareCandidate("stock", opts);
  const curSnap = resolveCompareCandidate("current", opts);
  assert.ok(stockSnap && curSnap);

  const diffs = computeMetricDiffs(stockSnap, curSnap);
  const byKey = Object.fromEntries(diffs.map((d) => [d.key, d]));

  // Sustained DPS increased -> right is better
  assert.equal(byKey.sustainedDps.better, "right");
  assert.ok(byKey.sustainedDps.delta > 0);
  // Shield HP increased -> right is better
  assert.equal(byKey.shieldHp.better, "right");
  assert.equal(byKey.shieldHp.delta, 1800);
  // EM decreased -> lower is better -> right is better
  assert.equal(byKey.estEm.better, "right");
  assert.ok(byKey.estEm.delta < 0);
  // Cost increased (stock=0, upgraded>0) -> lower is better -> left is better
  assert.equal(byKey.totalCost.better, "left");
  assert.ok(byKey.totalCost.delta > 0);
});

test("computeSlotDiffs detects same-ship slot diffs and marks cross-ship comparisons", () => {
  const { itemMaps, shipA, shipB, rules } = makeFixture();
  const curSlots = extractShipSlots(shipA, itemMaps);
  curSlots[1].item = itemMaps.byClass.get("shd_up_s1");

  const savedRec = {
    id: "lo_b",
    name: "Ship B Build",
    shipClass: shipB.className,
    shipName: shipB.name,
    ruleId: "pve",
    slotsData: []
  };

  const opts = {
    ship: shipA,
    slots: curSlots,
    ships: [shipA, shipB],
    itemMaps,
    rules,
    activeRule: rules[0],
    savedLoadouts: [savedRec],
    powerMode: "scm"
  };

  const stockA = resolveCompareCandidate("stock", opts);
  const curA = resolveCompareCandidate("current", opts);
  const rulePve = resolveCompareCandidate("rule:pve", opts);
  const savedB = resolveCompareCandidate("saved:lo_b", opts);

  assert.ok(rulePve);
  assert.equal(rulePve.slots.find((s) => s.category === "Shield").item.className, "shd_up_s1");

  const sameDiff = computeSlotDiffs(stockA, curA);
  assert.equal(sameDiff.sameShip, true);
  assert.equal(sameDiff.diffCount, 1);
  assert.equal(sameDiff.rows.find((r) => r.changed).category, "Shield");

  const crossDiff = computeSlotDiffs(curA, savedB);
  assert.equal(crossDiff.sameShip, false);
  assert.equal(crossDiff.rows.length, 0);
});

test("createCompareModalController exports expected controller surface", () => {
  const ctrl = createCompareModalController({
    state: { ship: null, rules: [], savedLoadouts: [] },
    $: () => null,
    getActiveRule: () => null,
    showToast: () => {}
  });
  assert.equal(typeof ctrl.openCompareModal, "function");
  assert.equal(typeof ctrl.renderCompareModal, "function");
  assert.equal(typeof ctrl.bindEvents, "function");
});
