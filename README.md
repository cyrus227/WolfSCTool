# WolfSCTool — Star Citizen 資產、藍圖與遊玩時間儀表板

100% 純靜態網頁應用程式（可免費託管於 GitHub Pages），所有個人 `Game.log` 與設定資料皆僅儲存於使用者本機瀏覽器的 **IndexedDB**，不會上傳至任何伺服器。

## 功能特色
- **全藍圖追蹤**：由 GitHub Actions 每日自動自 `StarCitizenWiki/scunpacked-data` 壓縮更新全藍圖目錄（依遊戲版本快取於 IndexedDB），自動從 `Game.log` / `logbackups` 標記已取得藍圖，支援手動勾選補記、匯入 JSON 備援與 `finder.cstone.space` 快捷連結。
- **物品與最後已知位置**：自動套用 22,500+ 筆官方正式物品名稱與 Stanton / Pyro / Nyx 地點正式名稱，內建丟棄、容器轉移、換裝清理、消耗品推斷、死亡遺落與跨版本過期分級清理，並依「物品＋地點」合併計數顯示。
- **總遊玩時間與每週習慣**：依 `@session` 去重統計總遊玩時數、7×24 星期×小時遊玩熱力圖、每週長條圖與單次遊玩紀錄。
- **本機自動監控**：使用 Chrome / Edge 的 File System Access API 授權一次 `D:\RSI\Game\StarCitizen\LIVE` 資料夾後，開啟分頁即自動每 60 秒偵測新 log 並增量更新（跳過已解析的舊備份）。
- **個人設定備份**：支援一鍵匯出 / 匯入 JSON 備份手動勾選藍圖與隱藏物品紀錄。

## 使用方式
1. 使用 **Chrome / Edge** 開啟你的 GitHub Pages 網址。
2. 點擊右上角 **「選擇 LIVE 資料夾」** 並選擇 `...\StarCitizen\LIVE`。
3. 之後重開網頁只需點擊 **「恢復資料夾連線」** 即可自動同步並開啟 60 秒自動監控。
