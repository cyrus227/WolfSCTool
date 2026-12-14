// Pure formatting / HTML badge / slot-stat helpers for the Ship Loadout Builder.
// Zero-DOM: callers pass explicit state (ship, wpnEfficiency, cart) as parameters.
import {
  PRIORITY_LABELS, formatSourcesSummary, isItemLootable, getItemSourceBadges,
  getCstoneUrl, getLootVerseUrl, getFleetYardsBlueprintUrl
} from "./loadout-rules.js";
import { computeWeaponCapStats, computeQdMetrics, getRackSpec } from "./loadout-engine.js";

export function fmtNum(n) {
  return Number(n || 0).toLocaleString("en-US");
}

export function formatIsoToLocal(iso) {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const pad = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function escapeAttr(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export const GRADED_CATEGORIES = new Set(["Shield", "PowerPlant", "Cooler", "QuantumDrive", "Radar"]);

export function gradeLetter(grade) {
  const g = Number(grade);
  return g === 1 ? "A" : g === 2 ? "B" : g === 3 ? "C" : g === 4 ? "D" : "";
}

export function gradeBadgeHtml(grade) {
  const letter = gradeLetter(grade);
  if (!letter) return "";
  return `<span class="grade-badge grade-${letter.toLowerCase()}" title="Grade ${letter}">${letter}</span>`;
}

export function sourceIconHtml(item) {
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

export function craftWrenchHtml(item) {
  if (!item?.craftable) return "";
  const url = getFleetYardsBlueprintUrl(item);
  if (!url) return `<span class="craft-wrench" title="可製作（具有官方藍圖）">🔧</span>`;
  return `<a class="craft-wrench" href="${url}" target="_blank" rel="noopener noreferrer" title="可製作（有藍圖）— 點擊前往 FleetYards 藍圖頁">🔧</a>`;
}

export function craftWrenchSlotHtml(item) {
  return item?.craftable ? craftWrenchHtml(item) : `<span class="src-icon-spacer" aria-hidden="true"></span>`;
}

export function missileSeekerIconHtml(item) {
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

export function renderCompCellHtml(item, size, opts = {}) {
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

export function weaponDmgIconHtml(item) {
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

export function cstoneMiniHtml(item) {
  const url = getCstoneUrl(item);
  if (!url) return "";
  return `<a class="ext-icon-link" href="${url}" target="_blank" rel="noopener noreferrer" title="在 Cornerstone Item Finder 開啟"><img src="https://finder.cstone.space/ico.png" alt="CStone" width="15" height="15" loading="lazy" /></a>`;
}

export function lootVerseMiniHtml(item) {
  if (!item || !item.className) return "";
  const url = getLootVerseUrl(item);
  if (!url) return "";
  return `<a class="ext-icon-link" href="${url}" target="_blank" rel="noopener noreferrer" title="在 Loot Verse 查看箱子掉落位置、商店與 NPC 艦船"><svg viewBox="0 0 32 32" width="15" height="15" aria-hidden="true"><rect width="32" height="32" rx="6" fill="#04090f"/><g fill="none" stroke="#3ccbf0" stroke-width="2.2" stroke-linejoin="round"><path d="M9 4H4v5M23 4h5v5M28 23v5h-5M9 28H4v-5"/><path d="M16 8.5 23 12.3v7.4L16 23.5 9 19.7v-7.4z"/><path d="M9 12.3 16 16.1l7-3.8M16 16.1v7.4"/></g></svg></a>`;
}

export function renderExpandedBadgesHtml(item) {
  const badges = getItemSourceBadges(item);
  return `<div class="src-badge-group">${badges.map((b) => `<span class="src-badge src-${b.kind}" title="${escapeAttr(b.label)}">${b.short}</span>`).join("")}</div>`;
}

export function chargeUpBadgeHtml(item) {
  if (!item?.weapon?.chargeUp) return "";
  return `<span class="charge-pill" title="需蓄力才能擊發（Charge-Up / Mass Driver）">蓄力</span>`;
}

export function summarizeRule(r) {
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

export function formatSlotStats(s, { wpnEfficiency = 1, ship = null } = {}) {
  if (s.removed) return "已移除（省電／減重）";
  const it = s.item;
  if (!it) return "--";
  if (s.category === "WeaponGun" && it.weapon) {
    const cs = computeWeaponCapStats(it, wpnEfficiency);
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
    const m = computeQdMetrics(it, ship);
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

export const SLOT_GROUP_META = {
  WeaponGun:       { group: "weapons", groupLabel: "武器系統", order: 1 },
  MissileLauncher: { group: "missiles", groupLabel: "飛彈系統", order: 2 },
  Shield:          { group: "core", groupLabel: "核心系統", order: 3 },
  PowerPlant:      { group: "core", groupLabel: "核心系統", order: 4 },
  Cooler:          { group: "core", groupLabel: "核心系統", order: 5 },
  QuantumDrive:    { group: "core", groupLabel: "核心系統", order: 6 },
  Radar:           { group: "core", groupLabel: "核心系統", order: 7 }
};

export function getSlotSortRank(s) {
  const meta = SLOT_GROUP_META[s.category] || { group: "other", groupLabel: "其他系統", order: 99 };
  const ctrlMap = { pilot: 0, remote: 1, manned: 2, turret: 2, pdc: 3 };
  const ctrlOrder = s.category === "WeaponGun" ? (ctrlMap[s.control] ?? 0) : 0;
  return { ...meta, ctrlOrder };
}

export function controlBadgeHtml(s) {
  if (s.category !== "WeaponGun") return "";
  if (s.control === "pdc") return `<span class="slot-ctrl-badge ctrl-pdc" title="AI 自動防禦點防砲塔">PDC</span>`;
  if (s.control === "manned" || s.control === "turret") return `<span class="slot-ctrl-badge ctrl-manned" title="非駕駛員有人砲塔（Manned Turret）">Manned</span>`;
  if (s.control === "remote") return `<span class="slot-ctrl-badge ctrl-remote" title="非駕駛員遙控砲塔（Remote Turret）">Remote</span>`;
  return `<span class="slot-ctrl-badge ctrl-pilot" title="駕駛員可直接控制開火">Pilot</span>`;
}

export function buildCartPendingText(cart = []) {
  const pending = cart.filter((c) => !c.installed);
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

export function getRackSpecLocal(it) {
  if (/MSD-/i.test(it?.name || "")) return getRackSpec(it);
  return { count: Number(it?.rack?.Count || 0), mSize: Number(it?.rack?.Size || 0) };
}

export function getSwapStatColumns(cat, ship = null) {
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
        { key: "qtEff", label: "效率", align: "right", defaultDir: "desc", val: (it) => computeQdMetrics(it, ship).efficiency, fmt: (it) => { const e = computeQdMetrics(it, ship).efficiency; return e ? e.toFixed(1) : "--"; } },
        { key: "qtCons", label: "油耗", align: "right", defaultDir: "asc", val: (it) => it.quantum?.fuelCons || 9999, fmt: (it) => it.quantum?.fuelCons ? Number(it.quantum.fuelCons.toFixed(1)) : "--" },
        { key: "qtRange", label: "預估航程 (Gm)", align: "right", defaultDir: "desc", val: (it) => computeQdMetrics(it, ship).rangeGm, fmt: (it) => { const r = computeQdMetrics(it, ship).rangeGm; return r ? r.toFixed(1) : "--"; } },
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

export function getWeaponSwapGroup(it) {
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

export function getWeaponDmgCategory(it) {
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
