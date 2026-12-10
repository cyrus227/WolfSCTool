# WolfSCTool — Star Citizen Log 儀表板 & 艦船配裝規則引擎

**線上使用**：https://cyrus227.github.io/WolfSCTool/

100% 純靜態、免建置的 GitHub Pages 網頁應用程式，整合兩大 Star Citizen 實用工具。所有個人 `Game.log`、配裝規則、購物車與存檔皆僅儲存於使用者本機瀏覽器（**IndexedDB** / **localStorage**），完全不上傳至任何伺服器。

---

## 1. Game Log 儀表板（`index.html`）

連線本機 `...\StarCitizen\LIVE` 資料夾（使用 Chrome / Edge File System Access API，支援每 5 分鐘增量自動監控，亦提供資料夾選取備援）：

- **藍圖總覽**：自動從 `Game.log` / `logbackups` 解析已取得藍圖並自動關聯 60 秒內完成的掉落合約，支援手動勾選補記、JSON 匯入備援與 [Cornerstone Universal Item Finder](https://finder.cstone.space/) 查詢連結。
- **物品與位置**：套用 22,500+ 筆官方物品名稱與 Stanton / Pyro / Nyx 正式地名，內建丟棄／轉移／換裝／消耗品／死亡遺落分級清理與同物品合併計數，支援手動補記未寫入 log 的物品，以及改版時的 **LTP 遷移／清檔（保留藍圖）** 助手。
- **任務與合約**：統計接取／完成／失敗次數與完成率，結合 **SCMDB** 官方合約獎金資料庫估算總收入與時薪（aUEC/hr，支援單項自訂獎金覆寫）、最常刷任務排行榜與藍圖掉落次數。
- **生涯統計**：以 `@session` 去重統計遊玩時數（自動合併中斷 `< 5 分鐘` 的連續遊玩段落）、7×24 遊玩熱力圖、每週長條圖、飛過艦船、星系活動分布、傷勢與犯罪紀錄，以及伺服器區域與當機／30k 穩定度統計。
- **備份與版本偵測**：支援個人紀錄一鍵 JSON 匯出／匯入；網站有新部署時頂部自動提示重新載入。

---

## 2. 艦船配裝與規則引擎（`loadout.html`）

免連線 `LIVE` 資料夾即可獨立使用（首次造訪為空白狀態，後續自動記憶上次編輯的艦船與配裝）：

- **完整艦船與相容性引擎**：收錄去重後的正式艦船與組件目錄（排除 Wikelo、PYAM Exec、BIS／活動塗裝與開發測試變體），完整套用官方 `Editable`、雙向 `PortTags` / `RequiredTags` 與 `CompatibleTypes` 相容性規則。
- **可自訂配裝規則引擎**：
  - 內建 4 套預設方案（`PvE 賞金`、`PvP 纏鬥`、`隱匿 Stealth`、`貨運跑商`）並支援新增自訂方案與 JSON 匯出／匯入。
  - **7 種組件來源複選**：遊戲內商店可購、可製作藍圖（🔧 直連 FleetYards 藍圖頁）、QV Logistics (Nyx)、Contested Zones (Pyro)、PYAM Executive Hangar (Pyro)、Hathor OLP/PAF (Stanton)、其他掉落限定。
  - **武器策略與砲塔控制權**：標記每門武器的 `Pilot` / `Remote` / `Manned` / `PDC` 控制權；預設「全能量優先（電容效率 `< 95%` 時大槽優先兩兩混搭實彈）」、武器類型偏好（Cannon / Repeater & Gatling / 蓄力）並自動避開散彈與蓄力武器；非駕駛員砲塔預設於有駕駛員武器時自動卸除省電容（純砲塔艦自動改跟隨主武器策略，PDC 永遠保留原廠）。
  - **電力與核心組件標準**：保底引擎 ≥ 1 格、`S5` 以上大型艦預設將引擎設為最低順位讓雷達吃滿剩餘電力、冷卻只分配達 ≥ 100% 所需最低格數；支援一鍵 **`⚡`** 依目前配裝剩餘電力／散熱需求尋找最佳雷達與最省電冷卻器。
- **Power Management 模擬器**：
  - 支援 `SCM 戰鬥` / `NAV 躍遷` / `潛行 SCM` / `潛行 NAV` 即時切換（SCM 僅顯示護盾、NAV 僅顯示躍遷），多顆冷卻器獨立分欄（`COL 1` / `COL 2`），`pwrMin > 1` 組件自動合併成等高啟動電力塊，剩餘電力不足自動防呆與閃紅提示。
  - 即時計算 Star Citizen 4.x 武器電容效率、散熱容量、三軸截面積 `CS (X/Y/Z)`、預估 `EM / IR` 與 `Aim-Assist`，並於電源關閉時即時同步歸零。
- **採購與分享工具**：
  - **最少跑點採購路線**（Exact Set-Cover 最佳化，可切換最低總價）、跨艦船 **購物車**（已購買／已安裝勾選追蹤）、本機 **我的配裝** 存檔、URL Hash 分享與繁中 Markdown 報告。
  - **純靜態 Erkul 自動匯入與比對書籤小工具**：一鍵在 `erkul.games/calculator` 自動選船／雙擊 Reset／換件與移除砲塔／同步 SCM・NAV 與電力格數，並即時產出 WolfSCTool vs Erkul 數值對照表與 Debug 報告。

---

## 資料來源與自動更新

由 GitHub Actions（`.github/workflows/deploy.yml`）每日 04:00 UTC 自動抓取最新資料並重新部署：

- **艦船、藍圖與組件數值**：[StarCitizenWiki / scunpacked-data](https://github.com/StarCitizenWiki/scunpacked-data)
- **遊戲內商店價格、販售地點與藍圖頁**：[FleetYards API v1](https://fleetyards.net/)
- **合約任務獎金估算**：[SCMDB](https://scmdb.net/)
- **物品詳情外部連結**：[Cornerstone Universal Item Finder](https://finder.cstone.space/)
