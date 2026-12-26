// Game Log Dashboard DOM renderers (Header/KPI, Blueprints, Contracts, Career, Playtime, MFD broadcast).

import {
  formatDisplayVersion,
  lookupContractReward,
  buildWolfMfdContractNames,
  buildWolfMfdSummaryPayload
} from "./dashboard-rewards.js";
import { t, getLang, translateCoreToken } from "./i18n.js";

export function createDashboardRenderer(ctx) {
  const {
    $,
    getState,
    formatIsoToLocal,
    formatDuration,
    escapeHtml,
    saveOverrides,
    rebuildAndRender,
    getLastSyncStats
  } = ctx;

  function renderHeaderAndKpi() {
    const { data: DATA, contractRewardsCatalog } = getState();
    const m = DATA.meta;
    const ver = formatDisplayVersion(m, contractRewardsCatalog);
    $("meta-version").textContent = translateCoreToken(ver.text);
    $("meta-version").title = translateCoreToken(ver.title);
    $("meta-char").textContent = t("meta.character", { name: m.character || "--" });
    $("meta-sync").textContent = m.totalFiles > 0
      ? t("meta.syncInfo", { time: formatIsoToLocal(m.lastSyncUtc), total: m.totalFiles, skipped: m.skippedFiles, parsed: m.newlyParsedFiles })
      : t("meta.localOnly");

    const bpFound = DATA.blueprints.foundCount;
    const bpTotal = DATA.blueprints.totalCount;
    const pct = bpTotal > 0 ? ((bpFound / bpTotal) * 100).toFixed(1) : "0.0";
    $("kpi-bp-found").textContent = bpFound;
    $("kpi-bp-total").textContent = bpTotal;
    $("kpi-bp-pct").textContent = t("kpi.bpPct", { pct });
    $("tab-badge-bp").textContent = `${bpFound}/${bpTotal}`;
    $("bp-progress-fill").style.width = `${pct}%`;

    const catMeta = m.catalog || {};
    $("bp-catalog-info").textContent = t("bp.catalogInfo", { source: translateCoreToken(catMeta.sourceName || "尚未載入"), version: catMeta.versionKey || "--", time: formatIsoToLocal(catMeta.fetchedUtc) });

    const pt = DATA.playtime;
    $("kpi-play-hours").textContent = pt.totalHours;
    $("kpi-play-sessions").textContent = t("kpi.sessions", { count: pt.sessionCount });
    $("kpi-play-avg").textContent = Math.round(pt.avgMinutes);
    $("kpi-play-longest").textContent = t("kpi.longest", { duration: formatDuration(pt.longestMinutes) });

    if (DATA.contracts) {
      $("tab-badge-contracts").textContent = DATA.contracts.completedCount;
    }
  }

  function populateFilterSelects() {
    const st = getState();
    const bpCats = Array.from(new Set(st.data.blueprints.list.map((b) => b.category || "未分類"))).sort();
    const bpSel = $("bp-category-select");
    bpSel.innerHTML = `<option value="all">${escapeHtml(t("filter.allCategoriesCount", { count: bpCats.length }))}</option>` +
      bpCats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(translateCoreToken(c))}</option>`).join("");
    bpSel.value = bpCats.includes(st.ui.bpCategoryFilter) ? st.ui.bpCategoryFilter : "all";
    st.ui.bpCategoryFilter = bpSel.value;
  }

  function renderBlueprints() {
    const st = getState();
    const DATA = st.data;
    const q = st.ui.globalSearch.trim().toLowerCase();
    const filtered = DATA.blueprints.list.filter((b) => {
      if (st.ui.bpStatusFilter === "found" && !b.found) return false;
      if (st.ui.bpStatusFilter === "missing" && b.found) return false;
      if (st.ui.bpStatusFilter === "log" && b.foundSource !== "log") return false;
      if (st.ui.bpStatusFilter === "manual" && b.foundSource !== "manual") return false;
      if (st.ui.bpCategoryFilter !== "all" && (b.category || "未分類") !== st.ui.bpCategoryFilter) return false;
      if (q && !`${b.name} ${b.category} ${b.subCategory}`.toLowerCase().includes(q)) return false;
      return true;
    });

    filtered.sort((a, b) => (a.found !== b.found ? (a.found ? -1 : 1) : a.name.localeCompare(b.name)));
    const slice = filtered.slice(0, st.ui.bpVisibleLimit);
    const tbody = $("bp-tbody");

    if (slice.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:28px;">${escapeHtml(t("bp.empty"))}</td></tr>`;
    } else {
      tbody.innerHTML = slice.map((b) => {
        let badge = `<span class="pill pill-muted">${escapeHtml(t("filter.missing"))}</span>`;
        if (b.foundSource === "log") badge = `<span class="pill pill-green">${escapeHtml(t("bp.badgeLog"))}</span>`;
        else if (b.foundSource === "manual") badge = `<span class="pill pill-amber">${escapeHtml(t("bp.badgeManual"))}</span>`;
        else if (b.found) badge = `<span class="pill pill-green">${escapeHtml(t("bp.badgeFound"))}</span>`;

        const cstoneBtn = b.outputUuid
          ? `<a class="cstone-link" href="https://finder.cstone.space/Search/${encodeURIComponent(b.outputUuid)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(t("bp.cstoneTitle"))}">cstone ↗</a>`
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
          <td>${escapeHtml(translateCoreToken(b.category || "未分類"))}</td>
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
        st.overrides.manualBlueprints[norm] = { found, updatedUtc: new Date().toISOString() };
        await saveOverrides();
        rebuildAndRender(await getLastSyncStats());
      });
    });

    const footer = $("bp-footer");
    if (filtered.length > slice.length) {
      footer.innerHTML = `<span>${escapeHtml(t("common.showing", { shown: slice.length, total: filtered.length }))}</span><button id="bp-more" class="btn btn-secondary btn-sm">${escapeHtml(t("common.loadMore"))}</button>`;
      $("bp-more").addEventListener("click", () => { st.ui.bpVisibleLimit += 200; renderBlueprints(); });
    } else {
      footer.innerHTML = `<span>${escapeHtml(t("bp.results", { count: filtered.length }))}</span>`;
    }
  }

  function renderPlaytime() {
    const pt = getState().data.playtime;
    const days = [0, 1, 2, 3, 4, 5, 6].map((d) => t(`weekday.${d}`));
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
        html += `<div class="hm-cell ${lvl}" title="${escapeHtml(t("play.heatmapCell", { day: days[d], hour: String(h).padStart(2, "0"), minutes: Math.round(val) }))}"></div>`;
      }
    }
    $("heatmap-container").innerHTML = html + `</div>`;

    const wk = pt.weekly || [];
    const maxWk = Math.max(1, ...wk.map((w) => w.minutes || 0));
    $("weekly-chart").innerHTML = wk.length === 0
      ? `<div class="meta-sub">${escapeHtml(t("play.noSessions"))}</div>`
      : wk.map((w) => {
          const pct = Math.max(2, Math.round((w.minutes / maxWk) * 100));
          const hrs = (w.minutes / 60).toFixed(1);
          return `<div class="wk-row" title="${escapeHtml(t("play.weeklyCell", { week: w.weekStart, sessions: w.sessions, hours: hrs }))}">
            <span class="wk-label">${escapeHtml(w.label)}</span>
            <div class="wk-track"><div class="wk-bar" style="width:${pct}%"></div></div>
            <span class="wk-val">${escapeHtml(t("play.weeklyHours", { hours: hrs }))}</span>
          </div>`;
        }).join("");

    const sess = pt.sessions || [];
    $("sessions-tbody").innerHTML = sess.length === 0
      ? `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:24px;">${escapeHtml(t("play.noSessions"))}</td></tr>`
      : sess.map((s) => {
          const locs = (s.locations || []).slice(0, 4).map((loc) => translateCoreToken(loc)).join(", ") + ((s.locations || []).length > 4 ? " ..." : "");
          const mergeBadge = s.segmentCount > 1 ? ` <span class="pill pill-muted" style="font-size:10px;padding:1px 6px;">${escapeHtml(t("sessions.merged", { count: s.segmentCount }))}</span>` : "";
          return `<tr>
            <td class="mono">${escapeHtml(s.startLocal)}</td>
            <td class="mono">${escapeHtml(s.endLocal)}</td>
            <td><strong>${formatDuration(s.durationMinutes)}</strong>${mergeBadge}</td>
            <td class="mono">${escapeHtml(s.branch || "--")}</td>
            <td class="meta-sub" style="margin:0;">${escapeHtml(locs || "--")}</td>
            <td class="mono" style="color:var(--text-muted);">${escapeHtml(translateCoreToken(s.fileName))}</td>
          </tr>`;
        }).join("");
  }

  function renderContracts() {
    const st = getState();
    const DATA = st.data;
    const { locIndex, contractRewardsCatalog, overrides } = st;
    const ct = DATA.contracts || { acceptedCount: 0, completedCount: 0, failedCount: 0, completionRate: 0, topContracts: [], history: [] };
    $("kpi-ct-accepted").textContent = ct.acceptedCount;
    $("kpi-ct-completed").textContent = ct.completedCount;
    $("kpi-ct-failed").textContent = ct.failedCount;
    $("kpi-ct-rate").textContent = ct.completionRate;

    const getReward = (title, enTitle = "") =>
      lookupContractReward(title, {
        enTitle,
        locIndex,
        contractRewardsCatalog,
        contractRewards: overrides.contractRewards
      });

    let totalEstAuec = 0;
    let matchedCompleted = 0;
    for (const c of ct.topContracts || []) {
      const rw = getReward(c.title, c.enTitle);
      if (rw.matched && c.completed > 0) {
        totalEstAuec += rw.unit * c.completed;
        matchedCompleted += c.completed;
      }
    }
    const totalHours = Number(DATA.playtime?.totalHours || 0);
    const hourly = totalHours > 0 ? Math.round(totalEstAuec / totalHours) : 0;
    $("kpi-ct-auec").textContent = totalEstAuec.toLocaleString("en-US");
    $("kpi-ct-hourly").textContent = hourly.toLocaleString("en-US");
    const locTag = locIndex && locIndex.mappedContracts > 0 ? t("ct.locTag", { lang: locIndex.lang }) : "";
    $("kpi-ct-matched").textContent = ct.completedCount > 0
      ? t("ct.matched", { matched: matchedCompleted, total: ct.completedCount, loc: locTag })
      : t("ct.source", { loc: locTag });

    const q = st.ui.globalSearch.trim().toLowerCase();
    const topList = (ct.topContracts || []).filter((c) => {
      if (!q) return true;
      const en = c.enTitle || (locIndex ? locIndex.resolveContractTitle(c.title).enTitle : "");
      return c.title.toLowerCase().includes(q) || en.toLowerCase().includes(q);
    }).slice(0, 40);
    const tbody = $("contracts-top-tbody");
    tbody.innerHTML = topList.length === 0
      ? `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:20px;">${escapeHtml(t("ct.empty"))}</td></tr>`
      : topList.map((c) => {
          const bpBadge = c.bpDrops > 0 ? `<span class="pill pill-green">${escapeHtml(t("ct.bpDropCount", { count: c.bpDrops }))}</span>` : `<span class="meta-sub" style="margin:0;">--</span>`;
          const rw = getReward(c.title, c.enTitle);
          const subtotal = rw.matched && c.completed > 0 ? rw.unit * c.completed : 0;
          const hint = rw.isCustom
            ? `<span class="meta-sub amber" style="margin:0;">${escapeHtml(t("ct.customHint"))}</span>`
            : (rw.isRange
                ? `<span class="meta-sub" style="margin:0;">${escapeHtml(t("ct.rangeHint", { min: rw.min.toLocaleString("en-US"), max: rw.max.toLocaleString("en-US") }))}</span>`
                : (rw.matched ? `<span class="meta-sub" style="margin:0;">${escapeHtml(t("ct.exactHint"))}</span>` : `<span class="meta-sub" style="margin:0;">${escapeHtml(t("ct.unmatchedHint"))}</span>`));
          const valAttr = rw.isCustom ? String(rw.unit) : "";
          const phAttr = rw.avg > 0 ? String(rw.avg) : t("ct.rewardPlaceholder");
          // 排行榜顯示原始（英文 canonical）合約名，翻譯名只在 hover tooltip 顯示。
          const originalTitle = rw.enTitle || c.title;
          const translatedTitle = rw.enTitle && c.title.toLowerCase() !== rw.enTitle.toLowerCase() ? c.title : "";
          const titleAttr = translatedTitle && getLang() !== "en" ? ` title="${escapeHtml(translatedTitle)}"` : "";
          return `<tr>
            <td${titleAttr}><strong>${escapeHtml(originalTitle)}</strong></td>
            <td class="mono">${c.accepted}</td>
            <td class="mono green">${c.completed}</td>
            <td class="mono" style="color:var(--text-muted);">${c.failed}</td>
            <td>${bpBadge}</td>
            <td style="text-align:right;">
              <div class="ct-reward-wrap">
                <input type="number" min="0" step="500" class="ct-reward-input ${rw.isCustom ? "is-custom" : ""}" data-ct-key="${escapeHtml(rw.key)}" value="${valAttr}" placeholder="${escapeHtml(phAttr)}" title="${escapeHtml(t("ct.rewardTitle"))}" />
                ${hint}
              </div>
            </td>
            <td class="mono ${subtotal > 0 ? "amber" : ""}" style="text-align:right;${subtotal > 0 ? "" : "color:var(--text-muted);"}">${subtotal > 0 ? subtotal.toLocaleString("en-US") : "--"}</td>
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
    const slice = hist.slice(0, st.ui.contractsVisibleLimit);
    $("contracts-hist-tbody").innerHTML = slice.length === 0
      ? `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:20px;">${escapeHtml(t("history.empty"))}</td></tr>`
      : slice.map((c) => {
          let badge = `<span class="pill pill-muted">${escapeHtml(c.action)}</span>`;
          if (c.action === "Complete") badge = `<span class="pill pill-green">${escapeHtml(t("history.badgeComplete"))}</span>`;
          else if (c.action === "Accepted") badge = `<span class="pill pill-indigo">${escapeHtml(t("history.badgeAccepted"))}</span>`;
          else badge = `<span class="pill pill-amber">${escapeHtml(c.action)}</span>`;
          const en = c.enTitle || (locIndex ? locIndex.resolveContractTitle(c.title).enTitle : "");
          const displayTitle = getLang() === "en" && en ? en : c.title;
          const enSub = getLang() !== "en" && en && en.toLowerCase() !== c.title.toLowerCase()
            ? ` <span class="meta-sub">(${escapeHtml(en)})</span>`
            : "";
          return `<tr>
            <td class="mono">${formatIsoToLocal(c.timestampUtc)}</td>
            <td>${badge}</td>
            <td>${escapeHtml(displayTitle)}${enSub}</td>
            <td class="mono" style="color:var(--text-muted);">${escapeHtml(c.sourceFile)}</td>
          </tr>`;
        }).join("");

    const footer = $("contracts-footer");
    if (hist.length > slice.length) {
      footer.innerHTML = `<span>${escapeHtml(t("common.showing", { shown: slice.length, total: hist.length }))}</span><button id="ct-more" class="btn btn-secondary btn-sm">${escapeHtml(t("common.loadMore"))}</button>`;
      $("ct-more").addEventListener("click", () => { st.ui.contractsVisibleLimit += 100; renderContracts(); });
    } else {
      footer.innerHTML = `<span>${escapeHtml(t("history.events", { count: hist.length }))}</span>`;
    }
  }

  function renderStatBars(containerId, rows, colorClass = "") {
    const el = $(containerId);
    if (!rows || rows.length === 0) {
      el.innerHTML = `<div class="meta-sub">${escapeHtml(t("common.noRecords"))}</div>`;
      return;
    }
    const maxV = Math.max(1, ...rows.map((r) => r.value));
    el.innerHTML = rows.map((r) => {
      const pct = Math.max(2, Math.round((r.value / maxV) * 100));
      const cls = r.color || colorClass;
      const sep = getLang() === "en" ? ": " : "：";
      return `<div class="sb-row" title="${escapeHtml(r.label)}${sep}${escapeHtml(r.display)}">
        <span class="sb-label">${escapeHtml(r.label)}</span>
        <div class="sb-track"><div class="sb-fill ${cls}" style="width:${pct}%"></div></div>
        <span class="sb-val">${escapeHtml(r.display)}</span>
      </div>`;
    }).join("");
  }

  function renderCareer() {
    const cr = getState().data.career || {};

    const ships = (cr.ships || []).slice(0, 12).map((s) => ({ label: s.name, value: s.count, display: t("common.times", { count: s.count }) }));
    renderStatBars("career-ships", ships);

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

    const stab = cr.stability || { rawSessions: 0, cleanExits: 0, crashes: 0, crashRate: 0, error30k: 0, regions: [] };
    $("career-stability-sub").textContent = t("career.stabilitySub", { raw: stab.rawSessions, clean: stab.cleanExits, crashes: stab.crashes, rate: stab.crashRate, error30k: stab.error30k });
    const regRows = (stab.regions || []).map((r) => ({ label: translateCoreToken(r.region), value: r.count, display: t("common.times", { count: r.count }) }));
    renderStatBars("career-stability", regRows);

    const inj = cr.injuries || { total: 0, tiers: { 1: 0, 2: 0, 3: 0 }, parts: [] };
    $("career-injury-sub").textContent = t("career.injurySub", { total: inj.total });
    $("career-injury-tiers").innerHTML = `
      <span class="pill pill-amber">${escapeHtml(t("career.tier1", { count: inj.tiers[1] || 0 }))}</span>
      <span class="pill pill-indigo">${escapeHtml(t("career.tier2", { count: inj.tiers[2] || 0 }))}</span>
      <span class="pill pill-muted">${escapeHtml(t("career.tier3", { count: inj.tiers[3] || 0 }))}</span>
    `;
    const partRows = (inj.parts || []).slice(0, 8).map((p) => ({ label: p.part, value: p.count, display: t("common.times", { count: p.count }), color: "red" }));
    renderStatBars("career-injury-parts", partRows);

    const crimes = cr.crimes || { total: 0, recent: [] };
    $("career-crime-sub").textContent = t("career.crimeSub", { total: crimes.total });
    $("career-crimes").innerHTML = crimes.recent.length === 0
      ? `<div class="meta-sub">${escapeHtml(t("career.crimeEmpty"))}</div>`
      : crimes.recent.map((c) =>
          `<div class="crime-item"><span>${escapeHtml(c.message)}</span><span class="mono" style="color:var(--text-muted);">${formatIsoToLocal(c.timestampUtc)}</span></div>`
        ).join("");
  }

  function broadcastWolfMfdSummary() {
    try {
      const { data: DATA, locIndex } = getState();
      if (!DATA) return;
      const estText = ($("kpi-ct-auec")?.textContent || "").replace(/[^0-9]/g, "");
      const contractNames = buildWolfMfdContractNames(DATA, locIndex);
      window.dispatchEvent(new CustomEvent("wolfsc:contract-names", { detail: contractNames }));
      window.dispatchEvent(new CustomEvent("wolfsc:summary", {
        detail: buildWolfMfdSummaryPayload(DATA, estText ? Number(estText) : null)
      }));
    } catch { /* 橋接摘要失敗不影響儀表板 */ }
  }

  function renderAll() {
    renderHeaderAndKpi();
    populateFilterSelects();
    renderBlueprints();
    renderContracts();
    renderCareer();
    renderPlaytime();
    broadcastWolfMfdSummary();
  }

  return {
    renderHeaderAndKpi,
    populateFilterSelects,
    renderBlueprints,
    renderPlaytime,
    renderContracts,
    renderCareer,
    renderAll,
    broadcastWolfMfdSummary
  };
}
