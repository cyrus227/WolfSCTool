import { prettyLocation } from "./locations.js";

export const SCHEMA_VERSION = 5;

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
const RX_ATTACH = /<AttachmentReceived>\s+Player\[([^\]]+)\]\s+Attachment\[([^,\]]+),\s*([^,\]]+),\s*([^\]]+)\]\s+Status\[([^\]]+)\]\s+Port\[([^\]]+)\]/;
const RX_MOVE = /<Add Inventory Management Move>.*?Type\[([^\]]+)\]\s+SourceInventory\[([^\]]+)\]\s+TargetInventory\[([^\]]+)\]\s+ItemClass\[([^\]]+)\]\s+StoredEntity\[([^\]]+)\]/;
const RX_ADDNEW = /<Update Container Items Add New Item>.*?Class\[([^\]]+)\].*?SourceInventory\[([^\]]+)\]/;
const RX_DROPFROM = /<Inventory Drop From Container>.*?item\s+\[(\d+)\]/;
const RX_CORPSE = /<Adding non kept item[^>]*>\s+Item\s+'([^']+?)\s+-\s+Class\(([^)]+)\)/;
const RX_EQUIP = /<EquipItem>.*?Inventory\[([^\]]+)\]\s+Class\[([^\]]+)\]/;

const IGNORED_CLASSES = new Set([
  "body_01_nomagicpocket",
  "universal_necksock_01",
  "fp_visor",
  "mobiglas_01",
  "carryable_1h_cy_dummy"
]);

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

export function isConsumableClass(cls) {
  if (!cls) return false;
  const low = cls.toLowerCase();
  return (
    low.includes("drink") || low.includes("food") || low.includes("medpen") ||
    low.includes("hemozal") || low.includes("cruz") || low.includes("water") ||
    low.includes("_mag") || low.includes("ammo") || low.includes("vial") ||
    low.includes("flare") || low.includes("grenade") || low.includes("oxypen")
  );
}

export function categorizeItemFallback(cls) {
  if (!cls) return "其他";
  const low = cls.toLowerCase();
  if (/(rifle|smg|pistol|shotgun|sniper|lmg|launcher|knife|weap)/.test(low)) return "個人武器";
  if (/(optics|barrel|ubarrel|mag_|ammo|supp|flhd)/.test(low)) return "配件 / 彈藥";
  if (/(undersuit|helmet|armor|core|arms|legs|backpack|jacket|pants|boots)/.test(low)) return "裝甲 / 服裝";
  if (/(drink|food|medpen|medgun|hemozal|cruz|water)/.test(low)) return "醫療 / 補給";
  if (/(multitool|tractor|mining|salvage|gadget)/.test(low)) return "工具";
  if (/(ore|gem|box|cargo|scu)/.test(low)) return "資源 / 容器";
  return "其他";
}

export function mapOfficialCategory(type, subType, fallbackClass) {
  const t = String(type || "").toLowerCase();
  const st = String(subType || "").toLowerCase();
  if (t === "weaponpersonal") {
    if (/(gadget|utility|salvage|mining)/.test(st)) return "工具";
    return "個人武器";
  }
  if (t === "weaponattachment" || t === "ammobox" || t === "magazine" || t === "missile") return "配件 / 彈藥";
  if (t.startsWith("char_armor") || t.startsWith("char_clothing") || t.includes("undersuit")) return "裝甲 / 服裝";
  if (t === "food" || t === "drink" || t === "medical" || t === "fps_consumable") return "醫療 / 補給";
  if (t === "weapongun" || t === "turret" || t === "turretbase" || t === "bomblauncher" || t === "missilelauncher") return "艦船武器";
  if (t === "shield" || t === "powerplant" || t === "cooler" || t === "quantumdrive" || t === "radar" || t === "jumpdrive") return "艦船組件";
  if (t === "miningmodifier" || t === "weaponmining" || t === "salvagehead" || t === "salvagemodifier" || t === "tractorbeam") return "工業 / 採礦工具";
  if (t === "cargo" || t === "commodity" || t === "container") return "資源 / 容器";
  if (type && type !== "UNDEFINED") return type;
  return categorizeItemFallback(fallbackClass);
}

export function cleanContractTitle(raw) {
  let s = String(raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\[[^\]]*Rep[^\]]*\]/gi, "")
    .replace(/\[BP\]\*?/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  while (s.endsWith(":") || s.endsWith(" ")) s = s.slice(0, -1).trimEnd();
  return s;
}

export function prettyShipName(raw) {
  if (!raw) return "";
  let s = String(raw).replace(/_\d+$/, "").replace(/_(GS|Unmanned|Salvage|PU|AI|Rent|Loaner)$/i, "");
  return s.replace(/_/g, " ").replace(/\s+/g, " ").trim();
}

export function mapJurisdictionToSystem(juris) {
  const j = String(juris || "").toLowerCase();
  if (j.includes("people") || j.includes("nyx") || j.includes("levski") || j.includes("delamar")) return "Nyx";
  if (j.includes("pyro") || j.includes("rough") || j.includes("headhunter") || j.includes("citizens for prosperity") || j.includes("ungoverned")) return "Pyro";
  if (j.includes("uee") || j.includes("stanton") || j.includes("hurston") || j.includes("crusader") || j.includes("arccorp") || j.includes("microtech")) return "Stanton";
  return "";
}

export function mapShardToRegion(shard) {
  const s = String(shard || "").toLowerCase();
  if (s.includes("ape") || s.includes("apse") || s.includes("ap-")) return "亞太 (ASIA / AUS)";
  if (s.includes("use") || s.includes("usw") || s.includes("us-")) return "美洲 (US)";
  if (s.includes("euw") || s.includes("euc") || s.includes("eu-")) return "歐洲 (EU)";
  return "其他區域";
}

export function prettyItemName(cls) {
  if (!cls) return "";
  return cls
    .replace(/_/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join(" ");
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
  let currentLocation = "Unknown";

  const locationsSet = new Set();
  const itemMap = new Map();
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
        currentLocation = m[1].trim();
        if (currentLocation) locationsSet.add(currentLocation);
      }
      continue;
    }

    if (line.includes("<AttachmentReceived>")) {
      const m = RX_ATTACH.exec(line);
      if (m) {
        const itemClass = m[3].trim();
        const entityId = m[4].trim();
        const port = m[6].trim();
        if (itemClass && !IGNORED_CLASSES.has(itemClass.toLowerCase())) {
          const key = entityId || `eq_${itemClass}`;
          itemMap.set(key, {
            entityId: key,
            itemClass,
            displayName: prettyItemName(itemClass),
            category: categorizeItemFallback(itemClass),
            lastLocationCode: "Equipped",
            containerId: port,
            sourceType: "裝備載入",
            lastSeenUtc: ts || lastTs,
            sourceFile: file.name,
            branch,
            status: "active",
            statusReason: ""
          });
        }
      }
      continue;
    }

    if (line.includes("<Inventory Drop From Container>")) {
      const m = RX_DROPFROM.exec(line);
      if (m) {
        const droppedId = m[1].trim();
        const existing = itemMap.get(droppedId);
        if (existing) {
          existing.status = "dropped";
          existing.statusReason = "已丟棄至地面";
          existing.lastSeenUtc = ts || lastTs;
        } else {
          itemMap.set(droppedId, {
            entityId: droppedId,
            itemClass: "",
            displayName: "",
            category: "",
            lastLocationCode: "Unknown",
            containerId: "",
            sourceType: "丟棄",
            lastSeenUtc: ts || lastTs,
            sourceFile: file.name,
            branch,
            status: "dropped",
            statusReason: "已丟棄至地面"
          });
        }
      }
      continue;
    }

    if (line.includes("<Adding non kept item")) {
      const m = RX_CORPSE.exec(line);
      if (m) {
        const fullEntity = m[1].trim();
        const itemClass = m[2].trim();
        if (itemClass && !IGNORED_CLASSES.has(itemClass.toLowerCase())) {
          let numId = fullEntity;
          const lastUs = fullEntity.lastIndexOf("_");
          if (lastUs > 0 && /^\d+$/.test(fullEntity.slice(lastUs + 1))) {
            numId = fullEntity.slice(lastUs + 1);
          }
          const key = itemMap.has(numId) ? numId : fullEntity;
          const prev = itemMap.get(key);
          if (prev) {
            prev.status = "corpse_lost";
            prev.statusReason = "死亡時未保留（疑似遺落）";
            prev.lastSeenUtc = ts || lastTs;
          } else {
            itemMap.set(key, {
              entityId: key,
              itemClass,
              displayName: prettyItemName(itemClass),
              category: categorizeItemFallback(itemClass),
              lastLocationCode: currentLocation || "Unknown",
              containerId: "Corpse",
              sourceType: "死亡遺落",
              lastSeenUtc: ts || lastTs,
              sourceFile: file.name,
              branch,
              status: "corpse_lost",
              statusReason: "死亡時未保留（疑似遺落）"
            });
          }
        }
      }
      continue;
    }

    if (line.includes("<EquipItem>")) {
      const m = RX_EQUIP.exec(line);
      if (m) {
        const oldKey = `${m[2].trim()}@${m[1].trim()}`;
        const oldRec = itemMap.get(oldKey);
        if (oldRec) {
          oldRec.status = "moved_out";
          oldRec.statusReason = "已裝備至身上";
          oldRec.lastSeenUtc = ts || lastTs;
        }
      }
      continue;
    }

    if (line.includes("<Add Inventory Management Move>") && !line.includes("ItemClass[]")) {
      const m = RX_MOVE.exec(line);
      if (m) {
        const moveType = m[1].trim();
        const srcInv = m[2].trim();
        const dstInv = m[3].trim();
        const itemClass = m[4].trim();
        const storedEntity = m[5].trim();
        if (itemClass && itemClass.toLowerCase() !== "null" && !IGNORED_CLASSES.has(itemClass.toLowerCase())) {
          const nowTs = ts || lastTs;
          const locCode = currentLocation || "Unknown";

          if (moveType.toLowerCase() === "drop") {
            const srcKey = storedEntity !== "NULL" && storedEntity ? storedEntity : `${itemClass}@${srcInv}`;
            const rec = itemMap.get(srcKey);
            if (rec) {
              rec.status = "dropped";
              rec.statusReason = "已丟棄至地面";
              rec.lastSeenUtc = nowTs;
            }
            continue;
          }

          if (
            (moveType.toLowerCase() === "move" || moveType.toLowerCase() === "stack") &&
            srcInv !== "INVALID" && dstInv !== "INVALID" && srcInv !== dstInv
          ) {
            const oldRec = itemMap.get(`${itemClass}@${srcInv}`);
            if (oldRec) {
              oldRec.status = "moved_out";
              oldRec.statusReason = "已移至其他容器";
              oldRec.lastSeenUtc = nowTs;
            }
          }

          const container = dstInv !== "INVALID" && dstInv ? dstInv : srcInv;
          const key = storedEntity !== "NULL" && storedEntity ? storedEntity : `${itemClass}@${container}`;
          const isConsumed = moveType.toLowerCase() === "interaction" && isConsumableClass(itemClass);

          itemMap.set(key, {
            entityId: key,
            itemClass,
            displayName: prettyItemName(itemClass),
            category: categorizeItemFallback(itemClass),
            lastLocationCode: locCode,
            containerId: container,
            sourceType: `倉庫互動 (${moveType})`,
            lastSeenUtc: nowTs,
            sourceFile: file.name,
            branch,
            status: isConsumed ? "likely_consumed" : "active",
            statusReason: isConsumed ? "消耗品互動（推測已使用）" : ""
          });
        }
      }
      continue;
    }

    if (line.includes("<Update Container Items Add New Item>")) {
      const m = RX_ADDNEW.exec(line);
      if (m) {
        const itemClass = m[1].trim();
        const srcInv = m[2].trim();
        if (itemClass && !IGNORED_CLASSES.has(itemClass.toLowerCase())) {
          const key = `${itemClass}@${srcInv}`;
          itemMap.set(key, {
            entityId: key,
            itemClass,
            displayName: prettyItemName(itemClass),
            category: categorizeItemFallback(itemClass),
            lastLocationCode: currentLocation || "Unknown",
            containerId: srcInv,
            sourceType: "容器新增",
            lastSeenUtc: ts || lastTs,
            sourceFile: file.name,
            branch,
            status: "active",
            statusReason: ""
          });
        }
      }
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
  const itemsArr = Array.from(itemMap.values());
  for (const it of itemsArr) {
    it.dbVersion = effectiveDbVersion;
  }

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
    items: itemsArr,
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

export function buildDashboardData(fileEntries, blueprintCatalog, itemCatalog, overrides, syncStats = {}, locIndex = null) {
  const sessionById = new Map();
  const bpByNorm = new Map();
  const itemByEntity = new Map();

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

    for (const it of fe.items || []) {
      if (!it || !it.entityId) continue;
      const prev = itemByEntity.get(it.entityId);
      if (!prev || it.lastSeenUtc >= prev.lastSeenUtc) {
        itemByEntity.set(it.entityId, { ...it });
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

  // Latest equipped file
  let latestEquipFile = "";
  let latestEquipTs = "";
  for (const it of itemByEntity.values()) {
    if (it.lastLocationCode === "Equipped" && it.status === "active" && it.lastSeenUtc > latestEquipTs) {
      latestEquipTs = it.lastSeenUtc;
      latestEquipFile = it.sourceFile;
    }
  }

  const latestSessionEndMs = latestEndTs ? Date.parse(latestEndTs) : Date.now();
  const itemCatMap = new Map();
  if (itemCatalog && itemCatalog.items) {
    for (const [k, v] of Object.entries(itemCatalog.items)) {
      itemCatMap.set(k.toLowerCase(), v);
    }
  }

  const dismissedItems = (overrides && overrides.dismissedItems) || {};
  const manualBlueprints = (overrides && overrides.manualBlueprints) || {};
  const manualItems = (overrides && Array.isArray(overrides.manualItems)) ? overrides.manualItems : [];
  const patchRules = (overrides && Array.isArray(overrides.patchRules)) ? overrides.patchRules : [];

  // Determine active patch transition rule for latestBranch (if user answered the patch prompt)
  const latestRule = patchRules.length > 0 ? patchRules[patchRules.length - 1] : null;
  const activeMigrationRule =
    latestRule && latestRule.action === "migrate" && latestRule.residenceCode ? latestRule : null;
  const activeWipeRule =
    latestRule && latestRule.action === "wipe" ? latestRule : null;

  // Collect distinct Main Versions (e.g. 4.9.0, 4.10.0) present in logs, ordered chronologically
  const dbVerSeen = new Map();
  for (const s of sessionById.values()) {
    const dv = extractMainVersion(s.dbVersion || s.branch);
    if (dv) {
      const prevEnd = dbVerSeen.get(dv) || "";
      if (!prevEnd || (s.endUtc && s.endUtc > prevEnd)) dbVerSeen.set(dv, s.endUtc || "");
    }
  }
  const distinctDbVersions = Array.from(dbVerSeen.entries())
    .sort((a, b) => String(a[1]).localeCompare(String(b[1])))
    .map((e) => e[0]);

  // Lifecycle filtering & grouping by (itemClass + location + status)
  const groupMap = new Map();
  for (const it of itemByEntity.values()) {
    if (!it.itemClass) continue;
    if (it.status === "dropped" || it.status === "moved_out") continue;

    let status = it.status || "active";
    let statusReason = it.statusReason || "";
    let locCode = it.lastLocationCode || "Unknown";
    let sourceType = it.sourceType;

    const itemDbVer = extractMainVersion(it.dbVersion || it.branch || "");
    const isOlderPatch = Boolean(latestDbVersion && itemDbVer && itemDbVer.toLowerCase() !== latestDbVersion.toLowerCase());

    // Patch Transition Rule handling for older-patch items
    if (isOlderPatch) {
      if (activeWipeRule) {
        continue;
      }
      if (activeMigrationRule) {
        if (isConsumableClass(it.itemClass) || status === "likely_consumed" || status === "corpse_lost") {
          continue;
        }
        locCode = activeMigrationRule.residenceCode;
        status = "active";
        statusReason = "";
        sourceType = `改版遷移 (${itemDbVer} → ${latestDbVersion})`;
      } else {
        if (status === "active" && locCode === "Equipped" && latestEquipFile && it.sourceFile !== latestEquipFile) {
          continue;
        }
        if (status === "active") {
          status = "old_version";
          statusReason = `舊版本紀錄 (${itemDbVer})`;
        }
      }
    } else {
      if (status === "active" && locCode === "Equipped" && latestEquipFile && it.sourceFile !== latestEquipFile) {
        continue;
      }
    }

    if (status === "active" && isConsumableClass(it.itemClass)) {
      const seenMs = Date.parse(it.lastSeenUtc);
      if (!isNaN(seenMs) && latestSessionEndMs - seenMs > 24 * 3600 * 1000) {
        status = "likely_consumed";
        statusReason = "消耗品超過 24 小時未再出現";
      }
    }

    const likelyGone = status !== "active";
    const bucket = likelyGone ? status : "active";
    const gKey = `${it.itemClass.toLowerCase()}|${locCode.toLowerCase()}|${bucket}`;

    const existing = groupMap.get(gKey);
    if (existing) {
      existing.count++;
      if (it.lastSeenUtc > existing.lastSeenUtc) {
        existing.lastSeenUtc = it.lastSeenUtc;
        existing.sourceType = sourceType;
        existing.sourceFile = it.sourceFile;
      }
    } else {
      const official = itemCatMap.get(it.itemClass.toLowerCase());
      groupMap.set(gKey, {
        entityId: gKey,
        itemClass: it.itemClass,
        displayName: (official && official.name) || it.displayName || prettyItemName(it.itemClass),
        itemUuid: (official && official.uuid) || "",
        category: official ? mapOfficialCategory(official.type, official.subType, it.itemClass) : (it.category || categorizeItemFallback(it.itemClass)),
        lastLocationCode: locCode,
        lastLocationName: prettyLocation(locCode),
        sourceType,
        lastSeenUtc: it.lastSeenUtc,
        sourceFile: it.sourceFile,
        count: 1,
        status,
        statusReason,
        likelyGone,
        isManual: false
      });
    }
  }

  // Merge user's manually added items (e.g., ship components not logged in Game.log)
  for (const mi of manualItems) {
    if (!mi || !mi.id) continue;
    const miVer = extractMainVersion(mi.dbVersion || mi.branch || "");
    const isOlderManual = Boolean(latestDbVersion && miVer && miVer.toLowerCase() !== latestDbVersion.toLowerCase());
    if (isOlderManual && activeWipeRule) continue;

    let locCode = mi.locationCode || "Unknown";
    let srcType = "手動新增";
    if (isOlderManual && activeMigrationRule) {
      locCode = activeMigrationRule.residenceCode;
      srcType = `手動新增 (已遷移)`;
    }

    const gKey = `manual|${mi.id}`;
    groupMap.set(gKey, {
      entityId: gKey,
      manualId: mi.id,
      itemClass: mi.itemClass || mi.displayName || "custom",
      displayName: mi.displayName || mi.itemClass || "未命名物品",
      itemUuid: mi.itemUuid || "",
      category: mi.category || "艦船組件",
      lastLocationCode: locCode,
      lastLocationName: prettyLocation(locCode),
      sourceType: srcType,
      lastSeenUtc: mi.addedUtc || new Date().toISOString(),
      sourceFile: "manual",
      count: Math.max(1, Number(mi.count) || 1),
      status: "active",
      statusReason: "",
      likelyGone: false,
      isManual: true
    });
  }

  const finalItems = [];
  let activeCount = 0;
  let likelyGoneCount = 0;
  let dismissedCount = 0;
  for (const [gKey, g] of groupMap.entries()) {
    if (dismissedItems[gKey] && g.lastSeenUtc <= dismissedItems[gKey]) {
      dismissedCount++;
      continue;
    }
    if (g.likelyGone) likelyGoneCount++;
    else activeCount++;
    finalItems.push(g);
  }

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
      distinctDbVersions,
      activePatchRule: latestRule,
      lastSyncUtc: syncStats.lastSyncUtc || new Date().toISOString(),
      totalFiles: syncStats.totalFiles != null ? syncStats.totalFiles : fileEntries.length,
      skippedFiles: syncStats.skippedFiles || 0,
      newlyParsedFiles: syncStats.newlyParsedFiles || 0,
      catalog: blueprintCatalog
        ? { versionKey: blueprintCatalog.versionKey, fetchedUtc: blueprintCatalog.fetchedUtc, sourceName: blueprintCatalog.sourceName, count: blueprintCatalog.count }
        : { versionKey: "", fetchedUtc: "", sourceName: "尚未載入", count: 0 },
      itemCatalog: itemCatalog
        ? { versionKey: itemCatalog.versionKey, fetchedUtc: itemCatalog.fetchedUtc, sourceName: itemCatalog.sourceName, count: itemCatalog.count }
        : { versionKey: "", fetchedUtc: "", sourceName: "尚未載入", count: 0 }
    },
    blueprints: {
      totalCount: mergedBp.length,
      foundCount: mergedBp.filter((b) => b.found).length,
      list: mergedBp
    },
    items: {
      totalCount: activeCount,
      activeCount,
      likelyGoneCount,
      dismissedCount,
      list: finalItems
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
