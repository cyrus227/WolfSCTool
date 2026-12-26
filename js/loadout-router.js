// Exact Minimum-Stop Shopping Route Optimizer (Set-Cover with Star Citizen Geography Ranking):
// Solar Systems -> Hubs -> Planet Systems -> Stores -> Space Stations over Planet Cities -> Total Cost -> Stanton/Pyro/Nyx.

function classifyShopGeo(hub = "", location = "") {
  const h = String(hub || "").trim();
  const loc = String(location || "").trim();
  const firstSeg = (loc.split(">")[0] || "").trim();
  const combined = `${firstSeg} | ${loc} | ${h}`;

  let solar = "Stanton";
  if (/^Nyx$/i.test(firstSeg) || /\b(Delamar|Levski|People's Service Station)\b/i.test(combined)) {
    solar = "Nyx";
  } else if (/^(Pyro|PYR\d|Bloom|Monox|Terminus|Ignis|Vatra|Adir|Fairo|Fuego|Vuur)/i.test(firstSeg) || /\b(Checkmate|Orbituary|Ruin Station|Patch City|Gaslight|Starlight Service|Rod's Fuel|Rat's Nest|Endgame|Dudley & Daughters|Megumi Refueling)\b/i.test(h)) {
    solar = "Pyro";
  } else if (/^(Stanton|microTech|Hurston|Crusader|ArcCorp|Yela|Cellin|Daymar|Lyria|Wala|ARC L|CRU L|HUR L|MIC L)/i.test(firstSeg)) {
    solar = "Stanton";
  }

  // Planet / orbital system grouping (e.g., New Babbage + Port Tressler -> stanton:microtech)
  let planet = `${solar.toLowerCase()}:${(firstSeg || h).toLowerCase()}`;
  if (solar === "Stanton") {
    if (/microTech|New Babbage|Port Tressler/i.test(combined) && !/MIC[\s-]L\d/i.test(combined)) planet = "stanton:microtech";
    else if (/Crusader|Orison|Seraphim|Yela|Grim\s*HEX|Cellin|Daymar/i.test(combined) && !/CRU[\s-]L\d/i.test(combined)) planet = "stanton:crusader";
    else if (/ArcCorp|Area18|Baijini|Lyria|Wala/i.test(combined) && !/ARC[\s-]L\d/i.test(combined)) planet = "stanton:arccorp";
    else if (/Hurston|Lorville|Everus|Arial|Aberdeen|Magda|Ita/i.test(combined) && !/HUR[\s-]L\d/i.test(combined)) planet = "stanton:hurston";
  } else if (solar === "Pyro") {
    if (/Bloom|Orbituary|Bueno Ravine/i.test(combined)) planet = "pyro:bloom";
    else if (/Monox|Jackson's Swap|Sunset Mesa/i.test(combined)) planet = "pyro:monox";
    else if (/Terminus|Ruin Station/i.test(combined)) planet = "pyro:terminus";
    else if (/Ignis|Ashland|Kabir's Post/i.test(combined)) planet = "pyro:ignis";
  } else if (solar === "Nyx") {
    if (/Delamar|Levski/i.test(combined)) planet = "nyx:delamar";
  }

  // Space station vs Planet city / surface outpost
  const isStation = /\b(Station|Harbor|Point|Port Tressler|Grim\s*HEX|Gateway|Checkmate|Orbituary|Ruin Station|Patch City|Gaslight|Rod's|Rat's Nest|Endgame|Dudley|Megumi|Levski|L[1-5])\b/i.test(h) ||
    /\b(L[1-5]|Gateway)\b/i.test(firstSeg);
  const isPlanetCity = /\b(New Babbage|Orison|Area18|Lorville)\b/i.test(h);
  const isPlanet = isPlanetCity || !isStation;

  const solarRank = solar === "Stanton" ? 0 : (solar === "Pyro" ? 1 : 2);
  return { solar, planet, isPlanet, solarRank };
}

function isBetterRoute(a, b) {
  if (!b) return true;
  if (a.solarCount !== b.solarCount) return a.solarCount < b.solarCount;
  if (a.hubCount !== b.hubCount) return a.hubCount < b.hubCount;
  if (a.planetCount !== b.planetCount) return a.planetCount < b.planetCount;
  if (a.storeCount !== b.storeCount) return a.storeCount < b.storeCount;
  if (a.planetHubCount !== b.planetHubCount) return a.planetHubCount < b.planetHubCount;
  if (a.totalCost !== b.totalCost) return a.totalCost < b.totalCost;
  return a.solarRankSum < b.solarRankSum;
}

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

  // Build hub -> all store offers per item (keeps multiple stores at same hub so we can consolidate into 1 store!)
  const hubGeo = new Map();
  const resolved = needed.map(({ item, qty }) => {
    const offersByHub = new Map();
    for (const sh of item.shops) {
      const h = sh.hub || sh.shop;
      if (!hubGeo.has(h)) hubGeo.set(h, classifyShopGeo(h, sh.location));
      if (!offersByHub.has(h)) offersByHub.set(h, []);
      offersByHub.get(h).push(sh);
    }
    return { item, qty, offersByHub };
  });

  const allHubs = [...new Set(resolved.flatMap((r) => [...r.offersByHub.keys()]))];

  function evalHubs(hubSet) {
    // Count store coverage across all needed items within hubSet to consolidate into fewest stores
    const storeCov = new Map();
    for (const r of resolved) {
      let covered = false;
      const seenStore = new Set();
      for (const h of hubSet) {
        const list = r.offersByHub.get(h);
        if (!list) continue;
        covered = true;
        for (const sh of list) {
          const stKey = `${h}|${sh.shop}`;
          if (!seenStore.has(stKey)) {
            seenStore.add(stKey);
            storeCov.set(stKey, (storeCov.get(stKey) || 0) + 1);
          }
        }
      }
      if (!covered) return null;
    }

    let totalCost = 0;
    const lines = [];
    const usedHubs = new Set();
    const usedStores = new Set();
    for (const r of resolved) {
      let best = null;
      let bestCov = -1;
      let bestIsPlanet = true;
      for (const h of hubSet) {
        const list = r.offersByHub.get(h);
        if (!list) continue;
        const g = hubGeo.get(h);
        for (const sh of list) {
          const cov = storeCov.get(`${h}|${sh.shop}`) || 0;
          const better = !best ||
            cov > bestCov ||
            (cov === bestCov && !g.isPlanet && bestIsPlanet) ||
            (cov === bestCov && g.isPlanet === bestIsPlanet && sh.price < best.price);
          if (better) {
            best = sh;
            bestCov = cov;
            bestIsPlanet = g.isPlanet;
          }
        }
      }
      if (!best) return null;
      const h = best.hub || best.shop;
      usedHubs.add(h);
      usedStores.add(`${h}|${best.shop}`);
      const subtotal = best.price * r.qty;
      totalCost += subtotal;
      lines.push({ name: r.item.name, qty: r.qty, shop: best.shop, hub: h, location: best.location, unitPrice: best.price, subtotal });
    }

    const finalHubs = [...usedHubs];
    const solars = new Set();
    const planets = new Set();
    let planetHubCount = 0;
    let solarRankSum = 0;
    for (const h of finalHubs) {
      const g = hubGeo.get(h) || classifyShopGeo(h, "");
      solars.add(g.solar);
      planets.add(g.planet);
      if (g.isPlanet) planetHubCount++;
      solarRankSum += g.solarRank;
    }
    return {
      hubs: finalHubs,
      lines,
      totalCost,
      solarCount: solars.size,
      hubCount: finalHubs.length,
      planetCount: planets.size,
      storeCount: usedStores.size,
      planetHubCount,
      solarRankSum
    };
  }

  let bestSol = null;
  // Exact 1-hub (always solarCount === 1, hubCount === 1)
  for (const h1 of allHubs) {
    const ev = evalHubs([h1]);
    if (ev && isBetterRoute(ev, bestSol)) bestSol = ev;
  }
  // Exact 2-hub
  if (!bestSol) {
    for (let i = 0; i < allHubs.length; i++) {
      for (let j = i + 1; j < allHubs.length; j++) {
        const ev = evalHubs([allHubs[i], allHubs[j]]);
        if (ev && isBetterRoute(ev, bestSol)) bestSol = ev;
      }
    }
  }
  // Exact 3-hub (run if no 2-hub found, OR if best 2-hub crossed solar systems so we still look for single-solar 3-hub!)
  if ((!bestSol || bestSol.solarCount > 1) && allHubs.length <= 45) {
    const singleSolarOnly = !!bestSol;
    for (let i = 0; i < allHubs.length; i++) {
      const s1 = hubGeo.get(allHubs[i])?.solar;
      for (let j = i + 1; j < allHubs.length; j++) {
        if (singleSolarOnly && hubGeo.get(allHubs[j])?.solar !== s1) continue;
        for (let k = j + 1; k < allHubs.length; k++) {
          if (singleSolarOnly && hubGeo.get(allHubs[k])?.solar !== s1) continue;
          const ev = evalHubs([allHubs[i], allHubs[j], allHubs[k]]);
          if (ev && isBetterRoute(ev, bestSol)) bestSol = ev;
        }
      }
    }
  }
  // Greedy fallback for 4+ hubs (tries single-solar first, then all hubs; favors coverage + space stations)
  if (!bestSol) {
    const runGreedy = (pool) => {
      let unc = [...resolved];
      const chosen = [];
      const chosenPlanets = new Set();
      while (unc.length) {
        let bestH = null;
        let bestScore = -Infinity;
        for (const h of pool) {
          const cnt = unc.filter((u) => u.offersByHub.has(h)).length;
          if (cnt === 0) continue;
          const g = hubGeo.get(h) || classifyShopGeo(h, "");
          const score = cnt * 1000 + (chosenPlanets.has(g.planet) ? 100 : 0) + (!g.isPlanet ? 20 : 0) - g.solarRank * 2;
          if (score > bestScore) { bestScore = score; bestH = h; }
        }
        if (!bestH) return null;
        chosen.push(bestH);
        const g = hubGeo.get(bestH);
        if (g) chosenPlanets.add(g.planet);
        unc = unc.filter((u) => !u.offersByHub.has(bestH));
      }
      return evalHubs(chosen);
    };
    for (const sol of ["Stanton", "Pyro", "Nyx"]) {
      const pool = allHubs.filter((h) => hubGeo.get(h)?.solar === sol);
      const ev = runGreedy(pool);
      if (ev && isBetterRoute(ev, bestSol)) bestSol = ev;
    }
    if (!bestSol) bestSol = runGreedy(allHubs);
  }

  bestSol.lines.sort((a, b) => a.hub.localeCompare(b.hub) || a.shop.localeCompare(b.shop));
  return { ...bestSol, lootItems: [...lootList.values()] };
}
