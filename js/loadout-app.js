import {
  loadRules, setLootVerseAvailable, getItemSourceTag
} from "./loadout-rules.js";
import {
  buildItemMaps, extractShipSlots,
  autoBuildShip, findBestRadarForSlot, findBestCoolerForSlot, simulatePower, computeHeadlineStats, computeShoppingRoute, getRackSpec
} from "./loadout-engine.js";
import { startVersionWatcher } from "./version-check.js";
import { ERKUL_BM_VERSION, ERKUL_BM_VER_KEY, buildErkulExportPayload, buildErkulBookmarkletHref } from "./erkul-export.js";
import {
  loadSavedLoadouts, loadCart,
  saveLastBuild as saveLastBuildRecord, loadLastBuildRecord, applySavedChangesToSlots
} from "./loadout-store.js";
import {
  fmtNum, formatIsoToLocal, escapeAttr,
  renderExpandedBadgesHtml, renderCompCellHtml,
  summarizeRule, formatSlotStats, getSlotSortRank, controlBadgeHtml
} from "./loadout-format.js";
import { createSwapModalController } from "./loadout-swap-modal.js";
import { createRuleModalController } from "./loadout-rule-modal.js";
import { createCartSavedController } from "./loadout-cart-saved.js";
import { createCompareModalController } from "./loadout-compare.js";
import { exportUnifiedBackup, importUnifiedBackup, formatBackupSummary, downloadBackupJson } from "./backup.js";

const $ = (id) => document.getElementById(id);
const iconSvg = (paths) =>
  `<svg class="icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
const ICON_GEAR = iconSvg('<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/>');
const ICON_ZAP = iconSvg('<path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5z"/>');
const ICON_LOCK = iconSvg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>');
const ICON_POWER = iconSvg('<path d="M12 2.5v9"/><path d="M18.4 6.6a8 8 0 1 1-12.8 0"/>');
let shipOptions = [];
let shipActiveIndex = -1;
async function copyTextToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    showToast("複製失敗：瀏覽器未授權剪貼簿，請手動複製。");
    return false;
  }
}
const state = {
  ships: [],
  itemMaps: null,
  patch: "--",
  rules: loadRules(),
  activeRuleId: "pve",
  ship: null,
  slots: [],
  powerMode: "scm",
  buildMode: "auto", // auto | stock | custom
  collapseSameSlots: true,
  manualPipsByMode: {}, // { scm, nav, sneak_scm, sneak_nav }
  swapSlotId: null,
  swapIsMissile: false,
  swapSort: { key: null, dir: "desc" },
  swapDmgFilter: "all", // all | energy | ballistic | distortion
  swapClassFilter: "all",
  swapGradeFilter: "all",
  lastRoute: { hubs: [], lines: [], totalCost: 0, lootItems: [] },
  lastWpnEfficiency: 1,
  cart: loadCart(),
  cartGroupBy: "hub", // hub | ship
  savedLoadouts: loadSavedLoadouts(),
  editPrio: []
};

function getManualPips(mode = state.powerMode) {
  return state.manualPipsByMode?.[mode] || null;
}

function setManualPips(pips, mode = state.powerMode) {
  if (!state.manualPipsByMode) state.manualPipsByMode = {};
  if (pips) state.manualPipsByMode[mode] = pips;
  else delete state.manualPipsByMode[mode];
}

function clearManualPips(mode = null) {
  if (mode) {
    if (state.manualPipsByMode) delete state.manualPipsByMode[mode];
  } else {
    state.manualPipsByMode = {};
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

// Toast lives in the top layer via popover="manual" so Undo actions stay
// visible above native <dialog> modals. A modal <dialog> also makes every
// node outside it inert (top-layer popovers included), so while a dialog is
// open the toast element is temporarily moved inside the top-most open
// dialog and returned to its original parent on dismiss / dialog close.
// Plain calls keep the original 2800ms behaviour; { onUndo } renders a 5s
// Undo button.
function topOpenDialog() {
  if (typeof document.querySelectorAll !== "function") return null;
  const open = document.querySelectorAll("dialog[open]");
  return open.length ? open[open.length - 1] : null;
}
function placeToast(el) {
  if (!showToast._home) showToast._home = el.parentNode || document.body;
  const host = topOpenDialog() || showToast._home;
  if (host && el.parentNode !== host) host.appendChild(el);
}
function showToast(msg, opts = {}) {
  const el = $("lo-toast");
  if (!el) return;
  const { undoLabel = "復原", onUndo = null, durationMs = null } = opts || {};
  clearTimeout(showToast._t);
  if (!showToast._closeWatch && typeof document.querySelectorAll === "function") {
    showToast._closeWatch = true;
    document.querySelectorAll("dialog").forEach((dlg) => {
      dlg.addEventListener("close", () => {
        // Dialog closed while the toast was hosted inside it: re-home the
        // toast (or move it into the next open dialog) and re-show it so
        // the Undo button stays visible and interactive.
        if (el.parentNode === dlg && !el.classList.contains("hidden")) {
          if (typeof el.hidePopover === "function") {
            try { el.hidePopover(); } catch {}
          }
          placeToast(el);
          if (typeof el.showPopover === "function") {
            try { el.showPopover(); } catch {}
          }
        }
      });
    });
  }
  el.textContent = "";
  const text = document.createElement("span");
  text.textContent = msg;
  el.appendChild(text);
  const dismiss = () => {
    clearTimeout(showToast._t);
    el.classList.add("hidden");
    if (typeof el.hidePopover === "function") {
      try { el.hidePopover(); } catch {}
    }
    if (showToast._home && el.parentNode !== showToast._home) {
      showToast._home.appendChild(el);
    }
  };
  if (typeof onUndo === "function") {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast-undo-btn";
    btn.textContent = undoLabel;
    btn.onclick = () => {
      dismiss();
      onUndo();
      showToast("已復原");
    };
    el.appendChild(btn);
  }
  el.classList.remove("hidden");
  if (typeof el.hidePopover === "function") {
    try { el.hidePopover(); } catch {}
  }
  placeToast(el);
  if (typeof el.showPopover === "function") {
    try { el.showPopover(); } catch {}
  }
  showToast._t = setTimeout(dismiss, durationMs ?? (onUndo ? 5000 : 2800));
}

function getActiveRule() {
  return state.rules.find((r) => r.id === state.activeRuleId) || state.rules[0];
}

const swapModal = createSwapModalController({ state, $, getActiveRule, clearManualPips, renderAll, saveLastBuild, getManualPips });
const ruleModal = createRuleModalController({ state, $, getActiveRule, renderPresets, applyAutoBuild, showToast });
const compareModal = createCompareModalController({ state, $, getActiveRule, showToast });
const cartSaved = createCartSavedController({
  state, $, getActiveRule, getManualPips, selectShip, renderPresets, renderAll, renderPowerAndKpis, saveLastBuild, showToast,
  onCompareSaved: (recId) => compareModal.openCompareModal(`saved:${recId}`)
});

async function loadBuildInfo(fallbackIso) {
  const el = $("site-last-updated");
  try {
    const res = await fetch(`./catalogs/build_info.json?t=${Date.now()}`, { cache: "no-store" });
    if (res.ok) {
      const info = await res.json();
      const sha = info.commitSha ? ` (${info.commitSha})` : "";
      if (el) el.textContent = `${formatIsoToLocal(info.builtUtc)}${sha}`;
      startVersionWatcher(info);
      return;
    }
  } catch {}
  if (el && fallbackIso) el.textContent = formatIsoToLocal(fallbackIso);
  startVersionWatcher();
}

function renderPresets() {
  const bar = $("preset-bar");
  bar.innerHTML = "";
  for (const r of state.rules) {
    const btn = document.createElement("button");
    btn.className = `preset-pill ${r.id === state.activeRuleId ? "active" : ""}`;
    btn.textContent = r.name;
    btn.onclick = () => {
      state.activeRuleId = r.id;
      state.powerMode = r.stealthDualMode ? "sneak_scm" : "scm";
      clearManualPips();
      applyAutoBuild();
    };
    bar.appendChild(btn);
  }
  const addBtn = document.createElement("button");
  addBtn.className = "preset-pill";
  addBtn.textContent = "+ 自訂規則";
  addBtn.onclick = () => ruleModal.openRuleModal(true);
  bar.appendChild(addBtn);

  $("active-rule-summary").textContent = summarizeRule(getActiveRule());
}

function setShipActiveIndex(idx) {
  shipActiveIndex = idx;
  const inp = $("ship-search-input");
  const dd = $("ship-dropdown");
  dd.querySelectorAll(".ship-opt[role='option']").forEach((el, i) => {
    const active = i === idx;
    el.classList.toggle("active", active);
    el.setAttribute("aria-selected", active ? "true" : "false");
    if (active) el.scrollIntoView({ block: "nearest" });
  });
  if (idx >= 0 && shipOptions[idx]) inp.setAttribute("aria-activedescendant", `ship-opt-${idx}`);
  else inp.removeAttribute("aria-activedescendant");
}

function closeShipDropdown() {
  $("ship-dropdown").classList.add("hidden");
  $("ship-search-input").setAttribute("aria-expanded", "false");
  setShipActiveIndex(-1);
}

function renderShipDropdown(query = "") {
  const dd = $("ship-dropdown");
  const inp = $("ship-search-input");
  const q = query.trim().toLowerCase();
  const list = state.ships
    .filter((s) => !q || s.name.toLowerCase().includes(q) || (s.className || "").toLowerCase().includes(q))
    .slice(0, 40);
  shipOptions = list;
  dd.innerHTML = "";
  if (!list.length) {
    dd.innerHTML = `<div class="ship-opt" role="option" aria-disabled="true" aria-selected="false"><span class="ship-opt-meta">找不到符合「${escapeAttr(query)}」的艦船</span></div>`;
    shipActiveIndex = -1;
    inp.removeAttribute("aria-activedescendant");
  } else {
    list.forEach((sh, idx) => {
      const div = document.createElement("div");
      div.id = `ship-opt-${idx}`;
      div.setAttribute("role", "option");
      div.setAttribute("aria-selected", "false");
      div.className = "ship-opt";
      div.innerHTML = `<span><strong>${escapeAttr(sh.name)}</strong></span><span class="ship-opt-meta">S${sh.size} · ${escapeAttr(sh.role || "--")} · ${sh.cargo || 0} SCU</span>`;
      div.onmousedown = (e) => {
        e.preventDefault();
        selectShip(sh);
      };
      div.onmouseenter = () => setShipActiveIndex(idx);
      dd.appendChild(div);
    });
    const selectedIdx = list.findIndex((sh) => state.ship?.className === sh.className);
    setShipActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
  }
  dd.classList.remove("hidden");
  inp.setAttribute("aria-expanded", "true");
}

function selectShip(ship, runAuto = true) {
  state.ship = ship;
  closeShipDropdown();
  $("ship-search-input").value = ship.name;
  $("ship-meta-badges").innerHTML = `
    <span class="pill pill-muted">S${ship.size}</span>
    <span class="pill pill-muted">${ship.role || "--"}</span>
    <span class="pill pill-muted">船員 ${ship.crew || 1}</span>
    <span class="pill pill-muted">${ship.cargo || 0} SCU</span>
    <span class="pill pill-muted">QT 油箱 ${fmtNum(ship.qtFuel)}</span>
  `;
  clearManualPips();
  if (runAuto) {
    applyAutoBuild();
  } else {
    renderAll();
  }
}

function renderBuildSwitch() {
  const btnAuto = $("btn-auto-build");
  const btnStock = $("btn-reset-stock");
  const pill = $("build-tweaked-pill");
  if (btnAuto) btnAuto.classList.toggle("active", state.buildMode === "auto");
  if (btnStock) btnStock.classList.toggle("active", state.buildMode === "stock");
  if (pill) pill.classList.toggle("hidden", state.buildMode !== "custom");
}

function applyAutoBuild() {
  if (!state.ship) return;
  const rule = getActiveRule();
  state.slots = autoBuildShip(state.ship, state.itemMaps, rule);
  state.buildMode = "auto";
  clearManualPips();
  if (rule.stealthDualMode && state.powerMode === "scm") state.powerMode = "sneak_scm";
  renderPresets();
  renderAll();
  saveLastBuild();
}

function resetStock() {
  if (!state.ship) return;
  state.slots = extractShipSlots(state.ship, state.itemMaps);
  state.buildMode = "stock";
  clearManualPips();
  renderAll();
  saveLastBuild();
  showToast("已還原為原廠配置");
}

function renderSlots() {
  const tbody = $("lo-slots-tbody");
  tbody.innerHTML = "";
  const coolerCount = state.slots.filter((s) => s.category === "Cooler").length;

  const orderedSlots = state.slots
    .map((s, origIdx) => ({ s, origIdx, rank: getSlotSortRank(s) }))
    .sort((a, b) =>
      a.rank.order - b.rank.order ||
      a.rank.ctrlOrder - b.rank.ctrlOrder ||
      (Number(b.s.size) || 0) - (Number(a.s.size) || 0) ||
      a.origIdx - b.origIdx
    );

  const baseSlotLabel = (s) => String(s.label || "").replace(/\s*#\d+$/, "");
  const collapseKey = (s, rank) => {
    const itemKey = s.removed ? "__REMOVED__" : (s.item?.className || "__NONE__");
    const mKey = s.category === "MissileLauncher"
      ? `|${s.missileItem?.className || "__NONE__"}|${s.missileCount || 0}|${s.missileSize || 0}|${s.missileEditable !== false}`
      : "";
    return `${s.category}|${s.control || ""}|${s.size}|${!!s.editable}|${itemKey}${mKey}`;
  };

  // Build display entries (either collapsed groups of identical slots or 1-to-1 slots)
  const displayEntries = [];
  if (state.collapseSameSlots) {
    const byKey = new Map();
    for (const entry of orderedSlots) {
      const k = collapseKey(entry.s, entry.rank);
      if (byKey.has(k)) {
        byKey.get(k).slots.push(entry.s);
      } else {
        const rec = { s: entry.s, rank: entry.rank, slots: [entry.s] };
        byKey.set(k, rec);
        displayEntries.push(rec);
      }
    }
  } else {
    for (const entry of orderedSlots) {
      displayEntries.push({ s: entry.s, rank: entry.rank, slots: [entry.s] });
    }
  }

  let lastGroup = null;
  for (const { s, rank, slots: groupSlots } of displayEntries) {
    const cnt = groupSlots.length;
    if (rank.group !== lastGroup) {
      lastGroup = rank.group;
      const gTr = document.createElement("tr");
      gTr.className = "slot-group-row";
      const hasSectionGear = ["weapons", "missiles", "core"].includes(rank.group);
      gTr.innerHTML = `<td colspan="4"><div class="slot-group-inner"><span>${rank.groupLabel}</span>${hasSectionGear ? `<button type="button" class="btn btn-secondary btn-sm slot-group-gear" data-open-rule-section="${rank.group}" title="編輯${rank.groupLabel}規則" aria-label="編輯${rank.groupLabel}規則">${ICON_GEAR}</button>` : ""}</div></td>`;
      const gearBtn = gTr.querySelector("[data-open-rule-section]");
      if (gearBtn) {
        gearBtn.onclick = (e) => {
          e.stopPropagation();
          ruleModal.openRuleModal(false, rank.group);
        };
      }
      tbody.appendChild(gTr);
    }
    const rackChanged = groupSlots.some((x) => x.removed || (x.item?.className !== x.stockItem?.className));
    const missileChanged = s.category === "MissileLauncher" && groupSlots.some((x) => x.missileItem?.className !== x.stockMissile?.className);
    const changed = rackChanged;
    const tr = document.createElement("tr");
    const canSwapMain = !!s.editable;
    const canSwapMissile = s.category === "MissileLauncher" && s.missileEditable !== false;
    const isLockedSlot = !canSwapMain;
    tr.className = `slot-row ${changed ? "is-changed" : ""} ${s.removed ? "is-removed" : ""} ${isLockedSlot ? "is-locked" : ""}`;
    const nameHtml = s.removed
      ? `<span class="removed-badge">已移除</span><em>（空槽 — 原廠 ${escapeAttr(s.stockItem?.name || "")}）</em>`
      : renderCompCellHtml(s.item, s.size, { category: s.category });

    let actionHtml = canSwapMain
      ? ""
      : `<span class="pill pill-muted" title="此槽位在遊戲中為原廠鎖定（Editable: false），無法更換" aria-label="原廠鎖定，無法更換">${ICON_LOCK}</span>`;
    if (s.category === "Cooler" && canSwapMain) {
      actionHtml += ` <button type="button" class="btn btn-secondary btn-sm btn-icon-act" data-act="best-cooler" title="依目前散熱需求，自動最佳化全部冷卻槽（1–N 顆）以最省電力滿足 >= 100% 散熱" aria-label="自動最佳化冷卻器">${ICON_ZAP}</button>`;
    } else if (s.category === "Radar" && canSwapMain) {
      actionHtml += ` <button type="button" class="btn btn-secondary btn-sm btn-icon-act" data-act="best-radar" title="依目前配裝的剩餘電力，自動尋找實際 Aim-Assist 最遠的雷達" aria-label="自動尋找最佳雷達">${ICON_ZAP}</button>`;
    }

    if (changed && !isLockedSlot) {
      const stockTitle = `還原為原廠：${s.stockItem?.name || "--"}`;
      actionHtml += ` <button type="button" class="btn btn-secondary btn-sm btn-icon-act" data-act="stock" title="${escapeAttr(stockTitle)}" aria-label="${escapeAttr(stockTitle)}">↺</button>`;
    }

    const slotLabelHtml = cnt > 1
      ? `${baseSlotLabel(s)}<span class="slot-qty-badge">×${cnt}</span>`
      : s.label;
    const portTitle = groupSlots.map((x) => x.port).filter(Boolean).join(", ");

    if (canSwapMain) {
      tr.tabIndex = 0;
      tr.setAttribute("aria-label", `更換${s.label}組件`);
    }
    tr.innerHTML = `
      <td title="${escapeAttr(portTitle)}" style="white-space:nowrap;">${changed ? '<span class="mod-dot" title="已變更" aria-label="已變更"></span>' : ""}<span class="slot-size-badge">S${s.size}</span>${controlBadgeHtml(s)}${slotLabelHtml}</td>
      <td>${nameHtml}</td>
      <td class="meta-sub" style="color:var(--text);">${formatSlotStats(s, { wpnEfficiency: state.lastWpnEfficiency, ship: state.ship })}</td>
      <td><div class="slot-actions">${actionHtml}</div></td>
    `;

    tr.onclick = (e) => {
      if (e.target.closest("a")) return;
      const btn = e.target.closest("button");
      const act = btn?.dataset?.act || "swap";
      if (act === "stock") {
        for (const gs of groupSlots) {
          gs.removed = false;
          gs.item = gs.stockItem;
          if (gs.category === "MissileLauncher") {
            if (/MSD-/i.test(gs.stockItem?.name || "")) { const spec = getRackSpec(gs.stockItem); gs.missileCount = spec.count; gs.missileSize = spec.mSize; }
            else if (gs.stockMissile?.size) { gs.missileSize = Number(gs.stockMissile.size); }
            if (gs.missileItem && Number(gs.missileItem.size) !== Number(gs.missileSize)) {
              gs.missileItem = gs.stockMissile;
            }
          }
        }
        state.buildMode = "custom";
        clearManualPips();
        renderAll();
        saveLastBuild();
        return;
      }
      if (act === "remove") {
        // If collapsed cooler pair, remove the last one so it auto un-collapses cleanly
        const target = groupSlots[groupSlots.length - 1];
        target.removed = true;
        state.buildMode = "custom";
        clearManualPips();
        renderAll();
        saveLastBuild();
      } else if (act === "best-cooler") {
        const rule = getActiveRule();
        const beforeSim = simulatePower(state.ship, state.slots, state.itemMaps, rule, "scm");
        const best = findBestCoolerForSlot(state.ship, state.slots, groupSlots, state.itemMaps, rule);
        if (!best?.item) {
          showToast("目前允許來源中找不到相容冷卻器");
          return;
        }
        const targetCoolers = best.slots || groupSlots;
        const alreadySame = targetCoolers.every((cs, idx) =>
          idx < best.count
            ? (!cs.removed && cs.item?.className === best.item.className)
            : !!cs.removed
        );
        if (alreadySame) {
          const loadTxt = beforeSim.coolingLoadPct != null ? `負載 ${beforeSim.coolingLoadPct}%` : "未開啟冷卻";
          showToast(`目前冷卻器配置已是最省電選擇（冷卻 ${beforeSim.pips.cooling}p · ${loadTxt}）`);
          return;
        }
        for (let i = 0; i < targetCoolers.length; i++) {
          targetCoolers[i].item = best.item;
          targetCoolers[i].removed = i >= best.count;
        }
        state.buildMode = "custom";
        clearManualPips();
        renderAll();
        saveLastBuild();
        const cntText = targetCoolers.length > 1 ? `${best.count}× ` : "";
        const bestLoadTxt = best.coolLoadPct != null ? `負載 ${best.coolLoadPct}%` : "未開啟冷卻";
        showToast(`已最佳化全部冷卻槽：${cntText}${best.item.name}（冷卻電力 ${beforeSim.pips.cooling}p → ${best.coolPips}p · ${bestLoadTxt}）`);
      } else if (act === "best-radar") {
        const rule = getActiveRule();
        const beforeSim = simulatePower(state.ship, state.slots, state.itemMaps, rule, "scm");
        const best = findBestRadarForSlot(state.ship, state.slots, s, state.itemMaps, rule);
        if (!best?.item) {
          showToast("目前允許來源中找不到相容雷達");
          return;
        }
        if (best.item.className === s.item?.className && !s.removed) {
          showToast(`目前雷達「${s.item.name}」已是剩餘電力下最遠 Aim-Assist（${fmtNum(beforeSim.aimAssist)}m）`);
          return;
        }
        for (const gs of groupSlots) {
          gs.removed = false;
          gs.item = best.item;
        }
        state.buildMode = "custom";
        clearManualPips();
        renderAll();
        saveLastBuild();
        showToast(`已換裝最佳雷達：${best.item.name}（Aim-Assist ${fmtNum(beforeSim.aimAssist)}m → ${fmtNum(best.aim)}m）`);
      } else if (act === "restore") {
        for (const gs of groupSlots) gs.removed = false;
        state.buildMode = "custom";
        clearManualPips();
        renderAll();
        saveLastBuild();
      } else if (canSwapMain) {
        swapModal.openSwapModal(s, false);
      }
    };
    tr.onkeydown = (e) => {
      if (!canSwapMain || e.target.closest("button, a")) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        swapModal.openSwapModal(s, false);
      }
    };
    tbody.appendChild(tr);

    // Indented child row for Missiles under each MissileLauncher (or collapsed rack group)
    if (s.category === "MissileLauncher") {
      const m = s.missileItem;
      const mRemoved = !m;
      const totalMissiles = mRemoved ? 0 : (s.missileCount || 1) * cnt;
      const mTr = document.createElement("tr");
      mTr.className = `slot-row slot-child-row ${missileChanged ? "is-changed" : ""} ${mRemoved ? "is-removed" : ""} ${!canSwapMissile ? "is-locked" : ""}`;
      const mDmgTotal = m?.missile ? fmtNum(Math.round(m.missile.damage * totalMissiles)) : "0";
      const mSig = m?.missile?.signal ? m.missile.signal.slice(0, 2).toUpperCase() : "--";
      const mLock = m?.missile?.lockTime ? `${Number(m.missile.lockTime).toFixed(1)}s` : "--";
      const mStats = mRemoved
        ? "已卸除（0 枚）"
        : m?.missile
          ? `${mSig} · 總傷 ${mDmgTotal} dmg (${totalMissiles}×${fmtNum(Math.round(m.missile.damage))}) · 鎖定 ${mLock}`
          : "--";
      let mAct = canSwapMissile
        ? ""
        : `<span class="pill pill-muted" title="此飛彈槽位在遊戲中為原廠鎖定，無法更換" aria-label="原廠鎖定，無法更換">${ICON_LOCK}</span>`;
      if (missileChanged && canSwapMissile && s.stockMissile && Number(s.stockMissile.size) === Number(s.missileSize)) {
        mAct += ` <button type="button" class="btn btn-secondary btn-sm btn-icon-act" data-act="missile-stock" title="${escapeAttr(`還原為原廠飛彈：${s.stockMissile.name}`)}" aria-label="${escapeAttr(`還原為原廠飛彈：${s.stockMissile.name}`)}">↺</button>`;
      }
      const mLabelHtml = (!mRemoved && cnt > 1)
        ? `飛彈 ×${totalMissiles} <span class="meta-sub">(${cnt}架×${s.missileCount || 1})</span>`
        : `飛彈 ×${totalMissiles}`;
      const mNameHtml = mRemoved
        ? `<span class="removed-badge">已移除</span><em>（空槽 — 原廠 ${escapeAttr(s.stockMissile?.name || "")}）</em>`
        : renderCompCellHtml(m, s.missileSize || 1, { category: "Missile", showGrade: false });
      if (canSwapMissile) {
        mTr.tabIndex = 0;
        mTr.setAttribute("aria-label", "更換飛彈組件");
      }
      mTr.innerHTML = `
        <td style="white-space:nowrap;">${missileChanged ? '<span class="mod-dot" title="已變更" aria-label="已變更"></span>' : ""}<span class="slot-child-arrow">↳</span><span class="slot-size-badge">S${s.missileSize || 1}</span>${mLabelHtml}</td>
        <td>${mNameHtml}</td>
        <td class="meta-sub" style="color:var(--text);">${mStats}</td>
        <td><div class="slot-actions">${mAct}</div></td>
      `;
      mTr.onclick = (e) => {
        if (e.target.closest("a")) return;
        const btn = e.target.closest("button");
        const act = btn?.dataset?.act || "missile";
        if (act === "missile-stock") {
          for (const gs of groupSlots) {
            if (gs.stockMissile) gs.missileItem = gs.stockMissile;
          }
          state.buildMode = "custom";
          renderAll();
          saveLastBuild();
        } else if (canSwapMissile) {
          swapModal.openSwapModal(s, true);
        }
      };
      mTr.onkeydown = (e) => {
        if (!canSwapMissile || e.target.closest("button, a")) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          swapModal.openSwapModal(s, true);
        }
      };
      tbody.appendChild(mTr);
    }
  }
}

function setShipDependentDisabled(disabled) {
  for (const id of ["btn-open-erkul", "btn-open-compare", "btn-quick-save-loadout", "btn-auto-build", "btn-reset-stock", "btn-pwr-auto", "btn-add-all-cart"]) {
    const el = $(id);
    if (el) el.disabled = disabled;
  }
  document.querySelectorAll("#pwr-mode-tabs .mode-tab").forEach((b) => { b.disabled = disabled; });
}

function renderEmptyShipState() {
  state.buildMode = "auto";
  renderBuildSwitch();
  setShipDependentDisabled(true);
  $("ship-meta-badges").innerHTML = `<span class="meta-sub" style="margin:0;">請先搜尋並選擇一艘艦船開始配裝</span>`;
  const quickNames = ["Gladius", "F7C Hornet Mk II", "Guardian MX", "Cutlass Black", "C1 Spirit", "Corsair"];
  const chips = quickNames.map((name) => {
    const ship = state.ships.find((sh) => sh.name === name)
      || state.ships.filter((sh) => sh.name.toLowerCase().includes(name.toLowerCase()))
        .sort((a, b) => a.name.length - b.name.length)[0];
    return ship ? `<button type="button" class="btn btn-secondary btn-sm quick-pick-chip" data-ship-class="${escapeAttr(ship.className)}">${escapeAttr(ship.name)}</button>` : "";
  }).join("");
  $("lo-slots-tbody").innerHTML = `<tr><td colspan="4" style="text-align:center;padding:28px;" class="meta-sub">尚未選擇艦船，請點擊上方搜尋框挑選艦船（或從「我的配裝」載入既有存檔）。${chips ? `<div class="quick-pick-row">${chips}</div>` : ""}</td></tr>`;
  $("lo-slots-tbody").querySelectorAll(".quick-pick-chip").forEach((btn) => {
    btn.onclick = () => {
      const ship = state.ships.find((sh) => sh.className === btn.dataset.shipClass);
      if (ship) selectShip(ship);
    };
  });
  $("lo-route-tbody").innerHTML = "";
  $("lo-loot-box").textContent = "";
  $("route-summary-sub").textContent = "請先選擇艦船";
  $("pwr-pip-list").innerHTML = `<div class="meta-sub" style="grid-column:1/-1;text-align:center;padding:24px 0;">選擇艦船後即可即時模擬電力與 EM</div>`;
  $("pwr-total-val").textContent = "-- / --";
  $("pwr-cool-val").textContent = "--%";
  $("pwr-em-val").textContent = "--";
  if ($("pwr-cs-val")) $("pwr-cs-val").textContent = "--";
  if ($("pwr-aim-val")) $("pwr-aim-val").textContent = "-- m";
  if ($("kpi-cool-load")) $("kpi-cool-load").textContent = "--%";
  if ($("kpi-em-ir")) $("kpi-em-ir").textContent = "EM -- / IR --";
  if ($("pwr-wpn-eff-box")) $("pwr-wpn-eff-box").classList.add("hidden");
  $("pwr-verdict-box").textContent = "";
}

function renderPowerAndKpis() {
  if (!state.ship) {
    renderEmptyShipState();
    return;
  }
  setShipDependentDisabled(false);
  const rule = getActiveRule();
  const sim = simulatePower(state.ship, state.slots, state.itemMaps, rule, state.powerMode, getManualPips());
  const effChanged = Math.abs((state.lastWpnEfficiency ?? 1) - sim.wpnEfficiency) > 0.001;
  state.lastWpnEfficiency = sim.wpnEfficiency;
  const stats = computeHeadlineStats(state.ship, state.slots, sim.wpnEfficiency, sim.pips);
  const route = computeShoppingRoute(state.slots, rule.routeStrategy);

  $("kpi-dps-burst").textContent = fmtNum(stats.burstDps);
  $("kpi-dps-sust").textContent = fmtNum(stats.sustainedDps);
  const effTag = stats.hasEnergyCap ? ` · 效率 ${stats.wpnEffPct}%` : "";
  $("kpi-dps-vel").textContent = !stats.wpnOnline
    ? "武器電源關閉（WPN 0 格）"
    : stats.vels.length
      ? `Σ Alpha ${fmtNum(stats.alpha)}${effTag} · 彈速 ${stats.vels.join(" / ")} m/s ${stats.vels.length === 1 ? "（一致）" : ""}`
      : "無主武器";
  $("kpi-shd-hp").textContent = fmtNum(stats.shieldHp);
  const fullChargeStr = (stats.shieldRegen > 0 && stats.shieldHp > 0)
    ? ` · 滿充 ${(stats.shieldHp / stats.shieldRegen).toFixed(1)}s`
    : "";
  $("kpi-shd-regen").textContent = !stats.shdOnline
    ? "護盾電源關閉（SHD 0 格）"
    : `${fmtNum(stats.shieldRegen)} hp/s 回充${fullChargeStr}`;
  $("kpi-msl-dmg").textContent = fmtNum(stats.missileDmg);
  $("kpi-msl-sub").textContent = `${stats.missileTotalCount} 枚飛彈`;
  $("kpi-qt-range").textContent = stats.qtRangeGm ? stats.qtRangeGm.toFixed(1) : "--";
  const qtMeta = [];
  if (stats.qtSpeedKm) qtMeta.push(`${(stats.qtSpeedKm / 1000).toFixed(1)} Mm/s`);
  if (stats.qtSpool) qtMeta.push(`Spool ${stats.qtSpool}s`);
  $("kpi-qt-info").textContent = `${stats.qtName}${qtMeta.length ? ` · ${qtMeta.join(" · ")}` : ""}`;
  $("kpi-shop-cost").textContent = fmtNum(route.totalCost);
  $("kpi-shop-stops").textContent = route.hubs.length
    ? `${route.hubs.length} 個地點（${route.hubs.join(" + ")}）`
    : "0 個地點（免購買）";

  // Shopping route table
  state.lastRoute = route;
  $("route-strategy-badge").textContent = rule.routeStrategy === "fewest_stops" ? "最少跑點優先" : "最低總價優先";
  $("route-summary-sub").textContent = route.lines.length
    ? `共 ${route.lines.reduce((a, l) => a + l.qty, 0)} 件組件，集中於 ${route.hubs.length} 個地點（${route.hubs.join(" + ")}），總計 ${fmtNum(route.totalCost)} aUEC`
    : "所有裝備皆為原廠或掉落，無須商店採購。";

  const addAllBtn = $("btn-add-all-cart");
  if (addAllBtn) {
    addAllBtn.disabled = route.lines.length === 0 && route.lootItems.length === 0;
  }

  const rTbody = $("lo-route-tbody");
  rTbody.innerHTML = "";
  for (const l of route.lines) {
    const inCart = cartSaved.isInCart(state.ship?.className, l.name);
    const fullItem = state.itemMaps?.byName?.get(String(l.name || "").toLowerCase()) || null;
    const compHtml = fullItem
      ? renderCompCellHtml(fullItem, fullItem.size, { category: fullItem.type, showIcons: false, showCstone: false })
      : `<strong>${escapeAttr(l.name)}</strong>`;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="mono">${l.qty}</td>
      <td>${compHtml}</td>
      <td>${l.shop} <span class="meta-sub">(${l.location})</span></td>
      <td class="mono" style="text-align:right;">${fmtNum(l.unitPrice)}</td>
      <td class="mono" style="text-align:right;"><strong>${fmtNum(l.subtotal)}</strong></td>
      <td style="text-align:center;">
        <button type="button" class="btn ${inCart ? "btn-ghost" : "btn-secondary"} btn-sm" data-add-shop="${escapeAttr(l.name)}">${inCart ? "已加入" : "+ 加入"}</button>
      </td>
    `;
    const btn = tr.querySelector("button[data-add-shop]");
    if (btn) {
      btn.onclick = () => {
        cartSaved.addShopLineToCart(l);
        renderPowerAndKpis();
      };
    }
    rTbody.appendChild(tr);
  }
  if (route.lootItems.length) {
    const itemsHtml = route.lootItems.map((x, idx) => {
      const it = x.item;
      const inCart = cartSaved.isInCart(state.ship?.className, it.name);
      return `
        <div class="loot-acq-item">
          <div style="display:flex;align-items:center;gap:8px;min-width:0;">
            <strong>${x.qty}×</strong>
            ${renderCompCellHtml(it, it.size, { category: it.type, showIcons: false, showCstone: false })}
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${renderExpandedBadgesHtml(it)}
            <button type="button" class="btn ${inCart ? "btn-ghost" : "btn-secondary"} btn-sm" data-add-loot-idx="${idx}">${inCart ? "已加入" : "+ 加入"}</button>
          </div>
        </div>
      `;
    }).join("");
    $("lo-loot-box").innerHTML = `
      <div style="margin-top:8px;">
        <strong>非商店／掉落組件取得地點（不計入預算）：</strong>
        <div class="loot-acq-list">${itemsHtml}</div>
      </div>
    `;
    $("lo-loot-box").querySelectorAll("button[data-add-loot-idx]").forEach((btn) => {
      btn.onclick = () => {
        const entry = route.lootItems[Number(btn.dataset.addLootIdx)];
        if (entry) {
          cartSaved.addLootEntryToCart(entry);
          renderPowerAndKpis();
        }
      };
    });
  } else {
    $("lo-loot-box").textContent = "";
  }

  // Power simulation (sim already computed above for live weapon efficiency)
  if (effChanged) renderSlots();
  document.querySelectorAll("#pwr-mode-tabs .mode-tab").forEach((b) => {
    b.classList.toggle("active", b.dataset.mode === state.powerMode);
  });

  // Dual profile comparison strip for stealth builds (live-synced with per-mode manual pips)
  const dualStrip = $("dual-profile-strip");
  if (rule.stealthDualMode) {
    const sScm = simulatePower(state.ship, state.slots, state.itemMaps, rule, "sneak_scm", getManualPips("sneak_scm"));
    const sNav = simulatePower(state.ship, state.slots, state.itemMaps, rule, "sneak_nav", getManualPips("sneak_nav"));
    const cScm = simulatePower(state.ship, state.slots, state.itemMaps, rule, "scm", getManualPips("scm"));
    dualStrip.classList.remove("hidden");
    dualStrip.innerHTML = `
      <div class="dual-box"><strong>潛行 SCM</strong>EM ~${fmtNum(sScm.estEm)} · ${sScm.used}/${sScm.totalGen}p</div>
      <div class="dual-box"><strong>潛行 NAV</strong>EM ~${fmtNum(sNav.estEm)} · ${sNav.used}/${sNav.totalGen}p</div>
      <div class="dual-box"><strong>自衛戰鬥 SCM</strong>${cScm.used}/${cScm.totalGen}p · ${cScm.coreDeficit === 0 ? "無缺電" : "缺電 -" + cScm.coreDeficit}</div>
    `;
  } else {
    dualStrip.classList.add("hidden");
  }

  const coolerRows = (sim.coolerCols?.length)
    ? sim.coolerCols.map((cc, idx) => ({
        key: cc.key,
        label: sim.coolerCols.length > 1 ? `冷卻 ${idx + 1}\nCOL ${idx + 1}` : "冷卻\nCOL",
        color: "on-cool",
        disabledIn: []
      }))
    : [{ key: "cooling", label: "冷卻\nCOL", color: "on-cool", disabledIn: [] }];

  const isNavMode = state.powerMode === "nav" || state.powerMode === "sneak_nav";
  const rows = [
    { key: "weapons", label: "武器\nWPN", color: "on-wpn", disabledIn: ["nav", "sneak_nav"] },
    { key: "engines", label: "引擎\nENG", color: "on-eng", disabledIn: [] },
    ...(isNavMode ? [] : [{ key: "shields", label: "護盾\nSHD", color: "on-shd", disabledIn: [] }]),
    ...(isNavMode ? [{ key: "quantum", label: "躍遷\nQT", color: "on-qt", disabledIn: [] }] : []),
    { key: "radar",   label: "雷達\nRAD", color: "on-rad", disabledIn: [] },
    { key: "life",    label: "維生\nLIF", color: "on-life", disabledIn: [] },
    ...coolerRows
  ];

  const list = $("pwr-pip-list");
  list.innerHTML = "";
  list.style.setProperty("--pip-cols", String(rows.length));
  const SEG_H = 11;
  const SEG_GAP = 3;
  const maxAnyPips = Math.max(10, ...rows.map((r) => sim.max[r.key] || 0));
  const barHeightPx = maxAnyPips * SEG_H + Math.max(0, maxAnyPips - 1) * SEG_GAP + 10;

  for (const row of rows) {
    const maxP = sim.max[row.key] || 0;
    const curP = sim.pips[row.key] || 0;
    const blocks = sim.pipBlocks?.[row.key] || Array.from({ length: maxP }, () => 1);
    const isModeDisabled = row.disabledIn.includes(state.powerMode);
    const col = document.createElement("div");
    col.className = `pip-col ${isModeDisabled ? "is-offline" : ""}`;
    let segs = "";
    let acc = 0;
    for (const span of blocks) {
      const prevVal = acc;
      acc += span;
      const hPx = span * SEG_H + (span - 1) * SEG_GAP;
      const isOn = curP >= acc;
      const isMerged = span > 1;
      const lbl = row.label.replace("\n", " ");
      const title = isMerged
        ? `${lbl} ${acc}/${maxP}（最低啟動需求合併 ${span} 格）`
        : `${lbl} ${acc}/${maxP}`;
      segs += `<span class="pip-seg ${isOn ? row.color : ""} ${isMerged ? "is-merged" : ""}" style="height:${hPx}px;" data-key="${row.key}" data-val="${acc}" data-prev="${prevVal}" title="${title}"></span>`;
    }
    const rowName = row.label.replace("\n", " ");
    col.innerHTML = `
      <div class="pip-count">${curP}/${maxP}</div>
      <div class="pip-bar" style="height:${barHeightPx}px;">${segs}</div>
      <div class="pip-stepper">
        <button type="button" class="pip-step-btn" data-step="-1" aria-label="${escapeAttr(rowName)} 減少電力格數" ${curP <= 0 ? "disabled" : ""}>−</button>
        <button type="button" class="pip-step-btn" data-step="1" aria-label="${escapeAttr(rowName)} 增加電力格數" ${curP >= maxP ? "disabled" : ""}>+</button>
      </div>
      <button type="button" class="pip-pwr-btn ${curP > 0 ? "is-on" : ""}" data-toggle="${row.key}" title="切換電源開關" aria-label="${escapeAttr(rowName)} 切換電源開關">${ICON_POWER}</button>
      <div class="pip-label">${row.label.replace("\n", "<br/>")}</div>
    `;
    const flashInsufficient = () => {
      const bar = col.querySelector(".pip-bar");
      if (bar) {
        bar.classList.remove("pip-flash-red");
        void bar.offsetWidth;
        bar.classList.add("pip-flash-red");
        setTimeout(() => bar.classList.remove("pip-flash-red"), 420);
      }
      const verdict = $("pwr-verdict-box");
      if (verdict) verdict.textContent = `剩餘電力不足（剩餘 ${Math.max(0, sim.spare)} 格），無法再增加 ${row.label.replace("\n", " ")}；請先調降其他系統。`;
    };
    const applyTargetPips = (desired) => {
      const next = { ...sim.pips };
      if (desired <= curP) {
        next[row.key] = desired;
        setManualPips(next);
        renderPowerAndKpis();
        saveLastBuild();
        return;
      }
      const avail = Math.max(0, sim.spare);
      if (avail <= 0) {
        flashInsufficient();
        return;
      }
      const cap = Math.min(desired, curP + avail);
      // Snap down to the highest valid block boundary <= cap (respecting merged pwrMin blocks)
      let best = curP;
      let sum = 0;
      for (const sp of blocks) {
        sum += sp;
        if (sum > curP && sum <= cap) best = sum;
      }
      if (best <= curP) {
        flashInsufficient();
        return;
      }
      next[row.key] = best;
      setManualPips(next);
      renderPowerAndKpis();
      saveLastBuild();
    };
    col.querySelectorAll(".pip-seg").forEach((seg) => {
      seg.onclick = () => {
        const v = Number(seg.dataset.val);
        const prev = Number(seg.dataset.prev);
        applyTargetPips(curP === v ? prev : v);
      };
    });
    const pwrBtn = col.querySelector(".pip-pwr-btn");
    if (pwrBtn) {
      pwrBtn.onclick = () => {
        if (curP > 0) {
          applyTargetPips(0);
        } else {
          applyTargetPips(row.key === "radar" ? (blocks[0] || sim.minRadar) : maxP);
        }
      };
    }
    col.querySelectorAll(".pip-step-btn").forEach((btn) => {
      btn.onclick = () => {
        const boundaries = [0];
        let sum = 0;
        for (const sp of blocks) { sum += sp; boundaries.push(sum); }
        if (btn.dataset.step === "-1") {
          const prev = [...boundaries].reverse().find((v) => v < curP);
          applyTargetPips(prev ?? 0);
        } else {
          const next = boundaries.find((v) => v > curP);
          applyTargetPips(next ?? maxP);
        }
      };
    });
    list.appendChild(col);
  }

  $("pwr-total-val").textContent = `${sim.used} / ${sim.totalGen}`;
  $("pwr-total-val").style.color = sim.spare < 0 ? "var(--red)" : "var(--green)";
  $("pwr-cool-val").textContent = sim.coolingLoadPct != null ? `${sim.coolingLoadPct}%` : "∞%";
  $("pwr-cool-val").style.color = (sim.coolingLoadPct == null || sim.coolingLoadPct > 100) ? "var(--red)" : "var(--green)";
  $("pwr-em-val").textContent = `${fmtNum(sim.estEm)} / ${fmtNum(sim.estIr)}`;
  if ($("kpi-cool-load")) {
    $("kpi-cool-load").textContent = sim.coolingLoadPct != null ? `${sim.coolingLoadPct}%` : "∞%";
    $("kpi-cool-load").style.color = (sim.coolingLoadPct == null || sim.coolingLoadPct > 100) ? "var(--red-text)" : "var(--green-text)";
  }
  if ($("kpi-em-ir")) $("kpi-em-ir").textContent = `EM ${fmtNum(sim.estEm)} / IR ${fmtNum(sim.estIr)}`;
  const csEl = $("pwr-cs-val");
  if (csEl) {
    const cs = Array.isArray(state.ship?.cs) ? state.ship.cs : [0, 0, 0];
    // Display as Front (Y) / Side (X) / Top (Z)
    csEl.textContent = cs.some((v) => v > 0)
      ? [cs[1], cs[0], cs[2]].map((v) => fmtNum(v)).join(" / ")
      : "--";
  }
  const aimEl = $("pwr-aim-val");
  if (aimEl) aimEl.textContent = `${fmtNum(sim.aimAssist)} m`;

  // Erkul-style Energy Weapon Efficiency Bar
  const effBox = $("pwr-wpn-eff-box");
  if (effBox) {
    if (stats.hasEnergyCap) {
      const pct = stats.wpnEffPct;
      const cls = pct >= 95 ? "is-high" : (pct < 50 ? "is-low" : "");
      const wpnNeed = state.slots
        .filter((s) => !s.removed && s.category === "WeaponGun" && s.item)
        .reduce((a, s) => a + (Number(s.item.pwrMax) || 0), 0);
      effBox.classList.remove("hidden");
      $("pwr-wpn-eff-text").textContent = `${pct}% efficiency`;
      const fill = $("pwr-wpn-eff-fill");
      fill.className = `erkul-eff-fill ${cls}`;
      fill.style.width = `${pct}%`;
      $("pwr-wpn-eff-sub").textContent = `武器電力：${sim.pips.weapons} / ${wpnNeed.toFixed(1)} 格需求${pct < 95 ? "（低於 95%，可混搭實彈或提升 WPN 格數）" : "（滿載效率）"}`;
    } else {
      effBox.classList.add("hidden");
    }
  }

  const msgs = [];
  if (sim.spare < 0) msgs.push(`超出總發電量 ${Math.abs(sim.spare)} 格，請調降格數或升級發電廠。`);
  else if (sim.coreDeficit > 0) msgs.push(`核心系統（護盾/武器/冷卻）尚缺 ${sim.coreDeficit} 格電。`);
  else msgs.push(`電力充足（剩餘 ${sim.spare} 格，散熱 ${sim.coolGenTotal} cool/s）。`);
  $("pwr-verdict-box").textContent = msgs.join(" ");
}

function renderAll() {
  renderBuildSwitch();
  renderPowerAndKpis();
  renderSlots();
}

function openErkulModal() {
  const payload = buildErkulExportPayload({ ship: state.ship, slots: state.slots, itemMaps: state.itemMaps, rule: getActiveRule(), powerMode: state.powerMode, manualPips: getManualPips() });
  const href = buildErkulBookmarkletHref();
  const linkEl = $("erkul-bookmarklet-link");
  linkEl.setAttribute("href", href);
  const verBadge = $("erkul-bm-ver-badge");
  if (verBadge) verBadge.textContent = `v${ERKUL_BM_VERSION}`;
  const banner = $("erkul-bm-update-banner");
  const installedVer = Number(localStorage.getItem(ERKUL_BM_VER_KEY) || 0);
  if (banner) {
    if (installedVer > 0 && installedVer < ERKUL_BM_VERSION) {
      banner.textContent = `書籤小工具已更新至 v${ERKUL_BM_VERSION}（你上次安裝的是 v${installedVer}），請重新拖曳下方按鈕並刪除舊書籤！`;
      banner.classList.remove("hidden");
    } else if (installedVer === 0) {
      banner.textContent = `若你之前已安裝過舊版書籤，請重新拖曳下方最新 v${ERKUL_BM_VERSION} 按鈕並刪除舊書籤以啟用新版功能與修正。`;
      banner.classList.remove("hidden");
    } else {
      banner.classList.add("hidden");
    }
  }
  linkEl.ondragstart = () => {
    localStorage.setItem(ERKUL_BM_VER_KEY, String(ERKUL_BM_VERSION));
    if (banner) banner.classList.add("hidden");
  };
  if (payload) {
    const cnt = payload.changes.length;
    $("erkul-diff-preview").textContent = cnt
      ? `目前準備匯出【${payload.ship}】，共 ${cnt} 項非原廠變更組件。`
      : `目前【${payload.ship}】為純原廠配置（0 項變更），點擊仍可自動選船。`;
  }
  openDialog($("erkul-modal-backdrop"));
}

// Persist last edited ship & build in localStorage
function saveLastBuild() {
  saveLastBuildRecord({
    ship: state.ship, slots: state.slots, ruleId: state.activeRuleId,
    powerMode: state.powerMode, buildMode: state.buildMode, manualPipsByMode: state.manualPipsByMode
  });
}

function loadLastBuild() {
  try {
    const saved = loadLastBuildRecord();
    if (!saved?.ship) return false;
    const ship = state.ships.find((s) => s.className === saved.ship);
    if (!ship) return false;
    if (saved.rule && state.rules.some((r) => r.id === saved.rule)) state.activeRuleId = saved.rule;
    selectShip(ship, false);
    state.slots = extractShipSlots(ship, state.itemMaps);
    applySavedChangesToSlots(state.slots, saved.changes, state.itemMaps);
    if (saved.mode) state.powerMode = saved.mode;
    if (saved.buildMode) state.buildMode = saved.buildMode;
    if (saved.manualPipsByMode && typeof saved.manualPipsByMode === "object") {
      state.manualPipsByMode = JSON.parse(JSON.stringify(saved.manualPipsByMode));
    }
    renderPresets();
    renderAll();
    return true;
  } catch {
    return false;
  }
}

function bindStaticChrome() {
  const langBtn = $("btn-lang-toggle");
  if (langBtn) langBtn.onclick = () => showToast("English translation coming in M2");
  const retryBtn = $("btn-retry-catalog");
  if (retryBtn) retryBtn.onclick = () => location.reload();
  const bmLink = $("erkul-bookmarklet-link");
  if (bmLink) {
    bmLink.addEventListener("click", (e) => {
      e.preventDefault();
      showToast("請直接把這顆按鈕拖曳到瀏覽器書籤列，再到 erkul.games 頁面點擊它。");
    });
  }
  document.querySelectorAll(".lo-mobile-tab").forEach((btn) => {
    btn.onclick = () => {
      document.body.dataset.loMobileTab = btn.dataset.loTab;
      document.querySelectorAll(".lo-mobile-tab").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", active ? "true" : "false");
      });
    };
  });
}

async function init() {
  bindStaticChrome();
  try {
    const [shipCat, itemCat] = await Promise.all([
      fetch("./catalogs/ships_loadout_catalog.json", { cache: "no-cache" }).then((r) => r.json()),
      fetch("./catalogs/ship_items_catalog.json", { cache: "no-cache" }).then((r) => r.json())
    ]);
    state.ships = (shipCat.ships || [])
      .filter((s) => !/wikelo/i.test(s.name || "") && !/_Collector_/i.test(s.className || ""))
      .sort((a, b) => a.name.localeCompare(b.name));
    setLootVerseAvailable(!!itemCat.hasLootVerse);
    state.itemMaps = buildItemMaps(itemCat.items || []);
    state.patch = shipCat.patch || "LIVE";
    const patchEl = $("lo-patch-pill");
    patchEl.textContent = `DATA ${state.patch}`;
    if (shipCat.upstreamUpdatedAt || shipCat.syncedAt) {
      const parts = [];
      if (shipCat.upstreamUpdatedAt) parts.push(`scunpacked-data 更新：${formatIsoToLocal(shipCat.upstreamUpdatedAt)}`);
      if (shipCat.syncedAt) parts.push(`本站建置同步：${formatIsoToLocal(shipCat.syncedAt)}`);
      patchEl.title = parts.join(" · ");
    }
    if ($("lo-catalog-pill")) {
      $("lo-catalog-pill").textContent = `${fmtNum(state.ships.length)} 艘艦船 · ${fmtNum((itemCat.items || []).length)} 組件`;
    }
    loadBuildInfo(shipCat.syncedAt || itemCat.syncedAt);
    $("lo-loading-skeleton")?.classList.add("hidden");
    $("lo-catalog-error")?.classList.add("hidden");

    // Wire events
    const inp = $("ship-search-input");
    inp.addEventListener("focus", () => renderShipDropdown(inp.value === state.ship?.name ? "" : inp.value));
    inp.addEventListener("input", () => renderShipDropdown(inp.value));
    inp.addEventListener("keydown", (e) => {
      const dd = $("ship-dropdown");
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (dd.classList.contains("hidden")) {
          renderShipDropdown(inp.value === state.ship?.name ? "" : inp.value);
          return;
        }
        if (!shipOptions.length) return;
        const delta = e.key === "ArrowDown" ? 1 : -1;
        setShipActiveIndex((shipActiveIndex + delta + shipOptions.length) % shipOptions.length);
      } else if (e.key === "Enter") {
        if (!dd.classList.contains("hidden") && shipActiveIndex >= 0 && shipOptions[shipActiveIndex]) {
          e.preventDefault();
          selectShip(shipOptions[shipActiveIndex]);
        }
      } else if (e.key === "Escape") {
        if (!dd.classList.contains("hidden")) {
          e.preventDefault();
          closeShipDropdown();
        }
      }
    });
    inp.addEventListener("blur", () => setTimeout(closeShipDropdown, 150));

    $("btn-auto-build").onclick = applyAutoBuild;
    $("btn-reset-stock").onclick = resetStock;
    const chkCollapse = $("toggle-collapse-slots");
    if (chkCollapse) {
      chkCollapse.checked = state.collapseSameSlots;
      chkCollapse.onchange = () => {
        state.collapseSameSlots = chkCollapse.checked;
        renderSlots();
      };
    }
    ruleModal.bindEvents();

    swapModal.bindEvents();

    document.querySelectorAll("#pwr-mode-tabs .mode-tab").forEach((b) => {
      b.onclick = () => {
        state.powerMode = b.dataset.mode;
        renderPowerAndKpis();
        saveLastBuild();
      };
    });
    $("btn-pwr-auto").onclick = () => {
      clearManualPips(state.powerMode);
      renderPowerAndKpis();
      saveLastBuild();
    };

    // Erkul Bookmarklet Export modal & controls
    $("btn-open-erkul").onclick = openErkulModal;
    $("btn-close-erkul").onclick = () => closeDialog($("erkul-modal-backdrop"));
    $("btn-close-erkul-2").onclick = () => closeDialog($("erkul-modal-backdrop"));
    $("erkul-modal-backdrop").onclick = (e) => {
      if (e.target === $("erkul-modal-backdrop")) closeDialog($("erkul-modal-backdrop"));
    };
    $("btn-copy-bookmarklet-code").onclick = async () => {
      if (!(await copyTextToClipboard(buildErkulBookmarkletHref()))) return;
      localStorage.setItem(ERKUL_BM_VER_KEY, String(ERKUL_BM_VERSION));
      const banner = $("erkul-bm-update-banner");
      if (banner) banner.classList.add("hidden");
      showToast(`已複製新版書籤程式碼（v${ERKUL_BM_VERSION}）！可在瀏覽器新增或更新書籤網址。`);
    };
    const copyErkulPayload = async () => {
      const p = buildErkulExportPayload({ ship: state.ship, slots: state.slots, itemMaps: state.itemMaps, rule: getActiveRule(), powerMode: state.powerMode, manualPips: getManualPips() });
      if (!p) return false;
      return copyTextToClipboard(`WOLFSCTOOL_ERKUL:${JSON.stringify(p)}`);
    };
    $("btn-erkul-copy-open").onclick = async () => {
      if (await copyErkulPayload()) {
        showToast("已複製配裝資料並開啟 Erkul！切換分頁後點擊書籤列小工具即可。");
        window.open("https://erkul.games/calculator", "_blank", "noopener");
      }
    };
    $("btn-erkul-copy-only").onclick = async () => {
      if (await copyErkulPayload()) {
        showToast("已複製 Erkul 匯入資料！到 Erkul 分頁點書籤小工具即可。");
      }
    };

    // Saved Loadouts (My Loadout) modal & controls
    cartSaved.bindEvents();
    cartSaved.updateSavedBadge();
    compareModal.bindEvents();

    // Shopping Cart modal & controls
    cartSaved.updateCartBadge();

    // Unified full-site backup export/import
    const btnAllExp = $("btn-lo-export-all-backup");
    if (btnAllExp) {
      btnAllExp.onclick = async () => {
        try {
          const payload = await exportUnifiedBackup();
          downloadBackupJson(payload, "wolfsctool-backup");
          showToast("已匯出全站個人設定備份（含儀表板、MFD 與配裝器）。");
        } catch (err) {
          showToast(`匯出備份失敗：${err.message}`);
        }
      };
    }
    const btnAllImp = $("btn-lo-import-all-backup");
    const fileAllImp = $("file-lo-import-all-backup");
    if (btnAllImp && fileAllImp) {
      btnAllImp.onclick = () => fileAllImp.click();
      fileAllImp.onchange = async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          const parsed = JSON.parse(await f.text());
          const res = await importUnifiedBackup(parsed);
          state.rules = loadRules();
          if (!state.rules.some((r) => r.id === state.activeRuleId)) {
            state.activeRuleId = state.rules[0]?.id || "pve";
          }
          state.savedLoadouts = loadSavedLoadouts();
          state.cart = loadCart();
          renderPresets();
          cartSaved.updateSavedBadge();
          cartSaved.updateCartBadge();
          if (res.hasLastBuild) {
            loadLastBuild();
          } else if (state.ship) {
            renderAll();
          }
          cartSaved.renderSavedModal();
          showToast(`已匯入全站備份：${formatBackupSummary(res)}`);
        } catch (err) {
          showToast(`匯入備份失敗：${err.message}`);
        } finally {
          e.target.value = "";
        }
      };
    }

    renderPresets();
    if (!loadLastBuild()) {
      renderEmptyShipState();
    }
  } catch (err) {
    setShipDependentDisabled(true);
    $("lo-patch-pill").textContent = "載入失敗";
    $("lo-loading-skeleton")?.classList.add("hidden");
    const errBox = $("lo-catalog-error");
    if (errBox) {
      $("lo-catalog-error-msg").textContent = `載入艦船目錄失敗：${err.message}`;
      errBox.classList.remove("hidden");
    }
  }
}

init();
