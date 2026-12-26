import test from "node:test";
import assert from "node:assert/strict";
import {
  BACKUP_SCHEMA_VERSION,
  MFD_EXCLUDED_KEY,
  MFD_CATEGORY_KEY,
  exportUnifiedBackup,
  importUnifiedBackup,
  formatBackupSummary
} from "../js/backup.js";
import { saveRules, loadRules } from "../js/loadout-rules.js";
import {
  LAST_LOADOUT_KEY,
  saveSavedLoadouts,
  loadSavedLoadouts,
  saveCart,
  loadCart,
  loadLastBuildRecord
} from "../js/loadout-store.js";

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

function createFakeDb(initialOverrides = null) {
  const meta = new Map();
  if (initialOverrides) meta.set("overrides", initialOverrides);
  return {
    getMeta: async (k) => meta.get(k),
    saveMeta: async (k, v) => { meta.set(k, v); }
  };
}

test("exportUnifiedBackup and importUnifiedBackup round-trip dashboard, MFD, and loadout state", async () => {
  const srcStorage = createMemoryStorage();
  const srcDb = createFakeDb({
    manualBlueprints: { "bp-1": true },
    contractRewards: { "Ship In Distress": 55000 }
  });

  srcStorage.setItem(MFD_EXCLUDED_KEY, JSON.stringify(["Contract X"]));
  srcStorage.setItem(MFD_CATEGORY_KEY, JSON.stringify({ "Contract Y": "bounty", Bad: "invalid_cat" }));
  const rules = loadRules(srcStorage);
  rules.push({ ...rules[0], id: "custom_mine", name: "自訂採礦", builtIn: false });
  saveRules(rules, srcStorage);
  saveSavedLoadouts([{ id: "lo_1", name: "Gladius PvP", shipClass: "AEGS_Gladius", slotsData: [] }], srcStorage);
  saveCart([{ id: "AEGS_Gladius::FR-66", itemName: "FR-66", qty: 2, purchased: false, installed: false }], srcStorage);
  srcStorage.setItem(LAST_LOADOUT_KEY, JSON.stringify({ ship: "AEGS_Gladius", rule: "pvp", mode: "scm", changes: {} }));

  const payload = await exportUnifiedBackup({ storage: srcStorage, dbApi: srcDb });
  assert.equal(payload.source, "WolfSCTool");
  assert.equal(payload.schemaVersion, BACKUP_SCHEMA_VERSION);
  assert.deepEqual(payload.overrides.manualBlueprints, { "bp-1": true });
  assert.deepEqual(payload.mfd.categories, { "Contract Y": "bounty" });
  assert.equal(payload.loadout.rules.length, 5);
  assert.equal(payload.loadout.savedLoadouts.length, 1);
  assert.equal(payload.loadout.cart.length, 1);
  assert.equal(payload.loadout.lastBuild.ship, "AEGS_Gladius");

  const dstStorage = createMemoryStorage();
  const dstDb = createFakeDb();
  const res = await importUnifiedBackup(payload, { storage: dstStorage, dbApi: dstDb });

  assert.deepEqual(res.restoredSections, ["dashboard", "mfd", "loadout"]);
  assert.equal(res.rulesCount, 5);
  assert.equal(res.savedLoadoutsCount, 1);
  assert.equal(res.cartCount, 1);
  assert.equal(res.hasLastBuild, true);

  assert.deepEqual(await dstDb.getMeta("overrides"), {
    manualBlueprints: { "bp-1": true },
    contractRewards: { "Ship In Distress": 55000 }
  });
  assert.equal(loadRules(dstStorage).length, 5);
  assert.equal(loadSavedLoadouts(dstStorage).length, 1);
  assert.equal(loadCart(dstStorage).length, 1);
  assert.equal(loadLastBuildRecord(dstStorage).ship, "AEGS_Gladius");
  assert.match(formatBackupSummary(res), /儀表板.*MFD.*配裝器/);
});

test("importUnifiedBackup preserves existing loadout data when importing legacy v1 dashboard backup", async () => {
  const storage = createMemoryStorage();
  const dbApi = createFakeDb();
  saveSavedLoadouts([{ id: "keep_me", name: "Keep", shipClass: "AEGS_Gladius" }], storage);

  const legacyV1 = {
    exportedAt: "2026-12-01T00:00:00.000Z",
    overrides: {
      manualBlueprints: { "bp-legacy": true },
      contractRewards: { "Legacy Mission": 42000 }
    }
  };

  const res = await importUnifiedBackup(legacyV1, { storage, dbApi });
  assert.deepEqual(res.restoredSections, ["dashboard"]);
  assert.deepEqual(await dbApi.getMeta("overrides"), legacyV1.overrides);
  // Existing loadout data must NOT be wiped
  assert.equal(loadSavedLoadouts(storage).length, 1);
  assert.equal(loadSavedLoadouts(storage)[0].id, "keep_me");
});

test("importUnifiedBackup rejects invalid or unrecognized JSON structures", async () => {
  const storage = createMemoryStorage();
  const dbApi = createFakeDb();
  await assert.rejects(() => importUnifiedBackup(null, { storage, dbApi }), /JSON 物件/);
  await assert.rejects(() => importUnifiedBackup([], { storage, dbApi }), /JSON 物件/);
  await assert.rejects(() => importUnifiedBackup({ hello: "world" }, { storage, dbApi }), /無法識別/);
});
