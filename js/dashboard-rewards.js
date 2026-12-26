// Pure zero-DOM helpers for the Game Log Dashboard:
// - SCMDB contract reward catalog compilation & reward lookup (exact, template, custom override)
// - Game version hotfix matcher (Game.log Changelist -> SCMDB release version)
// - Wolf MFD bridge summary & contract-name payload builders

export function compileContractRewardsCatalog(rawCatalog) {
  if (!rawCatalog || typeof rawCatalog !== "object") return null;
  const compiledTemplates = (rawCatalog.templates || [])
    .map((t) => {
      try {
        return { ...t, re: new RegExp(t.pattern, "i") };
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  return { ...rawCatalog, _compiledTemplates: compiledTemplates };
}

export function formatDisplayVersion(meta, contractRewardsCatalog = null) {
  if (!meta || !meta.branch) return { text: "尚未載入 Log", title: "" };
  const cl = String(meta.changelist || "").trim();
  const catVer = String(contractRewardsCatalog?.version || "");
  if (cl && catVer && catVer.includes(cl)) {
    const clean = catVer
      .replace(new RegExp(`[.\\-_]?${cl}$`), "")
      .replace(/-live$/i, "-LIVE")
      .replace(/-ptu$/i, "-PTU");
    return {
      text: `${clean} (${cl})`,
      title: `Game.log 原始分支：${meta.branch} · Changelist ${cl}`
    };
  }
  return {
    text: cl ? `${meta.branch} (${cl})` : meta.branch,
    title: ""
  };
}

export function lookupContractReward(
  title,
  { enTitle = "", locIndex = null, contractRewardsCatalog = null, contractRewards = null } = {}
) {
  const resolvedEn = enTitle || (locIndex ? locIndex.resolveContractTitle(title).enTitle : "");
  const primaryTitle = resolvedEn || title;
  const key = String(primaryTitle || "").trim().toLowerCase();
  const rawKey = String(title || "").trim().toLowerCase();
  const customVal = contractRewards && (contractRewards[key] ?? contractRewards[rawKey]);
  let dbMatch = null;
  if (contractRewardsCatalog && key) {
    const tryLookup = (tStr) => {
      const k = String(tStr || "").trim().toLowerCase();
      if (!k) return null;
      let m = contractRewardsCatalog.exact?.[k] || null;
      if (!m && Array.isArray(contractRewardsCatalog._compiledTemplates)) {
        for (const tpl of contractRewardsCatalog._compiledTemplates) {
          if (tpl.re.test(tStr)) {
            m = tpl;
            break;
          }
        }
      }
      if (!m) {
        const stripped = k.replace(/\s*[-–(].*$/, "").trim();
        if (stripped && stripped !== k) m = contractRewardsCatalog.exact?.[stripped] || null;
      }
      return m;
    };
    dbMatch = tryLookup(primaryTitle) || (rawKey !== key ? tryLookup(title) : null);
  }
  const hasCustom = typeof customVal === "number" && !Number.isNaN(customVal) && customVal >= 0;
  const unit = hasCustom ? customVal : (dbMatch ? dbMatch.avg : 0);
  return {
    key,
    enTitle: resolvedEn,
    unit,
    min: dbMatch ? dbMatch.min : 0,
    max: dbMatch ? dbMatch.max : 0,
    avg: dbMatch ? dbMatch.avg : 0,
    isRange: !!(dbMatch && dbMatch.min !== dbMatch.max),
    isCustom: hasCustom,
    matched: hasCustom || !!dbMatch
  };
}

export function buildWolfMfdContractNames(data, locIndex = null) {
  const ct = data?.contracts || {};
  const contractNames = [];
  const seen = new Set();
  for (const c of [...(ct.topContracts || []), ...(ct.history || [])]) {
    if (!c?.title || seen.has(c.title)) continue;
    seen.add(c.title);
    const enTitle = c.enTitle || (locIndex ? locIndex.resolveContractTitle(c.title).enTitle : "");
    contractNames.push({ title: c.title, enTitle: enTitle || "" });
    if (contractNames.length >= 500) break;
  }
  return contractNames;
}

export function buildWolfMfdSummaryPayload(data, estimatedIncomeAuec = null) {
  const ct = data?.contracts || {};
  const byContract = new Map();
  for (const b of data?.blueprints?.list || []) {
    if (!b.droppedByContract || !b.name) continue;
    if (!byContract.has(b.droppedByContract)) byContract.set(b.droppedByContract, []);
    byContract.get(b.droppedByContract).push({ name: b.name, found: Boolean(b.found) });
  }
  const contractBlueprintDrops = [...byContract.entries()]
    .slice(0, 200)
    .map(([contract, blueprints]) => ({ contract, blueprints: blueprints.slice(0, 50) }));

  return {
    blueprintsObtained: data?.blueprints?.foundCount ?? null,
    blueprintsTotal: data?.blueprints?.totalCount ?? null,
    contractsAccepted: ct.acceptedCount ?? null,
    contractsCompleted: ct.completedCount ?? null,
    contractsFailed: ct.failedCount ?? null,
    estimatedIncomeAuec: typeof estimatedIncomeAuec === "number" && !Number.isNaN(estimatedIncomeAuec)
      ? estimatedIncomeAuec
      : null,
    playtimeHours: data?.playtime?.totalHours ?? null,
    blueprintNames: (data?.blueprints?.list || []).filter((b) => b.found).map((b) => b.name).slice(0, 200),
    contractBlueprintDrops
  };
}
