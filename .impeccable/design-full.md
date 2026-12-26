---
name: WolfSCTool
description: Star Citizen Hangar & MFD Precision Instrument design system for WolfSCTool (loadout.html & index.html)
colors:
  canvas-obsidian: "#0b0e13"
  surface-hull: "#11161f"
  surface-raised: "#171d28"
  surface-hover: "#1d2533"
  border-hairline: "#232c3d"
  border-strong: "#324058"
  text-primary: "#eef2f8"
  text-secondary: "#a5b4cc"
  text-muted: "#8a9bb5"
  accent-steel: "#3158e8"
  accent-steel-hover: "#274ad0"
  accent-line: "#5b82ff"
  accent-text: "#8fb0ff"
  accent-fg: "#ffffff"
  status-cool-fill: "#22c55e"
  status-cool-text: "#6ee7a0"
  status-warn-fill: "#f59e0b"
  status-warn-text: "#fcd34d"
  status-alert-fill: "#dc2626"
  status-alert-text: "#fca5a5"
typography:
  brand:
    fontFamily: "IBM Plex Sans, Noto Sans TC, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "0.02em"
  section-heading:
    fontFamily: "IBM Plex Sans, Noto Sans TC, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "12.5px"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "0.05em"
  telemetry-value:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Consolas, monospace"
    fontSize: "19px"
    fontWeight: 700
    lineHeight: 1.2
    fontFeature: "'tnum' 1"
  body:
    fontFamily: "IBM Plex Sans, Noto Sans TC, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "13.5px"
    fontWeight: 400
    lineHeight: 1.5
  mono-data:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.4
    fontFeature: "'tnum' 1"
  label:
    fontFamily: "IBM Plex Sans, Noto Sans TC, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0.03em"
rounded:
  xs: "2px"
  sm: "3px"
  md: "4px"
  lg: "6px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "14px"
  xl: "20px"
components:
  button-primary:
    backgroundColor: "{colors.accent-steel}"
    textColor: "{colors.accent-fg}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "32px"
  button-primary-hover:
    backgroundColor: "{colors.accent-steel-hover}"
  button-secondary:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "32px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.md}"
    padding: "0 11px"
    height: "32px"
  panel:
    backgroundColor: "{colors.surface-hull}"
    rounded: "{rounded.lg}"
    padding: "12px 14px"
  input-field:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "36px"
  telemetry-strip:
    backgroundColor: "{colors.surface-hull}"
    rounded: "{rounded.lg}"
    padding: "10px 14px"
---

# Design System: WolfSCTool

## Overview

**Creative North Star: "The Hangar MFD Engineering Console"**

WolfSCTool is an Operate-mode instrument panel for Star Citizen players — built to feel like an authentic, quiet engineering console in a ship hangar rather than a generic dark SaaS admin dashboard. Every pixel serves fast numeric scanning, 4.x power/cooling verification, and zero-friction shopping execution across both dual-monitor desktops and companion mobile/tablet screens.

Visual restraint is the core discipline. Instead of rounded cards stacked inside cards, rainbow chart accents, glowing sci-fi cliches, or OS emojis masquerading as icons, the interface uses obsidian-carbon hull surfaces, crisp hairline (`1px`) structural divisions, tabular monospace telemetry, and a single WCAG AA-verified steel-blue primary accent. Semantic status colors are reserved strictly for live engineering states (cooling health, radar/warning thresholds, overload/destructive alerts).

**Key Characteristics:**
- **Instrument-grade clarity:** Flat, hairline-bordered panels with zero nested card boxes and zero decorative drop shadows.
- **Restrained 3-tone telemetry:** Steel Blue for primary systems/actions, Emerald for cooling/optimal states, Amber for radar/budget/caution, Red for overload/destructive states.
- **Unified 16px vector iconography:** Consistent `1.65px`-stroke inline SVG icons across all chrome; zero OS emojis in buttons or headings.
- **Bilingual-ready layout:** Flexible widths and compact header chrome engineered for both `zh-Hant` and `en` text expansion (up to 1.6x).

## Colors

Deep obsidian-carbon neutrals establish a fatigue-free dark canvas while every foreground/background pair clears WCAG AA (`>= 4.5:1` normal text, `>= 3:1` large text/UI components).

### Primary
- **Accent Steel** (`#3158e8`): Primary CTA fill (`#ffffff` foreground achieves `5.6:1` WCAG AA) and active segmented controls.
- **Accent Steel Hover** (`#274ad0`): Primary CTA hover state (`6.8:1` contrast with `#ffffff`).
- **Accent Line** (`#5b82ff`): Active focus rings, selected borders, subtle MFD corner ticks, and active system power pips (`WPN`, `SHD`, `ENG`, `QT`, `LIF`).
- **Accent Text** (`#8fb0ff`): High-contrast interactive text, active preset labels, and size/patch tags on dark surfaces (`8.2:1` on `#11161f`).

### Semantic Status
- **Status Cool Fill / Text** (`#22c55e` / `#6ee7a0`): Cooling pips (`COL`), `<= 100%` cooling load, `>= 95%` capacitor efficiency, positive comparison deltas, and unlocked/shop-available badges.
- **Status Warn Fill / Text** (`#f59e0b` / `#fcd34d`): Radar pips (`RAD`), aUEC budget totals, `Pilot` hardpoint tags, and caution alerts.
- **Status Alert Fill / Text** (`#dc2626` / `#fca5a5`): `> 100%` cooling overload, zero-spare power warnings, negative deltas, and destructive confirmations.

### Neutral
- **Canvas Obsidian** (`#0b0e13`): Page canvas and recessed pip bay / drawer context wells.
- **Surface Hull** (`#11161f`): Primary structural panels, sticky telemetry strip, and dialogs/drawers.
- **Surface Raised** (`#171d28`): Inputs, table headers, secondary buttons, and swap options.
- **Surface Hover** (`#1d2533`): Row hover and interactive surface feedback.
- **Border Hairline / Strong** (`#232c3d` / `#324058`): Structural `1px` dividers and interactive control outlines.
- **Text Primary / Secondary / Muted** (`#eef2f8` / `#a5b4cc` / `#8a9bb5`): Primary labels/values, secondary descriptions, and table headers/placeholders (`#8a9bb5` on `#171d28` clears `5.2:1` WCAG AA).

### Named Rules
- **The One-Accent Rule.** Only one primary CTA (`#3158e8`) is permitted per visual zone; secondary utilities (including Erkul export, Compare, Save, and per-row table actions) use secondary or ghost styling.
- **The Three-Tone Pip Rule.** Power Management pips use at most three active hues: Steel Blue (`#5b82ff`) for core systems (`WPN`/`SHD`/`ENG`/`QT`/`LIF`), Emerald (`#22c55e`) for Cooling (`COL`), and Amber (`#f59e0b`) for Radar (`RAD`) — never 7-color rainbow columns.
- **The Zero-Opacity-Decay Rule.** Never dim readable text via `opacity < 0.7` (e.g., removed slots or done cart rows); use `--text-muted` + strikethrough or subtle surface tint so contrast never drops below WCAG AA.

## Typography

**Primary Sans (`IBM Plex Sans`, `Noto Sans TC`, system fallback)** carries all UI headings, controls, and Traditional Chinese / English prose; **Data Monospace (`JetBrains Mono`, `ui-monospace`)** carries every numeric readout, size badge, pip counter, and telemetry metric with `font-variant-numeric: tabular-nums`.

### Hierarchy
- **Brand** (`700`, `16px`, `1.25` line-height, `0.02em` tracking): Topbar `WolfSCTool` wordmark beside the circular `assets/brand-logo.png` emblem.
- **Section Heading** (`700`, `12.5px`, `1.3` line-height, `0.05em` tracking, uppercase in English): Panel headers without left-bar pseudo-elements.
- **Telemetry Value** (`700`, `19px`, `1.2` line-height, `tabular-nums`): Primary numbers in the Live Telemetry Strip (DPS, Shield HP, QT Range, Cooling %, Budget aUEC).
- **Body** (`400 / 600`, `13.5px`, `1.5` line-height): Component English names (`600`), table text, and form controls.
- **Mono Data** (`500 / 700`, `12px`, `1.4` line-height, `tabular-nums`): Inline slot stats, shop subtotals, pip counts, and `S1`–`S10` badges.
- **Label** (`600`, `11px`, `1.3` line-height, `0.03em` tracking): Table column headers, telemetry labels, and metadata keys.

## Layout

- **Max Container Width:** `min(96vw, 1920px)` centered with `clamp(12px, 2vw, 24px)` horizontal padding; every Grid and Flex item containing tables MUST declare `min-width: 0` to prevent horizontal track blowout.
- **Desktop (`> 1080px`):**
  1. Single-row sticky **Topbar** (brand + compact patch tag on left; `EN/繁中` toggle, Saved, Cart, and `[Log Dashboard | Loadout]` switcher on right).
  2. Full-width **Command Bar** (ship search combobox, inline ship metadata, secondary tools, and build presets).
  3. Sticky **5-Column Live Telemetry Strip** (`DPS`, `Shield HP/Regen`, `QT Range`, `Cooling / EM·IR`, `Budget / Stops`) immediately below the Command Bar.
  4. **2-Column Engineering Workspace** (`minmax(0, 1.65fr) minmax(340px, 1fr)`): Left column holds Hardpoint Slots + Shopping Route; Right column holds Power Management MFD Bay.
- **Tablet (`641px–1080px`):** Workspace stacks cleanly to 1 column (`minmax(0, 1fr)`); Telemetry Strip adapts to `repeat(3, minmax(0, 1fr))` or `repeat(2, minmax(0, 1fr))`.
- **Mobile (`<= 640px`):**
  - Sticky Topbar stays **single-row** (`<= 56px` tall): brand mark + compact page switch + Cart count + overflow menu (hiding desktop-only patch pills and Erkul bookmarklet).
  - Telemetry Strip switches to compact 2-column grid (Budget spans full width).
  - **3-Tab Segmented Workspace** (`配裝槽位 | 電力模擬 | 採購路線`) switches the active section so mobile users never scroll past 25 hardpoints to reach Power or Shopping Stops.
  - Zero page-level horizontal overflow (`scrollWidth <= innerWidth`); coarse-pointer touch targets enforce `>= 40px` height.

## Elevation & Depth

**Flat hairline layering — no drop shadows on page panels.**

- Elevation is communicated once via `1px solid var(--border)` borders and tonal surface steps (`#0b0e13` canvas → `#11161f` panel → `#171d28` raised controls/headers).
- Only floating overlays (`<dialog>` modals, Slide-over Swap Drawer, fixed viewport Toast, and autocomplete listbox) carry a structural backdrop (`rgba(5, 7, 11, 0.62)`) and crisp `1px solid var(--border-strong)` frame.

## Shapes

- **Crisp technical radii:** `6px` for outer panels/dialogs, `4px` for buttons/inputs/table controls, `3px` for compact badges/chips, `2px` for individual power pips.
- **Signature MFD Detail (replaces old left-bar side-tabs):** A subtle `10px × 10px` top-left `2px` corner bracket (`var(--accent-line)`) on the primary Command Bar only — never `border-left: 3px` on rounded cards or `::before` bars on every heading.
- **Zero nested cards:** Tables sit flush inside their parent `.panel` (`overflow-x: auto` without a duplicate outer rounded card border); pip bays span full panel width separated by top/bottom hairline rules.

## Components

- **Buttons (`.btn`):** `32px` desktop height (`40px` coarse-pointer mobile), `4px` radius, `white-space: nowrap`, unified `15px` inline SVG icon (`1.65px` stroke). Variants: `.btn-primary` (`#3158e8` fill, `#fff` text), `.btn-secondary` (`#171d28` fill, `#324058` border), `.btn-ghost` (transparent, `#232c3d` border). All variants implement `:hover`, `:focus-visible` (`2px solid #5b82ff`), `:active`, and `:disabled` (`opacity: 0.45; cursor: not-allowed`).
- **Live Telemetry Strip:** 5 hairline-divided cells sitting above the workspace, updating live with `tabular-nums` and green/red delta chips when previewing component swaps.
- **Power Management MFD Bay:** Recessed `#0b0e13` pip bay with `11px` fixed-height bottom-to-top pips (`on-sys`, `on-cool`, `on-rad`), merged `pwrMin` blocks, accessible `+`/`-` keyboard & touch steppers, capacitor efficiency bar, and 3-column signature footer (`CS`, `Aim-Assist`, `Cooling Load`).
- **Slide-over Swap Drawer & Native `<dialog>` Modals:** Unified modal/drawer layer with `Escape` close, backdrop click-to-close, focus management, and `aria-labelledby`. Swap Drawer keeps live ship headroom (`Spare Pips`, `Cool Load`, `Cap Eff`) pinned at the top; Rule Editor uses 4 focused tabs (`組件來源與採購`, `武器與飛彈`, `核心組件`, `電力與潛行`).
- **Fixed Viewport Toast:** `position: fixed; bottom: 20px; right: 20px; z-index: 200` (`bottom: 16px; left: 12px; right: 12px` on mobile) with `role="status"` / `aria-live="polite"`, supporting an inline **Undo** button for destructive or state-wiping actions.

## Do's and Don'ts

### Do:
- **Do** enforce `min-width: 0` on all CSS Grid and Flex containers that wrap tables or scrollable panels.
- **Do** use unified `15px–16px` inline SVG icons (`stroke-width="1.65"`) for all UI chrome, keeping official external brand marks (`Cornerstone`, `Loot Verse`, `assets/brand-logo.png`) clean.
- **Do** apply `font-family: var(--font-mono); font-variant-numeric: tabular-nums;` to every numeric telemetry value, stat cell, pip count, and aUEC amount.
- **Do** protect destructive or state-wiping actions (`清空購物車`, `還原預設`, `覆寫`, `刪除`, preset switch over custom tweaks) with 2-step inline confirmation or a 5-second Undo toast.
- **Do** design fluid/wrapping widths so `zh-Hant` labels can expand 1.6x into `en` without clipping or wrapping buttons onto two lines.

### Don't:
- **Don't** use `border-left: 3px` side-tabs on rounded containers or `4px × 14px` vertical bars before every heading.
- **Don't** nest bordered cards inside bordered cards (`table-wrap` card inside `panel-card`, or boxed `pip-list` inside `panel-card`).
- **Don't** use OS emojis (`📂`, `🛒`, `⚙`, `⚡`, `💾`, `⚖`, `✨`) as UI button icons or `alert()` dialogs for hints.
- **Don't** place `#ffffff` text on `#5b7cfa` (`3.7:1` fails AA) or `#757575` placeholders on `#20242e` (`3.4:1` fails AA); use `#3158e8` (`5.6:1`) and `#8a9bb5` (`5.2:1`).
- **Don't** ship mouse-only interactive elements (`onmousedown`-only dropdowns, `tr.onclick` without keyboard support, or modals without `Escape` close).
