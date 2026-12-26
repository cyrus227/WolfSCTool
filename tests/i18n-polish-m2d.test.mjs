import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { DICTIONARIES, setLang, getLang, t, formatDateLocale } from "../js/i18n.js";
import { localizeSourceLabel, createCartSavedController } from "../js/loadout-cart-saved.js";
import { createDashboardRenderer } from "../js/dashboard-render.js";

// WOLF-M2D: bilingual i18n polish (source labels, tooltip colon, blackbox
// legend range separator, blackbox load-failed hint across lang change).

test("localizeSourceLabel: en persisted tokens render in zh-Hant", () => {
  setLang("zh-Hant");
  assert.equal(localizeSourceLabel("Shop / Craftable"), "商店可購 / 可製作");
  assert.equal(localizeSourceLabel("Other Loot"), "其他掉落");
  assert.equal(localizeSourceLabel("Stock"), "原廠");
  assert.equal(localizeSourceLabel("Stock Only"), "僅原廠");
  assert.equal(localizeSourceLabel("Loot only"), "掉落限定");
  // Unknown / official tokens pass through verbatim.
  assert.equal(localizeSourceLabel("CZ / Exec / Other Loot"), "CZ / Exec / 其他掉落");
  assert.equal(localizeSourceLabel("QV / Hathor"), "QV / Hathor");
});

test("localizeSourceLabel: zh-Hant persisted tokens render in en", () => {
  setLang("en");
  try {
    assert.equal(localizeSourceLabel("商店可購 / 其他掉落"), "Shop / Other Loot");
    assert.equal(localizeSourceLabel("可製作"), "Craftable");
    assert.equal(localizeSourceLabel("原廠"), "Stock");
    assert.equal(localizeSourceLabel("僅原廠"), "Stock Only");
    assert.equal(localizeSourceLabel("掉落限定"), "Loot only");
    assert.equal(localizeSourceLabel("QV / CZ / Exec / Hathor"), "QV / CZ / Exec / Hathor");
    assert.equal(localizeSourceLabel(""), "Loot only");
  } finally {
    setLang("zh-Hant");
  }
  assert.equal(localizeSourceLabel(""), "掉落限定");
});

test("localizeSourceLabel is a named export, not on the controller surface", () => {
  const controller = createCartSavedController({});
  assert.equal(typeof localizeSourceLabel, "function");
  assert.equal("localizeSourceLabel" in controller, false);
});

function renderCareerSystemsHtml() {
  const els = new Map();
  const $ = (id) => {
    if (!els.has(id)) els.set(id, { textContent: "", innerHTML: "" });
    return els.get(id);
  };
  const renderer = createDashboardRenderer({
    $,
    getState: () => ({
      data: {
        career: {
          ships: [],
          systems: { Stanton: 60, Pyro: 40, Nyx: 0 },
          stability: { rawSessions: 0, cleanExits: 0, crashes: 0, crashRate: 0, error30k: 0, regions: [] },
          injuries: { total: 0, tiers: { 1: 0, 2: 0, 3: 0 }, parts: [] },
          crimes: { total: 0, recent: [] }
        }
      }
    }),
    formatIsoToLocal: (v) => String(v),
    formatDuration: (v) => String(v),
    escapeHtml: (v) => String(v),
    saveOverrides: () => {},
    rebuildAndRender: () => {},
    getLastSyncStats: () => null
  });
  renderer.renderCareer();
  return els.get("career-systems").innerHTML;
}

test("renderStatBars tooltip colon follows the active locale", () => {
  setLang("en");
  try {
    const html = renderCareerSystemsHtml();
    assert.match(html, /title="Stanton: 60%"/);
    assert.doesNotMatch(html, /Stanton：/);
  } finally {
    setLang("zh-Hant");
  }
  const html = renderCareerSystemsHtml();
  assert.match(html, /title="Stanton：60%"/);
});

test("mfd.rangeSep exists in both dictionaries with locale values", () => {
  assert.equal(DICTIONARIES["zh-Hant"]["mfd.rangeSep"], "～");
  assert.equal(DICTIONARIES.en["mfd.rangeSep"], "–");
});

// ---- Minimal mock DOM to run the classic-script Wolf MFD panel in vm ----

class MockEl {
  constructor(tag = "div") {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.style = {};
    this.dataset = {};
    this.textContent = "";
    this.innerHTML = "";
    this.value = "";
    this.placeholder = "";
    this.className = "";
    this._attrs = {};
    this._listeners = {};
    const classes = new Set();
    this.classList = {
      add: (...names) => names.forEach((n) => classes.add(n)),
      remove: (...names) => names.forEach((n) => classes.delete(n)),
      toggle: (name, force) => {
        if (force === undefined) {
          if (classes.has(name)) classes.delete(name); else classes.add(name);
        } else if (force) classes.add(name); else classes.delete(name);
      },
      contains: (name) => classes.has(name)
    };
  }
  get firstChild() { return this.children[0] || null; }
  appendChild(child) { this.children.push(child); return child; }
  removeChild(child) {
    const i = this.children.indexOf(child);
    if (i >= 0) this.children.splice(i, 1);
    return child;
  }
  setAttribute(name, value) { this._attrs[name] = String(value); }
  getAttribute(name) { return name in this._attrs ? this._attrs[name] : null; }
  addEventListener(type, fn) { (this._listeners[type] ||= []).push(fn); }
  dispatch(type, event = {}) {
    (this._listeners[type] || []).forEach((fn) => fn({ target: this, ...event }));
  }
  getContext() { return null; }
}

async function flush() {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
}

function loadPanel({ getBlackBox, getBlackBoxRecord }) {
  const byId = new Map();
  const document = {
    getElementById(id) {
      if (!byId.has(id)) byId.set(id, new MockEl());
      return byId.get(id);
    },
    createElement: (tag) => new MockEl(tag),
    querySelector: () => null,
    querySelectorAll: () => []
  };
  const handlers = {};
  const window = {
    devicePixelRatio: 1,
    addEventListener(type, fn) { (handlers[type] ||= []).push(fn); },
    WolfScBridge: {
      isConfigured: () => true,
      getState: async () => ({
        shard: { region: "Stanton", label: "Shard 1" },
        auec: { lastFullHourPerHour: 0, balance: 0 },
        blackbox: { count: 1, latest: { id: "r1" } }
      }),
      getBlackBox,
      getBlackBoxRecord,
      pushSummary: async () => {}
    }
  };
  const sandbox = {
    globalThis: { __WolfI18n: { t, getLang, formatDateLocale } },
    document,
    window,
    localStorage: { getItem: () => null, setItem: () => {} },
    setTimeout: () => 1,
    clearTimeout: () => {},
    console
  };
  document.getElementById("tab-wolf-mfd").classList.add("active");
  const src = fs.readFileSync(new URL("../js/wolf-mfd-panel.js", import.meta.url), "utf8");
  vm.runInNewContext(src, sandbox);
  return {
    el: (id) => document.getElementById(id),
    fireLangChanged() {
      (handlers["wolfsc:lang-changed"] || []).forEach((fn) => fn());
    }
  };
}

test("blackbox legend range separator follows the active locale", async () => {
  setLang("zh-Hant");
  const record = {
    id: "r1",
    title: "Test",
    triggeredAt: 0,
    shipName: "",
    samples: [
      { t: 0, speedMps: 10 },
      { t: 1000, speedMps: 95 }
    ],
    events: []
  };
  const panel = loadPanel({
    getBlackBox: async () => [
      { id: "r1", triggeredAt: 0, trigger: "death", title: "Test", shipName: "", sampleCount: 2 }
    ],
    getBlackBoxRecord: async () => record
  });
  await flush();
  const body = panel.el("wolf-mfd-blackbox-body");
  assert.equal(body.children.length, 1);
  body.children[0].dispatch("click");
  await flush();
  const legend = panel.el("wolf-mfd-blackbox-legend");
  assert.match(legend.textContent, /10～95 m\/s/);

  setLang("en");
  try {
    panel.fireLangChanged();
    assert.match(legend.textContent, /10–95 m\/s/);
    assert.doesNotMatch(legend.textContent, /～/);
    // Non-empty list re-renders: the row button re-translates too.
    const row = body.children[0];
    const button = row.children[row.children.length - 1].children[0];
    assert.equal(button.textContent, "View");
  } finally {
    setLang("zh-Hant");
  }
  panel.fireLangChanged();
  assert.match(legend.textContent, /10～95 m\/s/);
});

test("wolfsc:lang-changed preserves blackboxLoadFailed hint when list is empty", async () => {
  setLang("zh-Hant");
  const panel = loadPanel({
    getBlackBox: async () => { throw new Error("bridge down"); },
    getBlackBoxRecord: async () => null
  });
  await flush();
  const hint = panel.el("wolf-mfd-blackbox-hint");
  assert.equal(hint.textContent, DICTIONARIES["zh-Hant"]["mfd.blackboxLoadFailed"]);

  setLang("en");
  try {
    panel.fireLangChanged();
    assert.equal(hint.textContent, DICTIONARIES.en["mfd.blackboxLoadFailed"]);
    assert.notEqual(hint.textContent, DICTIONARIES.en["mfd.blackboxHintEmpty"]);
  } finally {
    setLang("zh-Hant");
  }
  panel.fireLangChanged();
  assert.equal(hint.textContent, DICTIONARIES["zh-Hant"]["mfd.blackboxLoadFailed"]);
});
