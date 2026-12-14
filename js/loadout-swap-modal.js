import { normalizeAllowedSources } from "./loadout-rules.js";
import { getCandidatesForSlot, getRackSpec } from "./loadout-engine.js";
import {
  fmtNum, escapeAttr, gradeLetter, renderCompCellHtml,
  getSwapStatColumns, getWeaponSwapGroup, getWeaponDmgCategory
} from "./loadout-format.js";

export function createSwapModalController(ctx) {
  const { state, $, getActiveRule, clearManualPips, renderAll, saveLastBuild } = ctx;

// Swap Modal
function openSwapModal(slot, isMissile) {
  state.swapSlotId = slot.id;
  state.swapIsMissile = isMissile;
  state.swapDmgFilter = "all";
  state.swapClassFilter = "all";
  state.swapGradeFilter = "all";
  const cat = isMissile ? "Missile" : slot.category;
  const sz = isMissile ? slot.missileSize : slot.size;
  state.swapSort = { ...getSwapStatColumns(cat, state.ship).defaultSort };
  $("swap-modal-title").textContent = isMissile
    ? `更換飛彈（S${sz} · ${slot.label}）`
    : `更換 ${slot.label}（S${sz} ${cat}）`;
  $("swap-search").value = "";
  $("swap-source-filter").value = "all";
  const dmgBar = $("swap-wpn-dmg-bar");
  if (dmgBar) {
    dmgBar.classList.toggle("hidden", cat !== "WeaponGun");
    dmgBar.querySelectorAll(".wpn-dmg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.dmg === "all");
    });
  }
  const coolerCount = state.slots.filter((s) => s.category === "Cooler").length;
  const canRemoveCooler = !isMissile && slot.category === "Cooler" && coolerCount >= 2;
  const canRemoveWeapon = !isMissile && slot.category === "WeaponGun" && slot.editable;
  const canRemoveMissile = isMissile && slot.missileEditable !== false;
  const rmBtn = $("btn-swap-remove");
  rmBtn.classList.toggle("hidden", !(canRemoveCooler || canRemoveWeapon || canRemoveMissile));
  rmBtn.textContent = canRemoveMissile
    ? "卸除此飛彈（留空）"
    : canRemoveWeapon
      ? "卸除此武器（留空）"
      : "移除此冷卻器（留空）";
  renderSwapList();
  $("swap-modal-backdrop").classList.remove("hidden");
}

function renderSwapList() {
  const slot = state.slots.find((s) => s.id === state.swapSlotId);
  if (!slot) return;
  const cat = state.swapIsMissile ? "Missile" : slot.category;
  const sz = state.swapIsMissile ? slot.missileSize : slot.size;
  const srcFilter = $("swap-source-filter").value;
  const allowedFilter = srcFilter === "rule" ? normalizeAllowedSources(getActiveRule()) : srcFilter;
  const q = $("swap-search").value.trim().toLowerCase();

  const { cols: statCols } = getSwapStatColumns(cat, state.ship);
  const allCols = [
    { key: "name", label: "組件名稱", align: "left", defaultDir: "asc", isText: true, val: (it) => it.name || "" },
    ...statCols,
    { key: "price", label: "最低價", align: "right", defaultDir: "asc", val: (it) => it.minPrice || Number.MAX_SAFE_INTEGER }
  ];

  // Render sortable table header
  const thead = $("swap-thead");
  const sk = state.swapSort.key;
  const sd = state.swapSort.dir;
  thead.innerHTML = `<tr>${allCols.map((c) => {
    const isSorted = sk === c.key;
    const arrow = isSorted ? (sd === "asc" ? "▲" : "▼") : "⇅";
    const alignStyle = c.align === "right" ? "text-align:right;" : "";
    return `<th class="th-sort ${isSorted ? "is-sorted" : ""}" data-sort="${c.key}" style="${alignStyle}">${c.label}<span class="th-sort-arrow">${arrow}</span></th>`;
  }).join("")}</tr>`;
  thead.querySelectorAll("th[data-sort]").forEach((th) => {
    th.onclick = () => {
      const k = th.dataset.sort;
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
      clsEl.innerHTML = `<span class="swap-attr-label">類型</span>` +
        `<button type="button" class="swap-attr-btn ${state.swapClassFilter === "all" ? "active" : ""}" data-cls="all">全部</button>` +
        distinctClasses.map((cls) => `<button type="button" class="swap-attr-btn ${state.swapClassFilter === cls ? "active" : ""}" data-cls="${escapeAttr(cls)}">${escapeAttr(cls)}</button>`).join("");
      clsEl.querySelectorAll("button[data-cls]").forEach((b) => {
        b.onclick = () => {
          state.swapClassFilter = b.dataset.cls || "all";
          renderSwapList();
        };
      });
    }
    if (hasMultiGrade) {
      grdEl.innerHTML = `<span class="swap-attr-label">等級</span>` +
        `<button type="button" class="swap-attr-btn ${state.swapGradeFilter === "all" ? "active" : ""}" data-grd="all">全部</button>` +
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
  const tbody = $("swap-tbody");
  tbody.innerHTML = "";
  const colSpan = allCols.length;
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
    const statCells = statCols.map((c) => {
      const alignStyle = c.align === "right" ? "text-align:right;" : "";
      return `<td class="mono" style="${alignStyle}white-space:nowrap;">${c.fmt(it)}</td>`;
    }).join("");

    tr.innerHTML = `
      <td>${renderCompCellHtml(it, sz, { category: cat, showGrade: hasMultiGrade, isEquipped, showCstone: true, showStockShips: true })}</td>
      ${statCells}
      <td class="mono" style="text-align:right;white-space:nowrap;">${it.minPrice ? fmtNum(it.minPrice) : "--"}</td>
    `;
    tr.onclick = (e) => {
      if (e.target.closest("a")) return;
      const applyAll = $("swap-apply-all").checked;
      const targets = applyAll
        ? state.slots.filter((s) =>
            s.category === slot.category &&
            (s.category !== "WeaponGun" || s.control === slot.control) &&
            (state.swapIsMissile ? s.missileSize === slot.missileSize : (s.size === slot.size && s.editable))
          )
        : [slot];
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
      $("swap-modal-backdrop").classList.add("hidden");
      renderAll();
      saveLastBuild();
    };
    tbody.appendChild(tr);
  }
}

function bindEvents() {
    $("btn-close-swap").onclick = () => $("swap-modal-backdrop").classList.add("hidden");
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
      $("swap-modal-backdrop").classList.add("hidden");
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
      $("swap-modal-backdrop").classList.add("hidden");
      renderAll();
      saveLastBuild();
    };
}

  return { openSwapModal, renderSwapList, bindEvents };
}
