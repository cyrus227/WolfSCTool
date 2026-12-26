import { test} from "node:test";
import assert from "node:assert/strict";
import * as fmt from "../js/loadout-format.js";
import {
fmtNum, formatIsoToLocal, escapeAttr, GRADED_CATEGORIES, gradeLetter, gradeBadgeHtml,
sourceIconHtml, craftWrenchHtml, craftWrenchSlotHtml, missileSeekerIconHtml,
weaponDmgIconHtml, cstoneMiniHtml, lootVerseMiniHtml, renderExpandedBadgesHtml,
chargeUpBadgeHtml, renderCompCellHtml, summarizeRule, formatSlotStats,
SLOT_GROUP_META, getSlotSortRank, controlBadgeHtml, buildCartPendingText,
getRackSpecLocal, getSwapStatColumns, getWeaponSwapGroup, getWeaponDmgCategory
} from "../js/loadout-format.js";

test("export surface is exactly the 26 moved helpers", () => {
assert.deepEqual(Object.keys(fmt).sort(), [
"GRADED_CATEGORIES", "SLOT_GROUP_META", "buildCartPendingText", "chargeUpBadgeHtml",
"controlBadgeHtml", "craftWrenchHtml", "craftWrenchSlotHtml", "cstoneMiniHtml",
"escapeAttr", "fmtNum", "formatIsoToLocal", "formatSlotStats", "getRackSpecLocal",
"getSlotSortRank", "getSwapStatColumns", "getWeaponDmgCategory", "getWeaponSwapGroup",
"gradeBadgeHtml", "gradeLetter", "lootVerseMiniHtml", "missileSeekerIconHtml",
"renderCompCellHtml", "renderExpandedBadgesHtml", "sourceIconHtml", "summarizeRule",
"weaponDmgIconHtml"
]);
});

test("fmtNum groups thousands and coerces empty values to 0", () => {
assert.equal(fmtNum(1234567), "1,234,567");
assert.equal(fmtNum(0), "0");
assert.equal(fmtNum(null), "0");
assert.equal(fmtNum(undefined), "0");
assert.equal(fmtNum(-1234.5), "-1,234.5");
});

test("formatIsoToLocal formats local time and handles empty/invalid input", () => {
assert.equal(formatIsoToLocal(null), "--");
assert.equal(formatIsoToLocal(""), "--");
assert.equal(formatIsoToLocal("not-a-date"), "not-a-date");
const iso = new Date(2026, 0, 5, 9, 7).toISOString();
assert.equal(formatIsoToLocal(iso), "2026-01-05 09:07");
});

test("escapeAttr escapes &, quote and angle brackets only", () => {
assert.equal(escapeAttr(`a&"<b>'c`), "a&amp;&quot;&lt;b&gt;'c");
assert.equal(escapeAttr(null), "");
assert.equal(escapeAttr(0), "");
});

test("grades: GRADED_CATEGORIES, gradeLetter, gradeBadgeHtml", () => {
assert.equal(GRADED_CATEGORIES.size, 5);
for (const c of ["Shield", "PowerPlant", "Cooler", "QuantumDrive", "Radar"]) {
assert.ok(GRADED_CATEGORIES.has(c), c);
}
assert.ok(!GRADED_CATEGORIES.has("WeaponGun"));
assert.equal(gradeLetter(1), "A");
assert.equal(gradeLetter(2), "B");
assert.equal(gradeLetter(3), "C");
assert.equal(gradeLetter(4), "D");
assert.equal(gradeLetter("2"), "B");
assert.equal(gradeLetter(0), "");
assert.equal(gradeLetter(5), "");
assert.equal(gradeLetter(null), "");
assert.equal(gradeBadgeHtml(1), `<span class="grade-badge grade-a" title="Grade A">A</span>`);
assert.equal(gradeBadgeHtml(9), "");
});

test("sourceIconHtml: spacer / shop / loot branches", () => {
const spacer = `<span class="src-icon-spacer" aria-hidden="true"></span>`;
assert.equal(sourceIconHtml(null), spacer);
const shop = sourceIconHtml({ buyable: true});
assert.match(shop, /src-icon src-icon-shop/);
assert.match(shop, /title="遊戲內商店可購"/);
assert.match(shop, /<svg\b/);
// Craftable-only item with no known drop pool is not lootable.
assert.equal(sourceIconHtml({ name: "ZZZ Unknown Widget", craftable: true}), spacer);
const loot = sourceIconHtml({ name: "FR-66"});
assert.match(loot, /src-icon src-icon-loot/);
assert.match(loot, /<svg\b/);
assert.match(loot, /非商店／掉落取得：/);
});

test("craft wrench helpers", () => {
assert.equal(craftWrenchHtml(null), "");
assert.equal(craftWrenchHtml({ craftable: false}), "");
const linked = craftWrenchHtml({ craftable: true, fyBpSlug: "fr-66"});
assert.match(linked, /href="https:\/\/fleetyards\.net\/catalogue\/blueprints\/fr-66\/"/);
assert.match(linked, /<svg\b/);
const searched = craftWrenchHtml({ craftable: true, name: "Foo Bar"});
assert.match(searched, /blueprints\/\?q=Foo%20Bar/);
assert.equal(craftWrenchSlotHtml({ craftable: false}), `<span class="src-icon-spacer" aria-hidden="true"></span>`);
assert.match(craftWrenchSlotHtml({ craftable: true, fyBpSlug: "x"}), /craft-wrench/);
});

test("missileSeekerIconHtml by signal type", () => {
const m = (signal) => ({ type: "Missile", missile: { signal}});
assert.match(missileSeekerIconHtml(m("EM")), /msl-sig-em/);
assert.match(missileSeekerIconHtml(m("Electromagnetic")), /msl-sig-em/);
assert.match(missileSeekerIconHtml(m("IR")), /msl-sig-ir/);
assert.match(missileSeekerIconHtml(m("Infrared")), /msl-sig-ir/);
assert.match(missileSeekerIconHtml(m("CS")), /msl-sig-cs/);
assert.match(missileSeekerIconHtml(m("CrossSection")), /msl-sig-cs/);
assert.equal(missileSeekerIconHtml(m("unknown")), "");
assert.equal(missileSeekerIconHtml({ type: "WeaponGun", missile: { signal: "EM"}}), "");
assert.equal(missileSeekerIconHtml(null), "");
assert.equal(missileSeekerIconHtml({ type: "Missile"}), "");
});

test("weaponDmgIconHtml by dominant damage type", () => {
const w = (weapon) => ({ type: "WeaponGun", weapon});
assert.match(weaponDmgIconHtml(w({ dmgEnergy: 10})), /wpn-dmg-energy/);
assert.match(weaponDmgIconHtml(w({ dmgPhysical: 10, dmgEnergy: 10})), /wpn-dmg-ballistic/);
assert.match(weaponDmgIconHtml(w({ dmgDistort: 10, dmgEnergy: 10, dmgPhysical: 10})), /wpn-dmg-distortion/);
assert.equal(weaponDmgIconHtml(w({})), "");
assert.equal(weaponDmgIconHtml({ type: "Shield", weapon: { dmgEnergy: 10}}), "");
assert.equal(weaponDmgIconHtml(null), "");
});

test("external mini links: cstone and loot verse", () => {
assert.match(cstoneMiniHtml({ uuid: "abc-123"}), /finder\.cstone\.space\/Search\/abc-123/);
assert.match(cstoneMiniHtml({ bpUuid: "bp-9"}), /Search\/bp-9/);
assert.equal(cstoneMiniHtml({}), "");
assert.equal(cstoneMiniHtml(null), "");
assert.match(lootVerseMiniHtml({ className: "SHLD_FR66"}), /loot-verse\.com\/#item-shld_fr66/);
assert.equal(lootVerseMiniHtml({}), "");
assert.equal(lootVerseMiniHtml(null), "");
});

test("renderExpandedBadgesHtml and chargeUpBadgeHtml", () => {
assert.match(renderExpandedBadgesHtml({ buyable: true}), /src-badge src-shop[^>]*>商店可購</);
assert.match(renderExpandedBadgesHtml(null), /src-badge src-muted[^>]*>原廠</);
assert.match(chargeUpBadgeHtml({ weapon: { chargeUp: true}}), /charge-pill[^>]*>蓄力</);
assert.equal(chargeUpBadgeHtml({ weapon: {}}), "");
assert.equal(chargeUpBadgeHtml(null), "");
});

test("renderCompCellHtml: graded cell, options and XSS escaping", () => {
assert.equal(renderCompCellHtml(null, 2), `<span class="meta-sub">--</span>`);
const shield = { name: "FR-66", type: "Shield", size: 2, grade: 1, itemClass: "Military", buyable: true};
const html = renderCompCellHtml(shield, 2);
assert.match(html, /grade-badge grade-a/);
assert.match(html, /src-icon-shop/);
assert.match(html, /<strong>FR-66<\/strong>/);
assert.match(html, /S2 · Military/);

assert.doesNotMatch(renderCompCellHtml(shield, 2, { showGrade: false}), /grade-badge/);
assert.doesNotMatch(renderCompCellHtml(shield, 2, { showIcons: false}), /comp-icons/);
// Category override to a non-graded category hides the grade badge.
assert.doesNotMatch(renderCompCellHtml(shield, 2, { category: "WeaponGun"}), /grade-badge/);
// Explicit size wins over item.size.
assert.match(renderCompCellHtml(shield, 3), /S3 · Military/);

const evil = { name: `<script>"x"</script>`, type: "Shield", size: 1, grade: 2, itemClass: "<b>Civilian</b>"};
const safe = renderCompCellHtml(evil, 1);
assert.doesNotMatch(safe, /<script>/);
assert.match(safe, /&lt;script&gt;&quot;x&quot;&lt;\/script&gt;/);
assert.match(safe, /&lt;b&gt;Civilian&lt;\/b&gt;/);

const withExt = renderCompCellHtml({...shield, uuid: "u1", className: "FR66"}, 2, { showCstone: true});
assert.match(withExt, /comp-ext-links/);
assert.match(withExt, /finder\.cstone\.space/);
assert.match(withExt, /loot-verse\.com/);
assert.doesNotMatch(renderCompCellHtml(shield, 2), /comp-ext-links/);

// WeaponGun sub-line falls back to itemType when itemClass is absent.
const gun = { name: "CF-337", type: "WeaponGun", size: 3, itemType: "Repeater", weapon: { dmgEnergy: 5}};
const gunHtml = renderCompCellHtml(gun, 3);
assert.match(gunHtml, /S3 · Repeater/);
assert.match(gunHtml, /wpn-dmg-energy/);
assert.doesNotMatch(gunHtml, /grade-badge/);
});

test("summarizeRule composes flags and power priority", () => {
const rule = {
name: "PvE", allowedSources: ["shop"], weaponTypePref: "any",
largestMissileRack: true, emMissilesS1S3: false, keepStockPP: false,
removeRedundantCooler: false, stealthDualMode: false,
routeStrategy: "fewest_stops", lifeSupportPips: 2,
powerPriority: ["shields", "weapons"]
};
assert.equal(
summarizeRule(rule),
"目前規則【PvE】：商店可購 · 最大飛彈架 · 最少跑點優先 ｜ 電力優先序：維生(2) → 護盾 → 武器"
);
const stealth = {
name: "隱匿", allowedSources: ["shop", "craftable"], weaponTypePref: "cannon",
emMissilesS1S3: true, keepStockPP: true, removeRedundantCooler: true,
stealthDualMode: true, routeStrategy: "cheapest", powerPriority: ["cooling"]
};
assert.equal(
summarizeRule(stealth),
"目前規則【隱匿】：商店可購+可製作 · 僅 Cannon · S1-S3 EM 飛彈 · 發電夠用留原廠 · 單冷卻足夠拆第2顆 · 雙模式隱匿 · 最低總價優先 ｜ 電力優先序：維生(1) → 冷卻"
);
});

const energyGun = {
name: "Energy Gun", type: "WeaponGun",
weapon: { burstDps: 1000, sustainedDps: 999, alpha: 50, speed: 1500, dmgEnergy: 50, capAmmo: 20, capRegen: 10, capCooldown: 1, rpm: 600}
};

test("formatSlotStats: removed / empty / unknown category", () => {
assert.equal(formatSlotStats({ removed: true, item: energyGun}), "已移除（省電／減重）");
assert.equal(formatSlotStats({ category: "Shield", item: null}), "--");
assert.equal(formatSlotStats({ category: "Turret", item: { name: "T"}}), "--");
});

test("formatSlotStats: ballistic weapon has no capacitor bar", () => {
const slot = { category: "WeaponGun", item: { weapon: { burstDps: 800, sustainedDps: 500.4, alpha: 100, speed: 1400, dmgPhysical: 100}}};
assert.equal(formatSlotStats(slot), "500 / 800 DPS · Alpha 100 · 1,400 m/s");
});

test("formatSlotStats: energy weapon capacitor bar at full / partial / 0 pips", () => {
const slot = { category: "WeaponGun", item: energyGun};
const full = formatSlotStats(slot, { wpnEfficiency: 1});
assert.match(full, /^204 \/ 1,000 DPS · Alpha 50 · 1,500 m\/s/);
assert.match(full, /wpn-eff-fill is-high" style="width:100%;"/);
assert.match(full, /100% efficiency/);
assert.match(full, /1\.9s fire · 3s recharge · 20 ammo/);

const partial = formatSlotStats(slot, { wpnEfficiency: 0.4});
assert.match(partial, /^108 \/ 1,000 DPS/);
assert.match(partial, /wpn-eff-fill is-low" style="width:40%;"/);
assert.match(partial, /40% efficiency/);
assert.match(partial, /0\.7s fire · 3s recharge · 8 ammo/);

const off = formatSlotStats(slot, { wpnEfficiency: 0});
assert.match(off, /^0 \/ 1,000 DPS/);
assert.match(off, /width:0%;/);
assert.match(off, /武器已斷電（0 格）/);

// Default options = full efficiency.
assert.match(formatSlotStats(slot), /100% efficiency/);
});

test("formatSlotStats: missile launcher, shield, power plant, cooler, radar", () => {
assert.equal(formatSlotStats({ category: "MissileLauncher", item: { name: "Rack"}, missileCount: 4, missileSize: 2}), "可掛載 4× S2 飛彈");
assert.equal(formatSlotStats({ category: "MissileLauncher", item: { name: "Rack"}}), "可掛載 1× S1 飛彈");
assert.equal(
formatSlotStats({ category: "Shield", item: { shield: { hp: 12345.6, regen: 678.4}, pwrMin: 1, pwrMax: 3}}),
"12,346 HP · 678/s · 電力 1-3p"
);
assert.equal(formatSlotStats({ category: "PowerPlant", item: { pwrGen: 20, emMax: 1234}}), "產電 20p · EM 1,234");
assert.equal(
formatSlotStats({ category: "Cooler", item: { coolGen: 5000, pwrMin: 1, pwrMax: 2, emMin: 321}}),
"5000 cool/s · 電力 1-2p · EM 321"
);
assert.equal(
formatSlotStats({ category: "Radar", item: { pwrMin: 1, pwrMax: 2, emMin: 111, radar: { AimAssist: { DistanceMinAssignment: 500, DistanceMaxAssignment: 2500}}}}),
"電力 1-2p · Aim 500-2,500m · EM 111"
);
});

test("formatSlotStats: quantum drive with and without ship fuel", () => {
const slot = { category: "QuantumDrive", item: { quantum: { speed: 200000000, fuelCons: 10, spool: 5}, pwrMin: 1, pwrMax: 3, emMax: 1234}};
assert.equal(
formatSlotStats(slot, { ship: { qtFuel: 100}}),
"200.0 Mm/s · 航程 10.0 Gm · 油耗 10 · 效率 20.0 · Spool 5s · 電力 1-3p · EM 1,234"
);
assert.match(formatSlotStats(slot), /航程 -- ·/);
assert.match(formatSlotStats(slot, { ship: null}), /200\.0 Mm\/s/);
});

test("getSlotSortRank and SLOT_GROUP_META", () => {
assert.equal(SLOT_GROUP_META.WeaponGun.order, 1);
assert.equal(SLOT_GROUP_META.Radar.group, "core");
assert.deepEqual(getSlotSortRank({ category: "WeaponGun", control: "pilot"}),
{ group: "weapons", groupLabel: "武器系統", order: 1, ctrlOrder: 0});
assert.equal(getSlotSortRank({ category: "WeaponGun", control: "remote"}).ctrlOrder, 1);
assert.equal(getSlotSortRank({ category: "WeaponGun", control: "manned"}).ctrlOrder, 2);
assert.equal(getSlotSortRank({ category: "WeaponGun", control: "turret"}).ctrlOrder, 2);
assert.equal(getSlotSortRank({ category: "WeaponGun", control: "pdc"}).ctrlOrder, 3);
assert.equal(getSlotSortRank({ category: "WeaponGun"}).ctrlOrder, 0);
assert.equal(getSlotSortRank({ category: "Shield", control: "pdc"}).ctrlOrder, 0);
assert.deepEqual(getSlotSortRank({ category: "Nope"}),
{ group: "other", groupLabel: "其他系統", order: 99, ctrlOrder: 0});
});

test("controlBadgeHtml per control type", () => {
assert.match(controlBadgeHtml({ category: "WeaponGun", control: "pdc"}), /ctrl-pdc[^>]*>PDC</);
assert.match(controlBadgeHtml({ category: "WeaponGun", control: "manned"}), /ctrl-manned[^>]*>Manned</);
assert.match(controlBadgeHtml({ category: "WeaponGun", control: "turret"}), /ctrl-manned/);
assert.match(controlBadgeHtml({ category: "WeaponGun", control: "remote"}), /ctrl-remote[^>]*>Remote</);
assert.match(controlBadgeHtml({ category: "WeaponGun", control: "pilot"}), /ctrl-pilot[^>]*>Pilot</);
assert.match(controlBadgeHtml({ category: "WeaponGun"}), /ctrl-pilot/);
assert.equal(controlBadgeHtml({ category: "Shield", control: "pdc"}), "");
});

test("buildCartPendingText: empty, all installed, mixed hub grouping", () => {
assert.equal(buildCartPendingText(), "購物車內沒有待處理項目。");
assert.equal(buildCartPendingText([]), "購物車內沒有待處理項目。");
assert.equal(buildCartPendingText([{ installed: true, name: "Done"}]), "購物車內沒有待處理項目。");
const cart = [
{ shipName: "Cutlass", name: "FR-66", qty: 2, unitPrice: 1000, shop: "Shop A", hub: "Hub A", bought: true},
{ shipName: "Cutlass", name: "VK-00", qty: 1, unitPrice: 500, shop: "Shop A", hub: "Hub A"},
{ shipName: "Arrow", name: "Loot Gun", qty: 1, isLoot: true, sourceLabel: "QV 掉落"},
{ shipName: "Arrow", name: "NoHub Item", qty: 3, unitPrice: 100, shop: "Shop B"},
{ shipName: "Arrow", name: "Installed", qty: 1, installed: true}
];
assert.equal(buildCartPendingText(cart), [
"## WolfSCTool 待採購／待安裝清單",
"",
"### Hub A",
"- [已買/待裝] [Cutlass] 2× `FR-66` — Shop A：2,000 aUEC",
"- [待買] [Cutlass] 1× `VK-00` — Shop A：500 aUEC",
"",
"### 非商店／掉落取得",
"- [待買] [Arrow] 1× `Loot Gun` (QV 掉落)",
"",
"### 其他",
"- [待買] [Arrow] 3× `NoHub Item` — Shop B：300 aUEC"
].join("\n"));
});

test("getRackSpecLocal: MSD parsing and non-MSD fallback preserved", () => {
assert.deepEqual(getRackSpecLocal({ name: "MSD-342 Missile Rack"}), { count: 4, mSize: 2});
assert.deepEqual(getRackSpecLocal({ name: "Custom Rack", rack: { Count: 3, Size: 2}}), { count: 3, mSize: 2});
assert.deepEqual(getRackSpecLocal({ name: "Custom Rack"}), { count: 0, mSize: 0});
assert.deepEqual(getRackSpecLocal(null), { count: 0, mSize: 0});
// MSD-named without digits falls through to engine fallback (size - 1).
assert.deepEqual(getRackSpecLocal({ name: "MSD-X Rack", size: 4}), { count: 1, mSize: 3});
});

test("getWeaponSwapGroup classification and precedence", () => {
assert.equal(getWeaponSwapGroup({ weapon: { chargeUp: true}, name: "X Cannon"}).key, "charged");
assert.equal(getWeaponSwapGroup({ name: "Sledge Mass Driver"}).key, "charged");
assert.equal(getWeaponSwapGroup({ itemType: "Tachyon Cannon"}).key, "charged");
assert.equal(getWeaponSwapGroup({ itemType: "Scattergun"}).key, "scatter");
assert.equal(getWeaponSwapGroup({ itemType: "Laser Cannon"}).key, "cannon");
assert.equal(getWeaponSwapGroup({ itemType: "Laser Repeater"}).key, "rapid");
assert.equal(getWeaponSwapGroup({ name: "Mantis GT-220 Gatling"}).key, "rapid");
assert.equal(getWeaponSwapGroup({ itemType: "Beam"}).key, "other");
assert.equal(getWeaponSwapGroup(null).key, "other");
assert.equal(getWeaponSwapGroup({ itemType: "Laser Cannon"}).order, 1);
assert.equal(getWeaponSwapGroup({ itemType: "Scattergun"}).order, 4);
});

test("getWeaponDmgCategory classification", () => {
assert.equal(getWeaponDmgCategory({ weapon: { dmgEnergy: 5}}), "energy");
assert.equal(getWeaponDmgCategory({ weapon: { dmgPhysical: 5, dmgEnergy: 5}}), "ballistic");
assert.equal(getWeaponDmgCategory({ weapon: { dmgDistort: 5, dmgPhysical: 5}}), "distortion");
assert.equal(getWeaponDmgCategory({ weapon: {}}), "other");
assert.equal(getWeaponDmgCategory(null), "other");
});

test("getSwapStatColumns: WeaponGun sustained-before-burst plus EM column", () => {
const { cols, defaultSort} = getSwapStatColumns("WeaponGun");
assert.deepEqual(cols.map((c) => c.key), ["sust", "burst", "alpha", "speed", "range", "emMax"]);
assert.deepEqual(defaultSort, { key: "sust", dir: "desc"});
const gun = { weapon: { sustainedDps: 1234.6, burstDps: 2000, alpha: 50, speed: 1500, range: 3000}, emMin: 777};
assert.equal(cols[0].val(gun), 1234.6);
assert.equal(cols[0].fmt(gun), "1,235");
assert.equal(cols[1].fmt(gun), "2,000");
const em = cols.find((c) => c.key === "emMax");
assert.equal(em.label, "EM");
assert.equal(em.defaultDir, "asc");
assert.equal(em.val(gun), 777); // emMin fallback
assert.equal(em.val({ emMax: 999, emMin: 777}), 999);
});

test("getSwapStatColumns: component categories and defaults", () => {
assert.deepEqual(getSwapStatColumns("Shield").cols.map((c) => c.key), ["hp", "regen", "pwrMin", "pwrMax", "emMax"]);
assert.deepEqual(getSwapStatColumns("Shield").defaultSort, { key: "hp", dir: "desc"});
assert.deepEqual(getSwapStatColumns("PowerPlant").cols.map((c) => c.key), ["pwrGen", "emMax"]);
assert.deepEqual(getSwapStatColumns("Cooler").cols.map((c) => c.key), ["coolGen", "pwrMin", "pwrMax", "emMin"]);
assert.deepEqual(getSwapStatColumns("Cooler").defaultSort, { key: "pwrMax", dir: "asc"});
assert.deepEqual(getSwapStatColumns("Radar").cols.map((c) => c.key), ["pwrMin", "pwrMax", "aimMax", "emMin"]);
const missile = getSwapStatColumns("Missile");
assert.deepEqual(missile.cols.map((c) => c.key), ["signal", "dmg", "lock"]);
assert.equal(missile.cols[0].isText, true);
assert.equal(missile.cols[0].fmt({ missile: { signal: "EM"}}), "EM");
assert.equal(missile.cols[2].val({}), 999);
const launcher = getSwapStatColumns("MissileLauncher");
assert.deepEqual(launcher.cols.map((c) => c.key), ["mCount", "mSize"]);
assert.equal(launcher.cols[0].val({ name: "MSD-342"}), 4);
assert.equal(launcher.cols[0].fmt({ name: "MSD-342"}), "4 枚");
assert.equal(launcher.cols[1].fmt({ rack: { Count: 2, Size: 3}}), "S3");
assert.deepEqual(getSwapStatColumns("Unknown"), { defaultSort: { key: "grade", dir: "asc"}, cols: []});
});

test("getSwapStatColumns: QuantumDrive ship metrics", () => {
const qd = { quantum: { speed: 200000000, fuelCons: 10, spool: 5.25}, pwrMin: 1, pwrMax: 3, emMax: 1234};
const withShip = getSwapStatColumns("QuantumDrive", { qtFuel: 100});
assert.deepEqual(withShip.cols.map((c) => c.key),
["qtSpeed", "qtEff", "qtCons", "qtRange", "spool", "pwrMin", "pwrMax", "emMax"]);
const byKey = Object.fromEntries(withShip.cols.map((c) => [c.key, c]));
assert.equal(byKey.qtSpeed.fmt(qd), "200.0");
assert.equal(byKey.qtEff.val(qd), 20);
assert.equal(byKey.qtEff.fmt(qd), "20.0");
assert.equal(byKey.qtCons.fmt(qd), 10);
assert.equal(byKey.qtRange.val(qd), 10);
assert.equal(byKey.qtRange.fmt(qd), "10.0");
assert.equal(byKey.spool.fmt(qd), "5.3s");
assert.equal(byKey.emMax.fmt(qd), "1,234");

const noShip = getSwapStatColumns("QuantumDrive");
const rangeCol = noShip.cols.find((c) => c.key === "qtRange");
assert.equal(rangeCol.val(qd), 0);
assert.equal(rangeCol.fmt(qd), "--");
// Efficiency does not depend on the ship.
assert.equal(noShip.cols.find((c) => c.key === "qtEff").fmt(qd), "20.0");
assert.equal(byKey.qtCons.val({}), 9999);
assert.equal(byKey.qtSpeed.fmt({}), "--");
});
