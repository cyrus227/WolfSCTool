// Side-by-side Loadout Comparison engine & modal controller.
// Pure functions (buildCompareChoices, resolveCompareCandidate, computeMetricDiffs,
// computeSlotDiffs) are zero-DOM and directly unit-tested in Node 22.

import {
  extractShipSlots, autoBuildShip, simulatePower, computeHeadlineStats, computeShoppingRoute
} from "./loadout-engine.js";
import { applySavedLoadoutToSlots } from "./loadout-store.js";
import {
  fmtNum, escapeAttr, renderCompCellHtml, getSlotSortRank, controlBadgeHtml
} from "./loadout-format.js";
import { getPresetDisplayName } from "./loadout-rules.js";
import { t, LANG_CHANGED_EVENT, localizeSlotLabel } from "./i18n.js";

const MODE_LABEL_KEYS = {
  scm: "loadout.modeScm",
  nav: "loadout.modeNav",
  sneak_scm: "loadout.modeSneakScm",
  sneak_nav: "loadout.modeSneakNav"
};

// Live localized power-mode label; evaluated per call so a language
// switch applies immediately (no module-init snapshot).
export function getModeLabel(mode) {
  const key = MODE_LABEL_KEYS[mode];
  return key ? t(key) : mode;
}

function ruleDisplayName(rule) {
  return rule ? getPresetDisplayName(rule) : "--";
}

function savedRuleDisplayName(rec, resolvedRule) {
  if (rec.ruleName) {
    return getPresetDisplayName({ id: rec.ruleId, name: rec.ruleName, builtin: !!rec.ruleId });
  }
  return resolvedRule ? getPresetDisplayName(resolvedRule) : t("loadout.compare.custom");
}

function cloneSlotsShallow(slots) {
  return (slots || []).map((s) => ({ ...s }));
}

export function buildCompareChoices({ ship, rules = [], savedLoadouts = [] } = {}) {
  const choices = [];
  if (ship) {
    choices.push({ id: "current", group: t("loadout.compare.groupCurrent"), label: t("loadout.compare.choiceCurrent", { ship: ship.name }) });
    choices.push({ id: "stock", group: t("loadout.compare.groupCurrent"), label: t("loadout.compare.choiceStock", { ship: ship.name }) });
    for (const r of rules) {
      choices.push({
        id: `rule:${r.id}`,
        group: t("loadout.compare.groupRules"),
        label: t("loadout.compare.choiceRule", { ship: ship.name, name: getPresetDisplayName(r) })
      });
    }
  }
  for (const rec of savedLoadouts) {
    if (!rec?.id || !rec?.shipClass) continue;
    choices.push({
      id: `saved:${rec.id}`,
      group: t("loadout.compare.groupSaved"),
      label: t("loadout.compare.choiceSaved", { name: rec.name, ship: rec.shipName || rec.shipClass })
    });
  }
  return choices;
}

export function resolveCompareCandidate(choiceId, {
  ship,
  slots = [],
  ships = [],
  itemMaps,
  rules = [],
  activeRule,
  savedLoadouts = [],
  manualPipsByMode = {},
  powerMode = "scm"
} = {}) {
  if (!choiceId || !itemMaps) return null;
  const fallbackRule = activeRule || rules[0];

  let targetShip = null;
  let resolvedSlots = null;
  let resolvedRule = fallbackRule;
  let manualPips = null;
  let label = "";
  let subLabel = "";

  if (choiceId === "current") {
    if (!ship) return null;
    targetShip = ship;
    resolvedSlots = cloneSlotsShallow(slots);
    manualPips = manualPipsByMode?.[powerMode] || null;
    label = t("loadout.compare.labelCurrent");
    subLabel = `${ship.name} · ${ruleDisplayName(fallbackRule)}`;
  } else if (choiceId === "stock") {
    if (!ship) return null;
    targetShip = ship;
    resolvedSlots = extractShipSlots(ship, itemMaps);
    label = t("loadout.compare.labelStock");
    subLabel = t("loadout.compare.subStock", { ship: ship.name });
  } else if (choiceId.startsWith("rule:")) {
    if (!ship) return null;
    const rid = choiceId.slice(5);
    const rule = rules.find((r) => r.id === rid) || fallbackRule;
    if (!rule) return null;
    targetShip = ship;
    resolvedRule = rule;
    resolvedSlots = autoBuildShip(ship, itemMaps, rule);
    label = t("loadout.compare.labelRule", { name: getPresetDisplayName(rule) });
    subLabel = t("loadout.compare.subAuto", { ship: ship.name });
  } else if (choiceId.startsWith("saved:")) {
    const sid = choiceId.slice(6);
    const rec = savedLoadouts.find((x) => x.id === sid);
    if (!rec) return null;
    targetShip = ships.find((s) => s.className === rec.shipClass) || (ship?.className === rec.shipClass ? ship : null);
    if (!targetShip) return null;
    resolvedRule = rules.find((r) => r.id === rec.ruleId) || fallbackRule;
    resolvedSlots = extractShipSlots(targetShip, itemMaps);
    const applied = applySavedLoadoutToSlots(resolvedSlots, rec, itemMaps);
    manualPips = applied.manualPipsByMode?.[powerMode] || null;
    label = rec.name;
    subLabel = `${targetShip.name} · ${savedRuleDisplayName(rec, resolvedRule)}`;
  } else {
    return null;
  }

  const sim = simulatePower(targetShip, resolvedSlots, itemMaps, resolvedRule, powerMode, manualPips);
  const stats = computeHeadlineStats(targetShip, resolvedSlots, sim.wpnEfficiency, sim.pips);
  const route = computeShoppingRoute(resolvedSlots, resolvedRule?.routeStrategy || "fewest_stops");
  return {
    id: choiceId,
    label,
    subLabel,
    ship: targetShip,
    rule: resolvedRule,
    slots: resolvedSlots,
    sim,
    stats,
    route
  };
}

function fullChargeSec(stats) {
  if (!stats?.shdOnline || !stats.shieldRegen || !stats.shieldHp) return null;
  return stats.shieldHp / stats.shieldRegen;
}

function csFrontVal(ship) {
  const cs = Array.isArray(ship?.cs) ? ship.cs : [0, 0, 0];
  return Math.round(Number(cs[1]) || 0);
}

const METRIC_DEFS = [
  {
    key: "sustainedDps",
    groupKey: "loadout.compare.groupFirepower",
    labelKey: "loadout.colSustainedDps",
    higherBetter: true,
    get: (s) => Math.round(s.stats.sustainedDps || 0),
    fmt: (v) => fmtNum(v)
  },
  {
    key: "burstDps",
    groupKey: "loadout.compare.groupFirepower",
    labelKey: "loadout.colBurstDps",
    higherBetter: true,
    get: (s) => Math.round(s.stats.burstDps || 0),
    fmt: (v) => fmtNum(v)
  },
  {
    key: "wpnEffPct",
    groupKey: "loadout.compare.groupFirepower",
    labelKey: "loadout.compare.metricWpnEff",
    higherBetter: true,
    get: (s) => s.stats.hasEnergyCap ? (s.stats.wpnEffPct ?? 0) : null,
    fmt: (v) => (v === null ? "—" : `${v}%`),
    fmtDelta: (d) => `${d > 0 ? "+" : ""}${d}%`
  },
  {
    key: "alpha",
    groupKey: "loadout.compare.groupFirepower",
    labelKey: "loadout.colAlpha",
    higherBetter: true,
    get: (s) => Math.round(s.stats.alpha || 0),
    fmt: (v) => fmtNum(v)
  },
  {
    key: "missileDmg",
    groupKey: "loadout.compare.groupFirepower",
    labelKey: "loadout.kpiMissileDmg",
    higherBetter: true,
    get: (s) => Math.round(s.stats.missileDmg || 0),
    fmt: (v, snap) => `${fmtNum(v)} (${t("loadout.compare.missileCountFmt", { count: snap.stats.missileTotalCount || 0 })})`
  },
  {
    key: "shieldHp",
    groupKey: "loadout.compare.groupDefense",
    labelKey: "loadout.compare.metricShieldHp",
    higherBetter: true,
    get: (s) => Math.round(s.stats.shieldHp || 0),
    fmt: (v) => fmtNum(v)
  },
  {
    key: "shieldRegen",
    groupKey: "loadout.compare.groupDefense",
    labelKey: "loadout.compare.metricShieldRegen",
    higherBetter: true,
    get: (s) => Math.round(s.stats.shieldRegen || 0),
    fmt: (v) => fmtNum(v)
  },
  {
    key: "shieldFullCharge",
    groupKey: "loadout.compare.groupDefense",
    labelKey: "loadout.compare.metricShieldFullCharge",
    higherBetter: false,
    get: (s) => {
      const sec = fullChargeSec(s.stats);
      return sec === null ? null : Math.round(sec * 10) / 10;
    },
    fmt: (v) => (v === null ? "--" : `${v.toFixed(1)} s`),
    fmtDelta: (d) => `${d > 0 ? "+" : ""}${d.toFixed(1)} s`
  },
  {
    key: "coolingLoadPct",
    groupKey: "loadout.compare.groupDefense",
    labelKey: "loadout.coolingLoad",
    higherBetter: false,
    get: (s) => (s.sim.coolingLoadPct == null ? null : Math.round(s.sim.coolingLoadPct)),
    fmt: (v) => (v === null ? "--" : `${v}%`),
    fmtDelta: (d) => `${d > 0 ? "+" : ""}${d}%`
  },
  {
    key: "totalGen",
    groupKey: "loadout.compare.groupDefense",
    labelKey: "loadout.compare.metricPowerAlloc",
    higherBetter: null,
    get: (s) => s.sim.totalGen || 0,
    fmt: (_v, snap) => `${snap.sim.used} / ${snap.sim.totalGen}`,
    fmtDelta: (d) => `${d > 0 ? "+" : ""}${d} pip`
  },
  {
    key: "aimAssist",
    groupKey: "loadout.compare.groupDefense",
    labelKey: "loadout.compare.metricAimAssist",
    higherBetter: true,
    get: (s) => Math.round(s.sim.aimAssist || 0),
    fmt: (v) => `${fmtNum(v)} m`,
    fmtDelta: (d) => `${d > 0 ? "+" : ""}${fmtNum(d)} m`
  },
  {
    key: "estEm",
    groupKey: "loadout.compare.groupSignal",
    labelKey: "loadout.compare.metricEstEm",
    higherBetter: false,
    get: (s) => Math.round(s.sim.estEm || 0),
    fmt: (v) => fmtNum(v)
  },
  {
    key: "estIr",
    groupKey: "loadout.compare.groupSignal",
    labelKey: "loadout.compare.metricEstIr",
    higherBetter: false,
    get: (s) => Math.round(s.sim.estIr || 0),
    fmt: (v) => fmtNum(v)
  },
  {
    key: "csFront",
    groupKey: "loadout.compare.groupSignal",
    labelKey: "loadout.compare.metricCsFront",
    higherBetter: false,
    get: (s) => csFrontVal(s.ship),
    fmt: (v) => fmtNum(v)
  },
  {
    key: "qtSpeed",
    groupKey: "loadout.compare.groupSignal",
    labelKey: "loadout.compare.metricQtSpeed",
    higherBetter: true,
    get: (s) => (s.stats.qtSpeedKm ? Math.round((s.stats.qtSpeedKm / 1000) * 10) / 10 : 0),
    fmt: (v) => (v ? `${v.toFixed(1)} Mm/s` : "--"),
    fmtDelta: (d) => `${d > 0 ? "+" : ""}${d.toFixed(1)} Mm/s`
  },
  {
    key: "qtRangeGm",
    groupKey: "loadout.compare.groupSignal",
    labelKey: "loadout.kpiQtRange",
    higherBetter: true,
    get: (s) => (s.stats.qtRangeGm ? Math.round(s.stats.qtRangeGm * 10) / 10 : 0),
    fmt: (v) => (v ? `${v.toFixed(1)} Gm` : "--"),
    fmtDelta: (d) => `${d > 0 ? "+" : ""}${d.toFixed(1)} Gm`
  },
  {
    key: "totalCost",
    groupKey: "loadout.compare.groupCost",
    labelKey: "loadout.compare.metricTotalCost",
    higherBetter: false,
    get: (s) => Math.round(s.route?.totalCost || 0),
    fmt: (v) => `${fmtNum(v)} aUEC`,
    fmtDelta: (d) => `${d > 0 ? "+" : ""}${fmtNum(d)} aUEC`
  },
  {
    key: "hubs",
    groupKey: "loadout.compare.groupCost",
    labelKey: "loadout.compare.metricHubs",
    higherBetter: false,
    get: (s) => s.route?.hubs?.length || 0,
    fmt: (v) => t("loadout.compare.hubsFmt", { count: v }),
    fmtDelta: (d) => t("loadout.compare.hubsFmt", { count: `${d > 0 ? "+" : ""}${d}` })
  }
];

// Getter-backed so group/label always resolve in the active locale,
// including for consumers holding the array across a language switch.
export const COMPARE_METRICS = METRIC_DEFS.map((m) => ({
  ...m,
  get group() { return t(m.groupKey); },
  get label() { return t(m.labelKey); }
}));

export function getCompareMetrics() {
  return COMPARE_METRICS;
}

export function computeMetricDiffs(leftSnap, rightSnap) {
  if (!leftSnap || !rightSnap) return [];
  return getCompareMetrics().map((m) => {
    const leftVal = m.get(leftSnap);
    const rightVal = m.get(rightSnap);
    const leftText = m.fmt(leftVal, leftSnap);
    const rightText = m.fmt(rightVal, rightSnap);

    if (leftVal === null || rightVal === null) {
      return {
        key: m.key,
        group: m.group,
        label: m.label,
        leftVal,
        rightVal,
        leftText,
        rightText,
        delta: null,
        deltaText: "--",
        better: "neutral"
      };
    }

    const delta = Math.round((rightVal - leftVal) * 100) / 100;
    let deltaText = "0";
    if (delta !== 0) {
      deltaText = m.fmtDelta ? m.fmtDelta(delta) : `${delta > 0 ? "+" : ""}${fmtNum(delta)}`;
    }
    let better = "tie";
    if (delta !== 0) {
      if (m.higherBetter === null) better = "neutral";
      else if (m.higherBetter) better = delta > 0 ? "right" : "left";
      else better = delta < 0 ? "right" : "left";
    }

    return {
      key: m.key,
      group: m.group,
      label: m.label,
      leftVal,
      rightVal,
      leftText,
      rightText,
      delta,
      deltaText,
      better
    };
  });
}

function slotItemSig(slot) {
  if (!slot) return "__MISSING__";
  if (slot.removed) return "__REMOVED__";
  return slot.item?.className || slot.item?.name || "__EMPTY__";
}

function slotMissileSig(slot) {
  if (!slot || slot.category !== "MissileLauncher") return "";
  if (slot.removed) return "__REMOVED__";
  if (!slot.missileItem) return "__EMPTY__";
  return `${slot.missileCount || 0}xS${slot.missileSize || 0}:${slot.missileItem.className || slot.missileItem.name}`;
}

export function computeSlotDiffs(leftSnap, rightSnap) {
  if (!leftSnap || !rightSnap) {
    return { sameShip: false, totalSlots: 0, diffCount: 0, rows: [] };
  }
  if (leftSnap.ship.className !== rightSnap.ship.className) {
    return { sameShip: false, totalSlots: 0, diffCount: 0, rows: [] };
  }

  const rightByPort = new Map();
  (rightSnap.slots || []).forEach((s, i) => {
    if (s.port) rightByPort.set(s.port, s);
    rightByPort.set(`__idx_${i}`, s);
  });

  const rows = (leftSnap.slots || []).map((ls, i) => {
    const rs = (ls.port && rightByPort.get(ls.port)) || rightByPort.get(`__idx_${i}`) || null;
    const itemChanged = slotItemSig(ls) !== slotItemSig(rs);
    const missileChanged = slotMissileSig(ls) !== slotMissileSig(rs);
    return {
      port: ls.port || `#${i + 1}`,
      label: localizeSlotLabel(ls.label || ls.category),
      category: ls.category,
      size: ls.size,
      control: ls.control || "",
      leftSlot: ls,
      rightSlot: rs,
      itemChanged,
      missileChanged,
      changed: itemChanged || missileChanged
    };
  }).sort((a, b) => getSlotSortRank(a.leftSlot) - getSlotSortRank(b.leftSlot) || (b.size || 0) - (a.size || 0));

  const diffCount = rows.filter((r) => r.changed).length;
  return { sameShip: true, totalSlots: rows.length, diffCount, rows };
}

function renderSlotCell(slot, itemMaps) {
  if (!slot) return `<span class="meta-sub">--</span>`;
  if (slot.removed) return `<span class="meta-sub" style="color:var(--red-text);">${t("loadout.compare.slotRemoved")}</span>`;
  if (!slot.item) return `<span class="meta-sub">${t("loadout.compare.slotEmpty")}</span>`;
  let html = renderCompCellHtml(slot.item, {
    category: slot.category,
    showSourceIcon: false,
    showWrench: false,
    showExtLinks: false
  });
  if (slot.category === "MissileLauncher") {
    const mHtml = slot.missileItem
      ? `<div class="compare-missile-sub">↳ ${slot.missileCount || 0}× S${slot.missileSize || "?"} ${escapeAttr(slot.missileItem.name)}</div>`
      : `<div class="compare-missile-sub" style="color:var(--red-text);">↳ ${t("loadout.compare.missilesCleared")}</div>`;
    html += mHtml;
  }
  return html;
}

function fillChoiceSelect(selectEl, choices, selectedId) {
  if (!selectEl) return;
  selectEl.innerHTML = "";
  const grouped = new Map();
  for (const c of choices) {
    if (!grouped.has(c.group)) grouped.set(c.group, []);
    grouped.get(c.group).push(c);
  }
  for (const [grp, list] of grouped.entries()) {
    const og = document.createElement("optgroup");
    og.label = grp;
    for (const item of list) {
      const opt = document.createElement("option");
      opt.value = item.id;
      opt.textContent = item.label;
      if (item.id === selectedId) opt.selected = true;
      og.appendChild(opt);
    }
    selectEl.appendChild(og);
  }
  if (selectedId && [...selectEl.options].some((o) => o.value === selectedId)) {
    selectEl.value = selectedId;
  }
}

// Native <dialog> helpers: showModal()/close() feature-detected with a
// .hidden fallback so Node mock-DOM tests never throw. The native `close`
// event (Escape, close buttons, backdrop click) restores .hidden and
// returns focus to the triggering element.
function ensureDialogSync(el) {
  if (!el || el._loCloseBound || typeof el.addEventListener !== "function") return;
  el._loCloseBound = true;
  el.addEventListener("close", () => {
    el.classList.add("hidden");
    const target = el._loReturnFocus;
    el._loReturnFocus = null;
    if (target && typeof target.focus === "function") {
      try { target.focus(); } catch {}
    }
  });
}
function openDialog(el) {
  if (!el) return;
  ensureDialogSync(el);
  if (typeof document !== "undefined" && document.activeElement && document.activeElement !== document.body) {
    el._loReturnFocus = document.activeElement;
  }
  el.classList.remove("hidden");
  if (typeof el.showModal === "function" && !el.open) {
    try { el.showModal(); } catch {}
  }
}
function closeDialog(el) {
  if (!el) return;
  ensureDialogSync(el);
  if (typeof el.close === "function" && el.open) {
    try { el.close(); return; } catch {}
  }
  el.classList.add("hidden");
  const target = el._loReturnFocus;
  el._loReturnFocus = null;
  if (target && typeof target.focus === "function") {
    try { target.focus(); } catch {}
  }
}

export function createCompareModalController(ctx) {
  const { state, $, getActiveRule, showToast } = ctx;
  let leftChoice = "stock";
  let rightChoice = "current";
  let compareMode = "scm";
  let diffOnly = true;

  function pickDefaultChoices(presetRightId = null) {
    const choices = buildCompareChoices({
      ship: state.ship,
      rules: state.rules,
      savedLoadouts: state.savedLoadouts
    });
    const ids = new Set(choices.map((c) => c.id));

    if (presetRightId && ids.has(presetRightId)) {
      leftChoice = ids.has("current") ? "current" : (choices[0]?.id || "");
      rightChoice = presetRightId;
      if (leftChoice === rightChoice && choices.length > 1) {
        leftChoice = choices.find((c) => c.id !== rightChoice)?.id || leftChoice;
      }
      return choices;
    }

    if (state.ship) {
      leftChoice = ids.has("stock") ? "stock" : choices[0]?.id || "";
      rightChoice = ids.has("current") ? "current" : choices[1]?.id || leftChoice;
    } else {
      leftChoice = choices[0]?.id || "";
      rightChoice = choices[1]?.id || leftChoice;
    }
    return choices;
  }

  function renderCompareModal() {
    const choices = buildCompareChoices({
      ship: state.ship,
      rules: state.rules,
      savedLoadouts: state.savedLoadouts
    });
    const selL = $("compare-left-select");
    const selR = $("compare-right-select");
    const selMode = $("compare-mode-select");
    const emptyEl = $("compare-empty-state");
    const contentEl = $("compare-content");

    if (!choices.length) {
      if (emptyEl) emptyEl.classList.remove("hidden");
      if (contentEl) contentEl.classList.add("hidden");
      return;
    }
    if (emptyEl) emptyEl.classList.add("hidden");
    if (contentEl) contentEl.classList.remove("hidden");

    const ids = new Set(choices.map((c) => c.id));
    if (!ids.has(leftChoice)) leftChoice = choices[0].id;
    if (!ids.has(rightChoice)) rightChoice = choices[Math.min(1, choices.length - 1)].id;

    fillChoiceSelect(selL, choices, leftChoice);
    fillChoiceSelect(selR, choices, rightChoice);
    if (selMode) selMode.value = compareMode;

    const resolveOpts = {
      ship: state.ship,
      slots: state.slots,
      ships: state.ships,
      itemMaps: state.itemMaps,
      rules: state.rules,
      activeRule: getActiveRule(),
      savedLoadouts: state.savedLoadouts,
      manualPipsByMode: state.manualPipsByMode,
      powerMode: compareMode
    };
    const leftSnap = resolveCompareCandidate(leftChoice, resolveOpts);
    const rightSnap = resolveCompareCandidate(rightChoice, resolveOpts);
    if (!leftSnap || !rightSnap) return;

    // Header summaries
    const headL = $("compare-col-left-head");
    const headR = $("compare-col-right-head");
    if (headL) headL.textContent = t("loadout.compare.headLabel", { label: leftSnap.label, ship: leftSnap.ship.name });
    if (headR) headR.textContent = t("loadout.compare.headLabel", { label: rightSnap.label, ship: rightSnap.ship.name });

    const badgeEl = $("compare-ship-relation");
    if (badgeEl) {
      const same = leftSnap.ship.className === rightSnap.ship.className;
      badgeEl.textContent = same
        ? t("loadout.compare.relationSame", { ship: leftSnap.ship.name, mode: getModeLabel(compareMode) })
        : t("loadout.compare.relationCross", { left: leftSnap.ship.name, right: rightSnap.ship.name, mode: getModeLabel(compareMode) });
    }

    // KPI metric table
    const metricBody = $("compare-metrics-tbody");
    if (metricBody) {
      metricBody.innerHTML = "";
      const diffs = computeMetricDiffs(leftSnap, rightSnap);
      let lastGroup = "";
      for (const d of diffs) {
        if (d.group !== lastGroup) {
          lastGroup = d.group;
          const gtr = document.createElement("tr");
          gtr.className = "slot-group-row";
          gtr.innerHTML = `<td colspan="4">${escapeAttr(d.group)}</td>`;
          metricBody.appendChild(gtr);
        }
        const tr = document.createElement("tr");
        const deltaCls =
          d.better === "right" ? "cmp-delta-good" :
          d.better === "left" ? "cmp-delta-bad" : "cmp-delta-flat";
        const leftCls = d.better === "left" ? "cmp-val-win" : "";
        const rightCls = d.better === "right" ? "cmp-val-win" : "";
        tr.innerHTML = `
          <td>${escapeAttr(d.label)}</td>
          <td class="mono num-col ${leftCls}">${escapeAttr(d.leftText)}</td>
          <td class="mono num-col ${rightCls}">${escapeAttr(d.rightText)}</td>
          <td class="mono num-col"><span class="cmp-delta ${deltaCls}">${escapeAttr(d.deltaText)}</span></td>
        `;
        metricBody.appendChild(tr);
      }
    }

    // Slot diff table (same ship only)
    const slotWrap = $("compare-slots-section");
    const slotNote = $("compare-cross-ship-note");
    const slotBody = $("compare-slots-tbody");
    const slotCountEl = $("compare-slot-diff-count");
    const slotDiff = computeSlotDiffs(leftSnap, rightSnap);

    if (!slotDiff.sameShip) {
      if (slotWrap) slotWrap.classList.add("hidden");
      if (slotNote) slotNote.classList.remove("hidden");
    } else {
      if (slotWrap) slotWrap.classList.remove("hidden");
      if (slotNote) slotNote.classList.add("hidden");
      if (slotCountEl) {
        slotCountEl.textContent = t("loadout.compare.slotDiffCount", { diff: slotDiff.diffCount, total: slotDiff.totalSlots });
      }
      if (slotBody) {
        slotBody.innerHTML = "";
        const visible = diffOnly ? slotDiff.rows.filter((r) => r.changed) : slotDiff.rows;
        if (!visible.length) {
          slotBody.innerHTML = `<tr><td colspan="3" style="text-align:center;padding:20px;" class="meta-sub">${t("loadout.compare.slotsIdentical")}</td></tr>`;
        } else {
          for (const r of visible) {
            const tr = document.createElement("tr");
            if (r.changed) tr.className = "slot-row is-changed";
            const ctrl = r.category === "WeaponGun" ? controlBadgeHtml(r.control) : "";
            tr.innerHTML = `
              <td>
                <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                  <span class="slot-size-badge">S${r.size || "?"}</span>
                  <span>${escapeAttr(r.label)}</span>
                  ${ctrl}
                </div>
              </td>
              <td>${renderSlotCell(r.leftSlot, state.itemMaps)}</td>
              <td>${renderSlotCell(r.rightSlot, state.itemMaps)}</td>
            `;
            slotBody.appendChild(tr);
          }
        }
      }
    }
  }

  function openCompareModal(presetRightId = null) {
    compareMode = state.powerMode || "scm";
    const choices = pickDefaultChoices(presetRightId);
    if (!choices.length) {
      showToast(t("loadout.compare.toastSelectFirst"));
      return;
    }
    const chk = $("compare-diff-only");
    if (chk) chk.checked = diffOnly;
    renderCompareModal();
    openDialog($("compare-modal-backdrop"));
  }

  function bindEvents() {
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener(LANG_CHANGED_EVENT, () => {
        const el = $("compare-modal-backdrop");
        if (el && (el.open || !el.classList.contains("hidden"))) renderCompareModal();
      });
    }
    const openBtn = $("btn-open-compare");
    if (openBtn) openBtn.onclick = () => openCompareModal();
    const closeBtn = $("btn-close-compare");
    if (closeBtn) closeBtn.onclick = () => closeDialog($("compare-modal-backdrop"));
    const backdrop = $("compare-modal-backdrop");
    if (backdrop) {
      backdrop.onclick = (e) => {
        if (e.target === backdrop) closeDialog(backdrop);
      };
    }
    const selL = $("compare-left-select");
    if (selL) selL.onchange = () => { leftChoice = selL.value; renderCompareModal(); };
    const selR = $("compare-right-select");
    if (selR) selR.onchange = () => { rightChoice = selR.value; renderCompareModal(); };
    const swapBtn = $("btn-compare-swap");
    if (swapBtn) {
      swapBtn.onclick = () => {
        const tmp = leftChoice;
        leftChoice = rightChoice;
        rightChoice = tmp;
        renderCompareModal();
      };
    }
    const selMode = $("compare-mode-select");
    if (selMode) selMode.onchange = () => { compareMode = selMode.value; renderCompareModal(); };
    const chk = $("compare-diff-only");
    if (chk) {
      chk.onchange = () => {
        diffOnly = chk.checked;
        renderCompareModal();
      };
    }
  }

  return { openCompareModal, renderCompareModal, bindEvents };
}
