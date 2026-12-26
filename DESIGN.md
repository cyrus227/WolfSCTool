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

<!-- impeccable:design-map -->
Name: WolfSCTool
Colors: canvas-obsidian #0b0e13, surface-hull #11161f, surface-raised #171d28, surface-hover #1d2533, border-hairline #232c3d, border-strong #324058, text-primary #eef2f8, text-secondary #a5b4cc, text-muted #8a9bb5, accent-steel #3158e8 (+10 more in the frontmatter)
Fonts: IBM Plex Sans (brand, section-heading, body, label); JetBrains Mono (telemetry-value, mono-data)
Type sizes: brand 16px, section-heading 12.5px, telemetry-value 19px, body 13.5px, mono-data 12px, label 11px
Spacing: xs 4px, sm 8px, md 12px, lg 14px, xl 20px
Radius: xs 2px, sm 3px, md 4px, lg 6px
North Star: "The Hangar MFD Engineering Console"
Don't:
- Don't use `border-left: 3px` side-tabs on rounded containers or `4px × 14px` vertical bars before every heading.
- Don't nest bordered cards inside bordered cards (`table-wrap` card inside `panel-card`, or boxed `pip-list` inside `panel-card`).
- Don't use OS emojis (`📂`, `🛒`, `⚙`, `⚡`, `💾`, `⚖`, `✨`) as UI button icons or `alert()` dialogs for hints.
- Don't place `#ffffff` text on `#5b7cfa` (`3.7:1` fails AA) or `#757575` placeholders on `#20242e` (`3.4:1` fails AA); use `#3158e8` (`5.6:1`) and `#8a9bb5` (`5.2:1`).
- Don't ship mouse-only interactive elements (`onmousedown`-only dropdowns, `tr.onclick` without keyboard support, or modals without `Escape` close).
Do:
- Do enforce `min-width: 0` on all CSS Grid and Flex containers that wrap tables or scrollable panels.
- Do use unified `15px–16px` inline SVG icons (`stroke-width="1.65"`) for all UI chrome, keeping official external brand marks (`Cornerstone`, `Loot Verse`, `assets/brand-logo.png`) clean.
- Do apply `font-family: var(--font-mono); font-variant-numeric: tabular-nums;` to every numeric telemetry value, stat cell, pip count, and aUEC amount.
- Do protect destructive or state-wiping actions (`清空購物車`, `還原預設`, `覆寫`, `刪除`, preset switch over custom tweaks) with 2-step inline confirmation or a 5-second Undo toast.
- Do design fluid/wrapping widths so `zh-Hant` labels can expand 1.6x into `en` without clipping or wrapping buttons onto two lines.
Components (3): Buttons (`.btn`), Live Telemetry Strip, Fixed Viewport Toast
Map: assets/brand-logo.png
Full: .impeccable/design-full.md (read a section when you need its detail)
