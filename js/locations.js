const LOCATION_ALIASES = new Map(
  Object.entries({
    equipped: "身上裝備 (Equipped)",
    unknown: "未知地點 (Unknown)",
    invalid_location_id: "未知地點 (Unknown)",
    // Stanton Cities & LEO
    stanton1_lorville: "Lorville (Hurston)",
    stanton2_orison: "Orison (Crusader)",
    stanton3_area18: "Area18 (ArcCorp)",
    stanton4_newbabbage: "New Babbage (microTech)",
    rr_hur_leo: "Everus Harbor (HUR-LEO)",
    rr_cru_leo: "Seraphim Station (CRU-LEO)",
    rr_arc_leo: "Baijini Point (ARC-LEO)",
    rr_mic_leo: "Port Tressler (MIC-LEO)",
    grimhex: "Grim HEX (Yela)",
    // Stanton Lagrange
    rr_cru_l1: "CRU-L1 Ambitious Dream",
    rr_cru_l4: "CRU-L4 Shallow Fields",
    rr_cru_l5: "CRU-L5 Beautiful Glen",
    rr_hur_l1: "HUR-L1 Green Glade",
    rr_hur_l2: "HUR-L2 Faithful Dream",
    rr_hur_l3: "HUR-L3 Thundering Express",
    rr_hur_l4: "HUR-L4 Melodic Fields",
    rr_hur_l5: "HUR-L5 High Course",
    rr_arc_l1: "ARC-L1 Wide Forest",
    rr_arc_l2: "ARC-L2 Lively Pathway",
    rr_arc_l3: "ARC-L3 Modern Express",
    rr_arc_l4: "ARC-L4 Faint Glen",
    rr_arc_l5: "ARC-L5 Yellow Core",
    rr_mic_l1: "MIC-L1 Shallow Frontier",
    rr_mic_l2: "MIC-L2 Long Forest",
    rr_mic_l3: "MIC-L3 Endless Odyssey",
    rr_mic_l4: "MIC-L4 Red Crossroads",
    rr_mic_l5: "MIC-L5 Modern Icarus",
    // Pyro Stations
    rr_p2_l4: "Checkmate Station (Pyro II-L4)",
    rr_p3_leo: "Orbituary (Bloom / Pyro III)",
    rr_p3_l1: "Starlight Service Station (Pyro III-L1)",
    rr_p3_l3: "Patch City (Pyro III-L3)",
    rr_p5_l2: "Gaslight (Pyro V-L2)",
    rr_p5_l4: "Rod's Fuel 'N Supplies (Pyro V-L4)",
    rr_p5_l5: "Rat's Nest (Pyro V-L5)",
    rr_p6_leo: "Ruin Station (Terminus / Pyro VI)",
    rr_p6_l3: "Endgame (Pyro VI-L3)",
    rr_p6_l4: "Dudley & Daughters (Pyro VI-L4)",
    rr_p6_l5: "Megumi Refueling (Pyro VI-L5)",
    // Nyx Stations
    nyx_levski: "Levski (Delamar / Nyx)",
    nyx_kaboos: "QV / Breaker Station (Nyx Kaboos)",
    asteroidclusterbase_nyx_social_keeger_001: "People's Service Station Alpha (Nyx)",
    asteroidclusterbase_nyx_social_keeger_002: "People's Service Station Delta (Nyx)",
    asteroidclusterbase_nyx_social_keeger_003: "People's Service Station Theta (Nyx)",
    asteroidclusterbase_nyx_social_keeger_004: "People's Service Station Lambda (Nyx)",
    // Gateways
    rr_jp_stantonpyro: "Stanton-Pyro Gateway",
    rr_jp_stantonmagnus: "Stanton-Magnus Gateway",
    rr_jp_stantonterra: "Stanton-Terra Gateway",
    rr_jp_pyrostanton: "Pyro-Stanton Gateway",
    rr_jp_pyronyx: "Pyro-Nyx Gateway",
    rr_jp_nyxpyro: "Nyx-Pyro Gateway",
    rr_jp_nyxcastra: "Nyx-Castra Gateway",
    // Special Sites
    thecollectorasteroid_stanton4: "The Collector Asteroid (microTech)"
  })
);

const BODY_NAMES = {
  stanton1: "Hurston", stanton1a: "Arial", stanton1b: "Aberdeen", stanton1c: "Magda", stanton1d: "Ita",
  stanton2: "Crusader", stanton2a: "Cellin", stanton2b: "Daymar", stanton2c: "Yela",
  stanton3: "ArcCorp", stanton3a: "Lyria", stanton3b: "Wala",
  stanton4: "microTech", stanton4a: "Calliope", stanton4b: "Clio", stanton4c: "Euterpe",
  pyro1: "Pyro I", pyro2: "Monox / Pyro II", pyro3: "Bloom / Pyro III",
  pyro4: "Pyro IV", pyro5: "Pyro V", pyro6: "Terminus / Pyro VI"
};

const RX_ASD = /^(Stanton\d[a-d]?)_ASD_Delve_Facility_(\d+)$/i;
const RX_DIST = /^(Stanton\d[a-d]?)_DistributionCentre_([^_]+)_(.+)$/i;
const RX_PAF = /^Outpost_PAF_(Stanton\d[a-d]?)_([^_]+)_(\d+)$/i;
const RX_PYRO_OUTPOST = /^(Pyro\d)_Outpost_col_m_([^_]+)_[^_]+_(\d+)$/i;
const RX_MINING = /^(Stanton\d[a-d]?)_(?:HurdynMining|ShubinMining|Shubin|RayariHydro|ArcCorp|TerraMillsHydro|JunkSite)_(.+)$/i;

export const PRIMARY_RESIDENCES = [
  { code: "AsteroidClusterBase_Nyx_Social_Keeger_001", label: "People's Service Station Alpha (Nyx)" },
  { code: "AsteroidClusterBase_Nyx_Social_Keeger_002", label: "People's Service Station Delta (Nyx)" },
  { code: "AsteroidClusterBase_Nyx_Social_Keeger_003", label: "People's Service Station Theta (Nyx)" },
  { code: "AsteroidClusterBase_Nyx_Social_Keeger_004", label: "People's Service Station Lambda (Nyx)" },
  { code: "Nyx_Levski", label: "Levski (Delamar / Nyx)" },
  { code: "Stanton4_NewBabbage", label: "New Babbage (microTech / Stanton)" },
  { code: "Stanton2_Orison", label: "Orison (Crusader / Stanton)" },
  { code: "Stanton3_Area18", label: "Area18 (ArcCorp / Stanton)" },
  { code: "Stanton1_Lorville", label: "Lorville (Hurston / Stanton)" },
  { code: "RR_P2_L4", label: "Checkmate Station (Pyro)" },
  { code: "RR_P3_LEO", label: "Orbituary (Pyro)" },
  { code: "RR_P6_LEO", label: "Ruin Station (Pyro)" }
];

export const COMMON_STORAGE_LOCATIONS = [
  ...PRIMARY_RESIDENCES,
  { code: "RR_MIC_LEO", label: "Port Tressler (MIC-LEO)" },
  { code: "RR_CRU_LEO", label: "Seraphim Station (CRU-LEO)" },
  { code: "RR_HUR_LEO", label: "Everus Harbor (HUR-LEO)" },
  { code: "RR_ARC_LEO", label: "Baijini Point (ARC-LEO)" },
  { code: "GrimHEX", label: "Grim HEX (Yela)" }
];

export function prettyLocation(code) {
  if (!code) return "未知地點 (Unknown)";
  const low = String(code).trim().toLowerCase();
  if (LOCATION_ALIASES.has(low)) return LOCATION_ALIASES.get(low);

  let m = RX_ASD.exec(code);
  if (m) {
    const b = BODY_NAMES[m[1].toLowerCase()] || m[1];
    return `ASD Delve Facility #${m[2]} (${b})`;
  }
  m = RX_DIST.exec(code);
  if (m) {
    const b = BODY_NAMES[m[1].toLowerCase()] || m[1];
    return `Distribution Centre ${m[3].replace(/_/g, " ")} (${b})`;
  }
  m = RX_PAF.exec(code);
  if (m) {
    const b = BODY_NAMES[m[1].toLowerCase()] || m[1];
    return `PAF Outpost ${m[2]}-${m[3]} (${b})`;
  }
  m = RX_PYRO_OUTPOST.exec(code);
  if (m) {
    const b = BODY_NAMES[m[1].toLowerCase()] || m[1];
    const k = m[2].toLowerCase();
    const label = k === "trdpst" ? "Trading Post" : k === "scrp" ? "Scrapyard" : k === "frm" ? "Farm Outpost" : "Outpost";
    return `${label} #${m[3]} (${b})`;
  }
  m = RX_MINING.exec(code);
  if (m) {
    const b = BODY_NAMES[m[1].toLowerCase()] || m[1];
    return `${m[2].replace(/_/g, " ")} (${b})`;
  }
  return String(code).replace(/_/g, " ");
}
