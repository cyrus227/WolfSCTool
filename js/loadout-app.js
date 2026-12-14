import {
  loadRules, saveRules, resetDefaultRules, cloneRule,
  SOURCE_OPTIONS, ALL_SOURCE_IDS, PRIORITY_LABELS,
  normalizeAllowedSources, setLootVerseAvailable, isItemLootable, getItemSourceTag, getItemSourceBadges,
  getItemStockShips, getCstoneUrl, getLootVerseUrl, getFleetYardsBlueprintUrl, formatSourcesSummary
} from "./loadout-rules.js";
import {
  buildItemMaps, extractShipSlots, getCandidatesForSlot,
  autoBuildShip, findBestRadarForSlot, findBestCoolerForSlot, simulatePower, computeWeaponCapStats, computeHeadlineStats, computeQdMetrics, computeShoppingRoute
} from "./loadout-engine.js";
import { startVersionWatcher } from "./version-check.js";

const $ = (id) => document.getElementById(id);
const CART_STORAGE_KEY = "wolfsctool_loadout_cart_v1";
const SAVED_LOADOUTS_KEY = "wolfsctool_saved_loadouts_v1";

function loadSavedLoadouts() {
  try {
    const raw = localStorage.getItem(SAVED_LOADOUTS_KEY);
    const arr = JSON.parse(raw || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveSavedLoadouts(list) {
  localStorage.setItem(SAVED_LOADOUTS_KEY, JSON.stringify(list));
}

function loadCart() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    const arr = JSON.parse(raw || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveCart(cart) {
  localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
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

function showToast(msg) {
  const el = $("lo-toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), 2800);
}

function getActiveRule() {
  return state.rules.find((r) => r.id === state.activeRuleId) || state.rules[0];
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString("en-US");
}

function formatIsoToLocal(iso) {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const pad = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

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

function escapeAttr(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const GRADED_CATEGORIES = new Set(["Shield", "PowerPlant", "Cooler", "QuantumDrive", "Radar"]);

function gradeLetter(grade) {
  const g = Number(grade);
  return g === 1 ? "A" : g === 2 ? "B" : g === 3 ? "C" : g === 4 ? "D" : "";
}

function gradeBadgeHtml(grade) {
  const letter = gradeLetter(grade);
  if (!letter) return "";
  return `<span class="grade-badge grade-${letter.toLowerCase()}" title="Grade ${letter}">${letter}</span>`;
}

function sourceIconHtml(item) {
  if (!item) return `<span class="src-icon-spacer" aria-hidden="true"></span>`;
  if (item.buyable) {
    return `<span class="src-icon src-icon-shop" title="遊戲內商店可購">🛒</span>`;
  }
  if (!isItemLootable(item)) {
    return `<span class="src-icon-spacer" aria-hidden="true"></span>`;
  }
  const badges = getItemSourceBadges(item);
  const detail = badges.map((b) => b.label).join(" / ") || "非商店／掉落取得";
  return `<span class="src-icon src-icon-loot" title="${escapeAttr(`非商店／掉落取得：${detail}`)}">📦</span>`;
}

function craftWrenchHtml(item) {
  if (!item?.craftable) return "";
  const url = getFleetYardsBlueprintUrl(item);
  if (!url) return `<span class="craft-wrench" title="可製作（具有官方藍圖）">🔧</span>`;
  return `<a class="craft-wrench" href="${url}" target="_blank" rel="noopener noreferrer" title="可製作（有藍圖）— 點擊前往 FleetYards 藍圖頁">🔧</a>`;
}

function craftWrenchSlotHtml(item) {
  return item?.craftable ? craftWrenchHtml(item) : `<span class="src-icon-spacer" aria-hidden="true"></span>`;
}

function missileSeekerIconHtml(item) {
  if (!item || item.type !== "Missile" || !item.missile?.signal) return "";
  const sig = String(item.missile.signal).toLowerCase();
  if (sig.startsWith("em") || sig.includes("electro")) {
    return `<span class="wpn-dmg-icon msl-sig-em" title="電磁導引 (EM)"><svg viewBox="0 0 16 16" fill="currentColor"><path d="M9.4 1.5L3.5 9h4l-.9 5.5L12.5 7h-4l.9-5.5z"/></svg></span>`;
  }
  if (sig.startsWith("ir") || sig.includes("infra")) {
    return `<span class="wpn-dmg-icon msl-sig-ir" title="紅外線導引 (IR)"><svg viewBox="0 0 16 16" fill="currentColor"><path d="M8.5 1.5c.3 2.3-1.4 3.6-1.4 5.3 0 .9.6 1.6 1.4 1.6.9 0 1.4-.7 1.6-1.7 1.5 1.1 2.4 2.6 2.4 4.3 0 2.3-1.9 4-4.5 4S3.5 13.3 3.5 11c0-2.5 1.9-4.7 5-9.5z"/></svg></span>`;
  }
  if (sig.startsWith("cs") || sig.includes("cross")) {
    return `<span class="wpn-dmg-icon msl-sig-cs" title="截面積導引 (CS)"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="8" cy="8" r="4.5"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2"/></svg></span>`;
  }
  return "";
}

function renderCompCellHtml(item, size, opts = {}) {
  if (!item) return `<span class="meta-sub">--</span>`;
  const cat = opts.category || item.type || "";
  const showGrade = typeof opts.showGrade === "boolean" ? opts.showGrade : GRADED_CATEGORIES.has(cat);
  const subType = item.itemClass || (cat === "WeaponGun" ? (item.itemType || "") : "");
  const subLine = `S${size || item.size || 1}${subType ? ` · ${subType}` : ""}`;
  const showIcons = opts.showIcons !== false;
  const extLinksHtml = opts.showCstone
    ? `<span class="comp-ext-links">${cstoneMiniHtml(item)}${lootVerseMiniHtml(item)}</span>`
    : "";
  return `
    <div class="comp-cell">
      ${showIcons ? `<div class="comp-icons">${sourceIconHtml(item)}${craftWrenchSlotHtml(item)}</div>` : ""}
      ${showGrade ? gradeBadgeHtml(item.grade) : ""}
      <div class="comp-info">
        <div class="comp-name-line">${weaponDmgIconHtml(item)}${missileSeekerIconHtml(item)}<strong>${escapeAttr(item.name || "--")}</strong>${chargeUpBadgeHtml(item)}${extLinksHtml}</div>
        <div class="comp-sub-line">${escapeAttr(subLine)}</div>
      </div>
    </div>
  `;
}

function weaponDmgIconHtml(item) {
  if (!item || item.type !== "WeaponGun" || !item.weapon) return "";
  const w = item.weapon;
  const e = Number(w.dmgEnergy) || 0;
  const p = Number(w.dmgPhysical) || 0;
  const d = Number(w.dmgDistort) || 0;
  if (d > 0 && d >= e && d >= p) {
    return `<span class="wpn-dmg-icon wpn-dmg-distortion" title="干擾武器 (Distortion)"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8h2.5l2-4.5 2.5 9 2-4.5H14.5"/></svg></span>`;
  }
  if (p > 0 && p >= e) {
    return `<span class="wpn-dmg-icon wpn-dmg-ballistic" title="實彈武器 (Ballistic)"><svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 1.5C6.3 3.4 5.5 5.4 5.5 7.5V12h5V7.5c0-2.1-.8-4.1-2.5-6zM5.5 13h5v1.5h-5V13z"/></svg></span>`;
  }
  if (e > 0) {
    return `<span class="wpn-dmg-icon wpn-dmg-energy" title="能量武器 (Energy)"><svg viewBox="0 0 16 16" fill="currentColor"><path d="M9.4 1.5L3.5 9h4l-.9 5.5L12.5 7h-4l.9-5.5z"/></svg></span>`;
  }
  return "";
}

function cstoneMiniHtml(item) {
  const url = getCstoneUrl(item);
  if (!url) return "";
  return `<a class="ext-icon-link" href="${url}" target="_blank" rel="noopener noreferrer" title="在 Cornerstone Item Finder 開啟"><img src="https://finder.cstone.space/ico.png" alt="CStone" width="15" height="15" loading="lazy" /></a>`;
}

function lootVerseMiniHtml(item) {
  if (!item || !item.className) return "";
  const url = getLootVerseUrl(item);
  if (!url) return "";
  return `<a class="ext-icon-link" href="${url}" target="_blank" rel="noopener noreferrer" title="在 Loot Verse 查看箱子掉落位置、商店與 NPC 艦船"><svg viewBox="0 0 32 32" width="15" height="15" aria-hidden="true"><rect width="32" height="32" rx="6" fill="#04090f"/><g fill="none" stroke="#3ccbf0" stroke-width="2.2" stroke-linejoin="round"><path d="M9 4H4v5M23 4h5v5M28 23v5h-5M9 28H4v-5"/><path d="M16 8.5 23 12.3v7.4L16 23.5 9 19.7v-7.4z"/><path d="M9 12.3 16 16.1l7-3.8M16 16.1v7.4"/></g></svg></a>`;
}

function stockShipsHintHtml(item, maxShow = 4) {
  const ships = getItemStockShips(item);
  if (!ships.length) return "";
  const shown = ships.slice(0, maxShow).join("、");
  const tail = ships.length > maxShow ? ` 等 ${ships.length} 艘` : "";
  return `<div class="stock-ships-sub">原廠見於：${escapeAttr(shown)}${tail}</div>`;
}

function renderExpandedBadgesHtml(item) {
  const badges = getItemSourceBadges(item);
  return `<div class="src-badge-group">${badges.map((b) => `<span class="src-badge src-${b.kind}" title="${escapeAttr(b.label)}">${b.short}</span>`).join("")}</div>`;
}

function chargeUpBadgeHtml(item) {
  if (!item?.weapon?.chargeUp) return "";
  return `<span class="charge-pill" title="需蓄力才能擊發（Charge-Up / Mass Driver）">蓄力</span>`;
}

function summarizeRule(r) {
  const prioStr = (r.powerPriority || []).map((k) => PRIORITY_LABELS[k].split(" ")[0]).join(" → ");
  const wpnTypeMap = { cannon: "僅 Cannon", rapid: "僅 Repeater/Gatling", charged: "僅蓄力武器" };
  const flags = [
    formatSourcesSummary(r.allowedSources),
    wpnTypeMap[r.weaponTypePref] || null,
    r.largestMissileRack ? "最大飛彈架" : null,
    r.emMissilesS1S3 ? "S1-S3 EM 飛彈" : null,
    r.keepStockPP ? "發電夠用留原廠" : null,
    r.removeRedundantCooler ? "單冷卻足夠拆第2顆" : null,
    r.stealthDualMode ? "雙模式隱匿" : null,
    r.routeStrategy === "fewest_stops" ? "最少跑點優先" : "最低總價優先"
  ].filter(Boolean);
  return `目前規則【${r.name}】：${flags.join(" · ")} ｜ 電力優先序：維生(${r.lifeSupportPips ?? 1}) → ${prioStr}`;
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
  addBtn.onclick = () => openRuleModal(true);
  bar.appendChild(addBtn);

  $("active-rule-summary").textContent = summarizeRule(getActiveRule());
}

function renderShipDropdown(query = "") {
  const dd = $("ship-dropdown");
  const q = query.trim().toLowerCase();
  const list = state.ships
    .filter((s) => !q || s.name.toLowerCase().includes(q) || (s.className || "").toLowerCase().includes(q))
    .slice(0, 40);
  dd.innerHTML = "";
  if (!list.length) {
    dd.innerHTML = `<div class="ship-opt"><span class="ship-opt-meta">找不到符合「${query}」的艦船</span></div>`;
  } else {
    for (const sh of list) {
      const div = document.createElement("div");
      div.className = `ship-opt ${state.ship?.className === sh.className ? "active" : ""}`;
      div.innerHTML = `<span><strong>${sh.name}</strong></span><span class="ship-opt-meta">S${sh.size} · ${sh.role || "--"} · ${sh.cargo || 0} SCU</span>`;
      div.onmousedown = (e) => {
        e.preventDefault();
        selectShip(sh);
        dd.classList.add("hidden");
      };
      dd.appendChild(div);
    }
  }
  dd.classList.remove("hidden");
}

function selectShip(ship, runAuto = true) {
  state.ship = ship;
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

function formatSlotStats(s) {
  if (s.removed) return "已移除（省電／減重）";
  const it = s.item;
  if (!it) return "--";
  if (s.category === "WeaponGun" && it.weapon) {
    const cs = computeWeaponCapStats(it, state.lastWpnEfficiency);
    const sust = Math.round(cs ? cs.sustainedDps : (it.weapon.sustainedDps || 0));
    const baseLine = `${fmtNum(sust)} / ${fmtNum(Math.round(it.weapon.burstDps))} DPS · Alpha ${fmtNum(Math.round(it.weapon.alpha || 0))} · ${fmtNum(Math.round(it.weapon.speed))} m/s`;
    if (cs && cs.isEnergyCap) {
      const cls = cs.effPct >= 95 ? "is-high" : (cs.effPct < 50 ? "is-low" : "");
      const timing = cs.effPct > 0
        ? `${cs.fireSec}s fire · ${cs.rechargeSec}s recharge · ${cs.ammo} ammo`
        : "武器已斷電（0 格）";
      return `${baseLine}<div class="wpn-eff-wrap" title="能量武器電容效率（依 Power Management 武器電力格數即時計算）"><div class="wpn-eff-row"><div class="wpn-eff-track"><div class="wpn-eff-fill ${cls}" style="width:${cs.effPct}%;"></div></div><span class="wpn-eff-txt">${cs.effPct}% efficiency</span></div><div class="wpn-eff-timing">${timing}</div></div>`;
    }
    return baseLine;
  }
  if (s.category === "MissileLauncher") {
    return `可掛載 ${s.missileCount || 1}× S${s.missileSize || 1} 飛彈`;
  }
  if (s.category === "Shield" && it.shield) {
    return `${fmtNum(Math.round(it.shield.hp))} HP · ${fmtNum(Math.round(it.shield.regen))}/s · 電力 ${it.pwrMin}-${it.pwrMax}p`;
  }
  if (s.category === "PowerPlant") {
    return `產電 ${it.pwrGen}p · EM ${fmtNum(it.emMax)}`;
  }
  if (s.category === "Cooler") {
    return `${it.coolGen} cool/s · 電力 ${it.pwrMin}-${it.pwrMax}p · EM ${fmtNum(it.emMin)}`;
  }
  if (s.category === "QuantumDrive") {
    const m = computeQdMetrics(it, state.ship);
    const spdStr = m.speed ? `${(m.speed / 1e6).toFixed(1)} Mm/s` : "--";
    const rangeStr = m.rangeGm ? `${m.rangeGm.toFixed(1)} Gm` : "--";
    const consStr = m.fuelCons ? `${Number(m.fuelCons.toFixed(1))}` : "--";
    const effStr = m.efficiency ? m.efficiency.toFixed(1) : "--";
    return `${spdStr} · 航程 ${rangeStr} · 油耗 ${consStr} · 效率 ${effStr} · Spool ${it.quantum?.spool || "--"}s · 電力 ${it.pwrMin}-${it.pwrMax}p · EM ${fmtNum(it.emMax)}`;
  }
  if (s.category === "Radar") {
    const aa = it.radar?.AimAssist;
    return `電力 ${it.pwrMin}-${it.pwrMax}p · Aim ${fmtNum(aa?.DistanceMinAssignment || 0)}-${fmtNum(aa?.DistanceMaxAssignment || 0)}m · EM ${fmtNum(it.emMin)}`;
  }
  return "--";
}

const SLOT_GROUP_META = {
  WeaponGun:       { group: "weapons", groupLabel: "武器系統", order: 1 },
  MissileLauncher: { group: "missiles", groupLabel: "飛彈系統", order: 2 },
  Shield:          { group: "core", groupLabel: "核心系統", order: 3 },
  PowerPlant:      { group: "core", groupLabel: "核心系統", order: 4 },
  Cooler:          { group: "core", groupLabel: "核心系統", order: 5 },
  QuantumDrive:    { group: "core", groupLabel: "核心系統", order: 6 },
  Radar:           { group: "core", groupLabel: "核心系統", order: 7 }
};

function getSlotSortRank(s) {
  const meta = SLOT_GROUP_META[s.category] || { group: "other", groupLabel: "其他系統", order: 99 };
  const ctrlMap = { pilot: 0, remote: 1, manned: 2, turret: 2, pdc: 3 };
  const ctrlOrder = s.category === "WeaponGun" ? (ctrlMap[s.control] ?? 0) : 0;
  return { ...meta, ctrlOrder };
}

function controlBadgeHtml(s) {
  if (s.category !== "WeaponGun") return "";
  if (s.control === "pdc") return `<span class="slot-ctrl-badge ctrl-pdc" title="AI 自動防禦點防砲塔">PDC</span>`;
  if (s.control === "manned" || s.control === "turret") return `<span class="slot-ctrl-badge ctrl-manned" title="非駕駛員有人砲塔（Manned Turret）">Manned</span>`;
  if (s.control === "remote") return `<span class="slot-ctrl-badge ctrl-remote" title="非駕駛員遙控砲塔（Remote Turret）">Remote</span>`;
  return `<span class="slot-ctrl-badge ctrl-pilot" title="駕駛員可直接控制開火">Pilot</span>`;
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
      gTr.innerHTML = `<td colspan="4"><div class="slot-group-inner"><span>${rank.groupLabel}</span>${hasSectionGear ? `<button type="button" class="btn btn-secondary btn-sm slot-group-gear" data-open-rule-section="${rank.group}" title="編輯${rank.groupLabel}規則">⚙</button>` : ""}</div></td>`;
      const gearBtn = gTr.querySelector("[data-open-rule-section]");
      if (gearBtn) {
        gearBtn.onclick = (e) => {
          e.stopPropagation();
          openRuleModal(false, rank.group);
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
      ? `<em>（空槽 — 已移除原廠 ${s.stockItem?.name || ""}）</em>`
      : renderCompCellHtml(s.item, s.size, { category: s.category });

    let actionHtml = canSwapMain
      ? ""
      : `<span class="pill pill-muted" title="此槽位在遊戲中為原廠鎖定（Editable: false），無法更換">🔒</span>`;
    if (s.category === "Cooler" && canSwapMain) {
      actionHtml += ` <button class="btn btn-secondary btn-sm btn-icon-act" data-act="best-cooler" title="依目前散熱需求，自動最佳化全部冷卻槽（1–N 顆）以最省電力滿足 >= 100% 散熱">⚡</button>`;
    } else if (s.category === "Radar" && canSwapMain) {
      actionHtml += ` <button class="btn btn-secondary btn-sm btn-icon-act" data-act="best-radar" title="依目前配裝的剩餘電力，自動尋找實際 Aim-Assist 最遠的雷達">⚡</button>`;
    }

    if (changed && !isLockedSlot) {
      const stockTitle = `還原為原廠：${s.stockItem?.name || "--"}`;
      actionHtml += ` <button class="btn btn-secondary btn-sm btn-icon-act" data-act="stock" title="${escapeAttr(stockTitle)}">↺</button>`;
    }

    const slotLabelHtml = cnt > 1
      ? `${baseSlotLabel(s)}<span class="slot-qty-badge">×${cnt}</span>`
      : s.label;
    const portTitle = groupSlots.map((x) => x.port).filter(Boolean).join(", ");

    tr.innerHTML = `
      <td title="${escapeAttr(portTitle)}" style="white-space:nowrap;"><span class="slot-size-badge">S${s.size}</span>${controlBadgeHtml(s)}${slotLabelHtml}</td>
      <td>${nameHtml}</td>
      <td class="meta-sub" style="color:var(--text);">${formatSlotStats(s)}</td>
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
            const m = String(gs.stockItem?.name || "").match(/MSD-(\d)(\d)(\d)/i);
            if (m) { gs.missileCount = Number(m[2]); gs.missileSize = Number(m[3]); }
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
        openSwapModal(s, false);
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
        : `<span class="pill pill-muted" title="此飛彈槽位在遊戲中為原廠鎖定，無法更換">🔒</span>`;
      if (missileChanged && canSwapMissile && s.stockMissile && Number(s.stockMissile.size) === Number(s.missileSize)) {
        mAct += ` <button class="btn btn-secondary btn-sm btn-icon-act" data-act="missile-stock" title="${escapeAttr(`還原為原廠飛彈：${s.stockMissile.name}`)}">↺</button>`;
      }
      const mLabelHtml = (!mRemoved && cnt > 1)
        ? `飛彈 ×${totalMissiles} <span class="meta-sub">(${cnt}架×${s.missileCount || 1})</span>`
        : `飛彈 ×${totalMissiles}`;
      const mNameHtml = mRemoved
        ? `<em>（空槽 — 已卸除原廠 ${s.stockMissile?.name || ""}）</em>`
        : renderCompCellHtml(m, s.missileSize || 1, { category: "Missile", showGrade: false });
      mTr.innerHTML = `
        <td style="white-space:nowrap;"><span class="slot-child-arrow">↳</span><span class="slot-size-badge">S${s.missileSize || 1}</span>${mLabelHtml}</td>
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
          openSwapModal(s, true);
        }
      };
      tbody.appendChild(mTr);
    }
  }
}

function renderEmptyShipState() {
  state.buildMode = "auto";
  renderBuildSwitch();
  $("ship-meta-badges").innerHTML = `<span class="meta-sub" style="margin:0;">請先搜尋並選擇一艘艦船開始配裝</span>`;
  $("lo-slots-tbody").innerHTML = `<tr><td colspan="5" style="text-align:center;padding:28px;" class="meta-sub">尚未選擇艦船，請點擊上方搜尋框挑選艦船（或從「📂 我的配裝」載入既有存檔）。</td></tr>`;
  $("lo-route-tbody").innerHTML = "";
  $("lo-loot-box").textContent = "";
  $("route-summary-sub").textContent = "請先選擇艦船";
  if ($("btn-add-all-cart")) $("btn-add-all-cart").disabled = true;
  $("pwr-pip-list").innerHTML = `<div class="meta-sub" style="grid-column:1/-1;text-align:center;padding:24px 0;">選擇艦船後即可即時模擬電力與 EM</div>`;
  $("pwr-total-val").textContent = "-- / --";
  $("pwr-cool-val").textContent = "--%";
  $("pwr-em-val").textContent = "--";
  if ($("pwr-wpn-eff-box")) $("pwr-wpn-eff-box").classList.add("hidden");
  $("pwr-verdict-box").textContent = "";
}

function renderPowerAndKpis() {
  if (!state.ship) {
    renderEmptyShipState();
    return;
  }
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
    const inCart = isInCart(state.ship?.className, l.name);
    const fullItem = state.itemMaps?.byName?.get(String(l.name || "").toLowerCase()) || null;
    const compHtml = fullItem
      ? renderCompCellHtml(fullItem, fullItem.size, { category: fullItem.type, showIcons: false, showCstone: false })
      : `<strong>${escapeAttr(l.name)}</strong>`;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${l.qty}</td>
      <td>${compHtml}</td>
      <td>${l.shop} <span class="meta-sub">(${l.location})</span></td>
      <td style="text-align:right;">${fmtNum(l.unitPrice)}</td>
      <td style="text-align:right;"><strong>${fmtNum(l.subtotal)}</strong></td>
      <td style="text-align:center;">
        <button type="button" class="btn ${inCart ? "btn-secondary" : "btn-primary"} btn-sm" data-add-shop="${escapeAttr(l.name)}">${inCart ? "已加入" : "+ 加入"}</button>
      </td>
    `;
    const btn = tr.querySelector("button[data-add-shop]");
    if (btn) {
      btn.onclick = () => {
        addShopLineToCart(l);
        renderPowerAndKpis();
      };
    }
    rTbody.appendChild(tr);
  }
  if (route.lootItems.length) {
    const itemsHtml = route.lootItems.map((x, idx) => {
      const it = x.item;
      const inCart = isInCart(state.ship?.className, it.name);
      return `
        <div class="loot-acq-item">
          <div style="display:flex;align-items:center;gap:8px;min-width:0;">
            <strong>${x.qty}×</strong>
            ${renderCompCellHtml(it, it.size, { category: it.type, showIcons: false, showCstone: false })}
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${renderExpandedBadgesHtml(it)}
            <button type="button" class="btn ${inCart ? "btn-secondary" : "btn-primary"} btn-sm" data-add-loot-idx="${idx}">${inCart ? "已加入" : "+ 加入"}</button>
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
          addLootEntryToCart(entry);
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
  list.style.gridTemplateColumns = `repeat(${rows.length}, minmax(0, 1fr))`;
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
    col.innerHTML = `
      <div class="pip-count">${curP}/${maxP}</div>
      <div class="pip-bar" style="height:${barHeightPx}px;">${segs}</div>
      <button class="pip-pwr-btn ${curP > 0 ? "is-on" : ""}" data-toggle="${row.key}" title="切換電源開關">⏻</button>
      <div class="pip-label">${row.label.replace("\n", "<br/>")}</div>
    `;
    const flashInsufficient = () => {
      const bar = col.querySelector(".pip-bar");
      if (!bar) return;
      bar.classList.remove("pip-flash-red");
      void bar.offsetWidth;
      bar.classList.add("pip-flash-red");
      setTimeout(() => bar.classList.remove("pip-flash-red"), 420);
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
    list.appendChild(col);
  }

  $("pwr-total-val").textContent = `${sim.used} / ${sim.totalGen}`;
  $("pwr-total-val").style.color = sim.spare < 0 ? "var(--red)" : "var(--green)";
  $("pwr-cool-val").textContent = sim.coolingLoadPct != null ? `${sim.coolingLoadPct}%` : "∞%";
  $("pwr-cool-val").style.color = (sim.coolingLoadPct == null || sim.coolingLoadPct > 100) ? "var(--red)" : "var(--green)";
  $("pwr-em-val").textContent = `${fmtNum(sim.estEm)} / ${fmtNum(sim.estIr)}`;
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
  if (sim.spare < 0) msgs.push(`⚠️ 超出總發電量 ${Math.abs(sim.spare)} 格，請調降格數或升級發電廠。`);
  else if (sim.coreDeficit > 0) msgs.push(`⚠️ 核心系統（護盾/武器/冷卻）尚缺 ${sim.coreDeficit} 格電。`);
  else msgs.push(`✅ 電力充足（剩餘 ${sim.spare} 格，散熱 ${sim.coolGenTotal} cool/s）。`);
  $("pwr-verdict-box").textContent = msgs.join(" ");
}

function renderAll() {
  renderBuildSwitch();
  renderPowerAndKpis();
  renderSlots();
}

// Erkul Bookmarklet Export (100% pure static)
const ERKUL_BM_VERSION = 5;
const ERKUL_BM_VER_KEY = "wolfsctool_erkul_bm_ver";
const LAST_LOADOUT_KEY = "wolfsctool_last_loadout_v1";

function buildErkulExportPayload() {
  if (!state.ship) return null;
  const rawChanges = [];
  const idxByCat = {};
  for (const s of state.slots) {
    const catIdx = idxByCat[s.category] || 0;
    idxByCat[s.category] = catIdx + 1;
    const itemChanged = s.removed || (s.item?.className !== s.stockItem?.className);
    const missileChanged = s.category === "MissileLauncher" && (s.missileItem?.className || "") !== (s.stockMissile?.className || "");
    if (itemChanged) {
      rawChanges.push({
        cat: s.category,
        idx: catIdx,
        size: s.size,
        control: s.control || "",
        label: s.label,
        stock: s.stockItem?.name || "",
        target: s.removed ? "" : (s.item?.name || ""),
        removed: !!s.removed,
        bulk: false
      });
    }
    if (missileChanged) {
      rawChanges.push({
        cat: "Missile",
        idx: catIdx,
        size: s.missileSize || 1,
        control: "",
        label: `${s.label} 飛彈`,
        stock: s.stockMissile?.name || "",
        target: s.missileItem ? s.missileItem.name : "",
        removed: !s.missileItem,
        bulk: false
      });
    }
  }

  // Collapse uniform WeaponGun / Missile / MissileLauncher changes of the same (cat, size) into a single bulk change
  // ONLY when EVERY slot of that (cat, size) on the entire ship shares the exact same final state (target + removed)
  const bulkKeys = new Set();
  for (const cat of ["WeaponGun", "MissileLauncher", "Missile"]) {
    const slotsBySize = new Map();
    for (const s of state.slots) {
      if (cat === "Missile") {
        if (s.category !== "MissileLauncher") continue;
        const sz = s.missileSize || 1;
        if (!slotsBySize.has(sz)) slotsBySize.set(sz, []);
        slotsBySize.get(sz).push({ target: s.missileItem?.name || "", removed: !s.missileItem });
      } else if (s.category === cat) {
        const sz = s.size || 1;
        if (!slotsBySize.has(sz)) slotsBySize.set(sz, []);
        slotsBySize.get(sz).push({ target: s.removed ? "" : (s.item?.name || ""), removed: !!s.removed });
      }
    }
    for (const [sz, arr] of slotsBySize.entries()) {
      if (arr.length < 2) continue;
      const first = arr[0];
      const allSameFinal = arr.every((x) => x.removed === first.removed && x.target === first.target);
      if (allSameFinal) {
        const matchingChanges = rawChanges.filter((c) => c.cat === cat && c.size === sz);
        if (matchingChanges.length >= 2) {
          bulkKeys.add(`${cat}|${sz}`);
        }
      }
    }
  }

  const changes = [];
  const emittedBulk = new Set();
  for (const ch of rawChanges) {
    const bk = `${ch.cat}|${ch.size}`;
    if (bulkKeys.has(bk)) {
      if (!emittedBulk.has(bk)) {
        emittedBulk.add(bk);
        const groupMatches = rawChanges.filter((c) => c.cat === ch.cat && c.size === ch.size);
        const stocks = [...new Set(groupMatches.map((c) => c.stock).filter(Boolean))];
        changes.push({
          ...ch,
          bulk: true,
          count: groupMatches.length,
          stocks,
          label: `${ch.label.replace(/\s*#\d+/, "")} (全部 S${ch.size} ×${groupMatches.length})`
        });
      }
    } else {
      changes.push(ch);
    }
  }

  const rule = getActiveRule();
  const sim = simulatePower(state.ship, state.slots, state.itemMaps, rule, state.powerMode, getManualPips());
  const stats = computeHeadlineStats(state.ship, state.slots, sim.wpnEfficiency, sim.pips);
  const loadoutSummary = state.slots.map((s) => {
    const ctrl = s.control ? `[${s.control}]` : "";
    const cur = s.removed ? "REMOVED" : (s.item?.name || "--");
    const m = s.category === "MissileLauncher" ? ` (${s.missileItem ? (s.missileCount || 0) : 0}x ${s.missileItem?.name || "REMOVED"})` : "";
    return `S${s.size}${ctrl} ${s.label}: ${cur}${m}`;
  });
  return {
    v: 2,
    bmVersion: ERKUL_BM_VERSION,
    ship: state.ship.name,
    mode: state.powerMode,
    changes,
    expected: {
      burstDps: stats.burstDps,
      sustainedDps: stats.sustainedDps,
      alpha: stats.alpha,
      shieldHp: stats.shieldHp,
      shieldRegen: stats.shieldRegen,
      missileDmg: stats.missileDmg,
      qtRangeGm: stats.qtRangeGm ? Number(stats.qtRangeGm.toFixed(1)) : null,
      coolingLoadPct: sim.coolingLoadPct,
      aimAssist: sim.aimAssist || 0,
      estEm: sim.estEm,
      estIr: sim.estIr,
      cs: Array.isArray(state.ship.cs) ? state.ship.cs : [0, 0, 0],
      totalGen: sim.totalGen,
      wpnEffPct: stats.hasEnergyCap ? stats.wpnEffPct : null
    },
    debug: {
      rule: rule.name,
      pips: sim.pips,
      max: sim.max,
      used: sim.used,
      totalGen: sim.totalGen,
      coolingLoadPct: sim.coolingLoadPct,
      coolDemand: sim.coolDemand,
      coolGenTotal: sim.coolGenTotal,
      loadout: loadoutSummary
    }
  };
}

function buildErkulBookmarkletHref() {
  const fn = async () => {
    const PFX = "WOLFSCTOOL_ERKUL:";
    const BM_VER = 5;
    if (!location.hostname.includes("erkul.games")) {
      alert("請先前往 https://erkul.games/calculator 再點擊此書籤小工具！");
      return;
    }
    let raw = "";
    try { raw = await navigator.clipboard.readText(); } catch {}
    if (!raw || !raw.startsWith(PFX)) {
      raw = prompt("請按 Ctrl+V 貼上從 WolfSCTool 複製的匯入資料（以 WOLFSCTOOL_ERKUL: 開頭）：") || "";
    }
    if (!raw.startsWith(PFX)) {
      alert("剪貼簿中沒有找到 WolfSCTool 匯入資料，請先在 WolfSCTool 點擊「複製配裝並開啟 Erkul」。");
      return;
    }
    let data;
    try { data = JSON.parse(raw.slice(PFX.length)); } catch { alert("匯入資料格式錯誤"); return; }

    const old = document.getElementById("wolf-erkul-hud");
    if (old) old.remove();
    const hud = document.createElement("div");
    hud.id = "wolf-erkul-hud";
    hud.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:999999;width:400px;max-height:78vh;display:flex;flex-direction:column;overflow:hidden;background:#181b22;color:#f1f5f9;border:1px solid #6366f1;border-radius:10px;font:12px/1.45 -apple-system,Segoe UI,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.6);";
    hud.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-bottom:1px solid #2d3548;background:#181b22;flex-shrink:0;"><strong>⚡ WolfSCTool → Erkul <span style="font-size:10px;opacity:.7;">v${BM_VER}</span></strong><button id="wolf-hud-x" style="background:#282c37;color:#fff;border:0;border-radius:5px;padding:2px 8px;cursor:pointer;">✕</button></div><div id="wolf-hud-body" style="flex:1;overflow:auto;padding:10px 12px;"><div id="wolf-hud-log" style="display:flex;flex-direction:column;gap:4px;"></div><div id="wolf-hud-verify" style="margin-top:8px;"></div></div>`;
    document.body.appendChild(hud);
    hud.querySelector("#wolf-hud-x").onclick = () => hud.remove();
    const hudBody = hud.querySelector("#wolf-hud-body");
    const logBox = hud.querySelector("#wolf-hud-log");
    const logLines = [];
    const addLog = (msg, copyTxt = "") => {
      logLines.push(msg);
      const d = document.createElement("div");
      d.style.cssText = "padding:4px 6px;border-radius:5px;background:#1f232d;";
      d.textContent = msg;
      if (copyTxt) {
        d.style.cursor = "pointer";
        d.title = "點擊複製組件名稱";
        d.onclick = () => { navigator.clipboard.writeText(copyTxt); d.textContent = "📋 已複製：" + copyTxt; };
      }
      logBox.appendChild(d);
      if (hudBody) hudBody.scrollTop = hudBody.scrollHeight;
      return d;
    };
    if (Number(data.bmVersion || 1) > BM_VER) {
      const warn = document.createElement("div");
      warn.style.cssText = "padding:6px 8px;border-radius:6px;background:rgba(245,158,11,0.18);border:1px solid #f59e0b;color:#fde68a;font-weight:600;margin-bottom:4px;";
      warn.textContent = `🔔 書籤小工具已更新（目前 v${BM_VER} → 最新 v${data.bmVersion}）！請回 WolfSCTool「匯出到 Erkul ↗」重新拖曳安裝新版書籤。`;
      logBox.appendChild(warn);
      logLines.push(warn.textContent);
    }

    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const setVal = (inp, val) => {
      const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      desc.set.call(inp, val);
      inp.dispatchEvent(new Event("input", { bubbles: true }));
      inp.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const norm = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
    const closeDialog = async () => {
      const cancel = document.querySelector(".erkul-swap-dialog button.swap-cancel");
      if (cancel) cancel.click();
      else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await wait(250);
    };
    const waitDialogClosed = async () => {
      for (let i = 0; i < 20; i++) {
        if (!document.querySelector("div.erkul-swap-dialog[role='dialog']")) return;
        if (i === 10) await closeDialog();
        await wait(80);
      }
    };
    const waitDialogOpen = async () => {
      for (let i = 0; i < 20; i++) {
        const d = document.querySelector("div.erkul-swap-dialog[role='dialog']");
        if (d) return d;
        await wait(80);
      }
      return null;
    };

    /* 1. Select Ship */
    addLog(`🚀 選取艦船：${data.ship}...`);
    const shipInput = document.querySelector("erkul-ship-selection input.p-autocomplete-input[role='combobox']");
    if (shipInput) {
      if (norm(shipInput.placeholder) !== norm(data.ship)) {
        shipInput.focus();
        shipInput.click();
        await wait(200);
        setVal(shipInput, data.ship);
        await wait(450);
        const opts = [...document.querySelectorAll("div.erkul-ship-autocomplete-panel li.p-autocomplete-option[role='option']")];
        const tn = norm(data.ship);
        const exact = opts.find((o) => norm(o.getAttribute("aria-label") || o.textContent) === tn)
          || opts.find((o) => norm(o.getAttribute("aria-label") || o.textContent).includes(tn));
        if (exact) {
          exact.click();
          await wait(750);
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
          shipInput.blur();
          await wait(250);
          addLog(`✅ 已切換艦船：${data.ship}`);
        } else {
          shipInput.blur();
          addLog(`⚠️ 找不到艦船「${data.ship}」，請手動選取（點擊複製）`, data.ship);
        }
      } else {
        addLog(`✅ 目前已是艦船：${data.ship}`);
        const shareBtn = [...document.querySelectorAll("button")].find((b) => norm(b.textContent) === "share");
        const actCard = shareBtn?.closest(".p-card, section, div.actions, [class*='action']") || shareBtn?.parentElement?.parentElement;
        const rstBtn = actCard
          ? [...actCard.querySelectorAll("button")].find((b) => /^reset/i.test(norm(b.textContent)))
          : [...document.querySelectorAll("button")].find((b) => norm(b.textContent) === "reset" && !b.closest("erkul-weapon-panel, erkul-missile-panel"));
        if (rstBtn) {
          rstBtn.click();
          await wait(160);
          rstBtn.click();
          await wait(500);
          addLog("↺ 已自動連點兩次 Reset 還原原廠配裝");
        }
      }
    } else {
      addLog(`⚠️ 找不到艦船選單，請確認目前在 erkul.games/calculator`, data.ship);
    }

    /* 2. Apply changes in two phases:
     *    Phase A: Bulk changes (Apply to all) + core components while Weapon/Missile panels are collapsed
     *    Phase B: Individual non-bulk WeaponGun / Missile / MissileLauncher changes after clicking Expand all
     */
    const clickPanelBtn = async (panelSel, names) => {
      const panel = document.querySelector(panelSel);
      if (!panel) return false;
      const btn = [...panel.querySelectorAll("button")].find((b) => names.includes(norm(b.textContent)));
      if (!btn) return false;
      btn.click();
      await wait(320);
      return true;
    };

    const allChanges = data.changes || [];
    const isArmamentCat = (cat) => cat === "WeaponGun" || cat === "MissileLauncher" || cat === "Missile";
    const bulkChanges = allChanges.filter((c) => c.bulk);
    const coreChanges = allChanges.filter((c) => !c.bulk && !isArmamentCat(c.cat));
    const indivWpnChanges = allChanges.filter((c) => !c.bulk && c.cat === "WeaponGun");
    const indivMslChanges = allChanges.filter((c) => !c.bulk && (c.cat === "MissileLauncher" || c.cat === "Missile"));

    const selectorMap = {
      WeaponGun: "erkul-weapon-panel .node-card--gun .va-g.is-modifiable.va-g--btn[role='button']",
      MissileLauncher: "erkul-missile-panel .mc-cc.is-modifiable.mc-cc--btn[role='button']",
      Missile: "erkul-missile-panel .mc-g.is-modifiable.mc-g--btn[role='button']",
      Shield: "erkul-shields-panel div.sh-card.sh-card--swappable[role='button']",
      QuantumDrive: "erkul-quantum-drive-panel div.qd-card.qd-card--swappable[role='button']",
      Cooler: "erkul-coolers-panel div.cl-card.cl-card--swappable[role='button']",
      PowerPlant: "erkul-power-plants-panel div.pp-card.pp-card--swappable[role='button']",
      Radar: "erkul-radar-panel div.rd-card.rd-card--swappable[role='button']"
    };

    const applyChangeList = async (list) => {
      for (const ch of list) {
        const sel = selectorMap[ch.cat];
        const stockNames = (ch.stocks && ch.stocks.length ? ch.stocks : (ch.stock ? [ch.stock] : [])).map(norm);
        const szTag = ch.size ? `s${ch.size}` : "";
        const tnNorm = norm(ch.target || "");
        const maxPasses = ch.bulk ? Math.max(2, ch.count || 2) : 1;
        let appliedPasses = 0;

        for (let pass = 0; pass < maxPasses; pass++) {
          const cards = sel ? [...document.querySelectorAll(sel)] : [];
          let card = null;
          if (stockNames.length) {
            card = cards.find((c) => {
              const txt = norm(c.textContent);
              if (!ch.removed && tnNorm && txt.includes(tnNorm)) return false;
              return stockNames.some((sn) => txt.includes(sn)) && (!szTag || txt.includes(szTag));
            }) || cards.find((c) => {
              const txt = norm(c.textContent);
              if (!ch.removed && tnNorm && txt.includes(tnNorm)) return false;
              return stockNames.some((sn) => txt.includes(sn));
            });
          }
          if (!card && pass > 0) break; /* Bulk already finished all matching groups */
          if (!card && ch.removed) {
            addLog(`⏭️ 已移除或略過：${ch.label}`);
            break;
          }
          if (!card && ch.cat !== "WeaponGun" && cards[ch.idx]) card = cards[ch.idx];
          if (!card && ch.cat !== "WeaponGun" && cards[0]) card = cards[0];
          if (!card) {
            addLog(`⚠️ 找不到槽位 ${ch.label} → ${ch.removed ? "移除" : ch.target}`, ch.target || ch.stock);
            break;
          }

          await waitDialogClosed();
          card.scrollIntoView({ block: "center" });
          await wait(140);
          card.click();
          const dlg = await waitDialogOpen();
          if (!dlg) {
            addLog(`⚠️ 無法開啟換件視窗：${ch.label}`, ch.target || ch.stock);
            break;
          }

          const bulkChk = dlg.querySelector("label.swap-bulk input[type='checkbox']");
          if (bulkChk) {
            const wantBulk = !!ch.bulk;
            if (bulkChk.checked !== wantBulk) {
              bulkChk.click();
              await wait(120);
            }
          }

          if (ch.removed) {
            const rmBtn = dlg.querySelector("button.swap-remove");
            if (rmBtn) {
              rmBtn.click();
              await waitDialogClosed();
              await wait(140);
              appliedPasses++;
            } else {
              await closeDialog();
              await waitDialogClosed();
              addLog(`⚠️ 請手動移除：${ch.label}`);
              break;
            }
            continue;
          }

          const normItem = (s) => norm(s).replace(/['"’`]/g, "");
          const searchInp = dlg.querySelector(".swap-search input");
          const cleanQuery = String(ch.target || "").replace(/['"’`]/g, "").trim();
          if (searchInp) {
            setVal(searchInp, cleanQuery);
            await wait(380);
          }

          const tn = normItem(ch.target);
          const findMatch = () => {
            const rows = [...dlg.querySelectorAll("tr.swap-body-row")];
            return rows.find((r) => {
              const nm = r.querySelector("span.swap-row-name");
              return normItem(nm?.getAttribute("title") || nm?.textContent || r.textContent) === tn;
            }) || rows.find((r) => {
              const nm = r.querySelector("span.swap-row-name");
              return normItem(nm?.getAttribute("title") || nm?.textContent || r.textContent).includes(tn);
            });
          };
          let match = findMatch();
          if (!match && searchInp && cleanQuery.includes(" ")) {
            const fallbackToken = cleanQuery.split(/\s+/).sort((a, b) => b.length - a.length)[0];
            setVal(searchInp, fallbackToken);
            await wait(380);
            match = findMatch();
          }
          if (!match && searchInp) {
            setVal(searchInp, "");
            await wait(320);
            match = findMatch();
          }

          if (match) {
            match.click();
            await waitDialogClosed();
            await wait(140);
            appliedPasses++;
          } else {
            const sample = [...dlg.querySelectorAll("tr.swap-body-row span.swap-row-name")].slice(0, 3).map((x) => x.textContent.trim()).join(", ");
            await closeDialog();
            await waitDialogClosed();
            addLog(`⚠️ 請手動套用：${ch.target}（點擊複製）${sample ? ` [可見: ${sample}]` : ""}`, ch.target);
            break;
          }
        }

        if (appliedPasses > 0) {
          if (ch.removed) {
            addLog(`✅ 已移除：${ch.label}${ch.bulk ? `（批次 ${appliedPasses} 次）` : ""}`);
          } else {
            addLog(`✅ ${ch.label} → ${ch.target}${ch.bulk ? `（批次 ${appliedPasses} 次）` : ""}`);
          }
        }
      }
    };

    if (bulkChanges.some((c) => c.cat === "WeaponGun")) {
      await clickPanelBtn("erkul-weapon-panel", ["collapse all"]);
    }
    if (bulkChanges.some((c) => c.cat === "Missile" || c.cat === "MissileLauncher")) {
      await clickPanelBtn("erkul-missile-panel", ["collapse all"]);
    }
    if (bulkChanges.length) {
      await applyChangeList(bulkChanges);
    }
    if (coreChanges.length) {
      await applyChangeList(coreChanges);
    }
    if (indivWpnChanges.length) {
      if (await clickPanelBtn("erkul-weapon-panel", ["expand all", "expand weapons"])) {
        addLog("📂 已展開武器群組槽位");
      }
      await applyChangeList(indivWpnChanges);
    }
    if (indivMslChanges.length) {
      if (await clickPanelBtn("erkul-missile-panel", ["expand all", "expand missiles"])) {
        addLog("📂 已展開飛彈群組槽位");
      }
      await applyChangeList(indivMslChanges);
    }
    /* 2c. Sync SCM/NAV mode & exact Power Management pips to match WolfSCTool */
    const targetPips = data.debug?.pips || null;
    const pwrCardSync = [...document.querySelectorAll("erkul-power-management .erkul-power-card")].find((el) => el.offsetParent !== null)
      || document.querySelector("erkul-power-management .erkul-power-card");
    if (pwrCardSync && targetPips) {
      const wantNav = data.mode === "nav" || data.mode === "sneak_nav";
      const modeBtns = [...pwrCardSync.querySelectorAll("button, .p-togglebutton")];
      const wantBtn = modeBtns.find((b) => norm(b.textContent) === (wantNav ? "nav" : "scm"));
      if (wantBtn && !wantBtn.classList.contains("p-togglebutton-checked") && wantBtn.getAttribute("aria-pressed") !== "true") {
        wantBtn.click();
        await wait(250);
      }

      const cols = [...pwrCardSync.querySelectorAll("erkul-power-column")];
      let coolIdx = 0;
      const mapped = [];
      for (const col of cols) {
        const iconEl = col.querySelector(".seg-icon .erkul-icon, .erkul-icon");
        const styleStr = String(iconEl?.getAttribute("style") || "");
        let key = "";
        if (styleStr.includes("weapons.png")) key = "weapons";
        else if (styleStr.includes("engines.png")) key = "engines";
        else if (styleStr.includes("shields.png")) key = "shields";
        else if (styleStr.includes("quantum-drives.png")) key = "quantum";
        else if (styleStr.includes("radars.png")) key = "radar";
        else if (styleStr.includes("life-support.png")) key = "life";
        else if (styleStr.includes("coolers.png")) key = `cool_${coolIdx++}`;
        if (!key) continue;
        const tgt = Number(targetPips[key]);
        if (Number.isFinite(tgt)) mapped.push({ col, key, tgt });
      }
      const getColNum = (col) => {
        const el = col.querySelector(".pcol-num");
        return el ? (Number(String(el.textContent || "").trim()) || 0) : 0;
      };
      const setColVal = async (col, tgt) => {
        let cur = getColNum(col);
        if (cur === tgt) return;
        const pwrBtn = col.querySelector("button.seg-icon");
        if (tgt <= 0) {
          if (cur > 0 && pwrBtn && !pwrBtn.disabled) {
            pwrBtn.click();
            await wait(100);
          }
          return;
        }
        const cells = [...col.querySelectorAll(".pcol-stack > .seg-cell")];
        if (!cells.length) return;
        const hs = cells.map((c) => c.getBoundingClientRect().height || 10);
        const minH = Math.max(4, Math.min(...hs));
        const accs = [];
        let acc = 0;
        for (let i = 0; i < cells.length; i++) {
          acc += Math.max(1, Math.round(hs[i] / minH));
          accs.push(acc);
        }
        let bestIdx = accs.findIndex((a) => a >= tgt);
        if (bestIdx < 0) bestIdx = cells.length - 1;
        cells[bestIdx].click();
        await wait(110);
        for (let step = 0; step < 3; step++) {
          cur = getColNum(col);
          if (cur === tgt) break;
          if (cur < tgt && bestIdx + 1 < cells.length) {
            bestIdx++;
            cells[bestIdx].click();
            await wait(100);
          } else if (cur > tgt && bestIdx - 1 >= 0) {
            bestIdx--;
            cells[bestIdx].click();
            await wait(100);
          } else {
            break;
          }
        }
      };
      /* Pass 1: decrease / turn off columns that currently exceed target so power is freed first */
      for (const m of mapped) {
        if (getColNum(m.col) > m.tgt) await setColVal(m.col, m.tgt);
      }
      /* Pass 2: increase columns that are below target */
      for (const m of mapped) {
        if (getColNum(m.col) < m.tgt) await setColVal(m.col, m.tgt);
      }
      addLog("⚡ 已自動同步電力模式與各系統電力格數");
    }

    addLog("🎉 換件完成！正在比對 WolfSCTool 與 Erkul 數值...");

    /* 3. Live Stats Verification against WolfSCTool expected values */
    const verifyBox = hud.querySelector("#wolf-hud-verify");
    const parseNum = (s) => {
      const t = String(s || "").replace(/\s+/g, "").replace(/,/g, "").trim();
      if (!t || t === "—" || t === "-" || t === "--") return null;
      const m = t.match(/(-?\d+(?:\.\d+)?)([kKM])?/);
      if (!m) return null;
      let v = Number(m[1]);
      if (m[2] && m[2].toLowerCase() === "k") v *= 1000;
      else if (m[2] === "M") v *= 1000000;
      return { val: Math.round(v), isK: !!(m[2] && m[2].toLowerCase() === "k"), raw: String(s || "").trim() };
    };
    const findTileVal = (hostSel, labelSub) => {
      const host = document.querySelector(hostSel);
      if (!host) return null;
      const lbl = [...host.querySelectorAll("span")].find((el) => norm(el.textContent).includes(labelSub));
      if (!lbl) return null;
      const box = lbl.closest("div");
      const valEl = box?.querySelector("span.font-display.text-2xl") || lbl.previousElementSibling;
      return valEl ? parseNum(valEl.textContent) : null;
    };
    const readErkulStats = () => {
      const pwrCard = [...document.querySelectorAll("erkul-power-management .erkul-power-card")].find((el) => el.offsetParent !== null)
        || document.querySelector("erkul-power-management .erkul-power-card");
      const burstDps = findTileVal("erkul-damage-card", "burst dps");
      const sustainedDps = findTileVal("erkul-damage-card", "sustained dps");
      const alphaEl = document.querySelector("erkul-damage-card .flex.gap-2\\.5 > div:first-child > span.font-display");
      const alpha = alphaEl ? parseNum(alphaEl.textContent) : findTileVal("erkul-damage-card", "alpha");
      const shieldHp = findTileVal("erkul-defense-card", "shield hp");
      const shieldRegen = findTileVal("erkul-defense-card", "regen hp/s");
      const mslEl = document.querySelector("erkul-damage-card i[aria-label='Missile'] + div > b");
      const missileDmg = mslEl ? parseNum(mslEl.textContent) : null;
      const qtRangeEl = document.querySelector("erkul-quantum-drive-panel .qd-card .qd-phase-v--range");
      const qtRangeRaw = qtRangeEl ? String(qtRangeEl.textContent || "").trim() : "";
      const qtRangeM = qtRangeRaw.match(/([\d.,]+)/);
      const qtRangeGm = qtRangeM ? { val: Number(qtRangeM[1].replace(/,/g, "")), isK: false, raw: qtRangeRaw } : null;
      const coolBarEl = pwrCard?.querySelector("[style*='--comp-cooler'] > span.font-display");
      const coolLoadRaw = coolBarEl ? String(coolBarEl.textContent || "").trim() : "";
      const coolLoadM = coolLoadRaw.match(/(\d+(?:\.\d+)?)/);
      const coolingLoadPct = coolLoadM ? { val: Number(coolLoadM[1]), isK: false, raw: coolLoadRaw } : null;
      const aimEl = pwrCard?.querySelector("[style*='--comp-radar'] > span.font-display")
        || document.querySelector("erkul-radar-panel .rd-card .rd-gen-v");
      const aimAssist = aimEl ? parseNum(aimEl.textContent) : null;
      const emEl = pwrCard?.querySelector("i[aria-label='EM'] ~ span.font-display");
      const irEl = pwrCard?.querySelector("i[aria-label='IR'] ~ span.font-display");
      const csBtn = pwrCard?.querySelector("button[aria-label*='Cross-section']");
      const csValEl = csBtn?.querySelector("span.font-display");
      const csLblEl = csBtn?.querySelector("span.erkul-sig-l");
      const csAxisTxt = String(csLblEl?.textContent || "CS Z").trim().toUpperCase();
      const csAxisIdx = csAxisTxt.includes("X") ? 0 : (csAxisTxt.includes("Y") ? 1 : 2);
      const totPipEl = pwrCard?.querySelector(".erkul-pips + span") || document.querySelector(".pp-card .pp-gen-v");
      const totMatch = String(totPipEl?.textContent || "").match(/(\d+)/);
      const totalGen = totMatch ? { val: Number(totMatch[1]), isK: false, raw: totMatch[1] } : null;
      const effEls = [...document.querySelectorAll("erkul-weapon-panel .va-share-l")];
      const effVals = effEls.map((e) => { const m = String(e.textContent || "").match(/(\d+)\s*%/); return m ? Number(m[1]) : null; }).filter((x) => x !== null);
      const wpnEffPct = effVals.length ? { val: Math.min(...effVals), isK: false, raw: `${Math.min(...effVals)}%` } : null;
      const erkulPips = {};
      let colIdx = 0;
      for (const col of [...(pwrCard?.querySelectorAll("erkul-power-column") || [])]) {
        const st = String(col.getAttribute("style") || "");
        let key = "UNK";
        if (st.includes("--comp-weapon")) key = "WPN";
        else if (st.includes("--comp-engine")) key = "ENG";
        else if (st.includes("--comp-shield")) key = "SHD";
        else if (st.includes("--comp-qdrive")) key = "QT";
        else if (st.includes("--comp-radar")) key = "RAD";
        else if (st.includes("--comp-lifesupport")) key = "LIF";
        else if (st.includes("--comp-cooler")) key = `COL${++colIdx}`;
        const nTxt = col.querySelector(".pcol-num")?.textContent?.trim();
        erkulPips[key] = nTxt ? Number(nTxt) : 0;
      }
      const coolerReadouts = [...document.querySelectorAll("erkul-coolers-panel .cl-card")].map((c) => {
        const g = c.querySelector(".cl-gen-v")?.textContent?.trim() || "--";
        const r = c.querySelector(".cl-read-v")?.textContent?.trim() || "--";
        return `${g} (${r})`;
      });
      return {
        burstDps,
        sustainedDps,
        alpha,
        shieldHp,
        shieldRegen,
        missileDmg,
        qtRangeGm,
        coolingLoadPct,
        aimAssist,
        estEm: emEl ? parseNum(emEl.textContent) : null,
        estIr: irEl ? parseNum(irEl.textContent) : null,
        cs: csValEl ? parseNum(csValEl.textContent) : null,
        csAxisTxt,
        csAxisIdx,
        totalGen,
        wpnEffPct,
        erkulPips,
        coolerReadouts
      };
    };
    const renderVerify = () => {
      if (!data.expected || !verifyBox) return;
      const ex = data.expected;
      const er = readErkulStats();
      const expCs = Array.isArray(ex.cs) ? ex.cs[er.csAxisIdx] : null;
      const checks = [
        { label: "持續 DPS", w: ex.sustainedDps, e: er.sustainedDps, unit: "" },
        { label: "爆發 DPS", w: ex.burstDps, e: er.burstDps, unit: "" },
        ...(ex.alpha != null ? [{ label: "單發 Alpha", w: ex.alpha, e: er.alpha, unit: "" }] : []),
        { label: "護盾 HP", w: ex.shieldHp, e: er.shieldHp, unit: "" },
        { label: "護盾回充", w: ex.shieldRegen, e: er.shieldRegen, unit: "/s" },
        { label: "飛彈總傷", w: ex.missileDmg, e: er.missileDmg, unit: "" },
        ...(ex.qtRangeGm != null ? [{ label: "躍遷航程", w: ex.qtRangeGm, e: er.qtRangeGm, unit: " Gm", tol: 0.3 }] : []),
        { label: "總發電量", w: ex.totalGen, e: er.totalGen, unit: "p" },
        ...(ex.coolingLoadPct != null ? [{ label: "散熱負載", w: ex.coolingLoadPct, e: er.coolingLoadPct, unit: "%" }] : []),
        ...(ex.aimAssist != null ? [{ label: "Aim-Assist", w: ex.aimAssist, e: er.aimAssist, unit: "m" }] : []),
        ...(ex.wpnEffPct != null ? [{ label: "電容效率", w: ex.wpnEffPct, e: er.wpnEffPct, unit: "%" }] : []),
        { label: "預估 EM", w: ex.estEm, e: er.estEm, unit: "" },
        { label: "預估 IR", w: ex.estIr, e: er.estIr, unit: "" },
        { label: `截面積 ${er.csAxisTxt}`, w: expCs, e: er.cs, unit: "" }
      ];
      let passCnt = 0;
      let warnCnt = 0;
      const mdLines = [`### WolfSCTool vs Erkul 比對報告（${data.ship} · ${data.mode}）`, "| 項目 | WolfSCTool | Erkul | 狀態 |", "|---|---:|---:|---|"];
      const issueMdLines = [];
      const trs = checks.map((c) => {
        const wv = c.w;
        const ev = c.e ? c.e.val : null;
        let status = "—";
        let color = "#94a3b8";
        let isOk = false;
        if (wv != null && ev != null) {
          const diff = Number((ev - wv).toFixed(1));
          const absD = Math.abs(diff);
          const pct = wv > 0 ? (absD / wv) * 100 : (absD === 0 ? 0 : 100);
          const kTol = c.tol != null ? c.tol : (c.e.isK ? 120 : 5);
          const ok = absD <= kTol || pct <= 2.0;
          if (ok) {
            isOk = true;
            passCnt++;
            status = "✅ 一致";
            color = "#4ade80";
          } else {
            warnCnt++;
            const sign = diff > 0 ? "+" : "";
            status = `⚠️ ${sign}${diff.toLocaleString()} (${sign}${pct.toFixed(1)}%)`;
            color = "#fbbf24";
          }
        }
        const wStr = wv != null ? `${Number(wv).toLocaleString()}${c.unit}${c.noteW ? " " + c.noteW : ""}` : "--";
        const eStr = ev != null ? `${c.e.isK ? c.e.raw : Number(ev).toLocaleString()}${c.unit}` : "--";
        const rowMd = `| ${c.label} | ${wStr} | ${eStr} | ${status} |`;
        mdLines.push(rowMd);
        if (!isOk) issueMdLines.push(rowMd);
        return `<tr style="border-top:1px solid #2a3040;"><td style="padding:3px 4px;">${c.label}</td><td style="padding:3px 4px;text-align:right;font-family:monospace;">${wStr}</td><td style="padding:3px 4px;text-align:right;font-family:monospace;">${eStr}</td><td style="padding:3px 4px;text-align:right;color:${color};white-space:nowrap;">${status}</td></tr>`;
      }).join("");
      verifyBox.innerHTML = `<div style="background:#111318;border:1px solid #2d3548;border-radius:8px;padding:8px;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:6px;flex-wrap:wrap;"><strong style="font-size:12px;">📊 數值比對（✅ ${passCnt} / ⚠️ ${warnCnt}）</strong><div style="display:flex;gap:4px;"><button id="wolf-btn-reverify" style="background:#282c37;color:#e2e8f0;border:1px solid #3f475c;border-radius:5px;padding:2px 7px;cursor:pointer;font-size:11px;">🔄 重新比對</button><button id="wolf-btn-copy-cmp" style="background:#4f46e5;color:#fff;border:0;border-radius:5px;padding:2px 7px;cursor:pointer;font-size:11px;">📋 複製報告</button><button id="wolf-btn-copy-dbg" style="background:#334155;color:#fde68a;border:1px solid #475569;border-radius:5px;padding:2px 7px;cursor:pointer;font-size:11px;" title="複製含電力格數、組件與換件紀錄的完整除錯報告">🐛 Debug</button></div></div><table style="width:100%;border-collapse:collapse;font-size:11px;"><thead><tr style="color:#94a3b8;text-align:left;"><th style="padding:2px 4px;">項目</th><th style="padding:2px 4px;text-align:right;">Wolf</th><th style="padding:2px 4px;text-align:right;">Erkul</th><th style="padding:2px 4px;text-align:right;">結果</th></tr></thead><tbody>${trs}</tbody></table><div style="margin-top:5px;font-size:10px;color:#94a3b8;">提示：若電力格數或 SCM/NAV 模式與 WolfSCTool 不同，調整後點「🔄 重新比對」即可更新。</div></div>`;
      verifyBox.querySelector("#wolf-btn-reverify").onclick = () => renderVerify();
      verifyBox.querySelector("#wolf-btn-copy-cmp").onclick = async () => {
        try {
          await navigator.clipboard.writeText(mdLines.join("\n"));
          verifyBox.querySelector("#wolf-btn-copy-cmp").textContent = "✅ 已複製";
          setTimeout(() => { const b = verifyBox.querySelector("#wolf-btn-copy-cmp"); if (b) b.textContent = "📋 複製報告"; }, 1800);
        } catch {
          prompt("請手動複製比對報告：", mdLines.join("\n"));
        }
      };
      verifyBox.querySelector("#wolf-btn-copy-dbg").onclick = async () => {
        const pwrCard = [...document.querySelectorAll("erkul-power-management .erkul-power-card")].find((el) => el.offsetParent !== null)
          || document.querySelector("erkul-power-management .erkul-power-card");
        const remPipTxt = String(pwrCard?.querySelector(".erkul-pips")?.textContent || "--").trim();
        const totPipTxt = String(pwrCard?.querySelector(".erkul-pips + span")?.textContent || "--").trim();
        const dbg = data.debug || {};
        const issueLogs = logLines.filter((x) => /[⚠️❌⏭️]/.test(x));
        const dbgLines = [
          `### WolfSCTool vs Erkul Debug（${data.ship} · ${data.mode} · ✅ ${passCnt} / ⚠️ ${warnCnt}）`,
          ...(issueMdLines.length
            ? ["| 異常項目 | WolfSCTool | Erkul | 狀態 |", "|---|---:|---:|---|", ...issueMdLines]
            : ["- 全部比對項目皆一致"]),
          "",
          "#### Debug Context",
          `- Rule: ${dbg.rule || "--"} | Mode: ${data.mode || "--"}`,
          `- Wolf Power: ${dbg.used ?? "--"}/${dbg.totalGen ?? "--"} | Cooling Load: ${dbg.coolingLoadPct ?? "--"}% (${dbg.coolDemand ?? "--"}/${dbg.coolGenTotal ?? "--"} cool/s)`,
          `- Wolf Pips: ${JSON.stringify(dbg.pips || {})}`,
          `- Erkul Pips Header: rem=${remPipTxt} ${totPipTxt}`,
          `- Erkul Pips: ${JSON.stringify(er.erkulPips || {})}`,
          `- Erkul Coolers: ${(er.coolerReadouts || []).join(" | ") || "--"}`,
          `- Erkul Raw: EM=${er.estEm?.raw || "--"}, IR=${er.estIr?.raw || "--"}, ${er.csAxisTxt}=${er.cs?.raw || "--"}, Burst=${er.burstDps?.raw || "--"}, Sust=${er.sustainedDps?.raw || "--"}, Alpha=${er.alpha?.raw || "--"}, ShdHP=${er.shieldHp?.raw || "--"}, ShdRegen=${er.shieldRegen?.raw || "--"}, Eff=${er.wpnEffPct?.raw || "--"}, CoolLoad=${er.coolingLoadPct?.raw || "--"}, Aim=${er.aimAssist?.raw || "--"}, QTRange=${er.qtRangeGm?.raw || "--"}`,
          "",
          "#### Wolf Loadout",
          ...(dbg.loadout || []).map((x) => `- ${x}`),
          "",
          "#### Bookmarklet Issues",
          ...(issueLogs.length ? issueLogs.map((x) => `- ${x}`) : ["- (無異常，全部換件成功)"])
        ];
        try {
          await navigator.clipboard.writeText(dbgLines.join("\n"));
          verifyBox.querySelector("#wolf-btn-copy-dbg").textContent = "✅ 已複製";
          setTimeout(() => { const b = verifyBox.querySelector("#wolf-btn-copy-dbg"); if (b) b.textContent = "🐛 Debug"; }, 1800);
        } catch {
          prompt("請手動複製 Debug 報告：", dbgLines.join("\n"));
        }
      };
      if (hudBody) hudBody.scrollTop = hudBody.scrollHeight;
    };
    await wait(650);
    renderVerify();
  };
  const compact = fn.toString().replace(/\s*\n\s*/g, " ");
  return `javascript:(${compact})();`;
}

function openErkulModal() {
  const payload = buildErkulExportPayload();
  const href = buildErkulBookmarkletHref();
  const linkEl = $("erkul-bookmarklet-link");
  linkEl.setAttribute("href", href);
  const verBadge = $("erkul-bm-ver-badge");
  if (verBadge) verBadge.textContent = `v${ERKUL_BM_VERSION}`;
  const banner = $("erkul-bm-update-banner");
  const installedVer = Number(localStorage.getItem(ERKUL_BM_VER_KEY) || 0);
  if (banner) {
    if (installedVer > 0 && installedVer < ERKUL_BM_VERSION) {
      banner.textContent = `🔔 書籤小工具已更新至 v${ERKUL_BM_VERSION}（你上次安裝的是 v${installedVer}），請重新拖曳下方按鈕並刪除舊書籤！`;
      banner.classList.remove("hidden");
    } else if (installedVer === 0) {
      banner.textContent = `💡 若你之前已安裝過舊版書籤，請重新拖曳下方最新 v${ERKUL_BM_VERSION} 按鈕並刪除舊書籤以啟用新版功能與修正。`;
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
  $("erkul-modal-backdrop").classList.remove("hidden");
}

// Saved Loadouts (My Loadout) — self-contained localStorage persistence
function updateSavedBadge() {
  const el = $("saved-count-badge");
  if (el) el.textContent = String(state.savedLoadouts.length);
}

function snapshotCurrentLoadout(name, note = "") {
  if (!state.ship) return null;
  const rule = getActiveRule();
  const sim = simulatePower(state.ship, state.slots, state.itemMaps, rule, state.powerMode, getManualPips());
  const stats = computeHeadlineStats(state.ship, state.slots, sim.wpnEfficiency, sim.pips);
  const slotsData = state.slots.map((s) => ({
    port: s.port || "",
    category: s.category,
    removed: !!s.removed,
    itemClass: s.item?.className || "",
    missileClass: s.missileItem?.className || "",
    missileRemoved: s.category === "MissileLauncher" && !s.missileItem
  }));
  return {
    id: `lo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || `${state.ship.name} · ${rule.name}`,
    note: note.trim(),
    savedAt: new Date().toISOString(),
    shipClass: state.ship.className,
    shipName: state.ship.name,
    ruleId: rule.id,
    ruleName: rule.name,
    powerMode: state.powerMode,
    buildMode: state.buildMode,
    manualPips: getManualPips() ? { ...getManualPips() } : null,
    manualPipsByMode: JSON.parse(JSON.stringify(state.manualPipsByMode || {})),
    slotsData,
    summary: {
      burstDps: Math.round(stats.burstDps || 0),
      sustainedDps: Math.round(stats.sustainedDps || 0),
      shieldHp: Math.round(stats.shieldHp || 0),
      estEm: Math.round(sim.estEm || 0)
    }
  };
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

  const byPort = new Map();
  (rec.slotsData || []).forEach((sd, idx) => {
    if (sd.port) byPort.set(sd.port, sd);
    byPort.set(`__idx_${idx}`, sd);
  });

  state.slots.forEach((s, idx) => {
    const sd = (s.port && byPort.get(s.port)) || byPort.get(`__idx_${idx}`);
    if (!sd) return;
    s.removed = !!sd.removed;
    if (sd.itemClass && state.itemMaps.byClass.has(sd.itemClass)) {
      s.item = state.itemMaps.byClass.get(sd.itemClass);
      if (s.category === "MissileLauncher") {
        const m = String(s.item.name || "").match(/MSD-(\d)(\d)(\d)/i);
        if (m) { s.missileCount = Number(m[2]); s.missileSize = Number(m[3]); }
      }
    }
    if (sd.missileRemoved) {
      s.missileItem = null;
    } else if (sd.missileClass && state.itemMaps.byClass.has(sd.missileClass)) {
      s.missileItem = state.itemMaps.byClass.get(sd.missileClass);
    }
  });

  state.powerMode = rec.powerMode || "scm";
  state.buildMode = rec.buildMode || "custom";
  if (rec.manualPipsByMode && typeof rec.manualPipsByMode === "object") {
    state.manualPipsByMode = JSON.parse(JSON.stringify(rec.manualPipsByMode));
  } else {
    state.manualPipsByMode = rec.manualPips ? { [state.powerMode]: { ...rec.manualPips } } : {};
  }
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
        <button type="button" class="btn btn-secondary btn-sm" data-saved-act="overwrite" title="用目前畫面上的艦船配裝覆寫此存檔">覆寫</button>
        <button type="button" class="btn-cart-remove" data-saved-act="delete" title="刪除此配裝" aria-label="刪除此配裝" style="vertical-align:middle;margin-left:2px;">✕</button>
      </td>
    `;
    tr.querySelector('[data-saved-act="load"]').onclick = () => applySavedLoadout(rec);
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
function cartItemId(shipClass, itemName) {
  return `${shipClass || "unknown"}::${itemName || ""}`;
}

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

function buildCartPendingText() {
  const pending = state.cart.filter((c) => !c.installed);
  if (!pending.length) return "購物車內沒有待處理項目。";
  const lines = ["## WolfSCTool 待採購／待安裝清單"];
  const byHub = new Map();
  for (const c of pending) {
    const k = c.isLoot ? "非商店／掉落取得" : (c.hub || "其他");
    if (!byHub.has(k)) byHub.set(k, []);
    byHub.get(k).push(c);
  }
  for (const [hub, list] of byHub.entries()) {
    lines.push(`\n### ${hub}`);
    for (const c of list) {
      const mark = c.bought ? "[已買/待裝]" : "[待買]";
      const priceStr = c.isLoot ? `(${c.sourceLabel})` : `— ${c.shop}：${fmtNum((c.unitPrice || 0) * (c.qty || 1))} aUEC`;
      lines.push(`- ${mark} [${c.shipName}] ${c.qty}× \`${c.name}\` ${priceStr}`);
    }
  }
  return lines.join("\n");
}

// Swap Modal
function getRackSpecLocal(it) {
  const m = String(it?.name || "").match(/MSD-(\d)(\d)(\d)/i);
  if (m) return { count: Number(m[2]), mSize: Number(m[3]) };
  return { count: Number(it?.rack?.Count || 0), mSize: Number(it?.rack?.Size || 0) };
}

function getSwapStatColumns(cat) {
  if (cat === "WeaponGun") {
    return {
      defaultSort: { key: "sust", dir: "desc" },
      cols: [
        { key: "sust", label: "持續 DPS", align: "right", defaultDir: "desc", val: (it) => it.weapon?.sustainedDps || 0, fmt: (it) => fmtNum(Math.round(it.weapon?.sustainedDps || 0)) },
        { key: "burst", label: "爆發 DPS", align: "right", defaultDir: "desc", val: (it) => it.weapon?.burstDps || 0, fmt: (it) => fmtNum(Math.round(it.weapon?.burstDps || 0)) },
        { key: "alpha", label: "單發 Alpha", align: "right", defaultDir: "desc", val: (it) => it.weapon?.alpha || 0, fmt: (it) => fmtNum(Math.round(it.weapon?.alpha || 0)) },
        { key: "speed", label: "彈速 (m/s)", align: "right", defaultDir: "desc", val: (it) => it.weapon?.speed || 0, fmt: (it) => fmtNum(Math.round(it.weapon?.speed || 0)) },
        { key: "range", label: "射程 (m)", align: "right", defaultDir: "desc", val: (it) => it.weapon?.range || 0, fmt: (it) => fmtNum(Math.round(it.weapon?.range || 0)) },
        { key: "emMax", label: "EM", align: "right", defaultDir: "asc", val: (it) => it.emMax || it.emMin || 0, fmt: (it) => fmtNum(Math.round(it.emMax || it.emMin || 0)) }
      ]
    };
  }
  if (cat === "Shield") {
    return {
      defaultSort: { key: "hp", dir: "desc" },
      cols: [
        { key: "hp", label: "護盾 HP", align: "right", defaultDir: "desc", val: (it) => it.shield?.hp || 0, fmt: (it) => fmtNum(Math.round(it.shield?.hp || 0)) },
        { key: "regen", label: "回充 (/s)", align: "right", defaultDir: "desc", val: (it) => it.shield?.regen || 0, fmt: (it) => fmtNum(Math.round(it.shield?.regen || 0)) },
        { key: "pwrMin", label: "最低電 (p)", align: "right", defaultDir: "asc", val: (it) => it.pwrMin || 0, fmt: (it) => `${it.pwrMin || 0}p` },
        { key: "pwrMax", label: "最大電 (p)", align: "right", defaultDir: "asc", val: (it) => it.pwrMax || 0, fmt: (it) => `${it.pwrMax || 0}p` },
        { key: "emMax", label: "EM", align: "right", defaultDir: "asc", val: (it) => it.emMax || 0, fmt: (it) => fmtNum(Math.round(it.emMax || 0)) }
      ]
    };
  }
  if (cat === "PowerPlant") {
    return {
      defaultSort: { key: "pwrGen", dir: "desc" },
      cols: [
        { key: "pwrGen", label: "發電量 (p)", align: "right", defaultDir: "desc", val: (it) => it.pwrGen || 0, fmt: (it) => `${it.pwrGen || 0}p` },
        { key: "emMax", label: "EM (Max)", align: "right", defaultDir: "asc", val: (it) => it.emMax || 0, fmt: (it) => fmtNum(Math.round(it.emMax || 0)) }
      ]
    };
  }
  if (cat === "Cooler") {
    return {
      defaultSort: { key: "pwrMax", dir: "asc" },
      cols: [
        { key: "coolGen", label: "冷卻 (/s)", align: "right", defaultDir: "desc", val: (it) => it.coolGen || 0, fmt: (it) => fmtNum(it.coolGen || 0) },
        { key: "pwrMin", label: "最低電 (p)", align: "right", defaultDir: "asc", val: (it) => it.pwrMin || 0, fmt: (it) => `${it.pwrMin || 0}p` },
        { key: "pwrMax", label: "最大電 (p)", align: "right", defaultDir: "asc", val: (it) => it.pwrMax || 0, fmt: (it) => `${it.pwrMax || 0}p` },
        { key: "emMin", label: "EM (Min)", align: "right", defaultDir: "asc", val: (it) => it.emMin || 0, fmt: (it) => fmtNum(Math.round(it.emMin || 0)) }
      ]
    };
  }
  if (cat === "QuantumDrive") {
    return {
      defaultSort: { key: "qtSpeed", dir: "desc" },
      cols: [
        { key: "qtSpeed", label: "速度 (Mm/s)", align: "right", defaultDir: "desc", val: (it) => it.quantum?.speed || 0, fmt: (it) => it.quantum?.speed ? (it.quantum.speed / 1e6).toFixed(1) : "--" },
        { key: "qtEff", label: "效率", align: "right", defaultDir: "desc", val: (it) => computeQdMetrics(it, state.ship).efficiency, fmt: (it) => { const e = computeQdMetrics(it, state.ship).efficiency; return e ? e.toFixed(1) : "--"; } },
        { key: "qtCons", label: "油耗", align: "right", defaultDir: "asc", val: (it) => it.quantum?.fuelCons || 9999, fmt: (it) => it.quantum?.fuelCons ? Number(it.quantum.fuelCons.toFixed(1)) : "--" },
        { key: "qtRange", label: "預估航程 (Gm)", align: "right", defaultDir: "desc", val: (it) => computeQdMetrics(it, state.ship).rangeGm, fmt: (it) => { const r = computeQdMetrics(it, state.ship).rangeGm; return r ? r.toFixed(1) : "--"; } },
        { key: "spool", label: "Spool (s)", align: "right", defaultDir: "asc", val: (it) => it.quantum?.spool || 999, fmt: (it) => it.quantum?.spool ? `${Number(it.quantum.spool).toFixed(1)}s` : "--" },
        { key: "pwrMin", label: "最低電 (p)", align: "right", defaultDir: "asc", val: (it) => it.pwrMin || 0, fmt: (it) => `${it.pwrMin || 0}p` },
        { key: "pwrMax", label: "最大電 (p)", align: "right", defaultDir: "asc", val: (it) => it.pwrMax || 0, fmt: (it) => `${it.pwrMax || 0}p` },
        { key: "emMax", label: "EM (Max)", align: "right", defaultDir: "asc", val: (it) => it.emMax || 0, fmt: (it) => fmtNum(Math.round(it.emMax || 0)) }
      ]
    };
  }
  if (cat === "Radar") {
    return {
      defaultSort: { key: "pwrMin", dir: "asc" },
      cols: [
        { key: "pwrMin", label: "最低電 (p)", align: "right", defaultDir: "asc", val: (it) => it.pwrMin || 0, fmt: (it) => `${it.pwrMin || 0}p` },
        { key: "pwrMax", label: "最大電 (p)", align: "right", defaultDir: "asc", val: (it) => it.pwrMax || 0, fmt: (it) => `${it.pwrMax || 0}p` },
        { key: "aimMax", label: "Aim-Assist (m)", align: "right", defaultDir: "desc", val: (it) => it.radar?.AimAssist?.DistanceMaxAssignment || 0, fmt: (it) => fmtNum(Math.round(it.radar?.AimAssist?.DistanceMaxAssignment || 0)) },
        { key: "emMin", label: "EM (Min)", align: "right", defaultDir: "asc", val: (it) => it.emMin || 0, fmt: (it) => fmtNum(Math.round(it.emMin || 0)) }
      ]
    };
  }
  if (cat === "Missile") {
    return {
      defaultSort: { key: "dmg", dir: "desc" },
      cols: [
        { key: "signal", label: "追蹤訊號", align: "left", defaultDir: "asc", isText: true, val: (it) => it.missile?.signal || "", fmt: (it) => it.missile?.signal || "--" },
        { key: "dmg", label: "傷害", align: "right", defaultDir: "desc", val: (it) => it.missile?.damage || 0, fmt: (it) => fmtNum(Math.round(it.missile?.damage || 0)) },
        { key: "lock", label: "鎖定 (s)", align: "right", defaultDir: "asc", val: (it) => it.missile?.lockTime || 999, fmt: (it) => it.missile?.lockTime ? `${Number(it.missile.lockTime).toFixed(1)}s` : "--" }
      ]
    };
  }
  if (cat === "MissileLauncher") {
    return {
      defaultSort: { key: "mSize", dir: "desc" },
      cols: [
        { key: "mCount", label: "飛彈數", align: "right", defaultDir: "desc", val: (it) => getRackSpecLocal(it).count, fmt: (it) => `${getRackSpecLocal(it).count} 枚` },
        { key: "mSize", label: "飛彈尺寸", align: "right", defaultDir: "desc", val: (it) => getRackSpecLocal(it).mSize, fmt: (it) => `S${getRackSpecLocal(it).mSize}` }
      ]
    };
  }
  return { defaultSort: { key: "grade", dir: "asc" }, cols: [] };
}

function getWeaponSwapGroup(it) {
  if (it?.weapon?.chargeUp || /mass driver|tachyon/i.test(`${it?.itemType || ""} ${it?.name || ""}`)) {
    return { key: "charged", label: "蓄力武器（Charged / Mass Driver）", order: 3 };
  }
  const desc = `${it?.itemType || ""} ${it?.name || ""}`;
  if (/scattergun/i.test(desc)) {
    return { key: "scatter", label: "散彈／其他（Scattergun / Other）", order: 4 };
  }
  if (/cannon/i.test(desc)) {
    return { key: "cannon", label: "加農砲（Cannon）", order: 1 };
  }
  if (/repeater|gatling/i.test(desc)) {
    return { key: "rapid", label: "連發／格林機砲（Repeater / Gatling）", order: 2 };
  }
  return { key: "other", label: "散彈／其他（Scattergun / Other）", order: 4 };
}

function getWeaponDmgCategory(it) {
  const w = it?.weapon;
  if (!w) return "other";
  const e = Number(w.dmgEnergy) || 0;
  const p = Number(w.dmgPhysical) || 0;
  const d = Number(w.dmgDistort) || 0;
  if (d > 0 && d >= e && d >= p) return "distortion";
  if (p > 0 && p >= e) return "ballistic";
  if (e > 0) return "energy";
  return "other";
}

function openSwapModal(slot, isMissile) {
  state.swapSlotId = slot.id;
  state.swapIsMissile = isMissile;
  state.swapDmgFilter = "all";
  state.swapClassFilter = "all";
  state.swapGradeFilter = "all";
  const cat = isMissile ? "Missile" : slot.category;
  const sz = isMissile ? slot.missileSize : slot.size;
  state.swapSort = { ...getSwapStatColumns(cat).defaultSort };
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

  const { cols: statCols } = getSwapStatColumns(cat);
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
            const m = String(it.name || "").match(/MSD-(\d)(\d)(\d)/i);
            if (m) { t.missileCount = Number(m[2]); t.missileSize = Number(m[3]); }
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

// Rule Editor Modal
function renderPriorityEditor() {
  const list = $("rf-prio-list");
  list.innerHTML = "";
  state.editPrio.forEach((k, idx) => {
    const div = document.createElement("div");
    div.className = "prio-item";
    div.innerHTML = `
      <span>${idx + 1}. ${PRIORITY_LABELS[k] || k}</span>
      <div class="prio-btns">
        <button class="prio-btn" data-dir="-1" ${idx === 0 ? "disabled" : ""}>▲</button>
        <button class="prio-btn" data-dir="1" ${idx === state.editPrio.length - 1 ? "disabled" : ""}>▼</button>
      </div>
    `;
    div.querySelectorAll(".prio-btn").forEach((b) => {
      b.onclick = () => {
        const d = Number(b.dataset.dir);
        const j = idx + d;
        if (j < 0 || j >= state.editPrio.length) return;
        [state.editPrio[idx], state.editPrio[j]] = [state.editPrio[j], state.editPrio[idx]];
        renderPriorityEditor();
      };
    });
    list.appendChild(div);
  });
}

function renderSourcesChecklist(selectedList) {
  const wrap = $("rf-sources-checklist");
  const selected = new Set(normalizeAllowedSources(selectedList));
  wrap.innerHTML = "";
  for (const opt of SOURCE_OPTIONS) {
    const lbl = document.createElement("label");
    lbl.className = "rule-check";
    lbl.innerHTML = `<input type="checkbox" value="${opt.id}" ${selected.has(opt.id) ? "checked" : ""} /> <span>${opt.label}</span>`;
    wrap.appendChild(lbl);
  }
}

const RULE_SECTION_TITLES = {
  weapons: "武器系統規則",
  missiles: "飛彈系統規則",
  core: "核心系統規則",
  power: "Power Management 規則",
  shopping: "採購與來源規則"
};

function applyRuleModalSectionFilter(section = null) {
  const modal = $("rule-modal-backdrop");
  if (!modal) return;
  const isSection = !!(section && RULE_SECTION_TITLES[section]);
  modal.querySelectorAll("[data-rule-section]").forEach((el) => {
    const secs = String(el.dataset.ruleSection || "").split(/\s+/).filter(Boolean);
    const visible = !isSection || secs.includes(section);
    el.classList.toggle("hidden", !visible);
  });
  const fullFoot = $("rule-foot-full-actions");
  const openFullBtn = $("btn-rule-open-full");
  if (fullFoot) fullFoot.classList.toggle("hidden", isSection);
  if (openFullBtn) openFullBtn.classList.toggle("hidden", !isSection);
}

function openRuleModal(createNew = false, section = null) {
  let r = getActiveRule();
  if (createNew) {
    const copy = cloneRule(r);
    copy.id = `custom_${Date.now()}`;
    copy.name = `${r.name} (自訂)`;
    copy.builtin = false;
    state.rules.push(copy);
    state.activeRuleId = copy.id;
    saveRules(state.rules);
    r = copy;
    renderPresets();
  }
  const secTitle = section && RULE_SECTION_TITLES[section];
  $("rule-modal-title").textContent = secTitle
    ? `編輯${secTitle}：${r.name}`
    : `編輯配裝規則：${r.name}`;
  $("rf-name").value = r.name;
  renderSourcesChecklist(r.allowedSources);
  $("rf-weapon").value = r.weaponStrategy;
  $("rf-weapon-type").value = r.weaponTypePref || "any";
  $("rf-low-em-wpn").checked = !!r.preferLowEmWeapon;
  $("rf-non-pilot-weapon").value = r.nonPilotWeaponStrategy || "remove_all";
  $("rf-shield").value = r.shieldStrategy;
  $("rf-qt").value = r.qtStrategy;
  $("rf-radar").value = r.radarStrategy;
  $("rf-route").value = r.routeStrategy;
  $("rf-life").value = r.lifeSupportPips ?? 1;
  $("rf-match-vel").checked = !!r.matchVelocity;
  $("rf-max-rack").checked = !!r.largestMissileRack;
  $("rf-em-msl").checked = !!r.emMissilesS1S3;
  $("rf-keep-pp").checked = !!r.keepStockPP;
  $("rf-keep-cool").checked = !!r.keepStockCooler;
  $("rf-rm-cool").checked = !!r.removeRedundantCooler;
  $("rf-radar-s5").checked = !!r.radarApplyBelowS5Only;
  $("rf-large-eng-lowest").checked = r.largeShipEngineLowest !== false;
  $("rf-stealth-dual").checked = !!r.stealthDualMode;
  $("rf-stealth-nav").checked = !!r.stealthNavLowPower;
  state.editPrio = [...(r.powerPriority || ["shields", "weapons", "cooling", "engines", "radar"])];
  renderPriorityEditor();
  $("btn-rule-del").disabled = !!r.builtin;
  applyRuleModalSectionFilter(createNew ? null : section);
  $("rule-modal-backdrop").classList.remove("hidden");
}

function saveRuleFromModal() {
  const r = getActiveRule();
  r.name = $("rf-name").value.trim() || r.name;
  const checkedSources = [...document.querySelectorAll("#rf-sources-checklist input[type='checkbox']:checked")].map((el) => el.value);
  r.allowedSources = checkedSources.length ? checkedSources : ["shop"];
  delete r.sourceMode;
  r.weaponStrategy = $("rf-weapon").value;
  r.weaponTypePref = $("rf-weapon-type").value || "any";
  r.preferLowEmWeapon = $("rf-low-em-wpn").checked;
  r.nonPilotWeaponStrategy = $("rf-non-pilot-weapon").value || "remove_all";
  r.shieldStrategy = $("rf-shield").value;
  r.qtStrategy = $("rf-qt").value;
  r.radarStrategy = $("rf-radar").value;
  r.routeStrategy = $("rf-route").value;
  r.lifeSupportPips = Math.max(0, Math.min(2, Number($("rf-life").value) || 0));
  r.matchVelocity = $("rf-match-vel").checked;
  r.largestMissileRack = $("rf-max-rack").checked;
  r.emMissilesS1S3 = $("rf-em-msl").checked;
  r.keepStockPP = $("rf-keep-pp").checked;
  r.keepStockCooler = $("rf-keep-cool").checked;
  r.removeRedundantCooler = $("rf-rm-cool").checked;
  r.radarApplyBelowS5Only = $("rf-radar-s5").checked;
  r.largeShipEngineLowest = $("rf-large-eng-lowest").checked;
  r.stealthDualMode = $("rf-stealth-dual").checked;
  r.stealthNavLowPower = $("rf-stealth-nav").checked;
  r.powerPriority = [...state.editPrio];
  saveRules(state.rules);
  $("rule-modal-backdrop").classList.add("hidden");
  applyAutoBuild();
  showToast(`已儲存並套用規則「${r.name}」`);
}

// Persist last edited ship & build in localStorage
function saveLastBuild() {
  if (!state.ship) return;
  const changes = {};
  state.slots.forEach((s, i) => {
    if (s.removed) changes[i] = "__RM__";
    else if (s.item && s.item.className !== s.stockItem?.className) changes[i] = s.item.className;
    if (s.category === "MissileLauncher") {
      if (!s.missileItem && s.stockMissile) changes[`m${i}`] = "__RM__";
      else if (s.missileItem && s.missileItem.className !== s.stockMissile?.className) {
        changes[`m${i}`] = s.missileItem.className;
      }
    }
  });
  try {
    localStorage.setItem(LAST_LOADOUT_KEY, JSON.stringify({
      ship: state.ship.className,
      rule: state.activeRuleId,
      mode: state.powerMode,
      buildMode: state.buildMode,
      manualPipsByMode: state.manualPipsByMode || {},
      changes
    }));
  } catch {}
}

function applySavedChangesToSlots(ch) {
  if (!ch || typeof ch !== "object") return;
  state.slots.forEach((s, i) => {
    if (ch[i] === "__RM__") {
      s.removed = true;
      if (s.category === "WeaponGun") s.item = null;
    } else if (ch[i] && state.itemMaps.byClass.has(ch[i])) {
      s.removed = false;
      s.item = state.itemMaps.byClass.get(ch[i]);
      if (s.category === "MissileLauncher") {
        const m = String(s.item.name || "").match(/MSD-(\d)(\d)(\d)/i);
        if (m) { s.missileCount = Number(m[2]); s.missileSize = Number(m[3]); }
      }
    }
    if (ch[`m${i}`] === "__RM__") {
      s.missileItem = null;
    } else if (ch[`m${i}`] && state.itemMaps.byClass.has(ch[`m${i}`])) {
      s.missileItem = state.itemMaps.byClass.get(ch[`m${i}`]);
    }
  });
}

function loadLastBuild() {
  try {
    const raw = localStorage.getItem(LAST_LOADOUT_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    if (!saved?.ship) return false;
    const ship = state.ships.find((s) => s.className === saved.ship);
    if (!ship) return false;
    if (saved.rule && state.rules.some((r) => r.id === saved.rule)) state.activeRuleId = saved.rule;
    selectShip(ship, false);
    state.slots = extractShipSlots(ship, state.itemMaps);
    applySavedChangesToSlots(saved.changes);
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

async function init() {
  try {
    const [shipCat, itemCat] = await Promise.all([
      fetch("./catalogs/ships_loadout_catalog.json").then((r) => r.json()),
      fetch("./catalogs/ship_items_catalog.json").then((r) => r.json())
    ]);
    state.ships = (shipCat.ships || [])
      .filter((s) => !/wikelo/i.test(s.name || "") && !/_Collector_/i.test(s.className || ""))
      .sort((a, b) => a.name.localeCompare(b.name));
    setLootVerseAvailable(!!itemCat.hasLootVerse);
    state.itemMaps = buildItemMaps(itemCat.items || []);
    state.patch = shipCat.patch || "LIVE";
    $("lo-patch-pill").textContent = `DATA ${state.patch}`;
    if ($("lo-catalog-pill")) {
      $("lo-catalog-pill").textContent = `${fmtNum(state.ships.length)} 艘艦船 · ${fmtNum((itemCat.items || []).length)} 組件`;
    }
    loadBuildInfo(shipCat.fetchedUtc || itemCat.fetchedUtc);

    // Wire events
    const inp = $("ship-search-input");
    inp.addEventListener("focus", () => renderShipDropdown(inp.value === state.ship?.name ? "" : inp.value));
    inp.addEventListener("input", () => renderShipDropdown(inp.value));
    inp.addEventListener("blur", () => setTimeout(() => $("ship-dropdown").classList.add("hidden"), 150));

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
    $("btn-open-rules").onclick = () => openRuleModal(false, null);
    $("btn-rule-open-full").onclick = () => {
      const r = getActiveRule();
      $("rule-modal-title").textContent = `編輯配裝規則：${r.name}`;
      applyRuleModalSectionFilter(null);
    };
    document.querySelectorAll("[data-open-rule-section]").forEach((btn) => {
      btn.onclick = () => openRuleModal(false, btn.dataset.openRuleSection);
    });
    $("btn-close-rule").onclick = () => $("rule-modal-backdrop").classList.add("hidden");
    $("btn-src-shop-only").onclick = () => renderSourcesChecklist(["shop"]);
    $("btn-src-all").onclick = () => renderSourcesChecklist(ALL_SOURCE_IDS);
    $("btn-rule-save").onclick = saveRuleFromModal;
    $("btn-rule-new").onclick = () => openRuleModal(true);
    $("btn-rule-del").onclick = () => {
      const r = getActiveRule();
      if (r.builtin) return;
      state.rules = state.rules.filter((x) => x.id !== r.id);
      state.activeRuleId = state.rules[0].id;
      saveRules(state.rules);
      $("rule-modal-backdrop").classList.add("hidden");
      applyAutoBuild();
      showToast("已刪除自訂規則");
    };
    $("btn-rule-reset").onclick = () => {
      state.rules = resetDefaultRules();
      state.activeRuleId = "pve";
      $("rule-modal-backdrop").classList.add("hidden");
      applyAutoBuild();
      showToast("已還原所有預設規則");
    };
    $("btn-rule-export").onclick = () => {
      const blob = new Blob([JSON.stringify(state.rules, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "wolfsctool-loadout-rules.json";
      a.click();
    };
    $("btn-rule-import").onclick = () => $("file-rule-import").click();
    $("file-rule-import").onchange = async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const parsed = JSON.parse(await f.text());
        if (!Array.isArray(parsed) || !parsed.length) throw new Error("格式錯誤");
        state.rules = parsed;
        state.activeRuleId = parsed[0].id;
        saveRules(state.rules);
        $("rule-modal-backdrop").classList.add("hidden");
        applyAutoBuild();
        showToast(`已匯入 ${parsed.length} 組規則`);
      } catch (err) {
        showToast(`匯入失敗：${err.message}`);
      }
      e.target.value = "";
    };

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
    $("btn-close-erkul").onclick = () => $("erkul-modal-backdrop").classList.add("hidden");
    $("btn-close-erkul-2").onclick = () => $("erkul-modal-backdrop").classList.add("hidden");
    $("erkul-modal-backdrop").onclick = (e) => {
      if (e.target === $("erkul-modal-backdrop")) $("erkul-modal-backdrop").classList.add("hidden");
    };
    $("btn-copy-bookmarklet-code").onclick = async () => {
      await navigator.clipboard.writeText(buildErkulBookmarkletHref());
      localStorage.setItem(ERKUL_BM_VER_KEY, String(ERKUL_BM_VERSION));
      const banner = $("erkul-bm-update-banner");
      if (banner) banner.classList.add("hidden");
      showToast(`已複製新版書籤程式碼（v${ERKUL_BM_VERSION}）！可在瀏覽器新增或更新書籤網址。`);
    };
    const copyErkulPayload = async () => {
      const p = buildErkulExportPayload();
      if (!p) return false;
      await navigator.clipboard.writeText(`WOLFSCTOOL_ERKUL:${JSON.stringify(p)}`);
      return true;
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
    updateSavedBadge();

    // Shopping Cart modal & controls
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
      await navigator.clipboard.writeText(buildCartPendingText());
      showToast("已複製待採購／待安裝清單！");
    };
    updateCartBadge();

    renderPresets();
    if (!loadLastBuild()) {
      renderEmptyShipState();
    }
  } catch (err) {
    $("lo-patch-pill").textContent = "載入失敗";
    showToast(`載入艦船目錄失敗：${err.message}`);
  }
}

init();
