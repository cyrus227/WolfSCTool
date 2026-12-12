/*
 * wolf-mfd-panel.js — Wolf MFD 橋接狀態小區塊
 *
 * 行為（橋接不存在時完全靜默，不影響網站原功能）：
 * - 未設定橋接（無 MFD 注入、無 sessionStorage configure）：只顯示「未連線」一行提示，不發請求、不報錯。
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
  var inFlight = false;
  var stopped = false;
  var lastSummaryJson = '';
  var pendingSummary = null;

  function fmt(n) {
    return (n === null || n === undefined || isNaN(n)) ? '--' : Number(n).toLocaleString('en-US');
  }

  var EXCLUDED_KEY = 'wolfsc:contract-excluded';
  var lastContractStats = null;

  function loadExcluded() {
    try {
      var raw = JSON.parse(localStorage.getItem(EXCLUDED_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter(function (x) { return typeof x === 'string'; }) : [];
    } catch (e) { return []; }
  }
  function saveExcluded(list) {
    try { localStorage.setItem(EXCLUDED_KEY, JSON.stringify(list)); } catch (e) {}
  }

  function fmtDuration(ms) {
    if (ms === null || ms === undefined || isNaN(ms)) return '--';
    var min = Math.round(ms / 60000);
    return min >= 60 ? Math.floor(min / 60) + 'h ' + (min % 60) + 'm' : min + 'm';
  }

  // 合約實測時薪排行明細（mfd 只顯示最高一行摘要，避免重複）。
  // 排除標記存 localStorage；排除後未標記收入在其餘合約間依完成次數重新平攤。
  function renderContracts(stats) {
    lastContractStats = stats || null;
    var body = document.getElementById('wolf-mfd-contracts-body');
    var hint = document.getElementById('wolf-mfd-contracts-hint');
    if (!body) return;
    while (body.firstChild) body.removeChild(body.firstChild);
    var contracts = (stats && Array.isArray(stats.contracts)) ? stats.contracts : [];
    if (!contracts.length) {
      if (hint) hint.textContent = connected
        ? '尚無合約實測資料（完成合約並入帳後顯示）。'
        : 'Wolf MFD 未連線，連線後顯示實測排行。';
      return;
    }
    if (hint) hint.textContent = '';
    var excluded = loadExcluded();
    var untagged = (stats.totals && stats.totals.untaggedIncomeAuec) || 0;
    var includedCompletions = contracts.reduce(function (sum, c) {
      return sum + (excluded.indexOf(c.name) >= 0 ? 0 : (c.completions || 0));
    }, 0);
    var rows = contracts.map(function (c) {
      var isExcluded = excluded.indexOf(c.name) >= 0;
      var allocated = (!isExcluded && includedCompletions > 0)
        ? untagged * ((c.completions || 0) / includedCompletions) : 0;
      var total = (c.taggedIncomeAuec || 0) + allocated;
      var perHour = (!isExcluded && c.estimatedTotalDurationMs > 0)
        ? total / (c.estimatedTotalDurationMs / 3600000) : null;
      return { c: c, isExcluded: isExcluded, allocated: allocated, total: total, perHour: perHour };
    }).sort(function (a, b) {
      return ((b.perHour === null ? -1 : b.perHour) - (a.perHour === null ? -1 : a.perHour));
    });
    rows.forEach(function (r) {
      var tr = document.createElement('tr');
      if (r.isExcluded) tr.style.opacity = '0.45';
      var cells = [
        r.c.name, String(r.c.completions || 0), fmtDuration(r.c.avgDurationMs),
        fmt(r.c.taggedIncomeAuec), fmt(Math.round(r.allocated)),
        fmt(Math.round(r.total)),
        r.perHour === null ? '--' : fmt(Math.round(r.perHour)) + ' aUEC/hr'
      ];
      cells.forEach(function (text) {
        var td = document.createElement('td');
        td.textContent = text; // textContent 防 XSS
        tr.appendChild(td);
      });
      var tdCheck = document.createElement('td');
      var checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = r.isExcluded;
      checkbox.setAttribute('aria-label', '不計 ' + r.c.name);
      checkbox.addEventListener('change', function () {
        var list = loadExcluded();
        if (checkbox.checked) {
          if (list.indexOf(r.c.name) < 0) list.push(r.c.name);
        } else {
          list = list.filter(function (n) { return n !== r.c.name; });
        }
        saveExcluded(list);
        renderContracts(lastContractStats); // 立即重算平攤與排行
      });
      tdCheck.appendChild(checkbox);
      tr.appendChild(tdCheck);
      body.appendChild(tr);
    });
  }

  function setOffline(text) {
    connected = false;
    if (statusEl) statusEl.textContent = text;
    if (detailEl) detailEl.textContent = '';
    renderContracts(null);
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
    renderContracts(state && state.contractStats);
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

  function schedule() {
    if (stopped) return;
    clearTimeout(timer); // 單一 timer：先清舊的再排，避免並行 timer chain
    timer = setTimeout(poll, retryMs);
  }

  function poll() {
    if (inFlight) return; // in-flight guard：ready 事件連發不重疊請求
    if (!window.WolfScBridge.isConfigured()) {
      setOffline('Wolf MFD 未連線（在 MFD 設定頁開啟橋接後，由 MFD 網站分頁開啟本頁）');
      return; // 未設定不輪詢；注入事件到達時再啟動
    }
    stopped = false;
    inFlight = true;
    window.WolfScBridge.getState().then(function (state) {
      retryMs = 15000;
      renderState(state);
      pushPending();
    }).catch(function () {
      setOffline('Wolf MFD 未連線');
      retryMs = Math.min(retryMs * 2, 60000);
    }).then(function () {
      inFlight = false;
      schedule();
    });
  }

  window.addEventListener('wolfsc:summary', function (e) {
    if (e && e.detail) {
      pendingSummary = e.detail;
      pushPending();
    }
  });
  window.addEventListener('wolfsc-bridge-ready', function () {
    stopped = false;
    clearTimeout(timer);
    poll();
  });
  // MFD 橋接關閉/token 重生清除 config：停輪詢、不再打舊 token。
  window.addEventListener('wolfsc-bridge-cleared', function () {
    stopped = true;
    clearTimeout(timer);
    timer = null;
    retryMs = 15000;
    setOffline('Wolf MFD 未連線（橋接已關閉）');
  });

  poll();
})();
