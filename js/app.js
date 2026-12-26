import { db } from "./db.js";
import { exportUnifiedBackup, importUnifiedBackup, formatBackupSummary, downloadBackupJson } from "./backup.js";
import { SCHEMA_VERSION, parseSingleLogFile, buildDashboardData } from "./parser.js";
import { loadOrFetchCatalogs, importCustomBlueprints } from "./catalogs.js";
import { readLocalizationFromDirHandle, readLocalizationFromFileList, buildLocalizationIndex } from "./localization.js";
import { startVersionWatcher } from "./version-check.js";
import { compileContractRewardsCatalog } from "./dashboard-rewards.js";
import { createDashboardRenderer } from "./dashboard-render.js";

let DATA = null;
let dirHandle = null;
let autoWatchTimer = null;
let isSyncing = false;
let lastGameLogSig = "";
let lastBackupCount = -1;

let overrides = {
  manualBlueprints: {},
  contractRewards: {}
};
let cachedFileEntries = [];
let bpCatalog = null;
let contractRewardsCatalog = null;
let locIndex = null;
let currentLocSig = "";

let activeTab = "blueprints";
const ui = {
  globalSearch: "",
  bpStatusFilter: "all",
  bpCategoryFilter: "all",
  bpVisibleLimit: 200,
  contractsVisibleLimit: 100
};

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
  DATA = buildDashboardData(cachedFileEntries, bpCatalog, overrides, syncStats || {}, locIndex);
  renderer.renderAll();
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

    // Detect versionKey and ensure blueprint catalog cached for that version
    const tmpDash = buildDashboardData(cachedFileEntries, bpCatalog, overrides, {});
    const vKey = tmpDash.meta.versionKey;
    const catRes = await loadOrFetchCatalogs(vKey, forceCatalogs);
    bpCatalog = catRes.bpCatalog;

    const stats = {
      lastSyncUtc: new Date().toISOString(),
      totalFiles: total,
      skippedFiles: skipped,
      newlyParsedFiles: newlyParsed
    };
    await db.saveMeta("lastSyncStats", stats);
    rebuildAndRender(stats);

    const sec = ((performance.now() - t0) / 1000).toFixed(2);
    const locNote = locIndex && locIndex.mappedContracts > 0
      ? `｜語言包 ${locIndex.lang}（對照 ${locIndex.mappedContracts} 任務）`
      : "";
    if (!silent || newlyParsed > 0) {
      showToast(
        `同步完成（${sec} 秒）：共 ${total} 份 log（略過 ${skipped} 份舊備份、解析 ${newlyParsed} 份）｜藍圖目錄 ${bpCatalog ? bpCatalog.count : 0} 筆${locNote}`,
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
      openFolderGuide();
      return;
    }
    await openNativeFolderPicker();
  } catch (err) {
    if (err && err.name === "AbortError") return;
    showToast("無法存取資料夾：" + err.message, "err");
  }
}

// ---------- Rendering (delegated to dashboard-render.js) ----------
const renderer = createDashboardRenderer({
  $,
  getState: () => ({ data: DATA, overrides, locIndex, contractRewardsCatalog, ui }),
  formatIsoToLocal,
  formatDuration,
  escapeHtml,
  saveOverrides,
  rebuildAndRender,
  getLastSyncStats: () => db.getMeta("lastSyncStats")
});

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
  ui.globalSearch = e.target.value;
  ui.bpVisibleLimit = 200;
  ui.contractsVisibleLimit = 100;
  renderer.renderBlueprints();
  renderer.renderContracts();
});

$("bp-status-pills").querySelectorAll(".filter-pill").forEach((p) => {
  p.addEventListener("click", () => {
    ui.bpStatusFilter = p.dataset.status;
    $("bp-status-pills").querySelectorAll(".filter-pill").forEach((x) => x.classList.toggle("active", x === p));
    ui.bpVisibleLimit = 200;
    renderer.renderBlueprints();
  });
});

$("bp-category-select").addEventListener("change", (e) => { ui.bpCategoryFilter = e.target.value; ui.bpVisibleLimit = 200; renderer.renderBlueprints(); });

$("btn-connect").addEventListener("click", () => connectDirectory(Boolean(dirHandle && $("btn-sync").classList.contains("hidden") === false)));
$("btn-banner-action").addEventListener("click", () => connectDirectory(false));

function openFolderGuide() {
  const dialog = $("modal-folder-guide");
  if (!dialog || dialog.open) return;
  if (typeof dialog.showModal === "function") {
    dialog.showModal();
  } else {
    dialog.classList.add("mfd-dialog-fallback");
    dialog.setAttribute("open", "");
  }
}
function closeFolderGuide() {
  const dialog = $("modal-folder-guide");
  if (!dialog) return;
  if (dialog.open && typeof dialog.close === "function") dialog.close();
  dialog.classList.remove("mfd-dialog-fallback");
  dialog.removeAttribute("open");
}
$("modal-folder-guide").addEventListener("click", (e) => {
  if (e.target === e.currentTarget) closeFolderGuide();
});
$("modal-folder-guide").addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("modal-folder-guide").classList.contains("mfd-dialog-fallback")) {
    e.preventDefault();
    closeFolderGuide();
  }
});
$("btn-lang-toggle")?.addEventListener("click", () => showToast("English translation coming in M2", "warn"));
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
  showToast("正在重新抓取最新藍圖目錄...", "warn");
  const vKey = DATA?.meta?.versionKey || "latest";
  const res = await loadOrFetchCatalogs(vKey, true);
  bpCatalog = res.bpCatalog;
  rebuildAndRender(await db.getMeta("lastSyncStats"));
  showToast(`藍圖目錄已更新：共 ${bpCatalog?.count || 0} 筆`, "ok");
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

// Export / Import unified full-site backup (dashboard + MFD + loadout builder)
$("btn-export-backup").addEventListener("click", async () => {
  try {
    const payload = await exportUnifiedBackup({ overrides });
    downloadBackupJson(payload, "wolfsctool-backup");
    showToast("已匯出全站個人設定備份（含儀表板、MFD 與艦船配裝器）。", "ok");
  } catch (err) {
    showToast("匯出備份失敗：" + err.message, "err");
  }
});

$("btn-import-backup").addEventListener("click", () => $("file-import-backup").click());
$("file-import-backup").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const parsed = JSON.parse(await f.text());
    const res = await importUnifiedBackup(parsed);
    if (res.overrides) {
      overrides = res.overrides;
    }
    rebuildAndRender(await db.getMeta("lastSyncStats"));
    window.dispatchEvent(new CustomEvent("wolfsc:backup-restored", { detail: res }));
    showToast(`已成功匯入備份：${formatBackupSummary(res)}`, "ok");
  } catch (err) {
    showToast("匯入備份失敗：" + err.message, "err");
  } finally { e.target.value = ""; }
});

async function loadContractRewardsCatalog() {
  try {
    const res = await fetch("./catalogs/contracts_rewards_catalog.json", { cache: "no-cache" });
    if (!res.ok) return;
    contractRewardsCatalog = compileContractRewardsCatalog(await res.json());
    if (DATA) {
      renderer.renderHeaderAndKpi();
      renderer.renderContracts();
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
      contractRewards: (savedOv.contractRewards && typeof savedOv.contractRewards === "object") ? savedOv.contractRewards : {}
    };
  }
  const savedAutoWatch = await db.getMeta("autoWatch");
  if (typeof savedAutoWatch === "boolean") $("toggle-auto-watch").checked = savedAutoWatch;
  const savedSkipGuide = await db.getMeta("skipFolderGuide");
  if (typeof savedSkipGuide === "boolean") skipFolderGuide = savedSkipGuide;

  cachedFileEntries = await db.getAllFileCache();
  const lastStats = (await db.getMeta("lastSyncStats")) || {};

  // Load blueprint catalog (from IndexedDB or static ./catalogs/blueprints_catalog.json)
  const tmpDash = buildDashboardData(cachedFileEntries, null, overrides, lastStats);
  const catRes = await loadOrFetchCatalogs(tmpDash.meta.versionKey, false);
  bpCatalog = catRes.bpCatalog;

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
