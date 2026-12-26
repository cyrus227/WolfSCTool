import test from "node:test";
import assert from "node:assert/strict";
import {
  DICTIONARIES,
  LANG_STORAGE_KEY,
  detectInitialLang,
  createI18n,
  translateCoreToken
} from "../js/i18n.js";

test("detectInitialLang: browser locale resolution", () => {
  assert.equal(
    detectInitialLang({ storage: {}, navigator: { languages: ["en-US"] } }),
    "en"
  );
  assert.equal(
    detectInitialLang({ storage: {}, navigator: { languages: ["zh-TW"] } }),
    "zh-Hant"
  );
  assert.equal(
    detectInitialLang({ storage: {}, navigator: { languages: ["ja-JP"] } }),
    "en"
  );
  assert.equal(
    detectInitialLang({ storage: {}, navigator: { language: "ZH-hk" } }),
    "zh-Hant"
  );
  assert.equal(detectInitialLang({ storage: {}, navigator: {} }), "zh-Hant");
  assert.equal(detectInitialLang({}), "zh-Hant");
  assert.equal(detectInitialLang(), "zh-Hant");
});

test("detectInitialLang: saved preference overrides browser, invalid falls back", () => {
  assert.equal(
    detectInitialLang({
      storage: { [LANG_STORAGE_KEY]: "zh-Hant" },
      navigator: { languages: ["en-US"] }
    }),
    "zh-Hant"
  );
  assert.equal(
    detectInitialLang({
      storage: { [LANG_STORAGE_KEY]: "invalid" },
      navigator: { languages: ["en-GB"] }
    }),
    "en"
  );
  const webStorage = {
    getItem: (key) => (key === LANG_STORAGE_KEY ? "en" : null)
  };
  assert.equal(
    detectInitialLang({ storage: webStorage, navigator: { languages: ["zh-TW"] } }),
    "en"
  );
});

test("dictionary parity: identical key sets, non-empty values, English has no CJK", () => {
  const zhKeys = Object.keys(DICTIONARIES["zh-Hant"]).sort();
  const enKeys = Object.keys(DICTIONARIES["en"]).sort();
  assert.deepEqual(enKeys, zhKeys);
  assert.ok(zhKeys.length > 100);
  for (const key of zhKeys) {
    assert.equal(typeof DICTIONARIES["zh-Hant"][key], "string", key);
    assert.ok(DICTIONARIES["zh-Hant"][key].length > 0, key);
    assert.equal(typeof DICTIONARIES["en"][key], "string", key);
    assert.ok(DICTIONARIES["en"][key].length > 0, key);
    assert.doesNotMatch(DICTIONARIES["en"][key], /[\u4e00-\u9fff]/, key);
  }
});

test("t: interpolation in both locales, unknown key returns the key", () => {
  const zh = createI18n({ storage: { [LANG_STORAGE_KEY]: "zh-Hant" } });
  const en = createI18n({ storage: { [LANG_STORAGE_KEY]: "en" } });
  assert.equal(zh.t("kpi.sessions", { count: 5 }), "共 5 場次");
  assert.equal(en.t("kpi.sessions", { count: 5 }), "5 sessions");
  assert.equal(zh.t("some.key", { count: 5 }), "some.key");
  assert.equal(en.t("some.key", { count: 5 }), "some.key");
  assert.equal(en.t("kpi.sessions"), "{count} sessions");
  assert.notEqual(en.t("tab.blueprints"), undefined);
});

test("createI18n: setLang/toggleLang persist, dispatch, reject invalid values", () => {
  const storage = {};
  const events = [];
  const target = { dispatchEvent: (event) => events.push(event) };
  const i18n = createI18n({
    storage,
    navigator: { languages: ["en-US"] },
    target
  });
  assert.equal(i18n.getLang(), "en");

  i18n.init();
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "wolfsc:lang-changed");
  assert.deepEqual(events[0].detail, { lang: "en" });

  assert.equal(i18n.toggleLang(), "zh-Hant");
  assert.equal(storage[LANG_STORAGE_KEY], "zh-Hant");
  assert.equal(events.at(-1).detail.lang, "zh-Hant");

  assert.equal(i18n.toggleLang(), "en");
  assert.equal(storage[LANG_STORAGE_KEY], "en");

  assert.equal(i18n.setLang("fr"), "en");
  assert.equal(storage[LANG_STORAGE_KEY], "en");

  // A fresh instance with the same storage restores the saved preference
  // even when the browser locale disagrees.
  const restored = createI18n({
    storage,
    navigator: { languages: ["zh-TW"] },
    target
  });
  assert.equal(restored.getLang(), "en");
});

test("createI18n: web-storage-like adapter round-trips", () => {
  const backing = new Map();
  const storage = {
    getItem: (key) => (backing.has(key) ? backing.get(key) : null),
    setItem: (key, value) => backing.set(key, value)
  };
  const i18n = createI18n({ storage, navigator: { languages: ["zh-TW"] } });
  assert.equal(i18n.getLang(), "zh-Hant");
  i18n.setLang("en");
  assert.equal(backing.get(LANG_STORAGE_KEY), "en");
});

test("formatDateLocale: locale tag and formatted date per language", () => {
  const zh = createI18n({ storage: { [LANG_STORAGE_KEY]: "zh-Hant" } });
  const en = createI18n({ storage: { [LANG_STORAGE_KEY]: "en" } });
  assert.equal(zh.formatDateLocale(), "zh-TW");
  assert.equal(en.formatDateLocale(), "en-US");
  const date = new Date(2026, 0, 2, 15, 4, 5);
  assert.match(zh.formatDateLocale(date), /2026/);
  assert.match(en.formatDateLocale(date), /2026/);
  assert.notEqual(zh.formatDateLocale(date), en.formatDateLocale(date));
});

function fakeElement(attrs = {}) {
  return {
    attrs: { ...attrs },
    textContent: "",
    getAttribute(name) { return this.attrs[name] ?? null; },
    setAttribute(name, value) { this.attrs[name] = value; }
  };
}

test("applyDomI18n: static attributes, html lang, title and toggle button", () => {
  const label = fakeElement({ "data-i18n": "tab.blueprints" });
  const titled = fakeElement({ "data-i18n-title": "btn.syncTitle" });
  const search = fakeElement({ "data-i18n-placeholder": "search.placeholder" });
  const nav = fakeElement({ "data-i18n-aria-label": "nav.aria" });
  const toggle = fakeElement();
  const bySelector = {
    "[data-i18n]": [label],
    "[data-i18n-title]": [titled],
    "[data-i18n-placeholder]": [search],
    "[data-i18n-aria-label]": [nav]
  };
  const root = {
    documentElement: { lang: "" },
    title: "",
    querySelectorAll: (selector) => bySelector[selector] || [],
    querySelector: (selector) => (selector === "#btn-lang-toggle" ? toggle : null)
  };

  const i18n = createI18n({ storage: { [LANG_STORAGE_KEY]: "zh-Hant" } });
  i18n.applyDomI18n(root);
  assert.equal(label.textContent, "藍圖總覽");
  assert.equal(root.documentElement.lang, "zh-Hant");
  assert.equal(root.title, DICTIONARIES["zh-Hant"]["meta.title"]);
  assert.equal(toggle.textContent, "EN");
  assert.equal(toggle.attrs.title, "Switch to English");
  assert.equal(toggle.attrs["aria-label"], "Switch to English");

  i18n.setLang("en");
  i18n.applyDomI18n(root);
  assert.equal(label.textContent, "Blueprints");
  assert.equal(titled.attrs.title, DICTIONARIES["en"]["btn.syncTitle"]);
  assert.equal(search.attrs.placeholder, "Search blueprints, contracts...");
  assert.equal(nav.attrs["aria-label"], "Primary navigation");
  assert.equal(root.documentElement.lang, "en");
  assert.equal(root.title, DICTIONARIES["en"]["meta.title"]);
  assert.equal(toggle.textContent, "繁中");
  assert.equal(toggle.attrs.title, "切換為繁體中文");
  assert.equal(toggle.attrs["aria-label"], "切換為繁體中文");
});

test("translateCoreToken: render-layer mapping for unmodified core modules", () => {
  assert.equal(translateCoreToken("尚未載入 Log", "en"), "No log loaded");
  assert.equal(translateCoreToken("未分類", "en"), "Uncategorized");
  assert.equal(translateCoreToken("Log 發現", "en"), "Log-detected");
  assert.equal(translateCoreToken("未知地點 (Unknown)", "en"), "Unknown location");
  assert.equal(translateCoreToken("亞太 (ASIA / AUS)", "en"), "Asia-Pacific (ASIA / AUS)");
  assert.equal(translateCoreToken("美洲 (US)", "en"), "Americas (US)");
  assert.equal(translateCoreToken("歐洲 (EU)", "en"), "Europe (EU)");
  assert.equal(
    translateCoreToken("Game.log 原始分支：4.10.3-LIVE · Changelist 13220821", "en"),
    "Game.log original branch: 4.10.3-LIVE · Changelist 13220821"
  );
  assert.equal(translateCoreToken("Game.log (+2 段)", "en"), "Game.log (+2 segments)");
  assert.equal(
    translateCoreToken("儀表板（藍圖 3、合約獎金 2） · MFD（排除 1、分類 4）", "en"),
    "Dashboard (blueprints 3, contract rewards 2) · MFD (excluded 1, categories 4)"
  );
  // zh-Hant mode and unknown tokens pass through untouched.
  assert.equal(translateCoreToken("未分類", "zh-Hant"), "未分類");
  assert.equal(translateCoreToken("Stanton", "en"), "Stanton");
  assert.equal(translateCoreToken(null, "en"), "");
});
