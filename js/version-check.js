// Lightweight static-site update detector using ./catalogs/build_info.json
// Polls periodically and on tab focus; reveals #btn-site-update when a newer deploy is live.

import { t } from "./i18n.js";

const CHECK_INTERVAL_MS = 3 * 60 * 1000; // 3 minutes
const MIN_FOCUS_GAP_MS = 30 * 1000;      // throttle visibilitychange checks

export function startVersionWatcher(initialInfo = null) {
  const btn = document.getElementById("btn-site-update");
  if (!btn) return;

  let baselineKey = initialInfo ? makeKey(initialInfo) : null;
  let lastCheckAt = Date.now();
  let updateFound = false;
  let updateSha = "";

  function renderUpdateTitle() {
    btn.title = t("update.title", { sha: updateSha });
  }
  // Keep the tooltip in the active language on live language switches.
  window.addEventListener("wolfsc:lang-changed", () => {
    if (updateFound) renderUpdateTitle();
  });

  btn.onclick = () => {
    // Force fresh fetch of HTML & assets
    location.reload();
  };

  function makeKey(info) {
    if (!info) return "";
    return `${info.commitSha || ""}|${info.builtUtc || ""}`;
  }

  async function checkNow() {
    if (updateFound) return;
    lastCheckAt = Date.now();
    try {
      const res = await fetch(`./catalogs/build_info.json?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return;
      const info = await res.json();
      const key = makeKey(info);
      if (!key) return;
      if (!baselineKey) {
        baselineKey = key;
        return;
      }
      if (key !== baselineKey) {
        updateFound = true;
        updateSha = info.commitSha ? ` (${info.commitSha})` : "";
        renderUpdateTitle();
        btn.classList.remove("hidden");
      }
    } catch {}
  }

  if (!baselineKey) checkNow();
  setInterval(checkNow, CHECK_INTERVAL_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() - lastCheckAt >= MIN_FOCUS_GAP_MS) {
      checkNow();
    }
  });
}
