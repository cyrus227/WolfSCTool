import test from "node:test";
import assert from "node:assert/strict";
import { encodeQrMatrix, renderQrSvg } from "../js/qr.js";
import {
  SYNC_HASH_PREFIX,
  MOBILE_SNAPSHOT_META_KEY,
  encodeBitset,
  decodeBitset,
  encodeSyncPayload,
  decodeSyncPayload,
  extractSyncTokenFromHash,
  buildSyncUrl,
  applyMobileSyncPayload,
  applyMobileSnapshotToData
} from "../js/mobile-sync.js";
import { saveCart, loadCart, saveSavedLoadouts, loadSavedLoadouts, LAST_LOADOUT_KEY } from "../js/loadout-store.js";

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

function createMemoryDb() {
  const meta = new Map();
  return {
    getMeta: async (k) => (meta.has(k) ? meta.get(k) : null),
    saveMeta: async (k, v) => meta.set(k, v)
  };
}

test("QR encoder produces valid matrix, finder patterns, and SVG across versions", () => {
  const small = encodeQrMatrix("https://example.com/#sync=v1.abc");
  assert.ok(small.version >= 1 && small.version <= 5);
  assert.equal(small.size, small.version * 4 + 17);
  // Top-left finder pattern corner and center must be dark
  assert.equal(small.modules[0][0], 1);
  assert.equal(small.modules[3][3], 1);
  assert.equal(small.modules[1][1], 0);
  // Dark module at (size - 8, 8)
  assert.equal(small.modules[small.size - 8][8], 1);

  // Version >= 7 must draw row-6 / col-6 alignment patterns over timing lines (not skip them)
  const v7 = encodeQrMatrix("A".repeat(150));
  assert.equal(v7.version, 7);
  for (const [ar, ac] of [[6, 22], [22, 6], [22, 22], [22, 38], [38, 22], [38, 38]]) {
    assert.equal(v7.modules[ar][ac], 1, `alignment center (${ar},${ac}) must be dark`);
    assert.equal(v7.modules[ar - 1][ac], 0, `alignment inner ring (${ar - 1},${ac}) must be light`);
    assert.equal(v7.modules[ar - 2][ac], 1, `alignment outer ring (${ar - 2},${ac}) must be dark`);
  }

  const svgRes = renderQrSvg("https://example.com/#sync=v1." + "A".repeat(400));
  assert.ok(svgRes.version >= 10);
  assert.match(svgRes.svg, /^<svg[^>]+viewBox="0 0 \d+ \d+"[^>]*><rect[^>]+#ffffff[^>]*\/><path d="M/);
});

test("bitset encode/decode round-trips 1623 blueprint indices compactly", () => {
  const indices = [0, 7, 8, 42, 511, 1024, 1622];
  const encoded = encodeBitset(indices, 1623);
  assert.ok(encoded.length < 300);
  assert.deepEqual(decodeBitset(encoded, 1623), indices);
  assert.deepEqual(decodeBitset("", 1623), []);
});

test("mobile sync URL round-trip restores blueprints, KPI summary, cart, lastBuild, and saved loadouts", async () => {
  const srcStorage = createMemoryStorage();
  saveCart([{
    id: "ANVL_Hornet::FR-66",
    shipClass: "ANVL_Hornet",
    shipName: "F7C Hornet",
    itemName: "FR-66",
    qty: 2,
    shop: "Cousin Crows (Orison)",
    unitPrice: 44100,
    bought: true,
    installed: false,
    sourceType: "shop"
  }], srcStorage);
  saveSavedLoadouts([{
    id: "sl-1",
    name: "Hornet PvE",
    note: "",
    shipClass: "ANVL_Hornet",
    shipName: "F7C Hornet",
    ruleId: "pve",
    ruleName: "PvE 賞金",
    buildMode: "auto",
    powerMode: "scm",
    manualPipsByMode: {},
    slotsData: [{ port: "hardpoint_shield_1", category: "Shield", removed: false, itemClass: "SHLD_GODI_S01_FR66_SCItem", missileClass: "", missileRemoved: false }],
    summary: { burstDps: 2000, sustainedDps: 1500, shieldHp: 6000, estEm: 4200 },
    savedAt: "2026-12-26T10:00:00Z"
  }], srcStorage);
  srcStorage.setItem(LAST_LOADOUT_KEY, JSON.stringify({
    ship: "ANVL_Hornet",
    rule: "pve",
    buildMode: "auto",
    mode: "scm",
    changes: {}
  }));

  const bpCatalog = {
    blueprints: Array.from({ length: 50 }, (_, i) => ({ normalizedName: `bp_${i}`, name: `BP ${i}` }))
  };
  const data = {
    meta: { dbVersion: "4.10.3-LIVE", branch: "sc-alpha-4.10.3", changelist: "13220821", versionKey: "4.10.3-live" },
    playtime: { totalMinutes: 2550, totalHours: 42.5, sessionCount: 15, avgMinutes: 170, longestMinutes: 310 },
    blueprints: {
      totalCount: 50,
      foundCount: 3,
      list: bpCatalog.blueprints.map((b, i) => ({
        normalizedName: b.normalizedName,
        found: i === 2 || i === 19 || i === 5,
        foundSource: (i === 2 || i === 19) ? "log" : (i === 5 ? "manual" : "none"),
        foundAtUtc: ""
      }))
    },
    contracts: {
      acceptedCount: 30,
      completedCount: 27,
      failedCount: 3,
      completionRate: 90,
      topContracts: [
        { title: "極高風險目標", enTitle: "ERT Bounty", accepted: 10, completed: 10, failed: 0, bpDrops: 2 },
        { title: "VHRT Bounty", enTitle: "VHRT Bounty", accepted: 20, completed: 17, failed: 3, bpDrops: 1 }
      ]
    },
    career: {
      ships: [{ name: "ANVL_Hornet", count: 12 }],
      systems: { Stanton: 20, Pyro: 5 }
    }
  };
  const overrides = {
    manualBlueprints: { bp_5: { found: true, updatedAtUtc: "2026-12-26T00:00:00Z" } },
    contractRewards: { "ert bounty": 115000 }
  };

  const syncRes = await buildSyncUrl({
    baseUrl: "https://example.github.io/wolfsctool/index.html",
    data,
    bpCatalog,
    overrides,
    storage: srcStorage
  });
  assert.ok(syncRes.url.startsWith("https://example.github.io/wolfsctool/index.html" + SYNC_HASH_PREFIX));
  assert.equal(syncRes.exceedsQrLimit, false);

  const hash = syncRes.url.slice(syncRes.url.indexOf("#"));
  const token = extractSyncTokenFromHash(hash);
  assert.ok(token);
  const decoded = await decodeSyncPayload(token);

  const dstStorage = createMemoryStorage();
  const dstDb = createMemoryDb();
  const { stats, updatedOverrides } = await applyMobileSyncPayload(decoded, {
    bpCatalog,
    storage: dstStorage,
    dbApi: dstDb
  });

  assert.equal(stats.blueprintsLog, 2);
  assert.equal(stats.blueprintsManual, 1);
  assert.equal(stats.hasDashSummary, true);
  assert.equal(stats.cartCount, 1);
  assert.equal(stats.savedCount, 1);
  assert.equal(stats.hasLastBuild, true);
  assert.equal(updatedOverrides.manualBlueprints.bp_5.found, true);
  assert.equal(updatedOverrides.contractRewards["ert bounty"], 115000);
  assert.equal(loadCart(dstStorage).length, 1);
  assert.equal(loadCart(dstStorage)[0].bought, true);
  const restoredSaved = loadSavedLoadouts(dstStorage);
  assert.equal(restoredSaved.length, 1);
  assert.equal(restoredSaved[0].slotsData[0].itemClass, "SHLD_GODI_S01_FR66_SCItem");

  const snapshot = await dstDb.getMeta(MOBILE_SNAPSHOT_META_KEY);
  const emptyDash = {
    meta: { dbVersion: "", branch: "", changelist: "", versionKey: "" },
    playtime: { totalMinutes: 0, totalHours: 0, sessionCount: 0, avgMinutes: 0, longestMinutes: 0 },
    blueprints: {
      totalCount: 50,
      foundCount: 1,
      list: bpCatalog.blueprints.map((b) => ({
        normalizedName: b.normalizedName,
        found: b.normalizedName === "bp_5",
        foundSource: b.normalizedName === "bp_5" ? "manual" : "none",
        foundAtUtc: ""
      }))
    },
    contracts: { acceptedCount: 0, completedCount: 0, failedCount: 0, completionRate: 0, topContracts: [], history: [] },
    career: { ships: [], systems: {} }
  };
  applyMobileSnapshotToData(emptyDash, snapshot);
  assert.equal(emptyDash.meta.dbVersion, "4.10.3-LIVE");
  assert.equal(emptyDash.meta.changelist, "13220821");
  assert.equal(emptyDash.playtime.totalHours, 42.5);
  assert.equal(emptyDash.blueprints.foundCount, 3);
  assert.equal(emptyDash.blueprints.list[2].foundSource, "log");
  assert.equal(emptyDash.contracts.acceptedCount, 30);
  assert.equal(emptyDash.contracts.completedCount, 27);
  assert.equal(emptyDash.contracts.topContracts.length, 2);
  assert.equal(emptyDash.contracts.topContracts[0].title, "極高風險目標");
  assert.equal(emptyDash.contracts.topContracts[0].enTitle, "ERT Bounty");
  assert.equal(emptyDash.contracts.topContracts[0].bpDrops, 2);
  assert.equal(emptyDash.career.ships[0].name, "ANVL_Hornet");
});

test("decodeSyncPayload rejects invalid version", async () => {
  const bad = await encodeSyncPayload({ v: 99 });
  await assert.rejects(() => decodeSyncPayload(bad), /Unsupported sync payload version/);
});
