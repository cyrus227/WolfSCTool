import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.resolve("catalogs");
fs.mkdirSync(OUT_DIR, { recursive: true });

function cleanName(raw) {
  let s = String(raw || "").trim();
  while (s.endsWith(":") || s.endsWith(" ")) s = s.slice(0, -1).trimEnd();
  return s;
}

async function fetchJson(url, extraHeaders = {}) {
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; WolfSCTool/1.0)",
      "Accept": "application/json, text/plain, */*",
      ...extraHeaders
    }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function buildBlueprints() {
  const url = "https://raw.githubusercontent.com/StarCitizenWiki/scunpacked-data/master/blueprints.json";
  console.log("Fetching blueprints from", url);
  const raw = await fetchJson(url);
  const seen = new Set();
  const list = [];
  const byOutputUuid = new Map();
  const byOutputClass = new Map();

  for (const it of raw) {
    const o = it.Output || {};
    const clean = cleanName(o.Name || it.Key || "");
    const norm = clean.toLowerCase();
    const bpUuid = it.UUID || "";
    if (o.UUID) byOutputUuid.set(String(o.UUID).toLowerCase(), bpUuid);
    if (o.Class) byOutputClass.set(String(o.Class).toLowerCase(), bpUuid);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    list.push({
      id: bpUuid || it.Key || norm,
      outputUuid: o.UUID || "",
      outputClass: o.Class || "",
      name: clean,
      normalizedName: norm,
      category: o.Type || it.Kind || "未分類",
      subCategory: o.Subtype || o.Class || "",
      source: "StarCitizenWiki/scunpacked-data"
    });
  }
  list.sort((a, b) => a.name.localeCompare(b.name));

  const payload = {
    versionKey: "latest",
    fetchedUtc: new Date().toISOString(),
    sourceName: "StarCitizenWiki/scunpacked-data",
    count: list.length,
    blueprints: list
  };
  fs.writeFileSync(path.join(OUT_DIR, "blueprints_catalog.json"), JSON.stringify(payload), "utf8");
  console.log(`Wrote ${list.length} blueprints.`);
  return { byOutputUuid, byOutputClass };
}

async function fetchUpstreamPatchInfo() {
  try {
    const headers = { Accept: "application/vnd.github+json" };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const commit = await fetchJson("https://api.github.com/repos/StarCitizenWiki/scunpacked-data/commits/master", headers);
    const firstLine = String(commit?.commit?.message || "").split(/\r?\n/)[0].trim();
    const date = commit?.commit?.committer?.date || commit?.commit?.author?.date || "";
    const patch = firstLine || "latest-LIVE";
    console.log(`Upstream scunpacked-data HEAD: ${patch} (${date || "unknown date"})`);
    return { patch, upstreamUpdatedAt: date };
  } catch (err) {
    console.warn("Could not fetch scunpacked-data HEAD metadata:", err.message);
    return { patch: "latest-LIVE", upstreamUpdatedAt: "" };
  }
}

async function buildShipLoadoutCatalogs(bpMaps = { byOutputUuid: new Map(), byOutputClass: new Map() }, upstreamInfo = { patch: "latest-LIVE", upstreamUpdatedAt: "" }) {
  const shipsUrl = "https://raw.githubusercontent.com/StarCitizenWiki/scunpacked-data/master/ships.json";
  const itemsUrl = "https://raw.githubusercontent.com/StarCitizenWiki/scunpacked-data/master/ship-items.json";
  console.log("Fetching ships.json & ship-items.json + FleetYards shop availability...");

  const [shipsRaw, itemsRaw] = await Promise.all([fetchJson(shipsUrl), fetchJson(itemsUrl)]);

  // Fetch FleetYards shop availability (paginated 240/page, skip paints)
  const shopsByRef = new Map();
  const shopsByKey = new Map();
  const shopsByName = new Map();
  let page = 1;
  let totalPages = 1;
  while (page <= totalPages) {
    const fy = await fetchJson(`https://api.fleetyards.net/v1/components?perPage=240&page=${page}`);
    if (page === 1 && fy?.meta?.pagination?.totalPages) {
      totalPages = Number(fy.meta.pagination.totalPages) || 1;
    }
    for (const c of fy.items || []) {
      if (c.category === "paints") continue;
      const soldAt = c.availability?.soldAt || [];
      if (!soldAt.length) continue;
      const offers = [];
      for (const s of soldAt) {
        const price = Math.round(Number(s.price) || 0);
        if (price <= 0) continue;
        const shopName = s.shop?.name || s.location || "Shop";
        const hub = s.shop?.location?.name || shopName;
        const parent = s.shop?.location?.parentName || "";
        const location = parent && parent !== hub ? `${parent} > ${hub}` : hub;
        offers.push({ shop: `${shopName} (${hub})`, hub, location, price });
      }
      if (!offers.length) continue;
      if (c.scRef) shopsByRef.set(String(c.scRef), offers);
      if (c.scKey) shopsByKey.set(String(c.scKey).toLowerCase(), offers);
      const norm = String(c.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      if (norm) shopsByName.set(norm, offers);
    }
    page++;
  }

  // Fetch FleetYards blueprints (paginated 100/page) for direct fleetyards.net/blueprints/<slug> links
  const fyBpSlugByRef = new Map();
  const fyBpSlugByName = new Map();
  try {
    let bpPage = 1;
    let bpTotalPages = 1;
    while (bpPage <= bpTotalPages) {
      const fyb = await fetchJson(`https://api.fleetyards.net/v1/blueprints?perPage=100&page=${bpPage}`);
      if (bpPage === 1 && fyb?.meta?.pagination?.totalPages) {
        bpTotalPages = Number(fyb.meta.pagination.totalPages) || 1;
      }
      for (const b of fyb.items || []) {
        if (!b.slug) continue;
        if (b.scRef) fyBpSlugByRef.set(String(b.scRef).toLowerCase(), b.slug);
        if (b.name) fyBpSlugByName.set(String(b.name).trim().toLowerCase(), b.slug);
      }
      bpPage++;
    }
    console.log(`Fetched ${fyBpSlugByRef.size} FleetYards blueprint slugs.`);
  } catch (err) {
    console.warn("FleetYards blueprints fetch skipped:", err.message);
  }

  // Fetch Loot Verse (loot-verse.com) LIVE datamined loot tables for ship components
  const lootPoolsByCls = new Map();
  try {
    console.log("Fetching Loot Verse LIVE loot tables...");
    const lvRes = await fetch("https://loot-verse.com/", { headers: { "User-Agent": "WolfSCTool/1.0" } });
    if (lvRes.ok) {
      const html = await lvRes.text();
      const marker = "const PACK = ";
      const pStart = html.indexOf(marker);
      if (pStart >= 0) {
        const jsonStart = html.indexOf("{", pStart + marker.length);
        let jsonEnd = html.indexOf(";\n", jsonStart);
        if (jsonEnd < 0) jsonEnd = html.indexOf(";\r\n", jsonStart);
        if (jsonStart >= 0 && jsonEnd > jsonStart) {
          const pack = JSON.parse(html.slice(jsonStart, jsonEnd));
          const ch = (pack.channels || [])[0];
          const D = ch?.data;
          const shipData = (typeof ch?.ships === "number" ? (pack.ships || [])[ch.ships] : ch?.ships) || null;
          if (D && Array.isArray(D.items) && Array.isArray(D.dists) && Array.isArray(D.presets) && Array.isArray(D.socpaks)) {
            const POOL_ORDER = ["qv_logistics", "cz", "exec_hangar", "hathor", "other_loot"];
            const classifyLoc = (full) => {
              if (/^Nyx > QV\b/i.test(full)) return "qv_logistics";
              if (/^Pyro > (Checkmate|Bloom > Orbituary|Terminus > Ruin Station)\b/i.test(full)) return "cz";
              if (/^Pyro > (Executive Hangar|PYAM-SUPVISR)/i.test(full)) return "exec_hangar";
              if (/\b(OLP|PAF-[IVX]+|Hathor)\b/i.test(full)) return "hathor";
              return "other_loot";
            };
            const addPool = (clsLower, poolId) => {
              if (!clsLower) return;
              if (!lootPoolsByCls.has(clsLower)) lootPoolsByCls.set(clsLower, new Set());
              lootPoolsByCls.get(clsLower).add(poolId);
            };

            // Map dist index -> Set of ship component item indices
            const shipCompSet = new Set();
            for (let i = 0; i < D.items.length; i++) {
              if (D.items[i][2] === "Ship component") shipCompSet.add(i);
            }
            const distItems = new Map();
            for (let d = 0; d < D.dists.length; d++) {
              const arr = D.dists[d];
              for (let j = 0; j < arr.length; j += 2) {
                const ii = arr[j];
                if (shipCompSet.has(ii)) {
                  if (!distItems.has(d)) distItems.set(d, new Set());
                  distItems.get(d).add(ii);
                }
              }
            }
            // Map (pi*1000+ci) -> Set of item indices, and pi -> Set of item indices (for unverSocs)
            const cfgItems = new Map();
            const presetItems = new Map();
            for (let pi = 0; pi < D.presets.length; pi++) {
              const cs = D.presets[pi].c || [];
              for (let ci = 0; ci < cs.length; ci++) {
                for (const e of cs[ci].e || []) {
                  const itemsHit = distItems.get(e[2]);
                  if (!itemsHit) continue;
                  const ck = pi * 1000 + ci;
                  if (!cfgItems.has(ck)) cfgItems.set(ck, new Set());
                  if (!presetItems.has(pi)) presetItems.set(pi, new Set());
                  for (const ii of itemsHit) {
                    cfgItems.get(ck).add(ii);
                    presetItems.get(pi).add(ii);
                  }
                }
              }
            }
            // Traverse socpaks -> locs -> classify pools
            for (const sp of D.socpaks) {
              const hitItems = new Set();
              for (const sl of sp.s || []) {
                const s = cfgItems.get(sl[0] * 1000 + sl[1]);
                if (s) for (const ii of s) hitItems.add(ii);
              }
              for (const pi of sp.u || []) {
                const s = presetItems.get(pi);
                if (s) for (const ii of s) hitItems.add(ii);
              }
              if (!hitItems.size) continue;
              const locPools = new Set();
              if (sp.l && sp.l.length) {
                for (const li of sp.l) {
                  const full = (D.locs[li] || []).join(" > ");
                  locPools.add(classifyLoc(full));
                }
              } else {
                locPools.add("other_loot");
              }
              for (const ii of hitItems) {
                const clsLower = String(D.items[ii][1] || "").toLowerCase();
                for (const pid of locPools) addPool(clsLower, pid);
              }
            }
            // Also include NPC ship drops / capturable NPC ship components as other_loot if not already mapped
            for (const dict of [shipData?.drops, shipData?.captured]) {
              if (!dict || typeof dict !== "object") continue;
              for (const cls of Object.keys(dict)) {
                const clsLower = String(cls).toLowerCase();
                if (!lootPoolsByCls.has(clsLower)) addPool(clsLower, "other_loot");
              }
            }
            // Convert Sets to sorted arrays
            for (const [k, v] of lootPoolsByCls.entries()) {
              const specific = POOL_ORDER.filter((id) => id !== "other_loot" && v.has(id));
              lootPoolsByCls.set(k, specific.length ? specific : ["other_loot"]);
            }
            console.log(`Mapped ${lootPoolsByCls.size} ship components from Loot Verse (${D.build}).`);
          }
        }
      }
    }
  } catch (err) {
    console.warn("Loot Verse fetch skipped:", err.message);
  }

  const keepTypes = new Set([
    "WeaponGun", "Shield", "PowerPlant", "Cooler", "QuantumDrive",
    "Missile", "MissileLauncher", "Radar", "JumpDrive", "LifeSupport",
    "WeaponMining", "SalvageHead", "SalvageModifier", "MiningModifier", "Turret", "TurretBase"
  ]);
  const idxItems = [];
  for (const it of itemsRaw) {
    const tp = String(it.type || "");
    if (!keepTypes.has(tp) || !it.stdItem) continue;
    const std = it.stdItem;
    const uuid = String(it.reference || "");
    const clsKey = String(it.className || "").toLowerCase();
    const norm = String(it.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const shops = (uuid && shopsByRef.get(uuid)) || (clsKey && shopsByKey.get(clsKey)) || (norm && shopsByName.get(norm)) || [];
    const minPrice = shops.length ? Math.min(...shops.map((s) => s.price)) : 0;

    const pwrUsage = std.ResourceNetwork?.Usage?.Power || {};
    const pwrMin = Number(pwrUsage.Minimum) || 0;
    const pwrMax = Number(pwrUsage.Maximum) || 0;
    const pwrGen = Number(std.ResourceNetwork?.Generation?.Power || std.PowerPlant?.Output) || 0;
    const coolGen = Number(std.ResourceNetwork?.Generation?.Coolant || std.Cooler?.Rate) || 0;
    const emMin = Number(std.Emission?.Em?.Minimum) || 0;
    const emMax = Number(std.Emission?.Em?.Maximum) || 0;

    const toTagArr = (v) => {
      if (!v) return [];
      if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
      return String(v).split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
    };
    const itemTags = toTagArr(std.Tags);
    const itemReqTags = toTagArr(std.RequiredTags);
    const rec = {
      uuid,
      className: it.className,
      name: it.name,
      type: tp,
      subType: it.subType,
      size: it.size,
      grade: it.grade,
      itemClass: std.DescriptionData?.Class || "",
      itemType: std.DescriptionData?.["Item Type"] || "",
      manufacturer: it.manufacturer,
      pwrMin,
      pwrMax,
      pwrGen,
      coolGen,
      emMin,
      emMax,
      irMax: Number(std.ResourceNetwork?.States?.[0]?.Signature?.IR) || 0,
      buyable: shops.length > 0,
      minPrice,
      shops
    };
    const lvPools = clsKey ? lootPoolsByCls.get(clsKey) : null;
    if (lvPools && lvPools.length) rec.lootPools = lvPools;
    if (itemTags.length) rec.tags = itemTags;
    if (itemReqTags.length) rec.reqTags = itemReqTags;
    const bpUuid = (uuid && bpMaps.byOutputUuid.get(uuid)) || (clsKey && bpMaps.byOutputClass.get(clsKey)) || "";
    if (bpUuid) {
      rec.craftable = true;
      rec.bpUuid = bpUuid;
      const fySlug = fyBpSlugByRef.get(bpUuid.toLowerCase()) || fyBpSlugByName.get(String(it.name || "").trim().toLowerCase()) || "";
      if (fySlug) rec.fyBpSlug = fySlug;
    }
    if (tp === "WeaponGun" && std.Weapon) {
      const w = std.Weapon;
      const a = std.Ammunition || {};
      const cap = w.Capacitor || {};
      const cons = w.Consumption || {};
      const modes = Array.isArray(w.Modes) ? w.Modes : (w.Modes ? [w.Modes] : []);
      const chargeMode = modes.find((m) => String(m?.FireType || "").toLowerCase() === "charged" || m?.Charge);
      rec.weapon = {
        burstDps: w.Damage?.Burst || 0,
        sustainedDps: w.Damage?.Sustained || 0,
        alpha: w.Damage?.AlphaTotal || 0,
        rpm: w.RateOfFire || 0,
        speed: a.Speed || 0,
        range: w.EffectiveRange || 0,
        dmgEnergy: w.Damage?.Dps?.Energy || 0,
        dmgPhysical: w.Damage?.Dps?.Physical || 0,
        dmgDistort: w.Damage?.Dps?.Distortion || 0,
        capAmmo: Number(cap.MaxAmmoLoad) || 0,
        capRegen: Number(cap.MaxRegenPerSec) || 0,
        capCooldown: Number(cap.Cooldown ?? cons.Cooldown) || 0,
        chargeUp: !!chargeMode
      };
    } else if (tp === "Shield" && std.Shield) {
      rec.shield = {
        hp: std.Shield.MaxShieldHealth || 0,
        regen: std.Shield.MaxShieldRegen || 0,
        dmgDelay: std.Shield.DamagedDelay || 0,
        downDelay: std.Shield.DownedDelay || 0
      };
    } else if (tp === "QuantumDrive" && std.QuantumDrive) {
      const q = std.QuantumDrive;
      let qFuelRate = 0;
      for (const st of std.ResourceNetwork?.States || []) {
        for (const d of st.Deltas || []) {
          if (String(d.Resource || "").toLowerCase() === "quantumfuel" && Number(d.Rate) > 0) {
            qFuelRate = Number(d.Rate);
            break;
          }
        }
        if (qFuelRate > 0) break;
      }
      const fuelCons = qFuelRate > 0 ? Math.round(qFuelRate * 1e9) / 1e3 : 0;
      rec.quantum = {
        speed: q.StandardJump?.DriveSpeed || q.StandardJump?.Speed || 0,
        spool: q.StandardJump?.SpoolUpTime || 0,
        cooldown: q.StandardJump?.CooldownTime || q.StandardJump?.Cooldown || 0,
        fuelCons,
        fuelReq: q.QuantumFuelRequirement || q.FuelRequirement || 0,
        jumpRange: q.JumpRange || 0
      };
    } else if (tp === "Missile" && std.Missile) {
      const m = std.Missile;
      rec.missile = {
        signal: m.Targeting?.TrackingSignalType || "",
        damage: m.DamageTotal || 0,
        lockTime: m.Targeting?.LockTime || 0,
        lockRange: m.Targeting?.LockRangeMax || 0,
        speed: m.GCS?.LinearSpeed || 0
      };
    } else if (tp === "MissileLauncher" && std.MissileRack) {
      rec.rack = std.MissileRack;
    } else if (tp === "Radar" && std.Radar) {
      rec.radar = std.Radar;
    }
    idxItems.push(rec);
  }

  const keepPortRe = /^(WeaponGun|Turret|MissileLauncher|Missile\.|Shield|PowerPlant|Cooler|QuantumDrive|Radar|LifeSupport|JumpDrive|WeaponMining|Salvage)/;
  const skipPortRe = /Display|ControlPanel|WeaponController|ShieldController|MissileController|CoolerController/;
  const normTags = (v) => {
    if (!v) return [];
    if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
    return String(v).split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
  };
  const normCompat = (ct) => {
    if (!Array.isArray(ct)) return [];
    const out = [];
    for (const c of ct) {
      if (!c?.Type) continue;
      const subs = Array.isArray(c.SubTypes) ? c.SubTypes : (c.SubTypes ? [c.SubTypes] : []);
      if (subs.length) {
        for (const sub of subs) out.push(`${c.Type}.${sub}`);
      } else {
        out.push(String(c.Type));
      }
    }
    return out;
  };
  const PILOT_SLAVED_OVERRIDES = new Set([
    "glsn_shiv::hardpoint_turret"
  ]);
  function buildControlContext(s) {
    const mpMap = new Map();
    const mps = Array.isArray(s.MountingPositions) ? s.MountingPositions : (s.MountingPositions ? [s.MountingPositions] : []);
    for (const mp of mps) {
      if (!mp?.HardpointName) continue;
      mpMap.set(String(mp.HardpointName).toLowerCase(), mp);
    }
    const manned = new Set();
    for (const t of (Array.isArray(s.MannedTurrets) ? s.MannedTurrets : (s.MannedTurrets ? [s.MannedTurrets] : []))) {
      if (t?.HardpointName) manned.add(String(t.HardpointName).toLowerCase());
    }
    const remote = new Set();
    for (const t of (Array.isArray(s.RemoteTurrets) ? s.RemoteTurrets : (s.RemoteTurrets ? [s.RemoteTurrets] : []))) {
      if (t?.HardpointName) remote.add(String(t.HardpointName).toLowerCase());
    }
    const crewStations = Number(s.Seating?.CrewStations) || Number(s.Seats) || 0;
    return { shipCls: String(s.ClassName || "").toLowerCase(), mpMap, manned, remote, isSingleSeat: crewStations <= 1 };
  }
  function filterPorts(nodes, ctrlCtx, curCtrl = "pilot") {
    const out = [];
    for (const n of nodes || []) {
      const tp = String(n.Type || "");
      const hp = String(n.HardpointName || "").toLowerCase();
      const pt = normTags(n.PortTags);
      let nextCtrl = curCtrl;
      if (tp === "Turret.PDCTurret" || /pdc/i.test(hp) || pt.some((t) => /^pdc$/i.test(t))) {
        nextCtrl = "pdc";
      } else if (PILOT_SLAVED_OVERRIDES.has(`${ctrlCtx.shipCls}::${hp}`)) {
        nextCtrl = "pilot";
      } else if (ctrlCtx.mpMap.has(hp)) {
        const mp = ctrlCtx.mpMap.get(hp);
        const role = String(mp.TurretRole || "");
        const mt = String(mp.MountType || "");
        const ops = Array.isArray(mp.OperatingStations) ? mp.OperatingStations : (mp.OperatingStations ? [mp.OperatingStations] : []);
        const hasPilotOp = ops.some((o) => o?.Kind === "Pilot");
        const hasCrewOp = ops.some((o) => o?.Kind === "Crew");
        const hasInTurret = ops.some((o) => o?.Kind === "InTurret");
        if (role === "Pdc") nextCtrl = "pdc";
        else if (role === "Manned" || hasInTurret || /door/i.test(hp)) nextCtrl = "manned";
        else if (mt === "Gimbal" || mt === "Fixed") nextCtrl = "pilot";
        else if (mt === "Turret") {
          if (hasPilotOp) nextCtrl = "pilot";
          else if (hasCrewOp) nextCtrl = "remote";
          else if (ctrlCtx.isSingleSeat || /pilot/i.test(hp) || tp === "Turret.BallTurret" || tp === "Turret.CanardTurret" || tp === "Turret.NoseMounted") {
            nextCtrl = "pilot";
          } else {
            nextCtrl = "remote";
          }
        }
      } else if (!ctrlCtx.isSingleSeat) {
        if (tp === "Turret.CanardTurret" || tp === "Turret.NoseMounted") nextCtrl = "pilot";
        else if (ctrlCtx.manned.has(hp) || tp === "TurretBase.MannedTurret" || /door/i.test(hp)) nextCtrl = "manned";
        else if (ctrlCtx.remote.has(hp)) nextCtrl = /pilot/i.test(hp) ? "pilot" : "remote";
      }
      const keep = keepPortRe.test(tp);
      const ch = n.Loadout?.length && !skipPortRe.test(tp) ? filterPorts(n.Loadout, ctrlCtx, nextCtrl) : [];
      if (keep) {
        const o = {
          port: n.HardpointName,
          type: tp,
          name: n.Name,
          class: n.ClassName,
          minSize: n.MinSize,
          maxSize: n.MaxSize,
          editable: n.Editable !== false,
          editableChildren: n.EditableChildren !== false
        };
        if (tp.startsWith("WeaponGun.")) o.control = nextCtrl;
        const rt = normTags(n.RequiredTags);
        const ct = normCompat(n.CompatibleTypes);
        if (pt.length) o.portTags = pt;
        if (rt.length) o.reqTags = rt;
        if (ct.length) o.compatTypes = ct;
        if (ch.length) o.children = ch;
        out.push(o);
      } else if (ch.length) {
        out.push(...ch);
      }
    }
    return out;
  }

  const cleanShips = [];
  const stockShipsMap = new Map();
  function collectStock(nodes, shipName) {
    for (const n of nodes || []) {
      if (n.class) {
        const k = String(n.class).toLowerCase();
        if (!stockShipsMap.has(k)) stockShipsMap.set(k, new Set());
        stockShipsMap.get(k).add(shipName);
      }
      if (n.children?.length) collectStock(n.children, shipName);
    }
  }
  const SHIP_EXCLUDE_NAME_RE = /\b(wikelo|PYAM\s+Exec|BIS\d*|Best\s+In\s+Show|CitizenCon|Showdown)\b/i;
  const SHIP_EXCLUDE_CLASS_RE = /_(Collector|Exec_(Military|Stealth)|BIS\d*|Showdown|CitizenCon\d*|TEMP|Display|Boarded|FW_\d+|TSG|Plat|Tier_\d+|BALLISTIC)(_|$)/i;
  const shipCanonScore = (rec) => {
    let sc = 0;
    if (/_GS$/i.test(rec.className || "")) sc += 20;
    sc += Math.min(20, (rec.loadout?.length || 0) * 0.5);
    sc -= (rec.className || "").length * 0.1;
    return sc;
  };
  const dedupShipsMap = new Map();
  for (const s of shipsRaw) {
    if (!s.Name) continue;
    if (SHIP_EXCLUDE_NAME_RE.test(s.Name) || SHIP_EXCLUDE_CLASS_RE.test(s.ClassName || "")) continue;
    const lp = filterPorts(s.Loadout, buildControlContext(s), "pilot");
    if (!lp.length) continue;
    const shipPortTags = normTags(s.PortTags);
    const emMult = Number(s.Armor?.SignalMultipliers?.Electromagnetic) || 1;
    const irMult = Number(s.Armor?.SignalMultipliers?.Infrared) || 1;
    const csMult = Number(s.Armor?.SignalMultipliers?.CrossSection) || 1;
    const cs = s.CrossSection
      ? [
          Math.round((Number(s.CrossSection.X) || 0) * csMult),
          Math.round((Number(s.CrossSection.Y) || 0) * csMult),
          Math.round((Number(s.CrossSection.Z) || 0) * csMult)
        ]
      : [0, 0, 0];
    const rawLifeEm = Number(s.Emission?.EmGroupsShields?.LifeSupportGenerator) || 0;
    const lifeEm = rawLifeEm > 0 ? Math.round(rawLifeEm / emMult) : 0;
    const wpnPoolMax = Number(s.PowerPools?.WeaponGun?.Size) || 0;
    const shipRec = {
      className: s.ClassName,
      name: String(s.Name).trim().replace(/\s+/g, " "),
      role: s.Role,
      career: s.Career,
      size: s.Size,
      crew: s.Crew,
      cargo: s.Cargo,
      isVehicle: !!s.IsVehicle,
      emMult,
      irMult,
      cs,
      lifeEm,
      wpnPoolMax,
      qtFuel: s.QuantumTravel?.FuelCapacity || 0,
      shieldHp: s.ShieldHp || 0,
      power: s.Power || null,
      cooling: s.Cooling || null,
      loadout: lp
    };
    if (shipPortTags.length) shipRec.portTags = shipPortTags;
    const key = shipRec.name.toLowerCase();
    const prev = dedupShipsMap.get(key);
    if (!prev || shipCanonScore(shipRec) > shipCanonScore(prev)) {
      dedupShipsMap.set(key, shipRec);
    }
  }
  for (const shipRec of dedupShipsMap.values()) {
    collectStock(shipRec.loadout, shipRec.name);
    cleanShips.push(shipRec);
  }

  for (const rec of idxItems) {
    const ss = stockShipsMap.get(String(rec.className || "").toLowerCase());
    if (ss && ss.size) {
      rec.stockShips = [...ss].sort((a, b) => a.localeCompare(b));
    }
  }

  const syncedAt = new Date().toISOString();
  const patchLabel = upstreamInfo?.patch || "latest-LIVE";
  const upstreamUpdatedAt = upstreamInfo?.upstreamUpdatedAt || "";
  fs.writeFileSync(
    path.join(OUT_DIR, "ships_loadout_catalog.json"),
    JSON.stringify({ patch: patchLabel, upstreamUpdatedAt, syncedAt, count: cleanShips.length, ships: cleanShips }),
    "utf8"
  );
  fs.writeFileSync(
    path.join(OUT_DIR, "ship_items_catalog.json"),
    JSON.stringify({ patch: patchLabel, upstreamUpdatedAt, syncedAt, shopSource: "FleetYards API v1", hasLootVerse: lootPoolsByCls.size > 0, count: idxItems.length, items: idxItems }),
    "utf8"
  );
  console.log(`Wrote ${cleanShips.length} ships & ${idxItems.length} ship items.`);
}

async function buildContractRewards() {
  try {
    console.log("Fetching scmdb.net game versions for contract rewards...");
    const versions = await fetchJson("https://scmdb.net/data/game-versions.json");
    const liveEntry = (versions || []).find((v) => /live/i.test(v.version || v.file || "")) || versions?.[0];
    if (!liveEntry?.file) {
      console.warn("scmdb.net game-versions.json had no valid entry.");
      return;
    }
    const merged = await fetchJson(`https://scmdb.net/data/${liveEntry.file}`);
    const all = [...(merged.contracts || []), ...(merged.legacyContracts || [])];
    const exactAgg = new Map();
    const tplAgg = new Map();
    const locKeys = {};

    const normTitle = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    for (const c of all) {
      const raw = normTitle(c.title);
      if (!raw) continue;
      const locK = String(c.titleLocKey || c.titleKey || "").replace(/^@/, "").trim().toLowerCase();
      if (locK && !locKeys[locK]) locKeys[locK] = raw;
      const uec = Math.round(Number(c.rewardUEC) || 0);
      if (uec <= 0) continue;
      const key = raw.toLowerCase();
      const type = String(c.missionType || "");
      const targetMap = /\[[^\]]+\]/.test(raw) ? tplAgg : exactAgg;
      if (!targetMap.has(key)) targetMap.set(key, { raw, vals: [], type });
      targetMap.get(key).vals.push(uec);
    }

    const summarize = (vals) => {
      const min = Math.min(...vals);
      const max = Math.max(...vals);
      const avg = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
      return { min, max, avg, n: vals.length };
    };

    const exact = {};
    for (const [k, obj] of [...exactAgg.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      exact[k] = { ...summarize(obj.vals), type: obj.type };
    }

    const templates = [];
    for (const [, obj] of [...tplAgg.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const parts = obj.raw.split(/(\[[^\]]+\])/);
      const pattern = "^" + parts.map((p) => (/^\[[^\]]+\]$/.test(p) ? ".+?" : escapeRe(p))).join("") + "$";
      templates.push({ raw: obj.raw, pattern, ...summarize(obj.vals), type: obj.type });
    }

    const payload = {
      version: merged.version || liveEntry.version || "latest",
      fetchedUtc: new Date().toISOString(),
      sourceName: "scmdb.net",
      exactCount: Object.keys(exact).length,
      templateCount: templates.length,
      locKeyCount: Object.keys(locKeys).length,
      exact,
      templates,
      locKeys
    };
    fs.writeFileSync(path.join(OUT_DIR, "contracts_rewards_catalog.json"), JSON.stringify(payload), "utf8");
    console.log(`Wrote contracts_rewards_catalog.json: exact=${payload.exactCount}, templates=${payload.templateCount} (${payload.version})`);
  } catch (err) {
    console.warn("Skipping contracts_rewards_catalog.json:", err.message);
  }
}

const [bpMaps, upstreamInfo] = await Promise.all([buildBlueprints(), fetchUpstreamPatchInfo()]);
await buildShipLoadoutCatalogs(bpMaps, upstreamInfo);
await buildContractRewards();

const buildInfo = {
  builtUtc: new Date().toISOString(),
  commitSha: (process.env.GITHUB_SHA || "").slice(0, 7)
};
fs.writeFileSync(path.join(OUT_DIR, "build_info.json"), JSON.stringify(buildInfo), "utf8");
console.log("Wrote build_info.json:", buildInfo);
