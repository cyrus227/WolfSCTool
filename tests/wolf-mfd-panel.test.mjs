import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function loadWolfMfdLogic() {
  const src = fs.readFileSync(new URL("../js/wolf-mfd-panel.js", import.meta.url), "utf8");
  const sandbox = { globalThis: {} };
  vm.runInNewContext(src, sandbox);
  return sandbox.globalThis.__WolfMfdLogic;
}

const logic = loadWolfMfdLogic();

test("wolf-mfd-panel pure helpers expose expected surface and formatting", () => {
  assert.ok(logic);
  assert.equal(logic.fmt(123456), "123,456");
  assert.equal(logic.fmt(null), "--");
  assert.equal(logic.fmtDuration(45 * 60000), "45m");
  assert.equal(logic.fmtDuration(125 * 60000), "2h 5m");
  assert.equal(logic.fmtDuration(undefined), "--");
  assert.equal(logic.validCategory("bounty"), "bounty");
  assert.equal(logic.validCategory("unknown_cat"), "other");
  assert.equal(logic.categoryLabel("salvage"), "打撈");
  assert.equal(logic.categoryLabel("nope"), "其他");
});

test("cleanContractName and buildContractNameMap normalize tags and prioritize title over enTitle", () => {
  assert.equal(
    logic.cleanContractName("Ship In Distress &lt;EM4&gt;[300 Rep] [BP]*&lt;/EM4&gt;:"),
    "Ship In Distress"
  );
  const map = logic.buildContractNameMap([
    { title: "遇險船隻", enTitle: "Ship In Distress" },
    { title: "Ship In Distress", enTitle: "Ship In Distress" }
  ]);
  assert.equal(map[logic.normContractName("遇險船隻")].enTitle, "Ship In Distress");
  // Title key wins over enTitle fallback from another entry
  assert.equal(map[logic.normContractName("Ship In Distress <EM4>[BP]*</EM4>:")].title, "Ship In Distress");
});

test("computeContractRows spreads untagged income across non-excluded contracts and applies overrides", () => {
  const stats = {
    totals: { untaggedIncomeAuec: 30000 },
    contracts: [
      {
        name: "Bounty A",
        category: "bounty",
        completions: 2,
        taggedIncomeAuec: 100000,
        estimatedTotalDurationMs: 3600000
      },
      {
        name: "Cargo B",
        category: "cargo",
        completions: 1,
        taggedIncomeAuec: 50000,
        estimatedTotalDurationMs: 1800000
      },
      {
        name: "Excluded C",
        category: "mining",
        completions: 3,
        taggedIncomeAuec: 90000,
        estimatedTotalDurationMs: 1800000
      }
    ]
  };

  const rows = logic.computeContractRows(stats, ["Excluded C"], { "Cargo B": "salvage" });
  assert.equal(rows.length, 3);
  // Sorted by perHour desc: Cargo B (60k / 0.5h = 120k/hr) == Bounty A (120k / 1h = 120k/hr), Excluded C last (null)
  const byName = Object.fromEntries(rows.map((r) => [r.c.name, r]));
  assert.equal(byName["Bounty A"].allocated, 20000);
  assert.equal(byName["Bounty A"].total, 120000);
  assert.equal(byName["Bounty A"].perHour, 120000);

  assert.equal(byName["Cargo B"].allocated, 10000);
  assert.equal(byName["Cargo B"].total, 60000);
  assert.equal(byName["Cargo B"].perHour, 120000);
  assert.equal(byName["Cargo B"].category, "salvage");

  assert.equal(byName["Excluded C"].isExcluded, true);
  assert.equal(byName["Excluded C"].allocated, 0);
  assert.equal(byName["Excluded C"].perHour, null);
  assert.equal(rows[2].c.name, "Excluded C");
});

test("computePlaystyleGroups excludes excluded contracts and recalculates hourly rates per overridden category", () => {
  const rows = logic.computeContractRows(
    {
      totals: { untaggedIncomeAuec: 0 },
      contracts: [
        { name: "A", category: "bounty", completions: 2, taggedIncomeAuec: 200000, estimatedTotalDurationMs: 3600000 },
        { name: "B", category: "cargo", completions: 1, taggedIncomeAuec: 60000, estimatedTotalDurationMs: 3600000 },
        { name: "C", category: "cargo", completions: 1, taggedIncomeAuec: 500000, estimatedTotalDurationMs: 3600000 }
      ]
    },
    ["C"],
    { B: "bounty" }
  );

  const groups = logic.computePlaystyleGroups(rows, [{ category: "bounty", labelZh: "賞金任務" }]);
  assert.equal(groups[0].category, "bounty");
  assert.equal(groups[0].label, "賞金任務");
  assert.equal(groups[0].completions, 3);
  assert.equal(groups[0].totalIncomeAuec, 260000);
  assert.equal(groups[0].perHour, 130000);

  const cargoGroup = groups.find((g) => g.category === "cargo");
  assert.ok(cargoGroup);
  assert.equal(cargoGroup.completions, 0);
  assert.equal(cargoGroup.perHour, null);
});
