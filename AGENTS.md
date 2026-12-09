# WolfSCTool (`sc-log-dashboard-web`) — Project Context & Agent Guidelines

This repository is a **100% static, zero-build GitHub Pages web application** (HTML + CSS + Vanilla ES Modules JS, no Node/bundler required at runtime) combining two Star Citizen tools under one unified dark minimalist dashboard:

1. **Star Citizen Game Log Analysis Dashboard** (`index.html`)
2. **Star Citizen Ship Loadout Builder & Customizable Rule Engine** (`loadout.html`)

---

## Global Preferences & Conventions

- **Reply & UI Language**: Traditional Chinese (繁體中文，台灣常用語) for UI labels, docs, and user explanations; **always preserve official English Star Citizen ship, component, and item names** (e.g., `Origin M80`, `CF-337 Panther Repeater`, `7MA 'Lorica'`, `FR-66`, `Abetti`).
- **Visual Style**: Minimalist modern dark developer-tool dashboard (`styles.css`: `--bg: #111318`, `--surface: #181b22`, `--surface-2: #1f232d`, `--indigo: #6366f1`, `--green: #22c55e`, `--amber: #f59e0b`, `--red: #ef4444`).
- **Local Environment**: Windows with PowerShell 5.1 and `curl.exe` (`--ssl-no-revoke` required for HTTPS curl on this host). Node.js / npm is **not** installed locally; Node 22 runs in GitHub Actions (`.github/workflows/deploy.yml`).
- **Data Sources**:
  - **Game Data**: `StarCitizenWiki/scunpacked-data` (`master` branch: `blueprints.json`, `items.json`, `ships.json`, `ship-items.json`).
  - **Shop Prices, Locations & Blueprint Slugs (Loadout Builder)**: **FleetYards API v1** (`https://api.fleetyards.net/v1/components` & `https://api.fleetyards.net/v1/blueprints`, linking craftable 🔧 icons to `https://fleetyards.net/catalogue/blueprints/<slug>/`). **Do NOT use UEX Corp** as a shop source.
  - **Contract Rewards (Log Dashboard)**: **SCMDB** (`https://scmdb.net/data/game-versions.json` → latest `-live.` merged JSON, compiled into `catalogs/contracts_rewards_catalog.json` with a committed baseline in case Cloudflare blocks Actions runner IPs).
  - **Item & Blueprint External Links**: **Cornerstone Universal Item Finder** via universal UUID redirect `https://finder.cstone.space/Search/<UUID>` (note: `finder.cstone.space` has no blueprint list or `itemClass`-to-name API, so never scrape it for catalogs).
- **Repository & Live Site**:
  - GitHub Repo: `https://github.com/cyrus227/WolfSCTool`
  - Live GitHub Pages: `https://cyrus227.github.io/WolfSCTool/`

---

## Architecture & File Map

```text
sc-log-dashboard-web/
├── index.html                  # Game Log Dashboard (4 tabs: 藍圖總覽, 物品與位置, 任務與合約, 生涯統計) + unified top 2-button nav
├── loadout.html                # Standalone Ship Loadout Builder & Rule Engine subpage + unified top 2-button nav
├── styles.css                  # Shared dark minimalist design tokens, fluid responsive layout (up to 1920px), top nav & update badge
├── loadout.css                 # Loadout Builder layout, Erkul-style vertical power pip columns, weapon efficiency bar, modals
├── js/
│   ├── app.js                  # Game Log Dashboard controller, File System Access API 60s watcher, scmdb contract rewards, backup export/import
│   ├── parser.js               # Game.log / logbackups incremental parser (blueprints, item locations, sessions, contracts)
│   ├── catalogs.js             # Loads blueprints_catalog.json & items_catalog.json into IndexedDB
│   ├── db.js                   # IndexedDB wrapper (wolfsctool_db_v1: handles, fileCache, catalogs, meta)
│   ├── locations.js            # Stanton / Pyro / Nyx location name normalizer
│   ├── version-check.js        # Auto-detects new GitHub Pages deploys via build_info.json & shows top reload button
│   ├── loadout-rules.js        # Customizable per-build-type Rule Engine, 7-source checklist, 4.x drop pools, localStorage + JSON export/import
│   ├── loadout-engine.js       # Auto-builder, bidirectional compatibility engine, capacitor efficiency, Power/Cooling/EM simulator, Set-Cover router
│   └── loadout-app.js          # loadout.html UI controller, sortable swap modal, Shopping Cart, My Loadouts, Erkul Bookmarklet, URL hash share
├── catalogs/                   # Generated static JSON catalogs (auto-rebuilt daily by GitHub Actions)
│   ├── blueprints_catalog.json # Compact blueprints with outputUuid (1,620+ entries)
│   ├── items_catalog.json      # Compact className -> {name, uuid, type, subType} (22,500+ entries)
│   ├── contracts_rewards_catalog.json # SCMDB mission rewardUEC lookup (exact + placeholder templates; committed baseline)
│   ├── build_info.json         # {builtUtc, commitSha} displayed in footer & polled by version-check.js
│   ├── ships_loadout_catalog.json # Includes Editable, PortTags, RequiredTags, CompatibleTypes, emMult, lifeEm
│   └── ship_items_catalog.json # Includes stockShips, craftable/bpUuid/fyBpSlug, tags/reqTags, weapon capacitor fields
├── scripts/
│   └── build-catalogs.mjs      # Node 22 GitHub Actions script: builds all 5 catalogs + build_info.json
└── .github/workflows/
    └── deploy.yml              # Daily (04:00 UTC) + push-to-main; MUST keep `build` and `deploy` as separate jobs (`needs: build`) to avoid GitHub Pages artifact race condition
```

---

## Part 1: Game Log Analysis Dashboard (`index.html`)

- **Privacy & Persistence**: All user `Game.log`, `logbackups`, manual blueprint checks, manual items, patch rules, and hidden item states stay strictly in browser **IndexedDB** (`wolfsctool_db_v1`); nothing is uploaded. Supports JSON Export/Import backup of personal overrides.
- **Parser Schema & Incremental Caching (`js/parser.js`)**:
  - Current `SCHEMA_VERSION = 4`. Whenever adding new parsed log fields, bump `SCHEMA_VERSION` so IndexedDB automatically re-parses cached `logbackups` once while skipping unchanged backup files on subsequent syncs.
  - Always re-parse live `Game.log`; skip `PSOCacheGen*.log`.
- **Features by Tab**:
  - **藍圖總覽**: Tracks unlocked blueprints from `Received Blueprint:` HUD notifications, auto-correlates `droppedByContract` when received within 60s of `Contract Complete:`, supports manual checkmarks, JSON import fallback, and `finder.cstone.space/Search/<outputUuid>` links.
  - **物品與位置**:
    - Maps 22,500+ official item names (`items_catalog.json`) & Stanton/Pyro/Nyx location names (`js/locations.js`, formatted as `Official Name (System/Orbit)` with raw code on hover — e.g., `AsteroidClusterBase_Nyx_Social_Keeger_001` → `People's Service Station Alpha (Nyx)`, `RR_P2_L4` → `Checkmate Station (Pyro II-L4)`).
    - **Game.log limitation**: Star Citizen does NOT log Freight Elevator items, shop purchase item names, or VMA ship components. Use the **`+ 手動新增物品`** modal (autocompleting from the 22,500+ official catalog) to manually track unlogged ship components.
    - **Tiered Cleanup & Grouping**: Confirmed gone (`Drop`, `Move`/`Stack` source removal, `EquipItem`, replaced equipped gear from older sessions) are removed; likely gone (consumables interacted or >24h old, `Adding non kept item` corpse lost, older-version items) are hidden by default behind a toggle. Remaining items are grouped by `(itemClass + location + status)` with `× N` count badges and `finder.cstone.space/Search/<itemUuid>` links.
  - **Patch Transition (LTP Migration / Full Wipe)**:
    - Version comparison (`extractMainVersion`) **only compares semantic main version numbers** (e.g., `4.10.0`, `4.10.1`), ignoring build/Changelist numbers in `()` or trailing `-13165946`.
    - Auto-triggers `#modal-patch` when main version changes (also manually accessible via `改版遷移 / 清檔`):
      - **LTP Migration (`migrate`)**: Moves all active non-consumable items (including old equipped & manual items) to the chosen Primary Residence (no longer flagged `old_version`) and clears old-patch consumables & corpse-lost records.
      - **Full Wipe (`wipe`)**: Removes all items before the newest version while **keeping all blueprint records intact**.
    - **`PRIMARY_RESIDENCES` (`js/locations.js`)**: Strictly limited to the 9 real selectable Primary Residences (People's Service Station Alpha, Levski, New Babbage, Orison, Area18, Lorville, Checkmate, Orbituary, Ruin Station); do NOT include LEO stations, Grim HEX, or outposts.
  - **任務與合約**: Accepted / Completed / Failed KPIs, completion rate, **estimated total aUEC & hourly aUEC/hr** matched against `contracts_rewards_catalog.json` (`scmdb.net` exact + placeholder templates, with per-contract custom aUEC override persisted in IndexedDB), top farmed contracts leaderboard (with blueprint drop counts), and searchable contract history.
  - **Version Display**: Maps `Game.log` `Changelist` against `contracts_rewards_catalog.json` version so hotfix patches display accurately (e.g., `4.10.3-LIVE (13220821)` instead of raw `sc-alpha-4.10.0`) while keeping `extractMainVersion` stable for wipe detection.
  - **生涯統計**: Combines **Play Time** (`@session`-deduplicated, **merges consecutive sessions with downtime `< 5 mins`** while summing **actual in-game duration only** and showing `合併 N 段` badge, 7×24 heatmap, weekly bar chart, session history) + **Ships Flown** (`<Vehicle Control Flow>`) + **System Activity** (Stanton / Pyro / Nyx) + **Injuries** (body part + Tier 1–3) + **Crimes** (`CrimeStat Rating Increased` / Fines, excluding tutorial tips) + **Server Regions & Crash / 30k Stability**.
- **Auto-Watch & Onboarding**: Uses Chrome/Edge File System Access API to watch `...\StarCitizen\LIVE` every 60s incrementally (with `webkitdirectory` fallback). Shows a 3-step `LIVE` folder locate tutorial modal (`#modal-folder-guide`, dismissible via IndexedDB) before picking a new folder.
- **Header, Footer & Navigation**: Both pages share the unified `WolfSCTool` title with GitHub avatar (`cyrus227.png`) + favicon/apple-touch-icon, a top-right 2-button switcher (`Log 儀表板` / `艦船配裝器`), automatic new-deploy reload button (`js/version-check.js`), and footer with last update time (`build_info.json`) and all data source credits.

---

## Part 2: Ship Loadout Builder & Rule Engine (`loadout.html`)

- **Zero-Login Standalone**: Works immediately without connecting a `LIVE` log folder; starts with **no default ship selected** (empty state until user picks a ship or loads a saved loadout/hash).
- **Customizable Build Rules (`js/loadout-rules.js`)**:
  - Built-in presets (`PvE 賞金`, `PvP 纏鬥`, `雙模式隱匿 Stealth`, `貨運跑商`) + user-creatable custom types saved in `localStorage` (`wolfsctool_loadout_rules_v1`) with JSON export/import & reset.
  - **7-Source Allowed Component Checklist (`allowedSources`)**: `shop`, `craftable`, `qv_logistics`, `cz`, `exec_hangar`, `hathor`, `other_loot` (defaults to `["shop"]` only).
  - **4 Weapon Strategies (`weaponStrategy`)**: `energy_hybrid_95` (all energy unless weapon capacitor efficiency `< 95%`, then swaps larger slots to ballistic **pairwise 兩兩一組** whenever possible), `all_energy`, `all_ballistic`, `keep_stock`; plus independent **Weapon Type Preference (`weaponTypePref`)**: `any` / `cannon` / `rapid` (Repeater/Gatling). Auto-build always skips **Scatterguns** (while keeping them selectable in Swap Modal).
  - Every preset also configures: velocity matching, largest changeable missile rack (**unchecked by default**), S1–S3 EM missiles, shield strategy, QT strategy, sufficient-first Power Plant & Cooler retention, redundant 2nd cooler removal, radar strategy (`< S5` threshold), customizable SCM power priority order, stealth dual-mode/NAV toggles, and shopping route strategy (`fewest_stops` vs `cheapest`).
- **Default User Build Standards & UI Features**:
  - **Compatibility & Deduplication**: Enforces official Star Citizen `Editable` / `EditableChildren`, bidirectional `PortTags` ↔ `RequiredTags`, `CompatibleTypes` (with `UNDEFINED` subType fallback for QD/Shield/Cooler), and global canonical deduplication across all component types/sizes. Locked slots show `🔒 原廠鎖定`.
  - **Energy Weapon Capacitor Efficiency & EM**: Exact Erkul-matching capacitor efficiency (`pips.weapons / sum(weapon.pwrMax)` → ammo, fire/recharge seconds, live sustained DPS + efficiency bar) and ship Armor `emMult` + `lifeEm` idle EM model.
  - **Weapon Icons & Blueprint Links**: Color-coded weapon damage icons (Energy = red, Ballistic = amber, Distortion = blue) + craftable 🔧 icon linking to `https://fleetyards.net/catalogue/blueprints/<slug>/` + `CStone ↗`.
  - **Interactive Tools**: Grouped slot table with per-slot `↺ 原廠` reset; responsive sortable Swap Modal; persistent cross-ship **Shopping Cart** (`wolfsctool_loadout_cart_v1`, Bought/Installed linked checkboxes + red `✕` remove); independent **My Loadouts** (`wolfsctool_saved_loadouts_v1`, save/load/overwrite/JSON); pure-static **Erkul Auto-Click Bookmarklet** (`匯出到 Erkul ↗`); 4 KPI cards in 2×2 grid below Power Management.
  - **Missiles**: All S1–S3 missiles default to EM; `largestMissileRack` is optional and defaults to `false`.
  - **SCM Power Pip Priority**: `Life Support (fixed 1 pip)` → `Shields (full)` → `Weapons (full)` → `Cooling (min sufficient; remove unneeded 2nd cooler completely if 1 suffices with ≤ power)` → `Engines (all remaining)` → `Radar (lowest priority, always online at MinPwr; extra pips only after Engines are full)`.
  - **Power Plant & Coolers**: Keep stock when already sufficient (do not chase highest-pip PP unnecessarily).
  - **Radar (`< S5`)**: Prefer lowest-power-pip radar with highest Aim-Assist (respecting true `pwrMin` when power is tight; `>= S5` prioritizes max absolute Aim-Assist).
  - **Dual-Profile Stealth Standard**:
    - Not limited to Stealth-class shields/weapons (offline shields/weapons emit `0` EM in Sneak Mode, keeping strong self-defense when turned ON).
    - **Sneak `SCM`**: Weapons/Shields/Life OFF (`0`), Engine `1`, Radar `1` (`MinPwr`), Cooler `1` → optimize Power Plant, Cooler, and Radar (e.g., `Abetti`) for lowest EM.
    - **Sneak `NAV`**: Engine `1`, Radar `1`, Life `0`, QT full (Stealth QT drive), Cooler `1`.
    - **Combat `SCM`**: Turning everything back ON must still satisfy normal ship power/cooling requirements.
  - **Shopping Route**: Default to **fewest travel hubs/stops** (exact set-cover optimizer in `computeShoppingRoute`), even if total aUEC is slightly higher.
  - **Power Management UI**: Erkul-style **vertical bottom-to-top pip columns** (`WPN`, `ENG`, `SHD`, `QT`, `RAD`, `LIF`, `COL`) with per-column power toggle (`⏻`) and live `SCM` / `NAV` / `潛行 SCM` / `潛行 NAV` switching.
- **Implementation Guardrails (Known Gotchas)**:
  - **Single-Child Array Normalization**: When walking `ships_loadout_catalog.json` in `js/loadout-engine.js`, always normalize `children` via `Array.isArray(n.children) ? n.children : (n.children ? [n.children] : [])` (PowerShell `ConvertTo-Json` unwraps 1-element arrays, which would otherwise drop single-weapon gimbal mounts).
  - **Missile & Rack Filtering**: Exclude `-G` special missile variants (e.g., `TaskForce I-G`), and strictly match `MSD-<rackSize>` prefix against the hardpoint size so an S4 hardpoint never equips an S6 rack (`MSD-616`).
  - **FleetYards Matching**: `scripts/build-catalogs.mjs` fetches `api.fleetyards.net/v1/components?perPage=240`, skips `category === "paints"`, and joins to `ship-items.json` via `scRef` (UUID) → `scKey` (`className`) → normalized name fallback.
  - **Sharing & Erkul CORS**: `loadout.html` shares builds via URL hash (`#ship=...&rule=...&c=<base64>`) and Markdown copy; static pages cannot call `api.erkul.games/shares` directly due to CORS (live `erkul.games/s/{TOKEN}` links are handled by the global `star-citizen-erkul` skill).
- **Related Agent Skill**: Global skill `star-citizen-erkul` lives at `~/.agents/skills/star-citizen-erkul/` for live Erkul verification & `erkul.games/s/{TOKEN}` link generation.

---

## Deployment, Pre-Push Verification & Local Preview

> [!IMPORTANT]
> **Mandatory Deployment Guardrails (NEVER violate these):**
> 1. **Do NOT upload or push to GitHub unless the user explicitly says so.** Always make edits and preview locally on `http://localhost:8765/` first.
> 2. **Mandatory Pre-Push Verification**: Before uploading/pushing anything to GitHub, **run and test everything that changed** (start/use the local preview server, verify all modified pages/features in the browser with zero console/page/network errors, and confirm every changed behavior works as intended) before pushing.

- **GitHub Pages**: Only when explicitly requested by the user, push to `main` (or trigger `workflow_dispatch` on `.github/workflows/deploy.yml`). GitHub Actions runs `node scripts/build-catalogs.mjs` and deploys the site automatically.
- **Local Preview**: Serve this directory over HTTP (ES modules require HTTP, not `file://`) — e.g., using a local PowerShell `HttpListener` on `http://localhost:8765/`.
