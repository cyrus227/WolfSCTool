import test from "node:test";
import assert from "node:assert/strict";
import { prettyLocation } from "../js/locations.js";

test("prettyLocation handles empty and unknown codes", () => {
  assert.equal(prettyLocation(""), "未知地點 (Unknown)");
  assert.equal(prettyLocation(null), "未知地點 (Unknown)");
  assert.equal(prettyLocation("unknown"), "未知地點 (Unknown)");
  assert.equal(prettyLocation("INVALID_LOCATION_ID"), "未知地點 (Unknown)");
});

test("prettyLocation resolves Stanton, Pyro, Nyx, and Gateway aliases case-insensitively", () => {
  assert.equal(prettyLocation("Stanton1_Lorville"), "Lorville (Hurston)");
  assert.equal(prettyLocation("RR_MIC_LEO"), "Port Tressler (MIC-LEO)");
  assert.equal(prettyLocation("RR_P2_L4"), "Checkmate Station (Pyro II-L4)");
  assert.equal(prettyLocation("Nyx_Levski"), "Levski (Delamar / Nyx)");
  assert.equal(prettyLocation("RR_JP_StantonPyro"), "Stanton-Pyro Gateway");
  assert.equal(prettyLocation("thecollectorasteroid_stanton4"), "The Collector Asteroid (microTech)");
});

test("prettyLocation parses dynamic facility, outpost, and mining regex patterns", () => {
  assert.equal(
    prettyLocation("Stanton1b_ASD_Delve_Facility_03"),
    "ASD Delve Facility #03 (Aberdeen)"
  );
  assert.equal(
    prettyLocation("Stanton4_DistributionCentre_MT_Sakura_Sun"),
    "Distribution Centre Sakura Sun (microTech)"
  );
  assert.equal(
    prettyLocation("Outpost_PAF_Stanton2b_Alpha_02"),
    "PAF Outpost Alpha-02 (Daymar)"
  );
  assert.equal(
    prettyLocation("Pyro3_Outpost_col_m_trdpst_a_01"),
    "Trading Post #01 (Bloom / Pyro III)"
  );
  assert.equal(
    prettyLocation("Pyro5_Outpost_col_m_scrp_b_04"),
    "Scrapyard #04 (Pyro V)"
  );
  assert.equal(
    prettyLocation("Pyro6_Outpost_col_m_frm_c_02"),
    "Farm Outpost #02 (Terminus / Pyro VI)"
  );
  assert.equal(
    prettyLocation("Stanton2b_ShubinMining_SCD_1"),
    "SCD 1 (Daymar)"
  );
});

test("prettyLocation falls back to underscore-replaced string for unknown location codes", () => {
  assert.equal(prettyLocation("Custom_Test_Zone_99"), "Custom Test Zone 99");
});
