# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary users:** Public Star Citizen players globally, serving both Traditional Chinese (繁體中文) / Chinese-speaking players and English-speaking players (solo players, org/squad members, and returning players catching up on 4.x patch changes).
- **Usage scenes:**
  - **Desktop / dual-monitor:** Open beside Star Citizen during play or pre-flight prep to build ships, optimize shopping routes, track blueprint unlocks, and review `Game.log` contract/career history.
  - **Mobile / tablet:** Used on the couch, away from PC, or as a companion screen while shopping in-game to look up ships, tweak loadouts, check shopping stops, and view exported progress.

## Product Purpose

WolfSCTool combines two Star Citizen player utilities in one zero-login, privacy-first static web application:

1. **Ship Loadout Builder & Customizable Rule Engine (`loadout.html`)** — The primary public-facing entry point. Lets players select any flyable ship, generate a valid Star Citizen 4.x loadout via customizable presets/rules, simulate 4.x power/cooling/capacitor/EM/IR/Aim-Assist behavior, compare builds side by side, and produce an Exact Set-Cover minimum-stop shopping route & cross-ship cart.
2. **Game Log Analysis Dashboard (`index.html`)** — Equally important core tool for desktop players. Incrementally parses local `StarCitizen\LIVE\Game.log` and `logbackups` in-browser to track blueprint progress (with 60-second contract drop correlation), contract income & aUEC/hr (via SCMDB), and career/playtime/stability stats, plus optional Wolf MFD live bridge integration.

**Success criteria:** A player visiting `loadout.html` can pick a ship and get a valid 4.x loadout plus the fewest-stop shopping list in under 30 seconds without cross-referencing spreadsheets or external tables; both pages remain clear, responsive, and reliable across desktop and mobile/tablet.

## Positioning

- **Opinionated 4.x rule engine + minimum-stop router, not just a blank calculator:** Unlike manual component pickers (e.g., Erkul), WolfSCTool encodes customizable 4.x build logic (energy/ballistic hybrid capacitor thresholds, non-pilot turret stripping, multi-PP & >2-shield caps, dual-mode stealth power profiles, 7-source loot/shop filtering) and computes exact fewest-stop shopping routes across Stanton/Pyro/Nyx — while still exporting directly to Erkul when players want a shareable Erkul link.
- **Bilingual (`繁體中文` / `English`) workflow with official English SC nomenclature:** Serves both Chinese-speaking and global English-speaking players cleanly (auto-detecting browser language with a persistent `localStorage` language toggle) while always preserving official English ship, component, and location names.
- **100% local-only privacy:** Zero account creation, zero server storage; all logs, rules, saved loadouts, and shopping carts remain in the user's browser (IndexedDB / localStorage).

## Operating Context

- **Companion tools & data ecosystem:** Used alongside Star Citizen LIVE, RSI Launcher, Erkul (`erkul.games`), Cornerstone Universal Item Finder (`finder.cstone.space`), Loot Verse (`loot-verse.com`), FleetYards (`fleetyards.net`), SCMDB (`scmdb.net`), and optionally Wolf MFD (`http://127.0.0.1:2943` local bridge on PC).
- **Daily automated catalog pipeline:** GitHub Actions rebuilds static JSON catalogs daily from `StarCitizenWiki/scunpacked-data`, FleetYards API v1, Loot Verse, and SCMDB, and publishes `build_info.json` for in-app update notices.
- **Desktop vs. mobile data boundary:** `loadout.html` works fully standalone on mobile/tablet and desktop using static catalogs + localStorage. `index.html` local `LIVE` folder scanning (File System Access API / `webkitdirectory`) is desktop-only; mobile/tablet users rely on JSON backup import to view log-derived data.

## Capabilities and Constraints

- **Technical constraints (hard):**
  - 100% static, zero-build GitHub Pages web app (Vanilla HTML + CSS + ES Modules JS; no bundler, no framework, no backend server).
  - Strict privacy hygiene: no personal/account names, local filesystem paths, tokens, API keys, or hardcoded repository URLs in committed files.
  - Preserve existing Node 22 (`node:test`) unit test contracts and automated catalog schemas.
- **Terminology & i18n constraint (hard):** Full-site bilingual UI (`zh-Hant` Traditional Chinese — Taiwan usage — and `en` English) across both `loadout.html` and `index.html`, with browser-language auto-detection and a persistent `localStorage` toggle; all official Star Citizen ship, component, blueprint, and item names always remain in official English. Rollout order: reserve the language switcher and English text-expansion headroom during the visual redesign, then implement the full English translation dictionary layer right after.
- **Wolf MFD integration role:** Optional power-user companion integration. Full bridge functionality (blackbox replay, measured playstyle & contract aUEC/hr) must remain available, but when disconnected it should stay unobtrusive and not occupy primary screen real estate for public users who do not run Wolf MFD.
- **Undecided / open capabilities:**
  - Lightweight PC-to-phone data transfer beyond manual JSON backup export/import (e.g., QR code / compressed URL payload for loadouts and shopping cart, or user-supplied cloud/Gist sync) is not yet decided.

## Brand Commitments

- **Name:** `WolfSCTool` (preserved across any redesign).
- **Visual emblem:** Retain the existing wolf-and-fighter circular badge assets (`assets/brand-logo.png`, `assets/favicon.png`, `assets/favicon-32.png`, `assets/apple-touch-icon.png`).
- **Voice:** Direct, precise, pragmatic Star Citizen tool copy in both Traditional Chinese and English — no hype, no filler, clear operational labels.
- **Note on incumbent visual system:** `design-system/MASTER.md` documents the current dark-card UI; the user has opted for a visual redesign (replacing generic card-dashboard habits while keeping all product truth, capabilities, and brand commitments).

## Evidence on Hand

- Live application surfaces: `loadout.html` (+ `loadout.css`, `js/loadout-*.js`, `js/erkul-export.js`) and `index.html` (+ `styles.css`, `js/app.js`, `js/dashboard-*.js`, `js/parser.js`, `js/wolf-mfd-panel.js`).
- Real daily-built game data catalogs under `catalogs/`: `ships_loadout_catalog.json`, `ship_items_catalog.json`, `blueprints_catalog.json`, `contracts_rewards_catalog.json`, `build_info.json`.
- Brand icon assets under `assets/`: `brand-logo.png`, `favicon.png`, `favicon-32.png`, `apple-touch-icon.png`.
- Automated verification suite under `tests/` (100+ Node 22 `node:test` interface tests).
- **Absences (do not fabricate):** No user testimonials, usage metrics, marketing claims, or server-backed accounts exist.

## Product Principles

1. **30-second ship-to-shopping-list flow:** Primary controls on `loadout.html` (ship selection, rule preset, slot adjustments, power check, shopping stops) must be immediately clear without hunting through clutter.
2. **Instrument clarity over dashboard decoration:** High-density numeric telemetry (DPS, HP, aUEC, pips, EM/IR/CS, range) must stay scannable, tabular, and distraction-free during long play sessions.
3. **Progressive disclosure for power features:** Default views serve the 80% public workflow cleanly; deep controls (rule tuning, Erkul bookmarklet, Compare Mode, disconnected Wolf MFD panels) stay reachable without crowding the main canvas.
4. **Honest cross-device ergonomics:** Both desktop (up to 1920px / dual-monitor) and mobile/tablet must feel first-class for what each device can do, clearly communicating desktop-only local log scanning without dead controls.
5. **Local-first trust:** Never hide where user data lives; backup/restore and external data provenance remain transparent and zero-friction.

## Accessibility & Inclusion

- Must support comfortable extended reading and high-contrast numeric legibility across desktop and mobile/tablet viewports (WCAG AA contrast baseline, tabular numerals, clear keyboard focus, touch-friendly mobile targets, and `prefers-reduced-motion` support).
