import {
  saveRules, resetDefaultRules, cloneRule,
  SOURCE_OPTIONS, ALL_SOURCE_IDS, PRIORITY_LABELS, normalizeAllowedSources
} from "./loadout-rules.js";

export const RULE_SECTION_TITLES = {
  weapons: "武器系統規則",
  missiles: "飛彈系統規則",
  core: "核心系統規則",
  power: "Power Management 規則",
  shopping: "採購與來源規則"
};

export function createRuleModalController(ctx) {
  const { state, $, getActiveRule, renderPresets, applyAutoBuild, showToast } = ctx;

// Rule Editor Modal
function renderPriorityEditor() {
  const list = $("rf-prio-list");
  list.innerHTML = "";
  state.editPrio.forEach((k, idx) => {
    const div = document.createElement("div");
    div.className = "prio-item";
    div.innerHTML = `
      <span>${idx + 1}. ${PRIORITY_LABELS[k] || k}</span>
      <div class="prio-btns">
        <button class="prio-btn" data-dir="-1" ${idx === 0 ? "disabled" : ""}>▲</button>
        <button class="prio-btn" data-dir="1" ${idx === state.editPrio.length - 1 ? "disabled" : ""}>▼</button>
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
  const selected = new Set(normalizeAllowedSources(selectedList));
  wrap.innerHTML = "";
  for (const opt of SOURCE_OPTIONS) {
    const lbl = document.createElement("label");
    lbl.className = "rule-check";
    lbl.innerHTML = `<input type="checkbox" value="${opt.id}" ${selected.has(opt.id) ? "checked" : ""} /> <span>${opt.label}</span>`;
    wrap.appendChild(lbl);
  }
}

function applyRuleModalSectionFilter(section = null) {
  const modal = $("rule-modal-backdrop");
  if (!modal) return;
  const isSection = !!(section && RULE_SECTION_TITLES[section]);
  modal.querySelectorAll("[data-rule-section]").forEach((el) => {
    const secs = String(el.dataset.ruleSection || "").split(/\s+/).filter(Boolean);
    const visible = !isSection || secs.includes(section);
    el.classList.toggle("hidden", !visible);
  });
  const fullFoot = $("rule-foot-full-actions");
  const openFullBtn = $("btn-rule-open-full");
  if (fullFoot) fullFoot.classList.toggle("hidden", isSection);
  if (openFullBtn) openFullBtn.classList.toggle("hidden", !isSection);
}

function openRuleModal(createNew = false, section = null) {
  let r = getActiveRule();
  if (createNew) {
    const copy = cloneRule(r);
    copy.id = `custom_${Date.now()}`;
    copy.name = `${r.name} (自訂)`;
    copy.builtin = false;
    state.rules.push(copy);
    state.activeRuleId = copy.id;
    saveRules(state.rules);
    r = copy;
    renderPresets();
  }
  const secTitle = section && RULE_SECTION_TITLES[section];
  $("rule-modal-title").textContent = secTitle
    ? `編輯${secTitle}：${r.name}`
    : `編輯配裝規則：${r.name}`;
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
  applyRuleModalSectionFilter(createNew ? null : section);
  $("rule-modal-backdrop").classList.remove("hidden");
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
  $("rule-modal-backdrop").classList.add("hidden");
  applyAutoBuild();
  showToast(`已儲存並套用規則「${r.name}」`);
}

function bindEvents() {
    $("btn-open-rules").onclick = () => openRuleModal(false, null);
    $("btn-rule-open-full").onclick = () => {
      const r = getActiveRule();
      $("rule-modal-title").textContent = `編輯配裝規則：${r.name}`;
      applyRuleModalSectionFilter(null);
    };
    document.querySelectorAll("[data-open-rule-section]").forEach((btn) => {
      btn.onclick = () => openRuleModal(false, btn.dataset.openRuleSection);
    });
    $("btn-close-rule").onclick = () => $("rule-modal-backdrop").classList.add("hidden");
    $("btn-src-shop-only").onclick = () => renderSourcesChecklist(["shop"]);
    $("btn-src-all").onclick = () => renderSourcesChecklist(ALL_SOURCE_IDS);
    $("btn-rule-save").onclick = saveRuleFromModal;
    $("btn-rule-new").onclick = () => openRuleModal(true);
    $("btn-rule-del").onclick = () => {
      const r = getActiveRule();
      if (r.builtin) return;
      state.rules = state.rules.filter((x) => x.id !== r.id);
      state.activeRuleId = state.rules[0].id;
      saveRules(state.rules);
      $("rule-modal-backdrop").classList.add("hidden");
      applyAutoBuild();
      showToast("已刪除自訂規則");
    };
    $("btn-rule-reset").onclick = () => {
      state.rules = resetDefaultRules();
      state.activeRuleId = "pve";
      $("rule-modal-backdrop").classList.add("hidden");
      applyAutoBuild();
      showToast("已還原所有預設規則");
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
        if (!Array.isArray(parsed) || !parsed.length) throw new Error("格式錯誤");
        state.rules = parsed;
        state.activeRuleId = parsed[0].id;
        saveRules(state.rules);
        $("rule-modal-backdrop").classList.add("hidden");
        applyAutoBuild();
        showToast(`已匯入 ${parsed.length} 組規則`);
      } catch (err) {
        showToast(`匯入失敗：${err.message}`);
      }
      e.target.value = "";
    };
}

  return { openRuleModal, saveRuleFromModal, applyRuleModalSectionFilter, bindEvents };
}
