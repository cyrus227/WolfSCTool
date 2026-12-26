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

const MODE_LABELS = {
  scm: "SCM 戰鬥",
  nav: "NAV 躍遷",
  sneak_scm: "潛行 SCM",
  sneak_nav: "潛行 NAV"
};

function cloneSlotsShallow(slots) {
  return (slots || []).map((s) => ({ ...s }));
}

export function buildCompareChoices({ ship, rules = [], savedLoadouts = [] } = {}) {
  const choices = [];
  if (ship) {
    choices.push({ id: "current", group: "目前艦船", label: `目前編輯中（${ship.name}）` });
    choices.push({ id: "stock", group: "目前艦船", label: `${ship.name} · 原廠配裝 (Stock)` });
    for (const r of rules) {
      choices.push({
        id: `rule:${r.id}`,
        group: "規則預設自動配裝",
        label: `${ship.name} · 規則：${r.name}`
      });
    }
  }
  for (const rec of savedLoadouts) {
    if (!rec?.id || !rec?.shipClass) continue;
    choices.push({
      id: `saved:${rec.id}`,
      group: "已儲存配裝（含跨艦船）",
      label: `${rec.name}（${rec.shipName || rec.shipClass}）`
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
    label = `目前配裝`;
    subLabel = `${ship.name} · ${fallbackRule?.name || "--"}`;
  } else if (choiceId === "stock") {
    if (!ship) return null;
    targetShip = ship;
    resolvedSlots = extractShipSlots(ship, itemMaps);
    label = `原廠配裝 (Stock)`;
    subLabel = `${ship.name} · 原廠預設`;
  } else if (choiceId.startsWith("rule:")) {
    if (!ship) return null;
    const rid = choiceId.slice(5);
    const rule = rules.find((r) => r.id === rid) || fallbackRule;
    if (!rule) return null;
    targetShip = ship;
    resolvedRule = rule;
    resolvedSlots = autoBuildShip(ship, itemMaps, rule);
    label = `規則：${rule.name}`;
    subLabel = `${ship.name} · 自動配裝`;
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
    subLabel = `${targetShip.name} · ${rec.ruleName || resolvedRule?.name || "自訂"}`;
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

export const COMPARE_METRICS = [
  {
    key: "sustainedDps",
    group: "火力與武器",
    label: "持續 DPS",
    higherBetter: true,
    get: (s) => Math.round(s.stats.sustainedDps || 0),
    fmt: (v) => fmtNum(v)
  },
  {
    key: "burstDps",
    group: "火力與武器",
    label: "爆發 DPS",
    higherBetter: true,
    get: (s) => Math.round(s.stats.burstDps || 0),
    fmt: (v) => fmtNum(v)
  },
  {
    key: "wpnEffPct",
    group: "火力與武器",
    label: "武器電容效率",
    higherBetter: true,
    get: (s) => s.stats.hasEnergyCap ? (s.stats.wpnEffPct ?? 0) : null,
    fmt: (v) => (v === null ? "—" : `${v}%`),
    fmtDelta: (d) => `${d > 0 ? "+" : ""}${d}%`
  },
  {
    key: "alpha",
    group: "火力與武器",
    label: "單發 Alpha",
    higherBetter: true,
    get: (s) => Math.round(s.stats.alpha || 0),
    fmt: (v) => fmtNum(v)
  },
  {
    key: "missileDmg",
    group: "火力與武器",
    label: "飛彈總傷害",
    higherBetter: true,
    get: (s) => Math.round(s.stats.missileDmg || 0),
    fmt: (v, snap) => `${fmtNum(v)} (${snap.stats.missileTotalCount || 0}枚)`
  },
  {
    key: "shieldHp",
    group: "防禦與系統",
    label: "護盾總 HP",
    higherBetter: true,
    get: (s) => Math.round(s.stats.shieldHp || 0),
    fmt: (v) => fmtNum(v)
  },
  {
    key: "shieldRegen",
    group: "防禦與系統",
    label: "護盾回充 (hp/s)",
    higherBetter: true,
    get: (s) => Math.round(s.stats.shieldRegen || 0),
    fmt: (v) => fmtNum(v)
  },
  {
    key: "shieldFullCharge",
    group: "防禦與系統",
    label: "護盾滿充時間",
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
    group: "防禦與系統",
    label: "預估散熱負載",
    higherBetter: false,
    get: (s) => (s.sim.coolingLoadPct == null ? null : Math.round(s.sim.coolingLoadPct)),
    fmt: (v) => (v === null ? "--" : `${v}%`),
    fmtDelta: (d) => `${d > 0 ? "+" : ""}${d}%`
  },
  {
    key: "totalGen",
    group: "防禦與系統",
    label: "電力配置（已用 / 總計）",
    higherBetter: null,
    get: (s) => s.sim.totalGen || 0,
    fmt: (_v, snap) => `${snap.sim.used} / ${snap.sim.totalGen}`,
    fmtDelta: (d) => `${d > 0 ? "+" : ""}${d} pip`
  },
  {
    key: "aimAssist",
    group: "防禦與系統",
    label: "Aim-Assist 距離",
    higherBetter: true,
    get: (s) => Math.round(s.sim.aimAssist || 0),
    fmt: (v) => `${fmtNum(v)} m`,
    fmtDelta: (d) => `${d > 0 ? "+" : ""}${fmtNum(d)} m`
  },
  {
    key: "estEm",
    group: "訊號與機動",
    label: "預估 EM 訊號",
    higherBetter: false,
    get: (s) => Math.round(s.sim.estEm || 0),
    fmt: (v) => fmtNum(v)
  },
  {
    key: "estIr",
    group: "訊號與機動",
    label: "預估 IR 訊號",
    higherBetter: false,
    get: (s) => Math.round(s.sim.estIr || 0),
    fmt: (v) => fmtNum(v)
  },
  {
    key: "csFront",
    group: "訊號與機動",
    label: "截面積 CS (Front)",
    higherBetter: false,
    get: (s) => csFrontVal(s.ship),
    fmt: (v) => fmtNum(v)
  },
  {
    key: "qtSpeed",
    group: "訊號與機動",
    label: "躍遷極速",
    higherBetter: true,
    get: (s) => (s.stats.qtSpeedKm ? Math.round((s.stats.qtSpeedKm / 1000) * 10) / 10 : 0),
    fmt: (v) => (v ? `${v.toFixed(1)} Mm/s` : "--"),
    fmtDelta: (d) => `${d > 0 ? "+" : ""}${d.toFixed(1)} Mm/s`
  },
  {
    key: "qtRangeGm",
    group: "訊號與機動",
    label: "預估躍遷航程",
    higherBetter: true,
    get: (s) => (s.stats.qtRangeGm ? Math.round(s.stats.qtRangeGm * 10) / 10 : 0),
    fmt: (v) => (v ? `${v.toFixed(1)} Gm` : "--"),
    fmtDelta: (d) => `${d > 0 ? "+" : ""}${d.toFixed(1)} Gm`
  },
  {
    key: "totalCost",
    group: "採購與成本",
    label: "預估採購預算",
    higherBetter: false,
    get: (s) => Math.round(s.route?.totalCost || 0),
    fmt: (v) => `${fmtNum(v)} aUEC`,
    fmtDelta: (d) => `${d > 0 ? "+" : ""}${fmtNum(d)} aUEC`
  },
  {
    key: "hubs",
    group: "採購與成本",
    label: "採購跑點數",
    higherBetter: false,
    get: (s) => s.route?.hubs?.length || 0,
    fmt: (v) => `${v} 站`,
    fmtDelta: (d) => `${d > 0 ? "+" : ""}${d} 站`
  }
];

export function computeMetricDiffs(leftSnap, rightSnap) {
  if (!leftSnap || !rightSnap) return [];
  return COMPARE_METRICS.map((m) => {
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
      label: ls.label || ls.category,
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
  if (slot.removed) return `<span class="meta-sub" style="color:var(--red-text);">已移除（留空）</span>`;
  if (!slot.item) return `<span class="meta-sub">（空槽）</span>`;
  let html = renderCompCellHtml(slot.item, {
    category: slot.category,
    showSourceIcon: false,
    showWrench: false,
    showExtLinks: false
  });
  if (slot.category === "MissileLauncher") {
    const mHtml = slot.missileItem
      ? `<div class="compare-missile-sub">↳ ${slot.missileCount || 0}× S${slot.missileSize || "?"} ${escapeAttr(slot.missileItem.name)}</div>`
      : `<div class="compare-missile-sub" style="color:var(--red-text);">↳ 飛彈已清空</div>`;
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
    if (headL) headL.textContent = `${leftSnap.label}（${leftSnap.ship.name}）`;
    if (headR) headR.textContent = `${rightSnap.label}（${rightSnap.ship.name}）`;

    const badgeEl = $("compare-ship-relation");
    if (badgeEl) {
      const same = leftSnap.ship.className === rightSnap.ship.className;
      badgeEl.textContent = same
        ? `同艦船比較 · ${leftSnap.ship.name} · ${MODE_LABELS[compareMode] || compareMode}`
        : `跨艦船比較 · ${leftSnap.ship.name} vs ${rightSnap.ship.name} · ${MODE_LABELS[compareMode] || compareMode}`;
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
        slotCountEl.textContent = `${slotDiff.diffCount} / ${slotDiff.totalSlots} 個槽位有差異`;
      }
      if (slotBody) {
        slotBody.innerHTML = "";
        const visible = diffOnly ? slotDiff.rows.filter((r) => r.changed) : slotDiff.rows;
        if (!visible.length) {
          slotBody.innerHTML = `<tr><td colspan="3" style="text-align:center;padding:20px;" class="meta-sub">兩套配裝在所有槽位與飛彈上完全一致。</td></tr>`;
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
      showToast("請先選擇一艘艦船，或先儲存至少兩組配裝再進行比較。");
      return;
    }
    const chk = $("compare-diff-only");
    if (chk) chk.checked = diffOnly;
    renderCompareModal();
    openDialog($("compare-modal-backdrop"));
  }

  function bindEvents() {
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
