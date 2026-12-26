import test from "node:test";
import assert from "node:assert/strict";
import {
  compileContractRewardsCatalog,
  formatDisplayVersion,
  lookupContractReward,
  buildWolfMfdContractNames,
  buildWolfMfdSummaryPayload
} from "../js/dashboard-rewards.js";

test("formatDisplayVersion matches hotfix patch version by changelist", () => {
  assert.deepEqual(formatDisplayVersion(null), { text: "尚未載入 Log", title: "" });
  const matched = formatDisplayVersion(
    { branch: "sc-alpha-4.10.0", changelist: "13220821" },
    { version: "4.10.3-live.13220821" }
  );
  assert.equal(matched.text, "4.10.3-LIVE (13220821)");
  assert.match(matched.title, /sc-alpha-4\.10\.0/);

  const fallback = formatDisplayVersion(
    { branch: "sc-alpha-4.10.0", changelist: "999999" },
    { version: "4.10.3-live.13220821" }
  );
  assert.equal(fallback.text, "sc-alpha-4.10.0 (999999)");
});

test("lookupContractReward resolves exact, template, stripped-suffix, localized, and custom override rewards", () => {
  const catalog = compileContractRewardsCatalog({
    exact: {
      "ship in distress": { min: 45000, max: 55000, avg: 50000 },
      "bounty hunt": { min: 25000, max: 25000, avg: 25000 }
    },
    templates: [
      { pattern: "^hauling to .+$", min: 30000, max: 30000, avg: 30000 },
      { pattern: "[invalid-regex", min: 1, max: 1, avg: 1 }
    ]
  });

  const exact = lookupContractReward("Ship In Distress", { contractRewardsCatalog: catalog });
  assert.equal(exact.unit, 50000);
  assert.equal(exact.isRange, true);
  assert.equal(exact.matched, true);

  const tpl = lookupContractReward("Hauling to New Babbage", { contractRewardsCatalog: catalog });
  assert.equal(tpl.unit, 30000);
  assert.equal(tpl.matched, true);

  const stripped = lookupContractReward("Bounty Hunt (Hurston)", { contractRewardsCatalog: catalog });
  assert.equal(stripped.unit, 25000);

  const custom = lookupContractReward("遇險船隻", {
    enTitle: "Ship In Distress",
    contractRewardsCatalog: catalog,
    contractRewards: { "ship in distress": 77000 }
  });
  assert.equal(custom.unit, 77000);
  assert.equal(custom.isCustom, true);
});

test("buildWolfMfdContractNames and buildWolfMfdSummaryPayload shape bridge events cleanly", () => {
  const data = {
    blueprints: {
      foundCount: 1,
      totalCount: 2,
      list: [
        { name: "BP Alpha", found: true, droppedByContract: "ERT" },
        { name: "BP Beta", found: false, droppedByContract: "ERT" }
      ]
    },
    contracts: {
      acceptedCount: 5,
      completedCount: 4,
      failedCount: 1,
      topContracts: [{ title: "遇險船隻", enTitle: "Ship In Distress" }],
      history: [{ title: "遇險船隻" }, { title: "Haul" }]
    },
    playtime: { totalHours: 12.5 }
  };

  const names = buildWolfMfdContractNames(data);
  assert.deepEqual(names, [
    { title: "遇險船隻", enTitle: "Ship In Distress" },
    { title: "Haul", enTitle: "" }
  ]);

  const summary = buildWolfMfdSummaryPayload(data, 250000);
  assert.equal(summary.blueprintsObtained, 1);
  assert.equal(summary.estimatedIncomeAuec, 250000);
  assert.deepEqual(summary.blueprintNames, ["BP Alpha"]);
  assert.deepEqual(summary.contractBlueprintDrops, [
    {
      contract: "ERT",
      blueprints: [
        { name: "BP Alpha", found: true },
        { name: "BP Beta", found: false }
      ]
    }
  ]);
});
