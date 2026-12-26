import {
  loadRules, setLootVerseAvailable, getItemSourceTag, getPresetDisplayName
} from "./loadout-rules.js";
import { initI18n, applyDomI18n, toggleLang, t, translateCoreToken, LANG_CHANGED_EVENT } from "./i18n.js";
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
import { db } from "./db.js";
import {
  buildSyncUrl,
  extractSyncTokenFromHash,
  decodeSyncPayload,
  applyMobileSyncPayload
} from "./mobile-sync.js";
import { renderQrSvg } from "./qr.js";

const $ = (id) => document.getElementById(id);
const iconSvg = (paths) =>
  `<svg class="icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
const ICON_GEAR = iconSvg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>');
const ICON_ZAP = iconSvg('<path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5z"/>');
const ICON_LOCK = iconSvg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>');
const ICON_POWER = iconSvg('<path d="M12 2.5v9"/><path d="M18.4 6.6a8 8 0 1 1-12.8 0"/>');
// Slot labels come from loadout-engine.js (zh-Hant); map the known bases to
// the active locale, preserving any " #n" suffix and unknown labels verbatim.
const SLOT_LABEL_KEYS = {
  "主武器": "loadout.slotMainWeapon",
  "有人砲塔": "loadout.slotMannedTurret",
  "遙控砲塔": "loadout.slotRemoteTurret",
  "PDC 防禦砲": "loadout.slotPdc",
  "飛彈架": "loadout.slotMissileRack",
  "護盾": "loadout.slotShield",
  "發電廠": "loadout.slotPowerPlant",
  "冷卻器": "loadout.slotCooler",
  "躍遷引擎": "loadout.slotQuantum",
  "雷達": "loadout.slotRadar"
};
function localizeSlotLabel(label) {
  const text = String(label || "");
  const match = text.match(/^(.*?)(\s*#\d+)?$/);
  const key = match && SLOT_LABEL_KEYS[match[1]];
  return key ? `${t(key)}${match[2] || ""}` : text;
}
let shipOptions = [];
let shipActiveIndex = -1;
async function copyTextToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    showToast(t("loadout.toastCopyFailed"));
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
  catalogFailed: false,
  catalogErrorMsg: "",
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
  const { undoLabel = t("loadout.undo"), onUndo = null, durationMs = null } = opts || {};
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
      showToast(t("loadout.toastUndone"));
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
    btn.textContent = getPresetDisplayName(r);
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
  addBtn.textContent = t("loadout.addCustomRule");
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
    dd.innerHTML = `<div class="ship-opt" role="option" aria-disabled="true" aria-selected="false"><span class="ship-opt-meta">${escapeAttr(t("loadout.shipNotFound", { query }))}</span></div>`;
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
      div.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button === 0) e.preventDefault();
      });
      div.addEventListener("click", () => {
        selectShip(sh);
      });
      div.onmouseenter = () => setShipActiveIndex(idx);
      dd.appendChild(div);
    });
    const selectedIdx = list.findIndex((sh) => state.ship?.className === sh.className);
    setShipActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
  }
  dd.classList.remove("hidden");
  inp.setAttribute("aria-expanded", "true");
}

function renderShipMetaBadges(ship) {
  $("ship-meta-badges").innerHTML = `
    <span class="pill pill-muted">S${ship.size}</span>
    <span class="pill pill-muted">${escapeAttr(ship.role || "--")}</span>
    <span class="pill pill-muted">${t("loadout.crew", { count: ship.crew || 1 })}</span>
    <span class="pill pill-muted">${ship.cargo || 0} SCU</span>
    <span class="pill pill-muted">${t("loadout.qtFuelTank", { value: fmtNum(ship.qtFuel) })}</span>
  `;
}

function selectShip(ship, runAuto = true) {
  state.ship = ship;
  closeShipDropdown();
  $("ship-search-input").value = ship.name;
  renderShipMetaBadges(ship);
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
  showToast(t("loadout.toastStockRestored"));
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
      gTr.innerHTML = `<td colspan="4"><div class="slot-group-inner"><span>${rank.groupLabel}</span>${hasSectionGear ? `<button type="button" class="btn btn-secondary btn-sm slot-group-gear" data-open-rule-section="${rank.group}" title="${escapeAttr(t("loadout.editGroupRules", { group: rank.groupLabel }))}" aria-label="${escapeAttr(t("loadout.editGroupRules", { group: rank.groupLabel }))}">${ICON_GEAR}</button>` : ""}</div></td>`;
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
      ? `<span class="removed-badge">${t("loadout.removed")}</span><em>${escapeAttr(t("loadout.emptySlotStock", { name: s.stockItem?.name || "" }))}</em>`
      : renderCompCellHtml(s.item, s.size, { category: s.category });

    let actionHtml = canSwapMain
      ? ""
      : `<span class="pill pill-muted" title="${escapeAttr(t("loadout.lockedSlotTitle"))}" aria-label="${escapeAttr(t("loadout.lockedAria"))}">${ICON_LOCK}</span>`;
    if (s.category === "Cooler" && canSwapMain) {
      actionHtml += ` <button type="button" class="btn btn-secondary btn-sm btn-icon-act" data-act="best-cooler" title="${escapeAttr(t("loadout.bestCoolerTitle"))}" aria-label="${escapeAttr(t("loadout.bestCoolerAria"))}">${ICON_ZAP}</button>`;
    } else if (s.category === "Radar" && canSwapMain) {
      actionHtml += ` <button type="button" class="btn btn-secondary btn-sm btn-icon-act" data-act="best-radar" title="${escapeAttr(t("loadout.bestRadarTitle"))}" aria-label="${escapeAttr(t("loadout.bestRadarAria"))}">${ICON_ZAP}</button>`;
    }

    if (changed && !isLockedSlot) {
      const stockTitle = t("loadout.restoreStockNamed", { name: s.stockItem?.name || "--" });
      actionHtml += ` <button type="button" class="btn btn-secondary btn-sm btn-icon-act" data-act="stock" title="${escapeAttr(stockTitle)}" aria-label="${escapeAttr(stockTitle)}">↺</button>`;
    }

    const slotLabelHtml = cnt > 1
      ? `${escapeAttr(localizeSlotLabel(baseSlotLabel(s)))}<span class="slot-qty-badge">×${cnt}</span>`
      : escapeAttr(localizeSlotLabel(s.label));
    const portTitle = groupSlots.map((x) => x.port).filter(Boolean).join(", ");

    if (canSwapMain) {
      tr.tabIndex = 0;
      tr.setAttribute("aria-label", t("loadout.swapSlotAria", { label: localizeSlotLabel(s.label) }));
    }
    tr.innerHTML = `
      <td title="${escapeAttr(portTitle)}" style="white-space:nowrap;">${changed ? `<span class="mod-dot" title="${escapeAttr(t("loadout.changed"))}" aria-label="${escapeAttr(t("loadout.changed"))}"></span>` : ""}<span class="slot-size-badge">S${s.size}</span>${controlBadgeHtml(s)}${slotLabelHtml}</td>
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
          showToast(t("loadout.toastNoCooler"));
          return;
        }
        const targetCoolers = best.slots || groupSlots;
        const alreadySame = targetCoolers.every((cs, idx) =>
          idx < best.count
            ? (!cs.removed && cs.item?.className === best.item.className)
            : !!cs.removed
        );
        if (alreadySame) {
          const loadTxt = beforeSim.coolingLoadPct != null ? t("loadout.coolLoadPct", { pct: beforeSim.coolingLoadPct }) : t("loadout.coolingOff");
          showToast(t("loadout.toastCoolerAlreadyBest", { pips: beforeSim.pips.cooling, load: loadTxt }));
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
        const bestLoadTxt = best.coolLoadPct != null ? t("loadout.coolLoadPct", { pct: best.coolLoadPct }) : t("loadout.coolingOff");
        showToast(t("loadout.toastCoolerOptimized", { count: cntText, name: best.item.name, from: beforeSim.pips.cooling, to: best.coolPips, load: bestLoadTxt }));
      } else if (act === "best-radar") {
        const rule = getActiveRule();
        const beforeSim = simulatePower(state.ship, state.slots, state.itemMaps, rule, "scm");
        const best = findBestRadarForSlot(state.ship, state.slots, s, state.itemMaps, rule);
        if (!best?.item) {
          showToast(t("loadout.toastNoRadar"));
          return;
        }
        if (best.item.className === s.item?.className && !s.removed) {
          showToast(t("loadout.toastRadarAlreadyBest", { name: s.item.name, aim: fmtNum(beforeSim.aimAssist) }));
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
        showToast(t("loadout.toastRadarSwapped", { name: best.item.name, from: fmtNum(beforeSim.aimAssist), to: fmtNum(best.aim) }));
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
        ? t("loadout.missilesRemoved")
        : m?.missile
          ? t("loadout.missileStats", { sig: mSig, total: mDmgTotal, count: totalMissiles, each: fmtNum(Math.round(m.missile.damage)), lock: mLock })
          : "--";
      let mAct = canSwapMissile
        ? ""
        : `<span class="pill pill-muted" title="${escapeAttr(t("loadout.lockedMissileTitle"))}" aria-label="${escapeAttr(t("loadout.lockedAria"))}">${ICON_LOCK}</span>`;
      if (missileChanged && canSwapMissile && s.stockMissile && Number(s.stockMissile.size) === Number(s.missileSize)) {
        mAct += ` <button type="button" class="btn btn-secondary btn-sm btn-icon-act" data-act="missile-stock" title="${escapeAttr(t("loadout.restoreStockMissile", { name: s.stockMissile.name }))}" aria-label="${escapeAttr(t("loadout.restoreStockMissile", { name: s.stockMissile.name }))}">↺</button>`;
      }
      const mLabelHtml = (!mRemoved && cnt > 1)
        ? `${t("loadout.missileLabelCount", { count: totalMissiles })} <span class="meta-sub">${t("loadout.missileRackBreakdown", { racks: cnt, per: s.missileCount || 1 })}</span>`
        : t("loadout.missileLabelCount", { count: totalMissiles });
      const mNameHtml = mRemoved
        ? `<span class="removed-badge">${t("loadout.removed")}</span><em>${escapeAttr(t("loadout.emptySlotStock", { name: s.stockMissile?.name || "" }))}</em>`
        : renderCompCellHtml(m, s.missileSize || 1, { category: "Missile", showGrade: false });
      if (canSwapMissile) {
        mTr.tabIndex = 0;
        mTr.setAttribute("aria-label", t("loadout.swapMissileAria"));
      }
      mTr.innerHTML = `
        <td style="white-space:nowrap;">${missileChanged ? `<span class="mod-dot" title="${escapeAttr(t("loadout.changed"))}" aria-label="${escapeAttr(t("loadout.changed"))}"></span>` : ""}<span class="slot-child-arrow">↳</span><span class="slot-size-badge">S${s.missileSize || 1}</span>${mLabelHtml}</td>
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
  $("ship-meta-badges").innerHTML = `<span class="meta-sub" style="margin:0;">${t("loadout.emptySelectShip")}</span>`;
  const quickNames = ["Gladius", "F7C Hornet Mk II", "Guardian MX", "Cutlass Black", "C1 Spirit", "Corsair"];
  const chips = quickNames.map((name) => {
    const ship = state.ships.find((sh) => sh.name === name)
      || state.ships.filter((sh) => sh.name.toLowerCase().includes(name.toLowerCase()))
        .sort((a, b) => a.name.length - b.name.length)[0];
    return ship ? `<button type="button" class="btn btn-secondary btn-sm quick-pick-chip" data-ship-class="${escapeAttr(ship.className)}">${escapeAttr(ship.name)}</button>` : "";
  }).join("");
  $("lo-slots-tbody").innerHTML = `<tr><td colspan="4" style="text-align:center;padding:28px;" class="meta-sub">${t("loadout.emptySlots")}${chips ? `<div class="quick-pick-row">${chips}</div>` : ""}</td></tr>`;
  $("lo-slots-tbody").querySelectorAll(".quick-pick-chip").forEach((btn) => {
    btn.onclick = () => {
      const ship = state.ships.find((sh) => sh.className === btn.dataset.shipClass);
      if (ship) selectShip(ship);
    };
  });
  $("lo-route-tbody").innerHTML = "";
  $("lo-loot-box").textContent = "";
  $("route-summary-sub").textContent = t("loadout.selectShipFirst");
  $("pwr-pip-list").innerHTML = `<div class="meta-sub" style="grid-column:1/-1;text-align:center;padding:24px 0;">${t("loadout.emptyPower")}</div>`;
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
  const effTag = stats.hasEnergyCap ? t("loadout.effTag", { pct: stats.wpnEffPct }) : "";
  $("kpi-dps-vel").textContent = !stats.wpnOnline
    ? t("loadout.wpnOff")
    : stats.vels.length
      ? t("loadout.kpiVel", { alpha: fmtNum(stats.alpha), eff: effTag, vels: stats.vels.join(" / "), same: stats.vels.length === 1 ? t("loadout.velConsistent") : "" })
      : t("loadout.noMainWeapon");
  $("kpi-shd-hp").textContent = fmtNum(stats.shieldHp);
  const fullChargeStr = (stats.shieldRegen > 0 && stats.shieldHp > 0)
    ? t("loadout.fullCharge", { sec: (stats.shieldHp / stats.shieldRegen).toFixed(1) })
    : "";
  $("kpi-shd-regen").textContent = !stats.shdOnline
    ? t("loadout.shdOff")
    : `${t("loadout.shieldRegen", { value: fmtNum(stats.shieldRegen) })}${fullChargeStr}`;
  $("kpi-msl-dmg").textContent = fmtNum(stats.missileDmg);
  $("kpi-msl-sub").textContent = t("loadout.missileCount", { count: stats.missileTotalCount });
  $("kpi-qt-range").textContent = stats.qtRangeGm ? stats.qtRangeGm.toFixed(1) : "--";
  const qtMeta = [];
  if (stats.qtSpeedKm) qtMeta.push(`${(stats.qtSpeedKm / 1000).toFixed(1)} Mm/s`);
  if (stats.qtSpool) qtMeta.push(`Spool ${stats.qtSpool}s`);
  $("kpi-qt-info").textContent = `${stats.qtName}${qtMeta.length ? ` · ${qtMeta.join(" · ")}` : ""}`;
  $("kpi-shop-cost").textContent = fmtNum(route.totalCost);
  $("kpi-shop-stops").textContent = route.hubs.length
    ? t("loadout.shopStopsList", { count: route.hubs.length, hubs: route.hubs.join(" + ") })
    : t("loadout.shopStopsNone");

  // Shopping route table
  state.lastRoute = route;
  $("route-strategy-badge").textContent = rule.routeStrategy === "fewest_stops" ? t("loadout.routeFewest") : t("loadout.routeCheapest");
  $("route-summary-sub").textContent = route.lines.length
    ? t("loadout.routeSummary", { count: route.lines.reduce((a, l) => a + l.qty, 0), stops: route.hubs.length, hubs: route.hubs.join(" + "), total: fmtNum(route.totalCost) })
    : t("loadout.routeNoBuy");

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
        <button type="button" class="btn ${inCart ? "btn-ghost" : "btn-secondary"} btn-sm" data-add-shop="${escapeAttr(l.name)}">${inCart ? t("loadout.addedToCart") : t("loadout.addToCart")}</button>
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
            <button type="button" class="btn ${inCart ? "btn-ghost" : "btn-secondary"} btn-sm" data-add-loot-idx="${idx}">${inCart ? t("loadout.addedToCart") : t("loadout.addToCart")}</button>
          </div>
        </div>
      `;
    }).join("");
    $("lo-loot-box").innerHTML = `
      <div style="margin-top:8px;">
        <strong>${t("loadout.lootHeading")}</strong>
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
      <div class="dual-box"><strong>${t("loadout.modeSneakScm")}</strong>EM ~${fmtNum(sScm.estEm)} · ${sScm.used}/${sScm.totalGen}p</div>
      <div class="dual-box"><strong>${t("loadout.modeSneakNav")}</strong>EM ~${fmtNum(sNav.estEm)} · ${sNav.used}/${sNav.totalGen}p</div>
      <div class="dual-box"><strong>${t("loadout.dualSelfDefense")}</strong>${cScm.used}/${cScm.totalGen}p · ${cScm.coreDeficit === 0 ? t("loadout.dualNoDeficit") : t("loadout.dualDeficit", { count: cScm.coreDeficit })}</div>
    `;
  } else {
    dualStrip.classList.add("hidden");
  }

  const coolerRows = (sim.coolerCols?.length)
    ? sim.coolerCols.map((cc, idx) => ({
        key: cc.key,
        label: sim.coolerCols.length > 1 ? `${t("loadout.pipCoolingN", { n: idx + 1 })}\nCOL ${idx + 1}` : `${t("loadout.pipCooling")}\nCOL`,
        color: "on-cool",
        disabledIn: []
      }))
    : [{ key: "cooling", label: `${t("loadout.pipCooling")}\nCOL`, color: "on-cool", disabledIn: [] }];

  const isNavMode = state.powerMode === "nav" || state.powerMode === "sneak_nav";
  const rows = [
    { key: "weapons", label: `${t("loadout.pipWeapons")}\nWPN`, color: "on-wpn", disabledIn: ["nav", "sneak_nav"] },
    { key: "engines", label: `${t("loadout.pipEngines")}\nENG`, color: "on-eng", disabledIn: [] },
    ...(isNavMode ? [] : [{ key: "shields", label: `${t("loadout.pipShields")}\nSHD`, color: "on-shd", disabledIn: [] }]),
    ...(isNavMode ? [{ key: "quantum", label: `${t("loadout.pipQuantum")}\nQT`, color: "on-qt", disabledIn: [] }] : []),
    { key: "radar",   label: `${t("loadout.pipRadar")}\nRAD`, color: "on-rad", disabledIn: [] },
    { key: "life",    label: `${t("loadout.pipLife")}\nLIF`, color: "on-life", disabledIn: [] },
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
        ? t("loadout.pipMergedTitle", { label: lbl, acc, max: maxP, span })
        : `${lbl} ${acc}/${maxP}`;
      segs += `<span class="pip-seg ${isOn ? row.color : ""} ${isMerged ? "is-merged" : ""}" style="height:${hPx}px;--pip-span:${span};" data-key="${row.key}" data-val="${acc}" data-prev="${prevVal}" title="${title}"></span>`;
    }
    const rowName = row.label.replace("\n", " ");
    col.innerHTML = `
      <div class="pip-count">${curP}/${maxP}</div>
      <div class="pip-bar" style="height:${barHeightPx}px;">${segs}</div>
      <div class="pip-stepper">
        <button type="button" class="pip-step-btn" data-step="-1" aria-label="${escapeAttr(t("loadout.pipDecrease", { label: rowName }))}" ${curP <= 0 ? "disabled" : ""}>−</button>
        <button type="button" class="pip-step-btn" data-step="1" aria-label="${escapeAttr(t("loadout.pipIncrease", { label: rowName }))}" ${curP >= maxP ? "disabled" : ""}>+</button>
      </div>
      <button type="button" class="pip-pwr-btn ${curP > 0 ? "is-on" : ""}" data-toggle="${row.key}" title="${escapeAttr(t("loadout.pipToggleTitle"))}" aria-label="${escapeAttr(t("loadout.pipToggleAria", { label: rowName }))}">${ICON_POWER}</button>
      <div class="pip-label">${row.label.replace("\n", " <br/>")}</div>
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
      if (verdict) verdict.textContent = t("loadout.pipInsufficient", { spare: Math.max(0, sim.spare), label: row.label.replace("\n", " ") });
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
      $("pwr-wpn-eff-sub").textContent = t("loadout.wpnEffSub", { cur: sim.pips.weapons, need: wpnNeed.toFixed(1), note: pct < 95 ? t("loadout.wpnEffLowNote") : t("loadout.wpnEffFullNote") });
    } else {
      effBox.classList.add("hidden");
    }
  }

  const msgs = [];
  if (sim.spare < 0) msgs.push(t("loadout.verdictOver", { count: Math.abs(sim.spare) }));
  else if (sim.coreDeficit > 0) msgs.push(t("loadout.verdictDeficit", { count: sim.coreDeficit }));
  else msgs.push(t("loadout.verdictOk", { spare: sim.spare, cool: sim.coolGenTotal }));
  $("pwr-verdict-box").textContent = msgs.join(" ");
}

function renderAll() {
  renderBuildSwitch();
  renderPowerAndKpis();
  renderSlots();
}

// Refresh the Erkul modal's dynamic content (diff preview, version
// banner, bookmarklet href) in the active locale without opening it;
// used on open and on live language switch while it is open.
function refreshErkulModal() {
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
      banner.textContent = t("loadout.erkulBannerUpdated", { version: ERKUL_BM_VERSION, installed: installedVer });
      banner.classList.remove("hidden");
    } else if (installedVer === 0) {
      banner.textContent = t("loadout.erkulBannerOld", { version: ERKUL_BM_VERSION });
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
      ? t("loadout.erkulDiffChanges", { ship: payload.ship, count: cnt })
      : t("loadout.erkulDiffStock", { ship: payload.ship });
  }
}

function openErkulModal() {
  refreshErkulModal();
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
  if (langBtn) langBtn.onclick = () => toggleLang();
  const topbarEl = document.querySelector("header.topbar");
  if (topbarEl) {
    const syncTopbarH = () => {
      const h = Math.ceil(topbarEl.getBoundingClientRect().height);
      if (h > 0) document.documentElement.style.setProperty("--topbar-h", `${h}px`);
    };
    syncTopbarH();
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(syncTopbarH).observe(topbarEl);
    } else {
      window.addEventListener("resize", syncTopbarH);
    }
  }
  const retryBtn = $("btn-retry-catalog");
  if (retryBtn) retryBtn.onclick = () => location.reload();
  const bmLink = $("erkul-bookmarklet-link");
  if (bmLink) {
    bmLink.addEventListener("click", (e) => {
      e.preventDefault();
      showToast(t("loadout.toastErkulDrag"));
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

function renderPatchPills() {
  const meta = state.catalogMeta;
  const patchEl = $("lo-patch-pill");
  if (!meta) {
    if (patchEl) patchEl.textContent = state.catalogFailed ? t("loadout.loadFailed") : t("loadout.loadingData");
    return;
  }
  if (patchEl) {
    patchEl.textContent = `DATA ${state.patch}`;
    const parts = [];
    if (meta.upstreamUpdatedAt) parts.push(t("loadout.catalogUpstream", { time: formatIsoToLocal(meta.upstreamUpdatedAt) }));
    if (meta.syncedAt) parts.push(t("loadout.catalogSynced", { time: formatIsoToLocal(meta.syncedAt) }));
    patchEl.title = parts.join(" · ");
  }
  if ($("lo-catalog-pill")) {
    $("lo-catalog-pill").textContent = t("loadout.catalogPill", { ships: fmtNum(meta.shipCount), items: fmtNum(meta.itemCount) });
  }
}

async function init() {
  initI18n();
  applyDomI18n();
  window.addEventListener(LANG_CHANGED_EVENT, () => {
    applyDomI18n();
    renderPresets();
    renderBuildSwitch();
    if (state.ship) {
      renderShipMetaBadges(state.ship);
      renderAll();
    } else {
      renderEmptyShipState();
    }
    renderPatchPills();
    cartSaved.updateCartBadge();
    cartSaved.updateSavedBadge();
    const erkulEl = $("erkul-modal-backdrop");
    if (erkulEl && (erkulEl.open || !erkulEl.classList.contains("hidden"))) refreshErkulModal();
    if (state.catalogFailed) {
      const errMsgEl = $("lo-catalog-error-msg");
      if (errMsgEl) errMsgEl.textContent = t("loadout.catalogLoadFailedMsg", { msg: state.catalogErrorMsg });
    }
  });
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
    state.catalogMeta = {
      upstreamUpdatedAt: shipCat.upstreamUpdatedAt || null,
      syncedAt: shipCat.syncedAt || null,
      shipCount: state.ships.length,
      itemCount: (itemCat.items || []).length
    };
    renderPatchPills();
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
    const pickerWrap = inp.closest(".ship-picker-wrap");
    let dropdownInteracting = false;
    $("ship-dropdown").addEventListener("pointerdown", () => {
      dropdownInteracting = true;
    });
    document.addEventListener("pointerdown", (e) => {
      if (pickerWrap && !pickerWrap.contains(e.target)) closeShipDropdown();
    });
    inp.addEventListener("blur", (e) => {
      if (dropdownInteracting) {
        dropdownInteracting = false;
        return;
      }
      if (pickerWrap && e.relatedTarget && pickerWrap.contains(e.relatedTarget)) return;
      setTimeout(() => {
        if (!dropdownInteracting && document.activeElement !== inp) closeShipDropdown();
      }, 150);
    });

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
      showToast(t("loadout.toastBookmarkletCopied", { version: ERKUL_BM_VERSION }));
    };
    const copyErkulPayload = async () => {
      const p = buildErkulExportPayload({ ship: state.ship, slots: state.slots, itemMaps: state.itemMaps, rule: getActiveRule(), powerMode: state.powerMode, manualPips: getManualPips() });
      if (!p) return false;
      return copyTextToClipboard(`WOLFSCTOOL_ERKUL:${JSON.stringify(p)}`);
    };
    $("btn-erkul-copy-open").onclick = async () => {
      if (await copyErkulPayload()) {
        showToast(t("loadout.toastErkulCopiedOpen"));
        window.open("https://erkul.games/calculator", "_blank", "noopener");
      }
    };
    $("btn-erkul-copy-only").onclick = async () => {
      if (await copyErkulPayload()) {
        showToast(t("loadout.toastErkulCopied"));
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
          showToast(t("loadout.toastBackupExported"));
        } catch (err) {
          showToast(t("loadout.toastBackupExportFailed", { msg: translateCoreToken(err.message) }));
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
          showToast(t("loadout.toastBackupImported", { summary: translateCoreToken(formatBackupSummary(res)) }));
        } catch (err) {
          showToast(t("loadout.toastBackupImportFailed", { msg: translateCoreToken(err.message) }));
        } finally {
          e.target.value = "";
        }
      };
    }

    // Mobile QR Sync modal & incoming hash handler
    let currentSyncUrl = "";
    const syncDlg = $("modal-mobile-sync");
    const openSyncQrDialog = () => {
      if (!syncDlg || syncDlg.open) return;
      if (typeof syncDlg.showModal === "function") syncDlg.showModal();
      else { syncDlg.classList.add("mfd-dialog-fallback"); syncDlg.setAttribute("open", ""); }
    };
    const closeSyncQrDialog = () => {
      if (!syncDlg) return;
      if (syncDlg.open && typeof syncDlg.close === "function") syncDlg.close();
      syncDlg.classList.remove("mfd-dialog-fallback");
      syncDlg.removeAttribute("open");
    };
    if ($("btn-close-sync-qr")) $("btn-close-sync-qr").onclick = closeSyncQrDialog;
    if ($("btn-close-sync-qr-2")) $("btn-close-sync-qr-2").onclick = closeSyncQrDialog;
    if (syncDlg) syncDlg.onclick = (e) => { if (e.target === e.currentTarget) closeSyncQrDialog(); };
    if ($("btn-copy-sync-link")) {
      $("btn-copy-sync-link").onclick = async () => {
        if (!currentSyncUrl) return;
        try {
          await navigator.clipboard.writeText(currentSyncUrl);
          showToast(t("sync.copied"));
        } catch {
          window.prompt(t("sync.copyLink"), currentSyncUrl);
        }
      };
    }
    const btnLoSync = $("btn-lo-sync-phone");
    if (btnLoSync) {
      btnLoSync.onclick = async () => {
        try {
          closeDialog($("saved-modal-backdrop"));
          const res = await buildSyncUrl({ baseUrl: location.href });
          currentSyncUrl = res.url;
          const copyBtn = $("btn-copy-sync-link");
          if (copyBtn) copyBtn.dataset.syncUrl = res.url;
          const svgWrap = $("sync-qr-svg-wrap");
          const metaEl = $("sync-qr-meta");
          const warnEl = $("sync-qr-warn");
          const kb = (res.byteLength / 1024).toFixed(2);
          if (res.exceedsQrLimit) {
            svgWrap.innerHTML = "";
            metaEl.textContent = `${kb} KB`;
            warnEl.textContent = t("sync.tooLargeWarn");
            warnEl.classList.remove("hidden");
          } else {
            const qr = renderQrSvg(res.url);
            svgWrap.innerHTML = qr.svg;
            metaEl.textContent = t("sync.meta", { kb, ver: qr.version });
            if (res.trimmedSaved) {
              warnEl.textContent = t("sync.trimmedWarn");
              warnEl.classList.remove("hidden");
            } else {
              warnEl.classList.add("hidden");
            }
          }
          openSyncQrDialog();
        } catch (err) {
          showToast(t("sync.failed", { msg: err.message }));
        }
      };
    }

    async function consumeIncomingSyncHash(applyLastBuildNow = false) {
      const incomingToken = extractSyncTokenFromHash(location.hash);
      if (!incomingToken) return;
      try {
        const payload = await decodeSyncPayload(incomingToken);
        const { stats } = await applyMobileSyncPayload(payload, { dbApi: db });
        history.replaceState(null, "", location.pathname + location.search);
        state.rules = loadRules();
        if (!state.rules.some((r) => r.id === state.activeRuleId)) {
          state.activeRuleId = state.rules[0]?.id || "pve";
        }
        state.savedLoadouts = loadSavedLoadouts();
        state.cart = loadCart();
        cartSaved.updateSavedBadge();
        cartSaved.updateCartBadge();
        if (applyLastBuildNow) {
          renderPresets();
          restoreLastBuild();
        }
        showToast(t("sync.received", {
          bp: stats.blueprintsLog + stats.blueprintsManual,
          cart: stats.cartCount,
          saved: stats.savedCount
        }));
      } catch (err) {
        showToast(t("sync.failed", { msg: err.message }));
      }
    }
    await consumeIncomingSyncHash(false);
    window.addEventListener("hashchange", () => consumeIncomingSyncHash(true));

    renderPresets();
    if (!loadLastBuild()) {
      renderEmptyShipState();
    }
  } catch (err) {
    state.catalogFailed = true;
    state.catalogErrorMsg = err.message;
    setShipDependentDisabled(true);
    $("lo-patch-pill").textContent = t("loadout.loadFailed");
    $("lo-loading-skeleton")?.classList.add("hidden");
    const errBox = $("lo-catalog-error");
    if (errBox) {
      $("lo-catalog-error-msg").textContent = t("loadout.catalogLoadFailedMsg", { msg: state.catalogErrorMsg });
      errBox.classList.remove("hidden");
    }
  }
}

init();
