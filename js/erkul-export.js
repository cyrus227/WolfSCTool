// Erkul Bookmarklet Export (100% pure static, pure in-process module)

import { simulatePower, computeHeadlineStats } from "./loadout-engine.js";
import { getPresetDisplayName } from "./loadout-rules.js";
import { t, localizeSlotLabel } from "./i18n.js";

export const ERKUL_BM_VERSION = 5;
export const ERKUL_BM_VER_KEY = "wolfsctool_erkul_bm_ver";

export function buildErkulExportPayload({ ship, slots, itemMaps, rule, powerMode, manualPips }) {
  if (!ship) return null;
  const rawChanges = [];
  const idxByCat = {};
  for (const s of slots) {
    const catIdx = idxByCat[s.category] || 0;
    idxByCat[s.category] = catIdx + 1;
    const itemChanged = s.removed || (s.item?.className !== s.stockItem?.className);
    const missileChanged = s.category === "MissileLauncher" && (s.missileItem?.className || "") !== (s.stockMissile?.className || "");
    if (itemChanged) {
      rawChanges.push({
        cat: s.category,
        idx: catIdx,
        size: s.size,
        control: s.control || "",
        label: localizeSlotLabel(s.label),
        stock: s.stockItem?.name || "",
        target: s.removed ? "" : (s.item?.name || ""),
        removed: !!s.removed,
        bulk: false
      });
    }
    if (missileChanged) {
      rawChanges.push({
        cat: "Missile",
        idx: catIdx,
        size: s.missileSize || 1,
        control: "",
        label: t("loadout.erkul.missileSuffix", { label: localizeSlotLabel(s.label) }),
        stock: s.stockMissile?.name || "",
        target: s.missileItem ? s.missileItem.name : "",
        removed: !s.missileItem,
        bulk: false
      });
    }
  }

  // Collapse uniform WeaponGun / Missile / MissileLauncher changes of the same (cat, size) into a single bulk change
  // ONLY when EVERY slot of that (cat, size) on the entire ship shares the exact same final state (target + removed)
  const bulkKeys = new Set();
  for (const cat of ["WeaponGun", "MissileLauncher", "Missile"]) {
    const slotsBySize = new Map();
    for (const s of slots) {
      if (cat === "Missile") {
        if (s.category !== "MissileLauncher") continue;
        const sz = s.missileSize || 1;
        if (!slotsBySize.has(sz)) slotsBySize.set(sz, []);
        slotsBySize.get(sz).push({ target: s.missileItem?.name || "", removed: !s.missileItem });
      } else if (s.category === cat) {
        const sz = s.size || 1;
        if (!slotsBySize.has(sz)) slotsBySize.set(sz, []);
        slotsBySize.get(sz).push({ target: s.removed ? "" : (s.item?.name || ""), removed: !!s.removed });
      }
    }
    for (const [sz, arr] of slotsBySize.entries()) {
      if (arr.length < 2) continue;
      const first = arr[0];
      const allSameFinal = arr.every((x) => x.removed === first.removed && x.target === first.target);
      if (allSameFinal) {
        const matchingChanges = rawChanges.filter((c) => c.cat === cat && c.size === sz);
        if (matchingChanges.length >= 2) {
          bulkKeys.add(`${cat}|${sz}`);
        }
      }
    }
  }

  const changes = [];
  const emittedBulk = new Set();
  for (const ch of rawChanges) {
    const bk = `${ch.cat}|${ch.size}`;
    if (bulkKeys.has(bk)) {
      if (!emittedBulk.has(bk)) {
        emittedBulk.add(bk);
        const groupMatches = rawChanges.filter((c) => c.cat === ch.cat && c.size === ch.size);
        const stocks = [...new Set(groupMatches.map((c) => c.stock).filter(Boolean))];
        changes.push({
          ...ch,
          bulk: true,
          count: groupMatches.length,
          stocks,
          label: t("loadout.erkul.bulkLabel", { label: ch.label.replace(/\s*#\d+/, ""), size: ch.size, count: groupMatches.length })
        });
      }
    } else {
      changes.push(ch);
    }
  }

  const sim = simulatePower(ship, slots, itemMaps, rule, powerMode, manualPips);
  const stats = computeHeadlineStats(ship, slots, sim.wpnEfficiency, sim.pips);
  const loadoutSummary = slots.map((s) => {
    const ctrl = s.control ? `[${s.control}]` : "";
    const cur = s.removed ? "REMOVED" : (s.item?.name || "--");
    const m = s.category === "MissileLauncher" ? ` (${s.missileItem ? (s.missileCount || 0) : 0}x ${s.missileItem?.name || "REMOVED"})` : "";
    return `S${s.size}${ctrl} ${localizeSlotLabel(s.label)}: ${cur}${m}`;
  });
  return {
    v: 2,
    bmVersion: ERKUL_BM_VERSION,
    ship: ship.name,
    mode: powerMode,
    changes,
    expected: {
      burstDps: stats.burstDps,
      sustainedDps: stats.sustainedDps,
      alpha: stats.alpha,
      shieldHp: stats.shieldHp,
      shieldRegen: stats.shieldRegen,
      missileDmg: stats.missileDmg,
      qtRangeGm: stats.qtRangeGm ? Number(stats.qtRangeGm.toFixed(1)) : null,
      coolingLoadPct: sim.coolingLoadPct,
      aimAssist: sim.aimAssist || 0,
      estEm: sim.estEm,
      estIr: sim.estIr,
      cs: Array.isArray(ship.cs) ? ship.cs : [0, 0, 0],
      totalGen: sim.totalGen,
      wpnEffPct: stats.hasEnergyCap ? stats.wpnEffPct : null
    },
    debug: {
      rule: getPresetDisplayName(rule),
      pips: sim.pips,
      max: sim.max,
      used: sim.used,
      totalGen: sim.totalGen,
      coolingLoadPct: sim.coolingLoadPct,
      coolDemand: sim.coolDemand,
      coolGenTotal: sim.coolGenTotal,
      loadout: loadoutSummary
    }
  };
}

export function buildErkulBookmarkletHref() {
  // Localized strings are pre-built here and injected as a JSON argument:
  // the serialized runner below must stay self-contained for external
  // execution on erkul.games, so it never calls t() itself.
  const I18N = {
    wrongSite: t("loadout.erkul.bm.wrongSite"),
    pastePrompt: t("loadout.erkul.bm.pastePrompt"),
    noData: t("loadout.erkul.bm.noData"),
    badFormat: t("loadout.erkul.bm.badFormat"),
    copyTitle: t("loadout.erkul.bm.copyTitle"),
    copied: t("loadout.erkul.bm.copied"),
    updateWarn: t("loadout.erkul.bm.updateWarn"),
    selectingShip: t("loadout.erkul.bm.selectingShip"),
    switchedShip: t("loadout.erkul.bm.switchedShip"),
    shipNotFound: t("loadout.erkul.bm.shipNotFound"),
    alreadyShip: t("loadout.erkul.bm.alreadyShip"),
    resetDone: t("loadout.erkul.bm.resetDone"),
    shipMenuNotFound: t("loadout.erkul.bm.shipMenuNotFound"),
    skippedRemoved: t("loadout.erkul.bm.skippedRemoved"),
    removeWord: t("loadout.erkul.bm.removeWord"),
    slotNotFound: t("loadout.erkul.bm.slotNotFound"),
    dialogOpenFailed: t("loadout.erkul.bm.dialogOpenFailed"),
    manualRemove: t("loadout.erkul.bm.manualRemove"),
    manualApply: t("loadout.erkul.bm.manualApply"),
    visibleSample: t("loadout.erkul.bm.visibleSample"),
    removedDone: t("loadout.erkul.bm.removedDone"),
    appliedDone: t("loadout.erkul.bm.appliedDone"),
    bulkSuffix: t("loadout.erkul.bm.bulkSuffix"),
    expandWeapons: t("loadout.erkul.bm.expandWeapons"),
    expandMissiles: t("loadout.erkul.bm.expandMissiles"),
    powerSynced: t("loadout.erkul.bm.powerSynced"),
    doneComparing: t("loadout.erkul.bm.doneComparing"),
    metricSustained: t("loadout.colSustainedDps"),
    metricBurst: t("loadout.colBurstDps"),
    metricAlpha: t("loadout.colAlpha"),
    metricShieldHp: t("loadout.erkul.bm.metricShieldHp"),
    metricShieldRegen: t("loadout.erkul.bm.metricShieldRegen"),
    metricMissileDmg: t("loadout.erkul.bm.metricMissileDmg"),
    metricQtRange: t("loadout.erkul.bm.metricQtRange"),
    metricTotalGen: t("loadout.erkul.bm.metricTotalGen"),
    metricCooling: t("loadout.erkul.bm.metricCooling"),
    metricCapEff: t("loadout.erkul.bm.metricCapEff"),
    metricEstEm: t("loadout.erkul.bm.metricEstEm"),
    metricEstIr: t("loadout.erkul.bm.metricEstIr"),
    metricCs: t("loadout.erkul.bm.metricCs"),
    reportTitle: t("loadout.erkul.bm.reportTitle"),
    reportHeader: t("loadout.erkul.bm.reportHeader"),
    statusMatch: t("loadout.erkul.bm.statusMatch"),
    verifyTitle: t("loadout.erkul.bm.verifyTitle"),
    reverify: t("loadout.erkul.bm.reverify"),
    copyReport: t("loadout.erkul.bm.copyReport"),
    debugTitle: t("loadout.erkul.bm.debugTitle"),
    colItem: t("loadout.erkul.bm.colItem"),
    colResult: t("loadout.erkul.bm.colResult"),
    verifyHint: t("loadout.erkul.bm.verifyHint"),
    copiedBtn: t("loadout.erkul.bm.copiedBtn"),
    copyReportPrompt: t("loadout.erkul.bm.copyReportPrompt"),
    issueHeader: t("loadout.erkul.bm.issueHeader"),
    allMatch: t("loadout.erkul.bm.allMatch"),
    noIssues: t("loadout.erkul.bm.noIssues"),
    debugPrompt: t("loadout.erkul.bm.debugPrompt")
  };
  const fn = async (I18N) => {
    const fmt = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : m));
    const PFX = "WOLFSCTOOL_ERKUL:";
    const BM_VER = 5;
    if (!location.hostname.includes("erkul.games")) {
      alert(I18N.wrongSite);
      return;
    }
    let raw = "";
    try { raw = await navigator.clipboard.readText(); } catch {}
    if (!raw || !raw.startsWith(PFX)) {
      raw = prompt(I18N.pastePrompt) || "";
    }
    if (!raw.startsWith(PFX)) {
      alert(I18N.noData);
      return;
    }
    let data;
    try { data = JSON.parse(raw.slice(PFX.length)); } catch { alert(I18N.badFormat); return; }

    const old = document.getElementById("wolf-erkul-hud");
    if (old) old.remove();
    const hud = document.createElement("div");
    hud.id = "wolf-erkul-hud";
    hud.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:999999;width:400px;max-height:78vh;display:flex;flex-direction:column;overflow:hidden;background:#181b22;color:#f1f5f9;border:1px solid #6366f1;border-radius:10px;font:12px/1.45 -apple-system,Segoe UI,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.6);";
    hud.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-bottom:1px solid #2d3548;background:#181b22;flex-shrink:0;"><strong>⚡ WolfSCTool → Erkul <span style="font-size:10px;opacity:.7;">v${BM_VER}</span></strong><button id="wolf-hud-x" style="background:#282c37;color:#fff;border:0;border-radius:5px;padding:2px 8px;cursor:pointer;">✕</button></div><div id="wolf-hud-body" style="flex:1;overflow:auto;padding:10px 12px;"><div id="wolf-hud-log" style="display:flex;flex-direction:column;gap:4px;"></div><div id="wolf-hud-verify" style="margin-top:8px;"></div></div>`;
    document.body.appendChild(hud);
    hud.querySelector("#wolf-hud-x").onclick = () => hud.remove();
    const hudBody = hud.querySelector("#wolf-hud-body");
    const logBox = hud.querySelector("#wolf-hud-log");
    const logLines = [];
    const addLog = (msg, copyTxt = "") => {
      logLines.push(msg);
      const d = document.createElement("div");
      d.style.cssText = "padding:4px 6px;border-radius:5px;background:#1f232d;";
      d.textContent = msg;
      if (copyTxt) {
        d.style.cursor = "pointer";
        d.title = I18N.copyTitle;
        d.onclick = () => { navigator.clipboard.writeText(copyTxt); d.textContent = fmt(I18N.copied, { name: copyTxt }); };
      }
      logBox.appendChild(d);
      if (hudBody) hudBody.scrollTop = hudBody.scrollHeight;
      return d;
    };
    if (Number(data.bmVersion || 1) > BM_VER) {
      const warn = document.createElement("div");
      warn.style.cssText = "padding:6px 8px;border-radius:6px;background:rgba(245,158,11,0.18);border:1px solid #f59e0b;color:#fde68a;font-weight:600;margin-bottom:4px;";
      warn.textContent = fmt(I18N.updateWarn, { current: BM_VER, latest: data.bmVersion });
      logBox.appendChild(warn);
      logLines.push(warn.textContent);
    }

    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const setVal = (inp, val) => {
      const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      desc.set.call(inp, val);
      inp.dispatchEvent(new Event("input", { bubbles: true }));
      inp.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const norm = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
    const closeDialog = async () => {
      const cancel = document.querySelector(".erkul-swap-dialog button.swap-cancel");
      if (cancel) cancel.click();
      else document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await wait(250);
    };
    const waitDialogClosed = async () => {
      for (let i = 0; i < 20; i++) {
        if (!document.querySelector("div.erkul-swap-dialog[role='dialog']")) return;
        if (i === 10) await closeDialog();
        await wait(80);
      }
    };
    const waitDialogOpen = async () => {
      for (let i = 0; i < 20; i++) {
        const d = document.querySelector("div.erkul-swap-dialog[role='dialog']");
        if (d) return d;
        await wait(80);
      }
      return null;
    };

    /* 1. Select Ship */
    addLog(fmt(I18N.selectingShip, { ship: data.ship }));
    const shipInput = document.querySelector("erkul-ship-selection input.p-autocomplete-input[role='combobox']");
    if (shipInput) {
      if (norm(shipInput.placeholder) !== norm(data.ship)) {
        shipInput.focus();
        shipInput.click();
        await wait(200);
        setVal(shipInput, data.ship);
        await wait(450);
        const opts = [...document.querySelectorAll("div.erkul-ship-autocomplete-panel li.p-autocomplete-option[role='option']")];
        const tn = norm(data.ship);
        const exact = opts.find((o) => norm(o.getAttribute("aria-label") || o.textContent) === tn)
          || opts.find((o) => norm(o.getAttribute("aria-label") || o.textContent).includes(tn));
        if (exact) {
          exact.click();
          await wait(750);
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
          shipInput.blur();
          await wait(250);
          addLog(fmt(I18N.switchedShip, { ship: data.ship }));
        } else {
          shipInput.blur();
          addLog(fmt(I18N.shipNotFound, { ship: data.ship }), data.ship);
        }
      } else {
        addLog(fmt(I18N.alreadyShip, { ship: data.ship }));
        const shareBtn = [...document.querySelectorAll("button")].find((b) => norm(b.textContent) === "share");
        const actCard = shareBtn?.closest(".p-card, section, div.actions, [class*='action']") || shareBtn?.parentElement?.parentElement;
        const rstBtn = actCard
          ? [...actCard.querySelectorAll("button")].find((b) => /^reset/i.test(norm(b.textContent)))
          : [...document.querySelectorAll("button")].find((b) => norm(b.textContent) === "reset" && !b.closest("erkul-weapon-panel, erkul-missile-panel"));
        if (rstBtn) {
          rstBtn.click();
          await wait(160);
          rstBtn.click();
          await wait(500);
          addLog(I18N.resetDone);
        }
      }
    } else {
      addLog(I18N.shipMenuNotFound, data.ship);
    }

    /* 2. Apply changes in two phases:
     *    Phase A: Bulk changes (Apply to all) + core components while Weapon/Missile panels are collapsed
     *    Phase B: Individual non-bulk WeaponGun / Missile / MissileLauncher changes after clicking Expand all
     */
    const clickPanelBtn = async (panelSel, names) => {
      const panel = document.querySelector(panelSel);
      if (!panel) return false;
      const btn = [...panel.querySelectorAll("button")].find((b) => names.includes(norm(b.textContent)));
      if (!btn) return false;
      btn.click();
      await wait(320);
      return true;
    };

    const allChanges = data.changes || [];
    const isArmamentCat = (cat) => cat === "WeaponGun" || cat === "MissileLauncher" || cat === "Missile";
    const bulkChanges = allChanges.filter((c) => c.bulk);
    const coreChanges = allChanges.filter((c) => !c.bulk && !isArmamentCat(c.cat));
    const indivWpnChanges = allChanges.filter((c) => !c.bulk && c.cat === "WeaponGun");
    const indivMslChanges = allChanges.filter((c) => !c.bulk && (c.cat === "MissileLauncher" || c.cat === "Missile"));

    const selectorMap = {
      WeaponGun: "erkul-weapon-panel .node-card--gun .va-g.is-modifiable.va-g--btn[role='button']",
      MissileLauncher: "erkul-missile-panel .mc-cc.is-modifiable.mc-cc--btn[role='button']",
      Missile: "erkul-missile-panel .mc-g.is-modifiable.mc-g--btn[role='button']",
      Shield: "erkul-shields-panel div.sh-card.sh-card--swappable[role='button']",
      QuantumDrive: "erkul-quantum-drive-panel div.qd-card.qd-card--swappable[role='button']",
      Cooler: "erkul-coolers-panel div.cl-card.cl-card--swappable[role='button']",
      PowerPlant: "erkul-power-plants-panel div.pp-card.pp-card--swappable[role='button']",
      Radar: "erkul-radar-panel div.rd-card.rd-card--swappable[role='button']"
    };

    const applyChangeList = async (list) => {
      for (const ch of list) {
        const sel = selectorMap[ch.cat];
        const stockNames = (ch.stocks && ch.stocks.length ? ch.stocks : (ch.stock ? [ch.stock] : [])).map(norm);
        const szTag = ch.size ? `s${ch.size}` : "";
        const tnNorm = norm(ch.target || "");
        const maxPasses = ch.bulk ? Math.max(2, ch.count || 2) : 1;
        let appliedPasses = 0;

        for (let pass = 0; pass < maxPasses; pass++) {
          const cards = sel ? [...document.querySelectorAll(sel)] : [];
          let card = null;
          if (stockNames.length) {
            card = cards.find((c) => {
              const txt = norm(c.textContent);
              if (!ch.removed && tnNorm && txt.includes(tnNorm)) return false;
              return stockNames.some((sn) => txt.includes(sn)) && (!szTag || txt.includes(szTag));
            }) || cards.find((c) => {
              const txt = norm(c.textContent);
              if (!ch.removed && tnNorm && txt.includes(tnNorm)) return false;
              return stockNames.some((sn) => txt.includes(sn));
            });
          }
          if (!card && pass > 0) break; /* Bulk already finished all matching groups */
          if (!card && ch.removed) {
            addLog(fmt(I18N.skippedRemoved, { label: ch.label }));
            break;
          }
          if (!card && ch.cat !== "WeaponGun" && cards[ch.idx]) card = cards[ch.idx];
          if (!card && ch.cat !== "WeaponGun" && cards[0]) card = cards[0];
          if (!card) {
            addLog(fmt(I18N.slotNotFound, { label: ch.label, target: ch.removed ? I18N.removeWord : ch.target }), ch.target || ch.stock);
            break;
          }

          await waitDialogClosed();
          card.scrollIntoView({ block: "center" });
          await wait(140);
          card.click();
          const dlg = await waitDialogOpen();
          if (!dlg) {
            addLog(fmt(I18N.dialogOpenFailed, { label: ch.label }), ch.target || ch.stock);
            break;
          }

          const bulkChk = dlg.querySelector("label.swap-bulk input[type='checkbox']");
          if (bulkChk) {
            const wantBulk = !!ch.bulk;
            if (bulkChk.checked !== wantBulk) {
              bulkChk.click();
              await wait(120);
            }
          }

          if (ch.removed) {
            const rmBtn = dlg.querySelector("button.swap-remove");
            if (rmBtn) {
              rmBtn.click();
              await waitDialogClosed();
              await wait(140);
              appliedPasses++;
            } else {
              await closeDialog();
              await waitDialogClosed();
              addLog(fmt(I18N.manualRemove, { label: ch.label }));
              break;
            }
            continue;
          }

          const normItem = (s) => norm(s).replace(/['"’`]/g, "");
          const searchInp = dlg.querySelector(".swap-search input");
          const cleanQuery = String(ch.target || "").replace(/['"’`]/g, "").trim();
          if (searchInp) {
            setVal(searchInp, cleanQuery);
            await wait(380);
          }

          const tn = normItem(ch.target);
          const findMatch = () => {
            const rows = [...dlg.querySelectorAll("tr.swap-body-row")];
            return rows.find((r) => {
              const nm = r.querySelector("span.swap-row-name");
              return normItem(nm?.getAttribute("title") || nm?.textContent || r.textContent) === tn;
            }) || rows.find((r) => {
              const nm = r.querySelector("span.swap-row-name");
              return normItem(nm?.getAttribute("title") || nm?.textContent || r.textContent).includes(tn);
            });
          };
          let match = findMatch();
          if (!match && searchInp && cleanQuery.includes(" ")) {
            const fallbackToken = cleanQuery.split(/\s+/).sort((a, b) => b.length - a.length)[0];
            setVal(searchInp, fallbackToken);
            await wait(380);
            match = findMatch();
          }
          if (!match && searchInp) {
            setVal(searchInp, "");
            await wait(320);
            match = findMatch();
          }

          if (match) {
            match.click();
            await waitDialogClosed();
            await wait(140);
            appliedPasses++;
          } else {
            const sample = [...dlg.querySelectorAll("tr.swap-body-row span.swap-row-name")].slice(0, 3).map((x) => x.textContent.trim()).join(", ");
            await closeDialog();
            await waitDialogClosed();
            addLog(fmt(I18N.manualApply, { target: ch.target, sample: sample ? fmt(I18N.visibleSample, { sample }) : "" }), ch.target);
            break;
          }
        }

        if (appliedPasses > 0) {
          if (ch.removed) {
            addLog(fmt(I18N.removedDone, { label: ch.label, bulk: ch.bulk ? fmt(I18N.bulkSuffix, { count: appliedPasses }) : "" }));
          } else {
            addLog(fmt(I18N.appliedDone, { label: ch.label, target: ch.target, bulk: ch.bulk ? fmt(I18N.bulkSuffix, { count: appliedPasses }) : "" }));
          }
        }
      }
    };

    if (bulkChanges.some((c) => c.cat === "WeaponGun")) {
      await clickPanelBtn("erkul-weapon-panel", ["collapse all"]);
    }
    if (bulkChanges.some((c) => c.cat === "Missile" || c.cat === "MissileLauncher")) {
      await clickPanelBtn("erkul-missile-panel", ["collapse all"]);
    }
    if (bulkChanges.length) {
      await applyChangeList(bulkChanges);
    }
    if (coreChanges.length) {
      await applyChangeList(coreChanges);
    }
    if (indivWpnChanges.length) {
      if (await clickPanelBtn("erkul-weapon-panel", ["expand all", "expand weapons"])) {
        addLog(I18N.expandWeapons);
      }
      await applyChangeList(indivWpnChanges);
    }
    if (indivMslChanges.length) {
      if (await clickPanelBtn("erkul-missile-panel", ["expand all", "expand missiles"])) {
        addLog(I18N.expandMissiles);
      }
      await applyChangeList(indivMslChanges);
    }
    /* 2c. Sync SCM/NAV mode & exact Power Management pips to match WolfSCTool */
    const targetPips = data.debug?.pips || null;
    const pwrCardSync = [...document.querySelectorAll("erkul-power-management .erkul-power-card")].find((el) => el.offsetParent !== null)
      || document.querySelector("erkul-power-management .erkul-power-card");
    if (pwrCardSync && targetPips) {
      const wantNav = data.mode === "nav" || data.mode === "sneak_nav";
      const modeBtns = [...pwrCardSync.querySelectorAll("button, .p-togglebutton")];
      const wantBtn = modeBtns.find((b) => norm(b.textContent) === (wantNav ? "nav" : "scm"));
      if (wantBtn && !wantBtn.classList.contains("p-togglebutton-checked") && wantBtn.getAttribute("aria-pressed") !== "true") {
        wantBtn.click();
        await wait(250);
      }

      const cols = [...pwrCardSync.querySelectorAll("erkul-power-column")];
      let coolIdx = 0;
      const mapped = [];
      for (const col of cols) {
        const iconEl = col.querySelector(".seg-icon .erkul-icon, .erkul-icon");
        const styleStr = String(iconEl?.getAttribute("style") || "");
        let key = "";
        if (styleStr.includes("weapons.png")) key = "weapons";
        else if (styleStr.includes("engines.png")) key = "engines";
        else if (styleStr.includes("shields.png")) key = "shields";
        else if (styleStr.includes("quantum-drives.png")) key = "quantum";
        else if (styleStr.includes("radars.png")) key = "radar";
        else if (styleStr.includes("life-support.png")) key = "life";
        else if (styleStr.includes("coolers.png")) key = `cool_${coolIdx++}`;
        if (!key) continue;
        const tgt = Number(targetPips[key]);
        if (Number.isFinite(tgt)) mapped.push({ col, key, tgt });
      }
      const getColNum = (col) => {
        const el = col.querySelector(".pcol-num");
        return el ? (Number(String(el.textContent || "").trim()) || 0) : 0;
      };
      const setColVal = async (col, tgt) => {
        let cur = getColNum(col);
        if (cur === tgt) return;
        const pwrBtn = col.querySelector("button.seg-icon");
        if (tgt <= 0) {
          if (cur > 0 && pwrBtn && !pwrBtn.disabled) {
            pwrBtn.click();
            await wait(100);
          }
          return;
        }
        const cells = [...col.querySelectorAll(".pcol-stack > .seg-cell")];
        if (!cells.length) return;
        const hs = cells.map((c) => c.getBoundingClientRect().height || 10);
        const minH = Math.max(4, Math.min(...hs));
        const accs = [];
        let acc = 0;
        for (let i = 0; i < cells.length; i++) {
          acc += Math.max(1, Math.round(hs[i] / minH));
          accs.push(acc);
        }
        let bestIdx = accs.findIndex((a) => a >= tgt);
        if (bestIdx < 0) bestIdx = cells.length - 1;
        cells[bestIdx].click();
        await wait(110);
        for (let step = 0; step < 3; step++) {
          cur = getColNum(col);
          if (cur === tgt) break;
          if (cur < tgt && bestIdx + 1 < cells.length) {
            bestIdx++;
            cells[bestIdx].click();
            await wait(100);
          } else if (cur > tgt && bestIdx - 1 >= 0) {
            bestIdx--;
            cells[bestIdx].click();
            await wait(100);
          } else {
            break;
          }
        }
      };
      /* Pass 1: decrease / turn off columns that currently exceed target so power is freed first */
      for (const m of mapped) {
        if (getColNum(m.col) > m.tgt) await setColVal(m.col, m.tgt);
      }
      /* Pass 2: increase columns that are below target */
      for (const m of mapped) {
        if (getColNum(m.col) < m.tgt) await setColVal(m.col, m.tgt);
      }
      addLog(I18N.powerSynced);
    }

    addLog(I18N.doneComparing);

    /* 3. Live Stats Verification against WolfSCTool expected values */
    const verifyBox = hud.querySelector("#wolf-hud-verify");
    const parseNum = (s) => {
      const t = String(s || "").replace(/\s+/g, "").replace(/,/g, "").trim();
      if (!t || t === "—" || t === "-" || t === "--") return null;
      const m = t.match(/(-?\d+(?:\.\d+)?)([kKM])?/);
      if (!m) return null;
      let v = Number(m[1]);
      if (m[2] && m[2].toLowerCase() === "k") v *= 1000;
      else if (m[2] === "M") v *= 1000000;
      return { val: Math.round(v), isK: !!(m[2] && m[2].toLowerCase() === "k"), raw: String(s || "").trim() };
    };
    const findTileVal = (hostSel, labelSub) => {
      const host = document.querySelector(hostSel);
      if (!host) return null;
      const lbl = [...host.querySelectorAll("span")].find((el) => norm(el.textContent).includes(labelSub));
      if (!lbl) return null;
      const box = lbl.closest("div");
      const valEl = box?.querySelector("span.font-display.text-2xl") || lbl.previousElementSibling;
      return valEl ? parseNum(valEl.textContent) : null;
    };
    const readErkulStats = () => {
      const pwrCard = [...document.querySelectorAll("erkul-power-management .erkul-power-card")].find((el) => el.offsetParent !== null)
        || document.querySelector("erkul-power-management .erkul-power-card");
      const burstDps = findTileVal("erkul-damage-card", "burst dps");
      const sustainedDps = findTileVal("erkul-damage-card", "sustained dps");
      const alphaEl = document.querySelector("erkul-damage-card .flex.gap-2\\.5 > div:first-child > span.font-display");
      const alpha = alphaEl ? parseNum(alphaEl.textContent) : findTileVal("erkul-damage-card", "alpha");
      const shieldHp = findTileVal("erkul-defense-card", "shield hp");
      const shieldRegen = findTileVal("erkul-defense-card", "regen hp/s");
      const mslEl = document.querySelector("erkul-damage-card i[aria-label='Missile'] + div > b");
      const missileDmg = mslEl ? parseNum(mslEl.textContent) : null;
      const qtRangeEl = document.querySelector("erkul-quantum-drive-panel .qd-card .qd-phase-v--range");
      const qtRangeRaw = qtRangeEl ? String(qtRangeEl.textContent || "").trim() : "";
      const qtRangeM = qtRangeRaw.match(/([\d.,]+)/);
      const qtRangeGm = qtRangeM ? { val: Number(qtRangeM[1].replace(/,/g, "")), isK: false, raw: qtRangeRaw } : null;
      const coolBarEl = pwrCard?.querySelector("[style*='--comp-cooler'] > span.font-display");
      const coolLoadRaw = coolBarEl ? String(coolBarEl.textContent || "").trim() : "";
      const coolLoadM = coolLoadRaw.match(/(\d+(?:\.\d+)?)/);
      const coolingLoadPct = coolLoadM ? { val: Number(coolLoadM[1]), isK: false, raw: coolLoadRaw } : null;
      const aimEl = pwrCard?.querySelector("[style*='--comp-radar'] > span.font-display")
        || document.querySelector("erkul-radar-panel .rd-card .rd-gen-v");
      const aimAssist = aimEl ? parseNum(aimEl.textContent) : null;
      const emEl = pwrCard?.querySelector("i[aria-label='EM'] ~ span.font-display");
      const irEl = pwrCard?.querySelector("i[aria-label='IR'] ~ span.font-display");
      const csBtn = pwrCard?.querySelector("button[aria-label*='Cross-section']");
      const csValEl = csBtn?.querySelector("span.font-display");
      const csLblEl = csBtn?.querySelector("span.erkul-sig-l");
      const csAxisTxt = String(csLblEl?.textContent || "CS Z").trim().toUpperCase();
      const csAxisIdx = csAxisTxt.includes("X") ? 0 : (csAxisTxt.includes("Y") ? 1 : 2);
      const totPipEl = pwrCard?.querySelector(".erkul-pips + span") || document.querySelector(".pp-card .pp-gen-v");
      const totMatch = String(totPipEl?.textContent || "").match(/(\d+)/);
      const totalGen = totMatch ? { val: Number(totMatch[1]), isK: false, raw: totMatch[1] } : null;
      const effEls = [...document.querySelectorAll("erkul-weapon-panel .va-share-l")];
      const effVals = effEls.map((e) => { const m = String(e.textContent || "").match(/(\d+)\s*%/); return m ? Number(m[1]) : null; }).filter((x) => x !== null);
      const wpnEffPct = effVals.length ? { val: Math.min(...effVals), isK: false, raw: `${Math.min(...effVals)}%` } : null;
      const erkulPips = {};
      let colIdx = 0;
      for (const col of [...(pwrCard?.querySelectorAll("erkul-power-column") || [])]) {
        const st = String(col.getAttribute("style") || "");
        let key = "UNK";
        if (st.includes("--comp-weapon")) key = "WPN";
        else if (st.includes("--comp-engine")) key = "ENG";
        else if (st.includes("--comp-shield")) key = "SHD";
        else if (st.includes("--comp-qdrive")) key = "QT";
        else if (st.includes("--comp-radar")) key = "RAD";
        else if (st.includes("--comp-lifesupport")) key = "LIF";
        else if (st.includes("--comp-cooler")) key = `COL${++colIdx}`;
        const nTxt = col.querySelector(".pcol-num")?.textContent?.trim();
        erkulPips[key] = nTxt ? Number(nTxt) : 0;
      }
      const coolerReadouts = [...document.querySelectorAll("erkul-coolers-panel .cl-card")].map((c) => {
        const g = c.querySelector(".cl-gen-v")?.textContent?.trim() || "--";
        const r = c.querySelector(".cl-read-v")?.textContent?.trim() || "--";
        return `${g} (${r})`;
      });
      return {
        burstDps,
        sustainedDps,
        alpha,
        shieldHp,
        shieldRegen,
        missileDmg,
        qtRangeGm,
        coolingLoadPct,
        aimAssist,
        estEm: emEl ? parseNum(emEl.textContent) : null,
        estIr: irEl ? parseNum(irEl.textContent) : null,
        cs: csValEl ? parseNum(csValEl.textContent) : null,
        csAxisTxt,
        csAxisIdx,
        totalGen,
        wpnEffPct,
        erkulPips,
        coolerReadouts
      };
    };
    const renderVerify = () => {
      if (!data.expected || !verifyBox) return;
      const ex = data.expected;
      const er = readErkulStats();
      const expCs = Array.isArray(ex.cs) ? ex.cs[er.csAxisIdx] : null;
      const checks = [
        { label: I18N.metricSustained, w: ex.sustainedDps, e: er.sustainedDps, unit: "" },
        { label: I18N.metricBurst, w: ex.burstDps, e: er.burstDps, unit: "" },
        ...(ex.alpha != null ? [{ label: I18N.metricAlpha, w: ex.alpha, e: er.alpha, unit: "" }] : []),
        { label: I18N.metricShieldHp, w: ex.shieldHp, e: er.shieldHp, unit: "" },
        { label: I18N.metricShieldRegen, w: ex.shieldRegen, e: er.shieldRegen, unit: "/s" },
        { label: I18N.metricMissileDmg, w: ex.missileDmg, e: er.missileDmg, unit: "" },
        ...(ex.qtRangeGm != null ? [{ label: I18N.metricQtRange, w: ex.qtRangeGm, e: er.qtRangeGm, unit: " Gm", tol: 0.3 }] : []),
        { label: I18N.metricTotalGen, w: ex.totalGen, e: er.totalGen, unit: "p" },
        ...(ex.coolingLoadPct != null ? [{ label: I18N.metricCooling, w: ex.coolingLoadPct, e: er.coolingLoadPct, unit: "%" }] : []),
        ...(ex.aimAssist != null ? [{ label: "Aim-Assist", w: ex.aimAssist, e: er.aimAssist, unit: "m" }] : []),
        ...(ex.wpnEffPct != null ? [{ label: I18N.metricCapEff, w: ex.wpnEffPct, e: er.wpnEffPct, unit: "%" }] : []),
        { label: I18N.metricEstEm, w: ex.estEm, e: er.estEm, unit: "" },
        { label: I18N.metricEstIr, w: ex.estIr, e: er.estIr, unit: "" },
        { label: fmt(I18N.metricCs, { axis: er.csAxisTxt }), w: expCs, e: er.cs, unit: "" }
      ];
      let passCnt = 0;
      let warnCnt = 0;
      const mdLines = [fmt(I18N.reportTitle, { ship: data.ship, mode: data.mode }), I18N.reportHeader, "|---|---:|---:|---|"];
      const issueMdLines = [];
      const trs = checks.map((c) => {
        const wv = c.w;
        const ev = c.e ? c.e.val : null;
        let status = "—";
        let color = "#94a3b8";
        let isOk = false;
        if (wv != null && ev != null) {
          const diff = Number((ev - wv).toFixed(1));
          const absD = Math.abs(diff);
          const pct = wv > 0 ? (absD / wv) * 100 : (absD === 0 ? 0 : 100);
          const kTol = c.tol != null ? c.tol : (c.e.isK ? 120 : 5);
          const ok = absD <= kTol || pct <= 2.0;
          if (ok) {
            isOk = true;
            passCnt++;
            status = I18N.statusMatch;
            color = "#4ade80";
          } else {
            warnCnt++;
            const sign = diff > 0 ? "+" : "";
            status = `⚠️ ${sign}${diff.toLocaleString()} (${sign}${pct.toFixed(1)}%)`;
            color = "#fbbf24";
          }
        }
        const wStr = wv != null ? `${Number(wv).toLocaleString()}${c.unit}${c.noteW ? " " + c.noteW : ""}` : "--";
        const eStr = ev != null ? `${c.e.isK ? c.e.raw : Number(ev).toLocaleString()}${c.unit}` : "--";
        const rowMd = `| ${c.label} | ${wStr} | ${eStr} | ${status} |`;
        mdLines.push(rowMd);
        if (!isOk) issueMdLines.push(rowMd);
        return `<tr style="border-top:1px solid #2a3040;"><td style="padding:3px 4px;">${c.label}</td><td style="padding:3px 4px;text-align:right;font-family:monospace;">${wStr}</td><td style="padding:3px 4px;text-align:right;font-family:monospace;">${eStr}</td><td style="padding:3px 4px;text-align:right;color:${color};white-space:nowrap;">${status}</td></tr>`;
      }).join("");
      verifyBox.innerHTML = `<div style="background:#111318;border:1px solid #2d3548;border-radius:8px;padding:8px;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:6px;flex-wrap:wrap;"><strong style="font-size:12px;">${fmt(I18N.verifyTitle, { pass: passCnt, warn: warnCnt })}</strong><div style="display:flex;gap:4px;"><button id="wolf-btn-reverify" style="background:#282c37;color:#e2e8f0;border:1px solid #3f475c;border-radius:5px;padding:2px 7px;cursor:pointer;font-size:11px;">${I18N.reverify}</button><button id="wolf-btn-copy-cmp" style="background:#4f46e5;color:#fff;border:0;border-radius:5px;padding:2px 7px;cursor:pointer;font-size:11px;">${I18N.copyReport}</button><button id="wolf-btn-copy-dbg" style="background:#334155;color:#fde68a;border:1px solid #475569;border-radius:5px;padding:2px 7px;cursor:pointer;font-size:11px;" title="${I18N.debugTitle}">🐛 Debug</button></div></div><table style="width:100%;border-collapse:collapse;font-size:11px;"><thead><tr style="color:#94a3b8;text-align:left;"><th style="padding:2px 4px;">${I18N.colItem}</th><th style="padding:2px 4px;text-align:right;">Wolf</th><th style="padding:2px 4px;text-align:right;">Erkul</th><th style="padding:2px 4px;text-align:right;">${I18N.colResult}</th></tr></thead><tbody>${trs}</tbody></table><div style="margin-top:5px;font-size:10px;color:#94a3b8;">${I18N.verifyHint}</div></div>`;
      verifyBox.querySelector("#wolf-btn-reverify").onclick = () => renderVerify();
      verifyBox.querySelector("#wolf-btn-copy-cmp").onclick = async () => {
        try {
          await navigator.clipboard.writeText(mdLines.join("\n"));
          verifyBox.querySelector("#wolf-btn-copy-cmp").textContent = I18N.copiedBtn;
          setTimeout(() => { const b = verifyBox.querySelector("#wolf-btn-copy-cmp"); if (b) b.textContent = I18N.copyReport; }, 1800);
        } catch {
          prompt(I18N.copyReportPrompt, mdLines.join("\n"));
        }
      };
      verifyBox.querySelector("#wolf-btn-copy-dbg").onclick = async () => {
        const pwrCard = [...document.querySelectorAll("erkul-power-management .erkul-power-card")].find((el) => el.offsetParent !== null)
          || document.querySelector("erkul-power-management .erkul-power-card");
        const remPipTxt = String(pwrCard?.querySelector(".erkul-pips")?.textContent || "--").trim();
        const totPipTxt = String(pwrCard?.querySelector(".erkul-pips + span")?.textContent || "--").trim();
        const dbg = data.debug || {};
        const issueLogs = logLines.filter((x) => /[⚠️❌⏭️]/.test(x));
        const dbgLines = [
          `### WolfSCTool vs Erkul Debug（${data.ship} · ${data.mode} · ✅ ${passCnt} / ⚠️ ${warnCnt}）`,
          ...(issueMdLines.length
            ? [I18N.issueHeader, "|---|---:|---:|---|", ...issueMdLines]
            : [I18N.allMatch]),
          "",
          "#### Debug Context",
          `- Rule: ${dbg.rule || "--"} | Mode: ${data.mode || "--"}`,
          `- Wolf Power: ${dbg.used ?? "--"}/${dbg.totalGen ?? "--"} | Cooling Load: ${dbg.coolingLoadPct ?? "--"}% (${dbg.coolDemand ?? "--"}/${dbg.coolGenTotal ?? "--"} cool/s)`,
          `- Wolf Pips: ${JSON.stringify(dbg.pips || {})}`,
          `- Erkul Pips Header: rem=${remPipTxt} ${totPipTxt}`,
          `- Erkul Pips: ${JSON.stringify(er.erkulPips || {})}`,
          `- Erkul Coolers: ${(er.coolerReadouts || []).join(" | ") || "--"}`,
          `- Erkul Raw: EM=${er.estEm?.raw || "--"}, IR=${er.estIr?.raw || "--"}, ${er.csAxisTxt}=${er.cs?.raw || "--"}, Burst=${er.burstDps?.raw || "--"}, Sust=${er.sustainedDps?.raw || "--"}, Alpha=${er.alpha?.raw || "--"}, ShdHP=${er.shieldHp?.raw || "--"}, ShdRegen=${er.shieldRegen?.raw || "--"}, Eff=${er.wpnEffPct?.raw || "--"}, CoolLoad=${er.coolingLoadPct?.raw || "--"}, Aim=${er.aimAssist?.raw || "--"}, QTRange=${er.qtRangeGm?.raw || "--"}`,
          "",
          "#### Wolf Loadout",
          ...(dbg.loadout || []).map((x) => `- ${x}`),
          "",
          "#### Bookmarklet Issues",
          ...(issueLogs.length ? issueLogs.map((x) => `- ${x}`) : [I18N.noIssues])
        ];
        try {
          await navigator.clipboard.writeText(dbgLines.join("\n"));
          verifyBox.querySelector("#wolf-btn-copy-dbg").textContent = I18N.copiedBtn;
          setTimeout(() => { const b = verifyBox.querySelector("#wolf-btn-copy-dbg"); if (b) b.textContent = "🐛 Debug"; }, 1800);
        } catch {
          prompt(I18N.debugPrompt, dbgLines.join("\n"));
        }
      };
      if (hudBody) hudBody.scrollTop = hudBody.scrollHeight;
    };
    await wait(650);
    renderVerify();
  };
  const compact = fn.toString().replace(/\s*\n\s*/g, " ");
  return `javascript:(${compact})(${JSON.stringify(I18N)});`;
}
