// Core Star Citizen Loadout Compatibility, Slot Extraction & Auto-Builder.
// Re-exports power/stats simulator (loadout-power.js) and shopping router (loadout-router.js)
// so callers can import from a single entry point or from the leaf modules directly.

import { isItemAllowedBySource, normalizeAllowedSources } from "./loadout-rules.js";
import { simulatePower, computeWeaponCapStats, computeHeadlineStats, computeQdMetrics } from "./loadout-power.js";
import { computeShoppingRoute } from "./loadout-router.js";

export { simulatePower, computeWeaponCapStats, computeHeadlineStats, computeQdMetrics, computeShoppingRoute };

const BAD_CLASS_RE = /_Test|_NPC|_AI|_Boss|_Vanduul|_Idris|_Javelin|_Xenothreat|_Tutorial|_Dummy|_mr\d+|_LowPoly|_Turret\b|_ATLS\b|_SecurityNetwork|_ResistGasclouds|_Piercing\b|_SM_TE\b|_Collector\b|_PUDefenseTurret|_NoAnim\b|_Bengal\b|AAgun_CC/i;
const SCATTERGUN_RE = /scattergun/i;

export function buildItemMaps(items) {
  const byClass = new Map();
  const byName = new Map();
  const byType = new Map();
  const cleanItems = [];

  for (const it of items) {
    if (!it || !it.name || it.name.includes("PLACEHOLDER")) continue;
    // Always register byClass so any ship's stock item resolves cleanly
    if (it.className && !byClass.has(it.className)) byClass.set(it.className, it);
    if (BAD_CLASS_RE.test(it.className || "")) continue;
    cleanItems.push(it);
    const nl = it.name.toLowerCase();
    if (!byName.has(nl)) byName.set(nl, it);
    if (!byType.has(it.type)) byType.set(it.type, []);
    byType.get(it.type).push(it);
  }
  return { cleanItems, byClass, byName, byType };
}

const toArr = (v) => (Array.isArray(v) ? v : (v ? [v] : []));
const toLowerSet = (v) => new Set(toArr(v).map((x) => String(x).trim().toLowerCase()).filter(Boolean));

// Extract editable slots from a ship's loadout tree
export function extractShipSlots(ship, itemMaps) {
  const slots = [];
  let idx = 0;

  function walk(nodes, parentLabel = "", parentPortTags = [], parentEditableChildren = true) {
    const arr = toArr(nodes);
    for (const n of arr) {
      if (!n || typeof n !== "object") continue;
      const tp = String(n.type || "");
      const stockItem = itemMaps.byClass.get(n.class) || null;
      const size = Number(n.maxSize || n.minSize || (stockItem ? stockItem.size : 0)) || 1;
      const childrenArr = toArr(n.children);
      const nodeEditable = parentEditableChildren && (n.editable !== false);
      const nodeEditableChildren = n.editableChildren !== false;
      const mergedPortTags = [...new Set([...parentPortTags, ...toArr(n.portTags), ...toArr(n.reqTags)])];
      const nodeReqTags = toArr(n.reqTags);
      const nodeCompatTypes = toArr(n.compatTypes);

      if (tp.startsWith("WeaponGun")) {
        const control = n.control || (parentLabel === "砲塔" ? "manned" : "pilot");
        const prefix = control === "pdc"
          ? "PDC 防禦砲"
          : (control === "manned" ? "有人砲塔" : (control === "remote" ? "遙控砲塔" : "主武器"));
        const wIdx = slots.filter((s) => s.category === "WeaponGun" && s.control === control).length + 1;
        slots.push({
          id: `slot_${idx++}`,
          category: "WeaponGun",
          control,
          label: `${prefix} #${wIdx}`,
          port: n.port,
          size,
          editable: nodeEditable,
          portTags: mergedPortTags,
          reqTags: nodeReqTags,
          compatTypes: nodeCompatTypes,
          stockItem,
          item: stockItem,
          removed: false
        });
      } else if (tp.startsWith("MissileLauncher")) {
        const clsLower = String(n.class || "").toLowerCase();
        const isBespoke = !nodeEditable || clsLower.includes("custom") || clsLower.includes("_orig_") || clsLower.includes("_mrai_") || clsLower.includes("bespoke");
        const childMissiles = childrenArr.filter((c) => String(c.type || "").startsWith("Missile."));
        const firstChild = childMissiles[0] || null;
        const firstM = firstChild ? itemMaps.byClass.get(firstChild.class) || null : null;
        const mSize = firstChild ? Number(firstChild.maxSize || firstM?.size || 1) : Math.max(1, size - 1);
        const missileEditable = nodeEditableChildren && (firstChild ? firstChild.editable !== false : true);
        const mIdx = slots.filter((s) => s.category === "MissileLauncher").length + 1;
        slots.push({
          id: `slot_${idx++}`,
          category: "MissileLauncher",
          label: `飛彈架 #${mIdx}`,
          port: n.port,
          size,
          editable: !isBespoke,
          bespoke: isBespoke,
          portTags: mergedPortTags,
          reqTags: nodeReqTags,
          compatTypes: nodeCompatTypes,
          missileEditable,
          missilePortTags: [...new Set([...mergedPortTags, ...toArr(firstChild?.portTags)])],
          missileReqTags: toArr(firstChild?.reqTags),
          missileCompatTypes: toArr(firstChild?.compatTypes),
          stockItem,
          item: stockItem,
          missileCount: childMissiles.length || 1,
          missileSize: mSize,
          stockMissile: firstM,
          missileItem: firstM,
          removed: false
        });
      } else if (tp.startsWith("Shield.")) {
        slots.push({
          id: `slot_${idx++}`,
          category: "Shield",
          label: `護盾 #${slots.filter((s) => s.category === "Shield").length + 1}`,
          port: n.port,
          size,
          editable: nodeEditable,
          portTags: mergedPortTags,
          reqTags: nodeReqTags,
          compatTypes: nodeCompatTypes,
          stockItem,
          item: stockItem,
          removed: false
        });
      } else if (tp.startsWith("PowerPlant.")) {
        slots.push({
          id: `slot_${idx++}`,
          category: "PowerPlant",
          label: `發電廠 #${slots.filter((s) => s.category === "PowerPlant").length + 1}`,
          port: n.port,
          size,
          editable: nodeEditable,
          portTags: mergedPortTags,
          reqTags: nodeReqTags,
          compatTypes: nodeCompatTypes,
          stockItem,
          item: stockItem,
          removed: false
        });
      } else if (tp.startsWith("Cooler.")) {
        slots.push({
          id: `slot_${idx++}`,
          category: "Cooler",
          label: `冷卻器 #${slots.filter((s) => s.category === "Cooler").length + 1}`,
          port: n.port,
          size,
          editable: nodeEditable,
          portTags: mergedPortTags,
          reqTags: nodeReqTags,
          compatTypes: nodeCompatTypes,
          stockItem,
          item: stockItem,
          removed: false
        });
      } else if (tp.startsWith("QuantumDrive.")) {
        slots.push({
          id: `slot_${idx++}`,
          category: "QuantumDrive",
          label: "躍遷引擎",
          port: n.port,
          size,
          editable: nodeEditable,
          portTags: mergedPortTags,
          reqTags: nodeReqTags,
          compatTypes: nodeCompatTypes,
          stockItem,
          item: stockItem,
          removed: false
        });
      } else if (tp.startsWith("Radar.")) {
        slots.push({
          id: `slot_${idx++}`,
          category: "Radar",
          label: "雷達",
          port: n.port,
          size,
          editable: nodeEditable,
          portTags: mergedPortTags,
          reqTags: nodeReqTags,
          compatTypes: nodeCompatTypes,
          stockItem,
          item: stockItem,
          removed: false
        });
      } else if (childrenArr.length) {
        const nextLabel = tp.includes("BallTurret") || tp.includes("Remote") ? "砲塔" : parentLabel;
        walk(childrenArr, nextLabel, mergedPortTags, nodeEditableChildren);
      }
    }
  }

  walk(ship.loadout || []);
  return slots;
}

// Official Star Citizen bidirectional tag & subtype compatibility check
export function isItemCompatibleWithSlot(item, slot, ship, isMissile = false) {
  if (!item) return false;
  if (!slot) return true;

  const stockRef = isMissile ? slot.stockMissile : slot.stockItem;
  if (stockRef && item.className === stockRef.className) return true;

  // 1. SubType / CompatibleTypes check
  const compatTypes = toArr(isMissile ? slot.missileCompatTypes : slot.compatTypes);
  const itemType = String(item.type || "");
  const itemSub = String(item.subType || "");
  const hasRealSub = !!(itemSub && itemSub.toUpperCase() !== "UNDEFINED");
  if (compatTypes.length) {
    const allowedList = compatTypes.map((x) => String(x).toLowerCase());
    const tLow = itemType.toLowerCase();
    const matchTypeOnly = allowedList.includes(tLow);
    const matchFull = hasRealSub && allowedList.includes(`${tLow}.${itemSub.toLowerCase()}`);
    const matchBaseForUndef = !hasRealSub && allowedList.some((x) => x === tLow || x.startsWith(`${tLow}.`));
    if (!matchTypeOnly && !matchFull && !matchBaseForUndef) return false;
  } else {
    if (itemType === "Missile" && !ship?.isVehicle && itemSub === "GroundVehicleMissile") return false;
    if (itemType === "Missile" && stockRef?.subType && hasRealSub && stockRef.subType !== "UNDEFINED" && itemSub !== stockRef.subType) {
      return false;
    }
    if (itemType === "WeaponGun" && itemSub === "Rocket" && stockRef?.subType !== "Rocket") return false;
  }

  // 2. Port -> Item (every tag required by the hardpoint must be present on the item)
  const portReqTags = toArr(isMissile ? slot.missileReqTags : slot.reqTags);
  if (portReqTags.length) {
    const itemTags = toLowerSet(item.tags);
    for (const rt of portReqTags) {
      if (!itemTags.has(String(rt).toLowerCase())) return false;
    }
  }

  // 3. Item -> Ship/Port (every tag required by the item must exist on the ship or hardpoint)
  const itemReqTags = toArr(item.reqTags);
  if (itemReqTags.length) {
    const availTags = new Set([
      ...toLowerSet(ship?.portTags),
      ...toLowerSet(isMissile ? slot.missilePortTags : slot.portTags),
      ...toLowerSet(portReqTags)
    ]);
    for (const rt of itemReqTags) {
      if (!availTags.has(String(rt).toLowerCase())) return false;
    }
  }

  return true;
}

function canonicalItemScore(it, stockClassName = "") {
  let score = 0;
  if (stockClassName && it.className === stockClassName) score += 1000;
  if (it.craftable) score += 100;
  if (it.buyable) score += 50;
  const cls = String(it.className || "");
  if (!/_(left|right|l|r|a|upper|lower|cap|pirate)$/i.test(cls)) score += 20;
  score -= cls.length * 0.1;
  return score;
}

export function getCandidatesForSlot(category, size, itemMaps, allowedSources = "all", slot = null, ship = null, isMissile = false) {
  const pool = itemMaps.byType.get(category) || [];
  const filtered = pool.filter((it) => {
    if (!it.name || /PLACEHOLDER/i.test(it.name)) return false;
    if (Number(it.size) !== Number(size)) return false;
    if (category === "Radar" && (it.name === "Radar" || Number(it.pwrMax) <= 0)) return false;
    if (category === "Missile" && /-G\b/i.test(it.name || "")) return false;
    if (category === "MissileLauncher") {
      const mm = String(it.name || "").match(/MSD-(\d)/i);
      if (mm && Number(mm[1]) !== Number(size)) return false;
    }
    if (slot && !isItemCompatibleWithSlot(it, slot, ship, isMissile)) return false;
    return isItemAllowedBySource(it, allowedSources);
  });

  // Deduplicate across all component types/sizes by canonical name (preferring craftable/buyable/clean className)
  const stockCls = slot ? (isMissile ? slot.stockMissile?.className : slot.stockItem?.className) || "" : "";
  const bestByName = new Map();
  for (const it of filtered) {
    const key = String(it.name || "").trim().toLowerCase();
    const prev = bestByName.get(key);
    if (!prev || canonicalItemScore(it, stockCls) > canonicalItemScore(prev, stockCls)) {
      bestByName.set(key, it);
    }
  }
  return [...bestByName.values()];
}

export function getRackSpec(rackItem) {
  if (!rackItem) return { count: 1, mSize: 1 };
  const m = String(rackItem.name || "").match(/MSD-(\d)(\d)(\d)/i);
  if (m) return { count: Number(m[2]), mSize: Number(m[3]) };
  return { count: 1, mSize: Math.max(1, Number(rackItem.size || 2) - 1) };
}

// Auto-build a ship according to a customizable Rule object
export function autoBuildShip(ship, itemMaps, rule) {
  const slots = extractShipSlots(ship, itemMaps);
  const src = normalizeAllowedSources(rule);

  // 1. Weapons (auto-build always ignores Scatterguns while keeping them in Swap modal; avoids charge-up weapons unless preferred or no alternative)
  const isScattergun = (w) => SCATTERGUN_RE.test(w?.itemType || "") || SCATTERGUN_RE.test(w?.name || "");
  const isChargeUpGun = (w) => !!(w?.weapon?.chargeUp || /mass driver|tachyon/i.test(`${w?.itemType || ""} ${w?.name || ""}`));
  const isEnergyGun = (w) => (w?.weapon?.dmgEnergy || 0) > 0 && (w?.weapon?.dmgPhysical || 0) === 0;
  const isBallisticGun = (w) => (w?.weapon?.dmgPhysical || 0) > 0;
  const matchesWeaponTypePref = (w, pref) => {
    if (!pref || pref === "any") return true;
    const desc = `${w?.itemType || ""} ${w?.name || ""}`;
    if (pref === "charged") return isChargeUpGun(w);
    if (pref === "cannon") return /cannon/i.test(desc);
    if (pref === "rapid") return /repeater|gatling/i.test(desc);
    return true;
  };
  const typePref = rule.weaponTypePref || "any";

  const pickBestWeapon = (s, dmgKind, targetVel = 0) => {
    let cands = getCandidatesForSlot("WeaponGun", s.size, itemMaps, src, s, ship, false)
      .filter((w) => w.weapon && w.weapon.sustainedDps > 0 && !isScattergun(w));
    if (dmgKind === "energy") {
      const e = cands.filter(isEnergyGun);
      if (e.length) cands = e;
    } else if (dmgKind === "ballistic") {
      const b = cands.filter(isBallisticGun);
      if (b.length) cands = b;
    }
    if (typePref === "charged") {
      const ch = cands.filter(isChargeUpGun);
      if (ch.length) cands = ch;
    } else {
      if (typePref !== "any") {
        const byPref = cands.filter((w) => matchesWeaponTypePref(w, typePref));
        if (byPref.length) cands = byPref;
      }
      // Avoid charge-up weapons unless there is no other choice
      const nonCharge = cands.filter((w) => !isChargeUpGun(w));
      if (nonCharge.length) cands = nonCharge;
    }
    if (targetVel > 0) {
      const byVel = cands.filter((w) => Math.abs((w.weapon.speed || 0) - targetVel) <= 160);
      if (byVel.length) cands = byVel;
    }
    if (rule.preferLowEmWeapon && cands.length > 1) {
      const topDps = Math.max(...cands.map((w) => w.weapon.sustainedDps || w.weapon.burstDps || 0));
      const minDps = topDps * 0.85;
      const pool = cands.filter((w) => (w.weapon.sustainedDps || w.weapon.burstDps || 0) >= minDps);
      if (pool.length) cands = pool;
      cands.sort((a, b) =>
        (a.emMax || a.emMin || 99999) - (b.emMax || b.emMin || 99999) ||
        (b.weapon.sustainedDps || 0) - (a.weapon.sustainedDps || 0) ||
        (b.weapon.burstDps || 0) - (a.weapon.burstDps || 0)
      );
    } else {
      cands.sort((a, b) => (b.weapon.sustainedDps || 0) - (a.weapon.sustainedDps || 0) || (b.weapon.burstDps || 0) - (a.weapon.burstDps || 0));
    }
    return cands[0] || null;
  };

  // Handle non-pilot turret weapons first (PDC always stays stock)
  // If the ship has NO pilot-controlled weapons (e.g. Hammerhead, Polaris, Idris-P),
  // "remove_all" automatically falls back to "follow_main" so the ship isn't left unarmed.
  const nonPilotMode = rule.nonPilotWeaponStrategy || "remove_all";
  const isNonPilotTurret = (s) => s.control === "manned" || s.control === "remote" || s.control === "turret";
  const allEditableWpns = slots.filter((s) => s.category === "WeaponGun" && s.editable);
  const hasPilotWeapon = slots.some((s) => s.category === "WeaponGun" && s.control === "pilot");
  const effectiveNonPilotMode = (nonPilotMode === "remove_all" && !hasPilotWeapon)
    ? "follow_main"
    : nonPilotMode;
  for (const s of allEditableWpns) {
    if (s.control === "pdc") {
      s.removed = false;
      s.item = s.stockItem;
    } else if (isNonPilotTurret(s)) {
      if (effectiveNonPilotMode === "remove_all") {
        s.removed = true;
        s.item = null;
      } else {
        s.removed = false;
        s.item = s.stockItem;
      }
    } else {
      s.removed = false;
    }
  }

  const wpnSlots = allEditableWpns.filter((s) =>
    s.control === "pilot" || (isNonPilotTurret(s) && effectiveNonPilotMode === "follow_main")
  );
  if (rule.weaponStrategy !== "keep_stock" && wpnSlots.length) {
    if (rule.weaponStrategy === "all_ballistic") {
      for (const s of wpnSlots) {
        const best = pickBestWeapon(s, "ballistic");
        if (best) s.item = best;
      }
    } else {
      // Both energy_hybrid_95 and all_energy start with all-energy
      for (const s of wpnSlots) {
        const best = pickBestWeapon(s, "energy");
        if (best) s.item = best;
      }
    }

    // Optional velocity matching across weapons before hybrid check
    if (rule.matchVelocity && wpnSlots.length > 1) {
      const largest = [...wpnSlots].sort((a, b) => b.size - a.size)[0];
      const targetVel = largest?.item?.weapon?.speed || 0;
      const dmgKind = rule.weaponStrategy === "all_ballistic" ? "ballistic" : "energy";
      if (targetVel > 0) {
        for (const s of wpnSlots) {
          if (Math.abs((s.item?.weapon?.speed || 0) - targetVel) > 160) {
            const matched = pickBestWeapon(s, dmgKind, targetVel);
            if (matched) s.item = matched;
          }
        }
      }
    }

    // Hybrid rule: if energy efficiency < 95%, convert larger slots to ballistic (pairwise 兩兩一組 whenever possible)
    if (rule.weaponStrategy === "energy_hybrid_95") {
      const allWpnSlots = slots.filter((s) => s.category === "WeaponGun" && !s.removed && s.item);
      const stockMaxWpn = Number(ship.wpnPoolMax > 0 ? ship.wpnPoolMax : (ship.power?.MaxSegments?.WeaponGun || 4));
      const calcWpnEff = () => {
        const raw = allWpnSlots.reduce((a, s) => a + (Number(s.item?.pwrMax) || 0), 0);
        const cap = Math.max(stockMaxWpn, 1);
        return raw > 0 ? Math.min(1, cap / raw) : 1;
      };

      const energySlotsLeft = new Set(wpnSlots.filter((s) => isEnergyGun(s.item)));
      const anchorVel = rule.matchVelocity
        ? (wpnSlots.find((s) => isEnergyGun(s.item))?.item?.weapon?.speed || 0)
        : 0;

      let guard = 0;
      while (calcWpnEff() < 0.95 && energySlotsLeft.size > 0 && guard++ < 20) {
        // Group remaining energy slots by size descending (prefer larger weapon slots first)
        const bySize = new Map();
        for (const s of energySlotsLeft) {
          if (!bySize.has(s.size)) bySize.set(s.size, []);
          bySize.get(s.size).push(s);
        }
        const sizesDesc = [...bySize.keys()].sort((a, b) => b - a);
        let convertedAny = false;

        for (const sz of sizesDesc) {
          const group = bySize.get(sz);
          // Pick 2 slots (pair) if >= 2 exist, else 1 slot
          const batch = group.length >= 2 ? group.slice(0, 2) : group.slice(0, 1);
          const candidateBallistic = pickBestWeapon(batch[0], "ballistic", anchorVel);
          if (!candidateBallistic || !isBallisticGun(candidateBallistic)) continue;
          // Ensure swapping actually reduces power draw
          if ((Number(candidateBallistic.pwrMax) || 0) >= (Number(batch[0].item?.pwrMax) || 0)) continue;

          for (const targetSlot of batch) {
            const b = pickBestWeapon(targetSlot, "ballistic", anchorVel);
            if (b && isBallisticGun(b)) {
              targetSlot.item = b;
              energySlotsLeft.delete(targetSlot);
              convertedAny = true;
            }
          }
          if (convertedAny) break;
        }
        if (!convertedAny) break;
      }
    }
  }

  // 2. Missile Racks & Missiles
  const rackSlots = slots.filter((s) => s.category === "MissileLauncher");
  for (const s of rackSlots) {
    if (rule.largestMissileRack && s.editable) {
      const rCands = getCandidatesForSlot("MissileLauncher", s.size, itemMaps, src, s, ship, false)
        .map((r) => ({ r, spec: getRackSpec(r) }))
        .sort((a, b) => b.spec.mSize - a.spec.mSize || b.spec.count - a.spec.count);
      if (rCands[0]) {
        s.item = rCands[0].r;
        s.missileCount = rCands[0].spec.count;
        s.missileSize = rCands[0].spec.mSize;
      }
    }
    if (s.missileEditable === false) continue;
    const mSize = s.missileSize || 1;
    let mCands = getCandidatesForSlot("Missile", mSize, itemMaps, src, s, ship, true).filter((m) => m.missile && m.missile.damage > 0);
    if (rule.emMissilesS1S3 && mSize >= 1 && mSize <= 3) {
      const em = mCands.filter((m) => /electro/i.test(m.missile.signal || ""));
      if (em.length) mCands = em;
    }
    // Prefer fast-locking high-damage EM (e.g., TaskForce I for S1, Dominator II for S2)
    mCands.sort((a, b) => {
      const scoreA = (a.missile.damage || 0) / (1 + (a.missile.lockTime || 0.5) * 0.35);
      const scoreB = (b.missile.damage || 0) / (1 + (b.missile.lockTime || 0.5) * 0.35);
      return scoreB - scoreA;
    });
    if (mCands[0]) s.missileItem = mCands[0];
  }

  // 3. Shields (SC 4.x cap: only first 2 shields draw power / emit EM / regen; shields #3+ only add HP pool)
  const shdSlots = slots.filter((s) => s.category === "Shield" && s.editable);
  if (rule.shieldStrategy !== "keep_stock" && shdSlots.length) {
    shdSlots.forEach((s, idx) => {
      let cands = getCandidatesForSlot("Shield", s.size, itemMaps, src, s, ship, false).filter((x) => x.shield && x.shield.hp > 0);
      if (rule.shieldStrategy === "stealth") {
        if (idx < 2) {
          // First 2 active shields MUST prioritize Stealth class
          const st = cands.filter((x) => x.itemClass === "Stealth");
          if (st.length) cands = st;
          cands.sort((a, b) => (a.emMax || a.emMin || 9999) - (b.emMax || b.emMin || 9999) || (b.shield.hp || 0) - (a.shield.hp || 0) || (b.shield.regen || 0) - (a.shield.regen || 0));
        } else {
          // 3rd+ shields only add HP pool (0 power, 0 EM, 0 regen) -> pick highest Shield HP
          cands.sort((a, b) => (b.shield.hp || 0) - (a.shield.hp || 0) || (a.minPrice || 0) - (b.minPrice || 0));
        }
      } else if (rule.shieldStrategy === "max_hp" || idx >= 2) {
        cands.sort((a, b) => (b.shield.hp || 0) - (a.shield.hp || 0) || (b.shield.regen || 0) - (a.shield.regen || 0));
      } else {
        // high_hp_eff: prefer high HP + regen with lower power pips
        cands.sort((a, b) => {
          const sa = (a.shield.hp || 0) + (a.shield.regen || 0) * 1.5 - (a.pwrMax || 0) * 450;
          const sb = (b.shield.hp || 0) + (b.shield.regen || 0) * 1.5 - (b.pwrMax || 0) * 450;
          return sb - sa;
        });
      }
      if (cands[0]) s.item = cands[0];
    });
  }

  // 4. Quantum Drive
  const qdSlots = slots.filter((s) => s.category === "QuantumDrive" && s.editable);
  const qtStrat = rule.qtStrategy === "stealth" ? "range_stealth" : (rule.qtStrategy || "balanced");
  if (qtStrat !== "keep_stock" && qdSlots.length) {
    for (const s of qdSlots) {
      let cands;
      if (qtStrat === "military") {
        // Ignore allowedSources for Military strategy; pick best Military QD for this size
        const allQds = getCandidatesForSlot("QuantumDrive", s.size, itemMaps, "all", s, ship, false);
        const mil = allQds.filter((x) => x.itemClass === "Military");
        if (mil.length) {
          cands = mil.sort((a, b) =>
            (a.grade || 9) - (b.grade || 9) ||
            (a.quantum?.spool || 99) - (b.quantum?.spool || 99) ||
            (b.quantum?.speed || 0) - (a.quantum?.speed || 0)
          );
        } else {
          cands = getCandidatesForSlot("QuantumDrive", s.size, itemMaps, src, s, ship, false)
            .sort((a, b) => (a.quantum?.spool || 99) - (b.quantum?.spool || 99) || (b.quantum?.speed || 0) - (a.quantum?.speed || 0));
        }
      } else {
        cands = getCandidatesForSlot("QuantumDrive", s.size, itemMaps, src, s, ship, false);
        if (qtStrat === "range_stealth") {
          cands.sort((a, b) =>
            (a.quantum?.fuelCons || 9999) - (b.quantum?.fuelCons || 9999) ||
            (a.itemClass === "Stealth" ? 0 : 1) - (b.itemClass === "Stealth" ? 0 : 1) ||
            (a.emMax || 0) - (b.emMax || 0) ||
            (b.quantum?.speed || 0) - (a.quantum?.speed || 0)
          );
        } else if (qtStrat === "fastest") {
          cands.sort((a, b) =>
            (b.quantum?.speed || 0) - (a.quantum?.speed || 0) ||
            (a.quantum?.spool || 99) - (b.quantum?.spool || 99) ||
            (a.quantum?.fuelCons || 9999) - (b.quantum?.fuelCons || 9999)
          );
        } else {
          // balanced: Civilian Grade A (Atlas / Hemera / Erebos) first, otherwise highest Efficiency (Speed / Consumption)
          cands.sort((a, b) => {
            const civA = (a.itemClass === "Civilian" && a.grade === 1) ? 1 : 0;
            const civB = (b.itemClass === "Civilian" && b.grade === 1) ? 1 : 0;
            if (civB !== civA) return civB - civA;
            const effA = computeQdMetrics(a, ship).efficiency;
            const effB = computeQdMetrics(b, ship).efficiency;
            if (Math.abs(effB - effA) > 0.05) return effB - effA;
            return (b.quantum?.speed || 0) - (a.quantum?.speed || 0) || (a.quantum?.spool || 99) - (b.quantum?.spool || 99);
          });
        }
      }
      if (cands[0]) s.item = cands[0];
    }
  }

  // 5. Coolers (Stealth EM OR Min-Power-Pip optimizer comparing 1-cooler vs all-coolers)
  const coolSlots = slots.filter((s) => s.category === "Cooler" && s.editable);
  const optimizeCoolersMinPips = () => {
    if (!coolSlots.length) return;
    const ref = coolSlots[0];
    const allowedCands = getCandidatesForSlot("Cooler", ref.size, itemMaps, src, ref, ship, false);
    const poolMap = new Map();
    for (const c of allowedCands) poolMap.set(c.className, c);
    for (const s of coolSlots) {
      if (s.stockItem && !poolMap.has(s.stockItem.className)) poolMap.set(s.stockItem.className, s.stockItem);
    }
    const candList = [...poolMap.values()];
    if (!candList.length) return;

    const countsToTry = (rule.removeRedundantCooler && coolSlots.length >= 2)
      ? [1, coolSlots.length]
      : [coolSlots.length];

    let bestChoice = null;
    for (const count of countsToTry) {
      for (const cand of candList) {
        const isStock = coolSlots.slice(0, count).every((s) => s.stockItem && s.stockItem.className === cand.className);
        for (let i = 0; i < coolSlots.length; i++) {
          coolSlots[i].item = cand;
          coolSlots[i].removed = i >= count;
        }
        const sim = simulatePower(ship, slots, itemMaps, rule, "scm");
        const rec = {
          cand,
          count,
          isStock,
          ok: sim.coolingPct >= 100,
          coolPips: sim.pips.cooling || 99,
          coolPct: sim.coolingPct || 0,
          emMin: cand.emMin || 0,
          price: isStock ? 0 : (cand.minPrice || 0) * count
        };
        const better = !bestChoice ||
          (rec.ok && !bestChoice.ok) ||
          (rec.ok === bestChoice.ok && (
            rec.ok
              ? (rec.coolPips < bestChoice.coolPips ||
                 (rec.coolPips === bestChoice.coolPips && rec.count < bestChoice.count) ||
                 (rec.coolPips === bestChoice.coolPips && rec.count === bestChoice.count && rule.keepStockCooler && rec.isStock && !bestChoice.isStock) ||
                 (rec.coolPips === bestChoice.coolPips && rec.count === bestChoice.count && (!rule.keepStockCooler || rec.isStock === bestChoice.isStock) && (rec.emMin < bestChoice.emMin || (rec.emMin === bestChoice.emMin && rec.price < bestChoice.price))))
              : (rec.coolPct > bestChoice.coolPct || (rec.coolPct === bestChoice.coolPct && rec.coolPips < bestChoice.coolPips))
          ));
        if (better) bestChoice = rec;
      }
    }
    if (bestChoice) {
      for (let i = 0; i < coolSlots.length; i++) {
        coolSlots[i].item = bestChoice.cand;
        coolSlots[i].removed = i >= bestChoice.count;
      }
    }
  };

  if (coolSlots.length) {
    if (rule.stealthDualMode) {
      for (const s of coolSlots) {
        let cands = getCandidatesForSlot("Cooler", s.size, itemMaps, src, s, ship, false);
        cands.sort((a, b) => (a.emMin || 9999) - (b.emMin || 9999) || (a.pwrMax || 9) - (b.pwrMax || 9) || (b.coolGen || 0) - (a.coolGen || 0) || (a.minPrice || 0) - (b.minPrice || 0));
        if (cands[0] && s.stockItem && s.stockItem.emMin <= cands[0].emMin && s.stockItem.pwrMax <= cands[0].pwrMax && s.stockItem.coolGen >= cands[0].coolGen) {
          s.item = s.stockItem;
        } else if (cands[0]) {
          s.item = cands[0];
        }
      }
      if (rule.removeRedundantCooler && coolSlots.length >= 2) {
        const sortedC = [...coolSlots].sort((a, b) => (b.item?.coolGen || 0) - (a.item?.coolGen || 0));
        for (let i = 1; i < sortedC.length; i++) sortedC[i].removed = true;
        const simTest = simulatePower(ship, slots, itemMaps, rule, "scm");
        if (simTest.coolingPct < 90) {
          for (let i = 1; i < sortedC.length; i++) sortedC[i].removed = false;
        }
      }
    } else {
      optimizeCoolersMinPips();
    }
  }

  // 6. Radar (initial pass before PP sizing; re-optimized at Step 8 after PP & Coolers are finalized)
  const radarSlots = slots.filter((s) => s.category === "Radar" && s.editable);
  if (radarSlots.length && rule.radarStrategy !== "keep_stock") {
    for (const s of radarSlots) {
      const cands = getCandidatesForSlot("Radar", s.size, itemMaps, src, s, ship, false);
      if (!cands.length) continue;
      if (rule.radarStrategy === "lowest_em") {
        cands.sort((a, b) => (Math.ceil(a.pwrMin || 1) - Math.ceil(b.pwrMin || 1)) || (a.emMin || 9999) - (b.emMin || 9999) || (b.radar?.AimAssist?.DistanceMaxAssignment || 0) - (a.radar?.AimAssist?.DistanceMaxAssignment || 0));
        if (cands[0]) s.item = cands[0];
      } else {
        const bestR = findBestRadarForSlot(ship, slots, s, itemMaps, rule, src);
        if (bestR?.item) s.item = bestR.item;
      }
    }
  }

  // 7. Power Plants (Stealth lowest-EM OR Sufficient-First)
  const ppSlots = slots.filter((s) => s.category === "PowerPlant" && s.editable);
  if (ppSlots.length) {
    if (rule.stealthDualMode) {
      for (const s of ppSlots) {
        const cands = getCandidatesForSlot("PowerPlant", s.size, itemMaps, src, s, ship, false)
          .sort((a, b) => (a.emMax || 99999) - (b.emMax || 99999) || (b.pwrGen || 0) - (a.pwrGen || 0) || (a.minPrice || 0) - (b.minPrice || 0));
        // Keep stock if stock is Stealth Grade A (e.g. Eclipse on Prowler Utility!) and better/equal
        if (s.stockItem && s.stockItem.itemClass === "Stealth" && (s.stockItem.grade || 9) <= (cands[0]?.grade || 9)) {
          s.item = s.stockItem;
        } else if (cands[0]) {
          s.item = cands[0];
        }
      }
    } else if (!rule.keepStockPP) {
      for (const s of ppSlots) {
        const cands = getCandidatesForSlot("PowerPlant", s.size, itemMaps, src, s, ship, false)
          .sort((a, b) => (b.pwrGen || 0) - (a.pwrGen || 0) || (a.minPrice || 0) - (b.minPrice || 0));
        if (cands[0] && (cands[0].pwrGen || 0) > (s.stockItem?.pwrGen || 0)) s.item = cands[0];
      }
    } else {
      // Keep stock if sufficient; upgrade ONLY if core deficit > 0
      const sim = simulatePower(ship, slots, itemMaps, rule, "scm");
      if (sim.coreDeficit > 0) {
        for (const s of ppSlots) {
          const cands = getCandidatesForSlot("PowerPlant", s.size, itemMaps, src, s, ship, false)
            .filter((x) => (x.pwrGen || 0) > (s.stockItem?.pwrGen || 0))
            .sort((a, b) => (a.pwrGen || 0) - (b.pwrGen || 0) || (a.minPrice || 0) - (b.minPrice || 0));
          if (cands[0]) s.item = cands[0];
        }
      }
    }
  }

  // 7.5 Final pass: re-optimize Coolers under finalized Power Plant coolant demand (non-stealth)
  if (coolSlots.length && !rule.stealthDualMode) {
    optimizeCoolersMinPips();
  }

  // 8. Final pass: re-optimize Radar under finalized Power Plant & Cooler remaining pips
  if (radarSlots.length && rule.radarStrategy !== "keep_stock" && rule.radarStrategy !== "lowest_em") {
    for (const s of radarSlots) {
      const bestR = findBestRadarForSlot(ship, slots, s, itemMaps, rule, src);
      if (bestR?.item) s.item = bestR.item;
    }
  }

  return slots;
}

// Find the Radar that achieves the highest ACTUAL Aim-Assist WITHOUT stealing power from higher-priority systems
export function findBestRadarForSlot(ship, slots, radarSlot, itemMaps, rule, allowedSources = null) {
  if (!ship || !radarSlot || !radarSlot.editable) return null;
  const src = allowedSources || rule?.allowedSources || ["shop"];
  const cands = getCandidatesForSlot("Radar", radarSlot.size, itemMaps, src, radarSlot, ship, false);
  if (!cands.length) return null;

  // Determine which systems have higher priority than radar in SCM
  let prioOrder = Array.isArray(rule?.powerPriority) && rule.powerPriority.length === 5
    ? [...rule.powerPriority]
    : ["shields", "weapons", "cooling", "engines", "radar"];
  if (rule?.largeShipEngineLowest !== false && Number(ship?.size || 0) >= 5) {
    prioOrder = [...prioOrder.filter((k) => k !== "engines"), "engines"];
  }
  const radarIdx = prioOrder.indexOf("radar");
  const higherPrio = radarIdx > 0 ? prioOrder.slice(0, radarIdx) : [];

  const origItem = radarSlot.item;
  const origRemoved = radarSlot.removed;

  // Evaluate all candidates first to know the maximum achievable higher-priority power (no-steal baseline)
  const evals = [];
  for (const cand of cands) {
    radarSlot.item = cand;
    radarSlot.removed = false;
    const sim = simulatePower(ship, slots, itemMaps, rule, "scm");
    const higherPips = higherPrio.reduce((a, k) => a + (Number(sim.pips[k]) || 0), 0);
    const coolOk = (sim.coolingPct || 0) >= 100 ? 1 : 0;
    evals.push({
      item: cand,
      aim: sim.aimAssist || 0,
      deficit: sim.coreDeficit || 0,
      coolOk,
      higherPips,
      rPips: sim.pips.radar || 0,
      emMin: cand.emMin || 0,
      price: cand.minPrice || 0
    });
  }

  radarSlot.item = origItem;
  radarSlot.removed = origRemoved;

  // Best candidate: 1) lowest coreDeficit, 2) cooling >= 100%, 3) NEVER steal pips from higher-priority systems,
  // 4) highest actual Aim-Assist, 5) fewest radar pips, 6) lowest EM, 7) cheapest price
  evals.sort((a, b) =>
    (a.deficit - b.deficit) ||
    (b.coolOk - a.coolOk) ||
    (b.higherPips - a.higherPips) ||
    (b.aim - a.aim) ||
    (a.rPips - b.rPips) ||
    (a.emMin - b.emMin) ||
    (a.price - b.price)
  );
  return evals[0] || null;
}

// Optimize ALL editable Cooler slots together (1..N active coolers) to meet >= 100% cooling with the LEAST cooling pips
export function findBestCoolerForSlot(ship, slots, targetSlots, itemMaps, rule, allowedSources = null) {
  const allCoolers = slots.filter((s) => s.category === "Cooler" && s.editable);
  const list = allCoolers.length ? allCoolers : (Array.isArray(targetSlots) ? targetSlots : [targetSlots]);
  const ref = list[0];
  if (!ship || !ref || !ref.editable) return null;
  const src = allowedSources || rule?.allowedSources || ["shop"];
  const allowedCands = getCandidatesForSlot("Cooler", ref.size, itemMaps, src, ref, ship, false);
  const poolMap = new Map();
  for (const c of allowedCands) poolMap.set(c.className, c);
  for (const s of list) {
    if (s.stockItem && !poolMap.has(s.stockItem.className)) poolMap.set(s.stockItem.className, s.stockItem);
  }
  const cands = [...poolMap.values()];
  if (!cands.length) return null;

  const origState = list.map((s) => ({ s, item: s.item, removed: s.removed }));
  const countsToTry = [];
  for (let c = 1; c <= list.length; c++) countsToTry.push(c);

  let best = null;
  for (const count of countsToTry) {
    for (const cand of cands) {
      const isStock = list.slice(0, count).every((s) => s.stockItem && s.stockItem.className === cand.className) ? 1 : 0;
      for (let i = 0; i < list.length; i++) {
        list[i].item = cand;
        list[i].removed = i >= count;
      }
      const sim = simulatePower(ship, slots, itemMaps, rule, "scm");
      const meets = sim.coolingPct >= 100 ? 1 : 0;
      const rec = {
        item: cand,
        count,
        slots: list,
        meets,
        coolPct: sim.coolingPct || 0,
        coolLoadPct: sim.coolingLoadPct,
        coolPips: sim.pips.cooling || 0,
        em: sim.estEm || 0,
        coolGen: Number(cand.coolGen) || 0,
        isStock,
        price: isStock ? 0 : (cand.minPrice || 0) * count
      };
      if (!best) {
        best = rec;
      } else {
        const cmp =
          (rec.meets - best.meets) ||
          (rec.meets ? (best.coolPips - rec.coolPips) : (rec.coolPct - best.coolPct)) ||
          (best.count - rec.count) ||
          (rule?.keepStockCooler ? (rec.isStock - best.isStock) : 0) ||
          (best.em - rec.em) ||
          (rec.coolGen - best.coolGen) ||
          (best.price - rec.price);
        if (cmp > 0) best = rec;
      }
    }
  }
  for (const o of origState) {
    o.s.item = o.item;
    o.s.removed = o.removed;
  }
  return best;
}
