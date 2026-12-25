import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SCHEMA_VERSION, cleanBlueprintName, normalizeBlueprintName, extractMainVersion,
  parseSingleLogFile, buildDashboardData
} from "../js/parser.js";

function logFile(name, lines) {
  const text = lines.join("\n");
  return { name, size: text.length, lastModified: 1700000000000, text: async () => text };
}
const at = (time, rest) => `<2026-01-01T${time}Z> ${rest}`;
const notify = (msg) => `<SHUDEvent_OnNotification> Added notification "${msg}"`;

test("SCHEMA_VERSION and name/version helpers", () => {
  assert.equal(SCHEMA_VERSION, 6);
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

const HEADER = [
  at("10:00:00.000", "[Trace] @session: 'sess-aaa'"),
  at("10:00:01.000", "Branch: sc-alpha-4.3.0"),
  at("10:00:02.000", "Changelist: 1234567"),
  at("10:00:03.000", "<SetDatabaseVersion> Database version: 4.3.0.123")
];

test("parseSingleLogFile: session/branch/changelist/dbVersion/shard/jurisdiction/ships/locations", async () => {
  const entry = await parseSingleLogFile(logFile("Game.log", [
    ...HEADER,
    at("10:01:00.000", "<Join PU> shard[pub_apse_01]"),
    at("10:01:30.000", "<RequestLocationInventory> Location[Stanton4_NewBabbage]"),
    at("10:02:00.000", notify("Entered UEE Jurisdiction")),
    at("10:03:00.000", notify("Entered Pyro Jurisdiction")),
    at("10:04:00.000", notify("Entered People's Alliance Jurisdiction")),
    at("10:05:00.000", "<Vehicle Control Flow> control token for 'DRAK_Cutlass_Black_123'"),
    at("10:06:00.000", "<Vehicle Control Flow> control token for 'DRAK_Cutlass_Black_456'"),
    at("10:07:00.000", "<Vehicle Control Flow> control token for 'RSI_Constellation_Taurus_GS'"),
    at("10:30:00.000", "<SystemQuit> done")
  ]));
  assert.equal(entry.schemaVersion, 6);
  assert.equal(entry.session.sessionId, "sess-aaa");
  assert.equal(entry.session.branch, "sc-alpha-4.3.0");
  assert.equal(entry.session.changelist, "1234567");
  assert.equal(entry.session.dbVersion, "4.3.0");
  assert.equal(entry.session.durationMinutes, 30);
  assert.equal(entry.session.cleanExit, true);
  assert.deepEqual(entry.session.locationsVisited, ["Stanton4_NewBabbage"]);
  assert.equal("items" in entry, false);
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
    blueprintHits: [], contracts: [], shipCounts: {},
    systemCounts: { Stanton: 0, Pyro: 0, Nyx: 0 }, injuries: [], crimes: [], regionCounts: {},
    ...rest
  };
}

test("buildDashboardData: @session dedupe counts career stats once", () => {
  const dup = {
    contracts: [{ action: "Complete", title: "Job", enTitle: "", timestampUtc: "2026-01-01T10:20:00.000Z", sourceFile: "a.log" }],
    shipCounts: { "Cutlass Black": 2 },
    systemCounts: { Stanton: 1, Pyro: 0, Nyx: 0 }
  };
  const data = buildDashboardData([
    entry({ sessionId: "s1", start: "2026-01-01T10:00:00.000Z", end: "2026-01-01T10:30:00.000Z", duration: 30, ...dup }),
    entry({ sessionId: "s1", start: "2026-01-01T10:00:00.000Z", end: "2026-01-01T10:45:00.000Z", duration: 45, ...dup })
  ], null, {});
  assert.equal(data.contracts.completedCount, 1);
  assert.deepEqual(data.career.ships, [{ name: "Cutlass Black", count: 2 }]);
  assert.equal(data.career.systems.Stanton, 1);
  assert.equal(data.playtime.sessionCount, 1);
  assert.equal(data.playtime.totalMinutes, 45); // longer duplicate session kept
  assert.equal("items" in data, false);
});

test("buildDashboardData: <5min downtime merges, summing in-game time only", () => {
  const data = buildDashboardData([
    entry({ sessionId: "s1", start: "2026-01-01T10:00:00.000Z", end: "2026-01-01T10:30:00.000Z", duration: 30 }),
    entry({ sessionId: "s2", start: "2026-01-01T10:33:00.000Z", end: "2026-01-01T11:03:00.000Z", duration: 30 }),
    entry({ sessionId: "s3", start: "2026-01-01T11:10:00.000Z", end: "2026-01-01T11:40:00.000Z", duration: 30 })
  ], null, {});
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
  ], catalog, {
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
