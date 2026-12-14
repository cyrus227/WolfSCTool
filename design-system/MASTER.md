# WolfSCTool Design System (`MASTER.md`)

> **Single Source of Truth (SSOT)**：本文件定義 WolfSCTool 全站（`index.html` Game Log 儀表板、`loadout.html` 艦船配裝器、Wolf MFD 面板與所有 Modal／元件）的視覺設計規範。任何 UI 實作或修改都必須遵循本文件，禁止任意硬編碼色票、間距或字體。

---

## 1. 品牌識別與美學定位（Brand & Aesthetic Direction）

- **產品定位**：Star Citizen 專業玩家雙核心工具（Game Log 紀錄分析 ＋ 艦船配裝與規則引擎），主打長時間瀏覽不疲勞、高對比數據判讀、零干擾操作效率。
- **美學方向**：**微調深色專業工具風（Refined Dark Utility）＋ 戰術標題豎條（Tactical Left-Bar Accent）**。
  - 保留熟悉、耐看的深灰卡片與 `10px` 柔和圓角，不加入多餘科幻雜訊或過度發光特效。
  - **標誌性視覺細節（Signature Detail）**：
    1. **主控制列／焦點列左側強調線**：`border-left: 3px solid var(--accent)`（套用於艦船選擇控制列、頁面焦點摘要條）。
    2. **區塊標題豎條（Section Title Bar）**：所有主要區塊／卡片標題前統一加上 `4px × 14px` 圓角豎條（`border-radius: 2px; background: var(--accent)`），建立一眼可掃描的視覺錨點。
- **品牌資產（`assets/`）**：
  - **Header 品牌圖示**：[`assets/brand-logo.png`](../assets/brand-logo.png)（`256×256` RGBA 透明圓框徽章，保留完整黑狼＋戰機＋紅尾焰圓環，在 Header 以 `32px × 32px` 或 `36px × 36px` 呈現，搭配 `border-radius: 50%` 與極細 `1px solid rgba(255,255,255,0.12)` 外框防融邊）。
  - **瀏覽器 Favicon**：[`assets/favicon.png`](../assets/favicon.png)（`64×64`）與 [`assets/favicon-32.png`](../assets/favicon-32.png)（`32×32`），採放大裁切狼頭＋戰機＋紅尾焰設計，確保在 16px 分頁列仍具高辨識度。
  - **行動裝置主畫面圖示**：[`assets/apple-touch-icon.png`](../assets/apple-touch-icon.png)（`180×180` 完整圓形徽章）。

```html
<!-- HTML <head> 標準引用 -->
<link rel="icon" type="image/png" sizes="32x32" href="assets/favicon-32.png" />
<link rel="icon" type="image/png" sizes="64x64" href="assets/favicon.png" />
<link rel="apple-touch-icon" sizes="180x180" href="assets/apple-touch-icon.png" />
```

---

## 2. 色彩系統（Color Tokens）

所有頁面共用同一套 CSS Custom Properties（定義於 `styles.css` `:root`），嚴禁在元件樣式中寫死未收錄的色碼。

```css
:root {
  /* Surface Hierarchy */
  --bg: #111318;              /* 頁面主底色（Canvas） */
  --surface: #181b22;         /* 主要卡片／面板底色 */
  --surface-2: #20242e;       /* 次級區塊、輸入框、表格 Hover、按鈕底色 */
  --surface-overlay: rgba(17, 19, 24, 0.92); /* Sticky Header / Modal 遮罩 */

  /* Borders */
  --border: #2a2f3d;          /* 預設卡片與表格分隔線 */
  --border-strong: #3b4254;   /* 按鈕、輸入框、標籤強調邊框 */

  /* Text Hierarchy (WCAG AA >= 4.5:1 on --surface) */
  --text: #f1f5f9;            /* 主要文字、標題、數據主值 */
  --text-muted: #94a3b8;      /* 次要說明、表頭、副標（如 S3 · Civilian） */
  --text-dim: #64748b;        /* 停用文字、微弱提示（僅用於非關鍵輔助） */

  /* Primary Accent — Calm Slate Blue */
  --accent: #5b7cfa;          /* 主強調色：標題豎條、主按鈕、選中邊框、WPN/SHD/ENG Pips */
  --accent-hover: #4c6ef5;    /* 主按鈕 Hover */
  --accent-fg: #ffffff;       /* 主按鈕上文字 */
  --accent-soft: rgba(91, 124, 250, 0.16); /* 選中底色、A 級徽章底色 */
  --accent-text: #9bb1ff;     /* 深色底上高對比冷藍文字（Active Tab / A 級字） */

  /* Semantic Status Colors */
  --green: #22c55e;           /* 正常／散熱 <= 100%／電容充足／已解鎖／B 級 */
  --green-soft: rgba(34, 197, 94, 0.15);
  --green-text: #86efac;

  --amber: #f59e0b;           /* 警告／預算 aUEC／Pilot 標籤／Radar Pips／C 級 */
  --amber-soft: rgba(245, 158, 11, 0.15);
  --amber-text: #fcd34d;

  --red: #ef4444;             /* 過載／散熱 > 100%／失敗／移除／餘電不足警示 */
  --red-soft: rgba(239, 68, 68, 0.15);
  --red-text: #fca5a5;
}
```

### 色彩使用原則
- **單一主強調色**：全站互動焦點統一使用 `--accent`（`#5b7cfa`），淘汰舊版偏紫的 `--indigo`（`#6366f1`）。（實作遷移階段可保留 `--indigo: var(--accent)` 作為過渡別名，最終全面改用 `--accent`。）
- **語意色保留給狀態**：`--green` / `--amber` / `--red` 僅用於系統狀態、等級徽章（A/B/C/D）與數據警訊，不用於純裝飾。
- **對比度底線**：深底上的彩色文字一律使用對應的 `*-text` token（如 `--accent-text: #9bb1ff`），確保符合 WCAG AA 對比標準。

---

## 3. 字體系統（Typography）

採用 **Google Fonts（`display=swap`）** 搭配系統字體 Fallback，確保英文艦船／配件名稱、繁體中文介面與數據表格在 Windows / macOS / Linux 上皆有一致銳利的閱讀體驗。

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link
  href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Noto+Sans+TC:wght@400;500;600;700&display=swap"
  rel="stylesheet"
/>
```

```css
:root {
  --font-display: "IBM Plex Sans", "Noto Sans TC", -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei UI", sans-serif;
  --font-body: "IBM Plex Sans", "Noto Sans TC", -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft JhengHei UI", sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Consolas, monospace;
}
```

### 字級與數字規範
| 角色 | 字體 | 字級 | 字重 | 備註 |
|---|---|---|---|---|
| 網站品牌標題 | `--font-display` | `17px–18px` | `700` | `letter-spacing: 0.02em` |
| 頁面焦點標題（艦船名） | `--font-display` | `19px–20px` | `700` | 搭配左側 `3px` 強調線 |
| 區塊標題（Panel Title） | `--font-display` | `14px` | `700` | 必帶左側 `4px × 14px` 豎條 |
| KPI 主數值 | `--font-mono` | `22px` | `700` | 必加 `font-variant-numeric: tabular-nums` |
| 表格正文／配件名稱 | `--font-body` | `13px–14px` | `400 / 600` | 配件主名 `600`，英文原名保留 |
| 表格數值／尺寸／等級 | `--font-mono` | `12px–13px` | `500–700` | 必加 `tabular-nums`，右對齊數值欄 |
| 副標／表頭／輔助資訊 | `--font-body` / `--font-mono` | `11px–12px` | `500–600` | 色彩使用 `--text-muted` |

---

## 4. 空間密度、圓角與陰影（Spacing, Density & Depth）

採用 **平衡密度（Balanced Density）**：兼顧資訊量與長時間操作舒適度。

```css
:root {
  /* Layout & Spacing */
  --container-max: min(96vw, 1920px);
  --section-gap: 18px;
  --grid-gap: 14px;
  --card-pad: 15px 16px;
  --strip-pad: 13px 16px;
  --row-pad-y: 9px;
  --row-pad-x: 8px;

  /* Radii */
  --radius-lg: 12px;   /* Modal、外框容器 */
  --radius: 10px;      /* 標準卡片、面板、Nav 群組 */
  --radius-sm: 6px;    /* 按鈕、輸入框、內部小框、Size Badge */
  --radius-xs: 4px;    /* Grade 方形徽章（A/B/C/D）、小標籤 */

  /* Subtle Depth (No heavy drop shadows) */
  --shadow-card: 0 2px 6px rgba(0, 0, 0, 0.22);
  --shadow-modal: 0 18px 48px rgba(0, 0, 0, 0.55);
}
```

---

## 5. 核心元件規範（Component Standards）

1. **Sticky Topbar（全站共用頁首）**
   - 固定於視窗頂端（`position: sticky; top: 0; z-index: 50`），背景使用 `--surface-overlay` 搭配 `backdrop-filter: blur(10px)` 與 `1px solid var(--border)` 底線。
   - 左側：`assets/brand-logo.png` 圓形徽章 ＋ `WolfSCTool` 標題與副標。
   - 右側：頁面專屬工具列（`index.html` 搜尋欄；`loadout.html` Erkul／我的配裝／購物車）緊鄰 `[Log 儀表板 | 艦船配裝器]` 切換膠囊。
2. **區塊標題豎條（Section Heading）**
   - 所有主要區塊標題統一套用 `.panel-title::before { content: ""; width: 4px; height: 14px; border-radius: 2px; background: var(--accent); }`。
   - 主控制列（如艦船選取與預設規則列）套用 `border-left: 3px solid var(--accent)`。
3. **配件名稱格（Component Cell）**
   - 維持雙行精簡結構：
     - 第一行：`[來源圖示][🔧 可製作][A/B/C/D 圓角方形徽章] [傷害/尋標圖示] 配件英文原名 [CStone + Loot Verse 並排圖示]`
     - 第二行：`S{size} · {class}`（`11px`, `--font-mono`, `--text-muted`）
   - 採購清單表格隱藏來源圖示、扳手與外連以維持版面清爽。
4. **Power Management 電力格**
   - 單格高度固定 `11px`（不可因總格數變化而壓縮或溢出），由下往上堆疊。
   - 顏色區分：`WPN / SHD / ENG / QT / LIF` 使用 `--accent`；`COL` 使用 `--green`；`RAD` 使用 `--amber`；餘電不足警示閃爍 `--red`。
5. **互動狀態完整性**
   - 所有可互動元素必須具備明確的 `:hover`、`:focus-visible`（`2px solid var(--accent); outline-offset: 2px`）、`:active` 與 `:disabled`（`opacity: 0.45; cursor: not-allowed`）樣式。
   - 空狀態（未選船、無紀錄）、載入狀態與錯誤狀態皆需有對齊主題的提示樣式。

---

## 6. 動效原則（Motion）

- **克制、俐落**：僅在狀態切換（按鈕 hover、Tab 切換、Modal 開關、電力格變更）使用輕量 CSS transition（`140ms–200ms ease`），不加入干擾閱讀的常駐晃動或浮誇入場動畫。
- **無障礙降動效**：必須尊重使用者系統設定：
  ```css
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
    }
  }
  ```

---

## 7. 響應式斷點（PC / 平板 / 手機 RWD）

| 斷點 | 寬度範圍 | 版面行為 |
|---|---|---|
| **Desktop** | `> 960px`（最寬 `1920px`） | 4 欄 KPI、左右雙欄主內容（如槽位總覽 `1.55fr` ＋ Power Management `1fr`）、單行頂部工具列 |
| **Tablet** | `641px–960px` | KPI 縮為 2 欄、雙欄主內容改為上下堆疊、工具列允許適度換行 |
| **Mobile** | `<= 640px` | KPI 改 1–2 欄；頂部導覽與按鈕群組自然換行且無水平溢位；所有寬表格必包 `overflow-x: auto` 捲動容器；主要按鈕、Tab 與可點擊列最小觸控高度 `36px–40px` |

---

## 8. 禁止事項（Anti-Patterns）

- 禁止使用未定義於 `:root` 的硬編碼色碼或舊版 `--indigo` 紫藍漸層。
- 禁止在數值欄位（DPS、HP、aUEC、Pips、時間）漏掉 `--font-mono` 與 `tabular-nums`，造成數字跳動不對齊。
- 禁止將白底方形 Logo 原圖直接貼在深色背景上；一律使用 `assets/` 內去背圓形資產。
- 禁止在手機版出現整頁橫向捲軸（`overflow-x` 僅允許存在於個別資料表格容器內）。
