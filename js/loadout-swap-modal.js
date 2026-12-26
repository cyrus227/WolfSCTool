import { normalizeAllowedSources } from "./loadout-rules.js";
import { t, LANG_CHANGED_EVENT, localizeSlotLabel } from "./i18n.js";
import { simulatePower, computeHeadlineStats } from "./loadout-power.js";
import { getCandidatesForSlot, getRackSpec } from "./loadout-engine.js";
import {
  fmtNum, escapeAttr, gradeLetter, renderCompCellHtml,
  getSwapStatColumns, getWeaponSwapGroup, getWeaponDmgCategory
} from "./loadout-format.js";

export function createSwapModalController(ctx) {
  const { state, $, getActiveRule, clearManualPips, renderAll, saveLastBuild, getManualPips = () => null } = ctx;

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

// Live ship headroom strip + candidate preview deltas (pinned in drawer).
let headroomBase = null;
let lastPreviewItem = null;

function swapTargets(slot, applyAll) {
  return applyAll
    ? state.slots.filter((s) =>
        s.category === slot.category &&
        (s.category !== "WeaponGun" || s.control === slot.control) &&
        (state.swapIsMissile ? s.missileSize === slot.missileSize : (s.size === slot.size && s.editable))
      )
    : [slot];
}

function computeMetrics(slots) {
  if (!state.ship || !slots) return null;
  try {
    const mode = state.powerMode || "scm";
    const sim = simulatePower(state.ship, slots, state.itemMaps, getActiveRule(), mode,
      typeof getManualPips === "function" ? getManualPips() : null);
    const stats = computeHeadlineStats(state.ship, slots, sim.wpnEfficiency, sim.pips);
    return { sim, stats };
  } catch {
    return null;
  }
}

function renderHeadroom(preview = null, previewName = "") {
  const el = $("swap-headroom");
  if (!el) return;
  const base = headroomBase || computeMetrics(state.slots);
  if (!base) { el.innerHTML = ""; return; }
  const slot = state.slots?.find((x) => x.id === state.swapSlotId);
  const cat = state.swapIsMissile ? "Missile" : slot?.category;
  const items = [
    { label: t("loadout.swap.headroomSpare"), val: base.sim.spare, pVal: preview?.sim.spare, fmt: (v) => `${fmtNum(v)}p`, goodUp: true },
    { label: t("loadout.swap.headroomCool"), val: base.sim.coolingLoadPct, pVal: preview?.sim.coolingLoadPct, fmt: (v) => `${fmtNum(v)}%`, goodUp: false },
    { label: t("loadout.swap.headroomCapEff"), val: base.stats.wpnEffPct, pVal: preview?.stats.wpnEffPct, fmt: (v) => `${fmtNum(v)}%`, goodUp: true },
    { label: "EM", val: base.sim.estEm, pVal: preview?.sim.estEm, fmt: (v) => fmtNum(v), goodUp: false },
    { label: "IR", val: base.sim.estIr, pVal: preview?.sim.estIr, fmt: (v) => fmtNum(v), goodUp: false }
  ];
  if (cat === "Missile" || cat === "MissileLauncher") {
    items.push({ label: t("loadout.swap.headroomMissileDmg"), val: base.stats.missileDmg, pVal: preview?.stats.missileDmg, fmt: (v) => fmtNum(v), goodUp: true });
  } else if (cat === "WeaponGun") {
    items.push({ label: "DPS", val: base.stats.sustainedDps, pVal: preview?.stats.sustainedDps, fmt: (v) => fmtNum(v), goodUp: true });
  } else if (cat === "Shield") {
    items.push({ label: "Shield HP", val: base.stats.shieldHp, pVal: preview?.stats.shieldHp, fmt: (v) => fmtNum(v), goodUp: true });
  } else if (cat === "QuantumDrive") {
    items.push({ label: "QT Range", val: base.stats.qtRangeGm, pVal: preview?.stats.qtRangeGm, fmt: (v) => `${Number(v).toFixed(2)} Gm`, goodUp: true, digits: 2 });
  }
  const deltaHtml = (it) => {
    if (!preview || it.val == null || it.pVal == null) return "";
    const d = it.pVal - it.val;
    const rounded = it.digits ? Number(d.toFixed(it.digits)) : Math.round(d);
    if (!rounded) return "";
    const good = it.goodUp ? rounded > 0 : rounded < 0;
    const text = `${rounded > 0 ? "+" : ""}${it.digits ? rounded.toFixed(it.digits) : fmtNum(rounded)}`;
    return `<span class="hr-delta ${good ? "is-good" : "is-bad"}">${text}</span>`;
  };
  el.innerHTML =
    (previewName ? `<span class="hr-item hr-preview-name">${escapeAttr(previewName)}</span>` : "") +
    items.map((it) =>
      `<span class="hr-item">${it.label} <span class="hr-val">${it.val == null ? "--" : it.fmt(it.val)}</span>${deltaHtml(it)}</span>`
    ).join("");
}

function previewCandidate(it) {
  const slot = state.slots?.find((x) => x.id === state.swapSlotId);
  if (!slot || !it) return;
  lastPreviewItem = it;
  const applyAll = !!$("swap-apply-all")?.checked;
  const ids = new Set(swapTargets(slot, applyAll).map((t) => t.id));
  const cloned = state.slots.map((s) => {
    if (!ids.has(s.id)) return s;
    if (state.swapIsMissile) return { ...s, removed: false, missileItem: it };
    const next = { ...s, removed: false, item: it };
    if (s.category === "MissileLauncher" && /MSD-/i.test(it.name || "")) {
      const spec = getRackSpec(it);
      next.missileCount = spec.count;
      next.missileSize = spec.mSize;
    }
    return next;
  });
  renderHeadroom(computeMetrics(cloned), it.name || "");
}

function clearPreview() {
  lastPreviewItem = null;
  renderHeadroom();
}

function closeSwapDrawer() {
  clearPreview();
  closeDialog($("swap-modal-backdrop"));
}

// Swap Modal
function openSwapModal(slot, isMissile) {
  state.swapSlotId = slot.id;
  state.swapIsMissile = isMissile;
  state.swapDmgFilter = "all";
  state.swapClassFilter = "all";
  state.swapGradeFilter = "all";
  const cat = isMissile ? "Missile" : slot.category;
  state.swapSort = { ...getSwapStatColumns(cat, state.ship).defaultSort };
  $("swap-search").value = "";
  $("swap-source-filter").value = "all";
  const dmgBar = $("swap-wpn-dmg-bar");
  if (dmgBar) {
    dmgBar.classList.toggle("hidden", cat !== "WeaponGun");
    dmgBar.querySelectorAll(".wpn-dmg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.dmg === "all");
    });
  }
  headroomBase = computeMetrics(state.slots);
  renderSwapList();
  openDialog($("swap-modal-backdrop"));
}

// Title + remove-button label/visibility, refreshed on open, on every
// render, and on live language switch while the drawer is open.
function refreshSwapChrome(slot) {
  const isMissile = state.swapIsMissile;
  const cat = isMissile ? "Missile" : slot.category;
  const sz = isMissile ? slot.missileSize : slot.size;
  const titleEl = $("swap-modal-title");
  if (titleEl) {
    titleEl.textContent = isMissile
      ? t("loadout.swap.titleMissile", { size: sz, label: localizeSlotLabel(slot.label) })
      : t("loadout.swap.title", { label: localizeSlotLabel(slot.label), size: sz, cat });
  }
  const coolerCount = state.slots.filter((s) => s.category === "Cooler").length;
  const canRemoveCooler = !isMissile && slot.category === "Cooler" && coolerCount >= 2;
  const canRemoveWeapon = !isMissile && slot.category === "WeaponGun" && slot.editable;
  const canRemoveMissile = isMissile && slot.missileEditable !== false;
  const rmBtn = $("btn-swap-remove");
  if (rmBtn) {
    rmBtn.classList.toggle("hidden", !(canRemoveCooler || canRemoveWeapon || canRemoveMissile));
    rmBtn.textContent = canRemoveMissile
      ? t("loadout.swap.removeMissile")
      : canRemoveWeapon
        ? t("loadout.swap.removeWeapon")
        : t("loadout.swapRemoveCooler");
  }
}

function renderSwapList() {
  const slot = state.slots.find((s) => s.id === state.swapSlotId);
  if (!slot) return;
  refreshSwapChrome(slot);
  lastPreviewItem = null;
  renderHeadroom();
  const cat = state.swapIsMissile ? "Missile" : slot.category;
  const sz = state.swapIsMissile ? slot.missileSize : slot.size;
  const srcFilter = $("swap-source-filter").value;
  const allowedFilter = srcFilter === "rule" ? normalizeAllowedSources(getActiveRule()) : srcFilter;
  const q = $("swap-search").value.trim().toLowerCase();

  const { cols: statCols } = getSwapStatColumns(cat, state.ship);
  const allCols = [
    { key: "name", label: t("loadout.swap.colName"), align: "left", defaultDir: "asc", isText: true, val: (it) => it.name || "" },
    ...statCols,
    { key: "price", label: t("loadout.swap.colMinPrice"), align: "right", defaultDir: "asc", val: (it) => it.minPrice || Number.MAX_SAFE_INTEGER }
  ];

  // Render sortable table header
  const thead = $("swap-thead");
  const sk = state.swapSort.key;
  const sd = state.swapSort.dir;
  thead.innerHTML = `<tr>${allCols.map((c) => {
    const isSorted = sk === c.key;
    const ariaSort = isSorted ? (sd === "asc" ? "ascending" : "descending") : "none";
    const arrowPath = isSorted
      ? (sd === "asc" ? '<path d="m6 14 6-6 6 6"/>' : '<path d="m6 10 6 6 6-6"/>')
      : '<path d="m8 9 4-4 4 4M8 15l4 4 4-4"/>';
    const arrow = `<svg class="icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${arrowPath}</svg>`;
    const alignClass = c.align === "right" ? " is-right" : "";
    return `<th class="th-sort${isSorted ? " is-sorted" : ""}${alignClass}" aria-sort="${ariaSort}"><button type="button" class="th-sort-btn${alignClass}" data-sort="${c.key}">${c.label}<span class="th-sort-arrow">${arrow}</span></button></th>`;
  }).join("")}</tr>`;
  thead.querySelectorAll("button[data-sort]").forEach((btn) => {
    btn.onclick = () => {
      const k = btn.dataset.sort;
      const colDef = allCols.find((x) => x.key === k);
      if (state.swapSort.key === k) {
        state.swapSort.dir = state.swapSort.dir === "asc" ? "desc" : "asc";
      } else {
        state.swapSort = { key: k, dir: colDef?.defaultDir || "desc" };
      }
      renderSwapList();
    };
  });

  const rawCands = getCandidatesForSlot(cat, sz, state.itemMaps, allowedFilter, slot, state.ship, state.swapIsMissile);
  const distinctClasses = [...new Set(rawCands.map((c) => String(c.itemClass || "").trim()).filter(Boolean))].sort();
  const distinctGrades = [...new Set(rawCands.map((c) => Number(c.grade)).filter((g) => g >= 1 && g <= 4))].sort((a, b) => a - b);
  const hasMultiClass = distinctClasses.length > 1;
  const hasMultiGrade = distinctGrades.length > 1;

  if (!hasMultiClass || (state.swapClassFilter !== "all" && !distinctClasses.includes(state.swapClassFilter))) {
    state.swapClassFilter = "all";
  }
  if (!hasMultiGrade || (state.swapGradeFilter !== "all" && !distinctGrades.includes(Number(state.swapGradeFilter)))) {
    state.swapGradeFilter = "all";
  }

  const attrBar = $("swap-attr-filter-bar");
  const clsEl = $("swap-class-filter");
  const grdEl = $("swap-grade-filter");
  if (attrBar && clsEl && grdEl) {
    attrBar.classList.toggle("hidden", !(hasMultiClass || hasMultiGrade));
    clsEl.classList.toggle("hidden", !hasMultiClass);
    grdEl.classList.toggle("hidden", !hasMultiGrade);
    if (hasMultiClass) {
      clsEl.innerHTML = `<span class="swap-attr-label">${t("loadout.swap.classLabel")}</span>` +
        `<button type="button" class="swap-attr-btn ${state.swapClassFilter === "all" ? "active" : ""}" data-cls="all">${t("filter.all")}</button>` +
        distinctClasses.map((cls) => `<button type="button" class="swap-attr-btn ${state.swapClassFilter === cls ? "active" : ""}" data-cls="${escapeAttr(cls)}">${escapeAttr(cls)}</button>`).join("");
      clsEl.querySelectorAll("button[data-cls]").forEach((b) => {
        b.onclick = () => {
          state.swapClassFilter = b.dataset.cls || "all";
          renderSwapList();
        };
      });
    }
    if (hasMultiGrade) {
      grdEl.innerHTML = `<span class="swap-attr-label">${t("loadout.swap.gradeLabel")}</span>` +
        `<button type="button" class="swap-attr-btn ${state.swapGradeFilter === "all" ? "active" : ""}" data-grd="all">${t("filter.all")}</button>` +
        distinctGrades.map((g) => {
          const lt = gradeLetter(g);
          return `<button type="button" class="swap-attr-btn grade-${lt.toLowerCase()} ${String(state.swapGradeFilter) === String(g) ? "active" : ""}" data-grd="${g}">${lt}</button>`;
        }).join("");
      grdEl.querySelectorAll("button[data-grd]").forEach((b) => {
        b.onclick = () => {
          state.swapGradeFilter = b.dataset.grd || "all";
          renderSwapList();
        };
      });
    }
  }

  let cands = rawCands;
  if (cat === "WeaponGun" && state.swapDmgFilter && state.swapDmgFilter !== "all") {
    cands = cands.filter((c) => getWeaponDmgCategory(c) === state.swapDmgFilter);
  }
  if (hasMultiClass && state.swapClassFilter !== "all") {
    cands = cands.filter((c) => String(c.itemClass || "").trim() === state.swapClassFilter);
  }
  if (hasMultiGrade && state.swapGradeFilter !== "all") {
    cands = cands.filter((c) => Number(c.grade) === Number(state.swapGradeFilter));
  }
  if (q) cands = cands.filter((c) => c.name.toLowerCase().includes(q) || (c.itemClass || "").toLowerCase().includes(q));

  const sortCol = allCols.find((c) => c.key === sk) || allCols[0];
  const mul = sd === "asc" ? 1 : -1;
  const cmpItems = (a, b) => {
    const va = sortCol.val(a);
    const vb = sortCol.val(b);
    let cmp = sortCol.isText
      ? String(va).localeCompare(String(vb))
      : (Number(va) || 0) - (Number(vb) || 0);
    if (cmp !== 0) return cmp * mul;
    return (a.name || "").localeCompare(b.name || "");
  };

  if (cat === "WeaponGun") {
    cands.sort((a, b) => getWeaponSwapGroup(a).order - getWeaponSwapGroup(b).order || cmpItems(a, b));
  } else {
    cands.sort(cmpItems);
  }

  const currentEquippedClass = state.swapIsMissile ? slot.missileItem?.className : (!slot.removed ? slot.item?.className : null);
  const stockClass = state.swapIsMissile ? slot.stockMissile?.className : slot.stockItem?.className;
  const tbody = $("swap-tbody");
  tbody.innerHTML = "";
  const colSpan = allCols.length;
  if (!cands.length) {
    tbody.innerHTML = `<tr><td colspan="${colSpan}" style="text-align:center;padding:28px;" class="meta-sub">${t("loadout.swap.empty")}</td></tr>`;
    return;
  }
  let lastWpnGroup = null;
  for (const it of cands) {
    if (cat === "WeaponGun") {
      const grp = getWeaponSwapGroup(it);
      if (grp.key !== lastWpnGroup) {
        lastWpnGroup = grp.key;
        const gTr = document.createElement("tr");
        gTr.className = "slot-group-row";
        gTr.innerHTML = `<td colspan="${colSpan}">${grp.label}</td>`;
        tbody.appendChild(gTr);
      }
    }
    const isEquipped = !!(currentEquippedClass && it.className === currentEquippedClass);
    const tr = document.createElement("tr");
    tr.className = `slot-row ${isEquipped ? "is-equipped" : ""}`;
    tr.tabIndex = 0;
    const statCells = statCols.map((c) => {
      const alignStyle = c.align === "right" ? "text-align:right;" : "";
      return `<td class="mono" style="${alignStyle}white-space:nowrap;">${c.fmt(it)}</td>`;
    }).join("");

    const tagHtml =
      (isEquipped ? `<span class="pill pill-muted" title="${escapeAttr(t("loadout.swap.tagEquipped"))}">${t("loadout.swap.tagEquipped")}</span>` : "") +
      (stockClass && it.className === stockClass ? `<span class="pill pill-muted" title="${escapeAttr(t("loadout.swap.tagStock"))}">${t("loadout.swap.tagStock")}</span>` : "");
    tr.innerHTML = `
      <td>${renderCompCellHtml(it, sz, { category: cat, showGrade: hasMultiGrade, isEquipped, showCstone: true, showStockShips: true })}${tagHtml}</td>
      ${statCells}
      <td class="mono" style="text-align:right;white-space:nowrap;">${it.minPrice ? fmtNum(it.minPrice) : "--"}</td>
    `;
    tr.addEventListener("mouseenter", () => previewCandidate(it));
    tr.addEventListener("focusin", () => previewCandidate(it));
    tr.onkeydown = (e) => {
      if (e.target !== tr) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        tr.click();
      }
    };
    tr.onclick = (e) => {
      if (e.target.closest("a")) return;
      const applyAll = $("swap-apply-all").checked;
      const targets = swapTargets(slot, applyAll);
      for (const t of targets) {
        t.removed = false;
        if (state.swapIsMissile) {
          t.missileItem = it;
        } else {
          t.item = it;
          if (t.category === "MissileLauncher") {
            if (/MSD-/i.test(it.name || "")) { const spec = getRackSpec(it); t.missileCount = spec.count; t.missileSize = spec.mSize; }
          }
        }
      }
      state.buildMode = "custom";
      clearManualPips();
      closeSwapDrawer();
      renderAll();
      saveLastBuild();
    };
    tbody.appendChild(tr);
  }
}

function bindEvents() {
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener(LANG_CHANGED_EVENT, () => {
        const el = $("swap-modal-backdrop");
        if (el && (el.open || !el.classList.contains("hidden"))) renderSwapList();
      });
    }
    $("btn-close-swap").onclick = () => closeSwapDrawer();
    const swapBackdrop = $("swap-modal-backdrop");
    if (swapBackdrop) {
      swapBackdrop.onclick = (e) => {
        if (e.target === swapBackdrop) closeSwapDrawer();
      };
      if (typeof swapBackdrop.addEventListener === "function") {
        swapBackdrop.addEventListener("close", () => {
          headroomBase = null;
          lastPreviewItem = null;
          const hr = $("swap-headroom");
          if (hr) hr.innerHTML = "";
        });
      }
    }
    const swapTbody = $("swap-tbody");
    if (swapTbody && typeof swapTbody.addEventListener === "function") {
      swapTbody.addEventListener("mouseleave", clearPreview);
      swapTbody.addEventListener("focusout", (e) => {
        if (!swapTbody.contains(e.relatedTarget)) clearPreview();
      });
    }
    const applyAllEl = $("swap-apply-all");
    if (applyAllEl) {
      applyAllEl.onchange = () => {
        if (lastPreviewItem) previewCandidate(lastPreviewItem);
      };
    }
    $("swap-search").oninput = renderSwapList;
    $("swap-source-filter").onchange = renderSwapList;
    document.querySelectorAll("#swap-wpn-dmg-bar .wpn-dmg-btn").forEach((b) => {
      b.onclick = () => {
        state.swapDmgFilter = b.dataset.dmg || "all";
        document.querySelectorAll("#swap-wpn-dmg-bar .wpn-dmg-btn").forEach((x) => {
          x.classList.toggle("active", x.dataset.dmg === state.swapDmgFilter);
        });
        renderSwapList();
      };
    });
    $("btn-swap-stock").onclick = () => {
      const s = state.slots.find((x) => x.id === state.swapSlotId);
      if (!s) return;
      s.removed = false;
      if (state.swapIsMissile) s.missileItem = s.stockMissile;
      else s.item = s.stockItem;
      state.buildMode = "custom";
      clearManualPips();
      closeSwapDrawer();
      renderAll();
      saveLastBuild();
    };
    $("btn-swap-remove").onclick = () => {
      const s = state.slots.find((x) => x.id === state.swapSlotId);
      if (!s) return;
      const applyAll = $("swap-apply-all").checked;
      if (state.swapIsMissile) {
        const targets = applyAll
          ? state.slots.filter((x) => x.category === "MissileLauncher" && x.missileSize === s.missileSize && x.missileEditable !== false)
          : [s];
        for (const t of targets) {
          t.missileItem = null;
        }
      } else {
        const targets = (s.category === "WeaponGun" && applyAll)
          ? state.slots.filter((x) => x.category === "WeaponGun" && x.control === s.control && x.size === s.size && x.editable)
          : [s];
        for (const t of targets) {
          t.removed = true;
          if (t.category === "WeaponGun") t.item = null;
        }
      }
      state.buildMode = "custom";
      clearManualPips();
      closeSwapDrawer();
      renderAll();
      saveLastBuild();
    };
}

  return { openSwapModal, renderSwapList, bindEvents };
}
