// Pure static PC -> Phone QR / URL-hash sync codec (Option A).
// Uses browser/Node built-in CompressionStream('deflate-raw') + Base64URL.
// Syncs compact high-value state (blueprints bitset, KPI/career highlights,
// active loadout, shopping cart, custom rules, saved loadouts) without any server.

import { loadRules, saveRules } from "./loadout-rules.js";
import {
  LAST_LOADOUT_KEY,
  SAVED_LOADOUTS_KEY,
  CART_STORAGE_KEY,
  loadSavedLoadouts,
  saveSavedLoadouts,
  loadCart,
  saveCart,
  loadLastBuildRecord
} from "./loadout-store.js";

export const SYNC_HASH_PREFIX = "#sync=v1.";
export const QR_SAFE_URL_LIMIT = 2300;
export const MOBILE_SNAPSHOT_META_KEY = "mobileSnapshot";

function bytesToBase64Url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(str) {
  const b64 = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 ? "=".repeat(4 - (b64.length % 4)) : "";
  const bin = atob(b64 + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function compressDeflateRaw(bytes) {
  if (typeof CompressionStream !== "function") {
    return { raw: true, bytes };
  }
  const cs = new CompressionStream("deflate-raw");
  const w = cs.writable.getWriter();
  w.write(bytes);
  w.close();
  const buf = await new Response(cs.readable).arrayBuffer();
  return { raw: false, bytes: new Uint8Array(buf) };
}

async function decompressDeflateRaw(bytes) {
  if (typeof DecompressionStream !== "function") {
    throw new Error("DecompressionStream unavailable");
  }
  const ds = new DecompressionStream("deflate-raw");
  const w = ds.writable.getWriter();
  w.write(bytes);
  w.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

export function encodeBitset(indices, totalCount) {
  const n = Math.max(0, Number(totalCount) || 0);
  if (!n || !indices?.length) return "";
  const buf = new Uint8Array(Math.ceil(n / 8));
  let any = false;
  for (const idx of indices) {
    if (idx >= 0 && idx < n) {
      buf[idx >>> 3] |= (1 << (idx & 7));
      any = true;
    }
  }
  return any ? bytesToBase64Url(buf) : "";
}

export function decodeBitset(b64, totalCount) {
  if (!b64) return [];
  const bytes = base64UrlToBytes(b64);
  const limit = Math.max(0, Number(totalCount) || bytes.length * 8);
  const out = [];
  for (let i = 0; i < limit; i++) {
    const byteIdx = i >>> 3;
    if (byteIdx >= bytes.length) break;
    if (bytes[byteIdx] & (1 << (i & 7))) out.push(i);
  }
  return out;
}

export async function encodeSyncPayload(payloadObj) {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payloadObj));
  const { raw, bytes } = await compressDeflateRaw(jsonBytes);
  return (raw ? "r." : "") + bytesToBase64Url(bytes);
}

export async function decodeSyncPayload(token) {
  const str = String(token || "").trim();
  if (!str) throw new Error("Empty sync payload");
  let jsonBytes;
  if (str.startsWith("r.")) {
    jsonBytes = base64UrlToBytes(str.slice(2));
  } else {
    jsonBytes = await decompressDeflateRaw(base64UrlToBytes(str));
  }
  const parsed = JSON.parse(new TextDecoder().decode(jsonBytes));
  if (!parsed || typeof parsed !== "object" || parsed.v !== 1) {
    throw new Error("Unsupported sync payload version");
  }
  return parsed;
}

export function extractSyncTokenFromHash(hash) {
  const h = String(hash || "");
  if (!h.startsWith(SYNC_HASH_PREFIX)) return null;
  return h.slice(SYNC_HASH_PREFIX.length) || null;
}

const DEFAULT_RULES_BASELINE = loadRules({ getItem: () => null });

function isCustomOrModifiedRule(rule) {
  const def = DEFAULT_RULES_BASELINE.find((d) => d.id === rule.id);
  if (!def) return true;
  return JSON.stringify(rule) !== JSON.stringify(def);
}

export function buildMobileSyncPayload({
  data = null,
  bpCatalog = null,
  overrides = null,
  storage = globalThis.localStorage,
  includeSavedLoadouts = true,
  maxTopContracts = 40
} = {}) {
  const payload = {
    v: 1,
    t: Math.floor(Date.now() / 1000)
  };

  // 1. Blueprints bitsets (against blueprints_catalog.json normalizedName order)
  const catalogList = Array.isArray(bpCatalog?.blueprints) ? bpCatalog.blueprints : [];
  if (catalogList.length > 0) {
    const logIdx = [];
    const manIdx = [];
    const manualMap = overrides?.manualBlueprints || {};
    const logFoundSet = new Set();
    const bpList = Array.isArray(data?.blueprints?.list) ? data.blueprints.list : [];
    for (const it of bpList) {
      const norm = it.normalizedName || it.key;
      if (norm && (it.foundSource === "log" || (it.found && it.foundSource !== "manual"))) {
        logFoundSet.add(norm);
      }
    }
    catalogList.forEach((bp, i) => {
      const norm = bp.normalizedName || bp.key;
      if (!norm) return;
      if (logFoundSet.has(norm)) logIdx.push(i);
      const man = manualMap[norm];
      if (man === true || (man && typeof man === "object" && man.found === true) || typeof man === "string") {
        manIdx.push(i);
      }
    });
    const logB = encodeBitset(logIdx, catalogList.length);
    const manB = encodeBitset(manIdx, catalogList.length);
    if (logB || manB) {
      payload.bp = { n: catalogList.length };
      if (logB) payload.bp.l = logB;
      if (manB) payload.bp.m = manB;
    }
  }

  // 2. Dashboard KPI, merged contracts & career highlights (no raw chronological history rows)
  const hasPlaytime = (data?.playtime?.sessionCount || 0) > 0;
  const hasContracts = (data?.contracts?.acceptedCount || 0) > 0 || (data?.contracts?.completedCount || 0) > 0;
  const customRewards = overrides?.contractRewards && typeof overrides.contractRewards === "object"
    ? overrides.contractRewards
    : null;
  const hasCustomRewards = Boolean(customRewards && Object.keys(customRewards).length > 0);

  if (data && (hasPlaytime || hasContracts || hasCustomRewards)) {
    const dash = {};
    if (data.meta?.dbVersion || data.meta?.branch) dash.ver = data.meta.dbVersion || data.meta.branch;
    if (data.meta?.changelist) dash.cl = data.meta.changelist;
    if (data.meta?.versionKey) dash.vk = data.meta.versionKey;
    if (hasPlaytime) {
      dash.m = Math.round((data.playtime.totalMinutes || (data.playtime.totalHours || 0) * 60) * 10) / 10;
      dash.s = data.playtime.sessionCount || 0;
      dash.avg = Math.round(data.playtime.avgMinutes || 0);
      dash.max = Math.round(data.playtime.longestMinutes || 0);
    }
    if (hasContracts) {
      dash.ct = [
        data.contracts.acceptedCount || 0,
        data.contracts.completedCount || 0,
        data.contracts.failedCount || 0
      ];
      const topCt = (data.contracts.topContracts || []).slice(0, maxTopContracts);
      if (topCt.length) {
        dash.top = topCt.map((c) => [
          c.title || "",
          c.enTitle && c.enTitle !== c.title ? c.enTitle : "",
          c.accepted || 0,
          c.completed || 0,
          c.failed || 0,
          c.bpDrops || 0
        ]);
      }
    }
    if (hasCustomRewards) dash.rw = customRewards;
    const ships = (data.career?.ships || []).slice(0, 8);
    if (ships.length) dash.sh = ships.map((x) => [x.name, x.count]);
    const sys = data.career?.systems;
    if (sys && Object.keys(sys).length) dash.sys = sys;
    if (Object.keys(dash).length) payload.dash = dash;
  }

  // 3. Loadout Builder (lastBuild, cart, modified rules, saved loadouts)
  const lo = {};
  const lastBuild = loadLastBuildRecord(storage);
  if (lastBuild && lastBuild.ship) lo.lb = lastBuild;

  const cart = loadCart(storage);
  if (cart.length) {
    lo.cart = cart.map((c) => [
      c.shipClass || "",
      c.shipName || "",
      c.itemName || "",
      c.qty || 1,
      c.shop || "",
      c.unitPrice || 0,
      c.bought ? 1 : 0,
      c.installed ? 1 : 0,
      c.sourceType || "shop"
    ]);
  }

  const allRules = loadRules(storage);
  const customRules = allRules.filter(isCustomOrModifiedRule);
  if (customRules.length) lo.rules = customRules;

  if (includeSavedLoadouts) {
    const saved = loadSavedLoadouts(storage);
    if (saved.length) {
      lo.saved = saved.slice(0, 12).map((s) => ({
        id: s.id,
        name: s.name,
        note: s.note || "",
        savedAt: s.savedAt || "",
        shipClass: s.shipClass,
        shipName: s.shipName,
        ruleId: s.ruleId || "",
        ruleName: s.ruleName || "",
        powerMode: s.powerMode || "scm",
        buildMode: s.buildMode || "custom",
        manualPipsByMode: s.manualPipsByMode || {},
        slotsData: (s.slotsData || []).map((sd) => [
          sd.port || "",
          sd.category || "",
          sd.removed ? 1 : 0,
          sd.itemClass || "",
          sd.missileClass || "",
          sd.missileRemoved ? 1 : 0
        ]),
        summary: s.summary || null
      }));
    }
  }

  if (Object.keys(lo).length) payload.lo = lo;
  return payload;
}

export async function buildSyncUrl({
  baseUrl,
  data = null,
  bpCatalog = null,
  overrides = null,
  storage = globalThis.localStorage
} = {}) {
  const cleanBase = String(baseUrl || "").split("#")[0];
  let trimmedSaved = false;
  let payload = buildMobileSyncPayload({ data, bpCatalog, overrides, storage, includeSavedLoadouts: true });
  let token = await encodeSyncPayload(payload);
  let url = `${cleanBase}${SYNC_HASH_PREFIX}${token}`;

  // If payload exceeds comfortable QR scan limit, drop saved loadouts list first,
  // then cap merged contracts to top 15 so QR stays crisp and scannable.
  if (url.length > QR_SAFE_URL_LIMIT && payload.lo?.saved?.length) {
    trimmedSaved = true;
    payload = buildMobileSyncPayload({ data, bpCatalog, overrides, storage, includeSavedLoadouts: false, maxTopContracts: 40 });
    token = await encodeSyncPayload(payload);
    url = `${cleanBase}${SYNC_HASH_PREFIX}${token}`;
  }
  if (url.length > QR_SAFE_URL_LIMIT && (payload.dash?.top?.length || 0) > 15) {
    payload = buildMobileSyncPayload({
      data,
      bpCatalog,
      overrides,
      storage,
      includeSavedLoadouts: !trimmedSaved,
      maxTopContracts: 15
    });
    token = await encodeSyncPayload(payload);
    url = `${cleanBase}${SYNC_HASH_PREFIX}${token}`;
  }

  return {
    url,
    token,
    payload,
    trimmedSaved,
    exceedsQrLimit: url.length > QR_SAFE_URL_LIMIT,
    byteLength: url.length
  };
}

export async function applyMobileSyncPayload(payload, {
  bpCatalog = null,
  storage = globalThis.localStorage,
  dbApi = null
} = {}) {
  if (!payload || typeof payload !== "object" || payload.v !== 1) {
    throw new Error("Invalid sync payload");
  }

  const stats = {
    blueprintsLog: 0,
    blueprintsManual: 0,
    hasDashSummary: false,
    cartCount: 0,
    savedCount: 0,
    hasLastBuild: false,
    customRulesCount: 0
  };

  // 1. Blueprints & Dashboard snapshot
  const catalogList = Array.isArray(bpCatalog?.blueprints) ? bpCatalog.blueprints : [];
  let updatedOverrides = null;
  let logKeys = [];
  const syncedIso = new Date((payload.t || Math.floor(Date.now() / 1000)) * 1000).toISOString();

  if (payload.bp && catalogList.length > 0) {
    const logIndices = decodeBitset(payload.bp.l, catalogList.length);
    const manIndices = decodeBitset(payload.bp.m, catalogList.length);
    logKeys = logIndices.map((i) => catalogList[i]?.normalizedName || catalogList[i]?.key).filter(Boolean);
    stats.blueprintsLog = logKeys.length;
    stats.blueprintsManual = manIndices.length;

    if (dbApi?.getMeta && dbApi?.saveMeta && (manIndices.length > 0 || payload.dash?.rw)) {
      const existing = (await dbApi.getMeta("overrides")) || { manualBlueprints: {}, contractRewards: {} };
      const mergedManual = { ...(existing.manualBlueprints || {}) };
      for (const i of manIndices) {
        const norm = catalogList[i]?.normalizedName || catalogList[i]?.key;
        if (norm && !mergedManual[norm]) {
          mergedManual[norm] = { found: true, updatedAtUtc: syncedIso };
        }
      }
      const mergedRewards = {
        ...(existing.contractRewards || {}),
        ...(payload.dash?.rw && typeof payload.dash.rw === "object" ? payload.dash.rw : {})
      };
      updatedOverrides = {
        manualBlueprints: mergedManual,
        contractRewards: mergedRewards
      };
      await dbApi.saveMeta("overrides", updatedOverrides);
    }
  } else if (dbApi?.getMeta && dbApi?.saveMeta && payload.dash?.rw) {
    const existing = (await dbApi.getMeta("overrides")) || { manualBlueprints: {}, contractRewards: {} };
    updatedOverrides = {
      manualBlueprints: existing.manualBlueprints || {},
      contractRewards: {
        ...(existing.contractRewards || {}),
        ...payload.dash.rw
      }
    };
    await dbApi.saveMeta("overrides", updatedOverrides);
  }

  if (dbApi?.saveMeta && (logKeys.length > 0 || payload.dash)) {
    const snapshot = {
      syncedAt: new Date((payload.t || Math.floor(Date.now() / 1000)) * 1000).toISOString(),
      logBlueprintKeys: logKeys,
      dash: payload.dash || null
    };
    await dbApi.saveMeta(MOBILE_SNAPSHOT_META_KEY, snapshot);
    stats.hasDashSummary = Boolean(payload.dash);
  }

  // 2. Loadout Builder state
  const lo = payload.lo;
  if (lo && storage) {
    if (lo.lb && lo.lb.ship) {
      storage.setItem(LAST_LOADOUT_KEY, JSON.stringify(lo.lb));
      stats.hasLastBuild = true;
    }
    if (Array.isArray(lo.cart)) {
      const rebuilt = lo.cart.map((r) => ({
        id: `${r[0] || "unknown"}::${r[2] || ""}`,
        shipClass: r[0] || "",
        shipName: r[1] || "",
        itemName: r[2] || "",
        qty: Number(r[3]) || 1,
        shop: r[4] || "",
        unitPrice: Number(r[5]) || 0,
        bought: Boolean(r[6]),
        installed: Boolean(r[7]),
        sourceType: r[8] || "shop"
      }));
      saveCart(rebuilt, storage);
      stats.cartCount = rebuilt.length;
    }
    if (Array.isArray(lo.rules) && lo.rules.length) {
      const current = loadRules(storage);
      const byId = new Map(current.map((r) => [r.id, r]));
      for (const cr of lo.rules) {
        if (cr && cr.id) byId.set(cr.id, cr);
      }
      saveRules([...byId.values()], storage);
      stats.customRulesCount = lo.rules.length;
    }
    if (Array.isArray(lo.saved) && lo.saved.length) {
      const existing = loadSavedLoadouts(storage);
      const byId = new Map(existing.map((s) => [s.id, s]));
      for (const s of lo.saved) {
        if (!s || !s.id) continue;
        const slotsData = Array.isArray(s.slotsData)
          ? s.slotsData.map((sd) => (Array.isArray(sd)
            ? {
                port: sd[0] || "",
                category: sd[1] || "",
                removed: Boolean(sd[2]),
                itemClass: sd[3] || "",
                missileClass: sd[4] || "",
                missileRemoved: Boolean(sd[5])
              }
            : sd))
          : [];
        byId.set(s.id, { ...s, slotsData });
      }
      saveSavedLoadouts([...byId.values()], storage);
      stats.savedCount = lo.saved.length;
    }
  }

  return { stats, updatedOverrides };
}

export function applyMobileSnapshotToData(data, snapshot) {
  if (!data || !snapshot) return data;

  // Apply log-detected blueprint normalizedNames to parser.js schema (blueprints.list)
  const logSet = new Set(snapshot.logBlueprintKeys || []);
  const bpList = Array.isArray(data.blueprints?.list) ? data.blueprints.list : [];
  if (logSet.size > 0 && bpList.length > 0) {
    let foundCount = 0;
    for (const item of bpList) {
      const norm = item.normalizedName || item.key;
      if (norm && logSet.has(norm) && !item.found) {
        item.found = true;
        item.foundSource = "log";
        if (!item.foundAtUtc) item.foundAtUtc = snapshot.syncedAt;
      }
      if (item.found) foundCount++;
    }
    data.blueprints.foundCount = foundCount;
  }

  const dash = snapshot.dash;
  if (!dash) return data;

  if (dash.ver) {
    data.meta.dbVersion = dash.ver;
    if (!data.meta.branch) data.meta.branch = dash.ver;
  }
  if (dash.cl) data.meta.changelist = dash.cl;
  if (dash.vk) data.meta.versionKey = dash.vk;

  if (typeof dash.m === "number" || typeof dash.h === "number") {
    const totalMin = typeof dash.m === "number" ? dash.m : Math.round((dash.h || 0) * 600) / 10;
    data.playtime.totalMinutes = totalMin;
    data.playtime.totalHours = Math.round((totalMin / 60) * 100) / 100;
    data.playtime.sessionCount = dash.s || 0;
    data.playtime.avgMinutes = dash.avg || 0;
    data.playtime.longestMinutes = dash.max || 0;
  }
  if (Array.isArray(dash.ct)) {
    const [acc, comp, fail] = dash.ct;
    data.contracts.acceptedCount = acc || 0;
    data.contracts.completedCount = comp || 0;
    data.contracts.failedCount = fail || 0;
    data.contracts.completionRate = acc ? Math.round((comp / acc) * 1000) / 10 : 0;
  }
  if (Array.isArray(dash.top)) {
    data.contracts.topContracts = dash.top.map((r) => {
      // Supports new 6-tuple [title, enTitle, acc, comp, fail, bpDrops] and legacy 5-tuple
      if (r.length >= 6) {
        return {
          title: r[0] || "",
          enTitle: r[1] || r[0] || "",
          accepted: r[2] || 0,
          completed: r[3] || 0,
          failed: r[4] || 0,
          bpDrops: r[5] || 0
        };
      }
      return {
        title: r[0] || "",
        enTitle: r[0] || "",
        accepted: r[1] || 0,
        completed: r[2] || 0,
        failed: r[3] || 0,
        bpDrops: r[4] || 0
      };
    });
  }
  if (Array.isArray(dash.sh)) {
    data.career.ships = dash.sh.map((r) => ({ name: r[0] || "", count: r[1] || 0 }));
  }
  if (dash.sys && typeof dash.sys === "object") {
    data.career.systems = { ...dash.sys };
  }
  data.meta.mobileSyncedAt = snapshot.syncedAt;
  return data;
}
