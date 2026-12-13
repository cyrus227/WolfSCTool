import { db } from "./db.js";
import { SCHEMA_VERSION, parseSingleLogFile, buildDashboardData, mapOfficialCategory, extractMainVersion } from "./parser.js";
import { loadOrFetchCatalogs, importCustomBlueprints } from "./catalogs.js";
import { PRIMARY_RESIDENCES, COMMON_STORAGE_LOCATIONS, prettyLocation } from "./locations.js";
import { readLocalizationFromDirHandle, readLocalizationFromFileList, buildLocalizationIndex } from "./localization.js";
import { startVersionWatcher } from "./version-check.js";

let DATA = null;
let dirHandle = null;
let autoWatchTimer = null;
let isSyncing = false;
let lastGameLogSig = "";
let lastBackupCount = -1;

let overrides = {
  manualBlueprints: {},
  dismissedItems: {},
  manualItems: [],
  lastKnownBranch: "",
  patchRules: [],
  contractRewards: {}
};
let selectedCatalogItem = null;
let cachedFileEntries = [];
let bpCatalog = null;
let itemCatalog = null;
let contractRewardsCatalog = null;
let locIndex = null;
let currentLocSig = "";

let activeTab = "blueprints";
let globalSearch = "";
let bpStatusFilter = "all";
let bpCategoryFilter = "all";
let bpVisibleLimit = 200;
let itemLocationFilter = "all";
let itemCategoryFilter = "all";
let showLikelyGone = false;
let itemVisibleLimit = 200;
let contractsVisibleLimit = 100;

const $ = (id) => document.getElementById(id);
const supportsFsApi = typeof window.showDirectoryPicker === "function";

function showToast(msg, type = "ok") {
  const el = $("toast");
  el.textContent = msg;
  el.className = "toast " + type;
  el.classList.remove("hidden");
}

function formatIsoToLocal(iso) {
  if (!iso) return "--";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function formatDuration(mins) {
  const m = Math.round(mins || 0);
  if (m < 60) return `${m} 分鐘`;
  return `${Math.floor(m / 60)} 小時 ${m % 60} 分`;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function saveOverrides() {
  await db.saveMeta("overrides", overrides);
}

function rebuildAndRender(syncStats) {
  DATA = buildDashboardData(cachedFileEntries, bpCatalog, itemCatalog, overrides, syncStats || {}, locIndex);
  renderAll();
}

async function applyLocalizationInfo(iniInfo) {
  if (!iniInfo) return;
  const sig = `${iniInfo.lang}_${iniInfo.size}_${iniInfo.lastModified}`;
  if (sig === currentLocSig && locIndex) return;
  if (!contractRewardsCatalog) await loadContractRewardsCatalog();
  locIndex = buildLocalizationIndex(iniInfo, contractRewardsCatalog, bpCatalog?.blueprints || []);
  currentLocSig = locIndex ? sig : "";
}

function updateConnectionUi(state, folderName = "") {
  const badge = $("watch-badge");
  const banner = $("connect-banner");
  const btnConn = $("btn-connect");
  const btnSync = $("btn-sync");
  const btnFull = $("btn-full-rescan");
  const watchWrap = $("auto-watch-wrap");

  if (state === "connected") {
    const watching = $("toggle-auto-watch").checked;
    badge.textContent = watching ? `● 已連線 ${folderName}（自動監控中）` : `● 已連線 ${folderName}`;
    badge.className = "pill pill-green";
    banner.classList.add("hidden");
    btnConn.textContent = "切換資料夾";
    btnConn.className = "btn btn-secondary";
    btnSync.classList.remove("hidden");
    btnFull.classList.remove("hidden");
    watchWrap.classList.remove("hidden");
  } else if (state === "needs-permission") {
    badge.textContent = `待授權：${folderName}`;
    badge.className = "pill pill-amber";
    banner.classList.remove("hidden");
    $("connect-banner-title").textContent = `已記住先前的資料夾（${folderName}）`;
    $("connect-banner-desc").innerHTML = "瀏覽器安全規定每次重新開啟分頁需點擊一次以恢復讀取權限。點擊右側按鈕即可立刻同步最新 <code>Game.log</code> 並啟用 5 分鐘自動監控。";
    $("btn-banner-action").textContent = "恢復資料夾連線並同步";
    btnConn.textContent = "恢復資料夾連線";
    btnConn.className = "btn btn-primary";
    btnSync.classList.add("hidden");
    btnFull.classList.add("hidden");
    watchWrap.classList.add("hidden");
  } else {
    badge.textContent = cachedFileEntries.length > 0 ? "離線快取模式" : "未連線資料夾";
    badge.className = "pill pill-muted";
    if (cachedFileEntries.length === 0) {
      banner.classList.remove("hidden");
      $("connect-banner-title").textContent = "尚未連線 Star Citizen LIVE 資料夾";
      $("connect-banner-desc").innerHTML = supportsFsApi
        ? "請點擊右側按鈕選擇你的 <code>StarCitizen\\LIVE</code> 資料夾（包含 <code>Game.log</code> 與 <code>logbackups</code>）。檔案只會在本機瀏覽器解析並快取於 IndexedDB，完全不會上傳。"
        : "目前瀏覽器不支援自動資料夾監控（建議使用 Chrome / Edge），但你仍可點擊右側按鈕直接選取 <code>LIVE</code> 資料夾匯入所有 log！";
      $("btn-banner-action").textContent = supportsFsApi ? "選擇 LIVE 資料夾" : "匯入 LIVE 資料夾";
    } else {
      banner.classList.add("hidden");
    }
    btnConn.textContent = supportsFsApi ? "選擇 LIVE 資料夾" : "匯入 LIVE 資料夾";
    btnConn.className = "btn btn-primary";
    btnSync.classList.add("hidden");
    btnFull.classList.add("hidden");
    watchWrap.classList.add("hidden");
  }
}

async function collectFilesFromHandle(handle) {
  const files = [];
  // 1. Game.log in root
  try {
    const gameLogHandle = await handle.getFileHandle("Game.log");
    const f = await gameLogHandle.getFile();
    files.push({ file: f, isLive: true });
  } catch {}

  // 2. logbackups/*.log
  try {
    const backupsDir = await handle.getDirectoryHandle("logbackups");
    for await (const [name, entry] of backupsDir.entries()) {
      if (entry.kind === "file" && name.toLowerCase().endsWith(".log") && !name.toLowerCase().startsWith("psocachegen")) {
        try {
          const f = await entry.getFile();
          files.push({ file: f, isLive: false });
        } catch {}
      }
    }
  } catch {}

  // Fallback: if user directly picked logbackups folder or single folder with .log files
  if (files.length === 0) {
    for await (const [name, entry] of handle.entries()) {
      if (entry.kind === "file" && name.toLowerCase().endsWith(".log") && !name.toLowerCase().startsWith("psocachegen")) {
        try {
          const f = await entry.getFile();
          files.push({ file: f, isLive: name.toLowerCase() === "game.log" });
        } catch {}
      }
    }
  }
  return files;
}

async function syncFileList(fileDescriptors, { fullRescan = false, forceCatalogs = false, silent = false } = {}) {
  if (isSyncing) return;
  isSyncing = true;
  $("btn-sync").disabled = true;
  $("btn-full-rescan").disabled = true;

  const t0 = performance.now();
  try {
    if (fullRescan) {
      await db.clearFileCache();
      cachedFileEntries = [];
    }

    const cacheMap = new Map(cachedFileEntries.map((e) => [e.fileName.toLowerCase(), e]));
    let skipped = 0;
    let newlyParsed = 0;
    const total = fileDescriptors.length;

    for (let i = 0; i < total; i++) {
      const { file, isLive } = fileDescriptors[i];
      const key = file.name.toLowerCase();
      const existing = cacheMap.get(key);

      if (
        !isLive &&
        !fullRescan &&
        existing &&
        existing.schemaVersion === SCHEMA_VERSION &&
        (existing.locSig || "") === currentLocSig &&
        existing.size === file.size &&
        existing.lastModified === file.lastModified
      ) {
        skipped++;
        continue;
      }

      if (!silent && (newlyParsed % 5 === 0 || total > 10)) {
        showToast(`正在解析 Log（${i + 1} / ${total}）：${file.name}...`, "warn");
      }

      const parsed = await parseSingleLogFile(file, locIndex);
      await db.putFileCache(parsed);
      cacheMap.set(key, parsed);
      newlyParsed++;
    }

    cachedFileEntries = Array.from(cacheMap.values());

    // Update live file signature for smart auto-watch
    const liveDesc = fileDescriptors.find((d) => d.isLive);
    if (liveDesc) lastGameLogSig = `${liveDesc.file.size}_${liveDesc.file.lastModified}`;
    lastBackupCount = fileDescriptors.length;

    // Detect versionKey and ensure catalogs cached for that version
    const tmpDash = buildDashboardData(cachedFileEntries, bpCatalog, itemCatalog, overrides, {});
    const vKey = tmpDash.meta.versionKey;
    const catRes = await loadOrFetchCatalogs(vKey, forceCatalogs);
    bpCatalog = catRes.bpCatalog;
    itemCatalog = catRes.itemCatalog;

    const stats = {
      lastSyncUtc: new Date().toISOString(),
      totalFiles: total,
      skippedFiles: skipped,
      newlyParsedFiles: newlyParsed
    };
    await db.saveMeta("lastSyncStats", stats);
    rebuildAndRender(stats);

    // Check if a new game patch (Branch) was detected!
    await checkPatchTransitionPrompt();

    const sec = ((performance.now() - t0) / 1000).toFixed(2);
    const locNote = locIndex && locIndex.mappedContracts > 0
      ? `｜🌐 語言包 ${locIndex.lang}（對照 ${locIndex.mappedContracts} 任務）`
      : "";
    if (!silent || newlyParsed > 0) {
      showToast(
        `同步完成（${sec} 秒）：共 ${total} 份 log（略過 ${skipped} 份舊備份、解析 ${newlyParsed} 份）｜藍圖目錄 ${bpCatalog ? bpCatalog.count : 0} 筆｜物品表 ${itemCatalog ? itemCatalog.count : 0} 筆${locNote}`,
        "ok"
      );
    }
  } catch (err) {
    showToast("同步失敗：" + err.message, "err");
  } finally {
    isSyncing = false;
    $("btn-sync").disabled = false;
    $("btn-full-rescan").disabled = false;
  }
}

async function syncFromConnectedHandle(opts = {}) {
  if (!dirHandle) return;
  const iniInfo = await readLocalizationFromDirHandle(dirHandle);
  if (iniInfo) await applyLocalizationInfo(iniInfo);
  const files = await collectFilesFromHandle(dirHandle);
  if (files.length === 0) {
    showToast("在所選資料夾內找不到 Game.log 或 logbackups/*.log，請確認選擇的是 StarCitizen\\LIVE 資料夾。", "warn");
    return;
  }
  await syncFileList(files, opts);
}

async function autoWatchTick() {
  if (!dirHandle || isSyncing || !$("toggle-auto-watch").checked) return;
  try {
    const files = await collectFilesFromHandle(dirHandle);
    const liveDesc = files.find((d) => d.isLive);
    const curSig = liveDesc ? `${liveDesc.file.size}_${liveDesc.file.lastModified}` : "";
    if (curSig !== lastGameLogSig || files.length !== lastBackupCount) {
      await syncFileList(files, { silent: true });
    }
  } catch {
    // Permission may have been revoked; stop timer silently
  }
}

function startAutoWatch() {
  stopAutoWatch();
  if ($("toggle-auto-watch").checked && dirHandle) {
    autoWatchTimer = setInterval(autoWatchTick, 300000);
  }
  if (dirHandle) updateConnectionUi("connected", dirHandle.name);
}

function stopAutoWatch() {
  if (autoWatchTimer) {
    clearInterval(autoWatchTimer);
    autoWatchTimer = null;
  }
}

let skipFolderGuide = false;

async function openNativeFolderPicker() {
  if (!supportsFsApi) {
    $("dir-fallback-input").click();
    return;
  }
  try {
    const picked = await window.showDirectoryPicker({ id: "sc-live-dir", mode: "read" });
    dirHandle = picked;
    await db.saveHandle(dirHandle);
    updateConnectionUi("connected", dirHandle.name);
    await syncFromConnectedHandle();
    startAutoWatch();
  } catch (err) {
    if (err && err.name === "AbortError") return;
    showToast("無法存取資料夾：" + err.message, "err");
  }
}

async function connectDirectory(pickNew = false) {
  try {
    // If resuming an existing saved handle (not picking a new folder), request permission directly
    if (supportsFsApi && !pickNew && dirHandle) {
      const perm = await dirHandle.requestPermission({ mode: "read" });
      if (perm === "granted") {
        updateConnectionUi("connected", dirHandle.name);
        await syncFromConnectedHandle();
        startAutoWatch();
        return;
      }
    }
    if (!skipFolderGuide) {
      $("chk-skip-guide").checked = false;
      $("modal-folder-guide").classList.remove("hidden");
      return;
    }
    await openNativeFolderPicker();
  } catch (err) {
    if (err && err.name === "AbortError") return;
    showToast("無法存取資料夾：" + err.message, "err");
  }
}

// ---------- Rendering ----------
function formatDisplayVersion(m) {
  if (!m || !m.branch) return { text: "尚未載入 Log", title: "" };
  const cl = String(m.changelist || "").trim();
  const catVer = String(contractRewardsCatalog?.version || "");
  if (cl && catVer && catVer.includes(cl)) {
    const clean = catVer.replace(new RegExp(`[.\\-_]?${cl}$`), "").replace(/-live$/i, "-LIVE").replace(/-ptu$/i, "-PTU");
    return {
      text: `${clean} (${cl})`,
      title: `Game.log 原始分支：${m.branch} · Changelist ${cl}`
    };
  }
  return {
    text: cl ? `${m.branch} (${cl})` : m.branch,
    title: ""
  };
}

function renderHeaderAndKpi() {
  const m = DATA.meta;
  const ver = formatDisplayVersion(m);
  $("meta-version").textContent = ver.text;
  $("meta-version").title = ver.title;
  $("meta-char").textContent = m.character ? `角色：${m.character}` : "角色：--";
  $("meta-sync").textContent = m.totalFiles > 0
    ? `上次同步：${formatIsoToLocal(m.lastSyncUtc)} · 共 ${m.totalFiles} 份 log（略過 ${m.skippedFiles} 份舊備份、解析 ${m.newlyParsedFiles} 份）· 本機 IndexedDB`
    : "所有資料僅儲存於本機瀏覽器 IndexedDB，不會上傳至網路";

  const bpFound = DATA.blueprints.foundCount;
  const bpTotal = DATA.blueprints.totalCount;
  const pct = bpTotal > 0 ? ((bpFound / bpTotal) * 100).toFixed(1) : "0.0";
  $("kpi-bp-found").textContent = bpFound;
  $("kpi-bp-total").textContent = bpTotal;
  $("kpi-bp-pct").textContent = `${pct}% 完成度`;
  $("tab-badge-bp").textContent = `${bpFound}/${bpTotal}`;
  $("bp-progress-fill").style.width = `${pct}%`;

  const catMeta = m.catalog || {};
  $("bp-catalog-info").textContent = `目錄來源：${catMeta.sourceName || "尚未載入"} · 快取版本：${catMeta.versionKey || "--"} · 更新時間：${formatIsoToLocal(catMeta.fetchedUtc)}`;

  const itemCatMeta = m.itemCatalog || {};
  $("item-catalog-info").textContent = `名稱對照表：${itemCatMeta.count || 0} 筆（版本：${itemCatMeta.versionKey || "--"}）· 僅追蹤曾裝備或互動過的物品`;

  const activeOnly = DATA.items.list.filter((x) => !x.likelyGone);
  const locSet = new Set(activeOnly.map((x) => x.lastLocationCode));
  $("kpi-items-count").textContent = DATA.items.activeCount;
  $("kpi-items-locs").textContent = `分佈於 ${locSet.size} 個地點（另有 ${DATA.items.likelyGoneCount} 組疑似消耗/遺落）`;
  $("tab-badge-items").textContent = DATA.items.activeCount;
  $("toggle-likely-gone-text").textContent = `顯示疑似已遺失 / 消耗 (${DATA.items.likelyGoneCount})`;

  const pt = DATA.playtime;
  $("kpi-play-hours").textContent = pt.totalHours;
  $("kpi-play-sessions").textContent = `共 ${pt.sessionCount} 場次`;
  $("kpi-play-avg").textContent = Math.round(pt.avgMinutes);
  $("kpi-play-longest").textContent = `最長 ${formatDuration(pt.longestMinutes)}`;

  if (DATA.contracts) {
    $("tab-badge-contracts").textContent = DATA.contracts.completedCount;
  }

  const restoreBtn = $("btn-restore-items");
  if (DATA.items.dismissedCount > 0) {
    restoreBtn.textContent = `還原已刪除項目 (${DATA.items.dismissedCount})`;
    restoreBtn.classList.remove("hidden");
  } else {
    restoreBtn.classList.add("hidden");
  }
}

function populateFilterSelects() {
  const bpCats = Array.from(new Set(DATA.blueprints.list.map((b) => b.category || "未分類"))).sort();
  const bpSel = $("bp-category-select");
  bpSel.innerHTML = `<option value="all">全部分類 (${bpCats.length})</option>` +
    bpCats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  bpSel.value = bpCats.includes(bpCategoryFilter) ? bpCategoryFilter : "all";
  bpCategoryFilter = bpSel.value;

  const pool = DATA.items.list.filter((x) => showLikelyGone || !x.likelyGone);
  const locCounts = new Map();
  for (const it of pool) {
    const code = it.lastLocationCode || "Unknown";
    const cur = locCounts.get(code) || { code, name: it.lastLocationName || code, count: 0 };
    cur.count++;
    locCounts.set(code, cur);
  }
  const locs = Array.from(locCounts.values()).sort((a, b) => b.count - a.count);

  const locSel = $("item-location-select");
  locSel.innerHTML = `<option value="all">全部地點 (${locs.length})</option>` +
    locs.map((l) => `<option value="${escapeHtml(l.code)}">${escapeHtml(l.name)} (${l.count})</option>`).join("");
  locSel.value = locCounts.has(itemLocationFilter) ? itemLocationFilter : "all";
  itemLocationFilter = locSel.value;

  const chipBar = $("item-location-chips");
  chipBar.innerHTML =
    `<button class="loc-chip ${itemLocationFilter === "all" ? "active" : ""}" data-loc="all">全部地點 <span class="cnt">${pool.length}</span></button>` +
    locs.slice(0, 10).map((l) =>
      `<button class="loc-chip ${itemLocationFilter === l.code ? "active" : ""}" data-loc="${escapeHtml(l.code)}" title="${escapeHtml(l.code)}">${escapeHtml(l.name)} <span class="cnt">${l.count}</span></button>`
    ).join("");

  chipBar.querySelectorAll(".loc-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      itemLocationFilter = btn.dataset.loc;
      $("item-location-select").value = itemLocationFilter;
      itemVisibleLimit = 200;
      populateFilterSelects();
      renderItems();
    });
  });

  const itemCats = Array.from(new Set(DATA.items.list.map((i) => i.category || "其他"))).sort();
  const icSel = $("item-category-select");
  icSel.innerHTML = `<option value="all">全部類型</option>` +
    itemCats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  icSel.value = itemCats.includes(itemCategoryFilter) ? itemCategoryFilter : "all";
  itemCategoryFilter = icSel.value;
}

function renderBlueprints() {
  const q = globalSearch.trim().toLowerCase();
  const filtered = DATA.blueprints.list.filter((b) => {
    if (bpStatusFilter === "found" && !b.found) return false;
    if (bpStatusFilter === "missing" && b.found) return false;
    if (bpStatusFilter === "log" && b.foundSource !== "log") return false;
    if (bpStatusFilter === "manual" && b.foundSource !== "manual") return false;
    if (bpCategoryFilter !== "all" && (b.category || "未分類") !== bpCategoryFilter) return false;
    if (q && !`${b.name} ${b.category} ${b.subCategory}`.toLowerCase().includes(q)) return false;
    return true;
  });

  filtered.sort((a, b) => (a.found !== b.found ? (a.found ? -1 : 1) : a.name.localeCompare(b.name)));
  const slice = filtered.slice(0, bpVisibleLimit);
  const tbody = $("bp-tbody");

  if (slice.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:28px;">沒有符合條件的藍圖</td></tr>`;
  } else {
    tbody.innerHTML = slice.map((b) => {
      let badge = `<span class="pill pill-muted">未取得</span>`;
      if (b.foundSource === "log") badge = `<span class="pill pill-green">✓ Log 取得</span>`;
      else if (b.foundSource === "manual") badge = `<span class="pill pill-amber">✓ 手動補記</span>`;
      else if (b.found) badge = `<span class="pill pill-green">✓ 已取得</span>`;

      const cstoneBtn = b.outputUuid
        ? `<a class="cstone-link" href="https://finder.cstone.space/Search/${encodeURIComponent(b.outputUuid)}" target="_blank" rel="noopener noreferrer" title="在 Cornerstone Item Finder 開啟">cstone ↗</a>`
        : "";
      const dropSrc = b.droppedByContract
        ? `<span class="pill pill-indigo" title="${escapeHtml(b.droppedByContract)}">${escapeHtml(b.droppedByContract)}</span>`
        : `<span class="meta-sub" style="margin:0;">--</span>`;

      return `<tr>
        <td><input type="checkbox" class="bp-checkbox" data-norm="${escapeHtml(b.normalizedName)}" ${b.found ? "checked" : ""} /></td>
        <td>
          <div class="name-row"><strong>${escapeHtml(b.name)}</strong>${cstoneBtn}</div>
          ${b.subCategory ? `<span class="sub-code">${escapeHtml(b.subCategory)}</span>` : ""}
        </td>
        <td>${escapeHtml(b.category || "未分類")}</td>
        <td>${badge}</td>
        <td>${dropSrc}</td>
        <td class="mono">${b.foundAtUtc ? formatIsoToLocal(b.foundAtUtc) : "--"}</td>
      </tr>`;
    }).join("");
  }

  tbody.querySelectorAll(".bp-checkbox").forEach((cb) => {
    cb.addEventListener("change", async () => {
      const norm = cb.dataset.norm;
      const found = cb.checked;
      overrides.manualBlueprints[norm] = { found, updatedUtc: new Date().toISOString() };
      await saveOverrides();
      rebuildAndRender(await db.getMeta("lastSyncStats"));
    });
  });

  const footer = $("bp-footer");
  if (filtered.length > slice.length) {
    footer.innerHTML = `<span>顯示 ${slice.length} / ${filtered.length} 筆</span><button id="bp-more" class="btn btn-secondary btn-sm">載入更多</button>`;
    $("bp-more").addEventListener("click", () => { bpVisibleLimit += 200; renderBlueprints(); });
  } else {
    footer.innerHTML = `<span>共 ${filtered.length} 筆結果</span>`;
  }
}

function renderItems() {
  const q = globalSearch.trim().toLowerCase();
  const filtered = DATA.items.list.filter((it) => {
    if (!showLikelyGone && it.likelyGone) return false;
    if (itemLocationFilter !== "all" && it.lastLocationCode !== itemLocationFilter) return false;
    if (itemCategoryFilter !== "all" && (it.category || "其他") !== itemCategoryFilter) return false;
    if (q && !`${it.displayName} ${it.itemClass} ${it.lastLocationName} ${it.lastLocationCode} ${it.category} ${it.statusReason || ""}`.toLowerCase().includes(q)) return false;
    return true;
  });

  filtered.sort((a, b) => (Boolean(a.likelyGone) !== Boolean(b.likelyGone) ? (a.likelyGone ? 1 : -1) : String(b.lastSeenUtc || "").localeCompare(String(a.lastSeenUtc || ""))));
  $("item-filter-count").textContent = `篩選結果：${filtered.length} 組`;

  const slice = filtered.slice(0, itemVisibleLimit);
  const tbody = $("items-tbody");

  if (slice.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:28px;">沒有符合條件的物品</td></tr>`;
  } else {
    tbody.innerHTML = slice.map((it) => {
      const locClass = it.lastLocationCode === "Equipped" ? "pill-indigo" : "pill-muted";
      const cstoneBtn = it.itemUuid
        ? `<a class="cstone-link" href="https://finder.cstone.space/Search/${encodeURIComponent(it.itemUuid)}" target="_blank" rel="noopener noreferrer" title="在 Cornerstone Item Finder 開啟">cstone ↗</a>`
        : "";
      const qtyBadge = it.count > 1 ? `<span class="qty-badge">× ${it.count}</span>` : "";
      const goneBadge = it.likelyGone && it.statusReason ? `<span class="pill pill-amber" style="margin-top:4px;">${escapeHtml(it.statusReason)}</span>` : "";
      return `<tr class="${it.likelyGone ? "row-gone" : ""}">
        <td>
          <div class="name-row"><strong>${escapeHtml(it.displayName)}</strong>${qtyBadge}${cstoneBtn}</div>
          <span class="sub-code">${escapeHtml(it.itemClass)}</span>
          ${goneBadge}
        </td>
        <td><span class="pill pill-muted">${escapeHtml(it.category || "其他")}</span></td>
        <td><span class="pill ${locClass}" title="${escapeHtml(it.lastLocationCode)}">${escapeHtml(it.lastLocationName)}</span></td>
        <td class="mono">${escapeHtml(it.sourceType)}</td>
        <td class="mono">${formatIsoToLocal(it.lastSeenUtc)}</td>
        <td><button class="btn-danger-ghost btn-dismiss" data-eid="${escapeHtml(it.entityId)}">刪除</button></td>
      </tr>`;
    }).join("");
  }

  tbody.querySelectorAll(".btn-dismiss").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const eid = btn.dataset.eid;
      if (eid.startsWith("manual|")) {
        const mid = eid.slice(7);
        overrides.manualItems = (overrides.manualItems || []).filter((x) => x.id !== mid);
      } else {
        overrides.dismissedItems[eid] = new Date().toISOString();
      }
      await saveOverrides();
      rebuildAndRender(await db.getMeta("lastSyncStats"));
    });
  });

  const footer = $("items-footer");
  if (filtered.length > slice.length) {
    footer.innerHTML = `<span>顯示 ${slice.length} / ${filtered.length} 組</span><button id="items-more" class="btn btn-secondary btn-sm">載入更多</button>`;
    $("items-more").addEventListener("click", () => { itemVisibleLimit += 200; renderItems(); });
  } else {
    footer.innerHTML = `<span>共 ${filtered.length} 組物品</span>`;
  }
}

function renderPlaytime() {
  const pt = DATA.playtime;
  const days = ["週一", "週二", "週三", "週四", "週五", "週六", "週日"];
  const hm = pt.heatmap || [];
  let maxVal = 0;
  for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) if ((hm[d]?.[h] || 0) > maxVal) maxVal = hm[d][h];

  let html = `<div class="hm-grid"><div></div>`;
  for (let h = 0; h < 24; h++) html += `<div class="hm-hour-label">${String(h).padStart(2, "0")}</div>`;
  for (let d = 0; d < 7; d++) {
    html += `<div class="hm-day-label">${days[d]}</div>`;
    for (let h = 0; h < 24; h++) {
      const val = hm[d]?.[h] || 0;
      let lvl = "l0";
      if (val > 0 && maxVal > 0) {
        const r = val / maxVal;
        lvl = r > 0.75 ? "l4" : r > 0.5 ? "l3" : r > 0.25 ? "l2" : "l1";
      }
      html += `<div class="hm-cell ${lvl}" title="${days[d]} ${String(h).padStart(2, "0")}:00–${String(h).padStart(2, "0")}:59 · 累積 ${Math.round(val)} 分鐘"></div>`;
    }
  }
  $("heatmap-container").innerHTML = html + `</div>`;

  const wk = pt.weekly || [];
  const maxWk = Math.max(1, ...wk.map((w) => w.minutes || 0));
  $("weekly-chart").innerHTML = wk.length === 0
    ? `<div class="meta-sub">尚無遊玩紀錄</div>`
    : wk.map((w) => {
        const pct = Math.max(2, Math.round((w.minutes / maxWk) * 100));
        const hrs = (w.minutes / 60).toFixed(1);
        return `<div class="wk-row" title="${w.weekStart} 該週共 ${w.sessions} 場次、${hrs} 小時">
          <span class="wk-label">${escapeHtml(w.label)}</span>
          <div class="wk-track"><div class="wk-bar" style="width:${pct}%"></div></div>
          <span class="wk-val">${hrs} 小時</span>
        </div>`;
      }).join("");

  const sess = pt.sessions || [];
  $("sessions-tbody").innerHTML = sess.length === 0
    ? `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:24px;">尚無遊玩紀錄</td></tr>`
    : sess.map((s) => {
        const locs = (s.locations || []).slice(0, 4).join(", ") + ((s.locations || []).length > 4 ? " ..." : "");
        const mergeBadge = s.segmentCount > 1 ? ` <span class="pill pill-muted" style="font-size:10px;padding:1px 6px;">合併 ${s.segmentCount} 段</span>` : "";
        return `<tr>
          <td class="mono">${escapeHtml(s.startLocal)}</td>
          <td class="mono">${escapeHtml(s.endLocal)}</td>
          <td><strong>${formatDuration(s.durationMinutes)}</strong>${mergeBadge}</td>
          <td class="mono">${escapeHtml(s.branch || "--")}</td>
          <td class="meta-sub" style="margin:0;">${escapeHtml(locs || "--")}</td>
          <td class="mono" style="color:var(--text-muted);">${escapeHtml(s.fileName)}</td>
        </tr>`;
      }).join("");
}

function lookupContractReward(title, enTitle = "") {
  const resolvedEn = enTitle || (locIndex ? locIndex.resolveContractTitle(title).enTitle : "");
  const primaryTitle = resolvedEn || title;
  const key = String(primaryTitle || "").trim().toLowerCase();
  const rawKey = String(title || "").trim().toLowerCase();
  const customVal = (overrides.contractRewards && (overrides.contractRewards[key] ?? overrides.contractRewards[rawKey]));
  let dbMatch = null;
  if (contractRewardsCatalog && key) {
    const tryLookup = (tStr) => {
      const k = String(tStr || "").trim().toLowerCase();
      if (!k) return null;
      let m = contractRewardsCatalog.exact?.[k] || null;
      if (!m && Array.isArray(contractRewardsCatalog._compiledTemplates)) {
        for (const tpl of contractRewardsCatalog._compiledTemplates) {
          if (tpl.re.test(tStr)) { m = tpl; break; }
        }
      }
      if (!m) {
        const stripped = k.replace(/\s*[-–(].*$/, "").trim();
        if (stripped && stripped !== k) m = contractRewardsCatalog.exact?.[stripped] || null;
      }
      return m;
    };
    dbMatch = tryLookup(primaryTitle) || (rawKey !== key ? tryLookup(title) : null);
  }
  const hasCustom = typeof customVal === "number" && !Number.isNaN(customVal) && customVal >= 0;
  const unit = hasCustom ? customVal : (dbMatch ? dbMatch.avg : 0);
  return {
    key,
    enTitle: resolvedEn,
    unit,
    min: dbMatch ? dbMatch.min : 0,
    max: dbMatch ? dbMatch.max : 0,
    avg: dbMatch ? dbMatch.avg : 0,
    isRange: !!(dbMatch && dbMatch.min !== dbMatch.max),
    isCustom: hasCustom,
    matched: hasCustom || !!dbMatch
  };
}

function renderContracts() {
  const ct = DATA.contracts || { acceptedCount: 0, completedCount: 0, failedCount: 0, completionRate: 0, topContracts: [], history: [] };
  $("kpi-ct-accepted").textContent = ct.acceptedCount;
  $("kpi-ct-completed").textContent = ct.completedCount;
  $("kpi-ct-failed").textContent = ct.failedCount;
  $("kpi-ct-rate").textContent = ct.completionRate;

  let totalEstAuec = 0;
  let matchedCompleted = 0;
  for (const c of ct.topContracts || []) {
    const rw = lookupContractReward(c.title, c.enTitle);
    if (rw.matched && c.completed > 0) {
      totalEstAuec += rw.unit * c.completed;
      matchedCompleted += c.completed;
    }
  }
  const totalHours = Number(DATA.playtime?.totalHours || 0);
  const hourly = totalHours > 0 ? Math.round(totalEstAuec / totalHours) : 0;
  $("kpi-ct-auec").textContent = totalEstAuec.toLocaleString("en-US");
  $("kpi-ct-hourly").textContent = hourly.toLocaleString("en-US");
  const locTag = locIndex && locIndex.mappedContracts > 0 ? ` · 🌐 ${locIndex.lang}` : "";
  $("kpi-ct-matched").textContent = ct.completedCount > 0
    ? `已比對 ${matchedCompleted} / ${ct.completedCount} 筆完成合約 · scmdb.net${locTag}`
    : `來源 scmdb.net${locTag}`;

  const q = globalSearch.trim().toLowerCase();
  const topList = (ct.topContracts || []).filter((c) => {
    if (!q) return true;
    const en = c.enTitle || (locIndex ? locIndex.resolveContractTitle(c.title).enTitle : "");
    return c.title.toLowerCase().includes(q) || en.toLowerCase().includes(q);
  }).slice(0, 40);
  const tbody = $("contracts-top-tbody");
  tbody.innerHTML = topList.length === 0
    ? `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:20px;">尚無合約統計紀錄</td></tr>`
    : topList.map((c) => {
        const bpBadge = c.bpDrops > 0 ? `<span class="pill pill-green">★ ${c.bpDrops} 張</span>` : `<span class="meta-sub" style="margin:0;">--</span>`;
        const rw = lookupContractReward(c.title, c.enTitle);
        const subtotal = rw.matched && c.completed > 0 ? rw.unit * c.completed : 0;
        const hint = rw.isCustom
          ? `<span class="meta-sub" style="margin:0;color:#fde68a;">自訂（清除還原）</span>`
          : (rw.isRange
              ? `<span class="meta-sub" style="margin:0;">區間 ${rw.min.toLocaleString("en-US")}–${rw.max.toLocaleString("en-US")}</span>`
              : (rw.matched ? `<span class="meta-sub" style="margin:0;">scmdb 精準值</span>` : `<span class="meta-sub" style="margin:0;">未匹配（可自訂）</span>`));
        const valAttr = rw.isCustom ? String(rw.unit) : "";
        const phAttr = rw.avg > 0 ? String(rw.avg) : "輸入 aUEC";
        // 排行榜顯示原始（英文 canonical）合約名，翻譯名只在 hover tooltip 顯示。
        const originalTitle = rw.enTitle || c.title;
        const translatedTitle = rw.enTitle && c.title.toLowerCase() !== rw.enTitle.toLowerCase() ? c.title : "";
        const titleAttr = translatedTitle ? ` title="${escapeHtml(translatedTitle)}"` : "";
        return `<tr>
          <td${titleAttr}><strong>${escapeHtml(originalTitle)}</strong></td>
          <td class="mono">${c.accepted}</td>
          <td class="mono" style="color:#86efac;">${c.completed}</td>
          <td class="mono" style="color:var(--text-muted);">${c.failed}</td>
          <td>${bpBadge}</td>
          <td style="text-align:right;">
            <div class="ct-reward-wrap">
              <input type="number" min="0" step="500" class="ct-reward-input ${rw.isCustom ? "is-custom" : ""}" data-ct-key="${escapeHtml(rw.key)}" value="${valAttr}" placeholder="${phAttr}" title="留空使用 scmdb.net 預設平均值，輸入數字可覆寫此合約單次獎金" />
              ${hint}
            </div>
          </td>
          <td class="mono" style="text-align:right;color:${subtotal > 0 ? "#fde68a" : "var(--text-muted)"};">${subtotal > 0 ? subtotal.toLocaleString("en-US") : "--"}</td>
        </tr>`;
      }).join("");

  tbody.querySelectorAll(".ct-reward-input").forEach((inp) => {
    inp.onchange = async () => {
      const k = inp.dataset.ctKey;
      const raw = inp.value.trim();
      if (!overrides.contractRewards) overrides.contractRewards = {};
      if (raw === "") {
        delete overrides.contractRewards[k];
      } else {
        const num = Math.max(0, Math.round(Number(raw) || 0));
        overrides.contractRewards[k] = num;
      }
      await saveOverrides();
      renderContracts();
    };
  });

  const hist = (ct.history || []).filter((c) => {
    if (!q) return true;
    const en = c.enTitle || (locIndex ? locIndex.resolveContractTitle(c.title).enTitle : "");
    return c.title.toLowerCase().includes(q) || en.toLowerCase().includes(q);
  });
  const slice = hist.slice(0, contractsVisibleLimit);
  $("contracts-hist-tbody").innerHTML = slice.length === 0
    ? `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:20px;">沒有符合條件的合約紀錄</td></tr>`
    : slice.map((c) => {
        let badge = `<span class="pill pill-muted">${escapeHtml(c.action)}</span>`;
        if (c.action === "Complete") badge = `<span class="pill pill-green">✓ 完成</span>`;
        else if (c.action === "Accepted") badge = `<span class="pill pill-indigo">接取</span>`;
        else badge = `<span class="pill pill-amber">${escapeHtml(c.action)}</span>`;
        const en = c.enTitle || (locIndex ? locIndex.resolveContractTitle(c.title).enTitle : "");
        const enSub = en && en.toLowerCase() !== c.title.toLowerCase()
          ? ` <span class="meta-sub">(${escapeHtml(en)})</span>`
          : "";
        return `<tr>
          <td class="mono">${formatIsoToLocal(c.timestampUtc)}</td>
          <td>${badge}</td>
          <td>${escapeHtml(c.title)}${enSub}</td>
          <td class="mono" style="color:var(--text-muted);">${escapeHtml(c.sourceFile)}</td>
        </tr>`;
      }).join("");

  const footer = $("contracts-footer");
  if (hist.length > slice.length) {
    footer.innerHTML = `<span>顯示 ${slice.length} / ${hist.length} 筆</span><button id="ct-more" class="btn btn-secondary btn-sm">載入更多</button>`;
    $("ct-more").addEventListener("click", () => { contractsVisibleLimit += 100; renderContracts(); });
  } else {
    footer.innerHTML = `<span>共 ${hist.length} 筆合約事件</span>`;
  }
}

function renderStatBars(containerId, rows, colorClass = "") {
  const el = $(containerId);
  if (!rows || rows.length === 0) {
    el.innerHTML = `<div class="meta-sub">尚無紀錄</div>`;
    return;
  }
  const maxV = Math.max(1, ...rows.map((r) => r.value));
  el.innerHTML = rows.map((r) => {
    const pct = Math.max(2, Math.round((r.value / maxV) * 100));
    const cls = r.color || colorClass;
    return `<div class="sb-row" title="${escapeHtml(r.label)}：${escapeHtml(r.display)}">
      <span class="sb-label">${escapeHtml(r.label)}</span>
      <div class="sb-track"><div class="sb-fill ${cls}" style="width:${pct}%"></div></div>
      <span class="sb-val">${escapeHtml(r.display)}</span>
    </div>`;
  }).join("");
}

function renderCareer() {
  const cr = DATA.career || {};

  // 1. Ships Flown
  const ships = (cr.ships || []).slice(0, 12).map((s) => ({ label: s.name, value: s.count, display: `${s.count} 次` }));
  renderStatBars("career-ships", ships);

  // 2. Systems Activity
  const sys = cr.systems || { Stanton: 0, Pyro: 0, Nyx: 0 };
  const sysTotal = (sys.Stanton || 0) + (sys.Pyro || 0) + (sys.Nyx || 0);
  const sysRows = sysTotal > 0
    ? [
        { label: "Stanton", value: sys.Stanton || 0, display: `${Math.round(((sys.Stanton || 0) / sysTotal) * 100)}%`, color: "" },
        { label: "Pyro", value: sys.Pyro || 0, display: `${Math.round(((sys.Pyro || 0) / sysTotal) * 100)}%`, color: "amber" },
        { label: "Nyx", value: sys.Nyx || 0, display: `${Math.round(((sys.Nyx || 0) / sysTotal) * 100)}%`, color: "green" }
      ]
    : [];
  renderStatBars("career-systems", sysRows);

  // 3. Server Regions & Stability
  const stab = cr.stability || { rawSessions: 0, cleanExits: 0, crashes: 0, crashRate: 0, error30k: 0, regions: [] };
  $("career-stability-sub").textContent = `共 ${stab.rawSessions} 次啟動 · 正常退出 ${stab.cleanExits} 次 · 異常/閃退 ${stab.crashes} 次（${stab.crashRate}%）· 30k 斷線 ${stab.error30k} 次`;
  const regRows = (stab.regions || []).map((r) => ({ label: r.region, value: r.count, display: `${r.count} 次` }));
  renderStatBars("career-stability", regRows);

  // 4. Injuries
  const inj = cr.injuries || { total: 0, tiers: { 1: 0, 2: 0, 3: 0 }, parts: [] };
  $("career-injury-sub").textContent = `累計受傷 ${inj.total} 次`;
  $("career-injury-tiers").innerHTML = `
    <span class="pill pill-amber">Tier 1 重傷：${inj.tiers[1] || 0}</span>
    <span class="pill pill-indigo">Tier 2 中傷：${inj.tiers[2] || 0}</span>
    <span class="pill pill-muted">Tier 3 輕傷：${inj.tiers[3] || 0}</span>
  `;
  const partRows = (inj.parts || []).slice(0, 8).map((p) => ({ label: p.part, value: p.count, display: `${p.count} 次`, color: "red" }));
  renderStatBars("career-injury-parts", partRows);

  // 5. Crimes
  const crimes = cr.crimes || { total: 0, recent: [] };
  $("career-crime-sub").textContent = `累計犯罪 / 罰單事件：${crimes.total} 筆`;
  $("career-crimes").innerHTML = crimes.recent.length === 0
    ? `<div class="meta-sub">尚無犯罪或罰單紀錄（良好公民！）</div>`
    : crimes.recent.map((c) =>
        `<div class="crime-item"><span>${escapeHtml(c.message)}</span><span class="mono" style="color:var(--text-muted);">${formatIsoToLocal(c.timestampUtc)}</span></div>`
      ).join("");
}

function renderAll() {
  renderHeaderAndKpi();
  populateFilterSelects();
  renderBlueprints();
  renderItems();
  renderContracts();
  renderCareer();
  renderPlaytime();
  broadcastWolfMfdSummary();
}

// Wolf MFD 橋接：資料更新後廣播摘要（橋接不存在時無人接收，不影響原功能）
function broadcastWolfMfdSummary() {
  try {
    if (!DATA) return;
    const ct = DATA.contracts || {};
    const estText = ($("kpi-ct-auec")?.textContent || "").replace(/[^0-9]/g, "");
    // 合約原始名/英文名對照給收入排行顯示（本頁事件，不經橋接送出）
    const contractNames = [];
    const seenContractNames = new Set();
    for (const c of [...(ct.topContracts || []), ...(ct.history || [])]) {
      if (!c?.title || seenContractNames.has(c.title)) continue;
      seenContractNames.add(c.title);
      const enTitle = c.enTitle || (locIndex ? locIndex.resolveContractTitle(c.title).enTitle : "");
      contractNames.push({ title: c.title, enTitle: enTitle || "" });
      if (contractNames.length >= 500) break;
    }
    window.dispatchEvent(new CustomEvent("wolfsc:contract-names", { detail: contractNames }));
    window.dispatchEvent(new CustomEvent("wolfsc:summary", {
      detail: {
        blueprintsObtained: DATA.blueprints?.foundCount ?? null,
        blueprintsTotal: DATA.blueprints?.totalCount ?? null,
        trackedItems: DATA.items?.activeCount ?? null,
        contractsAccepted: ct.acceptedCount ?? null,
        contractsCompleted: ct.completedCount ?? null,
        contractsFailed: ct.failedCount ?? null,
        estimatedIncomeAuec: estText ? Number(estText) : null,
        playtimeHours: DATA.playtime?.totalHours ?? null,
        blueprintNames: (DATA.blueprints?.list || []).filter((b) => b.found).map((b) => b.name).slice(0, 200),
        // 合約→歷史掉落藍圖對照（明細在本頁藍圖表；mfd 接取時查未取得者一行提醒）
        contractBlueprintDrops: (() => {
          const byContract = new Map();
          for (const b of DATA.blueprints?.list || []) {
            if (!b.droppedByContract || !b.name) continue;
            if (!byContract.has(b.droppedByContract)) byContract.set(b.droppedByContract, []);
            byContract.get(b.droppedByContract).push({ name: b.name, found: Boolean(b.found) });
          }
          return [...byContract.entries()].slice(0, 200)
            .map(([contract, blueprints]) => ({ contract, blueprints: blueprints.slice(0, 50) }));
        })(),
        trackedItemNames: (DATA.items?.list || []).filter((x) => !x.likelyGone)
          .map((x) => x.displayName || x.itemClass || "").filter(Boolean).slice(0, 200),
      },
    }));
  } catch (e) { /* 橋接摘要失敗不影響儀表板 */ }
}

// ---------- Event Listeners ----------
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    activeTab = btn.dataset.tab;
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${activeTab}`));
  });
});

// 近期合約紀錄摺疊：預設摺疊，點擊標題列（或摺疊/展開按鈕）切換。
let contractsHistoryExpanded = false;
$("contracts-history-header")?.addEventListener("click", () => {
  contractsHistoryExpanded = !contractsHistoryExpanded;
  $("contracts-history-body")?.classList.toggle("hidden", !contractsHistoryExpanded);
  $("contracts-history-card")?.classList.toggle("is-collapsed", !contractsHistoryExpanded);
  const toggle = $("contracts-history-toggle");
  if (toggle) {
    toggle.textContent = contractsHistoryExpanded ? "摺疊" : "展開";
    toggle.setAttribute("aria-expanded", contractsHistoryExpanded ? "true" : "false");
  }
});

$("global-search").addEventListener("input", (e) => {
  globalSearch = e.target.value;
  bpVisibleLimit = 200;
  itemVisibleLimit = 200;
  contractsVisibleLimit = 100;
  renderBlueprints();
  renderItems();
  renderContracts();
});

$("bp-status-pills").querySelectorAll(".filter-pill").forEach((p) => {
  p.addEventListener("click", () => {
    bpStatusFilter = p.dataset.status;
    $("bp-status-pills").querySelectorAll(".filter-pill").forEach((x) => x.classList.toggle("active", x === p));
    bpVisibleLimit = 200;
    renderBlueprints();
  });
});

$("bp-category-select").addEventListener("change", (e) => { bpCategoryFilter = e.target.value; bpVisibleLimit = 200; renderBlueprints(); });
$("item-location-select").addEventListener("change", (e) => { itemLocationFilter = e.target.value; itemVisibleLimit = 200; populateFilterSelects(); renderItems(); });
$("item-category-select").addEventListener("change", (e) => { itemCategoryFilter = e.target.value; itemVisibleLimit = 200; renderItems(); });
$("toggle-likely-gone").addEventListener("change", (e) => { showLikelyGone = e.target.checked; itemVisibleLimit = 200; populateFilterSelects(); renderItems(); });

$("btn-connect").addEventListener("click", () => connectDirectory(Boolean(dirHandle && $("btn-sync").classList.contains("hidden") === false)));
$("btn-banner-action").addEventListener("click", () => connectDirectory(false));

const closeFolderGuide = () => $("modal-folder-guide").classList.add("hidden");
$("btn-close-guide").addEventListener("click", closeFolderGuide);
$("btn-guide-cancel").addEventListener("click", closeFolderGuide);
$("btn-guide-proceed").addEventListener("click", async () => {
  if ($("chk-skip-guide").checked) {
    skipFolderGuide = true;
    await db.saveMeta("skipFolderGuide", true);
  }
  closeFolderGuide();
  await openNativeFolderPicker();
});
$("btn-sync").addEventListener("click", () => syncFromConnectedHandle());
$("btn-full-rescan").addEventListener("click", () => syncFromConnectedHandle({ fullRescan: true }));
$("toggle-auto-watch").addEventListener("change", async (e) => {
  await db.saveMeta("autoWatch", e.target.checked);
  if (e.target.checked) startAutoWatch();
  else { stopAutoWatch(); if (dirHandle) updateConnectionUi("connected", dirHandle.name); }
});

$("dir-fallback-input").addEventListener("change", async (e) => {
  const allFiles = Array.from(e.target.files || []);
  const iniInfo = await readLocalizationFromFileList(allFiles);
  if (iniInfo) await applyLocalizationInfo(iniInfo);
  const files = allFiles
    .filter((f) => f.name.toLowerCase().endsWith(".log") && !f.name.toLowerCase().startsWith("psocachegen"))
    .map((f) => ({ file: f, isLive: f.name.toLowerCase() === "game.log" }));
  if (files.length > 0) await syncFileList(files);
  e.target.value = "";
});

$("btn-force-catalogs").addEventListener("click", async () => {
  showToast("正在重新抓取最新藍圖與物品目錄...", "warn");
  const vKey = DATA?.meta?.versionKey || "latest";
  const res = await loadOrFetchCatalogs(vKey, true);
  bpCatalog = res.bpCatalog;
  itemCatalog = res.itemCatalog;
  rebuildAndRender(await db.getMeta("lastSyncStats"));
  showToast(`目錄已更新：藍圖 ${bpCatalog?.count || 0} 筆、物品表 ${itemCatalog?.count || 0} 筆`, "ok");
});

$("btn-import-bp").addEventListener("click", () => $("file-import-bp").click());
$("file-import-bp").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    bpCatalog = await importCustomBlueprints(await f.text(), DATA?.meta?.versionKey);
    rebuildAndRender(await db.getMeta("lastSyncStats"));
    showToast(`已成功匯入 ${bpCatalog.count} 張藍圖！`, "ok");
  } catch (err) {
    showToast("匯入失敗：" + err.message, "err");
  } finally { e.target.value = ""; }
});

$("btn-restore-items").addEventListener("click", async () => {
  overrides.dismissedItems = {};
  await saveOverrides();
  rebuildAndRender(await db.getMeta("lastSyncStats"));
  showToast("已還原所有隱藏的物品紀錄。", "ok");
});

// ---------- Patch Transition Modal (Primary Residence / Full Wipe) ----------
function populatePrimaryResidenceDropdown(selectEl) {
  selectEl.innerHTML = PRIMARY_RESIDENCES
    .map((r) => `<option value="${escapeHtml(r.code)}">${escapeHtml(r.label)}</option>`)
    .join("");
}

function populateLocationDropdown(selectEl) {
  const seen = new Set();
  const opts = [];
  for (const r of COMMON_STORAGE_LOCATIONS) {
    seen.add(r.code.toLowerCase());
    opts.push({ code: r.code, label: r.label });
  }
  if (DATA && DATA.items && DATA.items.list) {
    for (const it of DATA.items.list) {
      const c = it.lastLocationCode;
      if (!c || c === "Equipped" || c === "Unknown" || c === "INVALID_LOCATION_ID") continue;
      if (!seen.has(c.toLowerCase())) {
        seen.add(c.toLowerCase());
        opts.push({ code: c, label: prettyLocation(c) });
      }
    }
  }
  selectEl.innerHTML = opts.map((o) => `<option value="${escapeHtml(o.code)}">${escapeHtml(o.label)}</option>`).join("");
}

function compareSemVer(a, b) {
  const pa = String(a || "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "").split(".").map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da !== db) return da - db;
  }
  return 0;
}

function getEffectiveMainVersion() {
  const m = DATA?.meta;
  if (!m) return "";
  const cl = String(m.changelist || "").trim();
  const catVer = String(contractRewardsCatalog?.version || "");
  const cands = [];
  if (cl && catVer && catVer.includes(cl)) {
    const v = extractMainVersion(catVer);
    if (v) cands.push(v);
  }
  const curDb = extractMainVersion(m.dbVersion || "");
  if (curDb) cands.push(curDb);
  for (const v of (m.distinctDbVersions || [])) {
    const mv = extractMainVersion(v);
    if (mv) cands.push(mv);
  }
  const br = extractMainVersion(m.branch || "");
  if (br) cands.push(br);
  if (!cands.length) return "";
  cands.sort((a, b) => compareSemVer(b, a));
  return cands[0];
}

function openPatchModal(isAuto = false) {
  const newVer = getEffectiveMainVersion() || "最新版本";
  const vers = (DATA?.meta?.distinctDbVersions || []).map(extractMainVersion).filter(Boolean).sort(compareSemVer);
  const prevVer = extractMainVersion(overrides.lastKnownBranch) || (vers.length >= 2 ? vers[vers.length - 2] : "舊版本");
  $("patch-modal-title").textContent = isAuto
    ? `偵測到新遊戲版本：${newVer}`
    : `改版遷移 / 清檔設定（目前版本：${newVer}）`;
  $("patch-modal-desc").textContent = prevVer && prevVer !== newVer
    ? `偵測到遊戲主版本由 ${prevVer} 更新至 ${newVer}。請選擇本次改版是否更換主居住地（LTP 遷移）或為完全清檔（Full Wipe）？（所有藍圖紀錄皆會完整保留）`
    : `選擇將所有舊版本有效物品遷移至新的主居住地，或執行 Full Wipe 移除舊版物品（所有藍圖紀錄皆會完整保留）。`;

  populatePrimaryResidenceDropdown($("patch-residence-select"));
  const lastRule = (overrides.patchRules || []).slice(-1)[0];
  if (lastRule && lastRule.residenceCode && PRIMARY_RESIDENCES.some((r) => r.code === lastRule.residenceCode)) {
    $("patch-residence-select").value = lastRule.residenceCode;
  }

  document.querySelectorAll('input[name="patch-action"]').forEach((r) => {
    r.checked = r.value === "migrate";
  });
  $("patch-residence-wrap").classList.remove("hidden");
  $("modal-patch").classList.remove("hidden");
}

function closePatchModal() {
  $("modal-patch").classList.add("hidden");
}

async function checkPatchTransitionPrompt() {
  const curVer = getEffectiveMainVersion();
  if (!curVer) return;

  const knownVer = extractMainVersion(overrides.lastKnownBranch || "");
  const vers = (DATA?.meta?.distinctDbVersions || []).map(extractMainVersion).filter(Boolean);
  const hasRuleForCur = (overrides.patchRules || []).some(
    (r) => extractMainVersion(r.toBranch || "").toLowerCase() === curVer.toLowerCase()
  );

  // Trigger automatically ONLY when main version strictly INCREASES (never on backwards fallback to sc-alpha-4.10.0)
  if (knownVer && compareSemVer(curVer, knownVer) > 0) {
    openPatchModal(true);
    return;
  }
  if (!knownVer) {
    if (vers.length >= 2 && !hasRuleForCur) {
      openPatchModal(true);
    } else {
      overrides.lastKnownBranch = curVer;
      await saveOverrides();
    }
  } else if (compareSemVer(curVer, knownVer) === 0 && overrides.lastKnownBranch !== curVer) {
    overrides.lastKnownBranch = curVer;
    await saveOverrides();
  }
}

document.querySelectorAll('input[name="patch-action"]').forEach((r) => {
  r.addEventListener("change", () => {
    const val = document.querySelector('input[name="patch-action"]:checked')?.value;
    $("patch-residence-wrap").classList.toggle("hidden", val !== "migrate");
  });
});

$("btn-patch-modal").addEventListener("click", () => openPatchModal(false));
$("btn-close-patch").addEventListener("click", closePatchModal);
$("btn-patch-cancel").addEventListener("click", closePatchModal);
$("btn-patch-apply").addEventListener("click", async () => {
  const action = document.querySelector('input[name="patch-action"]:checked')?.value || "ignore";
  const residenceCode = $("patch-residence-select").value;
  const curVer = getEffectiveMainVersion() || DATA?.meta?.dbVersion || DATA?.meta?.branch || "latest";
  const prevVer = overrides.lastKnownBranch || "";

  overrides.patchRules = overrides.patchRules || [];
  overrides.patchRules.push({
    id: String(Date.now()),
    fromBranch: prevVer,
    toBranch: curVer,
    action,
    residenceCode: action === "migrate" ? residenceCode : "",
    appliedAtUtc: new Date().toISOString()
  });
  overrides.lastKnownBranch = curVer;
  await saveOverrides();
  closePatchModal();
  rebuildAndRender(await db.getMeta("lastSyncStats"));

  if (action === "migrate") {
    showToast(`已完成 LTP 遷移：所有舊版有效物品已搬移至「${prettyLocation(residenceCode)}」，並清除舊版消耗品！`, "ok");
  } else if (action === "wipe") {
    showToast(`已完成 Full Wipe：已移除 ${curVer} 之前的所有物品紀錄，藍圖紀錄已完整保留！`, "ok");
  } else {
    showToast(`已記錄目前資料庫版本為 ${curVer}，物品列表維持原狀。`, "ok");
  }
});

// ---------- Manual Add Item Modal (22,575 Official Items Autocomplete) ----------
function openAddItemModal() {
  selectedCatalogItem = null;
  $("add-item-search").value = "";
  $("add-item-qty").value = "1";
  $("add-item-selected-info").textContent = "";
  $("add-item-suggestions").classList.add("hidden");
  populateLocationDropdown($("add-item-location"), true);
  $("modal-add-item").classList.remove("hidden");
  $("add-item-search").focus();
}

function closeAddItemModal() {
  $("modal-add-item").classList.add("hidden");
}

$("btn-add-item").addEventListener("click", openAddItemModal);
$("btn-close-add-item").addEventListener("click", closeAddItemModal);
$("btn-add-item-cancel").addEventListener("click", closeAddItemModal);

$("add-item-search").addEventListener("input", (e) => {
  const q = e.target.value.trim().toLowerCase();
  selectedCatalogItem = null;
  $("add-item-selected-info").textContent = "";
  const box = $("add-item-suggestions");
  if (q.length < 2 || !itemCatalog || !itemCatalog.items) {
    box.classList.add("hidden");
    return;
  }

  const hits = [];
  for (const [cls, info] of Object.entries(itemCatalog.items)) {
    const name = info.name || "";
    if (name.toLowerCase().includes(q) || cls.toLowerCase().includes(q)) {
      hits.push({ cls, ...info });
      if (hits.length >= 20) break;
    }
  }

  if (hits.length === 0) {
    box.classList.add("hidden");
    return;
  }

  box.innerHTML = hits
    .map((h, idx) => {
      const cat = mapOfficialCategory(h.type, h.subType, h.cls);
      return `<div class="suggest-item" data-idx="${idx}">
        <span><strong>${escapeHtml(h.name)}</strong> <span class="mono" style="color:var(--text-muted);">(${escapeHtml(h.cls)})</span></span>
        <span class="pill pill-muted">${escapeHtml(cat)}</span>
      </div>`;
    })
    .join("");
  box.classList.remove("hidden");

  box.querySelectorAll(".suggest-item").forEach((row) => {
    row.addEventListener("click", () => {
      const h = hits[Number(row.dataset.idx)];
      selectedCatalogItem = h;
      $("add-item-search").value = h.name;
      $("add-item-selected-info").textContent = `已選官方物品：${h.name}（分類：${mapOfficialCategory(h.type, h.subType, h.cls)}）`;
      box.classList.add("hidden");
    });
  });
});

$("btn-add-item-save").addEventListener("click", async () => {
  const rawName = $("add-item-search").value.trim();
  if (!rawName) {
    showToast("請輸入或選擇物品名稱。", "warn");
    return;
  }
  const locationCode = $("add-item-location").value;
  const qty = Math.max(1, parseInt($("add-item-qty").value, 10) || 1);
  const curVer = DATA?.meta?.dbVersion || DATA?.meta?.branch || overrides.lastKnownBranch || "";

  overrides.manualItems = overrides.manualItems || [];
  overrides.manualItems.push({
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    itemClass: selectedCatalogItem ? selectedCatalogItem.cls : rawName,
    displayName: selectedCatalogItem ? selectedCatalogItem.name : rawName,
    itemUuid: selectedCatalogItem ? (selectedCatalogItem.uuid || "") : "",
    category: selectedCatalogItem
      ? mapOfficialCategory(selectedCatalogItem.type, selectedCatalogItem.subType, selectedCatalogItem.cls)
      : "艦船組件",
    locationCode,
    count: qty,
    addedUtc: new Date().toISOString(),
    branch: DATA?.meta?.branch || "",
    dbVersion: curVer
  });

  await saveOverrides();
  closeAddItemModal();
  rebuildAndRender(await db.getMeta("lastSyncStats"));
  showToast(`已新增「${selectedCatalogItem ? selectedCatalogItem.name : rawName} × ${qty}」至 ${prettyLocation(locationCode)}。`, "ok");
});

// Export / Import personal overrides backup
$("btn-export-backup").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), overrides }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `wolfsctool-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast("已匯出個人手動標記與隱藏設定備份。", "ok");
});

$("btn-import-backup").addEventListener("click", () => $("file-import-backup").click());
$("file-import-backup").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const parsed = JSON.parse(await f.text());
    const ov = parsed.overrides || parsed;
    overrides = {
      manualBlueprints: ov.manualBlueprints || {},
      dismissedItems: ov.dismissedItems || {},
      manualItems: Array.isArray(ov.manualItems) ? ov.manualItems : [],
      lastKnownBranch: ov.lastKnownBranch || "",
      patchRules: Array.isArray(ov.patchRules) ? ov.patchRules : [],
      contractRewards: (ov.contractRewards && typeof ov.contractRewards === "object") ? ov.contractRewards : {}
    };
    await saveOverrides();
    rebuildAndRender(await db.getMeta("lastSyncStats"));
    showToast("已成功匯入個人設定備份！", "ok");
  } catch (err) {
    showToast("匯入備份失敗：" + err.message, "err");
  } finally { e.target.value = ""; }
});

async function loadContractRewardsCatalog() {
  try {
    const res = await fetch("./catalogs/contracts_rewards_catalog.json", { cache: "no-cache" });
    if (!res.ok) return;
    const cat = await res.json();
    cat._compiledTemplates = (cat.templates || []).map((t) => {
      try {
        return { ...t, re: new RegExp(t.pattern, "i") };
      } catch {
        return null;
      }
    }).filter(Boolean);
    contractRewardsCatalog = cat;
    if (DATA) {
      renderHeaderAndKpi();
      renderContracts();
    }
  } catch {}
}

async function loadBuildInfo() {
  try {
    const res = await fetch(`./catalogs/build_info.json?t=${Date.now()}`, { cache: "no-store" });
    if (res.ok) {
      const info = await res.json();
      const sha = info.commitSha ? ` (${info.commitSha})` : "";
      $("site-last-updated").textContent = `${formatIsoToLocal(info.builtUtc)}${sha}`;
      startVersionWatcher(info);
      return;
    }
  } catch {}
  if (bpCatalog && bpCatalog.fetchedUtc) {
    $("site-last-updated").textContent = formatIsoToLocal(bpCatalog.fetchedUtc);
  }
  startVersionWatcher();
}

// ---------- Boot ----------
async function init() {
  const savedOv = await db.getMeta("overrides");
  if (savedOv) {
    overrides = {
      manualBlueprints: savedOv.manualBlueprints || {},
      dismissedItems: savedOv.dismissedItems || {},
      manualItems: Array.isArray(savedOv.manualItems) ? savedOv.manualItems : [],
      lastKnownBranch: savedOv.lastKnownBranch || "",
      patchRules: Array.isArray(savedOv.patchRules) ? savedOv.patchRules : [],
      contractRewards: (savedOv.contractRewards && typeof savedOv.contractRewards === "object") ? savedOv.contractRewards : {}
    };
  }
  const savedAutoWatch = await db.getMeta("autoWatch");
  if (typeof savedAutoWatch === "boolean") $("toggle-auto-watch").checked = savedAutoWatch;
  const savedSkipGuide = await db.getMeta("skipFolderGuide");
  if (typeof savedSkipGuide === "boolean") skipFolderGuide = savedSkipGuide;

  cachedFileEntries = await db.getAllFileCache();
  const lastStats = (await db.getMeta("lastSyncStats")) || {};

  // Load catalogs (from IndexedDB or static ./catalogs/*.json)
  const tmpDash = buildDashboardData(cachedFileEntries, null, null, overrides, lastStats);
  const catRes = await loadOrFetchCatalogs(tmpDash.meta.versionKey, false);
  bpCatalog = catRes.bpCatalog;
  itemCatalog = catRes.itemCatalog;

  rebuildAndRender(lastStats);
  loadBuildInfo();
  loadContractRewardsCatalog();

  // Check previously saved directory handle
  if (supportsFsApi) {
    try {
      const savedHandle = await db.getHandle();
      if (savedHandle) {
        dirHandle = savedHandle;
        const perm = await dirHandle.queryPermission({ mode: "read" });
        if (perm === "granted") {
          updateConnectionUi("connected", dirHandle.name);
          await syncFromConnectedHandle({ silent: true });
          startAutoWatch();
          return;
        }
        updateConnectionUi("needs-permission", dirHandle.name);
        return;
      }
    } catch {}
  }
  updateConnectionUi("disconnected");
}

init();
