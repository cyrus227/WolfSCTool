import {
  saveRules, resetDefaultRules, cloneRule,
  SOURCE_OPTIONS, ALL_SOURCE_IDS, normalizeAllowedSources,
  getSourceLabel, getPriorityLabel, getPresetDisplayName
} from "./loadout-rules.js";
import { t, LANG_CHANGED_EVENT } from "./i18n.js";

export const RULE_SECTION_TITLES = {
  weapons: "武器系統規則",
  missiles: "飛彈系統規則",
  core: "核心系統規則",
  power: "Power Management 規則",
  shopping: "採購與來源規則"
};

// Native <dialog> helpers: showModal()/close() feature-detected with a
// .hidden fallback so Node mock-DOM tests never throw. The native `close`
// event (Escape, close buttons, backdrop click) restores .hidden and
// returns focus to the triggering element.
function ensureDialogSync(el) {
  if (!el || el._loCloseBound || typeof el.addEventListener !== "function") return;
  el._loCloseBound = true;
  el.addEventListener("close", () => {
    el.classList.add("hidden");
    const target = el._loReturnFocus;
    el._loReturnFocus = null;
    if (target && typeof target.focus === "function") {
      try { target.focus(); } catch {}
    }
  });
}
function openDialog(el) {
  if (!el) return;
  ensureDialogSync(el);
  if (typeof document !== "undefined" && document.activeElement && document.activeElement !== document.body) {
    el._loReturnFocus = document.activeElement;
  }
  el.classList.remove("hidden");
  if (typeof el.showModal === "function" && !el.open) {
    try { el.showModal(); } catch {}
  }
}
function closeDialog(el) {
  if (!el) return;
  ensureDialogSync(el);
  if (typeof el.close === "function" && el.open) {
    try { el.close(); return; } catch {}
  }
  el.classList.add("hidden");
  const target = el._loReturnFocus;
  el._loReturnFocus = null;
  if (target && typeof target.focus === "function") {
    try { target.focus(); } catch {}
  }
}

// Localized section title; RULE_SECTION_TITLES itself stays the static
// zh-Hant contract existing tests assert.
function getRuleSectionTitle(section) {
  return section && RULE_SECTION_TITLES[section]
    ? t(`loadout.rule.section.${section}`)
    : null;
}

const RULE_TAB_BY_SECTION = {
  shopping: "sources_shop",
  weapons: "weapons_missiles",
  missiles: "weapons_missiles",
  core: "core",
  power: "power_stealth"
};

export function createRuleModalController(ctx) {
  const { state, $, getActiveRule, renderPresets, applyAutoBuild, showToast } = ctx;
  let activeRuleTab = "sources_shop";
  let currentRuleSection = null;
  let resetArmTimer = null;
  const cloneJson = (v) => JSON.parse(JSON.stringify(v));
  function disarmReset() {
    clearTimeout(resetArmTimer);
    resetArmTimer = null;
    const btn = $("btn-rule-reset");
    if (btn) {
      btn.textContent = t("loadout.ruleReset");
      btn.classList.remove("is-armed");
      if (btn.dataset) delete btn.dataset.armed;
    }
  }

// Rule Editor Modal
function renderPriorityEditor() {
  const list = $("rf-prio-list");
  list.innerHTML = "";
  state.editPrio.forEach((k, idx) => {
    const div = document.createElement("div");
    div.className = "prio-item";
    div.innerHTML = `
      <span>${idx + 1}. ${getPriorityLabel(k)}</span>
      <div class="prio-btns">
        <button type="button" class="prio-btn" data-dir="-1" aria-label="${t("loadout.rule.moveUp")}" ${idx === 0 ? "disabled" : ""}><svg class="icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m6 14 6-6 6 6"/></svg></button>
        <button type="button" class="prio-btn" data-dir="1" aria-label="${t("loadout.rule.moveDown")}" ${idx === state.editPrio.length - 1 ? "disabled" : ""}><svg class="icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m6 10 6 6 6-6"/></svg></button>
      </div>
    `;
    div.querySelectorAll(".prio-btn").forEach((b) => {
      b.onclick = () => {
        const d = Number(b.dataset.dir);
        const j = idx + d;
        if (j < 0 || j >= state.editPrio.length) return;
        [state.editPrio[idx], state.editPrio[j]] = [state.editPrio[j], state.editPrio[idx]];
        renderPriorityEditor();
      };
    });
    list.appendChild(div);
  });
}

function renderSourcesChecklist(selectedList) {
  const wrap = $("rf-sources-checklist");
  // Preserve an explicitly empty checklist (all unchecked) across a live
  // language re-render; only legacy non-array input goes through normalize.
  const selected = Array.isArray(selectedList)
    ? new Set(selectedList.filter((id) => SOURCE_OPTIONS.some((o) => o.id === id)))
    : new Set(normalizeAllowedSources(selectedList));
  wrap.innerHTML = "";
  for (const opt of SOURCE_OPTIONS) {
    const lbl = document.createElement("label");
    lbl.className = "rule-check";
    lbl.innerHTML = `<input type="checkbox" value="${opt.id}" ${selected.has(opt.id) ? "checked" : ""} /> <span>${getSourceLabel(opt.id)}</span>`;
    wrap.appendChild(lbl);
  }
}

function applyRuleModalSectionFilter(section = null) {
  const modal = $("rule-modal-backdrop");
  if (!modal) return;
  const isSection = !!(section && RULE_SECTION_TITLES[section]);
  if (isSection && RULE_TAB_BY_SECTION[section]) {
    activeRuleTab = RULE_TAB_BY_SECTION[section];
  }
  const tabBar = $("rule-tab-bar");
  if (tabBar) {
    tabBar.classList.toggle("hidden", isSection);
    if (typeof tabBar.querySelectorAll === "function") {
      tabBar.querySelectorAll("[data-rule-tab-btn]").forEach((btn) => {
        const on = btn.dataset.ruleTabBtn === activeRuleTab;
        btn.classList.toggle("active", on);
        if (typeof btn.setAttribute === "function") {
          btn.setAttribute("aria-selected", on ? "true" : "false");
        }
      });
    }
  }
  modal.querySelectorAll("[data-rule-section]").forEach((el) => {
    const secs = String(el.dataset.ruleSection || "").split(/\s+/).filter(Boolean);
    let visible;
    if (isSection) {
      visible = secs.includes(section);
    } else if (secs.includes("meta")) {
      visible = true;
    } else {
      const tabs = String(el.dataset.ruleTab || "").split(/\s+/).filter(Boolean);
      visible = !tabs.length || tabs.includes(activeRuleTab);
    }
    el.classList.toggle("hidden", !visible);
  });
  const fullFoot = $("rule-foot-full-actions");
  const openFullBtn = $("btn-rule-open-full");
  if (fullFoot) fullFoot.classList.toggle("hidden", isSection);
  if (openFullBtn) openFullBtn.classList.toggle("hidden", !isSection);
}

function refreshRuleModalTitle() {
  const r = getActiveRule();
  const secTitle = getRuleSectionTitle(currentRuleSection);
  const name = getPresetDisplayName(r);
  $("rule-modal-title").textContent = secTitle
    ? t("loadout.rule.titleSection", { section: secTitle, name })
    : t("loadout.rule.title", { name });
}

function openRuleModal(createNew = false, section = null) {
  let r = getActiveRule();
  if (createNew) {
    const copy = cloneRule(r);
    copy.id = `custom_${Date.now()}`;
    copy.name = t("loadout.rule.customSuffix", { name: getPresetDisplayName(r) });
    copy.builtin = false;
    state.rules.push(copy);
    state.activeRuleId = copy.id;
    saveRules(state.rules);
    r = copy;
    renderPresets();
  }
  currentRuleSection = createNew ? null : section;
  refreshRuleModalTitle();
  $("rf-name").value = r.name;
  renderSourcesChecklist(r.allowedSources);
  $("rf-weapon").value = r.weaponStrategy;
  $("rf-weapon-type").value = r.weaponTypePref || "any";
  $("rf-low-em-wpn").checked = !!r.preferLowEmWeapon;
  $("rf-non-pilot-weapon").value = r.nonPilotWeaponStrategy || "remove_all";
  $("rf-shield").value = r.shieldStrategy;
  $("rf-qt").value = r.qtStrategy;
  $("rf-radar").value = r.radarStrategy;
  $("rf-route").value = r.routeStrategy;
  $("rf-life").value = r.lifeSupportPips ?? 1;
  $("rf-match-vel").checked = !!r.matchVelocity;
  $("rf-max-rack").checked = !!r.largestMissileRack;
  $("rf-em-msl").checked = !!r.emMissilesS1S3;
  $("rf-keep-pp").checked = !!r.keepStockPP;
  $("rf-keep-cool").checked = !!r.keepStockCooler;
  $("rf-rm-cool").checked = !!r.removeRedundantCooler;
  $("rf-radar-s5").checked = !!r.radarApplyBelowS5Only;
  $("rf-large-eng-lowest").checked = r.largeShipEngineLowest !== false;
  $("rf-stealth-dual").checked = !!r.stealthDualMode;
  $("rf-stealth-nav").checked = !!r.stealthNavLowPower;
  state.editPrio = [...(r.powerPriority || ["shields", "weapons", "cooling", "engines", "radar"])];
  renderPriorityEditor();
  $("btn-rule-del").disabled = !!r.builtin;
  disarmReset();
  applyRuleModalSectionFilter(createNew ? null : section);
  openDialog($("rule-modal-backdrop"));
}

function saveRuleFromModal() {
  const r = getActiveRule();
  r.name = $("rf-name").value.trim() || r.name;
  const checkedSources = [...document.querySelectorAll("#rf-sources-checklist input[type='checkbox']:checked")].map((el) => el.value);
  r.allowedSources = checkedSources.length ? checkedSources : ["shop"];
  delete r.sourceMode;
  r.weaponStrategy = $("rf-weapon").value;
  r.weaponTypePref = $("rf-weapon-type").value || "any";
  r.preferLowEmWeapon = $("rf-low-em-wpn").checked;
  r.nonPilotWeaponStrategy = $("rf-non-pilot-weapon").value || "remove_all";
  r.shieldStrategy = $("rf-shield").value;
  r.qtStrategy = $("rf-qt").value;
  r.radarStrategy = $("rf-radar").value;
  r.routeStrategy = $("rf-route").value;
  r.lifeSupportPips = Math.max(0, Math.min(2, Number($("rf-life").value) || 0));
  r.matchVelocity = $("rf-match-vel").checked;
  r.largestMissileRack = $("rf-max-rack").checked;
  r.emMissilesS1S3 = $("rf-em-msl").checked;
  r.keepStockPP = $("rf-keep-pp").checked;
  r.keepStockCooler = $("rf-keep-cool").checked;
  r.removeRedundantCooler = $("rf-rm-cool").checked;
  r.radarApplyBelowS5Only = $("rf-radar-s5").checked;
  r.largeShipEngineLowest = $("rf-large-eng-lowest").checked;
  r.stealthDualMode = $("rf-stealth-dual").checked;
  r.stealthNavLowPower = $("rf-stealth-nav").checked;
  r.powerPriority = [...state.editPrio];
  saveRules(state.rules);
  closeDialog($("rule-modal-backdrop"));
  applyAutoBuild();
  showToast(t("loadout.rule.toastSaved", { name: getPresetDisplayName(r) }));
}

function bindEvents() {
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener(LANG_CHANGED_EVENT, () => {
        const el = $("rule-modal-backdrop");
        if (!el || !(el.open || !el.classList.contains("hidden"))) return;
        refreshRuleModalTitle();
        const checked = typeof document !== "undefined" && typeof document.querySelectorAll === "function"
          ? [...document.querySelectorAll("#rf-sources-checklist input[type='checkbox']:checked")].map((x) => x.value)
          : [];
        const boxes = typeof document !== "undefined" && typeof document.querySelectorAll === "function"
          ? document.querySelectorAll("#rf-sources-checklist input[type='checkbox']")
          : [];
        renderSourcesChecklist(boxes.length ? checked : getActiveRule().allowedSources);
        if (Array.isArray(state.editPrio) && state.editPrio.length) renderPriorityEditor();
        const resetBtn = $("btn-rule-reset");
        if (resetBtn?.dataset?.armed) resetBtn.textContent = t("loadout.rule.resetArmed");
        else disarmReset();
      });
    }
    $("btn-open-rules").onclick = () => openRuleModal(false, null);
    $("btn-rule-open-full").onclick = () => {
      currentRuleSection = null;
      refreshRuleModalTitle();
      applyRuleModalSectionFilter(null);
    };
    document.querySelectorAll("[data-open-rule-section]").forEach((btn) => {
      btn.onclick = () => openRuleModal(false, btn.dataset.openRuleSection);
    });
    $("btn-close-rule").onclick = () => { disarmReset(); closeDialog($("rule-modal-backdrop")); };
    const ruleBackdrop = $("rule-modal-backdrop");
    if (ruleBackdrop) {
      ruleBackdrop.onclick = (e) => {
        if (e.target === ruleBackdrop) { disarmReset(); closeDialog(ruleBackdrop); }
      };
    }
    document.querySelectorAll("[data-rule-tab-btn]").forEach((btn) => {
      btn.onclick = () => {
        activeRuleTab = btn.dataset.ruleTabBtn;
        applyRuleModalSectionFilter(null);
      };
      btn.onkeydown = (e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        const tabs = [...document.querySelectorAll("[data-rule-tab-btn]")];
        const idx = tabs.indexOf(btn);
        const next = tabs[(idx + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
        if (next) { next.focus(); next.click(); }
      };
    });
    $("btn-src-shop-only").onclick = () => renderSourcesChecklist(["shop"]);
    $("btn-src-all").onclick = () => renderSourcesChecklist(ALL_SOURCE_IDS);
    $("btn-rule-save").onclick = saveRuleFromModal;
    $("btn-rule-new").onclick = () => openRuleModal(true);
    $("btn-rule-del").onclick = () => {
      const r = getActiveRule();
      if (r.builtin) return;
      const snapshot = { rules: cloneJson(state.rules), activeRuleId: state.activeRuleId };
      state.rules = state.rules.filter((x) => x.id !== r.id);
      state.activeRuleId = state.rules[0].id;
      saveRules(state.rules);
      closeDialog($("rule-modal-backdrop"));
      renderPresets();
      applyAutoBuild();
      showToast(t("loadout.rule.toastDeleted"), {
        onUndo: () => {
          state.rules = cloneJson(snapshot.rules);
          state.activeRuleId = snapshot.activeRuleId;
          saveRules(state.rules);
          renderPresets();
          applyAutoBuild();
        }
      });
    };
    $("btn-rule-reset").onclick = (e) => {
      const btn = e.currentTarget;
      if (!btn.dataset.armed) {
        btn.dataset.armed = "1";
        btn.textContent = t("loadout.rule.resetArmed");
        btn.classList.add("is-armed");
        clearTimeout(resetArmTimer);
        resetArmTimer = setTimeout(disarmReset, 4000);
        return;
      }
      disarmReset();
      const snapshot = { rules: cloneJson(state.rules), activeRuleId: state.activeRuleId };
      state.rules = resetDefaultRules();
      state.activeRuleId = "pve";
      closeDialog($("rule-modal-backdrop"));
      renderPresets();
      applyAutoBuild();
      showToast(t("loadout.rule.toastReset"), {
        onUndo: () => {
          state.rules = cloneJson(snapshot.rules);
          state.activeRuleId = snapshot.activeRuleId;
          saveRules(state.rules);
          renderPresets();
          applyAutoBuild();
        }
      });
    };
    $("btn-rule-export").onclick = () => {
      const blob = new Blob([JSON.stringify(state.rules, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "wolfsctool-loadout-rules.json";
      a.click();
    };
    $("btn-rule-import").onclick = () => $("file-rule-import").click();
    $("file-rule-import").onchange = async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const parsed = JSON.parse(await f.text());
        if (!Array.isArray(parsed) || !parsed.length) throw new Error(t("loadout.common.invalidFormat"));
        state.rules = parsed;
        state.activeRuleId = parsed[0].id;
        saveRules(state.rules);
        closeDialog($("rule-modal-backdrop"));
        applyAutoBuild();
        showToast(t("loadout.rule.toastImported", { count: parsed.length }));
      } catch (err) {
        showToast(t("loadout.common.toastImportFailed", { msg: err.message }));
      }
      e.target.value = "";
    };
}

  return { openRuleModal, saveRuleFromModal, applyRuleModalSectionFilter, bindEvents };
}
