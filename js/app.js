import { db } from "./db.js";
import { exportUnifiedBackup, importUnifiedBackup, formatBackupSummary, downloadBackupJson } from "./backup.js";
import {
  MOBILE_SNAPSHOT_META_KEY,
  buildSyncUrl,
  extractSyncTokenFromHash,
  decodeSyncPayload,
  applyMobileSyncPayload,
  applyMobileSnapshotToData
} from "./mobile-sync.js";
import { renderQrSvg } from "./qr.js";
import { SCHEMA_VERSION, parseSingleLogFile, buildDashboardData } from "./parser.js";
import { loadOrFetchCatalogs, importCustomBlueprints } from "./catalogs.js";
import { readLocalizationFromDirHandle, readLocalizationFromFileList, buildLocalizationIndex } from "./localization.js";
import { startVersionWatcher } from "./version-check.js";
import { compileContractRewardsCatalog } from "./dashboard-rewards.js";
import { createDashboardRenderer } from "./dashboard-render.js";
import { initI18n, toggleLang, t, applyDomI18n, translateCoreToken } from "./i18n.js";

// Resolve language (saved preference -> browser locale) and announce it so
// the classic-script Wolf MFD panel re-renders in the same language.
initI18n();
applyDomI18n();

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
let mobileSnapshot = null;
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
  if (m < 60) return t("duration.minutes", { m });
  return t("duration.hoursMinutes", { h: Math.floor(m / 60), m: m % 60 });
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
  if (mobileSnapshot && !cachedFileEntries.length) {
    applyMobileSnapshotToData(DATA, mobileSnapshot);
  }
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

let connectionState = { state: "disconnected", folderName: "" };

function updateConnectionUi(state, folderName = "") {
  connectionState = { state, folderName };
  const badge = $("watch-badge");
  const banner = $("connect-banner");
  const btnConn = $("btn-connect");
  const btnSync = $("btn-sync");
  const btnFull = $("btn-full-rescan");
  const watchWrap = $("auto-watch-wrap");

  if (state === "connected") {
    const watching = $("toggle-auto-watch").checked;
    badge.textContent = watching ? t("badge.connectedWatching", { folder: folderName }) : t("badge.connected", { folder: folderName });
    badge.className = "pill pill-green";
    banner.classList.add("hidden");
    btnConn.textContent = t("btn.switchFolder");
    btnConn.className = "btn btn-secondary";
    btnSync.classList.remove("hidden");
    btnFull.classList.remove("hidden");
    watchWrap.classList.remove("hidden");
  } else if (state === "needs-permission") {
    badge.textContent = t("badge.needsPermission", { folder: folderName });
    badge.className = "pill pill-amber";
    banner.classList.remove("hidden");
    $("connect-banner-title").textContent = t("banner.rememberedTitle", { folder: folderName });
    $("connect-banner-desc").innerHTML = t("banner.permissionDesc");
    $("btn-banner-action").textContent = t("banner.resumeSync");
    btnConn.textContent = t("btn.resumeFolder");
    btnConn.className = "btn btn-primary";
    btnSync.classList.add("hidden");
    btnFull.classList.add("hidden");
    watchWrap.classList.add("hidden");
  } else {
    badge.textContent = cachedFileEntries.length > 0 ? t("badge.offlineCache") : t("badge.notConnected");
    badge.className = "pill pill-muted";
    if (cachedFileEntries.length === 0) {
      banner.classList.remove("hidden");
      $("connect-banner-title").textContent = t("banner.notConnectedTitle");
      $("connect-banner-desc").innerHTML = supportsFsApi ? t("banner.descFs") : t("banner.descFallback");
      $("btn-banner-action").textContent = supportsFsApi ? t("btn.selectLive") : t("btn.importLive");
    } else {
      banner.classList.add("hidden");
    }
    btnConn.textContent = supportsFsApi ? t("btn.selectLive") : t("btn.importLive");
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
        showToast(t("toast.parsing", { i: i + 1, total, name: file.name }), "warn");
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
      ? t("toast.locNote", { lang: locIndex.lang, count: locIndex.mappedContracts })
      : "";
    if (!silent || newlyParsed > 0) {
      showToast(
        t("toast.syncDone", { sec, total, skipped, parsed: newlyParsed, count: bpCatalog ? bpCatalog.count : 0, loc: locNote }),
        "ok"
      );
    }
  } catch (err) {
    showToast(t("toast.syncFailed", { msg: translateCoreToken(err.message) }), "err");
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
    showToast(t("toast.noLogs"), "warn");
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
    showToast(t("toast.folderFailed", { msg: translateCoreToken(err.message) }), "err");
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
    showToast(t("toast.folderFailed", { msg: translateCoreToken(err.message) }), "err");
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
const tabButtons = Array.from(document.querySelectorAll(".tab-btn"));
function activateTab(btn) {
  activeTab = btn.dataset.tab;
  tabButtons.forEach((b) => {
    const isActive = b === btn;
    b.classList.toggle("active", isActive);
    b.setAttribute("aria-selected", isActive ? "true" : "false");
    b.tabIndex = isActive ? 0 : -1;
  });
  document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${activeTab}`));
}
tabButtons.forEach((btn, idx) => {
  btn.addEventListener("click", () => activateTab(btn));
  btn.addEventListener("keydown", (e) => {
    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabButtons.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabButtons.length) % tabButtons.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = tabButtons.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      activateTab(tabButtons[nextIdx]);
      tabButtons[nextIdx].focus();
    }
  });
});

// 近期合約紀錄摺疊：預設摺疊，點擊標題列（或摺疊/展開按鈕）切換。
let contractsHistoryExpanded = false;
function updateContractsHistoryToggleLabel() {
  const toggle = $("contracts-history-toggle");
  if (toggle) {
    toggle.textContent = contractsHistoryExpanded ? t("common.collapse") : t("common.expand");
    toggle.setAttribute("aria-expanded", contractsHistoryExpanded ? "true" : "false");
  }
}
$("contracts-history-header")?.addEventListener("click", () => {
  contractsHistoryExpanded = !contractsHistoryExpanded;
  $("contracts-history-body")?.classList.toggle("hidden", !contractsHistoryExpanded);
  $("contracts-history-card")?.classList.toggle("is-collapsed", !contractsHistoryExpanded);
  updateContractsHistoryToggleLabel();
});
updateContractsHistoryToggleLabel();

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
$("btn-lang-toggle")?.addEventListener("click", () => {
  toggleLang();
  applyDomI18n();
  updateConnectionUi(connectionState.state, connectionState.folderName);
  updateContractsHistoryToggleLabel();
  $("toast")?.classList.add("hidden");
  if (DATA) renderer.renderAll();
});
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
  showToast(t("toast.catalogFetching"), "warn");
  const vKey = DATA?.meta?.versionKey || "latest";
  const res = await loadOrFetchCatalogs(vKey, true);
  bpCatalog = res.bpCatalog;
  rebuildAndRender(await db.getMeta("lastSyncStats"));
  showToast(t("toast.catalogUpdated", { count: bpCatalog?.count || 0 }), "ok");
});

$("btn-import-bp").addEventListener("click", () => $("file-import-bp").click());
$("file-import-bp").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    bpCatalog = await importCustomBlueprints(await f.text(), DATA?.meta?.versionKey);
    rebuildAndRender(await db.getMeta("lastSyncStats"));
    showToast(t("toast.bpImported", { count: bpCatalog.count }), "ok");
  } catch (err) {
    showToast(t("toast.importFailed", { msg: translateCoreToken(err.message) }), "err");
  } finally { e.target.value = ""; }
});

// Export / Import unified full-site backup (dashboard + MFD + loadout builder)
$("btn-export-backup").addEventListener("click", async () => {
  try {
    const payload = await exportUnifiedBackup({ overrides });
    downloadBackupJson(payload, "wolfsctool-backup");
    showToast(t("toast.backupExported"), "ok");
  } catch (err) {
    showToast(t("toast.backupExportFailed", { msg: translateCoreToken(err.message) }), "err");
  }
});

$("btn-import-backup").addEventListener("click", () => $("file-import-backup").click());

// Mobile QR Sync modal (100% static compressed URL hash)
let currentSyncUrl = "";
function openSyncQrDialog() {
  const dialog = $("modal-mobile-sync");
  if (!dialog || dialog.open) return;
  if (typeof dialog.showModal === "function") {
    dialog.showModal();
  } else {
    dialog.classList.add("mfd-dialog-fallback");
    dialog.setAttribute("open", "");
  }
}
function closeSyncQrDialog() {
  const dialog = $("modal-mobile-sync");
  if (!dialog) return;
  if (dialog.open && typeof dialog.close === "function") dialog.close();
  dialog.classList.remove("mfd-dialog-fallback");
  dialog.removeAttribute("open");
}
$("btn-close-sync-qr")?.addEventListener("click", closeSyncQrDialog);
$("btn-close-sync-qr-2")?.addEventListener("click", closeSyncQrDialog);
$("modal-mobile-sync")?.addEventListener("click", (e) => {
  if (e.target === e.currentTarget) closeSyncQrDialog();
});
$("btn-copy-sync-link")?.addEventListener("click", async () => {
  if (!currentSyncUrl) return;
  try {
    await navigator.clipboard.writeText(currentSyncUrl);
    showToast(t("sync.copied"), "ok");
  } catch {
    window.prompt(t("sync.copyLink"), currentSyncUrl);
  }
});
$("btn-sync-phone")?.addEventListener("click", async () => {
  try {
    const res = await buildSyncUrl({
      baseUrl: location.href,
      data: DATA,
      bpCatalog,
      overrides
    });
    currentSyncUrl = res.url;
    const copyBtn = $("btn-copy-sync-link");
    if (copyBtn) copyBtn.dataset.syncUrl = res.url;
    const svgWrap = $("sync-qr-svg-wrap");
    const metaEl = $("sync-qr-meta");
    const warnEl = $("sync-qr-warn");
    const kb = (res.byteLength / 1024).toFixed(2);
    if (res.exceedsQrLimit) {
      svgWrap.innerHTML = "";
      metaEl.textContent = `${kb} KB`;
      warnEl.textContent = t("sync.tooLargeWarn");
      warnEl.classList.remove("hidden");
    } else {
      const qr = renderQrSvg(res.url);
      svgWrap.innerHTML = qr.svg;
      metaEl.textContent = t("sync.meta", { kb, ver: qr.version });
      if (res.trimmedSaved) {
        warnEl.textContent = t("sync.trimmedWarn");
        warnEl.classList.remove("hidden");
      } else {
        warnEl.classList.add("hidden");
      }
    }
    openSyncQrDialog();
  } catch (err) {
    showToast(t("sync.failed", { msg: err.message }), "err");
  }
});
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
    showToast(t("toast.backupImported", { summary: translateCoreToken(formatBackupSummary(res)) }), "ok");
  } catch (err) {
    showToast(t("toast.backupImportFailed", { msg: translateCoreToken(err.message) }), "err");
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

  // Check incoming #sync=v1.<token> hash from QR code scan (on load and on hashchange)
  async function consumeIncomingSyncHash(rerender = false) {
    const incomingToken = extractSyncTokenFromHash(location.hash);
    if (!incomingToken) return;
    try {
      const payload = await decodeSyncPayload(incomingToken);
      const { stats, updatedOverrides } = await applyMobileSyncPayload(payload, {
        bpCatalog,
        dbApi: db
      });
      if (updatedOverrides) overrides = updatedOverrides;
      history.replaceState(null, "", location.pathname + location.search);
      mobileSnapshot = await db.getMeta(MOBILE_SNAPSHOT_META_KEY);
      if (rerender) rebuildAndRender(lastStats);
      showToast(t("sync.received", {
        bp: stats.blueprintsLog + stats.blueprintsManual,
        cart: stats.cartCount,
        saved: stats.savedCount
      }), "ok");
    } catch (err) {
      showToast(t("sync.failed", { msg: err.message }), "err");
    }
  }
  await consumeIncomingSyncHash(false);
  window.addEventListener("hashchange", () => consumeIncomingSyncHash(true));
  mobileSnapshot = await db.getMeta(MOBILE_SNAPSHOT_META_KEY);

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
