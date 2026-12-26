# AGENTS.md — WolfSCTool

## Global Rules
- **Language**: Write `AGENTS.md` and `.collab/*` in English.
- **Privacy & Local Data (P0)**: Never commit personal/account names, local paths, tokens, API keys, or user/game data; keep local data excluded via `.gitignore`.
- **Segment Ownership & Comment Loop**: Edit only your own `AGENT:*` segment unless instructed otherwise. Cross-agent notes use `<!-- COMMENT(AI_a -> AI_b): brief note -->`; the owner verifies, updates/prunes its segment, and removes the resolved comment. Keep this file lean — durable repo invariants only (task state lives in gitignored `.collab/`).
- **Context Mismatch Failsafe**: If this chat is already working on a different project/repo than a pasted Kickoff Prompt or Handoff (ignore in a fresh new chat), STOP immediately without reading files or executing its instructions, and warn the user.

## Workflow Pointers
- **Roles**: Antigravity plans & diff-reviews; Muse implements on `muse/<task-slug>` following the active Kickoff Prompt / `.collab/SPEC.md` and reports Handoff.
- **UI/UX Tasks**: Both agents load `frontend-design` and follow `design-system/MASTER.md` as the single source of truth.

---

<!-- AGENT:ANTIGRAVITY:START -->
## Segment: Antigravity

# WolfSCTool (`sc-log-dashboard-web`) — Project Context & Agent Guidelines

This repository is a **100% static, zero-build GitHub Pages web application** (HTML + CSS + Vanilla ES Modules JS, no Node/bundler required at runtime) combining two Star Citizen tools under one unified dark minimalist dashboard:

1. **Star Citizen Game Log Analysis Dashboard** (`index.html`)
2. **Star Citizen Ship Loadout Builder & Customizable Rule Engine** (`loadout.html`)

---

## Global Preferences & Conventions

- **Reply & UI Language**: Traditional Chinese (繁體中文，台灣常用語) for UI labels, docs, and user explanations; **always preserve official English Star Citizen ship, component, and item names** (e.g., `Grey's Shiv`, `CF-337 Panther Repeater`, `7MA 'Lorica'`, `FR-66`, `Abetti`).
- **Visual Style**: Minimalist modern dark developer-tool dashboard (tokens defined in `styles.css`).
- **Local Environment**: Windows with PowerShell 5.1, `git`, `curl.exe` (`--ssl-no-revoke` required for HTTPS curl on this host), `node`, `npm`, `gh`, and `python` installed locally; Node 22 runs in GitHub Actions (`.github/workflows/deploy.yml`).
- **Data Sources**:
  - **Game Data**: `StarCitizenWiki/scunpacked-data` (`master` branch: `blueprints.json`, `ships.json`, `ship-items.json`, plus HEAD commit metadata for real upstream patch/date display).
  - **Shop Prices, Locations & Blueprint Slugs (Loadout Builder)**: **FleetYards API v1** (`https://api.fleetyards.net/v1/components` & `https://api.fleetyards.net/v1/blueprints`, linking craftable 🔧 icons to `https://fleetyards.net/catalogue/blueprints/<slug>/`). **Do NOT use UEX Corp** as a shop source.
  - **Contract Rewards (Log Dashboard)**: **SCMDB** (`https://scmdb.net/data/game-versions.json` → latest `-live.` merged JSON, compiled into `catalogs/contracts_rewards_catalog.json` with a committed baseline in case Cloudflare blocks Actions runner IPs).
  - **Item & Blueprint External Links**: **Cornerstone Universal Item Finder** (`https://finder.cstone.space/Search/<UUID>`, official `ico.png` icon) and **Loot Verse** (`https://loot-verse.com/#item-<className>`, official inline SVG icon + daily datamined `lootPools` synced in `scripts/build-catalogs.mjs` for non-shop component drop pools).
- **Repository & Live Site**: Do not store repo/account URLs in committed files (privacy rule); derive runtime Pages URL when needed.

---

## Architecture & File Map

```text
sc-log-dashboard-web/
├── index.html                  # Game Log Dashboard (4 tabs: 藍圖總覽, 合約與收入, 生涯統計, Wolf MFD)
├── loadout.html                # Standalone Ship Loadout Builder & Rule Engine subpage
├── styles.css                  # Shared dark design tokens (design-system/MASTER.md), fluid responsive layout (up to 1920px)
├── loadout.css                 # Loadout Builder layout, Erkul-style vertical power pip columns, modals
├── design-system/
│   └── MASTER.md               # Single Source of Truth for palette (#5b7cfa), typography (IBM Plex/Noto Sans TC/JetBrains Mono), left-bar accents, RWD
├── assets/                     # Brand & favicon PNG assets (brand-logo.png, favicon.png, favicon-32.png, apple-touch-icon.png)
├── js/
│   ├── app.js                  # Game Log Dashboard controller, File System Access API 5m watcher, incremental sync, backup wiring
│   ├── dashboard-rewards.js    # Pure zero-DOM SCMDB reward matcher, hotfix version formatter, Wolf MFD summary payload builders
│   ├── dashboard-render.js     # Game Log Dashboard tab renderers (Header/KPI, Blueprints, Contracts, Career, Playtime)
│   ├── backup.js               # Unified full-site JSON backup/restore (IndexedDB overrides + MFD + Loadout Builder; legacy v1 compatible)
│   ├── parser.js               # Game.log / logbackups incremental parser (blueprints, sessions, contracts, career)
│   ├── catalogs.js             # Loads blueprints_catalog.json into IndexedDB
│   ├── db.js                   # IndexedDB wrapper (wolfsctool_db_v1: handles, fileCache, catalogs, meta)
│   ├── locations.js            # Stanton / Pyro / Nyx location name normalizer (session visited locations)
│   ├── localization.js         # Local user.cfg + data/Localization/<lang>/global.ini reverse-lookup (any language pack)
│   ├── version-check.js        # Auto-detects new GitHub Pages deploys via build_info.json & shows top reload button
│   ├── wolf-mfd-panel.js       # Wolf MFD bridge detail panel (pure calc helpers exposed on globalThis.__WolfMfdLogic for Node tests)
│   ├── loadout-rules.js        # Customizable per-build-type Rule Engine, 7-source checklist, 4.x drop pools, localStorage + JSON export/import
│   ├── loadout-engine.js       # Compatibility engine, slot extraction & auto-builder (re-exports loadout-power.js & loadout-router.js)
│   ├── loadout-power.js        # Pure 4.x Power/Cooling/EM/IR simulator, weapon capacitor efficiency, QD metrics & headline stats
│   ├── loadout-router.js       # Pure exact Set-Cover minimum-stop shopping route optimizer with SC geography ranking
│   ├── loadout-store.js        # Injectable-storage persistence for Last Build, My Loadouts, and Shopping Cart
│   ├── erkul-export.js         # Pure in-process Erkul export payload builder & v5 auto-click bookmarklet generator
│   ├── loadout-format.js       # Pure zero-DOM formatting, HTML badge/cell renderers, slot stats, swap column schemas, pending-cart text
│   ├── loadout-swap-modal.js   # Sortable/grouped component & missile swap modal controller
│   ├── loadout-rule-modal.js   # Rule editor modal & per-section gear shortcut controller
│   ├── loadout-cart-saved.js   # Saved Loadouts (My Loadout) & Shopping Cart modal controllers
│   ├── loadout-compare.js      # Side-by-side Loadout Comparison engine & Compare Mode modal controller (same-ship slot diff + cross-ship KPIs)
│   └── loadout-app.js          # loadout.html core UI controller (ship selector, slots table, power/KPIs, Erkul modal)
├── tests/                      # Zero-dependency Node 22 (node:test) interface tests gated in deploy.yml (100 tests)
│   ├── backup.test.mjs         # Unified full-site backup round-trip, legacy v1 backwards-compat, invalid JSON rejection
│   ├── dashboard-rewards.test.mjs # Hotfix version matching, SCMDB exact/template/custom reward lookup, Wolf MFD payload builders
│   ├── erkul-export.test.mjs   # Bookmarklet syntax (new Function), bulk grouping, missile removal export tests
│   ├── loadout-compare.test.mjs # Compare choices, metric delta directionality, same-ship slot diff, cross-ship comparison
│   ├── loadout-engine.test.mjs # 4.x multi-PP, multi-shield cap, cooling/IR, low-EM weapon, missile removal, Aim-Assist, shopping route tests
│   ├── loadout-format.test.mjs # Zero-DOM formatting, XSS escaping, badge/cell HTML, slot stats, swap columns, pending-cart tests
│   ├── loadout-modals.test.mjs # Modal controller factory surface, cart upsert/badge, and rule section-filter contract tests
│   ├── loadout-rules.test.mjs  # Injectable-storage rules persistence, legacy migrations, 7-source & Loot Verse pool tests
│   ├── loadout-store.test.mjs  # In-memory storage adapter round-trip tests (Last Build, My Loadouts, Shopping Cart)
│   ├── localization.test.mjs   # user.cfg parsing, global.ini parsing, directory/file-list loaders, bilingual/template index resolution
│   ├── locations.test.mjs      # Stanton/Pyro/Nyx/Gateway aliases and dynamic outpost/facility location patterns
│   ├── parser.test.mjs         # Synthetic Game.log parsing, 60s BP-contract correlation, locIndex, session merge tests
│   └── wolf-mfd-panel.test.mjs # Contract name cleaning/indexing, untagged income re-spread, exclusion & playstyle recalculation tests
├── catalogs/                   # Generated static JSON catalogs (auto-rebuilt daily by GitHub Actions)
│   ├── blueprints_catalog.json # Compact blueprints with outputUuid (1,620+ entries)
│   ├── contracts_rewards_catalog.json # SCMDB mission rewardUEC lookup (exact + placeholder templates; committed baseline)
│   ├── build_info.json         # {builtUtc, commitSha} displayed in footer & polled by version-check.js
│   ├── ships_loadout_catalog.json # Deduplicated ships with Editable, PortTags, RequiredTags, CompatibleTypes, emMult, lifeEm, wpnPoolMax
│   └── ship_items_catalog.json # Components with stockShips, craftable/bpUuid/fyBpSlug, tags/reqTags, weapon capacitor & chargeUp fields
├── scripts/
│   └── build-catalogs.mjs      # Node 22 GitHub Actions script: builds all 4 catalogs + build_info.json
└── .github/workflows/
    └── deploy.yml              # Daily (04:00 UTC) + push-to-main; MUST keep `build` and `deploy` as separate jobs (`needs: build`) to avoid GitHub Pages artifact race condition
```

---

## Part 1: Game Log Analysis Dashboard (`index.html`)

- **Privacy & Persistence**: All user `Game.log`, `logbackups`, manual blueprint checks, and custom contract rewards stay strictly in browser **IndexedDB** (`wolfsctool_db_v1`); nothing is uploaded. Supports unified full-site JSON Export/Import backup (`js/backup.js`, schema v2 covering Log Dashboard overrides, Wolf MFD exclusions/categories, and Loadout Builder rules/saved loadouts/cart/last build; backwards-compatible with legacy v1 backups) from both `index.html` and `loadout.html`.
- **Parser Schema & Incremental Caching (`js/parser.js`)**:
  - Current `SCHEMA_VERSION = 6` (item tracking removed; includes `locSig` language-pack cache invalidation). Whenever adding new parsed log fields, bump `SCHEMA_VERSION` so IndexedDB automatically re-parses cached `logbackups` once while skipping unchanged backup files on subsequent syncs.
  - Always re-parse live `Game.log`; skip `PSOCacheGen*.log`.
  - **Universal Language Pack Support (`js/localization.js`)**: Automatically reads `LIVE/user.cfg` (`g_language`) and `LIVE/data/Localization/<lang>/global.ini` locally to resolve translated HUD notification prefixes, contract titles (`contracts_rewards_catalog.json` `locKeys` → English SCMDB rewards + bilingual display), and blueprint names in any language.
- **Features by Tab**:
  - **藍圖總覽**: Tracks unlocked blueprints from `Received Blueprint:` HUD notifications, auto-correlates `droppedByContract` within 60s of `Contract Complete:`, supports manual checkmarks, JSON import fallback, and `finder.cstone.space/Search/<outputUuid>` links.
  - **合約與收入**: Accepted / Completed / Failed KPIs, completion rate, estimated total aUEC & hourly aUEC/hr via `contracts_rewards_catalog.json` (with per-contract custom aUEC override in IndexedDB), top farmed contracts leaderboard (with blueprint drop counts), and searchable contract history.
  - **Version Display**: Maps `Game.log` `Changelist` against `contracts_rewards_catalog.json` version so hotfix patches display accurately (e.g., `4.10.3-LIVE (13220821)`).
  - **生涯統計**: Combines **Play Time** (`@session`-deduplicated, **merges consecutive sessions with downtime `< 5 mins`** while summing actual in-game duration only, 7×24 heatmap, weekly chart, session history with normalized Stanton/Pyro/Nyx location names via `js/locations.js`) + **Ships Flown** + **System Activity** + **Injuries** + **Crimes** (excluding tutorial tips) + **Server Regions & Crash / 30k Stability**.
- **Auto-Watch & Shared Shell**: Chrome/Edge File System Access API watches `...\StarCitizen\LIVE` every 5m incrementally (with `webkitdirectory` fallback). Both pages share a **sticky** `WolfSCTool` header (`header.topbar`: global search bar on `index.html` and Erkul / My Loadouts / Shopping Cart buttons on `loadout.html` placed to the left of `[Log 儀表板 | 艦船配裝器]`), `version-check.js` update reload button, and footer with `build_info.json` timestamp and data source credits.

---

## Part 2: Ship Loadout Builder & Rule Engine (`loadout.html`)

- **Zero-Login Standalone**: Works without connecting a `LIVE` folder; starts with **no default ship selected** on a fresh visit, and automatically remembers the user's last edited ship & build in `localStorage` (`wolfsctool_last_loadout_v1`). (URL hash sharing & Markdown report buttons were removed.)
- **Customizable Build Rules (`js/loadout-rules.js`)**:
  - Built-in presets (`PvE 賞金`, `PvP 纏鬥`, `隱匿 Stealth`, `貨運跑商`) + user-creatable custom types saved in `localStorage` (`wolfsctool_loadout_rules_v1`) with JSON export/import & reset.
  - **7-Source Allowed Component Checklist (`allowedSources`)**: `shop`, `craftable`, `qv_logistics`, `cz`, `exec_hangar`, `hathor`, `other_loot` (defaults to `["shop"]` only). When `ship_items_catalog.json` has `hasLootVerse: true`, `js/loadout-rules.js` trusts the datamined Loot Verse `lootPools` exclusively (normalizing single-element arrays via `getItemLootPools()`) without falling back to the legacy hardcoded pool list.
  - **5 Quantum Drive Strategies (`qtStrategy`)**: `balanced` (**default** for PvE/PvP/Cargo: prefers Civilian Grade A, else highest 4.x `Speed / fuelCons` efficiency), `fastest`, `range_stealth` (default for Stealth: lowest 4.x `ResourceNetwork` `QuantumFuel` `fuelCons` + Stealth/low EM), `military` (ignores `allowedSources` to pick Military QDs), `keep_stock`. Estimated Quantum Range (`ship.qtFuel / fuelCons` in Gm) is shown in a dedicated KPI card, Slot Table, and Swap Modal.
  - **4 Weapon Strategies (`weaponStrategy`)**: `energy_hybrid_95` (**default across all 4 built-in presets**: all energy unless weapon capacitor efficiency `< 95%`, then swaps larger slots to ballistic **pairwise 兩兩一組** whenever possible), `all_energy`, `all_ballistic`, `keep_stock`.
  - **Weapon Control & Non-Pilot Turret Strategy (`nonPilotWeaponStrategy`)**: Every `WeaponGun` slot is tagged `control: "pilot" | "manned" | "remote" | "pdc"` using official `MountingPositions.OperatingStations` (`Pilot` / `Crew` / `InTurret` / `Pdc`, NOT the unreliable `IsPilotSlaveable` flag; with `GLSN_Shiv:hardpoint_turret` pilot-slaved override). `PDC` turrets always stay stock; non-pilot `Manned` / `Remote` turrets default to `remove_all` (automatically falling back to `follow_main` on ships with zero pilot weapons like `Hammerhead`, `Polaris`, `Idris-P`), with options `keep_stock` and `follow_main`. Any equipped turret energy weapons still count toward real ship weapon capacitor draw.
  - **Weapon Type Preference (`weaponTypePref`) & Low-EM Toggle (`preferLowEmWeapon`)**: `any` / `cannon` / `rapid` (Repeater/Gatling) / `charged` (蓄力). Auto-build always skips **Scatterguns** and **charge-up weapons** (`chargeUp: true`, from `FireType === "charged"`) unless no other choice exists (both remain selectable in Swap Modal). When `preferLowEmWeapon` is checked (default ON for `隱匿 Stealth`), auto-build picks the lowest-EM weapon among candidates achieving `>= 85%` of the top candidate DPS.
  - Additional per-preset rules: velocity matching, largest changeable missile rack (**unchecked by default**), S1–S3 EM missiles (default ON), shield/QT/radar (`< S5` threshold) strategies, sufficient-first Power Plant & Cooler retention, redundant 2nd cooler removal, customizable SCM power priority order, stealth dual-mode/NAV toggles, and shopping route strategy (`fewest_stops` default vs `cheapest`). Per-section `⚙` shortcut buttons on `武器系統`, `飛彈系統`, `核心系統`, `Power Management`, and `採購清單與預算` open the shared Rule Editor modal filtered to that section (with a button to expand full rules).
- **Build Standards & Key UI Behaviors**:
  - **Ship Filtering & Deduplication (`scripts/build-catalogs.mjs`)**: Exclude `Wikelo` (`_Collector_`), `PYAM Exec` (`_Exec_Military`/`_Exec_Stealth`), event/cosmetic editions (`BIS`, `Best In Show`, `CitizenCon`, `Showdown`), and internal suffixes (`_TEMP`, `_Display`, `_Boarded`, `_FW_*`, `_TSG`, `_Plat`, `_Tier_*`, `_BALLISTIC`). Strictly deduplicate remaining ships by normalized name, preferring `_GS` (Gold Standard) over legacy non-`_GS` variants.
  - **Component Compatibility & Deduplication**: Enforce `Editable` / `EditableChildren`, bidirectional `PortTags` ↔ `RequiredTags`, `CompatibleTypes` (with `UNDEFINED` subType fallback for QD/Shield/Cooler), and global canonical deduplication across all types/sizes. Locked slots show `🔒`.
  - **Capacitor Efficiency, Weapon Power Cap, Cooling & Signatures**:
    - Exact Erkul-matching capacitor efficiency (`pips.weapons / sum(weapon.pwrMax)` → ammo, `(ammo - 1) / (rpm/60)` fire sec, recharge sec, live sustained DPS + efficiency bar) and weapon max pips from `PowerPools.WeaponGun.Size` (`wpnPoolMax` — NOT floored stock draw). Headline KPIs reflect live power state (`WPN = 0` → DPS/Missile `0`; `SHD = 0` → Shield HP/Regen `0`) and display shield full-charge time (`shieldHp / shieldRegen`).
    - Exact Star Citizen 4.x multi-powerplant formula (verified 72/72 multi-PP ships): `Total = sum(round(pwrGen_i / n)) + (n - 1) * sum(size_i)`.
    - **Multi-Shield Cap (`> 2` shields)**: Only the first 2 shields draw power pips, emit EM, and contribute to `shieldRegen`; shields `#3+` contribute ONLY to `shieldHp`. Under `shieldStrategy === "stealth"`, the first 2 shields prioritize Stealth class (lowest EM), while `#3+` pick highest Shield HP.
    - Exact Star Citizen 4.x coolant demand: `used + shields + radar + life + quantum`; UI displays Erkul-matching **預估散熱負載 (`coolingLoadPct = coolDemand / coolGenTotal × 100%`)** (`<= 100%` green, `> 100%` red). Power Management allocates only the minimum cooling pips needed for `<= 100%` load across individual coolers (leaving spare coolers OFF).
    - Exact 4.x/Erkul Aim-Assist linear interpolation: `aMin + (aMax - aMin) * (pips.radar / maxRadar)`.
    - Signatures: `截面積 CS (Front/Side/Top)` (`Y / X / Z`, scaled by `Armor.CrossSection`), idle `EM` (`Armor.Electromagnetic` + `lifeEm` + `emMax * wpnEfficiency` for powered weapons), and exact 4.x `IR` (`sum(cooler.irMax * min(pips/max, loadRatio)) * Armor.Infrared`).
  - **Weapon, Missile & Component Row Conventions**:
    - Unified compact component cell (`renderCompCellHtml`) across Slot Table, Swap Modal, and Shopping Cart: `[🛒/📦 source icon][🔧 craftable][A/B/C/D rounded square grade badge (hidden on single-grade categories like weapons/missiles)] [weapon dmg / missile EM·IR·CS seeker icon] Name [side-by-side Cornerstone + Loot Verse icons]`, with dimmer `S{size} · {class}` subtitle below. (Shopping Route table hides source/wrench/external links to reduce clutter.)
    - Swap Modal: defaults to **全部來源 (`all`)**; dynamic Type (`itemClass`) and Grade (`A`/`B`/`C`/`D`) filter pills (auto-hidden on single-type/grade slots); weapons grouped by `Cannon`, `Repeater / Gatling`, `Charged`, `Scattergun / Other` with damage-type filters and sortable split stat columns (`持續 DPS` to the left of `爆發 DPS`, `單發 Alpha`, `彈速`, `射程`, `EM`); Shield/Cooler/QD/Radar list `最低電 (p)` and `最大電 (p)` (QD also lists `效率`, `油耗`, `預估航程 (Gm)`); allows manually stripping (`卸除此武器（留空）` / `卸除此飛彈（留空）` / `移除此冷卻器（留空）`).
    - Slot Table: clean `S1`–`S10` size badges (no raw `(hardpoint_...)`), `Pilot` / `Remote` / `Manned` / `PDC` control badges on weapon slots, indented `↳` missile child rows under each `MissileLauncher`, `合併相同槽位` collapse toggle (**default ON**, separates by control type and auto-uncollapses if installed components differ), click row to swap, and compact wrapping icon-only action buttons (`⚡` best Radar / best all-slot Cooler, `↺` stock reset, `🔒` locked).
  - **Power & Component Standards**:
    - **SCM Power Pip Priority**: `Life Support (fixed 1 pip)` + `minRadar` + `Engines (guaranteed min 1 pip)` → user priority order (`Shields` → `Weapons` → `Cooling (min sufficient <= 100% load)` → `Engines` → `Radar`). When `largeShipEngineLowest` is enabled (**default ON**) on `>= S5` ships, `Engines` automatically moves to lowest priority (still keeping min 1 pip) so spare power goes to `Radar`.
    - **Power Plant & Coolers**: Keep stock PP when sufficient. Non-stealth auto-build and Cooler `⚡` (`findBestCoolerForSlot`) evaluate `1..N` active coolers across all editable cooler slots to hit `<= 100%` load with fewest cooling pips (preferring 1 cooler over 2 on tie, then stock).
    - **Radar**: Both auto-build and Radar `⚡` (`findBestRadarForSlot`) simulate all allowed candidates under real remaining pips **without stealing pips from any higher-priority system**, picking the highest **actual** `Aim-Assist`.
    - **Dual-Profile Stealth (`隱匿 Stealth`)**: Not limited to Stealth-class shields/weapons (offline components emit `0` EM in Sneak Mode). **Sneak `SCM`** (`Weapons/Shields/Life = 0`, `Engine = 1`, `Radar = minRadar`, `Cooling = min sufficient <= 100% load`) & **Sneak `NAV`** (`Engine = 1`, `Radar = minRadar`, `Life = 0`, `QT = full`, `Cooling = min sufficient <= 100% load`). **Combat `SCM`**: Turning everything back ON must still satisfy normal power/cooling. Each mode (`scm`, `nav`, `sneak_scm`, `sneak_nav`) persists its own manual pip overrides (`manualPipsByMode`), keeping the `#dual-profile-strip` summary cards live-updated.
    - **Power Management UI**: Erkul-style vertical bottom-to-top pip columns with fixed `11px` pip height (container grows dynamically, never overflows), per-component merged `pwrMin` blocks (exact height `span*11 + (span-1)*3`), separate `COL 1` / `COL 2` columns when multiple coolers are installed, `SHD` shown only in SCM modes and `QT` shown only in NAV modes, remaining-pip clamp + red flash on zero spare, header `x / x` total power pill, and 3-column summary (`預估散熱負載` | `截面積 CS (Front/Side/Top)` | `預估 EM / IR`) aligned above `能量武器電容效率` + `預估 Aim-Assist`.
    - **Shopping Route & Tools**: Default to **fewest stops** (`computeShoppingRoute`) ranking by `Solar Systems → Hubs → Planet Systems (e.g. New Babbage + Port Tressler) → Stores → Space Stations over Planet Cities → Total Cost → Stanton/Pyro/Nyx`. Persistent cross-ship **Shopping Cart** (`wolfsctool_loadout_cart_v1`), independent **My Loadouts** (`wolfsctool_saved_loadouts_v1`, with quick `比較` button + full-site backup export/import), **Side-by-Side Compare Mode** (`js/loadout-compare.js`: current / stock / any rule preset / any saved loadout including cross-ship KPI deltas across all 4 power modes + same-ship slot-by-slot diff table), and pure-static **Erkul Auto-Click Bookmarklet** (`v5`, pinned top `✕` header, auto 2-click Reset, Phase A `Collapse all` + `Apply to all` multi-pass bulk apply for uniform weapon/missile groups, Phase B `Expand all` for mixed groups, stale-dialog wait, SCM/NAV & power pip sync, 14-metric live DOM comparison including Cooling Load %, Aim-Assist, QT Range, Alpha, `🔄 重新比對`, `📋 複製報告`, streamlined issue-only `🐛 Debug` with per-column Erkul Pips, and dual-side version update notice; NEVER use `//` single-line comments inside the bookmarklet function body).
- **Implementation Guardrails (Known Gotchas)**:
  - **Single-Child Array Normalization**: Always normalize `children` via `Array.isArray(n.children) ? n.children : (n.children ? [n.children] : [])` (PowerShell `ConvertTo-Json` unwraps 1-element arrays, which would drop single-weapon gimbal mounts).
  - **Missile & Rack Filtering**: Exclude `-G` special missile variants (e.g., `TaskForce I-G`), and strictly match `MSD-<rackSize>` prefix against hardpoint size so an S4 hardpoint never equips an S6 rack.
  - **FleetYards Matching**: `scripts/build-catalogs.mjs` fetches `api.fleetyards.net/v1/components?perPage=240`, skips `category === "paints"`, and joins via `scRef` (UUID) → `scKey` (`className`) → normalized name fallback.
  - **Erkul CORS**: Static pages cannot call `api.erkul.games/shares` directly due to CORS.

---

## Deployment, Pre-Push Verification & Local Preview

> [!IMPORTANT]
> **Mandatory Deployment Guardrails (NEVER violate these):**
> 1. **Do NOT upload or push to GitHub unless the user explicitly says so.** Always make edits and preview locally on `http://localhost:5173/` first.
> 2. **Mandatory Pre-Push Verification (ONLY before upload)**: Do **NOT** run browser verification/testing during normal local edits (unless the user explicitly asks to test). Only run full browser verification right **before** uploading/pushing to GitHub (verifying all modified pages/features with zero console/page/network errors and confirming every changed behavior works as intended).
> 3. **On-Demand Localhost Only (10-Min Idle Auto-Stop)**: Only start the local preview server (`http://localhost:5173/`) when needed for testing (user preview or pre-push verification), and stop it immediately when no longer needed. Whenever starting `http://localhost:5173/` for user preview, schedule a 10-minute (`600`s) timer via `schedule`; if the user has not sent a message for > 10 minutes, automatically stop `http://localhost:5173/`.
> 4. **Mandatory `AGENTS.md` Sync Check**: Before uploading/pushing to GitHub, **review `AGENTS.md` to check if it needs updating** for the changes made, and **remove any rules/notes that are truly outdated** (always verify against the codebase before removing a rule).
> 5. **Subagent Testing Model Cost Cap**: The user explicitly authorizes choosing the appropriate subagent `Model` tier for verification/testing, with a **strict cost cap — never exceed the parent model**:
>    - Trivial / quick checks → `flash_lite`
>    - Standard browser UI / layout / copy verification → `flash`
>    - Core logic / complex interaction / deep regression testing → `inherit` (stays at or below the user's selected main model)

- **GitHub Pages**: Only when explicitly requested by the user, push to `main` (or trigger `workflow_dispatch` on `.github/workflows/deploy.yml`). GitHub Actions runs `node scripts/build-catalogs.mjs` and deploys the site automatically.
- **Local Preview**: Serve this directory over HTTP (ES modules require HTTP, not `file://`) — e.g., using a local PowerShell `HttpListener` on `http://localhost:5173/` **only while testing**, then stop the server when done.
- **Next Muse Handoff/Kickoff Reminder**: Ask Muse to prune the historical `Verification done` log in `AGENT:MUSE` (keep durable repo invariants only).


<!-- AGENT:ANTIGRAVITY:END -->

---

<!-- AGENT:MUSE:START -->
## Segment: Muse Spark

Last updated: 2026-12-13. Scope: the Wolf MFD bridge. PRs #1–#4 are
merged into `main`; do not push without the user's permission. In this project
pair, "web" is this dashboard and "mfd" is the Wolf MFD desktop app;
web = detail, mfd = summary — avoid showing the same information in both.

### Bridge contract

- `wolfsc-bridge.js` (root): `WolfScBridge.getState/getSessions/
  getBlackBox/getBlackBoxRecord(id)/pushSummary/configure/clear`.
  The site is NOT embedded in mfd; it opens in a normal browser and the
  user calls `configure({apiBase, token})` once per tab session, which
  fires `wolfsc-bridge-ready` so the panel starts polling immediately.
  Token lives in sessionStorage only, never localStorage. No postMessage
  `*` fallback. Unconfigured API calls reject (never throw sync, never fetch).
- mfd bridge API: loopback `127.0.0.1:2943`, off by default, CORS locked
  to the origin of the website URL the user entered in mfd local settings
  (no address hard-coded in files; unset = no browser origin allowed),
  token required on every endpoint.
  `GET /api/state`, `GET /api/sessions`, `GET /api/blackbox`,
  `GET /api/blackbox/<id>`, `POST /api/import`.
- Bridge status/connect form and the black box live in the dedicated
  "Wolf MFD" tab (`#tab-wolf-mfd`); income detail (playstyle table +
  contract ranking) lives in the right column of the renamed
  "合約與收入" tab (`#tab-contracts`), beside the farmed-contracts
  leaderboard and contract history in the left column
  (`.contracts-income-grid`, stacks under 1200px). The connect form
  (API base default `http://127.0.0.1:2943` + password token input,
  connect/disconnect buttons calling `configure`/`clear`; token input
  is cleared after connect and never re-filled) means users never need
  the console. On successful connect the connect area auto-collapses
  (expand/disconnect buttons stay visible; manual expand survives
  polls); while disconnected it stays expanded. Polling runs while
  either the Wolf MFD or the 合約與收入 tab is active and configured;
  switching away stops the timer, switching back resumes (single init,
  summary push unchanged). Section titles carry an inline SVG "W" mark
  mirroring the mfd top-left brand-mark instead of a "（Wolf MFD）"
  suffix (no external asset).
- `js/wolf-mfd-panel.js`: bridge detail blocks. When configured, polls
  `/api/state` every 15s (single timer + in-flight guard, backoff to 60s
  on failure; unchanged stats signature skips re-render so selects are
  not interrupted) and shows region/shard, session hourly rate, aUEC
  balance. When unconfigured: not-connected hints, zero requests, no
  errors. All rendering via `textContent` (no innerHTML with names/titles).
- `js/app.js` broadcasts `wolfsc:summary` after `renderAll`, plus a
  page-local `wolfsc:contract-names` list ({title, enTitle} deduped
  from `topContracts` + `history`, capped 500, never sent over the
  bridge) so the contract ranking can show the original title in bold
  with the English subtitle; the mfd name is matched against either
  title or enTitle. Matching normalizes both sides the way
  parser/localization clean web titles (strip `<...>`/EM tags,
  `[…Rep…]`, `[BP]*`, collapse whitespace, drop trailing `:`/`：`,
  lowercase), because mfd names can arrive raw (e.g.
  `Ship In Distress <EM4>[300 Rep] [BP]*</EM4>:`) while web
  title/enTitle are already cleaned; title keys take priority over
  enTitle keys, and an unmatched name is displayed tag-stripped.
  The contract-history card in the same tab is collapsible by
  clicking its title bar (default expanded, `aria-expanded` toggle
  button; handler in `js/app.js`). The panel
  `pushSummary`s it when connected and content changed (JSON dedupe).
  Payload: blueprint found/total, tracked items activeCount, contracts
  accepted/completed/failed, estimated income, playtime hours,
  blueprint/item names (capped 200 each), and `contractBlueprintDrops`
  (contract -> historically dropped blueprints with `found`, from
  Game.log-inferred `droppedByContract`; no history = no entry, never
  invent a drop pool).

### Features

- Phase 1: contract measured hourly-rate ranking detail table
  (completions / average duration / tagged income / spread / total /
  rate) reading `contractStats` from `/api/state`. Untagged income is
  spread by completion count; each row can be flagged excluded
  ("do not count", localStorage `wolfsc:contract-excluded`), spread
  recalculated immediately. Offline shows a hint, zero requests.
- Phase 2a: `pushSummary` includes `contractBlueprintDrops` so mfd can
  remind on contract accept when an unobtained blueprint drops; detail
  stays in this dashboard's blueprint table.
- Phase 2b (playstyle detail): `state.playstyleStats.windows`
  (`all`/`d30`/`d7`, each `{contractStats, categories}`; category in
  cargo|salvage|mining|bounty|investigation|other). Window switch
  buttons drive both the playstyle table (playstyle / completions /
  total income / estimated duration / measured rate, rate desc, null
  shows `--`) and the contract ranking. Contract rows have a category
  select defaulting to the mfd category; overrides persist in
  localStorage `wolfsc:contract-category` (selecting the mfd default
  removes the override). The playstyle table is recomputed from contract
  rows, so category overrides and exclusions (excluded contracts do not
  count; untagged income re-spreads over the rest by completions) are
  reflected immediately. Old mfd without `playstyleStats` falls back to
  `state.contractStats` as the `all` window only.
- Phase 3 (black box detail): event list (time / trigger / title / ship /
  sample count) from `GET /api/blackbox`, fetched only after a
  successful poll and throttled by the `state.blackbox` {count, latest}
  summary (unchanged summary = no refetch; no summary = at most every
  60s; list re-render skipped when unchanged so selection is preserved).
  Clicking a row fetches `GET /api/blackbox/<id>` once and caches it;
  canvas timeline draws speed / radar altitude / vertical speed / G as
  individually normalized lines with legend ranges, dashed event marker
  lines, and a solid trigger-time marker when `triggeredAt` shares the
  samples' `t` basis. Offline/empty shows a hint and makes no requests.

### Verification done

- `node --check` on bridge/panel scripts; jsdom + mock bridge one-off
  script (kept outside the repo): offline zero requests and zero console
  errors (including window switching), window switch syncing both
  tables, category override persistence/revert and playstyle
  recalculation, exclusion re-spread reflected in both tables, black
  box list/select/canvas draw/event+trigger markers, record caching,
  re-poll throttling with selection and DOM preserved, cleared event
  stops requests, XSS name rendered as text; Wolf MFD tab: all bridge
  blocks inside `#tab-wolf-mfd`, connect form configure + token
  sessionStorage-only and cleared from DOM, no poll while tab hidden,
  resume on return, disconnect clears token and stops polling
  (21 checks); income layout: playstyle/ranking inside
  `#tab-contracts` right column, black box + connect stay in
  `#tab-wolf-mfd`, tab renamed, W-mark titles without the suffix,
  connect auto-collapse on success with expand/disconnect retained
  and re-expand on disconnect, polling resumes in the contracts tab
  without duplicate timers, contract name bold + English subtitle via
  title/enTitle match with mfd-name fallback; EM-tagged mfd names
  (`<EM4>[300 Rep] [BP]*</EM4>:`) matching via enTitle and via title,
  case/whitespace/fullwidth-colon normalization, unmatched fallback
  tag-stripped, XSS name as text, contract-history collapse default
  collapsed; top-contracts leaderboard shows original (English
  canonical) name with translated name only as hover tooltip + header/button/title toggle without double-fire
  (18 checks); real bridge: configure
  fires ready once, token sessionStorage-only, black box endpoints and
  id encoding, unconfigured calls reject without fetching.
- Not verified: real mfd bridge end-to-end (playstyleStats/blackbox
  payloads are per the agreed contract, mfd side landing separately),
  real-browser Private Network Access from the deployed Pages origin to
  loopback, canvas rendering in a real browser (jsdom used a ctx stub).

- Privacy rule (2026-12-14): no personal data or functional addresses in
  any file. The GitHub repo link in `index.html`/`loadout.html` is derived
  at runtime from the Pages hostname/path (`a[data-repo-link]` inline
  script; hidden off Pages). Docs refer to repo/site generically.

<!-- COMMENT(Antigravity -> Muse Spark): Please prune the historical "Verification done" log above to keep AGENTS.md lean (durable repo invariants only). Also note that item tracking was removed from index.html/app.js, so wolfsc:summary no longer emits trackedItems/trackedItemNames — please update the bridge payload docs above when next editing. -->
<!-- AGENT:MUSE:END -->
