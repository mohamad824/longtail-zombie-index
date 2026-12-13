import { test } from "node:test";
import assert from "node:assert/strict";
import {
  heatmap, earlyWarnings, venueReport, riskTier, tierDistribution, tierValidation,
  EARLY_WARNING,
} from "../src/features.mjs";

let seq = 0;
const pool = (reserveUsd, volume24hUsd = 0, tx24h = 0, createdAt = "2026-12-01T00:00:00Z", dex = "raydium", address = null) =>
  ({ address: address ?? `addr${seq++}`, name: "X / SOL", dex, reserveUsd, volume24hUsd, tx24h, createdAt, fdvUsd: null, strata: [] });

const NOW = Date.parse("2026-12-13T00:00:00Z");

test("heatmap crosses venue x cohort with exit shares and small-n flags", () => {
  const pools = [];
  for (let i = 0; i < 12; i++) pools.push(pool(50000, 5000, 500, "2026-12-12T12:00:00Z", "raydium")); // <1d, can absorb $1k (needs $20k) not $10k
  for (let i = 0; i < 3; i++) pools.push(pool(100, 10, 1, "2025-01-01T00:00:00Z", "raydium")); // 90d+ zombies
  pools.push(pool(100000, 5000, 500, "2026-12-01T00:00:00Z", "tinydex")); // grouped into other
  const rows = heatmap(pools, NOW);
  const ray = rows.find((r) => r.dex === "raydium");
  const young = ray.cells.find((c) => c.cohort === "<1d");
  assert.equal(young.pools, 12);
  assert.equal(young.shareAble[1000], 1);
  assert.equal(young.shareAble[10000], 0);
  assert.equal(young.smallN, false);
  const old = ray.cells.find((c) => c.cohort === "90d+");
  assert.equal(old.pools, 3);
  assert.equal(old.smallN, true);
  assert.equal(old.zombieShare, 1);
  assert.ok(rows.find((r) => r.dex === "other venues"));
});

test("early warning thresholds are predefined and floored", () => {
  const prev = [
    pool(10000, 5000, 500, "2026-12-01T00:00:00Z", "raydium", "a"), // will collapse
    pool(500, 500, 50, "2026-12-01T00:00:00Z", "raydium", "b"), // below floors: no alarm
    pool(10000, 5000, 500, "2026-12-01T00:00:00Z", "orca", "c"), // stable
  ];
  const curr = [
    pool(1000, 100, 5, "2026-12-01T00:00:00Z", "raydium", "a"),
    pool(10, 10, 1, "2026-12-01T00:00:00Z", "raydium", "b"),
    pool(9000, 4500, 450, "2026-12-01T00:00:00Z", "orca", "c"),
  ];
  const { matched, warnings } = earlyWarnings(prev, curr);
  assert.equal(matched, 3);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].address, "a");
  assert.deepEqual(warnings[0].kinds.sort(), ["reserve-collapse", "volume-collapse", "went-dormant"]);
  assert.equal(EARLY_WARNING.reserveDropPct, 0.5);
});

test("venue report is structured, sourced, and never asserts a cause", () => {
  const prev = [pool(100000, 50000, 1000, "2026-12-01T00:00:00Z", "raydium", "a"),
                pool(50000, 20000, 500, "2026-12-01T00:00:00Z", "raydium", "b")];
  const curr = [pool(40000, 48000, 900, "2026-12-01T00:00:00Z", "raydium", "a"),
                pool(45000, 19000, 480, "2026-12-01T00:00:00Z", "raydium", "b")];
  const r = venueReport(prev, curr, "raydium", "2026-12-12T12:03:00Z", "2026-12-13T00:00:00Z");
  assert.ok(r.reserveChangePct < -0.4);
  assert.equal(r.decliners[0].address, "a");
  const text = r.lines.join(" ");
  assert.match(text, /consistent with/);
  assert.doesNotMatch(text, /caused by|because the|due to the/);
  assert.match(text, /2026-12-12T12:03:00Z/);
});

test("risk tier rules are transparent points, not a probability", () => {
  assert.equal(riskTier(pool(500, 50, 5, "2025-01-01T00:00:00Z"), NOW).tier, "high"); // 3+3+2+1
  assert.equal(riskTier(pool(500000, 90000, 4000, "2026-12-12T00:00:00Z"), NOW).tier, "low");
  assert.equal(riskTier(pool(5000, 500, 50, "2026-12-01T00:00:00Z"), NOW).tier, "elevated"); // 2+2+1
  const dist = tierDistribution([pool(500, 50, 5), pool(500000, 90000, 4000)], NOW);
  assert.equal(dist.high + dist.low, 2);
});

test("tier validation is temporal: t1 tier vs t2 zombie label", () => {
  const prev = [
    pool(500, 50, 5, "2025-01-01T00:00:00Z", "raydium", "z1"), // high, stays zombie
    pool(500, 50, 5, "2025-01-01T00:00:00Z", "raydium", "z2"), // high, recovers
    pool(500000, 90000, 4000, "2026-12-12T00:00:00Z", "orca", "s1"), // low, stays alive
    pool(500000, 90000, 4000, "2026-12-12T00:00:00Z", "orca", "s2"), // low, dies
  ];
  const curr = [
    pool(400, 40, 3, "2025-01-01T00:00:00Z", "raydium", "z1"),
    pool(50000, 9000, 900, "2025-01-01T00:00:00Z", "raydium", "z2"),
    pool(480000, 80000, 3800, "2026-12-12T00:00:00Z", "orca", "s1"),
    pool(100, 10, 1, "2026-12-12T00:00:00Z", "orca", "s2"),
  ];
  const v = tierValidation(prev, curr, NOW);
  assert.equal(v.matched, 4);
  assert.equal(v.highOnly.tp, 1);
  assert.equal(v.highOnly.fp, 1);
  assert.equal(v.highOnly.fn, 1);
  assert.equal(v.highOnly.precision, 0.5);
  assert.equal(v.highOnly.recall, 0.5);
  assert.equal(v.byTier.high.zombieShareAtT2, 0.5);
});
