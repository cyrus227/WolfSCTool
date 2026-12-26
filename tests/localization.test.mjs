import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeLocText,
  parseLanguageFromUserCfg,
  parseGlobalIni,
  readLocalizationFromDirHandle,
  readLocalizationFromFileList,
  buildLocalizationIndex
} from "../js/localization.js";

test("normalizeLocText strips XML tags, Rep/BP markers, escaped newlines, and trailing colons", () => {
  assert.equal(
    normalizeLocText("  <EM4>Ship In Distress</EM4> [300 Rep] [BP]* : "),
    "Ship In Distress"
  );
  assert.equal(normalizeLocText("合約名稱\\n副標： "), "合約名稱 副標");
  assert.equal(normalizeLocText(""), "");
});

test("parseLanguageFromUserCfg extracts g_language and ignores comments", () => {
  assert.equal(parseLanguageFromUserCfg(""), "english");
  assert.equal(
    parseLanguageFromUserCfg(`
      # g_language = french
      -- g_language = german
      // g_language = japanese
      g_language = "chinese_(traditional)" # comment
    `),
    "chinese_(traditional)"
  );
  assert.equal(parseLanguageFromUserCfg("r_DisplayInfo = 1\ng_language=korean\n"), "korean");
});

test("parseGlobalIni strips BOM, ignores comments, and lowercases keys", () => {
  const map = parseGlobalIni(
    "\uFEFF; comment\n# hash\nItem_NameShip = 艦船\nBADLINE\nMission_Title = 擊毀目標 = A\n"
  );
  assert.equal(map.size, 2);
  assert.equal(map.get("item_nameship"), "艦船");
  assert.equal(map.get("mission_title"), "擊毀目標 = A");
});

test("readLocalizationFromFileList selects language from user.cfg with fallback to english", async () => {
  const makeFile = (rel, content) => ({
    name: rel.split("/").pop(),
    webkitRelativePath: rel,
    lastModified: 1234,
    size: content.length,
    text: async () => content
  });

  const files = [
    makeFile("LIVE/user.cfg", "g_language = chinese_(traditional)"),
    makeFile("LIVE/data/Localization/english/global.ini", "k=en"),
    makeFile("LIVE/data/Localization/chinese_(traditional)/global.ini", "k=zh")
  ];
  const res = await readLocalizationFromFileList(files);
  assert.equal(res.lang, "chinese_(traditional)");
  assert.equal(res.text, "k=zh");

  const fallbackRes = await readLocalizationFromFileList([
    makeFile("LIVE/user.cfg", "g_language = missing_lang"),
    makeFile("LIVE/data/Localization/english/global.ini", "k=en")
  ]);
  assert.equal(fallbackRes.lang, "english");
  assert.equal(fallbackRes.text, "k=en");
});

test("readLocalizationFromDirHandle resolves case-insensitive subdirectories", async () => {
  const makeFileHandle = (content) => ({
    kind: "file",
    getFile: async () => ({ lastModified: 99, size: content.length, text: async () => content })
  });
  const makeDirHandle = (entriesObj) => ({
    kind: "directory",
    entries: async function* () {
      for (const [k, v] of Object.entries(entriesObj)) yield [k, v];
    }
  });

  const root = makeDirHandle({
    "USER.CFG": makeFileHandle("g_language = Chinese_(Traditional)"),
    DATA: makeDirHandle({
      localization: makeDirHandle({
        "chinese_(traditional)": makeDirHandle({
          "Global.INI": makeFileHandle("mission_test=測試合約")
        })
      })
    })
  });

  const res = await readLocalizationFromDirHandle(root);
  assert.ok(res);
  assert.equal(res.lang, "Chinese_(Traditional)");
  assert.equal(res.text, "mission_test=測試合約");
});

test("buildLocalizationIndex maps exact contracts, templates, bilingual packs, blueprints, and HUD regexes", () => {
  const iniText = [
    "mission_bounty_ert = 極高威脅賞金目標",
    "mission_haul_tpl = 貨運運送至 ~mission(Location)",
    "item_name_wpn_test_01 = 測試雷射砲",
    "ui_hud_contract_accepted_notif = 接受合約：%ls",
    "ui_hud_contract_complete_notif = 完成合約：%ls",
    "ui_hud_blueprint_received = 獲得藍圖：%ls"
  ].join("\n");

  const contractsCatalog = {
    locKeys: {
      mission_bounty_ert: "Extreme Risk Target",
      mission_haul_tpl: "Hauling to [Location]"
    },
    exact: {
      "extreme risk target": 100000,
      "ship in distress": 50000
    }
  };
  const blueprintsList = [{ outputClass: "wpn_test_01", name: "Test Laser Cannon" }];

  const idx = buildLocalizationIndex(
    { lang: "zh_tw", path: "data/Localization/zh_tw/global.ini", lastModified: 1, size: 100, text: iniText },
    contractsCatalog,
    blueprintsList
  );

  assert.ok(idx);
  assert.equal(idx.mappedContracts, 2);
  assert.equal(idx.mappedBlueprints, 1);

  assert.deepEqual(idx.resolveContractTitle("極高威脅賞金目標："), {
    displayTitle: "極高威脅賞金目標",
    enTitle: "Extreme Risk Target"
  });
  assert.deepEqual(idx.resolveContractTitle("遇險船隻 (Ship In Distress)"), {
    displayTitle: "遇險船隻 (Ship In Distress)",
    enTitle: "Ship In Distress"
  });
  assert.deepEqual(idx.resolveContractTitle("貨運運送至 New Babbage"), {
    displayTitle: "貨運運送至 New Babbage",
    enTitle: "Hauling to [Location]"
  });
  assert.equal(idx.resolveBlueprintName("測試雷射砲"), "Test Laser Cannon");
  assert.equal(idx.resolveBlueprintName("自訂名稱 [Custom BP]"), "Custom BP");

  const mAcc = idx.contractRx.exec('<SHUDEvent_OnNotification> Added notification "接受合約：極高威脅賞金目標"');
  assert.ok(mAcc);
  assert.equal(idx.prefixToStatus.get(mAcc[1].toLowerCase()), "Accepted");
  assert.equal(mAcc[2], "極高威脅賞金目標");

  const mBp = idx.blueprintRx.exec('<SHUDEvent_OnNotification> Added notification "獲得藍圖：測試雷射砲"');
  assert.ok(mBp);
  assert.equal(mBp[1], "測試雷射砲");
});
