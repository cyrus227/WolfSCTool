import { prettyLocation } from "./locations.js";

export const SCHEMA_VERSION = 6;

const RX_TS = /^<(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)>/;
const RX_SESSION = /\[Trace\]\s+@session:\s+'([^']+)'/;
const RX_BRANCH = /Branch:\s+(\S+)/;
const RX_CL = /Changelist:\s+(\d+)/;
const RX_DBVER = /<SetDatabaseVersion>\s+Database version:\s+(\S+)/;
const RX_ENVSESS = /\[Trace\]\s+@env_session:\s+'([^']+)'/;
const RX_CHAR = /<AccountLoginCharacterStatus_Character>.*?\bname\s+(\S+)/;
const RX_BP = /<SHUDEvent_OnNotification>\s+Added notification "Received Blueprint:\s*([^"]+?)\s*:?\s*"/;
const RX_CONTRACT = /<SHUDEvent_OnNotification>\s+Added notification "Contract (Accepted|Complete|Failed|Withdrawn|Abandoned):\s*([^"]+?)\s*:?\s*"/;
const RX_INJURY = /<SHUDEvent_OnNotification>\s+Added notification "(Minor|Moderate|Severe) Injury Detected\s*-\s*([^-]+?)\s*-\s*Tier\s*(\d)/;
const RX_CRIME = /<SHUDEvent_OnNotification>\s+Added notification "(CrimeStat Rating Increased|Fine Issued[^"]*|Bounty[^"]*)"/i;
const RX_JURIS = /<SHUDEvent_OnNotification>\s+Added notification "Entered\s+([^"]+?)\s+Jurisdiction/i;
const RX_SHIP = /<Vehicle Control Flow>.*?control token for '([^']+)'/;
const RX_JOINPU = /<Join PU>.*?shard\[([^\]]+)\]/;
const RX_REQLOC = /<RequestLocationInventory>.*?Location\[([^\]]+)\]/;

export function cleanBlueprintName(raw) {
  let s = String(raw || "").trim();
  while (s.endsWith(":") || s.endsWith(" ")) s = s.slice(0, -1).trimEnd();
  return s;
}

export function extractMainVersion(raw) {
  if (!raw) return "";
  const m = /(\d+\.\d+\.\d+)/.exec(String(raw));
  if (m) return m[1];
  const m2 = /(\d+\.\d+)/.exec(String(raw));
  if (m2) return m2[1];
  return String(raw).trim();
}

export function normalizeBlueprintName(raw) {
  return cleanBlueprintName(raw).toLowerCase();
}

function cleanContractTitle(raw) {
  let s = String(raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\[[^\]]*Rep[^\]]*\]/gi, "")
    .replace(/\[BP\]\*?/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  while (s.endsWith(":") || s.endsWith(" ")) s = s.slice(0, -1).trimEnd();
  return s;
}

function prettyShipName(raw) {
  if (!raw) return "";
  let s = String(raw).replace(/_\d+$/, "").replace(/_(GS|Unmanned|Salvage|PU|AI|Rent|Loaner)$/i, "");
  return s.replace(/_/g, " ").replace(/\s+/g, " ").trim();
}

function mapJurisdictionToSystem(juris) {
  const j = String(juris || "").toLowerCase();
  if (j.includes("people") || j.includes("nyx") || j.includes("levski") || j.includes("delamar")) return "Nyx";
  if (j.includes("pyro") || j.includes("rough") || j.includes("headhunter") || j.includes("citizens for prosperity") || j.includes("ungoverned")) return "Pyro";
  if (j.includes("uee") || j.includes("stanton") || j.includes("hurston") || j.includes("crusader") || j.includes("arccorp") || j.includes("microtech")) return "Stanton";
  return "";
}

function mapShardToRegion(shard) {
  const s = String(shard || "").toLowerCase();
  if (s.includes("ape") || s.includes("apse") || s.includes("ap-")) return "亞太 (ASIA / AUS)";
  if (s.includes("use") || s.includes("usw") || s.includes("us-")) return "美洲 (US)";
  if (s.includes("euw") || s.includes("euc") || s.includes("eu-")) return "歐洲 (EU)";
  return "其他區域";
}

export async function parseSingleLogFile(file, locIndex = null) {
  const text = await file.text();
  const lines = text.split(/\r?\n/);

  let sessionId = "";
  let branch = "";
  let changelist = "";
  let dbVersion = "";
  let envSession = "";
  let characterName = "";
  let firstTs = "";
  let lastTs = "";

  const locationsSet = new Set();
  const bpSeen = new Set();
  const blueprintHits = [];
  const contracts = [];
  const shipCounts = {};
  const systemCounts = { Stanton: 0, Pyro: 0, Nyx: 0 };
  const injuries = [];
  const crimes = [];
  const regionCounts = {};
  let cleanExit = false;
  let error30k = 0;
  let lastCompletedContract = null; // { title, tsMs }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length < 10) continue;

    let ts = "";
    if (line.charCodeAt(0) === 60) {
      const mTs = RX_TS.exec(line);
      if (mTs) {
        ts = mTs[1];
        if (!firstTs) firstTs = ts;
        lastTs = ts;
      }
    }

    if (!sessionId && line.includes("@session:")) {
      const m = RX_SESSION.exec(line);
      if (m) sessionId = m[1];
      continue;
    }
    if (!branch && line.includes("Branch:")) {
      const m = RX_BRANCH.exec(line);
      if (m) branch = m[1];
      continue;
    }
    if (!changelist && line.includes("Changelist:")) {
      const m = RX_CL.exec(line);
      if (m) changelist = m[1];
      continue;
    }
    if (!envSession && line.includes("@env_session:")) {
      const m = RX_ENVSESS.exec(line);
      if (m) envSession = m[1];
      continue;
    }
    if (!dbVersion && line.includes("<SetDatabaseVersion>")) {
      const m = RX_DBVER.exec(line);
      if (m) dbVersion = m[1];
      continue;
    }
    if (!characterName && line.includes("AccountLoginCharacterStatus_Character")) {
      const m = RX_CHAR.exec(line);
      if (m) characterName = m[1];
      continue;
    }

    if (line.includes("<SHUDEvent_OnNotification>") && line.includes('Added notification "')) {
      const bpRx = locIndex?.blueprintRx || RX_BP;
      const mBp = bpRx.exec(line);
      if (mBp) {
        const rawClean = cleanBlueprintName(mBp[1]);
        const resolved = locIndex ? locIndex.resolveBlueprintName(rawClean) : rawClean;
        const norm = normalizeBlueprintName(resolved);
        if (norm && !bpSeen.has(norm)) {
          bpSeen.add(norm);
          const nowTs = ts || lastTs;
          const nowMs = Date.parse(nowTs);
          let droppedByContract = "";
          if (lastCompletedContract && !isNaN(nowMs) && Math.abs(nowMs - lastCompletedContract.tsMs) <= 60000) {
            droppedByContract = lastCompletedContract.enTitle || lastCompletedContract.title;
          }
          blueprintHits.push({
            name: resolved,
            rawName: rawClean !== resolved ? rawClean : "",
            normalizedName: norm,
            timestampUtc: nowTs,
            sourceFile: file.name,
            droppedByContract
          });
        }
        continue;
      }

      const ctRx = locIndex?.contractRx || RX_CONTRACT;
      const mCt = ctRx.exec(line);
      if (mCt) {
        const rawAction = String(mCt[1] || "").trim();
        const action = locIndex?.prefixToStatus?.get(rawAction.toLowerCase()) || rawAction;
        const cleanTitle = cleanContractTitle(mCt[2]);
        const locRes = locIndex ? locIndex.resolveContractTitle(cleanTitle) : { displayTitle: cleanTitle, enTitle: "" };
        const title = locRes.displayTitle || cleanTitle;
        const enTitle = locRes.enTitle || "";
        const nowTs = ts || lastTs;
        if (title) {
          contracts.push({ action, title, enTitle, timestampUtc: nowTs, sourceFile: file.name });
          if (action === "Complete") {
            const ms = Date.parse(nowTs);
            if (!isNaN(ms)) lastCompletedContract = { title, enTitle, tsMs: ms };
          }
        }
        continue;
      }
    }

    if (line.includes("Injury Detected -")) {
      const m = RX_INJURY.exec(line);
      if (m) {
        injuries.push({
          severity: m[1],
          bodyPart: m[2].trim(),
          tier: Number(m[3]) || 3,
          timestampUtc: ts || lastTs
        });
      }
      continue;
    }

    if (line.includes('Added notification "CrimeStat') || line.includes('Added notification "Fine Issued')) {
      const m = RX_CRIME.exec(line);
      if (m) {
        const msg = m[1].trim();
        if (!msg.toLowerCase().includes("you've gained") && !msg.toLowerCase().includes("the higher your")) {
          crimes.push({ message: msg, timestampUtc: ts || lastTs, sourceFile: file.name });
        }
      }
      continue;
    }

    if (line.includes("Jurisdiction") && line.includes("Added notification")) {
      const m = RX_JURIS.exec(line);
      if (m) {
        const sys = mapJurisdictionToSystem(m[1]);
        if (sys) systemCounts[sys] = (systemCounts[sys] || 0) + 1;
      }
      continue;
    }

    if (line.includes("<Vehicle Control Flow>")) {
      const m = RX_SHIP.exec(line);
      if (m) {
        const ship = prettyShipName(m[1]);
        if (ship) shipCounts[ship] = (shipCounts[ship] || 0) + 1;
      }
      continue;
    }

    if (line.includes("<Join PU>")) {
      const m = RX_JOINPU.exec(line);
      if (m) {
        const reg = mapShardToRegion(m[1]);
        regionCounts[reg] = (regionCounts[reg] || 0) + 1;
      }
      continue;
    }

    if (line.includes("<SystemQuit>")) {
      cleanExit = true;
      continue;
    }

    if (line.includes("cause=30000")) {
      error30k++;
      continue;
    }

    if (line.includes("<RequestLocationInventory>")) {
      const m = RX_REQLOC.exec(line);
      if (m) {
        const loc = m[1].trim();
        if (loc) locationsSet.add(loc);
      }
      continue;
    }
  }

  let durationMinutes = 0;
  if (firstTs && lastTs) {
    const s = Date.parse(firstTs);
    const e = Date.parse(lastTs);
    if (!isNaN(s) && !isNaN(e) && e >= s) {
      durationMinutes = Math.round(((e - s) / 60000) * 100) / 100;
    }
  }

  const effectiveDbVersion = extractMainVersion(dbVersion || branch || envSession);

  return {
    fileName: file.name,
    size: file.size,
    lastModified: file.lastModified,
    schemaVersion: SCHEMA_VERSION,
    locSig: locIndex ? `${locIndex.lang}_${locIndex.size}_${locIndex.lastModified}` : "",
    session: {
      sessionId: sessionId || `file_${file.name}`,
      fileName: file.name,
      characterName,
      branch,
      changelist,
      dbVersion: effectiveDbVersion,
      startUtc: firstTs,
      endUtc: lastTs,
      durationMinutes,
      cleanExit,
      error30k,
      locationsVisited: Array.from(locationsSet)
    },
    blueprintHits,
    contracts,
    shipCounts,
    systemCounts,
    injuries,
    crimes,
    regionCounts
  };
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function formatLocalDateTime(dateObj) {
  return `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}-${pad2(dateObj.getDate())} ${pad2(dateObj.getHours())}:${pad2(dateObj.getMinutes())}`;
}

export function buildDashboardData(fileEntries, blueprintCatalog, overrides, syncStats = {}, locIndex = null) {
  const sessionById = new Map();
  const bpByNorm = new Map();

  let latestCharacter = "";
  let latestBranch = "";
  let latestChangelist = "";
  let latestDbVersion = "";
  let latestEndTs = "";

  const allContracts = [];
  const shipTotals = new Map();
  const systemTotals = { Stanton: 0, Pyro: 0, Nyx: 0 };
  const injuryPartCounts = new Map();
  const injuryTierCounts = { 1: 0, 2: 0, 3: 0 };
  let totalInjuries = 0;
  const allCrimes = [];
  const regionTotals = new Map();
  const seenSessionsForCareer = new Set();

  for (const fe of fileEntries) {
    if (!fe) continue;
    const s = fe.session;
    const sid = s ? s.sessionId : fe.fileName;
    if (s && s.startUtc) {
      const prev = sessionById.get(s.sessionId);
      if (!prev || s.durationMinutes > prev.durationMinutes) {
        sessionById.set(s.sessionId, s);
      }
      const sDbVer = extractMainVersion(s.dbVersion || s.branch || "");
      if (s.endUtc && s.endUtc >= latestEndTs) {
        latestEndTs = s.endUtc;
        if (s.branch) latestBranch = s.branch;
        if (s.changelist) latestChangelist = s.changelist;
        if (sDbVer) latestDbVersion = sDbVer;
        if (s.characterName) latestCharacter = s.characterName;
      } else {
        if (!latestCharacter && s.characterName) latestCharacter = s.characterName;
        if (!latestBranch && s.branch) latestBranch = s.branch;
        if (!latestChangelist && s.changelist) latestChangelist = s.changelist;
        if (!latestDbVersion && sDbVer) latestDbVersion = sDbVer;
      }
    }

    for (const bp of fe.blueprintHits || []) {
      if (!bp || !bp.normalizedName) continue;
      const prev = bpByNorm.get(bp.normalizedName);
      if (!prev || bp.timestampUtc < prev.timestampUtc || (!prev.droppedByContract && bp.droppedByContract)) {
        bpByNorm.set(bp.normalizedName, {
          ...bp,
          droppedByContract: bp.droppedByContract || (prev && prev.droppedByContract) || ""
        });
      }
    }

    if (!seenSessionsForCareer.has(sid)) {
      seenSessionsForCareer.add(sid);
      for (const c of fe.contracts || []) allContracts.push(c);
      for (const [ship, cnt] of Object.entries(fe.shipCounts || {})) {
        shipTotals.set(ship, (shipTotals.get(ship) || 0) + cnt);
      }
      if (fe.systemCounts) {
        systemTotals.Stanton += fe.systemCounts.Stanton || 0;
        systemTotals.Pyro += fe.systemCounts.Pyro || 0;
        systemTotals.Nyx += fe.systemCounts.Nyx || 0;
      }
      for (const inj of fe.injuries || []) {
        totalInjuries++;
        const t = inj.tier === 1 || inj.tier === 2 ? inj.tier : 3;
        injuryTierCounts[t] = (injuryTierCounts[t] || 0) + 1;
        const part = inj.bodyPart || "Unknown";
        injuryPartCounts.set(part, (injuryPartCounts.get(part) || 0) + 1);
      }
      for (const cr of fe.crimes || []) allCrimes.push(cr);
      for (const [reg, cnt] of Object.entries(fe.regionCounts || {})) {
        regionTotals.set(reg, (regionTotals.get(reg) || 0) + cnt);
      }
    }
  }

  const manualBlueprints = (overrides && overrides.manualBlueprints) || {};

  // Merge Blueprints
  const mergedBp = [];
  const seenNorm = new Set();
  for (const cb of (blueprintCatalog && blueprintCatalog.blueprints) || []) {
    const norm = cb.normalizedName;
    if (!norm) continue;
    seenNorm.add(norm);
    const logHit = bpByNorm.get(norm);
    const man = manualBlueprints[norm];
    let found = Boolean(logHit);
    let foundSource = logHit ? "log" : "none";
    let foundAtUtc = logHit ? logHit.timestampUtc : "";

    if (man && typeof man.found === "boolean") {
      found = man.found;
      if (found && !logHit) {
        foundSource = "manual";
        foundAtUtc = man.updatedUtc || "";
      } else if (!found) {
        foundSource = "none";
      }
    }
    mergedBp.push({
      id: cb.id || norm,
      outputUuid: cb.outputUuid || "",
      name: cb.name,
      normalizedName: norm,
      category: cb.category || "未分類",
      subCategory: cb.subCategory || "",
      source: cb.source || "",
      found,
      foundSource,
      foundAtUtc,
      droppedByContract: (logHit && logHit.droppedByContract) || ""
    });
  }

  for (const [norm, lb] of bpByNorm.entries()) {
    if (seenNorm.has(norm)) continue;
    const man = manualBlueprints[norm];
    const found = man && man.found === false ? false : true;
    mergedBp.push({
      id: norm,
      outputUuid: "",
      name: lb.name,
      normalizedName: norm,
      category: "Log 發現",
      subCategory: "",
      source: lb.sourceFile,
      found,
      foundSource: found ? "log" : "none",
      foundAtUtc: lb.timestampUtc,
      droppedByContract: lb.droppedByContract || ""
    });
  }

  // Playtime analytics (browser local timezone)
  // Merge consecutive sessions when downtime gap < 5 minutes (summing actual in-game duration only)
  const MERGE_GAP_MS = 5 * 60 * 1000;
  const heatmap = Array.from({ length: 7 }, () => new Array(24).fill(0));
  const weeklyMap = new Map();
  const validSessions = [];
  let totalMin = 0;
  let longestMin = 0;

  const rawAsc = Array.from(sessionById.values())
    .map((s) => {
      const startDt = new Date(s.startUtc);
      const endDt = new Date(s.endUtc);
      return { s, startDt, endDt, startMs: startDt.getTime(), endMs: endDt.getTime() };
    })
    .filter((x) => !isNaN(x.startMs) && !isNaN(x.endMs) && x.endMs >= x.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  const mergedGroups = [];
  for (const seg of rawAsc) {
    const prev = mergedGroups.length > 0 ? mergedGroups[mergedGroups.length - 1] : null;
    if (prev && seg.startMs - prev.endMs < MERGE_GAP_MS) {
      prev.segments.push(seg);
      if (seg.endMs > prev.endMs) {
        prev.endMs = seg.endMs;
        prev.endDt = seg.endDt;
      }
      prev.actualMinutes += Number(seg.s.durationMinutes || 0);
      if (seg.s.branch) prev.branch = seg.s.branch;
      if (seg.s.changelist) prev.changelist = seg.s.changelist;
      prev.latestFileName = seg.s.fileName;
      for (const lc of seg.s.locationsVisited || []) prev.locSet.add(lc);
    } else {
      mergedGroups.push({
        sessionId: seg.s.sessionId,
        startDt: seg.startDt,
        endDt: seg.endDt,
        startMs: seg.startMs,
        endMs: seg.endMs,
        actualMinutes: Number(seg.s.durationMinutes || 0),
        branch: seg.s.branch,
        changelist: seg.s.changelist,
        latestFileName: seg.s.fileName,
        locSet: new Set(seg.s.locationsVisited || []),
        segments: [seg]
      });
    }
  }

  for (const grp of mergedGroups) {
    const dur = Math.round(grp.actualMinutes * 10) / 10;
    if (dur < 1) continue;

    totalMin += dur;
    if (dur > longestMin) longestMin = dur;

    // Distribute each actual in-game segment into 7x24 heatmap (excluding downtime gaps)
    for (const seg of grp.segments) {
      let cursor = new Date(seg.startMs);
      let guard = 0;
      while (cursor < seg.endDt && guard < 200) {
        guard++;
        const nextHour = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), cursor.getHours() + 1, 0, 0, 0);
        const segEnd = seg.endDt < nextHour ? seg.endDt : nextHour;
        const segMin = (segEnd - cursor) / 60000;
        if (segMin > 0) {
          const dow = (cursor.getDay() + 6) % 7; // Mon=0..Sun=6
          heatmap[dow][cursor.getHours()] = Math.round((heatmap[dow][cursor.getHours()] + segMin) * 100) / 100;
        }
        cursor = segEnd;
      }
    }

    // Weekly bucket (Monday start)
    const dowStart = (grp.startDt.getDay() + 6) % 7;
    const monday = new Date(grp.startDt.getFullYear(), grp.startDt.getMonth(), grp.startDt.getDate() - dowStart);
    const weekKey = `${monday.getFullYear()}-${pad2(monday.getMonth() + 1)}-${pad2(monday.getDate())}`;
    const wk = weeklyMap.get(weekKey) || { weekStart: weekKey, label: `${pad2(monday.getMonth() + 1)}/${pad2(monday.getDate())}`, minutes: 0, sessions: 0 };
    wk.minutes = Math.round((wk.minutes + dur) * 10) / 10;
    wk.sessions++;
    weeklyMap.set(weekKey, wk);

    const segCount = grp.segments.length;
    validSessions.push({
      sessionId: grp.sessionId,
      fileName: segCount > 1 ? `${grp.latestFileName} (+${segCount - 1} 段)` : grp.latestFileName,
      segmentCount: segCount,
      branch: extractMainVersion(grp.branch) || grp.branch,
      changelist: grp.changelist,
      startLocal: formatLocalDateTime(grp.startDt),
      endLocal: formatLocalDateTime(grp.endDt),
      durationMinutes: dur,
      locations: Array.from(grp.locSet).map(prettyLocation)
    });
  }

  validSessions.reverse(); // newest first

  const weekly = Array.from(weeklyMap.values()).sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  const avgMinutes = validSessions.length > 0 ? Math.round((totalMin / validSessions.length) * 10) / 10 : 0;
  const versionKey = `${latestBranch || "unknown"}-${latestChangelist || "0"}`;

  // Aggregate Contracts & Blueprint drop counts per contract (merging localized & English variants of same contract)
  const resolveCtEn = (c) => {
    if (c.enTitle) return c.enTitle;
    if (locIndex) {
      const r = locIndex.resolveContractTitle(c.title);
      if (r.enTitle) return r.enTitle;
    }
    return "";
  };
  const bpDropsByKey = new Map();
  for (const bp of bpByNorm.values()) {
    if (bp.droppedByContract) {
      const en = locIndex ? (locIndex.resolveContractTitle(bp.droppedByContract).enTitle || bp.droppedByContract) : bp.droppedByContract;
      const k = en.toLowerCase();
      bpDropsByKey.set(k, (bpDropsByKey.get(k) || 0) + 1);
    }
  }

  let acceptedCount = 0;
  let completedCount = 0;
  let failedCount = 0;
  const contractStatsMap = new Map();
  for (const c of allContracts) {
    if (c.action === "Accepted") acceptedCount++;
    else if (c.action === "Complete") completedCount++;
    else failedCount++;

    const enTitle = resolveCtEn(c);
    if (enTitle && !c.enTitle) c.enTitle = enTitle;
    const canonKey = (enTitle || c.title).toLowerCase();
    const cur = contractStatsMap.get(canonKey) || {
      title: c.title,
      enTitle: enTitle || "",
      accepted: 0,
      completed: 0,
      failed: 0,
      bpDrops: bpDropsByKey.get(canonKey) || 0
    };
    // Prefer displaying localized title when both localized & English runs exist
    if (enTitle && c.title.toLowerCase() !== enTitle.toLowerCase()) {
      cur.title = c.title;
      cur.enTitle = enTitle;
    } else if (enTitle && !cur.enTitle) {
      cur.enTitle = enTitle;
    }
    if (c.action === "Accepted") cur.accepted++;
    else if (c.action === "Complete") cur.completed++;
    else cur.failed++;
    contractStatsMap.set(canonKey, cur);
  }
  const topContracts = Array.from(contractStatsMap.values()).sort((a, b) => (b.completed - a.completed) || (b.accepted - a.accepted));
  allContracts.sort((a, b) => String(b.timestampUtc).localeCompare(String(a.timestampUtc)));

  // Server stability (clean exits vs crashes/30k across raw sessions)
  let rawSessionCount = 0;
  let cleanExitCount = 0;
  let total30k = 0;
  for (const s of sessionById.values()) {
    if ((s.durationMinutes || 0) < 1) continue;
    rawSessionCount++;
    if (s.cleanExit) cleanExitCount++;
    total30k += s.error30k || 0;
  }

  const topShips = Array.from(shipTotals.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const topInjuryParts = Array.from(injuryPartCounts.entries())
    .map(([part, count]) => ({ part, count }))
    .sort((a, b) => b.count - a.count);

  const regions = Array.from(regionTotals.entries())
    .map(([region, count]) => ({ region, count }))
    .sort((a, b) => b.count - a.count);

  allCrimes.sort((a, b) => String(b.timestampUtc).localeCompare(String(a.timestampUtc)));

  return {
    meta: {
      character: latestCharacter,
      branch: latestBranch,
      changelist: latestChangelist,
      dbVersion: latestDbVersion || latestBranch,
      versionKey,
      lastSyncUtc: syncStats.lastSyncUtc || new Date().toISOString(),
      totalFiles: syncStats.totalFiles != null ? syncStats.totalFiles : fileEntries.length,
      skippedFiles: syncStats.skippedFiles || 0,
      newlyParsedFiles: syncStats.newlyParsedFiles || 0,
      catalog: blueprintCatalog
        ? { versionKey: blueprintCatalog.versionKey, fetchedUtc: blueprintCatalog.fetchedUtc, sourceName: blueprintCatalog.sourceName, count: blueprintCatalog.count }
        : { versionKey: "", fetchedUtc: "", sourceName: "尚未載入", count: 0 }
    },
    blueprints: {
      totalCount: mergedBp.length,
      foundCount: mergedBp.filter((b) => b.found).length,
      list: mergedBp
    },
    contracts: {
      acceptedCount,
      completedCount,
      failedCount,
      completionRate: acceptedCount > 0 ? Math.round((completedCount / acceptedCount) * 1000) / 10 : 0,
      topContracts,
      history: allContracts
    },
    career: {
      ships: topShips,
      systems: systemTotals,
      injuries: {
        total: totalInjuries,
        tiers: injuryTierCounts,
        parts: topInjuryParts
      },
      crimes: {
        total: allCrimes.length,
        recent: allCrimes.slice(0, 30)
      },
      stability: {
        rawSessions: rawSessionCount,
        cleanExits: cleanExitCount,
        crashes: Math.max(0, rawSessionCount - cleanExitCount),
        crashRate: rawSessionCount > 0 ? Math.round(((rawSessionCount - cleanExitCount) / rawSessionCount) * 1000) / 10 : 0,
        error30k: total30k,
        regions
      }
    },
    playtime: {
      totalMinutes: Math.round(totalMin * 10) / 10,
      totalHours: Math.round((totalMin / 60) * 100) / 100,
      sessionCount: validSessions.length,
      avgMinutes,
      longestMinutes: Math.round(longestMin * 10) / 10,
      heatmap,
      weekly,
      sessions: validSessions
    }
  };
}
