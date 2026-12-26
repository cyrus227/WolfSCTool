// Pure formatting / HTML badge / slot-stat helpers for the Ship Loadout Builder.
// Zero-DOM: callers pass explicit state (ship, wpnEfficiency, cart) as parameters.
import {
  formatSourcesSummary, isItemLootable, getItemSourceBadges,
  getCstoneUrl, getLootVerseUrl, getFleetYardsBlueprintUrl,
  getPriorityLabel, getPresetDisplayName, getSlotGroupLabel
} from "./loadout-rules.js";
import { t } from "./i18n.js";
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

const ICON_SHOP_SVG = `<svg class="icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 3h3l2.6 12.5a2 2 0 0 0 2 1.5h8.9a2 2 0 0 0 2-1.6L22 7H6"/><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/></svg>`;
const ICON_LOOT_SVG = `<svg class="icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 2.5 3.5 7v10L12 21.5 20.5 17V7z"/><path d="M3.5 7 12 11.5 20.5 7M12 11.5v10"/></svg>`;
const ICON_WRENCH_SVG = `<svg class="icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4l-5.8 5.8a1.8 1.8 0 0 0 2.6 2.6l5.8-5.8a4 4 0 0 0 5.4-5.4l-2.3 2.3-2.6-2.6z"/></svg>`;

export function sourceIconHtml(item) {
  if (!item) return `<span class="src-icon-spacer" aria-hidden="true"></span>`;
  if (item.buyable) {
    return `<span class="src-icon src-icon-shop" title="${escapeAttr(t("loadout.srcShopTitle"))}">${ICON_SHOP_SVG}</span>`;
  }
  if (!isItemLootable(item)) {
    return `<span class="src-icon-spacer" aria-hidden="true"></span>`;
  }
  const badges = getItemSourceBadges(item);
  const detail = badges.map((b) => b.label).join(" / ") || t("loadout.srcLoot");
  return `<span class="src-icon src-icon-loot" title="${escapeAttr(t("loadout.srcLootTitle", { detail }))}">${ICON_LOOT_SVG}</span>`;
}

export function craftWrenchHtml(item) {
  if (!item?.craftable) return "";
  const url = getFleetYardsBlueprintUrl(item);
  if (!url) return `<span class="craft-wrench" title="${escapeAttr(t("loadout.craftTitle"))}">${ICON_WRENCH_SVG}</span>`;
  return `<a class="craft-wrench" href="${url}" target="_blank" rel="noopener noreferrer" title="${escapeAttr(t("loadout.craftLinkTitle"))}" aria-label="${escapeAttr(t("loadout.craftLinkTitle"))}">${ICON_WRENCH_SVG}</a>`;
}

export function craftWrenchSlotHtml(item) {
  return item?.craftable ? craftWrenchHtml(item) : `<span class="src-icon-spacer" aria-hidden="true"></span>`;
}

export function missileSeekerIconHtml(item) {
  if (!item || item.type !== "Missile" || !item.missile?.signal) return "";
  const sig = String(item.missile.signal).toLowerCase();
  if (sig.startsWith("em") || sig.includes("electro")) {
    return `<span class="wpn-dmg-icon msl-sig-em" title="${escapeAttr(t("loadout.seekerEm"))}"><svg viewBox="0 0 16 16" fill="currentColor"><path d="M9.4 1.5L3.5 9h4l-.9 5.5L12.5 7h-4l.9-5.5z"/></svg></span>`;
  }
  if (sig.startsWith("ir") || sig.includes("infra")) {
    return `<span class="wpn-dmg-icon msl-sig-ir" title="${escapeAttr(t("loadout.seekerIr"))}"><svg viewBox="0 0 16 16" fill="currentColor"><path d="M8.5 1.5c.3 2.3-1.4 3.6-1.4 5.3 0 .9.6 1.6 1.4 1.6.9 0 1.4-.7 1.6-1.7 1.5 1.1 2.4 2.6 2.4 4.3 0 2.3-1.9 4-4.5 4S3.5 13.3 3.5 11c0-2.5 1.9-4.7 5-9.5z"/></svg></span>`;
  }
  if (sig.startsWith("cs") || sig.includes("cross")) {
    return `<span class="wpn-dmg-icon msl-sig-cs" title="${escapeAttr(t("loadout.seekerCs"))}"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="8" cy="8" r="4.5"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2"/></svg></span>`;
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
    return `<span class="wpn-dmg-icon wpn-dmg-distortion" title="${escapeAttr(t("loadout.dmgDistortionTitle"))}"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8h2.5l2-4.5 2.5 9 2-4.5H14.5"/></svg></span>`;
  }
  if (p > 0 && p >= e) {
    return `<span class="wpn-dmg-icon wpn-dmg-ballistic" title="${escapeAttr(t("loadout.dmgBallisticTitle"))}"><svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 1.5C6.3 3.4 5.5 5.4 5.5 7.5V12h5V7.5c0-2.1-.8-4.1-2.5-6zM5.5 13h5v1.5h-5V13z"/></svg></span>`;
  }
  if (e > 0) {
    return `<span class="wpn-dmg-icon wpn-dmg-energy" title="${escapeAttr(t("loadout.dmgEnergyTitle"))}"><svg viewBox="0 0 16 16" fill="currentColor"><path d="M9.4 1.5L3.5 9h4l-.9 5.5L12.5 7h-4l.9-5.5z"/></svg></span>`;
  }
  return "";
}

export function cstoneMiniHtml(item) {
  const url = getCstoneUrl(item);
  if (!url) return "";
  return `<a class="ext-icon-link" href="${url}" target="_blank" rel="noopener noreferrer" title="${escapeAttr(t("bp.cstoneTitle"))}"><img src="https://finder.cstone.space/ico.png" alt="CStone" width="15" height="15" loading="lazy" /></a>`;
}

export function lootVerseMiniHtml(item) {
  if (!item || !item.className) return "";
  const url = getLootVerseUrl(item);
  if (!url) return "";
  return `<a class="ext-icon-link" href="${url}" target="_blank" rel="noopener noreferrer" title="${escapeAttr(t("loadout.lootVerseTitle"))}"><svg viewBox="0 0 32 32" width="15" height="15" aria-hidden="true"><rect width="32" height="32" rx="6" fill="#04090f"/><g fill="none" stroke="#3ccbf0" stroke-width="2.2" stroke-linejoin="round"><path d="M9 4H4v5M23 4h5v5M28 23v5h-5M9 28H4v-5"/><path d="M16 8.5 23 12.3v7.4L16 23.5 9 19.7v-7.4z"/><path d="M9 12.3 16 16.1l7-3.8M16 16.1v7.4"/></g></svg></a>`;
}

export function renderExpandedBadgesHtml(item) {
  const badges = getItemSourceBadges(item);
  return `<div class="src-badge-group">${badges.map((b) => `<span class="src-badge src-${b.kind}" title="${escapeAttr(b.label)}">${b.short}</span>`).join("")}</div>`;
}

export function chargeUpBadgeHtml(item) {
  if (!item?.weapon?.chargeUp) return "";
  return `<span class="charge-pill" title="${escapeAttr(t("loadout.chargeUpTitle"))}">${t("loadout.chargeUp")}</span>`;
}

export function summarizeRule(r) {
  const prioStr = (r.powerPriority || []).map((k) => getPriorityLabel(k).split(" ")[0]).join(" → ");
  const wpnTypeMap = {
    cannon: t("loadout.ruleOnlyCannon"),
    rapid: t("loadout.ruleOnlyRapid"),
    charged: t("loadout.ruleOnlyCharged")
  };
  const flags = [
    formatSourcesSummary(r.allowedSources),
    wpnTypeMap[r.weaponTypePref] || null,
    r.largestMissileRack ? t("loadout.ruleFlagMaxRack") : null,
    r.emMissilesS1S3 ? t("loadout.ruleFlagEmMissiles") : null,
    r.keepStockPP ? t("loadout.ruleFlagKeepPp") : null,
    r.removeRedundantCooler ? t("loadout.ruleRemoveCooler") : null,
    r.stealthDualMode ? t("loadout.ruleFlagStealthDual") : null,
    r.routeStrategy === "fewest_stops" ? t("loadout.routeFewest") : t("loadout.routeCheapest")
  ].filter(Boolean);
  return t("loadout.ruleSummary", {
    name: getPresetDisplayName(r),
    flags: flags.join(" · "),
    life: r.lifeSupportPips ?? 1,
    prio: prioStr
  });
}

export function formatSlotStats(s, { wpnEfficiency = 1, ship = null } = {}) {
  if (s.removed) return t("loadout.slotRemoved");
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
        : t("loadout.weaponOff");
      return `${baseLine}<div class="wpn-eff-wrap" title="${escapeAttr(t("loadout.wpnEffTitle"))}"><div class="wpn-eff-row"><div class="wpn-eff-track"><div class="wpn-eff-fill ${cls}" style="width:${cs.effPct}%;"></div></div><span class="wpn-eff-txt">${cs.effPct}% efficiency</span></div><div class="wpn-eff-timing">${timing}</div></div>`;
    }
    return baseLine;
  }
  if (s.category === "MissileLauncher") {
    return t("loadout.missileCapacity", { count: s.missileCount || 1, size: s.missileSize || 1 });
  }
  if (s.category === "Shield" && it.shield) {
    return t("loadout.shieldStats", { hp: fmtNum(Math.round(it.shield.hp)), regen: fmtNum(Math.round(it.shield.regen)), min: it.pwrMin, max: it.pwrMax });
  }
  if (s.category === "PowerPlant") {
    return t("loadout.ppStats", { gen: it.pwrGen, em: fmtNum(it.emMax) });
  }
  if (s.category === "Cooler") {
    return t("loadout.coolerStats", { cool: it.coolGen, min: it.pwrMin, max: it.pwrMax, em: fmtNum(it.emMin) });
  }
  if (s.category === "QuantumDrive") {
    const m = computeQdMetrics(it, ship);
    const spdStr = m.speed ? `${(m.speed / 1e6).toFixed(1)} Mm/s` : "--";
    const rangeStr = m.rangeGm ? `${m.rangeGm.toFixed(1)} Gm` : "--";
    const consStr = m.fuelCons ? `${Number(m.fuelCons.toFixed(1))}` : "--";
    const effStr = m.efficiency ? m.efficiency.toFixed(1) : "--";
    return t("loadout.qdStats", { speed: spdStr, range: rangeStr, cons: consStr, eff: effStr, spool: it.quantum?.spool || "--", min: it.pwrMin, max: it.pwrMax, em: fmtNum(it.emMax) });
  }
  if (s.category === "Radar") {
    const aa = it.radar?.AimAssist;
    return t("loadout.radarStats", { min: it.pwrMin, max: it.pwrMax, minAim: fmtNum(aa?.DistanceMinAssignment || 0), maxAim: fmtNum(aa?.DistanceMaxAssignment || 0), em: fmtNum(it.emMin) });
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
  return { ...meta, groupLabel: getSlotGroupLabel(meta.group), ctrlOrder };
}

export function controlBadgeHtml(s) {
  if (s.category !== "WeaponGun") return "";
  if (s.control === "pdc") return `<span class="slot-ctrl-badge ctrl-pdc" title="${escapeAttr(t("loadout.ctrlPdcTitle"))}">PDC</span>`;
  if (s.control === "manned" || s.control === "turret") return `<span class="slot-ctrl-badge ctrl-manned" title="${escapeAttr(t("loadout.ctrlMannedTitle"))}">Manned</span>`;
  if (s.control === "remote") return `<span class="slot-ctrl-badge ctrl-remote" title="${escapeAttr(t("loadout.ctrlRemoteTitle"))}">Remote</span>`;
  return `<span class="slot-ctrl-badge ctrl-pilot" title="${escapeAttr(t("loadout.ctrlPilotTitle"))}">Pilot</span>`;
}

export function buildCartPendingText(cart = []) {
  const pending = cart.filter((c) => !c.installed);
  if (!pending.length) return t("loadout.cartPendingEmpty");
  const lines = [t("loadout.cartPendingTitle")];
  const byHub = new Map();
  for (const c of pending) {
    const k = c.isLoot ? t("loadout.srcLoot") : (c.hub || t("loadout.cartPendingOtherHub"));
    if (!byHub.has(k)) byHub.set(k, []);
    byHub.get(k).push(c);
  }
  for (const [hub, list] of byHub.entries()) {
    lines.push(`\n### ${hub}`);
    for (const c of list) {
      const mark = c.bought ? t("loadout.cartPendingBought") : t("loadout.cartPendingToBuy");
      const priceStr = c.isLoot ? `(${c.sourceLabel})` : t("loadout.cartPendingPrice", { shop: c.shop, total: fmtNum((c.unitPrice || 0) * (c.qty || 1)) });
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
        { key: "sust", label: t("loadout.colSustainedDps"), align: "right", defaultDir: "desc", val: (it) => it.weapon?.sustainedDps || 0, fmt: (it) => fmtNum(Math.round(it.weapon?.sustainedDps || 0)) },
        { key: "burst", label: t("loadout.colBurstDps"), align: "right", defaultDir: "desc", val: (it) => it.weapon?.burstDps || 0, fmt: (it) => fmtNum(Math.round(it.weapon?.burstDps || 0)) },
        { key: "alpha", label: t("loadout.colAlpha"), align: "right", defaultDir: "desc", val: (it) => it.weapon?.alpha || 0, fmt: (it) => fmtNum(Math.round(it.weapon?.alpha || 0)) },
        { key: "speed", label: t("loadout.colSpeed"), align: "right", defaultDir: "desc", val: (it) => it.weapon?.speed || 0, fmt: (it) => fmtNum(Math.round(it.weapon?.speed || 0)) },
        { key: "range", label: t("loadout.colRange"), align: "right", defaultDir: "desc", val: (it) => it.weapon?.range || 0, fmt: (it) => fmtNum(Math.round(it.weapon?.range || 0)) },
        { key: "emMax", label: "EM", align: "right", defaultDir: "asc", val: (it) => it.emMax || it.emMin || 0, fmt: (it) => fmtNum(Math.round(it.emMax || it.emMin || 0)) }
      ]
    };
  }
  if (cat === "Shield") {
    return {
      defaultSort: { key: "hp", dir: "desc" },
      cols: [
        { key: "hp", label: t("loadout.colShieldHp"), align: "right", defaultDir: "desc", val: (it) => it.shield?.hp || 0, fmt: (it) => fmtNum(Math.round(it.shield?.hp || 0)) },
        { key: "regen", label: t("loadout.colRegen"), align: "right", defaultDir: "desc", val: (it) => it.shield?.regen || 0, fmt: (it) => fmtNum(Math.round(it.shield?.regen || 0)) },
        { key: "pwrMin", label: t("loadout.colPwrMin"), align: "right", defaultDir: "asc", val: (it) => it.pwrMin || 0, fmt: (it) => `${it.pwrMin || 0}p` },
        { key: "pwrMax", label: t("loadout.colPwrMax"), align: "right", defaultDir: "asc", val: (it) => it.pwrMax || 0, fmt: (it) => `${it.pwrMax || 0}p` },
        { key: "emMax", label: "EM", align: "right", defaultDir: "asc", val: (it) => it.emMax || 0, fmt: (it) => fmtNum(Math.round(it.emMax || 0)) }
      ]
    };
  }
  if (cat === "PowerPlant") {
    return {
      defaultSort: { key: "pwrGen", dir: "desc" },
      cols: [
        { key: "pwrGen", label: t("loadout.colPwrGen"), align: "right", defaultDir: "desc", val: (it) => it.pwrGen || 0, fmt: (it) => `${it.pwrGen || 0}p` },
        { key: "emMax", label: "EM (Max)", align: "right", defaultDir: "asc", val: (it) => it.emMax || 0, fmt: (it) => fmtNum(Math.round(it.emMax || 0)) }
      ]
    };
  }
  if (cat === "Cooler") {
    return {
      defaultSort: { key: "pwrMax", dir: "asc" },
      cols: [
        { key: "coolGen", label: t("loadout.colCooling"), align: "right", defaultDir: "desc", val: (it) => it.coolGen || 0, fmt: (it) => fmtNum(it.coolGen || 0) },
        { key: "pwrMin", label: t("loadout.colPwrMin"), align: "right", defaultDir: "asc", val: (it) => it.pwrMin || 0, fmt: (it) => `${it.pwrMin || 0}p` },
        { key: "pwrMax", label: t("loadout.colPwrMax"), align: "right", defaultDir: "asc", val: (it) => it.pwrMax || 0, fmt: (it) => `${it.pwrMax || 0}p` },
        { key: "emMin", label: "EM (Min)", align: "right", defaultDir: "asc", val: (it) => it.emMin || 0, fmt: (it) => fmtNum(Math.round(it.emMin || 0)) }
      ]
    };
  }
  if (cat === "QuantumDrive") {
    return {
      defaultSort: { key: "qtSpeed", dir: "desc" },
      cols: [
        { key: "qtSpeed", label: t("loadout.colQtSpeed"), align: "right", defaultDir: "desc", val: (it) => it.quantum?.speed || 0, fmt: (it) => it.quantum?.speed ? (it.quantum.speed / 1e6).toFixed(1) : "--" },
        { key: "qtEff", label: t("loadout.colQtEff"), align: "right", defaultDir: "desc", val: (it) => computeQdMetrics(it, ship).efficiency, fmt: (it) => { const e = computeQdMetrics(it, ship).efficiency; return e ? e.toFixed(1) : "--"; } },
        { key: "qtCons", label: t("loadout.colQtCons"), align: "right", defaultDir: "asc", val: (it) => it.quantum?.fuelCons || 9999, fmt: (it) => it.quantum?.fuelCons ? Number(it.quantum.fuelCons.toFixed(1)) : "--" },
        { key: "qtRange", label: t("loadout.colQtRange"), align: "right", defaultDir: "desc", val: (it) => computeQdMetrics(it, ship).rangeGm, fmt: (it) => { const r = computeQdMetrics(it, ship).rangeGm; return r ? r.toFixed(1) : "--"; } },
        { key: "spool", label: "Spool (s)", align: "right", defaultDir: "asc", val: (it) => it.quantum?.spool || 999, fmt: (it) => it.quantum?.spool ? `${Number(it.quantum.spool).toFixed(1)}s` : "--" },
        { key: "pwrMin", label: t("loadout.colPwrMin"), align: "right", defaultDir: "asc", val: (it) => it.pwrMin || 0, fmt: (it) => `${it.pwrMin || 0}p` },
        { key: "pwrMax", label: t("loadout.colPwrMax"), align: "right", defaultDir: "asc", val: (it) => it.pwrMax || 0, fmt: (it) => `${it.pwrMax || 0}p` },
        { key: "emMax", label: "EM (Max)", align: "right", defaultDir: "asc", val: (it) => it.emMax || 0, fmt: (it) => fmtNum(Math.round(it.emMax || 0)) }
      ]
    };
  }
  if (cat === "Radar") {
    return {
      defaultSort: { key: "pwrMin", dir: "asc" },
      cols: [
        { key: "pwrMin", label: t("loadout.colPwrMin"), align: "right", defaultDir: "asc", val: (it) => it.pwrMin || 0, fmt: (it) => `${it.pwrMin || 0}p` },
        { key: "pwrMax", label: t("loadout.colPwrMax"), align: "right", defaultDir: "asc", val: (it) => it.pwrMax || 0, fmt: (it) => `${it.pwrMax || 0}p` },
        { key: "aimMax", label: "Aim-Assist (m)", align: "right", defaultDir: "desc", val: (it) => it.radar?.AimAssist?.DistanceMaxAssignment || 0, fmt: (it) => fmtNum(Math.round(it.radar?.AimAssist?.DistanceMaxAssignment || 0)) },
        { key: "emMin", label: "EM (Min)", align: "right", defaultDir: "asc", val: (it) => it.emMin || 0, fmt: (it) => fmtNum(Math.round(it.emMin || 0)) }
      ]
    };
  }
  if (cat === "Missile") {
    return {
      defaultSort: { key: "dmg", dir: "desc" },
      cols: [
        { key: "signal", label: t("loadout.colSignal"), align: "left", defaultDir: "asc", isText: true, val: (it) => it.missile?.signal || "", fmt: (it) => it.missile?.signal || "--" },
        { key: "dmg", label: t("loadout.colDamage"), align: "right", defaultDir: "desc", val: (it) => it.missile?.damage || 0, fmt: (it) => fmtNum(Math.round(it.missile?.damage || 0)) },
        { key: "lock", label: t("loadout.colLock"), align: "right", defaultDir: "asc", val: (it) => it.missile?.lockTime || 999, fmt: (it) => it.missile?.lockTime ? `${Number(it.missile.lockTime).toFixed(1)}s` : "--" }
      ]
    };
  }
  if (cat === "MissileLauncher") {
    return {
      defaultSort: { key: "mSize", dir: "desc" },
      cols: [
        { key: "mCount", label: t("loadout.colMissileCount"), align: "right", defaultDir: "desc", val: (it) => getRackSpecLocal(it).count, fmt: (it) => t("loadout.missileCountFmt", { count: getRackSpecLocal(it).count }) },
        { key: "mSize", label: t("loadout.colMissileSize"), align: "right", defaultDir: "desc", val: (it) => getRackSpecLocal(it).mSize, fmt: (it) => `S${getRackSpecLocal(it).mSize}` }
      ]
    };
  }
  return { defaultSort: { key: "grade", dir: "asc" }, cols: [] };
}

export function getWeaponSwapGroup(it) {
  if (it?.weapon?.chargeUp || /mass driver|tachyon/i.test(`${it?.itemType || ""} ${it?.name || ""}`)) {
    return { key: "charged", label: t("loadout.wpnGroupCharged"), order: 3 };
  }
  const desc = `${it?.itemType || ""} ${it?.name || ""}`;
  if (/scattergun/i.test(desc)) {
    return { key: "scatter", label: t("loadout.wpnGroupScatter"), order: 4 };
  }
  if (/cannon/i.test(desc)) {
    return { key: "cannon", label: t("loadout.wpnGroupCannon"), order: 1 };
  }
  if (/repeater|gatling/i.test(desc)) {
    return { key: "rapid", label: t("loadout.wpnGroupRapid"), order: 2 };
  }
  return { key: "other", label: t("loadout.wpnGroupScatter"), order: 4 };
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
