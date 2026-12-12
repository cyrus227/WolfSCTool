/*
 * wolf-mfd-panel.js — Wolf MFD 橋接狀態小區塊
 *
 * 行為（橋接不存在時完全靜默，不影響網站原功能）：
 * - 未設定橋接（無 MFD 注入、無 localStorage configure）：只顯示「未連線」一行提示，不發請求、不報錯。
 * - 已設定：每 15 秒 GET /api/state，顯示 region/shard、session 時薪、aUEC 餘額；
 *   失敗時顯示未連線並退避重試（最長 60 秒），不刷 console error。
 * - 收到 app.js 的 wolfsc:summary 事件（資料更新）且橋接已連線時，
 *   以 pushSummary 回傳藍圖/追蹤物品/合約摘要給 Wolf MFD（內容變更才送）。
 */
(function () {
  'use strict';
  var el = document.getElementById('wolf-mfd-bridge');
  if (!el || !window.WolfScBridge) return;

  var statusEl = document.getElementById('wolf-mfd-status');
  var detailEl = document.getElementById('wolf-mfd-detail');
  var connected = false;
  var retryMs = 15000;
  var timer = null;
  var lastSummaryJson = '';
  var pendingSummary = null;

  function fmt(n) {
    return (n === null || n === undefined || isNaN(n)) ? '--' : Number(n).toLocaleString('en-US');
  }

  function setOffline(text) {
    connected = false;
    if (statusEl) statusEl.textContent = text;
    if (detailEl) detailEl.textContent = '';
  }

  function renderState(state) {
    connected = true;
    var shard = (state && state.shard) || {};
    var auec = (state && state.auec) || {};
    var region = shard.region || '--';
    var label = shard.label || 'Shard --';
    if (statusEl) statusEl.textContent = 'Wolf MFD 已連線';
    if (detailEl) {
      detailEl.textContent =
        region + ' · ' + label +
        ' · 時薪 ' + fmt(auec.lastFullHourPerHour) + ' aUEC/hr' +
        ' · 餘額 ' + fmt(auec.balance) + ' aUEC';
    }
  }

  function pushPending() {
    if (!connected || !pendingSummary) return;
    var json = JSON.stringify(pendingSummary);
    if (json === lastSummaryJson) return;
    lastSummaryJson = json;
    window.WolfScBridge.pushSummary(pendingSummary).catch(function () {
      lastSummaryJson = ''; // 失敗允許下次重送，不報錯刷屏
    });
  }

  function poll() {
    if (!window.WolfScBridge.isConfigured()) {
      setOffline('Wolf MFD 未連線（在 MFD 設定頁開啟橋接後，由 MFD 網站分頁開啟本頁）');
      return; // 未設定不輪詢；注入事件到達時再啟動
    }
    window.WolfScBridge.getState().then(function (state) {
      retryMs = 15000;
      renderState(state);
      pushPending();
    }).catch(function () {
      setOffline('Wolf MFD 未連線');
      retryMs = Math.min(retryMs * 2, 60000);
    }).then(function () {
      clearTimeout(timer);
      timer = setTimeout(poll, retryMs);
    });
  }

  window.addEventListener('wolfsc:summary', function (e) {
    if (e && e.detail) {
      pendingSummary = e.detail;
      pushPending();
    }
  });
  window.addEventListener('wolfsc-bridge-ready', function () { poll(); });

  poll();
})();
