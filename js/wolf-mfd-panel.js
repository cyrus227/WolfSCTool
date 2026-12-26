/*
 * wolf-mfd-panel.js — Wolf MFD 橋接明細區塊（web = 明細，mfd = 摘要）
 *
 * 行為（橋接不存在時完全靜默，不影響網站原功能）：
 * - 連線區與黑盒子位於「Wolf MFD」tab；收入明細（玩法時薪、合約實測
 *   時薪排行）位於「合約與收入」tab 右側。未設定橋接時只顯示連線表單
 *   （API 位址 + token，token 只存 sessionStorage、不回填明文），不發請求。
 *   連線成功自動摺疊連線區（保留展開/中斷按鈕），未連線時展開。
 * - 輪詢只在 Wolf MFD 或合約與收入 tab 可見且已設定時運作；切走停
 *   timer、切回續輪詢，不重複初始化。summary push 行為不變。
 * - 已設定：每 15 秒 GET /api/state，顯示 region/shard、session 時薪、aUEC 餘額，
 *   並渲染玩法時薪表（全部/30天/7天窗）與合約實測時薪排行（含分類調整與「不計」排除，
 *   兩者皆存 localStorage 並即時重算玩法表）。失敗時顯示未連線並退避重試（最長 60 秒），
 *   不刷 console error。
 * - 黑盒子：連線成功後才抓清單（依 state.blackbox 摘要變化節流，不隨每次 poll 重抓）；
 *   點選才抓紀錄本體並快取，poll 不重繪打斷選取。未連線/無資料只顯示提示、不發請求。
 * - 收到 app.js 的 wolfsc:summary 事件（資料更新）且橋接已連線時，
 *   以 pushSummary 回傳藍圖/追蹤物品/合約摘要給 Wolf MFD（內容變更才送）。
 * - 所有外部字串（合約名、船名、標題等）一律 textContent 渲染，防 XSS。
 */
(function () {
  'use strict';

  var CATEGORIES = [
    { key: 'cargo', label: '貨運', labelEn: 'Cargo' },
    { key: 'salvage', label: '打撈', labelEn: 'Salvage' },
    { key: 'mining', label: '採礦', labelEn: 'Mining' },
    { key: 'bounty', label: '賞金', labelEn: 'Bounty' },
    { key: 'investigation', label: '調查', labelEn: 'Investigation' },
    { key: 'other', label: '其他', labelEn: 'Other' }
  ];

  // i18n bridge (js/i18n.js, loaded later as a module via app.js): read
  // dynamically on every render; absent bridge = zh-Hant fallback strings.
  function i18nBridge() {
    var bridge = (typeof globalThis !== 'undefined') ? globalThis.__WolfI18n : null;
    return (bridge && typeof bridge.t === 'function') ? bridge : null;
  }
  function currentLang() {
    var bridge = i18nBridge();
    return (bridge && typeof bridge.getLang === 'function' && bridge.getLang() === 'en')
      ? 'en' : 'zh-Hant';
  }
  function interpolate(template, vars) {
    return String(template).replace(/\{(\w+)\}/g, function (match, name) {
      return (vars && Object.prototype.hasOwnProperty.call(vars, name))
        ? String(vars[name]) : match;
    });
  }
  function L(key, zhFallback, vars) {
    var bridge = i18nBridge();
    if (bridge) {
      var value = bridge.t(key, vars);
      if (value && value !== key) return value;
    }
    return interpolate(zhFallback, vars);
  }
  // Region tokens produced by unmodified core modules / the bridge payload.
  var CORE_TOKENS_EN = {
    '亞太 (ASIA / AUS)': 'Asia-Pacific (ASIA / AUS)',
    '美洲 (US)': 'Americas (US)',
    '美服 (US)': 'Americas (US)',
    '歐洲 (EU)': 'Europe (EU)',
    '歐服 (EU)': 'Europe (EU)',
    '其他區域': 'Other region',
    '未知地點 (Unknown)': 'Unknown location'
  };
  function coreToken(value) {
    return (currentLang() === 'en' && CORE_TOKENS_EN[value]) ? CORE_TOKENS_EN[value] : value;
  }

  function fmt(n) {
    return (n === null || n === undefined || isNaN(n)) ? '--' : Number(n).toLocaleString('en-US');
  }
  function fmtDuration(ms) {
    if (ms === null || ms === undefined || isNaN(ms)) return '--';
    var min = Math.round(ms / 60000);
    return min >= 60 ? Math.floor(min / 60) + 'h ' + (min % 60) + 'm' : min + 'm';
  }
  function categoryLabel(key) {
    var en = currentLang() === 'en';
    for (var i = 0; i < CATEGORIES.length; i++) {
      if (CATEGORIES[i].key === key) return en ? CATEGORIES[i].labelEn : CATEGORIES[i].label;
    }
    return en ? 'Other' : '其他';
  }
  function validCategory(key) {
    return CATEGORIES.some(function (c) { return c.key === key; }) ? key : 'other';
  }
  function cleanContractName(name) {
    return String(name || '')
      .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\[[^\]]*Rep[^\]]*\]/gi, '')
      .replace(/\[BP\]\*?/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[:：\s]+$/, '');
  }
  function normContractName(name) {
    return cleanContractName(name).toLowerCase();
  }
  function buildContractNameMap(list) {
    var map = {};
    var infos = [];
    (Array.isArray(list) ? list : []).forEach(function (item) {
      if (!item || typeof item.title !== 'string' || !item.title) return;
      var info = {
        title: cleanContractName(item.title),
        enTitle: typeof item.enTitle === 'string' ? cleanContractName(item.enTitle) : ''
      };
      if (info.title) infos.push(info);
    });
    // title 優先建索引，enTitle 只補空位，避免英文名蓋掉另一合約的原始名。
    infos.forEach(function (info) {
      var key = normContractName(info.title);
      if (key && !map[key]) map[key] = info;
    });
    infos.forEach(function (info) {
      if (!info.enTitle) return;
      var key = normContractName(info.enTitle);
      if (key && !map[key]) map[key] = info;
    });
    return map;
  }
  // 與既有排行一致：未標記收入在其餘（未排除）合約間依完成次數重新平攤。
  function computeContractRows(stats, excludedList, categoryOverrides) {
    var contracts = (stats && Array.isArray(stats.contracts)) ? stats.contracts : [];
    var excluded = Array.isArray(excludedList) ? excludedList : [];
    var overrides = (categoryOverrides && typeof categoryOverrides === 'object') ? categoryOverrides : {};
    var untagged = (stats && stats.totals && stats.totals.untaggedIncomeAuec) || 0;
    var includedCompletions = contracts.reduce(function (sum, c) {
      return sum + (excluded.indexOf(c.name) >= 0 ? 0 : (c.completions || 0));
    }, 0);
    return contracts.map(function (c) {
      var isExcluded = excluded.indexOf(c.name) >= 0;
      var allocated = (!isExcluded && includedCompletions > 0)
        ? untagged * ((c.completions || 0) / includedCompletions) : 0;
      var total = (c.taggedIncomeAuec || 0) + allocated;
      var perHour = (!isExcluded && c.estimatedTotalDurationMs > 0)
        ? total / (c.estimatedTotalDurationMs / 3600000) : null;
      return {
        c: c,
        isExcluded: isExcluded,
        allocated: allocated,
        total: total,
        perHour: perHour,
        category: overrides[c.name] ? validCategory(overrides[c.name]) : validCategory(c.category)
      };
    }).sort(function (a, b) {
      return ((b.perHour === null ? -1 : b.perHour) - (a.perHour === null ? -1 : a.perHour));
    });
  }
  function computePlaystyleGroups(rows, mfdCategories) {
    var groups = {};
    (Array.isArray(mfdCategories) ? mfdCategories : []).forEach(function (cat) {
      if (cat && typeof cat.category === 'string') {
        var key = validCategory(cat.category);
        if (!groups[key]) {
          groups[key] = {
            category: key,
            label: (typeof cat.labelZh === 'string' && cat.labelZh) ? cat.labelZh : categoryLabel(key),
            completions: 0, totalIncomeAuec: 0, estimatedTotalDurationMs: 0
          };
        }
      }
    });
    (Array.isArray(rows) ? rows : []).forEach(function (r) {
      if (!groups[r.category]) {
        groups[r.category] = {
          category: r.category, label: categoryLabel(r.category),
          completions: 0, totalIncomeAuec: 0, estimatedTotalDurationMs: 0
        };
      }
      if (r.isExcluded) return; // 排除合約不計入玩法表
      var g = groups[r.category];
      g.completions += r.c.completions || 0;
      g.totalIncomeAuec += r.total;
      g.estimatedTotalDurationMs += r.c.estimatedTotalDurationMs || 0;
    });
    return Object.keys(groups).map(function (key) {
      var g = groups[key];
      g.perHour = g.estimatedTotalDurationMs > 0
        ? g.totalIncomeAuec / (g.estimatedTotalDurationMs / 3600000) : null;
      return g;
    }).sort(function (a, b) {
      var pa = a.perHour === null ? -1 : a.perHour;
      var pb = b.perHour === null ? -1 : b.perHour;
      return pb !== pa ? pb - pa : b.totalIncomeAuec - a.totalIncomeAuec;
    });
  }

  if (typeof globalThis !== 'undefined') {
    globalThis.__WolfMfdLogic = {
      CATEGORIES: CATEGORIES,
      fmt: fmt,
      fmtDuration: fmtDuration,
      categoryLabel: categoryLabel,
      validCategory: validCategory,
      cleanContractName: cleanContractName,
      normContractName: normContractName,
      buildContractNameMap: buildContractNameMap,
      computeContractRows: computeContractRows,
      computePlaystyleGroups: computePlaystyleGroups
    };
  }

  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  var el = document.getElementById('wolf-mfd-bridge');
  if (!el || !window.WolfScBridge) return;

  var tabPanels = [
    document.getElementById('tab-wolf-mfd'),
    document.getElementById('tab-contracts') // 收入明細在此 tab，輪詢需同步運作
  ].filter(Boolean);
  function tabVisible() {
    return !tabPanels.length || tabPanels.some(function (panel) {
      return panel.classList.contains('active');
    });
  }

  // ---- 連線區摺疊：連線成功自動摺疊，未連線展開；手動展開不被 poll 蓋掉 ----
  var connectBody = document.getElementById('wolf-mfd-connect-body');
  var connectToggle = document.getElementById('wolf-mfd-connect-toggle');
  var connectExpanded = true;
  function applyConnectCollapse() {
    if (connectBody) connectBody.classList.toggle('hidden', !connectExpanded);
    if (connectToggle) {
      connectToggle.textContent = connectExpanded ? L('common.collapse', '摺疊') : L('common.expand', '展開');
      connectToggle.setAttribute('aria-expanded', connectExpanded ? 'true' : 'false');
    }
  }
  function setConnectExpanded(expanded) {
    connectExpanded = !!expanded;
    applyConnectCollapse();
  }
  if (connectToggle) connectToggle.addEventListener('click', function () {
    setConnectExpanded(!connectExpanded);
  });
  applyConnectCollapse();
  var statusEl = document.getElementById('wolf-mfd-status');
  var detailEl = document.getElementById('wolf-mfd-detail');
  var statusState = { key: 'mfd.statusOffline', fallback: 'Wolf MFD 未連線', vars: null };
  var detailState = null;
  function renderStatus() {
    if (statusEl) statusEl.textContent = L(statusState.key, statusState.fallback, statusState.vars);
    if (detailEl) {
      detailEl.textContent = detailState
        ? L('mfd.detail', '{region} · {label} · 時薪 {rate} aUEC/hr · 餘額 {balance} aUEC', {
            region: coreToken(detailState.region),
            label: coreToken(detailState.label),
            rate: detailState.rate,
            balance: detailState.balance
          })
        : '';
    }
  }
  function setStatus(key, fallback) {
    statusState = { key: key, fallback: fallback, vars: null };
    renderStatus();
  }
  var connected = false;
  var retryMs = 15000;
  var timer = null;
  var resumeTimer = null;
  var inFlight = false;
  var stopped = false;
  var lastSummaryJson = '';
  var pendingSummary = null;

  // Contracts tab: collapse the Wolf MFD column while disconnected so the
  // log-derived tables get the full width; restore it on connect.
  function applyMfdOfflineState() {
    var grid = document.querySelector('.contracts-income-grid');
    if (grid) grid.classList.toggle('mfd-offline', !connected);
    var strip = document.getElementById('wolf-mfd-offline-strip');
    if (strip) strip.classList.toggle('hidden', connected);
  }
  var offlineConnectBtn = document.getElementById('btn-mfd-offline-connect');
  if (offlineConnectBtn) offlineConnectBtn.addEventListener('click', function () {
    var tabBtn = document.querySelector('.tab-btn[data-tab="wolf-mfd"]');
    if (tabBtn) tabBtn.click();
  });
  applyMfdOfflineState();

  function clearChildren(node) {
    if (node) while (node.firstChild) node.removeChild(node.firstChild);
  }
  function td(text) {
    var cell = document.createElement('td');
    cell.textContent = text; // textContent 防 XSS
    return cell;
  }

  var EXCLUDED_KEY = 'wolfsc:contract-excluded';
  var CATEGORY_KEY = 'wolfsc:contract-category';
  function loadExcluded() {
    try {
      var raw = JSON.parse(localStorage.getItem(EXCLUDED_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter(function (x) { return typeof x === 'string'; }) : [];
    } catch (e) { return []; }
  }
  function saveExcluded(list) {
    try { localStorage.setItem(EXCLUDED_KEY, JSON.stringify(list)); } catch (e) {}
  }
  function loadCategoryOverrides() {
    try {
      var raw = JSON.parse(localStorage.getItem(CATEGORY_KEY) || '{}');
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
      var out = {};
      Object.keys(raw).forEach(function (name) {
        if (typeof raw[name] === 'string' && validCategory(raw[name]) === raw[name]) out[name] = raw[name];
      });
      return out;
    } catch (e) { return {}; }
  }
  function saveCategoryOverrides(map) {
    try { localStorage.setItem(CATEGORY_KEY, JSON.stringify(map)); } catch (e) {}
  }

  // ---- 玩法/合約統計（時間窗） ----
  var WINDOWS = ['all', 'd30', 'd7'];
  var currentWindow = 'all';
  // 合約原始名/英文名對照（app.js 由 topContracts/history 廣播，不經橋接送出）；
  // mfd 名以 title 或 enTitle 任一命中，找不到就用去標籤後的 mfd 名。
  // mfd 名可能帶遊戲標記（如 `Ship In Distress <EM4>[300 Rep] [BP]*</EM4>:`），
  // web title/enTitle 則已由 parser/localization 清掉標籤、[Rep]/[BP] 與尾冒號，
  // 故對照前兩邊都套同一套清理（鏡像 cleanContractTitle/normalizeLocText），
  // 再壓空白、去尾冒號、轉小寫。
  var contractNameMap = {};
  var contractNameSig = '';
  function lookupContractName(mfdName) {
    return contractNameMap[normContractName(mfdName)] || null;
  }
  var lastWindows = null; // { all:{contractStats,categories}, d30:{...}, d7:{...} }
  var lastStatsSig = '';

  function windowData() {
    if (!lastWindows) return null;
    return lastWindows[currentWindow] || null; // 缺窗顯示無資料，不拿其他窗冒充
  }

  function computeRows(stats) {
    return computeContractRows(stats, loadExcluded(), loadCategoryOverrides());
  }

  // 玩法表由合約列重算（反映分類覆寫與排除），不直接用 mfd categories 數字。
  function renderPlaystyles(rows, mfdCategories) {
    var body = document.getElementById('wolf-mfd-playstyles-body');
    var hint = document.getElementById('wolf-mfd-playstyles-hint');
    if (!body) return;
    clearChildren(body);
    if (!rows.length) {
      if (hint) hint.textContent = connected
        ? L('mfd.noMeasured', '尚無合約實測資料（完成合約並入帳後顯示）。')
        : L('mfd.playstylesHintOffline', 'Wolf MFD 未連線，於 Wolf MFD tab 連線後顯示玩法時薪。');
      return;
    }
    if (hint) hint.textContent = '';
    var list = computePlaystyleGroups(rows, mfdCategories);
    list.forEach(function (g) {
      var tr = document.createElement('tr');
      tr.appendChild(td(currentLang() === 'en' ? categoryLabel(g.category) : g.label));
      tr.appendChild(td(String(g.completions || 0)));
      tr.appendChild(td(fmt(Math.round(g.totalIncomeAuec))));
      tr.appendChild(td(g.estimatedTotalDurationMs > 0 ? fmtDuration(g.estimatedTotalDurationMs) : '--'));
      tr.appendChild(td(g.perHour === null ? '--' : fmt(Math.round(g.perHour)) + ' aUEC/hr'));
      body.appendChild(tr);
    });
  }

  function renderContracts(rows) {
    var body = document.getElementById('wolf-mfd-contracts-body');
    var hint = document.getElementById('wolf-mfd-contracts-hint');
    if (!body) return;
    clearChildren(body);
    if (!rows.length) {
      if (hint) hint.textContent = connected
        ? L('mfd.noMeasured', '尚無合約實測資料（完成合約並入帳後顯示）。')
        : L('mfd.contractsHintOffline', 'Wolf MFD 未連線，於 Wolf MFD tab 連線後顯示實測排行。');
      return;
    }
    if (hint) hint.textContent = '';
    rows.forEach(function (r) {
      var tr = document.createElement('tr');
      if (r.isExcluded) tr.className = 'row-excluded';
      var tdName = document.createElement('td');
      var nameInfo = lookupContractName(r.c.name);
      var strong = document.createElement('strong');
      strong.textContent = (currentLang() === 'en' && nameInfo && nameInfo.enTitle)
        ? nameInfo.enTitle
        : ((nameInfo && nameInfo.title)
          ? nameInfo.title
          : (cleanContractName(r.c.name) || r.c.name)); // 對照不到至少去標籤顯示
      tdName.appendChild(strong);
      if (currentLang() !== 'en' && nameInfo && nameInfo.enTitle &&
          normContractName(nameInfo.enTitle) !== normContractName(nameInfo.title)) {
        var sub = document.createElement('span');
        sub.className = 'contract-name-sub';
        sub.textContent = nameInfo.enTitle;
        tdName.appendChild(sub);
      }
      tr.appendChild(tdName);
      var tdCat = document.createElement('td');
      var select = document.createElement('select');
      select.className = 'select-input';
      select.setAttribute('aria-label', L('mfd.categoryAria', '分類 {name}', { name: r.c.name }));
      CATEGORIES.forEach(function (cat) {
        var opt = document.createElement('option');
        opt.value = cat.key;
        opt.textContent = categoryLabel(cat.key);
        select.appendChild(opt);
      });
      select.value = r.category;
      select.addEventListener('change', function () {
        var map = loadCategoryOverrides();
        if (select.value === validCategory(r.c.category)) {
          delete map[r.c.name]; // 改回 mfd 預設分類：移除覆寫，跟隨 mfd
        } else {
          map[r.c.name] = select.value;
        }
        saveCategoryOverrides(map);
        // 只重算玩法表，避免重繪合約表打斷 select 操作。
        var data = windowData();
        renderPlaystyles(computeRows(data && data.contractStats), data && data.categories);
        lastStatsSig = statsSignature();
      });
      tdCat.appendChild(select);
      tr.appendChild(tdCat);
      [
        String(r.c.completions || 0), fmtDuration(r.c.avgDurationMs),
        fmt(r.c.taggedIncomeAuec), fmt(Math.round(r.allocated)),
        fmt(Math.round(r.total)),
        r.perHour === null ? '--' : fmt(Math.round(r.perHour)) + ' aUEC/hr'
      ].forEach(function (text) { tr.appendChild(td(text)); });
      var tdCheck = document.createElement('td');
      var checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = r.isExcluded;
      checkbox.setAttribute('aria-label', L('mfd.excludeAria', '不計 {name}', { name: r.c.name }));
      checkbox.addEventListener('change', function () {
        var list = loadExcluded();
        if (checkbox.checked) {
          if (list.indexOf(r.c.name) < 0) list.push(r.c.name);
        } else {
          list = list.filter(function (n) { return n !== r.c.name; });
        }
        saveExcluded(list);
        renderStats(true); // 立即重算平攤、排行與玩法表
      });
      tdCheck.appendChild(checkbox);
      tr.appendChild(tdCheck);
      body.appendChild(tr);
    });
  }

  function statsSignature() {
    try {
      return JSON.stringify({
        w: currentWindow, data: windowData(),
        excluded: loadExcluded(), categories: loadCategoryOverrides(), connected: connected,
        names: contractNameSig, lang: currentLang()
      });
    } catch (e) { return String(Date.now()); }
  }

  function renderStats(force) {
    var sig = statsSignature();
    if (!force && sig === lastStatsSig) return; // poll 無變化不重繪，不打斷 select/勾選
    lastStatsSig = sig;
    var data = windowData();
    var rows = computeRows(data && data.contractStats);
    renderPlaystyles(rows, data && data.categories);
    renderContracts(rows);
  }

  function updateWindowButtons() {
    var buttons = document.querySelectorAll('.wolf-mfd-window-btn');
    Array.prototype.forEach.call(buttons, function (btn) {
      var active = btn.getAttribute('data-window') === currentWindow;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.classList.toggle('btn-primary', active);
      btn.classList.toggle('btn-secondary', !active);
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('.wolf-mfd-window-btn'), function (btn) {
    btn.addEventListener('click', function () {
      var w = btn.getAttribute('data-window');
      if (WINDOWS.indexOf(w) < 0 || w === currentWindow) return;
      currentWindow = w;
      updateWindowButtons();
      renderStats(true); // 窗切換同步合約表與玩法表（離線時只切換提示，不發請求）
    });
  });
  updateWindowButtons();

  // ---- 黑盒子 ----
  var blackboxList = [];
  var blackboxListSig = '';
  var blackboxSummarySig = null; // 上次已抓清單對應的 state.blackbox 摘要
  var blackboxFetchInFlight = false;
  var blackboxLastFetchAt = 0;
  var selectedBlackboxId = null;
  var blackboxRecordCache = {};

  function fmtTime(v) {
    if (v === null || v === undefined || v === '') return '--';
    var d = new Date(v);
    if (isNaN(d.getTime())) return String(v);
    var bridge = i18nBridge();
    var locale = (bridge && typeof bridge.formatDateLocale === 'function')
      ? bridge.formatDateLocale() : 'zh-TW';
    return d.toLocaleString(locale, { hour12: false });
  }

  var blackboxHintState = { key: 'mfd.blackboxHintOffline', fallback: 'Wolf MFD 未連線，連線後顯示黑盒子事件。' };
  var blackboxTitleState = null; // { kind: 'loading' | 'failed' } while no record is drawn
  function renderBlackboxHint() {
    var hint = document.getElementById('wolf-mfd-blackbox-hint');
    if (hint) hint.textContent = blackboxHintState
      ? L(blackboxHintState.key, blackboxHintState.fallback) : '';
  }
  function setBlackboxHint(key, fallback) {
    blackboxHintState = key ? { key: key, fallback: fallback } : null;
    renderBlackboxHint();
  }

  function clearBlackboxDetail() {
    blackboxTitleState = null;
    var title = document.getElementById('wolf-mfd-blackbox-detail-title');
    var legend = document.getElementById('wolf-mfd-blackbox-legend');
    var events = document.getElementById('wolf-mfd-blackbox-events');
    var canvas = document.getElementById('wolf-mfd-blackbox-canvas');
    if (title) title.textContent = '';
    if (legend) legend.textContent = '';
    clearChildren(events);
    if (canvas) canvas.style.display = 'none';
  }

  function resetBlackbox(hintKey, hintFallback) {
    blackboxList = [];
    blackboxListSig = '';
    blackboxSummarySig = null;
    selectedBlackboxId = null;
    blackboxRecordCache = {};
    clearChildren(document.getElementById('wolf-mfd-blackbox-body'));
    clearBlackboxDetail();
    setBlackboxHint(hintKey, hintFallback);
  }

  function renderBlackboxList() {
    var body = document.getElementById('wolf-mfd-blackbox-body');
    if (!body) return;
    var sig = JSON.stringify(blackboxList.map(function (r) {
      return [r.id, r.triggeredAt, r.trigger, r.title, r.shipName, r.sampleCount, selectedBlackboxId];
    }));
    if (sig === blackboxListSig) return; // 清單無變化不重繪，不打斷選取
    blackboxListSig = sig;
    clearChildren(body);
    if (!blackboxList.length) {
      if (connected) setBlackboxHint('mfd.blackboxHintEmpty', '尚無黑盒子事件。');
      else setBlackboxHint('mfd.blackboxHintOffline', 'Wolf MFD 未連線，連線後顯示黑盒子事件。');
      return;
    }
    setBlackboxHint(null);
    blackboxList.forEach(function (r) {
      var tr = document.createElement('tr');
      if (r.id === selectedBlackboxId) tr.style.background = 'rgba(255,255,255,0.06)';
      tr.appendChild(td(fmtTime(r.triggeredAt)));
      tr.appendChild(td(r.trigger || '--'));
      tr.appendChild(td(r.title || '--'));
      tr.appendChild(td(r.shipName || '--'));
      tr.appendChild(td(r.sampleCount === null || r.sampleCount === undefined ? '--' : String(r.sampleCount)));
      var tdBtn = document.createElement('td');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-sm btn-secondary';
      btn.textContent = L('mfd.view', '查看');
      btn.setAttribute('aria-label', L('mfd.viewAria', '查看黑盒子 {title}', { title: r.title || r.id }));
      btn.addEventListener('click', function () { selectBlackbox(r.id); });
      tdBtn.appendChild(btn);
      tr.appendChild(tdBtn);
      tr.tabIndex = 0;
      tr.addEventListener('click', function (e) {
        if (e.target !== btn) selectBlackbox(r.id);
      });
      tr.addEventListener('keydown', function (e) {
        if (e.target !== tr) return; // inner button keeps its native activation
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          e.preventDefault();
          selectBlackbox(r.id);
        }
      });
      body.appendChild(tr);
    });
  }

  var SERIES = [
    { key: 'speedMps', labelKey: 'series.speed', label: '速度', unit: 'm/s', color: '#4cc9f0' },
    { key: 'radarAltitudeM', labelKey: 'series.radarAltitude', label: '雷達高度', unit: 'm', color: '#ffd166' },
    { key: 'verticalSpeedMps', labelKey: 'series.verticalSpeed', label: '垂直速度', unit: 'm/s', color: '#06d6a0' },
    { key: 'gForce', labelKey: 'series.gForce', label: 'G 力', unit: 'G', color: '#ef476f' }
  ];

  function drawBlackbox(record) {
    var canvas = document.getElementById('wolf-mfd-blackbox-canvas');
    var legend = document.getElementById('wolf-mfd-blackbox-legend');
    var eventsEl = document.getElementById('wolf-mfd-blackbox-events');
    var title = document.getElementById('wolf-mfd-blackbox-detail-title');
    var samples = (record && Array.isArray(record.samples)) ? record.samples.slice() : [];
    var events = (record && Array.isArray(record.events)) ? record.events : [];
    samples.sort(function (a, b) { return (a.t || 0) - (b.t || 0); });
    blackboxTitleState = null;
    if (title) {
      title.textContent = record
        ? L('mfd.recordTitle', '{title} · {time}{ship} · 樣本 {count}', {
            title: record.title || L('mfd.recordFallback', '黑盒子紀錄'),
            time: fmtTime(record.triggeredAt),
            ship: record.shipName ? ' · ' + record.shipName : '',
            count: samples.length
          })
        : '';
    }
    clearChildren(eventsEl);
    if (!samples.length) {
      if (canvas) canvas.style.display = 'none';
      if (legend) legend.textContent = L('mfd.noSamples', '此紀錄無樣本資料。');
      return;
    }
    var tMin = samples[0].t || 0;
    var tMax = samples[samples.length - 1].t || 0;
    events.forEach(function (ev) {
      if (typeof ev.t === 'number') {
        if (ev.t < tMin) tMin = ev.t;
        if (ev.t > tMax) tMax = ev.t;
      }
    });
    if (tMax <= tMin) tMax = tMin + 1;

    // 圖例（含實際範圍，因各序列獨立正規化）
    var ranges = {};
    var legendParts = [];
    SERIES.forEach(function (s) {
      var min = null, max = null;
      samples.forEach(function (sample) {
        var v = sample[s.key];
        if (typeof v === 'number' && !isNaN(v)) {
          if (min === null || v < min) min = v;
          if (max === null || v > max) max = v;
        }
      });
      ranges[s.key] = { min: min, max: max };
      legendParts.push(L(s.labelKey, s.label) + ' ' + (min === null ? '--' :
        fmt(Math.round(min * 10) / 10) + L('mfd.rangeSep', '～') + fmt(Math.round(max * 10) / 10) + ' ' + s.unit));
    });
    if (legend) legend.textContent = L('mfd.legend', '圖例（各自正規化）：{parts} · 白線 = 觸發時刻，虛線 = 事件', { parts: legendParts.join(' · ') });

    if (eventsEl) {
      events.forEach(function (ev) {
        var li = document.createElement('li');
        var offset = typeof ev.t === 'number' ? ((ev.t - tMin) / 1000).toFixed(1) + 's' : '--';
        li.textContent = offset + ' · ' + (ev.title || ev.kind || L('mfd.eventFallback', '事件')) +
          (ev.level ? L('mfd.eventLevel', '（{level}）', { level: ev.level }) : '');
        eventsEl.appendChild(li);
      });
    }

    if (!canvas) return;
    canvas.style.display = '';
    var ctx = null;
    try { ctx = canvas.getContext('2d'); } catch (e) { ctx = null; }
    if (!ctx) return; // 無 canvas 支援時保留圖例/事件清單，不報錯
    var dpr = window.devicePixelRatio || 1;
    var width = canvas.clientWidth || 800;
    var height = canvas.clientHeight || 260;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    if (ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var padL = 8, padR = 8, padT = 18, padB = 22;
    var plotW = Math.max(10, width - padL - padR);
    var plotH = Math.max(10, height - padT - padB);
    function x(t) { return padL + ((t - tMin) / (tMax - tMin)) * plotW; }

    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, plotW, plotH);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '11px sans-serif';
    ctx.fillText('0s', padL, height - 6);
    var spanText = ((tMax - tMin) / 1000).toFixed(1) + 's';
    ctx.fillText(spanText, Math.max(padL, width - padR - ctx.measureText(spanText).width), height - 6);

    // 事件垂直標記線
    events.forEach(function (ev) {
      if (typeof ev.t !== 'number') return;
      ctx.strokeStyle = ev.level === 'critical' ? 'rgba(239,71,111,0.8)'
        : ev.level === 'warning' ? 'rgba(255,209,102,0.8)' : 'rgba(255,255,255,0.35)';
      if (ctx.setLineDash) ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x(ev.t), padT);
      ctx.lineTo(x(ev.t), padT + plotH);
      ctx.stroke();
      if (ctx.setLineDash) ctx.setLineDash([]);
    });
    // 觸發時刻標記（triggeredAt 與 samples.t 同基準時才畫，避免相對時間誤標）
    var triggeredAtMs = record && record.triggeredAt !== null && record.triggeredAt !== undefined
      ? new Date(record.triggeredAt).getTime() : NaN;
    if (!isNaN(triggeredAtMs) && triggeredAtMs >= tMin && triggeredAtMs <= tMax) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x(triggeredAtMs), padT);
      ctx.lineTo(x(triggeredAtMs), padT + plotH);
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(L('mfd.triggerMark', '觸發'), Math.min(x(triggeredAtMs) + 3, width - 30), padT - 5);
    }

    SERIES.forEach(function (s) {
      var range = ranges[s.key];
      if (!range || range.min === null) return;
      var span = range.max - range.min;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      var started = false;
      samples.forEach(function (sample) {
        var v = sample[s.key];
        if (typeof v !== 'number' || isNaN(v) || typeof sample.t !== 'number') {
          started = false; // 缺值斷線，不跨缺口連線
          return;
        }
        var y = span > 0
          ? padT + plotH - ((v - range.min) / span) * plotH
          : padT + plotH / 2;
        if (!started) { ctx.moveTo(x(sample.t), y); started = true; }
        else ctx.lineTo(x(sample.t), y);
      });
      ctx.stroke();
      ctx.lineWidth = 1;
    });
  }

  function selectBlackbox(id) {
    if (!connected || id === null || id === undefined) return; // 未連線不發請求
    selectedBlackboxId = id;
    renderBlackboxList();
    if (blackboxRecordCache[id]) {
      drawBlackbox(blackboxRecordCache[id]);
      return;
    }
    var title = document.getElementById('wolf-mfd-blackbox-detail-title');
    blackboxTitleState = { kind: 'loading' };
    if (title) title.textContent = L('mfd.loadingRecord', '載入黑盒子紀錄中…');
    window.WolfScBridge.getBlackBoxRecord(id).then(function (record) {
      blackboxRecordCache[id] = record;
      if (selectedBlackboxId === id && connected) drawBlackbox(record);
    }).catch(function () {
      if (selectedBlackboxId === id && connected && title) {
        blackboxTitleState = { kind: 'failed' };
        title.textContent = L('mfd.recordLoadFailed', '黑盒子紀錄載入失敗。');
      }
    });
  }

  // 連線後才抓清單；以 state.blackbox 摘要變化節流，舊版 mfd 無摘要時最多每 60 秒抓一次。
  function maybeFetchBlackbox(state) {
    if (!connected || blackboxFetchInFlight) return;
    if (typeof window.WolfScBridge.getBlackBox !== 'function') return;
    var summary = state && state.blackbox;
    var latest = summary && summary.latest;
    var sig = summary
      ? JSON.stringify([summary.count,
          latest && typeof latest === 'object' ? (latest.id || latest.triggeredAt) : latest])
      : null;
    var now = Date.now();
    if (sig !== null && sig === blackboxSummarySig) return;
    // 'fetched' = 無摘要的舊版 mfd 或上次抓取失敗：60 秒內不重抓。
    if (blackboxSummarySig === 'fetched' && now - blackboxLastFetchAt < 60000) return;
    blackboxFetchInFlight = true;
    blackboxLastFetchAt = now;
    window.WolfScBridge.getBlackBox().then(function (list) {
      blackboxSummarySig = sig === null ? 'fetched' : sig;
      blackboxList = Array.isArray(list) ? list : [];
      if (connected) renderBlackboxList();
    }).catch(function () {
      // 抓取失敗不刷 console；下次 poll 摘要仍不同會再試（60 秒節流下限）
      blackboxSummarySig = 'fetched';
      if (connected && !blackboxList.length) setBlackboxHint('mfd.blackboxLoadFailed', '黑盒子清單載入失敗。');
    }).then(function () { blackboxFetchInFlight = false; });
  }

  function setOffline(statusKey, statusFallback) {
    connected = false;
    applyMfdOfflineState();
    setConnectExpanded(true); // 未連線展開連線區
    detailState = null;
    setStatus(statusKey, statusFallback);
    lastWindows = null;
    renderStats(true);
    resetBlackbox('mfd.blackboxHintOffline', 'Wolf MFD 未連線，連線後顯示黑盒子事件。');
  }

  function renderState(state) {
    if (!connected) setConnectExpanded(false); // 連線成功摺疊（只在轉換時，之後手動展開保留）
    connected = true;
    applyMfdOfflineState();
    var shard = (state && state.shard) || {};
    var auec = (state && state.auec) || {};
    detailState = {
      region: shard.region || '--',
      label: shard.label || 'Shard --',
      rate: fmt(auec.lastFullHourPerHour),
      balance: fmt(auec.balance)
    };
    setStatus('mfd.statusConnected', 'Wolf MFD 已連線');
    var windows = state && state.playstyleStats && state.playstyleStats.windows;
    if (windows && typeof windows === 'object') {
      lastWindows = windows;
    } else if (state && state.contractStats) {
      // 舊版 mfd 只有單一 contractStats：視為「全部」窗，其餘窗顯示無資料。
      lastWindows = { all: { contractStats: state.contractStats, categories: [] } };
    } else {
      lastWindows = null;
    }
    renderStats(false);
    maybeFetchBlackbox(state);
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
    if (stopped || !tabVisible()) return;
    clearTimeout(timer); // 單一 timer：先清舊的再排，避免並行 timer chain
    timer = setTimeout(poll, retryMs);
  }

  function poll() {
    if (!tabVisible()) return; // 非 Wolf MFD / 合約與收入 tab 不輪詢
    if (inFlight) return; // in-flight guard：ready 事件連發不重疊請求
    if (!window.WolfScBridge.isConfigured()) {
      setOffline('mfd.statusOfflineHint', 'Wolf MFD 未連線（在 MFD 網站分頁開啟橋接後，於上方填入 API 位址與 token 連線）');
      return; // 未設定不輪詢；configure 事件到達時再啟動
    }
    stopped = false;
    inFlight = true;
    window.WolfScBridge.getState().then(function (state) {
      retryMs = 15000;
      renderState(state);
      pushPending();
    }).catch(function () {
      setOffline('mfd.statusOffline', 'Wolf MFD 未連線');
      retryMs = Math.min(retryMs * 2, 60000);
    }).then(function () {
      inFlight = false;
      schedule();
    });
  }

  // ---- 連線設定 UI（免 console） ----
  var apiInput = document.getElementById('wolf-mfd-api');
  var tokenInput = document.getElementById('wolf-mfd-token');
  var connectHint = document.getElementById('wolf-mfd-connect-hint');
  var connectHintState = null;
  var tokenSaved = false;
  function renderConnectHint() {
    if (connectHint) connectHint.textContent = connectHintState
      ? L(connectHintState.key, connectHintState.fallback, connectHintState.vars) : '';
  }
  function setConnectHint(key, fallback, vars) {
    connectHintState = key ? { key: key, fallback: fallback, vars: vars || null } : null;
    renderConnectHint();
  }
  function renderTokenPlaceholder() {
    if (tokenInput) {
      tokenInput.placeholder = tokenSaved
        ? L('mfd.tokenSavedPlaceholder', 'Token（已儲存於本分頁）') : 'Token';
    }
  }
  if (window.WolfScBridge.isConfigured()) {
    tokenSaved = true;
    renderTokenPlaceholder();
    setConnectHint('mfd.hintSaved', '已儲存連線設定；切到 Wolf MFD 或合約與收入 tab 時自動輪詢。');
  }
  var connectBtn = document.getElementById('wolf-mfd-connect');
  if (connectBtn) connectBtn.addEventListener('click', function () {
    var apiBase = apiInput ? apiInput.value.trim() : '';
    var token = tokenInput ? tokenInput.value.trim() : '';
    if (!apiBase || !token) { setConnectHint('mfd.hintFill', '請填 API 位址與 token（在 Wolf MFD 網站分頁複製）。'); return; }
    try {
      window.WolfScBridge.configure({ apiBase: apiBase, token: token });
      tokenSaved = true;
      if (tokenInput) tokenInput.value = '';
      renderTokenPlaceholder();
      setConnectHint('mfd.hintSavedConnecting', '連線設定已儲存（sessionStorage），正在連線…');
    } catch (e) {
      setConnectHint('mfd.hintSaveFailed', '連線設定失敗：{msg}',
        { msg: (e && e.message) ? e.message : L('mfd.unknownError', '未知錯誤') });
    }
  });
  var disconnectBtn = document.getElementById('wolf-mfd-disconnect');
  if (disconnectBtn) disconnectBtn.addEventListener('click', function () {
    window.WolfScBridge.clear();
    setConnectExpanded(true);
    tokenSaved = false;
    if (tokenInput) tokenInput.value = '';
    renderTokenPlaceholder();
    setConnectHint('mfd.hintDisconnected', '已中斷並清除本分頁的 token。');
  });

  // Tab 切換：Wolf MFD / 合約與收入 tab 可見才輪詢；切走停 timer（不重複初始化、summary push 保留）。
  Array.prototype.forEach.call(document.querySelectorAll('.tab-btn'), function (btn) {
    btn.addEventListener('click', function () {
      var tab = btn.getAttribute('data-tab');
      if (tab === 'wolf-mfd' || tab === 'contracts') {
        // 本 handler 先於 app.js 註冊：target 尚未 active = 真切換；已 active = 連點同 tab，不重複 poll。
        var target = document.getElementById('tab-' + tab);
        var alreadyActive = !!(target && target.classList.contains('active'));
        if (!alreadyActive && window.WolfScBridge.isConfigured()) {
          stopped = false; clearTimeout(timer); clearTimeout(resumeTimer);
          resumeTimer = setTimeout(poll, 0); // 等 app.js 切換 active 後再 poll
        }
      } else {
        clearTimeout(timer); timer = null;
      }
    });
  });

  window.addEventListener('wolfsc:lang-changed', function () {
    applyConnectCollapse();
    renderStatus();
    renderConnectHint();
    renderTokenPlaceholder();
    renderStats(true);
    blackboxListSig = '';
    // Empty list: re-translate the existing hint (e.g. a load-failed hint)
    // instead of renderBlackboxList() overwriting it with the empty hint.
    if (blackboxList.length > 0) renderBlackboxList();
    else renderBlackboxHint();
    if (selectedBlackboxId !== null && blackboxRecordCache[selectedBlackboxId]) {
      drawBlackbox(blackboxRecordCache[selectedBlackboxId]);
    } else if (blackboxTitleState) {
      var title = document.getElementById('wolf-mfd-blackbox-detail-title');
      if (title) {
        title.textContent = blackboxTitleState.kind === 'loading'
          ? L('mfd.loadingRecord', '載入黑盒子紀錄中…')
          : L('mfd.recordLoadFailed', '黑盒子紀錄載入失敗。');
      }
    }
  });
  window.addEventListener('wolfsc:contract-names', function (e) {
    var list = (e && Array.isArray(e.detail)) ? e.detail : [];
    var sig = JSON.stringify(list);
    if (sig === contractNameSig) return; // 對照無變化不重繪，不打斷 select/勾選
    contractNameSig = sig;
    contractNameMap = buildContractNameMap(list);
    renderStats(true);
  });
  window.addEventListener('wolfsc:backup-restored', function () {
    renderStats(true);
  });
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
  // 橋接設定清除（clear()）：停輪詢、不再打舊 token。
  window.addEventListener('wolfsc-bridge-cleared', function () {
    stopped = true;
    clearTimeout(timer);
    timer = null;
    retryMs = 15000;
    setOffline('mfd.statusBridgeClosed', 'Wolf MFD 未連線（橋接已關閉）');
  });

  poll();
})();
