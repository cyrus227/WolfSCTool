import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SCHEMA_VERSION, cleanBlueprintName, normalizeBlueprintName, extractMainVersion,
  mapOfficialCategory, parseSingleLogFile, buildDashboardData
} from "../js/parser.js";

function logFile(name, lines) {
  const text = lines.join("\n");
  return { name, size: text.length, lastModified: 1700000000000, text: async () => text };
}
const at = (time, rest) => `<2026-01-01T${time}Z> ${rest}`;
const notify = (msg) => `<SHUDEvent_OnNotification> Added notification "${msg}"`;

test("SCHEMA_VERSION and name/version helpers", () => {
  assert.equal(SCHEMA_VERSION, 5);
  assert.equal(cleanBlueprintName("  FR-66 Shield : "), "FR-66 Shield");
  assert.equal(cleanBlueprintName(""), "");
  assert.equal(cleanBlueprintName(null), "");
  assert.equal(normalizeBlueprintName(" FR-66 Shield: "), "fr-66 shield");

  assert.equal(extractMainVersion("sc-alpha-4.3.1.999"), "4.3.1");
  assert.equal(extractMainVersion("4.10"), "4.10");
  assert.equal(extractMainVersion("  live  "), "live");
  assert.equal(extractMainVersion(""), "");
  assert.equal(extractMainVersion(null), "");
});

test("mapOfficialCategory mapping and fallback", () => {
  assert.equal(mapOfficialCategory("WeaponPersonal", "Rifle"), "個人武器");
  assert.equal(mapOfficialCategory("WeaponPersonal", "Mining"), "工具");
  assert.equal(mapOfficialCategory("WeaponAttachment"), "配件 / 彈藥");
  assert.equal(mapOfficialCategory("Char_Armor_Torso"), "裝甲 / 服裝");
  assert.equal(mapOfficialCategory("Food"), "醫療 / 補給");
  assert.equal(mapOfficialCategory("WeaponGun"), "艦船武器");
  assert.equal(mapOfficialCategory("Shield"), "艦船組件");
  assert.equal(mapOfficialCategory("QuantumDrive"), "艦船組件");
  assert.equal(mapOfficialCategory("WeaponMining"), "工業 / 採礦工具");
  assert.equal(mapOfficialCategory("Cargo"), "資源 / 容器");
  assert.equal(mapOfficialCategory("SomeNewType"), "SomeNewType");
  assert.equal(mapOfficialCategory("UNDEFINED", "", "behr_rifle_01"), "個人武器");
  assert.equal(mapOfficialCategory("", "", "cruz_lux_drink"), "醫療 / 補給");
  assert.equal(mapOfficialCategory("", "", "misc_thing"), "其他");
});

const HEADER = [
  at("10:00:00.000", "[Trace] @session: 'sess-aaa'"),
  at("10:00:01.000", "Branch: sc-alpha-4.3.0"),
  at("10:00:02.000", "Changelist: 1234567"),
  at("10:00:03.000", "<SetDatabaseVersion> Database version: 4.3.0.123")
];

test("parseSingleLogFile: session/branch/changelist/dbVersion/shard/jurisdiction/ships", async () => {
  const entry = await parseSingleLogFile(logFile("Game.log", [
    ...HEADER,
    at("10:01:00.000", "<Join PU> shard[pub_apse_01]"),
    at("10:02:00.000", notify("Entered UEE Jurisdiction")),
    at("10:03:00.000", notify("Entered Pyro Jurisdiction")),
    at("10:04:00.000", notify("Entered People's Alliance Jurisdiction")),
    at("10:05:00.000", "<Vehicle Control Flow> control token for 'DRAK_Cutlass_Black_123'"),
    at("10:06:00.000", "<Vehicle Control Flow> control token for 'DRAK_Cutlass_Black_456'"),
    at("10:07:00.000", "<Vehicle Control Flow> control token for 'RSI_Constellation_Taurus_GS'"),
    at("10:30:00.000", "<SystemQuit> done")
  ]));
  assert.equal(entry.schemaVersion, 5);
  assert.equal(entry.session.sessionId, "sess-aaa");
  assert.equal(entry.session.branch, "sc-alpha-4.3.0");
  assert.equal(entry.session.changelist, "1234567");
  assert.equal(entry.session.dbVersion, "4.3.0");
  assert.equal(entry.session.durationMinutes, 30);
  assert.equal(entry.session.cleanExit, true);
  assert.deepEqual(entry.regionCounts, { "亞太 (ASIA / AUS)": 1 });
  assert.deepEqual(entry.systemCounts, { Stanton: 1, Pyro: 1, Nyx: 1 });
  assert.deepEqual(entry.shipCounts, { "DRAK Cutlass Black": 2, "RSI Constellation Taurus": 1 });
});

test("parseSingleLogFile: blueprint correlated with Contract Complete within 60s only", async () => {
  const entry = await parseSingleLogFile(logFile("Game.log", [
    ...HEADER,
    at("10:10:00.000", notify("Contract Complete: Clear the Bunker [BP]* [Rep 2]:")),
    at("10:10:45.000", notify("Received Blueprint: FR-66 Shield:")),
    at("10:12:00.000", notify("Received Blueprint: FR-66 Shield:")), // duplicate, deduped
    at("10:20:00.000", notify("Contract Complete: <b>Haul</b> Cargo:")),
    at("10:21:30.000", notify("Received Blueprint: JS-400 Drive:")) // 90s later: not correlated
  ]));
  assert.equal(entry.blueprintHits.length, 2);
  assert.equal(entry.blueprintHits[0].name, "FR-66 Shield");
  assert.equal(entry.blueprintHits[0].normalizedName, "fr-66 shield");
  assert.equal(entry.blueprintHits[0].droppedByContract, "Clear the Bunker");
  assert.equal(entry.blueprintHits[1].droppedByContract, "");
  // Contract tag cleanup: [BP]* / [Rep ..] / HTML tags / trailing colon removed.
  assert.deepEqual(entry.contracts.map((c) => [c.action, c.title]), [
    ["Complete", "Clear the Bunker"],
    ["Complete", "Haul Cargo"]
  ]);
});

test("parseSingleLogFile: item events and IGNORED_CLASSES", async () => {
  const entry = await parseSingleLogFile(logFile("Game.log", [
    ...HEADER,
    at("10:01:00.000", "<RequestLocationInventory> Location[LOC_A]"),
    at("10:02:00.000", "<AttachmentReceived> Player[P1] Attachment[ent, behr_rifle_01, 9001] Status[ok] Port[weapon_back]"),
    at("10:03:00.000", "<AttachmentReceived> Player[P1] Attachment[ent, mobiglas_01, 9002] Status[ok] Port[arm]"),
    at("10:04:00.000", "<Add Inventory Management Move> Type[Move] SourceInventory[invA] TargetInventory[invB] ItemClass[helmet_01] StoredEntity[NULL]"),
    at("10:05:00.000", "<Add Inventory Management Move> Type[Move] SourceInventory[invB] TargetInventory[invC] ItemClass[helmet_01] StoredEntity[NULL]"),
    at("10:06:00.000", "<Add Inventory Management Move> Type[Interaction] SourceInventory[invC] TargetInventory[invC] ItemClass[cruz_drink_01] StoredEntity[7001]"),
    at("10:07:00.000", "<Add Inventory Management Move> Type[Move] SourceInventory[invA] TargetInventory[invB] ItemClass[fp_visor] StoredEntity[NULL]"),
    at("10:08:00.000", "<Update Container Items Add New Item> Class[backpack_01] SourceInventory[invB]"),
    at("10:09:00.000", "<EquipItem> Inventory[invB] Class[backpack_01]"),
    at("10:10:00.000", "<Inventory Drop From Container> item [9001]"),
    at("10:11:00.000", "<Adding non kept item to corpse> Item 'pistol_01_777 - Class(pistol_01)'"),
    at("10:12:00.000", "<Adding non kept item to corpse> Item 'universal_necksock_01_778 - Class(universal_necksock_01)'")
  ]));
  const byClass = (cls) => entry.items.filter((i) => i.itemClass === cls);
  assert.equal(byClass("mobiglas_01").length, 0);
  assert.equal(byClass("fp_visor").length, 0);
  assert.equal(byClass("universal_necksock_01").length, 0);

  const rifle = byClass("behr_rifle_01")[0];
  assert.equal(rifle.entityId, "9001");
  assert.equal(rifle.status, "dropped"); // Drop From Container matched entity id
  assert.equal(rifle.dbVersion, "4.3.0");

  const helmets = byClass("helmet_01");
  assert.equal(helmets.find((i) => i.containerId === "invB").status, "moved_out");
  const helmetC = helmets.find((i) => i.containerId === "invC");
  assert.equal(helmetC.status, "active");
  assert.equal(helmetC.lastLocationCode, "LOC_A");

  assert.equal(byClass("cruz_drink_01")[0].status, "likely_consumed");
  assert.equal(byClass("backpack_01")[0].status, "moved_out"); // EquipItem
  const pistol = byClass("pistol_01")[0];
  assert.equal(pistol.status, "corpse_lost");
  assert.equal(pistol.entityId, "pistol_01_777");
});

test("parseSingleLogFile: locIndex translated prefix and contract/blueprint lookup", async () => {
  const locIndex = {
    lang: "chineset", size: 100, lastModified: 42,
    blueprintRx: /<SHUDEvent_OnNotification>\s+Added notification "獲得藍圖：([^"]+?)\s*:?\s*"/,
    contractRx: /<SHUDEvent_OnNotification>\s+Added notification "(合約完成|合約接受)：([^"]+?)\s*:?\s*"/,
    prefixToStatus: new Map([["合約完成", "Complete"], ["合約接受", "Accepted"]]),
    resolveBlueprintName: (raw) => (raw === "FR-66 護盾" ? "FR-66 Shield" : raw),
    resolveContractTitle: (raw) => (raw === "清理地堡"
      ? { displayTitle: "清理地堡", enTitle: "Clear the Bunker" }
      : { displayTitle: raw, enTitle: "" })
  };
  const entry = await parseSingleLogFile(logFile("Game.log", [
    ...HEADER,
    at("10:10:00.000", notify("合約完成：清理地堡")),
    at("10:10:30.000", notify("獲得藍圖：FR-66 護盾"))
  ]), locIndex);
  assert.equal(entry.locSig, "chineset_100_42");
  assert.deepEqual(entry.contracts.map((c) => [c.action, c.title, c.enTitle]), [["Complete", "清理地堡", "Clear the Bunker"]]);
  assert.equal(entry.blueprintHits[0].name, "FR-66 Shield");
  assert.equal(entry.blueprintHits[0].rawName, "FR-66 護盾");
  assert.equal(entry.blueprintHits[0].droppedByContract, "Clear the Bunker"); // enTitle preferred
});

function entry({ sessionId, start, end, duration, dbVersion = "4.3.0", branch = "sc-alpha-4.3.0", ...rest }) {
  return {
    fileName: `${sessionId}.log`,
    session: {
      sessionId, fileName: `${sessionId}.log`, characterName: "", branch,
      changelist: "1", dbVersion, startUtc: start, endUtc: end,
      durationMinutes: duration, cleanExit: true, error30k: 0, locationsVisited: []
    },
    blueprintHits: [], items: [], contracts: [], shipCounts: {},
    systemCounts: { Stanton: 0, Pyro: 0, Nyx: 0 }, injuries: [], crimes: [], regionCounts: {},
    ...rest
  };
}
const item = (patch) => ({
  entityId: "e1", itemClass: "helmet_01", displayName: "Helmet 01", category: "裝甲 / 服裝",
  lastLocationCode: "LOC_A", containerId: "invA", sourceType: "容器新增",
  lastSeenUtc: "2026-01-01T11:00:00.000Z", sourceFile: "a.log", branch: "sc-alpha-4.3.0",
  dbVersion: "4.3.0", status: "active", statusReason: "", ...patch
});

test("buildDashboardData: @session dedupe counts career stats once", () => {
  const dup = {
    contracts: [{ action: "Complete", title: "Job", enTitle: "", timestampUtc: "2026-01-01T10:20:00.000Z", sourceFile: "a.log" }],
    shipCounts: { "Cutlass Black": 2 },
    systemCounts: { Stanton: 1, Pyro: 0, Nyx: 0 }
  };
  const data = buildDashboardData([
    entry({ sessionId: "s1", start: "2026-01-01T10:00:00.000Z", end: "2026-01-01T10:30:00.000Z", duration: 30, ...dup }),
    entry({ sessionId: "s1", start: "2026-01-01T10:00:00.000Z", end: "2026-01-01T10:45:00.000Z", duration: 45, ...dup })
  ], null, null, {});
  assert.equal(data.contracts.completedCount, 1);
  assert.deepEqual(data.career.ships, [{ name: "Cutlass Black", count: 2 }]);
  assert.equal(data.career.systems.Stanton, 1);
  assert.equal(data.playtime.sessionCount, 1);
  assert.equal(data.playtime.totalMinutes, 45); // longer duplicate session kept
});

test("buildDashboardData: <5min downtime merges, summing in-game time only", () => {
  const data = buildDashboardData([
    entry({ sessionId: "s1", start: "2026-01-01T10:00:00.000Z", end: "2026-01-01T10:30:00.000Z", duration: 30 }),
    entry({ sessionId: "s2", start: "2026-01-01T10:33:00.000Z", end: "2026-01-01T11:03:00.000Z", duration: 30 }),
    entry({ sessionId: "s3", start: "2026-01-01T11:10:00.000Z", end: "2026-01-01T11:40:00.000Z", duration: 30 })
  ], null, null, {});
  assert.equal(data.playtime.sessionCount, 2);
  assert.equal(data.playtime.totalMinutes, 90); // 3min downtime not counted
  const merged = data.playtime.sessions.find((s) => s.segmentCount === 2);
  assert.equal(merged.durationMinutes, 60);
});

test("buildDashboardData: blueprint catalog + manual overrides + log-only", () => {
  const catalog = {
    versionKey: "v", fetchedUtc: "", sourceName: "test", count: 3,
    blueprints: [
      { id: "1", normalizedName: "fr-66 shield", name: "FR-66 Shield", category: "Shield" },
      { id: "2", normalizedName: "js-400 drive", name: "JS-400 Drive", category: "Quantum" },
      { id: "3", normalizedName: "vk-00 drive", name: "VK-00 Drive", category: "Quantum" }
    ]
  };
  const data = buildDashboardData([
    entry({
      sessionId: "s1", start: "2026-01-01T10:00:00.000Z", end: "2026-01-01T11:00:00.000Z", duration: 60,
      blueprintHits: [
        { name: "FR-66 Shield", normalizedName: "fr-66 shield", timestampUtc: "2026-01-01T10:20:00.000Z", sourceFile: "a.log", droppedByContract: "Job" },
        { name: "Mystery Part", normalizedName: "mystery part", timestampUtc: "2026-01-01T10:25:00.000Z", sourceFile: "a.log", droppedByContract: "" }
      ]
    })
  ], catalog, null, {
    manualBlueprints: {
      "js-400 drive": { found: true, updatedUtc: "2026-01-02T00:00:00.000Z" },
      "vk-00 drive": { found: false }
    }
  });
  const byNorm = Object.fromEntries(data.blueprints.list.map((b) => [b.normalizedName, b]));
  assert.equal(data.blueprints.totalCount, 4);
  assert.equal(byNorm["fr-66 shield"].foundSource, "log");
  assert.equal(byNorm["fr-66 shield"].droppedByContract, "Job");
  assert.equal(byNorm["js-400 drive"].found, true);
  assert.equal(byNorm["js-400 drive"].foundSource, "manual");
  assert.equal(byNorm["vk-00 drive"].found, false);
  assert.equal(byNorm["mystery part"].category, "Log 發現");
  assert.equal(data.blueprints.foundCount, 3);
});

test("buildDashboardData: item grouping and cleanup", () => {
  const data = buildDashboardData([
    entry({
      sessionId: "s1", start: "2026-01-01T10:00:00.000Z", end: "2026-01-03T11:00:00.000Z", duration: 60,
      items: [
        item({ entityId: "e1" }),
        item({ entityId: "e2", lastSeenUtc: "2026-01-01T11:05:00.000Z" }),
        item({ entityId: "e3", itemClass: "rifle_01", status: "dropped" }),
        item({ entityId: "e4", itemClass: "pistol_01", status: "moved_out" }),
        item({ entityId: "e5", itemClass: "cruz_drink_01", lastSeenUtc: "2026-01-01T11:00:00.000Z" }),
        item({ entityId: "e6", itemClass: "backpack_01", lastSeenUtc: "2026-01-03T10:00:00.000Z" })
      ]
    })
  ], null, { items: { helmet_01: { name: "Official Helmet", type: "Char_Armor_Helmet", uuid: "u1" } } },
  { dismissedItems: { "backpack_01|loc_a|active": "2026-01-03T11:00:00.000Z" } });

  const helmet = data.items.list.find((i) => i.itemClass === "helmet_01");
  assert.equal(helmet.count, 2);
  assert.equal(helmet.displayName, "Official Helmet");
  assert.equal(helmet.category, "裝甲 / 服裝");
  assert.equal(data.items.list.some((i) => i.itemClass === "rifle_01"), false);
  assert.equal(data.items.list.some((i) => i.itemClass === "pistol_01"), false);
  const drink = data.items.list.find((i) => i.itemClass === "cruz_drink_01");
  assert.equal(drink.status, "likely_consumed"); // consumable unseen >24h
  assert.equal(data.items.dismissedCount, 1);
  assert.equal(data.items.activeCount, 1);
  assert.equal(data.items.likelyGoneCount, 1);
});

test("buildDashboardData: patch migrate vs wipe, blueprints preserved either way", () => {
  const entries = () => [
    entry({
      sessionId: "old", start: "2026-01-01T10:00:00.000Z", end: "2026-01-01T11:00:00.000Z", duration: 60,
      dbVersion: "4.2.0", branch: "sc-alpha-4.2.0",
      blueprintHits: [{ name: "FR-66 Shield", normalizedName: "fr-66 shield", timestampUtc: "2026-01-01T10:20:00.000Z", sourceFile: "old.log", droppedByContract: "" }],
      items: [
        item({ entityId: "old1", dbVersion: "4.2.0", branch: "sc-alpha-4.2.0" }),
        item({ entityId: "old2", itemClass: "cruz_drink_01", dbVersion: "4.2.0", branch: "sc-alpha-4.2.0" })
      ]
    }),
    entry({ sessionId: "new", start: "2026-02-01T10:00:00.000Z", end: "2026-02-01T11:00:00.000Z", duration: 60 })
  ];

  const migrated = buildDashboardData(entries(), null, null, {
    patchRules: [{ action: "migrate", residenceCode: "LOC_HOME" }]
  });
  assert.equal(migrated.blueprints.foundCount, 1);
  const helmet = migrated.items.list.find((i) => i.itemClass === "helmet_01");
  assert.equal(helmet.lastLocationCode, "LOC_HOME");
  assert.equal(helmet.status, "active");
  assert.equal(migrated.items.list.some((i) => i.itemClass === "cruz_drink_01"), false); // consumables not migrated

  const wiped = buildDashboardData(entries(), null, null, {
    patchRules: [{ action: "wipe" }]
  });
  assert.equal(wiped.blueprints.foundCount, 1); // blueprints survive a wipe
  assert.equal(wiped.items.list.length, 0); // older-patch items removed
});
