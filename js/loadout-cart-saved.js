import { getItemSourceBadges } from "./loadout-rules.js";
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

export function createCartSavedController(ctx) {
  const { state, $, getActiveRule, getManualPips, selectShip, renderPresets, renderAll, renderPowerAndKpis, saveLastBuild, showToast, onCompareSaved } = ctx;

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
    showToast(`找不到艦船資料：${rec.shipName}`);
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
  $("saved-modal-backdrop").classList.add("hidden");
  showToast(`已載入配裝「${rec.name}」`);
}

function openSavedModal(focusSaveInput = false) {
  if (state.ship) {
    const rule = getActiveRule();
    $("saved-name-input").value = `${state.ship.name} · ${rule.name}`;
    $("saved-note-input").value = "";
  }
  $("saved-search").value = "";
  renderSavedModal();
  $("saved-modal-backdrop").classList.remove("hidden");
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
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:28px;" class="meta-sub">${state.savedLoadouts.length ? "找不到符合條件的已儲存配裝。" : "尚未儲存任何配裝，請在上方輸入名稱並點擊「💾 儲存目前配裝」。"}</td></tr>`;
    return;
  }

  for (const rec of list) {
    const tr = document.createElement("tr");
    const sum = rec.summary || {};
    const modeLabel = { scm: "SCM", nav: "NAV", sneak_scm: "潛行 SCM", sneak_nav: "潛行 NAV" }[rec.powerMode] || "SCM";
    tr.innerHTML = `
      <td>
        <strong>${escapeAttr(rec.name)}</strong>
        ${rec.note ? `<div class="meta-sub">${escapeAttr(rec.note)}</div>` : ""}
      </td>
      <td><span class="pill pill-muted">${escapeAttr(rec.shipName)}</span></td>
      <td class="meta-sub">${escapeAttr(rec.ruleName || "--")} · ${modeLabel}</td>
      <td class="mono meta-sub" style="color:var(--text);">DPS ${fmtNum(sum.sustainedDps || 0)} · SHD ${fmtNum(sum.shieldHp || 0)} · EM ${fmtNum(sum.estEm || 0)}</td>
      <td class="mono meta-sub">${formatIsoToLocal(rec.savedAt)}</td>
      <td style="text-align:right;white-space:nowrap;">
        <button type="button" class="btn btn-primary btn-sm" data-saved-act="load">載入</button>
        <button type="button" class="btn btn-secondary btn-sm" data-saved-act="compare" title="將目前配裝與此存檔並排比較">比較</button>
        <button type="button" class="btn btn-secondary btn-sm" data-saved-act="overwrite" title="用目前畫面上的艦船配裝覆寫此存檔">覆寫</button>
        <button type="button" class="btn-cart-remove" data-saved-act="delete" title="刪除此配裝" aria-label="刪除此配裝" style="vertical-align:middle;margin-left:2px;">✕</button>
      </td>
    `;
    tr.querySelector('[data-saved-act="load"]').onclick = () => applySavedLoadout(rec);
    tr.querySelector('[data-saved-act="compare"]').onclick = () => {
      $("saved-modal-backdrop").classList.add("hidden");
      if (onCompareSaved) onCompareSaved(rec.id);
    };
    tr.querySelector('[data-saved-act="overwrite"]').onclick = () => {
      if (!state.ship) return;
      const updated = snapshotCurrentLoadout(rec.name, rec.note);
      if (!updated) return;
      updated.id = rec.id;
      const idx = state.savedLoadouts.findIndex((x) => x.id === rec.id);
      if (idx >= 0) state.savedLoadouts[idx] = updated;
      saveSavedLoadouts(state.savedLoadouts);
      renderSavedModal();
      showToast(`已覆寫更新「${rec.name}」`);
    };
    tr.querySelector('[data-saved-act="delete"]').onclick = () => {
      state.savedLoadouts = state.savedLoadouts.filter((x) => x.id !== rec.id);
      saveSavedLoadouts(state.savedLoadouts);
      renderSavedModal();
      showToast(`已刪除配裝「${rec.name}」`);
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
  el.title = `購物車共 ${state.cart.length} 項（尚餘 ${remaining} 項未安裝）`;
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
    if (!silent) showToast(`已更新購物車：${entry.name}`);
  } else {
    state.cart.push(entry);
    if (!silent) showToast(`已加入購物車：${entry.qty}× ${entry.name}`);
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
    hub: "非商店／掉落取得",
    location: "",
    unitPrice: 0,
    sourceLabel: badges || "掉落限定",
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
    showToast("目前採購清單為空");
    return;
  }
  for (const l of route.lines) addShopLineToCart(l, true);
  for (const x of route.lootItems) addLootEntryToCart(x, true);
  const totalAdded = route.lines.length + route.lootItems.length;
  renderPowerAndKpis();
  showToast(`已將 ${state.ship.name} 的 ${totalAdded} 項組件全部加入購物車！`);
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
      共 <strong>${totalItems}</strong> 項 · 已購買 <strong>${boughtCount}</strong> · 已安裝 <strong>${installedCount}</strong>
    </div>
    <div>
      尚需花費：<strong style="color:var(--amber);">${fmtNum(remainBudget)} aUEC</strong>
      <span class="meta-sub" style="margin-left:8px;">（總預算 ${fmtNum(totalBudget)} aUEC）</span>
    </div>
  `;

  const tbody = $("cart-tbody");
  tbody.innerHTML = "";
  if (!state.cart.length) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:28px;" class="meta-sub">購物車目前是空的，請從「採購清單與預算」點擊「+ 加入」或「+ 全部加入購物車」。</td></tr>`;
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
      ? `艦船：${item.shipName}`
      : (item.isLoot ? "非商店／掉落取得" : `採購地點：${item.hub}`);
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
      ? `<span class="src-badge src-qv">${escapeAttr(item.sourceLabel || "掉落限定")}</span>`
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
      <td class="cart-check-cell"><input type="checkbox" data-chk="bought" ${item.bought ? "checked" : ""} aria-label="已購買" /></td>
      <td class="cart-check-cell"><input type="checkbox" data-chk="installed" ${item.installed ? "checked" : ""} aria-label="已安裝" /></td>
      <td style="text-align:center;"><button type="button" class="btn-cart-remove" title="從購物車移除" aria-label="從購物車移除">✕</button></td>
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
      state.cart = state.cart.filter((c) => c.id !== item.id);
      saveCart(state.cart);
      renderCartModal();
      renderPowerAndKpis();
    };

    tbody.appendChild(tr);
  }
}

function bindEvents() {
    $("btn-open-saved").onclick = () => openSavedModal(false);
    $("btn-quick-save-loadout").onclick = () => openSavedModal(true);
    $("btn-close-saved").onclick = () => $("saved-modal-backdrop").classList.add("hidden");
    $("saved-modal-backdrop").onclick = (e) => {
      if (e.target === $("saved-modal-backdrop")) $("saved-modal-backdrop").classList.add("hidden");
    };
    $("saved-search").oninput = renderSavedModal;
    const doSaveCurrent = () => {
      const snap = snapshotCurrentLoadout($("saved-name-input").value, $("saved-note-input").value);
      if (!snap) return;
      state.savedLoadouts.unshift(snap);
      saveSavedLoadouts(state.savedLoadouts);
      $("saved-note-input").value = "";
      renderSavedModal();
      showToast(`已儲存配裝「${snap.name}」`);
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
        if (!Array.isArray(parsed)) throw new Error("格式錯誤");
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
        showToast(`已匯入 ${added} 組配裝`);
      } catch (err) {
        showToast(`匯入失敗：${err.message}`);
      }
      e.target.value = "";
    };
    $("btn-add-all-cart").onclick = addAllRouteToCart;
    $("btn-open-cart").onclick = () => {
      renderCartModal();
      $("cart-modal-backdrop").classList.remove("hidden");
    };
    $("btn-close-cart").onclick = () => $("cart-modal-backdrop").classList.add("hidden");
    $("cart-modal-backdrop").onclick = (e) => {
      if (e.target === $("cart-modal-backdrop")) $("cart-modal-backdrop").classList.add("hidden");
    };
    document.querySelectorAll("#cart-group-switch .build-switch-btn").forEach((b) => {
      b.onclick = () => {
        state.cartGroupBy = b.dataset.group;
        renderCartModal();
      };
    });
    $("btn-cart-clear-done").onclick = () => {
      const before = state.cart.length;
      state.cart = state.cart.filter((c) => !c.installed);
      saveCart(state.cart);
      renderCartModal();
      renderPowerAndKpis();
      showToast(`已清除 ${before - state.cart.length} 項已安裝項目`);
    };
    $("btn-cart-clear-all").onclick = () => {
      if (!state.cart.length) return;
      state.cart = [];
      saveCart(state.cart);
      renderCartModal();
      renderPowerAndKpis();
      showToast("已清空購物車");
    };
    $("btn-cart-copy").onclick = async () => {
      await navigator.clipboard.writeText(buildCartPendingText(state.cart));
      showToast("已複製待採購／待安裝清單！");
    };
}

  return { openSavedModal, renderSavedModal, updateSavedBadge, isInCart, addShopLineToCart, addLootEntryToCart, addAllRouteToCart, renderCartModal, updateCartBadge, bindEvents };
}
