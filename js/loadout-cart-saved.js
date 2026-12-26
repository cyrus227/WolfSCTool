import { getItemSourceBadges, getPresetDisplayName } from "./loadout-rules.js";
import { t, LANG_CHANGED_EVENT } from "./i18n.js";
import { extractShipSlots } from "./loadout-engine.js";
import {
  saveSavedLoadouts, saveCart, snapshotLoadout, applySavedLoadoutToSlots
} from "./loadout-store.js";
import {
  fmtNum, formatIsoToLocal, escapeAttr, craftWrenchHtml,
  cstoneMiniHtml, lootVerseMiniHtml, renderCompCellHtml, buildCartPendingText
} from "./loadout-format.js";

export function cartItemId(shipClass, itemName) {
  return `${shipClass || "unknown"}::${itemName || ""}`;
}

// Persisted loot source labels may carry either locale's short badge text;
// map the known zh-Hant and en tokens to the active locale at render time.
// Unknown/official tokens (QV, CZ, Exec, Hathor, ...) pass through verbatim.
export function localizeSourceLabel(label) {
  return String(label || t("loadout.tagLootOnly"))
    .split(" / ")
    .map((part) => ({
      "商店可購": t("loadout.source.shop.short"),
      "Shop": t("loadout.source.shop.short"),
      "可製作": t("loadout.source.craftable.short"),
      "Craftable": t("loadout.source.craftable.short"),
      "其他掉落": t("loadout.source.other_loot.short"),
      "Other Loot": t("loadout.source.other_loot.short"),
      "原廠": t("loadout.source.stock.short"),
      "Stock": t("loadout.source.stock.short"),
      "僅原廠": t("loadout.source.stock_only.short"),
      "Stock Only": t("loadout.source.stock_only.short"),
      "掉落限定": t("loadout.tagLootOnly"),
      "Loot only": t("loadout.tagLootOnly")
    }[part] || part))
    .join(" / ");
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

const ICON_X = '<svg class="icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 5l14 14M19 5L5 19"/></svg>';

export function createCartSavedController(ctx) {
  const { state, $, getActiveRule, getManualPips, selectShip, renderPresets, renderAll, renderPowerAndKpis, saveLastBuild, showToast, onCompareSaved } = ctx;
  const cloneJson = (v) => JSON.parse(JSON.stringify(v));
  // Built-in preset names stored on saved records translate live; custom
  // or renamed rule names display verbatim.
  const savedRuleDisplayName = (rec) => getPresetDisplayName({
    id: rec.ruleId, name: rec.ruleName || "--", builtin: !!rec.ruleId
  });
  let clearAllArmTimer = null;
  function disarmClearAll() {
    clearTimeout(clearAllArmTimer);
    clearAllArmTimer = null;
    const btn = $("btn-cart-clear-all");
    if (btn) {
      btn.textContent = t("loadout.cartClearAll");
      btn.classList.remove("is-armed");
      if (btn.dataset) delete btn.dataset.armed;
    }
  }

// Saved Loadouts (My Loadout) — self-contained localStorage persistence
function updateSavedBadge() {
  const el = $("saved-count-badge");
  if (el) el.textContent = String(state.savedLoadouts.length);
}

function snapshotCurrentLoadout(name, note = "") {
  return snapshotLoadout({
    name, note,
    ship: state.ship, slots: state.slots, itemMaps: state.itemMaps, rule: getActiveRule(),
    powerMode: state.powerMode, buildMode: state.buildMode,
    manualPips: getManualPips(), manualPipsByMode: state.manualPipsByMode
  });
}

function applySavedLoadout(rec) {
  if (!rec) return;
  const ship = state.ships.find((s) => s.className === rec.shipClass);
  if (!ship) {
    showToast(t("loadout.saved.shipNotFound", { name: rec.shipName }));
    return;
  }
  if (rec.ruleId && state.rules.some((r) => r.id === rec.ruleId)) {
    state.activeRuleId = rec.ruleId;
  }
  selectShip(ship, false);
  state.slots = extractShipSlots(ship, state.itemMaps);

  const applied = applySavedLoadoutToSlots(state.slots, rec, state.itemMaps);
  state.powerMode = applied.powerMode;
  state.buildMode = applied.buildMode;
  state.manualPipsByMode = applied.manualPipsByMode;
  renderPresets();
  renderAll();
  saveLastBuild();
  closeDialog($("saved-modal-backdrop"));
  showToast(t("loadout.saved.toastLoaded", { name: rec.name }));
}

function openSavedModal(focusSaveInput = false) {
  if (state.ship) {
    const rule = getActiveRule();
    $("saved-name-input").value = `${state.ship.name} · ${getPresetDisplayName(rule)}`;
    $("saved-note-input").value = "";
  }
  $("saved-search").value = "";
  renderSavedModal();
  openDialog($("saved-modal-backdrop"));
  if (focusSaveInput) {
    setTimeout(() => {
      $("saved-name-input").focus();
      $("saved-name-input").select();
    }, 30);
  }
}

function renderSavedModal() {
  updateSavedBadge();
  const q = ($("saved-search")?.value || "").trim().toLowerCase();
  const list = state.savedLoadouts.filter((rec) => {
    if (!q) return true;
    return (
      (rec.name || "").toLowerCase().includes(q) ||
      (rec.shipName || "").toLowerCase().includes(q) ||
      (rec.note || "").toLowerCase().includes(q) ||
      (rec.ruleName || "").toLowerCase().includes(q)
    );
  });

  const tbody = $("saved-tbody");
  tbody.innerHTML = "";
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:28px;" class="meta-sub">${state.savedLoadouts.length ? t("loadout.saved.emptyNoMatch") : t("loadout.saved.emptyNone")}</td></tr>`;
    return;
  }

  for (const rec of list) {
    const tr = document.createElement("tr");
    const sum = rec.summary || {};
    const modeLabel = { scm: "SCM", nav: "NAV", sneak_scm: t("loadout.modeSneakScm"), sneak_nav: t("loadout.modeSneakNav") }[rec.powerMode] || "SCM";
    tr.innerHTML = `
      <td>
        <strong>${escapeAttr(rec.name)}</strong>
        ${rec.note ? `<div class="meta-sub">${escapeAttr(rec.note)}</div>` : ""}
      </td>
      <td><span class="pill pill-muted">${escapeAttr(rec.shipName)}</span></td>
      <td class="meta-sub">${escapeAttr(savedRuleDisplayName(rec))} · ${modeLabel}</td>
      <td class="mono meta-sub" style="color:var(--text);">DPS ${fmtNum(sum.sustainedDps || 0)} · SHD ${fmtNum(sum.shieldHp || 0)} · EM ${fmtNum(sum.estEm || 0)}</td>
      <td class="mono meta-sub">${formatIsoToLocal(rec.savedAt)}</td>
      <td style="text-align:right;white-space:nowrap;">
        <button type="button" class="btn btn-primary btn-sm" data-saved-act="load">${t("loadout.saved.load")}</button>
        <button type="button" class="btn btn-secondary btn-sm" data-saved-act="compare" title="${escapeAttr(t("loadout.saved.compareTitle"))}">${t("loadout.saved.compare")}</button>
        <button type="button" class="btn btn-secondary btn-sm" data-saved-act="overwrite" title="${escapeAttr(t("loadout.saved.overwriteTitle"))}">${t("loadout.saved.overwrite")}</button>
        <button type="button" class="btn-cart-remove" data-saved-act="delete" title="${escapeAttr(t("loadout.saved.deleteTitle"))}" aria-label="${escapeAttr(t("loadout.saved.deleteTitle"))}" style="vertical-align:middle;margin-left:2px;">${ICON_X}</button>
      </td>
    `;
    tr.querySelector('[data-saved-act="load"]').onclick = () => applySavedLoadout(rec);
    tr.querySelector('[data-saved-act="compare"]').onclick = () => {
      closeDialog($("saved-modal-backdrop"));
      if (onCompareSaved) onCompareSaved(rec.id);
    };
    tr.querySelector('[data-saved-act="overwrite"]').onclick = () => {
      if (!state.ship) return;
      const updated = snapshotCurrentLoadout(rec.name, rec.note);
      if (!updated) return;
      const snapshot = cloneJson(state.savedLoadouts);
      updated.id = rec.id;
      const idx = state.savedLoadouts.findIndex((x) => x.id === rec.id);
      if (idx >= 0) state.savedLoadouts[idx] = updated;
      saveSavedLoadouts(state.savedLoadouts);
      renderSavedModal();
      showToast(t("loadout.saved.toastOverwritten", { name: rec.name }), {
        onUndo: () => {
          state.savedLoadouts = cloneJson(snapshot);
          saveSavedLoadouts(state.savedLoadouts);
          renderSavedModal();
        }
      });
    };
    tr.querySelector('[data-saved-act="delete"]').onclick = () => {
      const snapshot = cloneJson(state.savedLoadouts);
      state.savedLoadouts = state.savedLoadouts.filter((x) => x.id !== rec.id);
      saveSavedLoadouts(state.savedLoadouts);
      renderSavedModal();
      showToast(t("loadout.saved.toastDeleted", { name: rec.name }), {
        onUndo: () => {
          state.savedLoadouts = cloneJson(snapshot);
          saveSavedLoadouts(state.savedLoadouts);
          renderSavedModal();
        }
      });
    };
    tbody.appendChild(tr);
  }
}

// Shopping Cart
function isInCart(shipClass, itemName) {
  const id = cartItemId(shipClass, itemName);
  return state.cart.some((c) => c.id === id);
}

function updateCartBadge() {
  const el = $("cart-count-badge");
  if (!el) return;
  const remaining = state.cart.filter((c) => !c.installed).length;
  el.textContent = String(remaining);
  el.title = t("loadout.cart.badgeTitle", { total: state.cart.length, pending: remaining });
}

function upsertCartItem(entry, silent = false) {
  const existing = state.cart.find((c) => c.id === entry.id);
  if (existing) {
    existing.qty = entry.qty;
    existing.shop = entry.shop;
    existing.hub = entry.hub;
    existing.location = entry.location;
    existing.unitPrice = entry.unitPrice;
    existing.isLoot = entry.isLoot;
    existing.sourceLabel = entry.sourceLabel;
    if (!silent) showToast(t("loadout.cart.toastUpdated", { name: entry.name }));
  } else {
    state.cart.push(entry);
    if (!silent) showToast(t("loadout.cart.toastAdded", { qty: entry.qty, name: entry.name }));
  }
  saveCart(state.cart);
  updateCartBadge();
}

function addShopLineToCart(l, silent = false) {
  if (!state.ship || !l) return;
  const fullItem = state.itemMaps?.byName?.get(String(l.name || "").toLowerCase()) || null;
  upsertCartItem({
    id: cartItemId(state.ship.className, l.name),
    shipClass: state.ship.className,
    shipName: state.ship.name,
    name: l.name,
    qty: l.qty || 1,
    isLoot: false,
    shop: l.shop,
    hub: l.hub || l.shop,
    location: l.location || "",
    unitPrice: l.unitPrice || 0,
    sourceLabel: "",
    uuid: fullItem?.uuid || "",
    craftable: !!fullItem?.craftable,
    fyBpSlug: fullItem?.fyBpSlug || "",
    bought: false,
    installed: false
  }, silent);
}

function addLootEntryToCart(x, silent = false) {
  if (!state.ship || !x?.item) return;
  const it = x.item;
  const badges = getItemSourceBadges(it).map((b) => b.short).join(" / ");
  upsertCartItem({
    id: cartItemId(state.ship.className, it.name),
    shipClass: state.ship.className,
    shipName: state.ship.name,
    name: it.name,
    qty: x.qty || 1,
    isLoot: true,
    shop: "",
    hub: t("loadout.cart.lootHub"),
    location: "",
    unitPrice: 0,
    sourceLabel: badges || t("loadout.tagLootOnly"),
    uuid: it.uuid || "",
    craftable: !!it.craftable,
    fyBpSlug: it.fyBpSlug || "",
    bought: false,
    installed: false
  }, silent);
}

function addAllRouteToCart() {
  const route = state.lastRoute;
  if (!state.ship || (!route.lines.length && !route.lootItems.length)) {
    showToast(t("loadout.cart.toastRouteEmpty"));
    return;
  }
  for (const l of route.lines) addShopLineToCart(l, true);
  for (const x of route.lootItems) addLootEntryToCart(x, true);
  const totalAdded = route.lines.length + route.lootItems.length;
  renderPowerAndKpis();
  showToast(t("loadout.cart.toastAllAdded", { ship: state.ship.name, count: totalAdded }));
}

function renderCartModal() {
  updateCartBadge();
  document.querySelectorAll("#cart-group-switch .build-switch-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.group === state.cartGroupBy);
  });

  const totalItems = state.cart.length;
  const boughtCount = state.cart.filter((c) => c.bought).length;
  const installedCount = state.cart.filter((c) => c.installed).length;
  const totalBudget = state.cart.reduce((a, c) => a + (c.isLoot ? 0 : (c.unitPrice || 0) * (c.qty || 1)), 0);
  const remainBudget = state.cart.reduce((a, c) => a + (c.isLoot || c.bought ? 0 : (c.unitPrice || 0) * (c.qty || 1)), 0);

  $("cart-summary-bar").innerHTML = `
    <div>
      ${t("loadout.cart.summaryCounts", { total: totalItems, bought: boughtCount, installed: installedCount })}
    </div>
    <div>
      ${t("loadout.cart.summaryRemain")}<strong style="color:var(--amber);">${fmtNum(remainBudget)} aUEC</strong>
      <span class="meta-sub" style="margin-left:8px;">${t("loadout.cart.summaryTotalBudget", { total: fmtNum(totalBudget) })}</span>
    </div>
  `;

  const tbody = $("cart-tbody");
  tbody.innerHTML = "";
  if (!state.cart.length) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:28px;" class="meta-sub">${t("loadout.cart.empty")}</td></tr>`;
    return;
  }

  const sorted = [...state.cart].sort((a, b) => {
    const ga = state.cartGroupBy === "ship" ? (a.shipName || "") : (a.hub || "zzz");
    const gb = state.cartGroupBy === "ship" ? (b.shipName || "") : (b.hub || "zzz");
    return ga.localeCompare(gb) || Number(a.installed) - Number(b.installed) || (a.name || "").localeCompare(b.name || "");
  });

  let lastGroup = null;
  for (const item of sorted) {
    const groupTitle = state.cartGroupBy === "ship"
      ? t("loadout.cart.groupShip", { name: item.shipName })
      : (item.isLoot ? t("loadout.cart.lootHub") : t("loadout.cart.groupHub", { hub: item.hub }));
    if (groupTitle !== lastGroup) {
      lastGroup = groupTitle;
      const gTr = document.createElement("tr");
      gTr.className = "slot-group-row";
      gTr.innerHTML = `<td colspan="8">${escapeAttr(groupTitle)}</td>`;
      tbody.appendChild(gTr);
    }

    const subtotal = item.isLoot ? 0 : (item.unitPrice || 0) * (item.qty || 1);
    const isDone = item.bought && item.installed;
    const tr = document.createElement("tr");
    tr.className = isDone ? "cart-row-done" : "";
    const locHtml = item.isLoot
      ? `<span class="src-badge src-qv">${escapeAttr(localizeSourceLabel(item.sourceLabel))}</span>`
      : `${escapeAttr(item.shop)} <span class="meta-sub">(${escapeAttr(item.location)})</span>`;

    const fullItem = state.itemMaps?.byName?.get(String(item.name || "").toLowerCase()) || null;
    const cartCompHtml = fullItem
      ? renderCompCellHtml(fullItem, fullItem.size, { category: fullItem.type, showCstone: true })
      : `${craftWrenchHtml(item)}<strong>${escapeAttr(item.name)}</strong><span class="comp-ext-links">${cstoneMiniHtml(item)}${lootVerseMiniHtml(item)}</span>`;

    tr.innerHTML = `
      <td><span class="pill pill-muted">${escapeAttr(item.shipName)}</span></td>
      <td>
        <div class="cart-qty-ctrl">
          <button type="button" class="cart-qty-btn" data-qty="-1">−</button>
          <span class="mono" style="min-width:18px;text-align:center;">${item.qty}</span>
          <button type="button" class="cart-qty-btn" data-qty="1">+</button>
        </div>
      </td>
      <td>${cartCompHtml}</td>
      <td>${locHtml}</td>
      <td class="mono" style="text-align:right;">${item.isLoot ? "--" : fmtNum(subtotal)}</td>
      <td class="cart-check-cell"><input type="checkbox" data-chk="bought" ${item.bought ? "checked" : ""} aria-label="${escapeAttr(t("loadout.cart.boughtAria"))}" /></td>
      <td class="cart-check-cell"><input type="checkbox" data-chk="installed" ${item.installed ? "checked" : ""} aria-label="${escapeAttr(t("loadout.cart.installedAria"))}" /></td>
      <td style="text-align:center;"><button type="button" class="btn-cart-remove" title="${escapeAttr(t("loadout.cart.removeTitle"))}" aria-label="${escapeAttr(t("loadout.cart.removeTitle"))}">${ICON_X}</button></td>
    `;

    tr.querySelectorAll(".cart-qty-btn").forEach((b) => {
      b.onclick = () => {
        const nextQty = Math.max(1, (item.qty || 1) + Number(b.dataset.qty));
        item.qty = nextQty;
        saveCart(state.cart);
        renderCartModal();
      };
    });
    tr.querySelector('input[data-chk="bought"]').onchange = (e) => {
      item.bought = e.target.checked;
      if (!item.bought) item.installed = false;
      saveCart(state.cart);
      renderCartModal();
    };
    tr.querySelector('input[data-chk="installed"]').onchange = (e) => {
      item.installed = e.target.checked;
      if (item.installed) item.bought = true;
      saveCart(state.cart);
      renderCartModal();
    };
    tr.querySelector(".btn-cart-remove").onclick = () => {
      const snapshot = cloneJson(state.cart);
      state.cart = state.cart.filter((c) => c.id !== item.id);
      saveCart(state.cart);
      renderCartModal();
      renderPowerAndKpis();
      showToast(t("loadout.cart.toastRemoved", { name: item.name }), {
        onUndo: () => {
          state.cart = cloneJson(snapshot);
          saveCart(state.cart);
          renderCartModal();
          renderPowerAndKpis();
        }
      });
    };

    tbody.appendChild(tr);
  }
}

function bindEvents() {
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener(LANG_CHANGED_EVENT, () => {
        updateSavedBadge();
        updateCartBadge();
        const savedEl = $("saved-modal-backdrop");
        if (savedEl && (savedEl.open || !savedEl.classList.contains("hidden"))) renderSavedModal();
        const cartEl = $("cart-modal-backdrop");
        if (cartEl && (cartEl.open || !cartEl.classList.contains("hidden"))) {
          renderCartModal();
          const clearBtn = $("btn-cart-clear-all");
          if (clearBtn?.dataset?.armed) clearBtn.textContent = t("loadout.cart.clearAllArmed");
          else disarmClearAll();
        }
      });
    }
    $("btn-open-saved").onclick = () => openSavedModal(false);
    $("btn-quick-save-loadout").onclick = () => openSavedModal(true);
    $("btn-close-saved").onclick = () => closeDialog($("saved-modal-backdrop"));
    $("saved-modal-backdrop").onclick = (e) => {
      if (e.target === $("saved-modal-backdrop")) closeDialog($("saved-modal-backdrop"));
    };
    $("saved-search").oninput = renderSavedModal;
    const doSaveCurrent = () => {
      const snap = snapshotCurrentLoadout($("saved-name-input").value, $("saved-note-input").value);
      if (!snap) return;
      state.savedLoadouts.unshift(snap);
      saveSavedLoadouts(state.savedLoadouts);
      $("saved-note-input").value = "";
      renderSavedModal();
      showToast(t("loadout.saved.toastSaved", { name: snap.name }));
    };
    $("btn-save-current-loadout").onclick = doSaveCurrent;
    $("saved-name-input").onkeydown = (e) => {
      if (e.key === "Enter") { e.preventDefault(); doSaveCurrent(); }
    };
    $("btn-saved-export").onclick = () => {
      const blob = new Blob([JSON.stringify(state.savedLoadouts, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "wolfsctool-my-loadouts.json";
      a.click();
    };
    $("btn-saved-import").onclick = () => $("file-saved-import").click();
    $("file-saved-import").onchange = async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const parsed = JSON.parse(await f.text());
        if (!Array.isArray(parsed)) throw new Error(t("loadout.common.invalidFormat"));
        const existingIds = new Set(state.savedLoadouts.map((x) => x.id));
        let added = 0;
        for (const item of parsed) {
          if (!item?.shipClass || !item?.name) continue;
          if (!item.id || existingIds.has(item.id)) {
            item.id = `lo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          }
          state.savedLoadouts.push(item);
          existingIds.add(item.id);
          added++;
        }
        saveSavedLoadouts(state.savedLoadouts);
        renderSavedModal();
        showToast(t("loadout.saved.toastImported", { count: added }));
      } catch (err) {
        showToast(t("loadout.common.toastImportFailed", { msg: err.message }));
      }
      e.target.value = "";
    };
    $("btn-add-all-cart").onclick = addAllRouteToCart;
    $("btn-open-cart").onclick = () => {
      renderCartModal();
      disarmClearAll();
      openDialog($("cart-modal-backdrop"));
    };
    $("btn-close-cart").onclick = () => { disarmClearAll(); closeDialog($("cart-modal-backdrop")); };
    $("cart-modal-backdrop").onclick = (e) => {
      if (e.target === $("cart-modal-backdrop")) { disarmClearAll(); closeDialog($("cart-modal-backdrop")); }
    };
    document.querySelectorAll("#cart-group-switch .build-switch-btn").forEach((b) => {
      b.onclick = () => {
        state.cartGroupBy = b.dataset.group;
        renderCartModal();
      };
    });
    $("btn-cart-clear-done").onclick = () => {
      const snapshot = cloneJson(state.cart);
      const before = state.cart.length;
      state.cart = state.cart.filter((c) => !c.installed);
      const removed = before - state.cart.length;
      saveCart(state.cart);
      renderCartModal();
      renderPowerAndKpis();
      if (removed > 0) {
        showToast(t("loadout.cart.toastClearedDone", { count: removed }), {
          onUndo: () => {
            state.cart = cloneJson(snapshot);
            saveCart(state.cart);
            renderCartModal();
            renderPowerAndKpis();
          }
        });
      } else {
        showToast(t("loadout.cart.toastClearedDone", { count: 0 }));
      }
    };
    $("btn-cart-clear-all").onclick = (e) => {
      if (!state.cart.length) return;
      const btn = e.currentTarget;
      if (!btn.dataset.armed) {
        btn.dataset.armed = "1";
        btn.textContent = t("loadout.cart.clearAllArmed");
        btn.classList.add("is-armed");
        clearTimeout(clearAllArmTimer);
        clearAllArmTimer = setTimeout(disarmClearAll, 4000);
        return;
      }
      disarmClearAll();
      const snapshot = cloneJson(state.cart);
      state.cart = [];
      saveCart(state.cart);
      renderCartModal();
      renderPowerAndKpis();
      showToast(t("loadout.cart.toastClearedAll"), {
        onUndo: () => {
          state.cart = cloneJson(snapshot);
          saveCart(state.cart);
          renderCartModal();
          renderPowerAndKpis();
        }
      });
    };
    $("btn-cart-copy").onclick = async () => {
      try {
        await navigator.clipboard.writeText(buildCartPendingText(state.cart));
      } catch {
        showToast(t("loadout.cart.toastClipboardFailed"));
        return;
      }
      showToast(t("loadout.cart.toastCopiedList"));
    };
}

  return { openSavedModal, renderSavedModal, updateSavedBadge, isInCart, addShopLineToCart, addLootEntryToCart, addAllRouteToCart, renderCartModal, updateCartBadge, bindEvents };
}
