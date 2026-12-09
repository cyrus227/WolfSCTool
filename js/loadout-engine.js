// Core Star Citizen Loadout Optimizer, Power/Cooling/EM Simulator & Minimum-Stop Router

import { isItemAllowedBySource, normalizeAllowedSources } from "./loadout-rules.js";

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
        const isTurret = !!parentLabel;
        const wIdx = slots.filter((s) => s.category === "WeaponGun" && (isTurret ? s.label.startsWith(parentLabel) : s.label.startsWith("主武器"))).length + 1;
        slots.push({
          id: `slot_${idx++}`,
          category: "WeaponGun",
          label: isTurret ? `${parentLabel}武器 #${wIdx}` : `主武器 #${wIdx}`,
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

function getRackSpec(rackItem) {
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
    cands.sort((a, b) => (b.weapon.sustainedDps || 0) - (a.weapon.sustainedDps || 0) || (b.weapon.burstDps || 0) - (a.weapon.burstDps || 0));
    return cands[0] || null;
  };

  const wpnSlots = slots.filter((s) => s.category === "WeaponGun" && s.editable);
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

  // 3. Shields
  const shdSlots = slots.filter((s) => s.category === "Shield" && s.editable);
  if (rule.shieldStrategy !== "keep_stock" && shdSlots.length) {
    for (const s of shdSlots) {
      let cands = getCandidatesForSlot("Shield", s.size, itemMaps, src, s, ship, false).filter((x) => x.shield && x.shield.hp > 0);
      if (rule.shieldStrategy === "stealth" && !rule.stealthAllowNonStealthDefense) {
        const st = cands.filter((x) => x.itemClass === "Stealth");
        if (st.length) cands = st;
      }
      if (rule.shieldStrategy === "max_hp") {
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
    }
  }

  // 4. Quantum Drive
  const qdSlots = slots.filter((s) => s.category === "QuantumDrive" && s.editable);
  if (rule.qtStrategy !== "keep_stock" && qdSlots.length) {
    for (const s of qdSlots) {
      let cands = getCandidatesForSlot("QuantumDrive", s.size, itemMaps, src, s, ship, false);
      if (rule.qtStrategy === "stealth") {
        const st = cands.filter((x) => x.itemClass === "Stealth");
        if (st.length) cands = st;
        cands.sort((a, b) => (a.grade || 9) - (b.grade || 9) || (a.emMax || 0) - (b.emMax || 0));
      } else if (rule.qtStrategy === "fastest") {
        cands.sort((a, b) => (a.grade || 9) - (b.grade || 9) || (a.quantum?.spool || 99) - (b.quantum?.spool || 99));
      } else {
        // balanced: Civilian Grade A (Atlas / Hemera) or Military A if allowed
        cands.sort((a, b) => {
          const bonusA = a.itemClass === "Civilian" && a.grade === 1 ? 100 : a.itemClass === "Military" && a.grade === 1 ? 110 : 0;
          const bonusB = b.itemClass === "Civilian" && b.grade === 1 ? 100 : b.itemClass === "Military" && b.grade === 1 ? 110 : 0;
          return bonusB - bonusA || (a.grade || 9) - (b.grade || 9) || (a.quantum?.spool || 99) - (b.quantum?.spool || 99);
        });
      }
      if (cands[0]) s.item = cands[0];
    }
  }

  // 5. Coolers (Stealth EM or Sufficient-First + Remove Redundant 2nd Cooler)
  const coolSlots = slots.filter((s) => s.category === "Cooler" && s.editable);
  if (coolSlots.length) {
    if (rule.stealthDualMode || !rule.keepStockCooler) {
      for (const s of coolSlots) {
        let cands = getCandidatesForSlot("Cooler", s.size, itemMaps, src, s, ship, false);
        if (rule.stealthDualMode) {
          cands.sort((a, b) => (a.emMin || 9999) - (b.emMin || 9999) || (a.pwrMax || 9) - (b.pwrMax || 9) || (b.coolGen || 0) - (a.coolGen || 0) || (a.minPrice || 0) - (b.minPrice || 0));
        } else {
          cands.sort((a, b) => (a.pwrMax || 9) - (b.pwrMax || 9) || (b.coolGen || 0) - (a.coolGen || 0));
        }
        // Keep stock if stock has identical emMin & coolGen & pwrMax
        if (cands[0] && s.stockItem && s.stockItem.emMin <= cands[0].emMin && s.stockItem.pwrMax <= cands[0].pwrMax && s.stockItem.coolGen >= cands[0].coolGen) {
          s.item = s.stockItem;
        } else if (cands[0]) {
          s.item = cands[0];
        }
      }
    }
    // Check removing redundant 2nd cooler
    if (rule.removeRedundantCooler && coolSlots.length >= 2) {
      const sortedC = [...coolSlots].sort((a, b) => (b.item?.coolGen || 0) - (a.item?.coolGen || 0));
      const best = sortedC[0];
      // Simulate with only best cooler
      for (let i = 1; i < sortedC.length; i++) sortedC[i].removed = true;
      const simTest = simulatePower(ship, slots, itemMaps, rule, "scm");
      if (simTest.coolingPct < 90) {
        for (let i = 1; i < sortedC.length; i++) sortedC[i].removed = false;
      }
    }
  }

  // 6. Radar
  const radarSlots = slots.filter((s) => s.category === "Radar" && s.editable);
  if (radarSlots.length && rule.radarStrategy !== "keep_stock") {
    const shipSize = Number(ship.size || 2);
    for (const s of radarSlots) {
      const cands = getCandidatesForSlot("Radar", s.size, itemMaps, src, s, ship, false);
      if (!cands.length) continue;
      if (rule.radarStrategy === "lowest_em") {
        cands.sort((a, b) => (Math.ceil(a.pwrMin || 1) - Math.ceil(b.pwrMin || 1)) || (a.emMin || 9999) - (b.emMin || 9999) || (b.radar?.AimAssist?.DistanceMaxAssignment || 0) - (a.radar?.AimAssist?.DistanceMaxAssignment || 0));
        if (cands[0]) s.item = cands[0];
      } else if (rule.radarStrategy === "max_aim" || (rule.radarApplyBelowS5Only && shipSize >= 5)) {
        cands.sort((a, b) => (b.radar?.AimAssist?.DistanceMaxAssignment || 0) - (a.radar?.AimAssist?.DistanceMaxAssignment || 0));
        if (cands[0]) s.item = cands[0];
      } else {
        // low_pip_high_aim: check if power is tight (Engines < max); if tight, pick MinPwr=1 with highest AimAssist; else lowest MaxPwr with highest AimAssist
        const prelim = simulatePower(ship, slots, itemMaps, rule, "scm");
        if (prelim.pips.engines < prelim.max.engines) {
          cands.sort((a, b) => (Math.ceil(a.pwrMin || 1) - Math.ceil(b.pwrMin || 1)) || (b.radar?.AimAssist?.DistanceMaxAssignment || 0) - (a.radar?.AimAssist?.DistanceMaxAssignment || 0) || (a.minPrice || 0) - (b.minPrice || 0));
        } else {
          cands.sort((a, b) => (a.pwrMax || 9) - (b.pwrMax || 9) || (b.radar?.AimAssist?.DistanceMaxAssignment || 0) - (a.radar?.AimAssist?.DistanceMaxAssignment || 0));
        }
        if (cands[0]) s.item = cands[0];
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

  return slots;
}

// Simulate Power Management (SCM / NAV / Sneak SCM / Sneak NAV)
export function simulatePower(ship, slots, itemMaps, rule, mode = "scm", manualPips = null) {
  const active = slots.filter((s) => !s.removed && s.item);
  const wpnSlots = active.filter((s) => s.category === "WeaponGun");
  const shdSlots = active.filter((s) => s.category === "Shield");
  const ppSlots = active.filter((s) => s.category === "PowerPlant");
  const coolSlots = active.filter((s) => s.category === "Cooler");
  const qdSlots = active.filter((s) => s.category === "QuantumDrive");
  const radarSlots = active.filter((s) => s.category === "Radar");

  const stockMaxSeg = ship.power?.MaxSegments || {};
  const stockPPs = slots.filter((s) => s.category === "PowerPlant" && s.stockItem).map((s) => s.stockItem);
  const stockPwrRaw = stockPPs.reduce((a, x) => a + (Number(x.pwrGen) || 0), 0);
  const stockShipGen = Number(ship.power?.GenerationSegments || stockPwrRaw || 16);
  const ppScale = stockPwrRaw > 0 ? stockShipGen / stockPwrRaw : 1;

  const actPwrRaw = ppSlots.reduce((a, s) => a + (Number(s.item.pwrGen) || 0), 0);
  const allStockPP = ppSlots.length === stockPPs.length && ppSlots.every((s) => s.item === s.stockItem);
  const totalGen = allStockPP ? Math.round(stockShipGen) : Math.floor(actPwrRaw * ppScale + 0.001);

  const wpnRaw = wpnSlots.reduce((a, s) => a + (Number(s.item.pwrMax) || 0), 0);
  const wpnPoolCap = Number(ship.wpnPoolMax > 0 ? ship.wpnPoolMax : Math.max(Number(stockMaxSeg.WeaponGun || 4), 4));
  const maxWpn = wpnRaw > 0 ? Math.min(Math.max(Math.ceil(wpnRaw), 1), Math.max(wpnPoolCap, 1)) : 0;
  const maxEng = Number(stockMaxSeg.FlightController || 4);
  // Respect ship shield controller active cap (e.g., Prowler Utility 4xS2 uses 2 active generators)
  const rawShdPips = shdSlots.reduce((a, s) => a + (Number(s.item.pwrMax) || 0), 0);
  const stockShdRaw = slots.filter((s) => s.category === "Shield" && s.stockItem).reduce((a, s) => a + (Number(s.stockItem.pwrMax) || 0), 0);
  const stockShdSeg = Number(stockMaxSeg.Shield || rawShdPips);
  const shdScale = stockShdRaw > 0 && stockShdSeg < stockShdRaw ? stockShdSeg / stockShdRaw : 1;
  const maxShd = Math.max(1, Math.round(rawShdPips * shdScale));
  const maxCool = coolSlots.reduce((a, s) => a + (Number(s.item.pwrMax) || 0), 0);
  const maxQt = qdSlots.reduce((a, s) => a + (Number(s.item.pwrMax) || 0), 0) || 3;
  const radarItem = radarSlots[0]?.item || null;
  const maxRadar = Number(radarItem?.pwrMax || stockMaxSeg.Radar || 4);
  const minRadar = Math.max(1, Math.ceil(Number(radarItem?.pwrMin || 1)));
  const maxLife = 1;

  const max = { life: maxLife, shields: maxShd, weapons: maxWpn, cooling: maxCool, engines: maxEng, quantum: maxQt, radar: maxRadar };
  let pips = { life: 0, shields: 0, weapons: 0, cooling: 0, engines: 0, quantum: 0, radar: 0 };

  if (manualPips) {
    pips = { ...pips, ...manualPips };
  } else if (mode === "sneak_scm") {
    pips.life = 0;
    pips.shields = 0;
    pips.weapons = 0;
    pips.quantum = 0;
    pips.engines = 1;
    pips.radar = minRadar;
    pips.cooling = Math.min(1, maxCool);
  } else if (mode === "sneak_nav") {
    pips.life = 0;
    pips.shields = 0;
    pips.weapons = 0;
    pips.engines = 1;
    pips.radar = minRadar;
    pips.quantum = Math.min(maxQt, Math.max(0, totalGen - pips.engines - pips.radar - 1));
    pips.cooling = Math.min(1, maxCool);
  } else if (mode === "nav") {
    let rem = totalGen;
    pips.life = Math.min(rule.lifeSupportPips ?? 1, rem); rem -= pips.life;
    pips.radar = Math.min(minRadar, rem); rem -= pips.radar;
    pips.quantum = Math.min(maxQt, rem); rem -= pips.quantum;
    pips.cooling = Math.min(Math.max(1, maxCool - 1), rem); rem -= pips.cooling;
    pips.engines = Math.min(maxEng, rem); rem -= pips.engines;
  } else {
    // SCM Combat Priority Order: Life fixed -> minRadar online -> user priority array -> radar spare
    let rem = totalGen;
    pips.life = Math.min(rule.lifeSupportPips ?? 1, rem); rem -= pips.life;
    pips.radar = Math.min(minRadar, rem); rem -= pips.radar;
    for (const k of rule.powerPriority || ["shields", "weapons", "cooling", "engines", "radar"]) {
      if (k === "radar") {
        const extra = Math.min(maxRadar - pips.radar, rem);
        if (extra > 0) { pips.radar += extra; rem -= extra; }
      } else {
        const take = Math.min(max[k] || 0, rem);
        pips[k] = take;
        rem -= take;
      }
    }
  }

  const used = pips.life + pips.shields + pips.weapons + pips.cooling + pips.engines + pips.quantum + pips.radar;
  const spare = totalGen - used;
  const coreDeficit = mode === "scm" ? (maxShd - pips.shields) + (maxWpn - pips.weapons) + (maxCool - pips.cooling) : 0;

  // Cooling capacity %
  const coolGenTotal = coolSlots.reduce((a, s) => {
    const frac = maxCool > 0 ? Math.min(1, pips.cooling / maxCool) : 0;
    return a + (Number(s.item.coolGen) || 0) * frac;
  }, 0);
  const coolDemand = Math.max(1, used + pips.shields + pips.radar + pips.life);
  const coolingPct = Math.round((coolGenTotal / coolDemand) * 100);

  // Aim assist estimate
  const aMin = Number(radarItem?.radar?.AimAssist?.DistanceMinAssignment || 1000);
  const aMax = Number(radarItem?.radar?.AimAssist?.DistanceMaxAssignment || 1500);
  const aimAssist = pips.radar <= 0
    ? 0
    : maxRadar > minRadar
      ? Math.round(aMin + (aMax - aMin) * ((pips.radar - minRadar) / (maxRadar - minRadar)))
      : Math.round(aMax);

  // Exact Star Citizen 4.x / Erkul idle EM formula (with ship Armor Electromagnetic multiplier)
  const calcItemEm = (it, activePips, slotMaxPips) => {
    if (!it || activePips <= 0) return 0;
    const eMin = Number(it.emMin) || 0;
    const eMax = Number(it.emMax) || eMin;
    const pMin = Number(it.pwrMin) || 1;
    const pMax = Math.max(pMin, Number(it.pwrMax) || slotMaxPips || pMin);
    if (pMax > pMin && activePips >= pMin) {
      return eMin + (eMax - eMin) * Math.min(1, (activePips - pMin) / (pMax - pMin));
    }
    if (pMin > 0 && activePips < pMin) {
      return eMin * (activePips / pMin);
    }
    return eMax;
  };

  const loadFrac = totalGen > 0 ? used / totalGen : 0;
  const ppEm = ppSlots.reduce((a, s) => {
    const eMin = Number(s.item.emMin) || 0;
    const eMax = Number(s.item.emMax) || 0;
    return a + eMin + (eMax - eMin) * loadFrac;
  }, 0);
  const coolEm = coolSlots.length && pips.cooling > 0
    ? coolSlots.reduce((a, s) => a + calcItemEm(s.item, pips.cooling / coolSlots.length, Number(s.item.pwrMax) || 1), 0)
    : 0;
  const radarEm = radarItem && pips.radar > 0 ? calcItemEm(radarItem, pips.radar, maxRadar) : 0;
  const shdEm = shdSlots.length && pips.shields > 0
    ? shdSlots.reduce((a, s) => a + calcItemEm(s.item, (pips.shields / Math.max(1, shdScale)) / shdSlots.length, Number(s.item.pwrMax) || 1), 0) * shdScale
    : 0;
  const qtEm = pips.quantum > 0 ? qdSlots.reduce((a, s) => a + (Number(s.item.emMax) || 0), 0) : 0;
  const wpnEm = pips.weapons > 0 ? wpnSlots.reduce((a, s) => a + (Number(s.item.emMin) || 0), 0) : 0;
  const lifeEm = pips.life > 0 ? (Number(ship.lifeEm) || 0) : 0;
  const emMult = Number(ship.emMult) || 1;
  const estEm = Math.round((ppEm + coolEm + radarEm + shdEm + qtEm + wpnEm + lifeEm) * emMult);

  // Energy weapon capacitor efficiency (matches Erkul: pips.weapons / sum(weapon.pwrMax))
  const wpnEfficiency = wpnRaw > 0 ? Math.min(1, pips.weapons / wpnRaw) : 1;

  return { mode, totalGen, used, spare, coreDeficit, pips, max, minRadar, coolingPct, coolGenTotal: Math.round(coolGenTotal), aimAssist, estEm, wpnEfficiency };
}

export function computeWeaponCapStats(item, wpnEfficiency = 1) {
  const w = item?.weapon;
  if (!w) return null;
  const isEnergyCap = (w.capAmmo > 0 && w.capRegen > 0) && ((w.dmgEnergy || 0) > 0 || (w.dmgDistort || 0) > 0);
  if (!isEnergyCap) {
    return {
      isEnergyCap: false,
      efficiency: 1,
      effPct: 100,
      ammo: 0,
      fireSec: 0,
      rechargeSec: 0,
      sustainedDps: w.sustainedDps || 0
    };
  }
  const eff = Math.max(0, Math.min(1, Number(wpnEfficiency) || 0));
  if (eff <= 0) {
    return { isEnergyCap: true, efficiency: 0, effPct: 0, ammo: 0, fireSec: 0, rechargeSec: 0, sustainedDps: 0 };
  }
  const ammo = Math.max(1, Math.round(w.capAmmo * eff));
  const fireSec = w.rpm > 0 ? ammo / (w.rpm / 60) : 0;
  const rechargeSec = (w.capCooldown || 0) + ammo / (w.capRegen * eff);
  const cycle = fireSec + rechargeSec;
  const sustainedDps = cycle > 0 ? (ammo * (w.alpha || 0)) / cycle : (w.sustainedDps || 0);
  return {
    isEnergyCap: true,
    efficiency: eff,
    effPct: Math.round(eff * 100),
    ammo,
    fireSec: Math.round(fireSec * 10) / 10,
    rechargeSec: Math.round(rechargeSec * 10) / 10,
    sustainedDps
  };
}

// Compute headline combat/ship stats
export function computeHeadlineStats(ship, slots, wpnEfficiency = 1) {
  const active = slots.filter((s) => !s.removed);
  const wpns = active.filter((s) => s.category === "WeaponGun" && s.item?.weapon);
  const burstDps = Math.round(wpns.reduce((a, s) => a + (s.item.weapon.burstDps || 0), 0));
  const sustainedDps = Math.round(wpns.reduce((a, s) => {
    const cs = computeWeaponCapStats(s.item, wpnEfficiency);
    return a + (cs ? cs.sustainedDps : (s.item.weapon.sustainedDps || 0));
  }, 0));
  const hasEnergyCap = wpns.some((s) => computeWeaponCapStats(s.item, wpnEfficiency)?.isEnergyCap);
  const alpha = Math.round(wpns.reduce((a, s) => a + (s.item.weapon.alpha || 0), 0));
  const vels = [...new Set(wpns.map((s) => Math.round(s.item.weapon.speed || 0)).filter((v) => v > 0))];

  const racks = active.filter((s) => s.category === "MissileLauncher");
  const missileDmg = Math.round(racks.reduce((a, s) => a + (s.missileItem?.missile?.damage || 0) * (s.missileCount || 0), 0));
  const missileTotalCount = racks.reduce((a, s) => a + (s.missileCount || 0), 0);

  const shds = active.filter((s) => s.category === "Shield" && s.item?.shield);
  const shieldHp = Math.round(shds.reduce((a, s) => a + (s.item.shield.hp || 0), 0));
  const shieldRegen = Math.round(shds.reduce((a, s) => a + (s.item.shield.regen || 0), 0));

  const qd = active.find((s) => s.category === "QuantumDrive" && s.item)?.item || null;
  const qtSpool = qd?.quantum?.spool || 0;
  const qtSpeedKm = qd?.quantum?.speed ? Math.round(qd.quantum.speed / 1000) : 0;

  return { burstDps, sustainedDps, alpha, vels, hasEnergyCap, wpnEffPct: Math.round(Math.max(0, Math.min(1, wpnEfficiency)) * 100), missileDmg, missileTotalCount, shieldHp, shieldRegen, qtName: qd?.name || "--", qtSpool, qtSpeedKm };
}

// Exact Minimum-Stop Shopping Route Set-Cover Optimizer (or Cheapest)
export function computeShoppingRoute(slots, strategy = "fewest_stops") {
  const needMap = new Map(); // itemName -> { item, qty }
  const lootList = new Map();

  function addItem(item, stockItem, qty = 1) {
    if (!item) return;
    if (stockItem && item.className === stockItem.className) return;
    if (!item.buyable || !item.shops?.length) {
      const prev = lootList.get(item.name) || { item, qty: 0 };
      prev.qty += qty;
      lootList.set(item.name, prev);
      return;
    }
    const prev = needMap.get(item.name) || { item, qty: 0 };
    prev.qty += qty;
    needMap.set(item.name, prev);
  }

  for (const s of slots) {
    if (s.removed) continue;
    if (s.category === "MissileLauncher") {
      addItem(s.item, s.stockItem, 1);
      if (s.missileItem && (!s.stockMissile || s.missileItem.className !== s.stockMissile.className || s.item !== s.stockItem)) {
        addItem(s.missileItem, null, s.missileCount || 1);
      }
    } else {
      addItem(s.item, s.stockItem, 1);
    }
  }

  const needed = [...needMap.values()];
  if (!needed.length) {
    return { hubs: [], lines: [], totalCost: 0, lootItems: [...lootList.values()] };
  }

  // Cheapest strategy: just pick min price shop per item
  if (strategy === "cheapest") {
    const lines = needed.map(({ item, qty }) => {
      const best = [...item.shops].sort((a, b) => a.price - b.price)[0];
      return { name: item.name, qty, shop: best.shop, hub: best.hub, location: best.location, unitPrice: best.price, subtotal: best.price * qty };
    });
    const hubs = [...new Set(lines.map((l) => l.hub))];
    const totalCost = lines.reduce((a, l) => a + l.subtotal, 0);
    return { hubs, lines: lines.sort((a, b) => a.hub.localeCompare(b.hub)), totalCost, lootItems: [...lootList.values()] };
  }

  // Build hub -> cheapest offer per item
  const resolved = needed.map(({ item, qty }) => {
    const offers = new Map();
    for (const sh of item.shops) {
      const h = sh.hub || sh.shop;
      if (!offers.has(h) || sh.price < offers.get(h).price) offers.set(h, sh);
    }
    return { item, qty, offers };
  });

  const allHubs = [...new Set(resolved.flatMap((r) => [...r.offers.keys()]))];

  function evalHubs(hubSet) {
    let totalCost = 0;
    const lines = [];
    for (const r of resolved) {
      let best = null;
      for (const h of hubSet) {
        const o = r.offers.get(h);
        if (o && (!best || o.price < best.price)) best = o;
      }
      if (!best) return null;
      const subtotal = best.price * r.qty;
      totalCost += subtotal;
      lines.push({ name: r.item.name, qty: r.qty, shop: best.shop, hub: best.hub, location: best.location, unitPrice: best.price, subtotal });
    }
    return { hubs: hubSet, lines, totalCost };
  }

  let bestSol = null;
  // Exact 1-hub
  for (const h1 of allHubs) {
    const ev = evalHubs([h1]);
    if (ev && (!bestSol || ev.totalCost < bestSol.totalCost)) bestSol = ev;
  }
  // Exact 2-hub
  if (!bestSol) {
    for (let i = 0; i < allHubs.length; i++) {
      for (let j = i + 1; j < allHubs.length; j++) {
        const ev = evalHubs([allHubs[i], allHubs[j]]);
        if (ev && (!bestSol || ev.totalCost < bestSol.totalCost)) bestSol = ev;
      }
    }
  }
  // Exact 3-hub
  if (!bestSol && allHubs.length <= 45) {
    for (let i = 0; i < allHubs.length; i++) {
      for (let j = i + 1; j < allHubs.length; j++) {
        for (let k = j + 1; k < allHubs.length; k++) {
          const ev = evalHubs([allHubs[i], allHubs[j], allHubs[k]]);
          if (ev && (!bestSol || ev.totalCost < bestSol.totalCost)) bestSol = ev;
        }
      }
    }
  }
  // Greedy fallback for 4+ hubs
  if (!bestSol) {
    let unc = [...resolved];
    const chosen = [];
    while (unc.length) {
      let bestH = null; let bestCnt = -1;
      for (const h of allHubs) {
        const cnt = unc.filter((u) => u.offers.has(h)).length;
        if (cnt > bestCnt) { bestCnt = cnt; bestH = h; }
      }
      chosen.push(bestH);
      unc = unc.filter((u) => !u.offers.has(bestH));
    }
    bestSol = evalHubs(chosen);
  }

  bestSol.lines.sort((a, b) => a.hub.localeCompare(b.hub) || a.shop.localeCompare(b.shop));
  return { ...bestSol, lootItems: [...lootList.values()] };
}
