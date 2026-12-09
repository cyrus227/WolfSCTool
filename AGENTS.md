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
  - **Shop Prices & Locations (Loadout Builder)**: **FleetYards API v1** (`https://api.fleetyards.net/v1/components`). **Do NOT use UEX Corp** as a shop source.
  - **Item & Blueprint External Links**: **Cornerstone Universal Item Finder** via universal UUID redirect `https://finder.cstone.space/Search/<UUID>` (note: `finder.cstone.space` has no blueprint list or `itemClass`-to-name API, so never scrape it for catalogs).
- **Repository & Live Site**:
  - GitHub Repo: `https://github.com/cyrus227/WolfSCTool`
  - Live GitHub Pages: `https://cyrus227.github.io/WolfSCTool/`

---

## Architecture & File Map

```text
sc-log-dashboard-web/
├── index.html                  # Game Log Dashboard (4 tabs: 藍圖總覽, 物品與位置, 任務與合約, 生涯統計) + topbar link to loadout.html
├── loadout.html                # Standalone Ship Loadout Builder & Rule Engine subpage + topbar link back to index.html
├── styles.css                  # Shared dark minimalist design tokens & base components
├── loadout.css                 # Loadout Builder layout, Erkul-style vertical bottom-to-top power pip columns, modals
├── js/
│   ├── app.js                  # Game Log Dashboard controller, File System Access API 60s watcher, backup export/import
│   ├── parser.js               # Game.log / logbackups incremental parser (blueprints, item locations, sessions, contracts)
│   ├── catalogs.js             # Loads blueprints_catalog.json & items_catalog.json into IndexedDB
│   ├── db.js                   # IndexedDB wrapper (wolfsctool_db_v1: handles, fileCache, catalogs, meta)
│   ├── locations.js            # Stanton / Pyro / Nyx location name normalizer
│   ├── loadout-rules.js        # Customizable per-build-type Rule Engine, QV Logistics loot set, localStorage + JSON export/import
│   ├── loadout-engine.js       # Auto-builder, Power/Cooling/EM simulator (SCM/NAV/Sneak), Minimum-Stop Hub Set-Cover router
│   └── loadout-app.js          # loadout.html UI controller, searchable ship picker, swap modal, Rule Editor modal, URL hash share
├── catalogs/                   # Generated static JSON catalogs (auto-rebuilt daily by GitHub Actions)
│   ├── blueprints_catalog.json # Compact blueprints with outputUuid (1,620+ entries)
│   ├── items_catalog.json      # Compact className -> {name, uuid, type, subType} (22,500+ entries)
│   ├── build_info.json         # {builtUtc, commitSha} displayed in site footer as last update time
│   ├── ships_loadout_catalog.json
│   └── ship_items_catalog.json
├── scripts/
│   └── build-catalogs.mjs      # Node 22 GitHub Actions script: builds all 4 catalogs + build_info.json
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
  - **任務與合約**: Accepted / Completed / Failed KPIs, completion rate, top farmed contracts leaderboard (with blueprint drop counts), and searchable contract history.
  - **生涯統計**: Combines **Play Time** (`@session`-deduplicated, **merges consecutive sessions with downtime `< 5 mins`** while summing **actual in-game duration only** and showing `合併 N 段` badge, 7×24 heatmap, weekly bar chart, session history) + **Ships Flown** (`<Vehicle Control Flow>`) + **System Activity** (Stanton / Pyro / Nyx) + **Injuries** (body part + Tier 1–3) + **Crimes** (`CrimeStat Rating Increased` / Fines, excluding tutorial tips) + **Server Regions & Crash / 30k Stability**.
- **Auto-Watch & Onboarding**: Uses Chrome/Edge File System Access API to watch `...\StarCitizen\LIVE` every 60s incrementally (with `webkitdirectory` fallback). Shows a 3-step `LIVE` folder locate tutorial modal (`#modal-folder-guide`, dismissible via IndexedDB) before picking a new folder.
- **Footer**: Displays website last update time (`catalogs/build_info.json`) and credits all data sources (`StarCitizenWiki/scunpacked-data`, `finder.cstone.space`, local `Game.log`/`logbackups`, GitHub repo).
- **Navigation**: Keep the 4 existing tabs clean; `loadout.html` is linked via the topbar button (`艦船配裝器 ↗`).

---

## Part 2: Ship Loadout Builder & Rule Engine (`loadout.html`)

- **Zero-Login Standalone**: Works immediately without connecting a `LIVE` log folder.
- **Customizable Build Rules (`js/loadout-rules.js`)**:
  - Built-in presets (`PvE 賞金`, `PvP 纏鬥`, `雙模式隱匿 Stealth`, `貨運跑商`) + user-creatable custom types saved in `localStorage` (`wolfsctool_loadout_rules_v1`) with JSON export/import & reset.
  - Every preset independently configures: source mode (`shop` / `qv` / `all`), weapon strategy, velocity matching, largest changeable missile rack, S1–S3 EM missiles, shield strategy, QT strategy, sufficient-first Power Plant & Cooler retention, redundant 2nd cooler removal, radar strategy (`< S5` threshold), customizable SCM power priority order, stealth dual-mode/NAV toggles, and shopping route strategy (`fewest_stops` vs `cheapest`).
- **Default User Build Standards**:
  - **Shop-Buyable Default**: Default to in-game shop-buyable items (`FleetYards API v1`), with optional `QV Logistics Station` (`QV_LOOT_SET`) or full loot mode.
  - **Missiles**: Largest possible missile size on any changeable rack (`MSD-4xx` for S4, etc.); **all S1–S3 missiles default to EM**.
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
- **Related Agent Skill**: Global skill `star-citizen-erkul` lives at `~/.agents/skills/star-citizen-erkul/` for live Erkul verification & `erkul.games/s/{TOKEN}` link generation.

---

## Deployment & Local Preview

- **GitHub Pages**: Push to `main` (or trigger `workflow_dispatch` on `.github/workflows/deploy.yml`). GitHub Actions runs `node scripts/build-catalogs.mjs` and deploys the site automatically.
- **Local Preview**: Serve this directory over HTTP (ES modules require HTTP, not `file://`) — e.g., using a local PowerShell `HttpListener` on `http://localhost:8765/`.
