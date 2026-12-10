// Star Citizen Localization Pack (user.cfg + data/Localization/<lang>/global.ini)
// 100% local in-browser parser: maps ANY language pack's HUD prefixes, contract titles & blueprint names
// back to canonical English titles for accurate SCMDB rewards and blueprint tracking.

function escapeRe(s) {
  return String(s || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function normalizeLocText(raw) {
  let s = String(raw || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\\n/g, " ")
    .replace(/\[[^\]]*Rep[^\]]*\]/gi, "")
    .replace(/\[BP\]\*?/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  while (s.endsWith(":") || s.endsWith("：") || s.endsWith(" ")) {
    s = s.slice(0, -1).trimEnd();
  }
  return s;
}

export function parseLanguageFromUserCfg(cfgText) {
  const lines = String(cfgText || "").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.replace(/(--|#|\/\/).*$/, "").trim();
    const m = /^g_language\s*=\s*["']?([^"'\s]+)["']?/i.exec(line);
    if (m && m[1]) return m[1].trim();
  }
  return "english";
}

async function getSubDirCI(parentHandle, targetName) {
  const target = targetName.toLowerCase();
  for await (const [name, handle] of parentHandle.entries()) {
    if (handle.kind === "directory" && name.toLowerCase() === target) return handle;
  }
  return null;
}

async function getFileCI(parentHandle, targetName) {
  const target = targetName.toLowerCase();
  for await (const [name, handle] of parentHandle.entries()) {
    if (handle.kind === "file" && name.toLowerCase() === target) return handle;
  }
  return null;
}

export async function readLocalizationFromDirHandle(dirHandle) {
  try {
    let lang = "english";
    const cfgHandle = await getFileCI(dirHandle, "user.cfg");
    if (cfgHandle) {
      const cfgFile = await cfgHandle.getFile();
      lang = parseLanguageFromUserCfg(await cfgFile.text());
    }

    const dataDir = await getSubDirCI(dirHandle, "data");
    if (!dataDir) return null;
    const locDir = await getSubDirCI(dataDir, "Localization");
    if (!locDir) return null;

    let langDir = await getSubDirCI(locDir, lang);
    let actualLang = lang;
    if (!langDir && lang.toLowerCase() !== "english") {
      langDir = await getSubDirCI(locDir, "english");
      actualLang = "english";
    }
    if (!langDir) {
      for await (const [name, handle] of locDir.entries()) {
        if (handle.kind === "directory") {
          const testIni = await getFileCI(handle, "global.ini");
          if (testIni) {
            langDir = handle;
            actualLang = name;
            break;
          }
        }
      }
    }
    if (!langDir) return null;

    const iniHandle = await getFileCI(langDir, "global.ini");
    if (!iniHandle) return null;
    const iniFile = await iniHandle.getFile();
    return {
      lang: actualLang,
      path: `data/Localization/${actualLang}/global.ini`,
      lastModified: iniFile.lastModified || 0,
      size: iniFile.size || 0,
      text: await iniFile.text()
    };
  } catch {
    return null;
  }
}

export async function readLocalizationFromFileList(files) {
  const list = Array.from(files || []);
  let lang = "english";
  const cfgFile = list.find((f) => {
    const p = (f.webkitRelativePath || f.name || "").replace(/\\/g, "/").toLowerCase();
    return p === "user.cfg" || p.endsWith("/user.cfg");
  });
  if (cfgFile) {
    try {
      lang = parseLanguageFromUserCfg(await cfgFile.text());
    } catch {}
  }

  const iniFiles = list.filter((f) => {
    const p = (f.webkitRelativePath || f.name || "").replace(/\\/g, "/").toLowerCase();
    return p.includes("/localization/") && p.endsWith("/global.ini");
  });
  if (!iniFiles.length) return null;

  const langLow = lang.toLowerCase();
  const chosen =
    iniFiles.find((f) => (f.webkitRelativePath || "").replace(/\\/g, "/").toLowerCase().includes(`/localization/${langLow}/global.ini`)) ||
    iniFiles.find((f) => (f.webkitRelativePath || "").replace(/\\/g, "/").toLowerCase().includes("/localization/english/global.ini")) ||
    iniFiles[0];

  const rel = (chosen.webkitRelativePath || chosen.name || "").replace(/\\/g, "/");
  const mLang = /\/localization\/([^/]+)\/global\.ini$/i.exec(rel);
  const actualLang = mLang ? mLang[1] : lang;
  return {
    lang: actualLang,
    path: `data/Localization/${actualLang}/global.ini`,
    lastModified: chosen.lastModified || 0,
    size: chosen.size || 0,
    text: await chosen.text()
  };
}

export function parseGlobalIni(text) {
  const map = new Map();
  const cleanText = String(text || "").replace(/^\uFEFF/, "");
  const lines = cleanText.split(/\r?\n/);
  for (const raw of lines) {
    if (!raw || raw[0] === ";" || raw[0] === "#") continue;
    const eq = raw.indexOf("=");
    if (eq <= 0) continue;
    const k = raw.slice(0, eq).trim().toLowerCase();
    const v = raw.slice(eq + 1).trim();
    if (k && v) map.set(k, v);
  }
  return map;
}

function extractPrefixFromFormat(val) {
  const cleaned = normalizeLocText(val);
  if (!cleaned) return "";
  // Strip trailing format specifier like "%ls", "%s", "%1", "~mission(...)", "{0}"
  const m = /^(.*?)(?:\s*[:：]\s*(?:%[a-z0-9]+|\{[^}]+\}|~[a-z]+\([^)]*\)|\[[^\]]+\]).*|[:：]\s*)$/i.exec(cleaned);
  const pfx = (m ? m[1] : cleaned).trim();
  if (!pfx || pfx.length > 48 || /[%~{}]/.test(pfx)) return "";
  return pfx;
}

export function buildLocalizationIndex(iniInfo, contractsCatalog, blueprintsList) {
  if (!iniInfo?.text) return null;
  const iniMap = parseGlobalIni(iniInfo.text);
  if (!iniMap.size) return null;

  // 1. Contract title reverse-lookup (localized -> canonical English title)
  const contractExact = new Map();
  const contractTemplates = [];
  const locKeys = contractsCatalog?.locKeys || {};
  let mappedContracts = 0;

  for (const [locKey, enTitle] of Object.entries(locKeys)) {
    const rawLoc = iniMap.get(String(locKey).toLowerCase());
    if (!rawLoc) continue;
    const normLoc = normalizeLocText(rawLoc);
    if (!normLoc) continue;
    const lowLoc = normLoc.toLowerCase();
    if (lowLoc === String(enTitle).toLowerCase()) continue;

    if (/(\[[^\]]+\]|~mission\([^)]*\)|%[a-z0-9]+)/i.test(normLoc)) {
      const parts = normLoc.split(/(\[[^\]]+\]|~mission\([^)]*\)|%[a-z0-9]+)/i);
      const pat = "^" + parts.map((p) => (/^(\[[^\]]+\]|~mission\([^)]*\)|%[a-z0-9]+)$/i.test(p) ? ".+?" : escapeRe(p))).join("") + "$";
      try {
        contractTemplates.push({ re: new RegExp(pat, "i"), enTitle, rawLoc: normLoc });
        mappedContracts++;
      } catch {}
    } else {
      if (!contractExact.has(lowLoc)) {
        contractExact.set(lowLoc, enTitle);
        mappedContracts++;
      }
    }
  }

  // 2. Blueprint name reverse-lookup (localized -> canonical English blueprint name)
  const bpExact = new Map();
  let mappedBlueprints = 0;
  for (const bp of blueprintsList || []) {
    const cls = String(bp.outputClass || "").trim().toLowerCase();
    if (!cls || !bp.name) continue;
    const rawLoc = iniMap.get(`item_name${cls}`) || iniMap.get(`item_name_${cls}`);
    if (!rawLoc) continue;
    const normLoc = normalizeLocText(rawLoc);
    if (!normLoc || normLoc.toLowerCase() === bp.name.toLowerCase()) continue;
    if (!bpExact.has(normLoc.toLowerCase())) {
      bpExact.set(normLoc.toLowerCase(), bp.name);
      mappedBlueprints++;
    }
  }

  // 3. Auto-detect localized HUD notification prefixes (Contract Accepted/Complete/Failed/Withdrawn/Abandoned & Received Blueprint)
  const statusPrefixes = {
    Accepted: new Set(["Contract Accepted"]),
    Complete: new Set(["Contract Complete"]),
    Failed: new Set(["Contract Failed"]),
    Withdrawn: new Set(["Contract Withdrawn"]),
    Abandoned: new Set(["Contract Abandoned"])
  };
  const bpPrefixes = new Set(["Received Blueprint"]);

  for (const [k, v] of iniMap.entries()) {
    if (k.includes("contract") || k.includes("mission")) {
      if (k.includes("accept") && (k.includes("notif") || k.includes("hud") || k.includes("toast") || /[:：]\s*%/.test(v))) {
        const p = extractPrefixFromFormat(v);
        if (p) statusPrefixes.Accepted.add(p);
      } else if (k.includes("complet") && (k.includes("notif") || k.includes("hud") || k.includes("toast") || /[:：]\s*%/.test(v))) {
        const p = extractPrefixFromFormat(v);
        if (p) statusPrefixes.Complete.add(p);
      } else if (k.includes("fail") && (k.includes("notif") || k.includes("hud") || k.includes("toast") || /[:：]\s*%/.test(v))) {
        const p = extractPrefixFromFormat(v);
        if (p) statusPrefixes.Failed.add(p);
      } else if (k.includes("withdraw") && (k.includes("notif") || k.includes("hud") || k.includes("toast") || /[:：]\s*%/.test(v))) {
        const p = extractPrefixFromFormat(v);
        if (p) statusPrefixes.Withdrawn.add(p);
      } else if (k.includes("abandon") && (k.includes("notif") || k.includes("hud") || k.includes("toast") || /[:：]\s*%/.test(v))) {
        const p = extractPrefixFromFormat(v);
        if (p) statusPrefixes.Abandoned.add(p);
      }
    }
    if (k.includes("blueprint") && (k.includes("receiv") || k.includes("unlock") || k.includes("grant") || /[:：]\s*%/.test(v))) {
      const p = extractPrefixFromFormat(v);
      if (p) bpPrefixes.add(p);
    }
  }

  // Build combined regexes for fast parsing
  const prefixToStatus = new Map();
  const allStatusPfx = [];
  for (const [st, set] of Object.entries(statusPrefixes)) {
    for (const p of set) {
      prefixToStatus.set(p.toLowerCase(), st);
      allStatusPfx.push(p);
    }
  }
  allStatusPfx.sort((a, b) => b.length - a.length);
  const contractRx = new RegExp(
    `<SHUDEvent_OnNotification>\\s+Added notification "(${allStatusPfx.map(escapeRe).join("|")})\\s*[:：]\\s*([^"]+?)\\s*[:：]?\\s*"`,
    "i"
  );

  const allBpPfx = [...bpPrefixes].sort((a, b) => b.length - a.length);
  const blueprintRx = new RegExp(
    `<SHUDEvent_OnNotification>\\s+Added notification "(?:${allBpPfx.map(escapeRe).join("|")})\\s*[:：]\\s*([^"]+?)\\s*[:：]?\\s*"`,
    "i"
  );

  const knownEnglishExact = contractsCatalog?.exact || {};

  function resolveContractTitle(rawTitle) {
    const cleaned = normalizeLocText(rawTitle);
    if (!cleaned) return { displayTitle: "", enTitle: "" };
    const low = cleaned.toLowerCase();

    // 1. Exact localized match
    if (contractExact.has(low)) {
      return { displayTitle: cleaned, enTitle: contractExact.get(low) };
    }

    // 2. Bilingual community pack format e.g. "中文名稱 (English Name)" or "中文名稱 [English Name]"
    const biMatch = /[\(\[（【]\s*([A-Za-z0-9][A-Za-z0-9\s\-:'&.,/]+)\s*[\)\]）】]/.exec(cleaned);
    if (biMatch) {
      const cand = biMatch[1].trim();
      if (knownEnglishExact[cand.toLowerCase()]) {
        return { displayTitle: cleaned, enTitle: cand };
      }
    }

    // 3. Template localized match
    for (const tpl of contractTemplates) {
      if (tpl.re.test(cleaned)) {
        return { displayTitle: cleaned, enTitle: tpl.enTitle };
      }
    }

    return { displayTitle: cleaned, enTitle: "" };
  }

  function resolveBlueprintName(rawName) {
    const cleaned = normalizeLocText(rawName);
    if (!cleaned) return "";
    const low = cleaned.toLowerCase();
    if (bpExact.has(low)) return bpExact.get(low);
    const biMatch = /[\(\[（【]\s*([A-Za-z0-9][A-Za-z0-9\s\-:'&.,/]+)\s*[\)\]）】]/.exec(cleaned);
    if (biMatch) return biMatch[1].trim();
    return cleaned;
  }

  return {
    lang: iniInfo.lang,
    path: iniInfo.path,
    lastModified: iniInfo.lastModified,
    size: iniInfo.size,
    totalKeys: iniMap.size,
    mappedContracts,
    mappedBlueprints,
    contractRx,
    blueprintRx,
    prefixToStatus,
    resolveContractTitle,
    resolveBlueprintName
  };
}
