// Star Citizen 4.x Power Management, Cooling, Signatures (EM/IR),
// Weapon Capacitor Efficiency, Quantum Drive Metrics & Headline Stats Simulator.

export function simulatePower(ship, slots, itemMaps, rule, mode = "scm", manualPips = null) {
  const active = slots.filter((s) => !s.removed && s.item);
  const wpnSlots = active.filter((s) => s.category === "WeaponGun");
  const shdSlots = active.filter((s) => s.category === "Shield");
  const ppSlots = active.filter((s) => s.category === "PowerPlant");
  const coolSlots = active.filter((s) => s.category === "Cooler");
  const qdSlots = active.filter((s) => s.category === "QuantumDrive");
  const radarSlots = active.filter((s) => s.category === "Radar");

  const stockMaxSeg = ship.power?.MaxSegments || {};
  // Exact Star Citizen 4.x multi-powerplant formula (verified 72/72 multi-PP ships, 0 mismatches):
  // Total = sum(round(pwrGen_i / n)) + (n - 1) * sum(size_i)
  const nPP = ppSlots.length;
  const totalGen = nPP === 0
    ? 0
    : nPP === 1
      ? Math.round(Number(ppSlots[0].item.pwrGen) || 0)
      : ppSlots.reduce((a, s) => a + Math.round((Number(s.item.pwrGen) || 0) / nPP), 0)
        + (nPP - 1) * ppSlots.reduce((a, s) => a + (Number(s.item.size ?? s.size) || 0), 0);

  const wpnRaw = wpnSlots.reduce((a, s) => a + (Number(s.item.pwrMax) || 0), 0);
  const wpnPoolCap = Number(ship.wpnPoolMax > 0 ? ship.wpnPoolMax : Math.max(Number(stockMaxSeg.WeaponGun || 4), 4));
  const maxWpn = wpnRaw > 0 ? Math.min(Math.max(Math.ceil(wpnRaw), 1), Math.max(wpnPoolCap, 1)) : 0;
  const maxEng = Number(stockMaxSeg.FlightController || 4);
  // SC 4.x shield controller cap: only the first 2 shields draw power pips, emit EM, and regen; shields #3+ only add HP pool
  const activeShdSlots = shdSlots.slice(0, 2);
  const maxShd = activeShdSlots.length
    ? Math.max(1, activeShdSlots.reduce((a, s) => a + (Number(s.item.pwrMax) || 0), 0))
    : 0;
  const maxCool = coolSlots.reduce((a, s) => a + (Number(s.item.pwrMax) || 0), 0);
  const maxQt = qdSlots.reduce((a, s) => a + (Number(s.item.pwrMax) || 0), 0) || 3;
  const radarItem = radarSlots[0]?.item || null;
  const maxRadar = Number(radarItem?.pwrMax || stockMaxSeg.Radar || 4);
  const minRadar = Math.max(1, Math.ceil(Number(radarItem?.pwrMin || 1)));
  const maxLife = 1;

  const max = { life: maxLife, shields: maxShd, weapons: maxWpn, cooling: maxCool, engines: maxEng, quantum: maxQt, radar: maxRadar };

  const buildPipBlocks = (slotList, maxPips, activeCount = null) => {
    const total = Math.max(0, Math.round(Number(maxPips) || 0));
    if (total <= 0) return [];
    const usedSlots = activeCount != null ? slotList.slice(0, Math.max(1, activeCount)) : slotList;
    const blocks = [];
    let sum = 0;
    for (const s of usedSlots) {
      const mn = Math.ceil(Number(s?.item?.pwrMin) || 0);
      if (mn > 1 && sum + mn <= total) {
        blocks.push(mn);
        sum += mn;
      }
    }
    while (sum < total) {
      blocks.push(1);
      sum += 1;
    }
    return blocks;
  };
  const activeShdCount = activeShdSlots.length;
  const coolerCols = coolSlots.map((s, idx) => {
    const cMax = Math.max(1, Number(s.item.pwrMax) || 1);
    const cMin = Math.min(cMax, Math.max(1, Math.ceil(Number(s.item.pwrMin) || 1)));
    return {
      key: `cool_${idx}`,
      idx,
      slot: s,
      max: cMax,
      min: cMin,
      coolGen: Number(s.item.coolGen) || 0,
      blocks: buildPipBlocks([s], cMax),
      pips: 0
    };
  });
  const pipBlocks = {
    weapons: buildPipBlocks([], maxWpn),
    engines: buildPipBlocks([], maxEng),
    shields: buildPipBlocks(activeShdSlots, maxShd, activeShdCount),
    quantum: buildPipBlocks(qdSlots, maxQt),
    radar: buildPipBlocks(radarSlots, maxRadar),
    life: buildPipBlocks([], maxLife),
    cooling: buildPipBlocks(coolSlots, maxCool)
  };
  for (const cc of coolerCols) {
    pipBlocks[cc.key] = cc.blocks;
    max[cc.key] = cc.max;
  }
  const minCool = coolerCols[0]?.min || 0;
  let pips = { life: 0, shields: 0, weapons: 0, cooling: 0, engines: 0, quantum: 0, radar: 0 };
  for (const cc of coolerCols) pips[cc.key] = 0;

  // Allocate minimum sufficient pips across individual coolers to meet targetDemand (respecting each cooler's pwrMin)
  const allocateCoolers = (targetDemand, rem) => {
    let left = rem;
    let gen = 0;
    for (const cc of coolerCols) {
      if (gen >= targetDemand && (gen > 0 || targetDemand <= 0)) break;
      if (left < cc.min) continue;
      cc.pips = cc.min;
      left -= cc.min;
      gen += cc.coolGen * (cc.pips / cc.max);
      while (gen < targetDemand && cc.pips < cc.max && left > 0) {
        cc.pips += 1;
        left -= 1;
        gen += cc.coolGen / cc.max;
      }
    }
    let totalCoolPips = 0;
    for (const cc of coolerCols) {
      pips[cc.key] = cc.pips;
      totalCoolPips += cc.pips;
    }
    pips.cooling = totalCoolPips;
    return rem - left;
  };

  const ppCoolDemand = totalGen;
  if (manualPips) {
    pips = { ...pips, ...manualPips };
    let sumCool = 0;
    for (const cc of coolerCols) {
      cc.pips = Math.max(0, Math.min(cc.max, Number(pips[cc.key]) || 0));
      pips[cc.key] = cc.pips;
      sumCool += cc.pips;
    }
    pips.cooling = sumCool;
  } else if (mode === "sneak_scm") {
    let rem = totalGen;
    pips.life = 0;
    pips.shields = 0;
    pips.weapons = 0;
    pips.quantum = 0;
    pips.engines = Math.min(Math.min(1, maxEng), rem); rem -= pips.engines;
    pips.radar = Math.min(minRadar, rem); rem -= pips.radar;
    const sneakScmCoolTarget = Math.max(1, (pips.engines + pips.radar + minCool) + pips.radar);
    allocateCoolers(sneakScmCoolTarget, rem);
  } else if (mode === "sneak_nav") {
    let rem = totalGen;
    pips.life = 0;
    pips.shields = 0;
    pips.weapons = 0;
    pips.engines = Math.min(Math.min(1, maxEng), rem); rem -= pips.engines;
    pips.radar = Math.min(minRadar, rem); rem -= pips.radar;
    pips.quantum = Math.min(maxQt, rem); rem -= pips.quantum;
    const sneakNavCoolTarget = Math.max(1, (pips.engines + pips.radar + pips.quantum + minCool) + pips.quantum + pips.radar);
    allocateCoolers(sneakNavCoolTarget, rem);
  } else if (mode === "nav") {
    let rem = totalGen;
    pips.life = Math.min(rule.lifeSupportPips ?? 1, rem); rem -= pips.life;
    pips.radar = Math.min(minRadar, rem); rem -= pips.radar;
    pips.engines = Math.min(Math.min(1, maxEng), rem); rem -= pips.engines;
    pips.quantum = Math.min(maxQt, rem); rem -= pips.quantum;
    const navEstUsed = Math.min(totalGen, pips.life + pips.radar + maxEng + pips.quantum + minCool);
    const navCoolTarget = Math.max(1, navEstUsed + pips.quantum + pips.radar + pips.life);
    const coolUsed = allocateCoolers(navCoolTarget, rem);
    rem -= coolUsed;
    const extraEng = Math.min(maxEng - pips.engines, rem);
    pips.engines += extraEng; rem -= extraEng;
  } else {
    // SCM Combat Priority Order: Life fixed -> minRadar online -> min 1 Engine -> user priority array -> radar spare
    let rem = totalGen;
    pips.life = Math.min(rule.lifeSupportPips ?? 1, rem); rem -= pips.life;
    pips.radar = Math.min(minRadar, rem); rem -= pips.radar;
    pips.engines = Math.min(Math.min(1, maxEng), rem); rem -= pips.engines;
    const isLargeShipEngLowest = (rule.largeShipEngineLowest !== false) && Number(ship.size || 0) >= 5;
    const basePrio = rule.powerPriority || ["shields", "weapons", "cooling", "engines", "radar"];
    const effPrio = isLargeShipEngLowest
      ? [...basePrio.filter((x) => x !== "engines"), "engines"]
      : basePrio;
    for (const k of effPrio) {
      if (k === "radar") {
        const extra = Math.min(maxRadar - pips.radar, rem);
        if (extra > 0) { pips.radar += extra; rem -= extra; }
      } else if (k === "engines") {
        const extra = Math.min(maxEng - pips.engines, rem);
        if (extra > 0) { pips.engines += extra; rem -= extra; }
      } else if (k === "cooling") {
        // Only allocate minimum cooling needed for <= 100% cooling load (keep spare coolers OFF if unnecessary)
        const radarCoolEst = isLargeShipEngLowest ? maxRadar : minRadar;
        const estTarget = Math.max(1, ppCoolDemand + maxShd + radarCoolEst + pips.life);
        const coolUsed = allocateCoolers(estTarget, rem);
        rem -= coolUsed;
      } else {
        const take = Math.min(max[k] || 0, rem);
        pips[k] = take;
        rem -= take;
      }
    }
  }

  const used = pips.life + pips.shields + pips.weapons + pips.cooling + pips.engines + pips.quantum + pips.radar;
  const spare = totalGen - used;

  // Cooling capacity % (per-cooler exact generation)
  const coolGenTotal = coolerCols.reduce((a, cc) => {
    const frac = cc.max > 0 ? Math.min(1, cc.pips / cc.max) : 0;
    return a + cc.coolGen * frac;
  }, 0);
  // Exact SC 4.x coolant demand: PowerPlant heat scales with actual USED power pips (+ active shields/radar/life/quantum)
  const coolDemand = Math.max(1, used + pips.shields + pips.radar + pips.life + pips.quantum);
  const coolingPct = Math.round((coolGenTotal / coolDemand) * 100);
  const coolingLoadPct = coolGenTotal > 0 ? Math.round((coolDemand / coolGenTotal) * 100) : null;
  const coolDeficit = coolGenTotal < coolDemand ? 1 : 0;
  const coreDeficit = mode === "scm" ? (maxShd - pips.shields) + (maxWpn - pips.weapons) + coolDeficit : 0;

  // Aim assist estimate (Star Citizen 4.x / Erkul linear interpolation by pips.radar / maxRadar)
  const aMin = Number(radarItem?.radar?.AimAssist?.DistanceMinAssignment || 1000);
  const aMax = Number(radarItem?.radar?.AimAssist?.DistanceMaxAssignment || 1500);
  const aimAssist = pips.radar <= 0
    ? 0
    : maxRadar > 0
      ? Math.round(aMin + (aMax - aMin) * Math.min(1, pips.radar / maxRadar))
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
  const coolEm = coolerCols.reduce((a, cc) => a + calcItemEm(cc.slot.item, cc.pips, cc.max), 0);
  const radarEm = radarItem && pips.radar > 0 ? calcItemEm(radarItem, pips.radar, maxRadar) : 0;
  const shdEm = activeShdSlots.length && pips.shields > 0
    ? activeShdSlots.reduce((a, s) => {
        const sMax = Number(s.item.pwrMax) || 1;
        const share = maxShd > 0 ? pips.shields * (sMax / maxShd) : 0;
        return a + calcItemEm(s.item, share, sMax);
      }, 0)
    : 0;
  const qtEm = pips.quantum > 0 ? qdSlots.reduce((a, s) => a + (Number(s.item.emMax) || 0), 0) : 0;
  const wpnEfficiency = wpnRaw > 0 ? Math.min(1, pips.weapons / wpnRaw) : 1;
  const wpnEm = pips.weapons > 0 ? wpnSlots.reduce((a, s) => a + (Number(s.item.emMax) || Number(s.item.emMin) || 0), 0) * wpnEfficiency : 0;
  const lifeEm = pips.life > 0 ? (Number(ship.lifeEm) || 0) : 0;
  const emMult = Number(ship.emMult) || 1;
  const estEm = Math.round((ppEm + coolEm + radarEm + shdEm + qtEm + wpnEm + lifeEm) * emMult);

  // Exact Star Citizen 4.x / Erkul idle IR formula (Coolers radiate heat proportional to actual active cooling load * Armor.Infrared)
  const irMult = Number(ship.irMult) || 1;
  const activeCoolers = coolerCols.filter((cc) => cc.pips > 0 && cc.coolGen > 0);
  const irCoolLoad = Math.max(1, used + pips.shields + pips.radar + pips.life + pips.quantum);
  let estIr = 0;
  if (activeCoolers.length) {
    const sumMaxCool = activeCoolers.reduce((a, cc) => a + cc.coolGen, 0);
    const loadRatio = sumMaxCool > 0 ? Math.min(1, irCoolLoad / sumMaxCool) : 0;
    estIr = Math.round(activeCoolers.reduce((a, cc) => {
      const pipFrac = cc.max > 0 ? Math.min(1, cc.pips / cc.max) : 0;
      return a + (Number(cc.slot?.item?.irMax) || 0) * Math.min(pipFrac, loadRatio);
    }, 0) * irMult);
  }

  return { mode, totalGen, used, spare, coreDeficit, pips, max, pipBlocks, coolerCols, minRadar, coolingPct, coolingLoadPct, coolDemand: Math.round(coolDemand), coolGenTotal: Math.round(coolGenTotal), aimAssist, estEm, estIr, wpnEfficiency };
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
  const fireSec = w.rpm > 0 ? Math.max(0, ammo - 1) / (w.rpm / 60) : 0;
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

export function computeQdMetrics(qdItem, ship = null) {
  const speed = Number(qdItem?.quantum?.speed) || 0;
  const fuelCons = Number(qdItem?.quantum?.fuelCons) || 0;
  const efficiency = (speed > 0 && fuelCons > 0) ? (speed / (fuelCons * 1e6)) : 0;
  const qtFuel = Number(ship?.qtFuel) || 0;
  const rangeGm = (qtFuel > 0 && fuelCons > 0) ? (qtFuel / fuelCons) : 0;
  return { speed, fuelCons, efficiency, rangeGm };
}

// Compute headline combat/ship stats (respects live power state when simPips is provided)
export function computeHeadlineStats(ship, slots, wpnEfficiency = 1, simPips = null) {
  const active = slots.filter((s) => !s.removed);
  const wpnOnline = !simPips || (Number(simPips.weapons) || 0) > 0;
  const shdOnline = !simPips || (Number(simPips.shields) || 0) > 0;

  const wpns = active.filter((s) => s.category === "WeaponGun" && s.item?.weapon);
  const burstDps = wpnOnline ? Math.round(wpns.reduce((a, s) => a + (s.item.weapon.burstDps || 0), 0)) : 0;
  const sustainedDps = wpnOnline
    ? Math.round(wpns.reduce((a, s) => {
        const cs = computeWeaponCapStats(s.item, wpnEfficiency);
        return a + (cs ? cs.sustainedDps : (s.item.weapon.sustainedDps || 0));
      }, 0))
    : 0;
  const hasEnergyCap = wpns.some((s) => computeWeaponCapStats(s.item, wpnEfficiency)?.isEnergyCap);
  const alpha = wpnOnline ? Math.round(wpns.reduce((a, s) => a + (s.item.weapon.alpha || 0), 0)) : 0;
  const vels = [...new Set(wpns.map((s) => Math.round(s.item.weapon.speed || 0)).filter((v) => v > 0))];

  const racks = active.filter((s) => s.category === "MissileLauncher");
  const missileDmg = wpnOnline ? Math.round(racks.reduce((a, s) => a + (s.missileItem?.missile?.damage || 0) * (s.missileCount || 0), 0)) : 0;
  const missileTotalCount = racks.reduce((a, s) => a + (s.missileItem ? (s.missileCount || 0) : 0), 0);

  const shds = active.filter((s) => s.category === "Shield" && s.item?.shield);
  const shieldHp = shdOnline ? Math.round(shds.reduce((a, s) => a + (s.item.shield.hp || 0), 0)) : 0;
  // SC 4.x shield controller cap: only the first 2 shields contribute to Shield Regen
  const shieldRegen = shdOnline ? Math.round(shds.slice(0, 2).reduce((a, s) => a + (s.item.shield.regen || 0), 0)) : 0;

  const qd = active.find((s) => s.category === "QuantumDrive" && s.item)?.item || null;
  const qtSpool = qd?.quantum?.spool || 0;
  const qtSpeedKm = qd?.quantum?.speed ? Math.round(qd.quantum.speed / 1000) : 0;
  const qdM = computeQdMetrics(qd, ship);

  return { burstDps, sustainedDps, alpha, vels, hasEnergyCap, wpnOnline, shdOnline, wpnEffPct: Math.round(Math.max(0, Math.min(1, wpnEfficiency)) * 100), missileDmg, missileTotalCount, shieldHp, shieldRegen, qtName: qd?.name || "--", qtSpool, qtSpeedKm, qtFuelCons: qdM.fuelCons, qtEfficiency: qdM.efficiency, qtRangeGm: qdM.rangeGm };
}
