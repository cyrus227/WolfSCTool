// i18n.js — zero-dependency bilingual (zh-Hant / en) engine for the Game Log
// Analysis Dashboard (index.html). Loadout page strings are deferred to a
// later task; official English Star Citizen terminology is preserved verbatim
// in both locales.
//
// Resolution order: saved localStorage preference (wolfsctool_lang_v1) ->
// browser language (zh* -> zh-Hant, any other non-empty locale -> en) ->
// zh-Hant when no navigator is available (e.g. Node tests).
//
// On module load the singleton API is exposed as globalThis.__WolfI18n so the
// classic-script Wolf MFD panel (loaded before the app module) can read it
// dynamically per render. initI18n()/setLang()/toggleLang() dispatch
// "wolfsc:lang-changed" on window with detail { lang }.

export const LANG_STORAGE_KEY = "wolfsctool_lang_v1";
export const SUPPORTED_LANGS = ["zh-Hant", "en"];
export const LANG_CHANGED_EVENT = "wolfsc:lang-changed";

export const DICTIONARIES = {
  "zh-Hant": {
    "meta.title": "WolfSCTool — Star Citizen 藍圖、合約與遊玩時間儀表板",
    "nav.aria": "主要功能切換",
    "update.available": "有新版本，點擊重新載入",
    "update.title": "網站已部署新版本{sha}，點擊立即重新載入",
    "search.placeholder": "搜尋藍圖、合約...",
    "nav.dashboard": "Log 儀表板",
    "nav.dashboardShort": "Log",
    "nav.loadout": "艦船配裝器",
    "nav.loadoutShort": "配裝",
    "connect.title": "選擇 D:\\RSI\\Game\\StarCitizen\\LIVE 資料夾",
    "btn.selectLive": "選擇 LIVE 資料夾",
    "btn.importLive": "匯入 LIVE 資料夾",
    "btn.switchFolder": "切換資料夾",
    "btn.resumeFolder": "恢復資料夾連線",
    "btn.sync": "立即更新",
    "btn.syncTitle": "增量掃描新 log 與即時 Game.log",
    "btn.fullRescan": "完整重掃 Log",
    "btn.fullRescanTitle": "清除本機解析快取並重新解析所有 log",
    "watch.auto": "自動監控 (5m)",
    "watch.autoTitle": "每 5 分鐘自動檢查 Game.log 與 logbackups 是否有更新",
    "backup.export": "匯出備份",
    "backup.exportTitle": "匯出全站個人設定備份（Log 儀表板、Wolf MFD 分類/排除、艦船配裝器規則／配裝／購物車）",
    "backup.import": "匯入備份",
    "backup.importTitle": "匯入全站設定備份 JSON（向下相容舊版備份）",
    "banner.notConnectedTitle": "尚未連線 Star Citizen LIVE 資料夾",
    "banner.descFs": "請點擊右側按鈕選擇你的 <code>StarCitizen\\LIVE</code> 資料夾（包含 <code>Game.log</code> 與 <code>logbackups</code>）。檔案只會在本機瀏覽器解析並快取於 IndexedDB，完全不會上傳。",
    "banner.descFallback": "目前瀏覽器不支援自動資料夾監控（建議使用 Chrome / Edge），但你仍可點擊右側按鈕直接選取 <code>LIVE</code> 資料夾匯入所有 log！",
    "banner.rememberedTitle": "已記住先前的資料夾（{folder}）",
    "banner.permissionDesc": "瀏覽器安全規定每次重新開啟分頁需點擊一次以恢復讀取權限。點擊右側按鈕即可立刻同步最新 <code>Game.log</code> 並啟用 5 分鐘自動監控。",
    "banner.resumeSync": "恢復資料夾連線並同步",
    "badge.connectedWatching": "● 已連線 {folder}（自動監控中）",
    "badge.connected": "● 已連線 {folder}",
    "badge.needsPermission": "待授權：{folder}",
    "badge.offlineCache": "離線快取模式",
    "badge.notConnected": "未連線資料夾",
    "kpi.bpFound": "已取得藍圖",
    "kpi.playHours": "總遊玩時數",
    "unit.hours": "小時",
    "kpi.avgLongest": "平均 / 最長單次",
    "unit.minutes": "分鐘",
    "unit.count": "筆",
    "kpi.bpPct": "{pct}% 完成度",
    "kpi.sessions": "共 {count} 場次",
    "kpi.longest": "最長 {duration}",
    "duration.minutes": "{m} 分鐘",
    "duration.hoursMinutes": "{h} 小時 {m} 分",
    "tab.blueprints": "藍圖總覽",
    "tab.contracts": "合約與收入",
    "tab.career": "生涯統計",
    "meta.character": "角色：{name}",
    "meta.syncInfo": "上次同步：{time} · 共 {total} 份 log（略過 {skipped} 份舊備份、解析 {parsed} 份）· 本機 IndexedDB",
    "meta.localOnly": "所有資料僅儲存於本機瀏覽器 IndexedDB，不會上傳至網路",
    "version.notLoaded": "尚未載入 Log",
    "bp.panelTitle": "藍圖收集進度",
    "bp.catalogInfo": "目錄來源：{source} · 快取版本：{version} · 更新時間：{time}",
    "bp.catalogLoading": "目錄來源：載入中...",
    "btn.forceCatalogs": "重抓最新目錄",
    "btn.importBp": "匯入藍圖 JSON",
    "filter.all": "全部",
    "filter.found": "已取得",
    "filter.missing": "未取得",
    "filter.log": "Log 偵測",
    "filter.manual": "手動補記",
    "filter.allCategories": "全部分類",
    "filter.allCategoriesCount": "全部分類 ({count})",
    "th.bpFound": "已取得",
    "th.bpName": "藍圖名稱",
    "th.category": "分類",
    "th.status": "狀態",
    "th.dropSource": "掉落來源合約",
    "th.foundAt": "取得 / 標記時間",
    "bp.empty": "沒有符合條件的藍圖",
    "bp.badgeLog": "✓ Log 取得",
    "bp.badgeManual": "✓ 手動補記",
    "bp.badgeFound": "✓ 已取得",
    "bp.cstoneTitle": "在 Cornerstone Item Finder 開啟",
    "common.showing": "顯示 {shown} / {total} 筆",
    "common.loadMore": "載入更多",
    "bp.results": "共 {count} 筆結果",
    "ct.accepted": "總接取合約",
    "ct.completed": "總完成合約",
    "ct.failed": "失敗 / 放棄",
    "ct.rate": "合約完成率",
    "ct.income": "預估總收入",
    "ct.hourly": "預估平均時薪",
    "ct.hourlySub": "依總遊玩時數換算",
    "ct.matched": "已比對 {matched} / {total} 筆完成合約 · scmdb.net{loc}",
    "ct.source": "來源 scmdb.net{loc}",
    "ct.sourceStatic": "來源 scmdb.net",
    "ct.locTag": " · 語言包 {lang}",
    "ct.topTitle": "最常刷合約排行榜",
    "ct.topSub": "依完成與接取次數排序，自動比對 scmdb.net 獎金（同名多階級以平均值估算，可直接微調單次獎金）",
    "th.contractName": "合約名稱",
    "th.accepted": "接取",
    "th.completed": "完成",
    "th.failed": "失敗",
    "th.bpDrops": "藍圖掉落",
    "th.unitReward": "單次獎金 (aUEC)",
    "th.subtotal": "預估小計",
    "ct.empty": "尚無合約統計紀錄",
    "ct.bpDropCount": "★ {count} 張",
    "ct.customHint": "自訂（清除還原）",
    "ct.rangeHint": "區間 {min}–{max}",
    "ct.exactHint": "scmdb 精準值",
    "ct.unmatchedHint": "未匹配（可自訂）",
    "ct.rewardPlaceholder": "輸入 aUEC",
    "ct.rewardTitle": "留空使用 scmdb.net 預設平均值，輸入數字可覆寫此合約單次獎金",
    "history.title": "近期合約紀錄",
    "history.sub": "可使用上方搜尋框依合約名稱篩選",
    "history.headerTitle": "點擊標題列摺疊／展開",
    "common.expand": "展開",
    "common.collapse": "摺疊",
    "th.time": "時間",
    "th.sourceFile": "來源檔案",
    "history.empty": "沒有符合條件的合約紀錄",
    "history.badgeComplete": "✓ 完成",
    "history.badgeAccepted": "接取",
    "history.events": "共 {count} 筆合約事件",
    "career.shipsTitle": "最常駕駛飛船 / 載具排行",
    "career.shipsSub": "依進出駕駛座紀錄統計",
    "career.systemsTitle": "星系活躍比例（Stanton / Pyro / Nyx）",
    "career.systemsSub": "依空域管轄權切換紀錄統計",
    "career.stabilityTitle": "伺服器區域與穩定度",
    "career.stabilitySubInitial": "正常退出 vs 閃退 / 30k",
    "career.stabilitySub": "共 {raw} 次啟動 · 正常退出 {clean} 次 · 異常/閃退 {crashes} 次（{rate}%）· 30k 斷線 {error30k} 次",
    "career.injuryTitle": "受傷部位與醫療統計",
    "career.injurySubInitial": "Tier 1 / Tier 2 / Tier 3 傷勢分佈",
    "career.injurySub": "累計受傷 {total} 次",
    "career.tier1": "Tier 1 重傷：{count}",
    "career.tier2": "Tier 2 中傷：{count}",
    "career.tier3": "Tier 3 輕傷：{count}",
    "career.crimeTitle": "犯罪 / 賞金 / 罰單紀錄",
    "career.crimeSubInitial": "累計 CrimeStat 與罰單事件",
    "career.crimeSub": "累計犯罪 / 罰單事件：{total} 筆",
    "career.crimeEmpty": "尚無犯罪或罰單紀錄（良好公民！）",
    "common.noRecords": "尚無紀錄",
    "common.times": "{count} 次",
    "play.heatmapTitle": "每週遊玩時段熱力圖（星期 × 小時）",
    "play.heatmapSub": "依本機時區顯示 · 顏色越亮代表該時段累積遊玩時間越長",
    "play.less": "少",
    "play.more": "多",
    "weekday.0": "週一",
    "weekday.1": "週二",
    "weekday.2": "週三",
    "weekday.3": "週四",
    "weekday.4": "週五",
    "weekday.5": "週六",
    "weekday.6": "週日",
    "play.heatmapCell": "{day} {hour}:00–{hour}:59 · 累積 {minutes} 分鐘",
    "play.weeklyTitle": "每週總遊玩時數",
    "play.weeklySub": "以每週一為起點統計（小時）",
    "play.noSessions": "尚無遊玩紀錄",
    "play.weeklyCell": "{week} 該週共 {sessions} 場次、{hours} 小時",
    "play.weeklyHours": "{hours} 小時",
    "sessions.title": "單次遊玩紀錄",
    "sessions.sub": "已依 @session 去重、自動合併間隔 < 5 分鐘之重開段落，並過濾少於 1 分鐘的極短啟動",
    "th.startTime": "開始時間",
    "th.endTime": "結束時間",
    "th.duration": "時長",
    "th.version": "版本",
    "th.locations": "造訪地點",
    "sessions.merged": "合併 {count} 段",
    "footer.updated": "網站最後更新時間：",
    "footer.repo": "GitHub 專案原始碼 ↗",
    "footer.sources": "資料來源：",
    "footer.bpCatalogDesc": "（全藍圖目錄，每日自動更新）",
    "footer.cstoneDesc": "（商店與物品詳情查詢連結）",
    "footer.scmdbDesc": "（合約任務預估獎金資料，每日自動更新）",
    "footer.localPrefix": "本機 ",
    "footer.localMid": " 與 ",
    "footer.localSuffix": "（個人紀錄僅存於瀏覽器 IndexedDB，不經任何伺服器）",
    "modal.title": "如何找到 Star Citizen 的 LIVE 資料夾？",
    "modal.close": "關閉",
    "guide.1Title": "1. 常見安裝路徑",
    "guide.1Prefix": "預設通常位於：",
    "guide.1Or": "或自訂磁碟機例如：",
    "guide.2Title": "2. 忘記裝在哪？從 RSI Launcher 查看",
    "guide.2a": "打開 ",
    "guide.2b": " → 點右上角 ",
    "guide.2Settings": "Settings（齒輪）",
    "guide.2c": " → 查看 ",
    "guide.2d": " 路徑，進入裡面的 ",
    "guide.2e": " 即可。",
    "guide.3Title": "3. 確認選對資料夾",
    "guide.3a": "資料夾內應能看到 ",
    "guide.3b": " 檔案與 ",
    "guide.3c": " 子資料夾。請直接選取 ",
    "guide.3d": " 資料夾本身（本工具僅在瀏覽器本機讀取，絕不會修改或上傳任何檔案）。",
    "guide.skip": "下次不再顯示此教學",
    "common.cancel": "取消",
    "guide.proceed": "開始選擇 LIVE 資料夾",
    "toast.parsing": "正在解析 Log（{i} / {total}）：{name}...",
    "toast.syncDone": "同步完成（{sec} 秒）：共 {total} 份 log（略過 {skipped} 份舊備份、解析 {parsed} 份）｜藍圖目錄 {count} 筆{loc}",
    "toast.locNote": "｜語言包 {lang}（對照 {count} 任務）",
    "toast.syncFailed": "同步失敗：{msg}",
    "toast.noLogs": "在所選資料夾內找不到 Game.log 或 logbackups/*.log，請確認選擇的是 StarCitizen\\LIVE 資料夾。",
    "toast.folderFailed": "無法存取資料夾：{msg}",
    "toast.catalogFetching": "正在重新抓取最新藍圖目錄...",
    "toast.catalogUpdated": "藍圖目錄已更新：共 {count} 筆",
    "toast.bpImported": "已成功匯入 {count} 張藍圖！",
    "toast.importFailed": "匯入失敗：{msg}",
    "toast.backupExported": "已匯出全站個人設定備份（含儀表板、MFD 與艦船配裝器）。",
    "toast.backupExportFailed": "匯出備份失敗：{msg}",
    "toast.backupImported": "已成功匯入備份：{summary}",
    "toast.backupImportFailed": "匯入備份失敗：{msg}",
    "mfd.statusConnected": "Wolf MFD 已連線",
    "mfd.statusOffline": "Wolf MFD 未連線",
    "mfd.statusOfflineHint": "Wolf MFD 未連線（在 MFD 網站分頁開啟橋接後，於上方填入 API 位址與 token 連線）",
    "mfd.statusBridgeClosed": "Wolf MFD 未連線（橋接已關閉）",
    "mfd.detail": "{region} · {label} · 時薪 {rate} aUEC/hr · 餘額 {balance} aUEC",
    "mfd.disconnect": "中斷",
    "mfd.connectNote": "在 Wolf MFD「網站」分頁開啟橋接，複製 API 位址與 token 貼到下方連線。Token 只存於本分頁 sessionStorage，關閉分頁即消失。",
    "mfd.apiAria": "Wolf MFD API 位址",
    "mfd.tokenAria": "Wolf MFD token",
    "mfd.connect": "連線",
    "mfd.tokenSavedPlaceholder": "Token（已儲存於本分頁）",
    "mfd.hintSaved": "已儲存連線設定；切到 Wolf MFD 或合約與收入 tab 時自動輪詢。",
    "mfd.hintFill": "請填 API 位址與 token（在 Wolf MFD 網站分頁複製）。",
    "mfd.hintSavedConnecting": "連線設定已儲存（sessionStorage），正在連線…",
    "mfd.hintSaveFailed": "連線設定失敗：{msg}",
    "mfd.unknownError": "未知錯誤",
    "mfd.hintDisconnected": "已中斷並清除本分頁的 token。",
    "mfd.blackboxTitle": "黑盒子回放",
    "mfd.blackboxHintOffline": "Wolf MFD 未連線，連線後顯示黑盒子事件。",
    "mfd.blackboxHintEmpty": "尚無黑盒子事件。",
    "mfd.blackboxLoadFailed": "黑盒子清單載入失敗。",
    "th.trigger": "觸發",
    "th.title": "標題",
    "th.ship": "船名",
    "th.samples": "樣本數",
    "mfd.view": "查看",
    "mfd.viewAria": "查看黑盒子 {title}",
    "mfd.recordTitle": "{title} · {time}{ship} · 樣本 {count}",
    "mfd.recordFallback": "黑盒子紀錄",
    "mfd.noSamples": "此紀錄無樣本資料。",
    "series.speed": "速度",
    "series.radarAltitude": "雷達高度",
    "series.verticalSpeed": "垂直速度",
    "series.gForce": "G 力",
    "mfd.legend": "圖例（各自正規化）：{parts} · 白線 = 觸發時刻，虛線 = 事件",
    "mfd.eventFallback": "事件",
    "mfd.eventLevel": "（{level}）",
    "mfd.triggerMark": "觸發",
    "mfd.loadingRecord": "載入黑盒子紀錄中…",
    "mfd.recordLoadFailed": "黑盒子紀錄載入失敗。",
    "mfd.playstylesTitle": "玩法實測時薪",
    "mfd.window30": "30 天",
    "mfd.window7": "7 天",
    "mfd.playstylesHintOffline": "Wolf MFD 未連線，於 Wolf MFD tab 連線後顯示玩法時薪。",
    "mfd.contractsHintOffline": "Wolf MFD 未連線，於 Wolf MFD tab 連線後顯示實測排行。",
    "mfd.noMeasured": "尚無合約實測資料（完成合約並入帳後顯示）。",
    "th.playstyle": "玩法",
    "th.totalIncome": "總收入",
    "th.estDuration": "估計耗時",
    "th.measuredRate": "實測時薪",
    "mfd.playstylesNote": "時間窗同時套用到下方合約排行；分類調整與「不計」排除會即時反映到本表。",
    "mfd.contractsTitle": "合約實測時薪排行",
    "th.contract": "合約",
    "th.avgDuration": "平均耗時",
    "th.taggedIncome": "標記收入",
    "th.spread": "平攤未標記",
    "th.exclude": "不計",
    "mfd.contractsNote": "全部正收入計入：未標記收入依完成次數比例平攤；勾選「不計」排除該合約並重新平攤；分類可手動調整（皆本機保存）。",
    "mfd.offlineStrip": "Wolf MFD 未連線，玩法與合約實測時薪暫不顯示。",
    "mfd.goConnect": "前往 Wolf MFD 連線",
    "mfd.categoryAria": "分類 {name}",
    "mfd.excludeAria": "不計 {name}",
    "cat.cargo": "貨運",
    "cat.salvage": "打撈",
    "cat.mining": "採礦",
    "cat.bounty": "賞金",
    "cat.investigation": "調查",
    "cat.other": "其他"
  },
  "en": {
    "meta.title": "WolfSCTool — Star Citizen Blueprints, Contracts & Playtime Dashboard",
    "nav.aria": "Primary navigation",
    "update.available": "Update available — click to reload",
    "update.title": "A new version has been deployed{sha} — click to reload now",
    "search.placeholder": "Search blueprints, contracts...",
    "nav.dashboard": "Log Dashboard",
    "nav.dashboardShort": "Log",
    "nav.loadout": "Ship Loadout Builder",
    "nav.loadoutShort": "Loadout",
    "connect.title": "Select the D:\\RSI\\Game\\StarCitizen\\LIVE folder",
    "btn.selectLive": "Select LIVE Folder",
    "btn.importLive": "Import LIVE Folder",
    "btn.switchFolder": "Switch Folder",
    "btn.resumeFolder": "Restore Folder Connection",
    "btn.sync": "Sync Now",
    "btn.syncTitle": "Incrementally scan new logs and the live Game.log",
    "btn.fullRescan": "Full Log Rescan",
    "btn.fullRescanTitle": "Clear the local parse cache and re-parse all logs",
    "watch.auto": "Auto-watch (5m)",
    "watch.autoTitle": "Check Game.log and logbackups for updates every 5 minutes",
    "backup.export": "Export Backup",
    "backup.exportTitle": "Export a full-site personal settings backup (Log Dashboard, Wolf MFD categories/exclusions, Ship Loadout Builder rules / loadouts / cart)",
    "backup.import": "Import Backup",
    "backup.importTitle": "Import a full-site settings backup JSON (backwards compatible with older backups)",
    "banner.notConnectedTitle": "Star Citizen LIVE folder not connected yet",
    "banner.descFs": "Click the button to select your <code>StarCitizen\\LIVE</code> folder (containing <code>Game.log</code> and <code>logbackups</code>). Files are parsed locally in your browser and cached in IndexedDB — nothing is uploaded.",
    "banner.descFallback": "This browser does not support automatic folder watching (Chrome / Edge recommended), but you can still click the button to select the <code>LIVE</code> folder and import all logs!",
    "banner.rememberedTitle": "Remembered your previous folder ({folder})",
    "banner.permissionDesc": "Browser security requires one click each time you reopen the tab to restore read permission. Click the button to sync the latest <code>Game.log</code> immediately and enable 5-minute auto-watch.",
    "banner.resumeSync": "Restore Folder Connection & Sync",
    "badge.connectedWatching": "● Connected to {folder} (auto-watching)",
    "badge.connected": "● Connected to {folder}",
    "badge.needsPermission": "Permission needed: {folder}",
    "badge.offlineCache": "Offline cache mode",
    "badge.notConnected": "Folder not connected",
    "kpi.bpFound": "Blueprints Unlocked",
    "kpi.playHours": "Total Playtime",
    "unit.hours": "hrs",
    "kpi.avgLongest": "Average / Longest Session",
    "unit.minutes": "min",
    "unit.count": "contracts",
    "kpi.bpPct": "{pct}% complete",
    "kpi.sessions": "{count} sessions",
    "kpi.longest": "Longest {duration}",
    "duration.minutes": "{m} min",
    "duration.hoursMinutes": "{h}h {m}m",
    "tab.blueprints": "Blueprints",
    "tab.contracts": "Contracts & Income",
    "tab.career": "Career Stats",
    "meta.character": "Character: {name}",
    "meta.syncInfo": "Last sync: {time} · {total} logs ({skipped} old backups skipped, {parsed} parsed) · Local IndexedDB",
    "meta.localOnly": "All data is stored only in your browser's IndexedDB and is never uploaded",
    "version.notLoaded": "No log loaded",
    "bp.panelTitle": "Blueprint Collection Progress",
    "bp.catalogInfo": "Catalog source: {source} · Cached version: {version} · Updated: {time}",
    "bp.catalogLoading": "Catalog source: loading...",
    "btn.forceCatalogs": "Refetch Latest Catalog",
    "btn.importBp": "Import Blueprint JSON",
    "filter.all": "All",
    "filter.found": "Unlocked",
    "filter.missing": "Missing",
    "filter.log": "Log-detected",
    "filter.manual": "Manually marked",
    "filter.allCategories": "All categories",
    "filter.allCategoriesCount": "All categories ({count})",
    "th.bpFound": "Unlocked",
    "th.bpName": "Blueprint",
    "th.category": "Category",
    "th.status": "Status",
    "th.dropSource": "Dropped by Contract",
    "th.foundAt": "Unlocked / Marked At",
    "bp.empty": "No blueprints match the current filters",
    "bp.badgeLog": "✓ From Log",
    "bp.badgeManual": "✓ Manual",
    "bp.badgeFound": "✓ Unlocked",
    "bp.cstoneTitle": "Open in Cornerstone Item Finder",
    "common.showing": "Showing {shown} / {total}",
    "common.loadMore": "Load more",
    "bp.results": "{count} results",
    "ct.accepted": "Contracts Accepted",
    "ct.completed": "Contracts Completed",
    "ct.failed": "Failed / Abandoned",
    "ct.rate": "Completion Rate",
    "ct.income": "Estimated Total Income",
    "ct.hourly": "Estimated Avg. Hourly Rate",
    "ct.hourlySub": "Based on total playtime",
    "ct.matched": "Matched {matched} / {total} completed contracts · scmdb.net{loc}",
    "ct.source": "Source: scmdb.net{loc}",
    "ct.sourceStatic": "Source: scmdb.net",
    "ct.locTag": " · Language pack {lang}",
    "ct.topTitle": "Most-Farmed Contracts",
    "ct.topSub": "Ranked by completions and accepts; rewards auto-matched from scmdb.net (same-name tiers averaged; per-contract reward can be adjusted directly)",
    "th.contractName": "Contract",
    "th.accepted": "Accepted",
    "th.completed": "Completed",
    "th.failed": "Failed",
    "th.bpDrops": "Blueprint Drops",
    "th.unitReward": "Reward per Run (aUEC)",
    "th.subtotal": "Estimated Subtotal",
    "ct.empty": "No contract statistics yet",
    "ct.bpDropCount": "★ {count}",
    "ct.customHint": "Custom (clear to reset)",
    "ct.rangeHint": "Range {min}–{max}",
    "ct.exactHint": "scmdb exact value",
    "ct.unmatchedHint": "Unmatched (can customize)",
    "ct.rewardPlaceholder": "Enter aUEC",
    "ct.rewardTitle": "Leave blank to use the scmdb.net default average; enter a number to override this contract's per-run reward",
    "history.title": "Recent Contract History",
    "history.sub": "Use the search box above to filter by contract name",
    "history.headerTitle": "Click the title bar to collapse / expand",
    "common.expand": "Expand",
    "common.collapse": "Collapse",
    "th.time": "Time",
    "th.sourceFile": "Source File",
    "history.empty": "No contract records match the current filters",
    "history.badgeComplete": "✓ Complete",
    "history.badgeAccepted": "Accepted",
    "history.events": "{count} contract events",
    "career.shipsTitle": "Most-Flown Ships / Vehicles",
    "career.shipsSub": "Based on pilot-seat entry/exit records",
    "career.systemsTitle": "System Activity Share (Stanton / Pyro / Nyx)",
    "career.systemsSub": "Based on jurisdiction change records",
    "career.stabilityTitle": "Server Regions & Stability",
    "career.stabilitySubInitial": "Clean exits vs crashes / 30k",
    "career.stabilitySub": "{raw} launches · {clean} clean exits · {crashes} crashes ({rate}%) · {error30k} 30k disconnects",
    "career.injuryTitle": "Injuries & Medical Stats",
    "career.injurySubInitial": "Tier 1 / Tier 2 / Tier 3 injury distribution",
    "career.injurySub": "{total} injuries recorded",
    "career.tier1": "Tier 1 severe: {count}",
    "career.tier2": "Tier 2 moderate: {count}",
    "career.tier3": "Tier 3 minor: {count}",
    "career.crimeTitle": "Crime / Bounty / Fine Records",
    "career.crimeSubInitial": "Cumulative CrimeStat and fine events",
    "career.crimeSub": "Crime / fine events recorded: {total}",
    "career.crimeEmpty": "No crime or fine records yet (good citizen!)",
    "common.noRecords": "No records yet",
    "common.times": "{count}×",
    "play.heatmapTitle": "Weekly Playtime Heatmap (Weekday × Hour)",
    "play.heatmapSub": "Shown in your local timezone · Brighter cells mean more accumulated playtime in that slot",
    "play.less": "Less",
    "play.more": "More",
    "weekday.0": "Mon",
    "weekday.1": "Tue",
    "weekday.2": "Wed",
    "weekday.3": "Thu",
    "weekday.4": "Fri",
    "weekday.5": "Sat",
    "weekday.6": "Sun",
    "play.heatmapCell": "{day} {hour}:00–{hour}:59 · {minutes} min accumulated",
    "play.weeklyTitle": "Weekly Total Playtime",
    "play.weeklySub": "Weeks start on Monday (hours)",
    "play.noSessions": "No play sessions yet",
    "play.weeklyCell": "Week of {week}: {sessions} sessions, {hours} hrs",
    "play.weeklyHours": "{hours} hrs",
    "sessions.title": "Play Sessions",
    "sessions.sub": "Deduplicated by @session; relaunches within < 5 minutes are merged, and launches under 1 minute are filtered out",
    "th.startTime": "Start",
    "th.endTime": "End",
    "th.duration": "Duration",
    "th.version": "Version",
    "th.locations": "Locations Visited",
    "sessions.merged": "{count} segments merged",
    "footer.updated": "Site last updated: ",
    "footer.repo": "GitHub source ↗",
    "footer.sources": "Data sources: ",
    "footer.bpCatalogDesc": "(full blueprint catalog, updated daily)",
    "footer.cstoneDesc": "(shop and item detail lookup links)",
    "footer.scmdbDesc": "(estimated contract reward data, updated daily)",
    "footer.localPrefix": "Local ",
    "footer.localMid": " and ",
    "footer.localSuffix": "(personal records stay in your browser's IndexedDB, never passing through any server)",
    "modal.title": "How do I find the Star Citizen LIVE folder?",
    "modal.close": "Close",
    "guide.1Title": "1. Common install paths",
    "guide.1Prefix": "Usually located at:",
    "guide.1Or": "Or a custom drive, for example: ",
    "guide.2Title": "2. Not sure where it's installed? Check the RSI Launcher",
    "guide.2a": "Open ",
    "guide.2b": " → click the top-right ",
    "guide.2Settings": "Settings (gear)",
    "guide.2c": " → check the ",
    "guide.2d": " path, then open the ",
    "guide.2e": " folder inside it.",
    "guide.3Title": "3. Confirm you picked the right folder",
    "guide.3a": "The folder should contain a ",
    "guide.3b": " file and a ",
    "guide.3c": " subfolder. Select the ",
    "guide.3d": " folder itself (this tool only reads locally in your browser and never modifies or uploads any files).",
    "guide.skip": "Don't show this guide again",
    "common.cancel": "Cancel",
    "guide.proceed": "Start Selecting the LIVE Folder",
    "toast.parsing": "Parsing log ({i} / {total}): {name}...",
    "toast.syncDone": "Sync complete ({sec}s): {total} logs ({skipped} old backups skipped, {parsed} parsed) | Blueprint catalog: {count} entries{loc}",
    "toast.locNote": " | Language pack {lang} ({count} contracts mapped)",
    "toast.syncFailed": "Sync failed: {msg}",
    "toast.noLogs": "No Game.log or logbackups/*.log found in the selected folder. Make sure you selected the StarCitizen\\LIVE folder.",
    "toast.folderFailed": "Cannot access folder: {msg}",
    "toast.catalogFetching": "Refetching the latest blueprint catalog...",
    "toast.catalogUpdated": "Blueprint catalog updated: {count} entries",
    "toast.bpImported": "Successfully imported {count} blueprints!",
    "toast.importFailed": "Import failed: {msg}",
    "toast.backupExported": "Full-site personal settings backup exported (dashboard, MFD, and Ship Loadout Builder).",
    "toast.backupExportFailed": "Backup export failed: {msg}",
    "toast.backupImported": "Backup imported successfully: {summary}",
    "toast.backupImportFailed": "Backup import failed: {msg}",
    "mfd.statusConnected": "Wolf MFD connected",
    "mfd.statusOffline": "Wolf MFD not connected",
    "mfd.statusOfflineHint": "Wolf MFD not connected (enable the bridge in the MFD Website tab, then enter the API address and token above to connect)",
    "mfd.statusBridgeClosed": "Wolf MFD not connected (bridge closed)",
    "mfd.detail": "{region} · {label} · {rate} aUEC/hr · Balance {balance} aUEC",
    "mfd.disconnect": "Disconnect",
    "mfd.connectNote": "Enable the bridge in the Wolf MFD \"Website\" tab, then copy the API address and token below to connect. The token is stored only in this tab's sessionStorage and disappears when the tab closes.",
    "mfd.apiAria": "Wolf MFD API address",
    "mfd.tokenAria": "Wolf MFD token",
    "mfd.connect": "Connect",
    "mfd.tokenSavedPlaceholder": "Token (saved in this tab)",
    "mfd.hintSaved": "Connection settings saved; polling starts automatically on the Wolf MFD or Contracts & Income tab.",
    "mfd.hintFill": "Please enter the API address and token (copy them from the Wolf MFD Website tab).",
    "mfd.hintSavedConnecting": "Connection settings saved (sessionStorage); connecting…",
    "mfd.hintSaveFailed": "Failed to save connection settings: {msg}",
    "mfd.unknownError": "unknown error",
    "mfd.hintDisconnected": "Disconnected and cleared this tab's token.",
    "mfd.blackboxTitle": "Black Box Replay",
    "mfd.blackboxHintOffline": "Wolf MFD not connected; connect to see black box events.",
    "mfd.blackboxHintEmpty": "No black box events yet.",
    "mfd.blackboxLoadFailed": "Failed to load the black box list.",
    "th.trigger": "Trigger",
    "th.title": "Title",
    "th.ship": "Ship",
    "th.samples": "Samples",
    "mfd.view": "View",
    "mfd.viewAria": "View black box {title}",
    "mfd.recordTitle": "{title} · {time}{ship} · {count} samples",
    "mfd.recordFallback": "Black box record",
    "mfd.noSamples": "This record has no sample data.",
    "series.speed": "Speed",
    "series.radarAltitude": "Radar altitude",
    "series.verticalSpeed": "Vertical speed",
    "series.gForce": "G-force",
    "mfd.legend": "Legend (each normalized): {parts} · White line = trigger time, dashed = events",
    "mfd.eventFallback": "Event",
    "mfd.eventLevel": " ({level})",
    "mfd.triggerMark": "Trigger",
    "mfd.loadingRecord": "Loading black box record…",
    "mfd.recordLoadFailed": "Failed to load the black box record.",
    "mfd.playstylesTitle": "Measured Hourly Rate by Playstyle",
    "mfd.window30": "30 days",
    "mfd.window7": "7 days",
    "mfd.playstylesHintOffline": "Wolf MFD not connected; connect on the Wolf MFD tab to see playstyle hourly rates.",
    "mfd.contractsHintOffline": "Wolf MFD not connected; connect on the Wolf MFD tab to see the measured ranking.",
    "mfd.noMeasured": "No measured contract data yet (shown after contracts are completed and recorded).",
    "th.playstyle": "Playstyle",
    "th.totalIncome": "Total Income",
    "th.estDuration": "Est. Duration",
    "th.measuredRate": "Measured Rate",
    "mfd.playstylesNote": "The time window also applies to the contract ranking below; category changes and \"exclude\" selections are reflected here immediately.",
    "mfd.contractsTitle": "Measured Contract Hourly Rate Ranking",
    "th.contract": "Contract",
    "th.avgDuration": "Avg. Duration",
    "th.taggedIncome": "Tagged Income",
    "th.spread": "Spread Untagged",
    "th.exclude": "Exclude",
    "mfd.contractsNote": "All positive income counts: untagged income is spread by completion count; check \"Exclude\" to drop a contract and re-spread; categories can be adjusted manually (all stored locally).",
    "mfd.offlineStrip": "Wolf MFD not connected; measured playstyle and contract hourly rates are hidden for now.",
    "mfd.goConnect": "Go to Wolf MFD to Connect",
    "mfd.categoryAria": "Category for {name}",
    "mfd.excludeAria": "Exclude {name}",
    "cat.cargo": "Cargo",
    "cat.salvage": "Salvage",
    "cat.mining": "Mining",
    "cat.bounty": "Bounty",
    "cat.investigation": "Investigation",
    "cat.other": "Other"
  }
};

// Display tokens produced by unmodified core modules (parser.js,
// locations.js, dashboard-rewards.js, backup.js, catalogs.js), translated at
// the render layer when the active language is English.
const CORE_TOKEN_EN = {
  "尚未載入 Log": "No log loaded",
  "尚未載入": "Not loaded yet",
  "未分類": "Uncategorized",
  "Log 發現": "Log-detected",
  "未知地點 (Unknown)": "Unknown location",
  "亞太 (ASIA / AUS)": "Asia-Pacific (ASIA / AUS)",
  "美洲 (US)": "Americas (US)",
  "美服 (US)": "Americas (US)",
  "歐洲 (EU)": "Europe (EU)",
  "歐服 (EU)": "Europe (EU)",
  "其他區域": "Other region",
  "GitHub Pages 靜態目錄": "GitHub Pages static catalog",
  "手動匯入 JSON": "Manually imported JSON",
  "匯入的 JSON 中找不到有效的藍圖名稱欄位。": "No valid blueprint name field found in the imported JSON.",
  "備份檔案必須為有效的 JSON 物件": "The backup file must be a valid JSON object",
  "無法識別的 WolfSCTool 備份檔格式": "Unrecognized WolfSCTool backup format"
};

const CORE_TOKEN_PATTERNS_EN = [
  [/^Game\.log 原始分支：(.+) · Changelist (.+)$/, "Game.log original branch: $1 · Changelist $2"],
  [/ \(\+(\d+) 段\)$/, " (+$1 segments)"],
  [/儀表板（藍圖 (\d+)、合約獎金 (\d+)）/g, "Dashboard (blueprints $1, contract rewards $2)"],
  [/MFD（排除 (\d+)、分類 (\d+)）/g, "MFD (excluded $1, categories $2)"],
  [/配裝器（規則 (\d+)、配裝 (\d+)、購物車 (\d+)）/g, "Loadout Builder (rules $1, loadouts $2, cart $3)"]
];

export function translateCoreToken(value, lang) {
  const text = value === null || value === undefined ? "" : String(value);
  if ((lang || getLang()) !== "en" || !text) return text;
  if (Object.prototype.hasOwnProperty.call(CORE_TOKEN_EN, text)) return CORE_TOKEN_EN[text];
  let out = text;
  for (const [pattern, replacement] of CORE_TOKEN_PATTERNS_EN) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

function readStoredLang(storage) {
  if (!storage) return null;
  try {
    const value = typeof storage.getItem === "function"
      ? storage.getItem(LANG_STORAGE_KEY)
      : storage[LANG_STORAGE_KEY];
    return SUPPORTED_LANGS.includes(value) ? value : null;
  } catch {
    return null;
  }
}

function writeStoredLang(storage, lang) {
  if (!storage) return;
  try {
    if (typeof storage.setItem === "function") storage.setItem(LANG_STORAGE_KEY, lang);
    else storage[LANG_STORAGE_KEY] = lang;
  } catch { /* storage unavailable (private mode etc.): language still applies for the session */ }
}

export function detectInitialLang({ storage = null, navigator: nav = null } = {}) {
  const saved = readStoredLang(storage);
  if (saved) return saved;
  const locale = nav
    ? String((Array.isArray(nav.languages) && nav.languages[0]) || nav.language || "")
    : "";
  if (!locale) return "zh-Hant";
  return /^zh/i.test(locale) ? "zh-Hant" : "en";
}

function interpolate(template, vars) {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match);
}

function defaultStorage() {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

function defaultNavigator() {
  return typeof navigator !== "undefined" ? navigator : null;
}

function defaultTarget() {
  return typeof window !== "undefined" && typeof window.dispatchEvent === "function"
    ? window
    : null;
}

export function createI18n({ storage = null, navigator: nav = null, target = null } = {}) {
  let lang = detectInitialLang({ storage, navigator: nav });

  function dispatch() {
    const sink = target || defaultTarget();
    if (!sink || typeof sink.dispatchEvent !== "function") return;
    const EventCtor = typeof CustomEvent !== "undefined" ? CustomEvent : null;
    const event = EventCtor
      ? new EventCtor(LANG_CHANGED_EVENT, { detail: { lang } })
      : { type: LANG_CHANGED_EVENT, detail: { lang } };
    sink.dispatchEvent(event);
  }

  function t(key, vars) {
    const dict = DICTIONARIES[lang] || {};
    const fallback = DICTIONARIES["zh-Hant"];
    const value = typeof dict[key] === "string" && dict[key]
      ? dict[key]
      : (typeof fallback[key] === "string" && fallback[key] ? fallback[key] : key);
    return interpolate(value, vars);
  }

  function formatDateLocale(date, options) {
    const locale = lang === "en" ? "en-US" : "zh-TW";
    if (date === null || date === undefined) return locale;
    const d = date instanceof Date ? date : new Date(date);
    if (isNaN(d.getTime())) return String(date);
    return d.toLocaleString(locale, options || { hour12: false });
  }

  function applyDomI18n(root) {
    const doc = root && root.documentElement
      ? root
      : (root && root.ownerDocument) || (typeof document !== "undefined" ? document : null);
    const scope = root && typeof root.querySelectorAll === "function" ? root : doc;
    if (!scope || typeof scope.querySelectorAll !== "function") return lang;
    const apply = (selector, attr, set) => {
      scope.querySelectorAll(selector).forEach((el) => {
        const key = el.getAttribute(attr);
        if (key) set(el, t(key));
      });
    };
    apply("[data-i18n]", "data-i18n", (el, value) => { el.textContent = value; });
    apply("[data-i18n-title]", "data-i18n-title", (el, value) => el.setAttribute("title", value));
    apply("[data-i18n-placeholder]", "data-i18n-placeholder", (el, value) => el.setAttribute("placeholder", value));
    apply("[data-i18n-aria-label]", "data-i18n-aria-label", (el, value) => el.setAttribute("aria-label", value));
    if (doc) {
      if (doc.documentElement) doc.documentElement.lang = lang;
      doc.title = t("meta.title");
    }
    const toggle = (typeof scope.querySelector === "function" && scope.querySelector("#btn-lang-toggle"))
      || (doc && typeof doc.getElementById === "function" ? doc.getElementById("btn-lang-toggle") : null);
    if (toggle) {
      const toEnglish = lang === "zh-Hant";
      toggle.textContent = toEnglish ? "EN" : "繁中";
      const label = toEnglish ? "Switch to English" : "切換為繁體中文";
      toggle.setAttribute("title", label);
      toggle.setAttribute("aria-label", label);
    }
    return lang;
  }

  const api = {
    getLang: () => lang,
    setLang(next) {
      if (!SUPPORTED_LANGS.includes(next)) return lang;
      lang = next;
      writeStoredLang(storage, lang);
      dispatch();
      return lang;
    },
    toggleLang() {
      return api.setLang(lang === "zh-Hant" ? "en" : "zh-Hant");
    },
    t,
    applyDomI18n,
    formatDateLocale,
    // Announce the resolved initial language to listeners (classic panel).
    init() {
      dispatch();
      return lang;
    }
  };
  return api;
}

// Default singleton wired to the real browser environment when present.
let singleton = createI18n({
  storage: defaultStorage(),
  navigator: defaultNavigator(),
  target: defaultTarget()
});

function exposeBridge() {
  if (typeof globalThis === "undefined") return;
  globalThis.__WolfI18n = {
    getLang: () => singleton.getLang(),
    setLang: (next) => singleton.setLang(next),
    toggleLang: () => singleton.toggleLang(),
    t: (key, vars) => singleton.t(key, vars),
    formatDateLocale: (date, options) => singleton.formatDateLocale(date, options)
  };
}
exposeBridge();

export function initI18n(options = {}) {
  if (options && (options.storage || options.navigator || options.target)) {
    singleton = createI18n({
      storage: options.storage || defaultStorage(),
      navigator: options.navigator || defaultNavigator(),
      target: options.target || defaultTarget()
    });
    exposeBridge();
  }
  return singleton.init();
}

export function getLang() { return singleton.getLang(); }
export function setLang(next) { return singleton.setLang(next); }
export function toggleLang() { return singleton.toggleLang(); }
export function t(key, vars) { return singleton.t(key, vars); }
export function applyDomI18n(root) { return singleton.applyDomI18n(root); }
export function formatDateLocale(date, options) { return singleton.formatDateLocale(date, options); }
