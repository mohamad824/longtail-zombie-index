import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isZombie, isThin, isDormant, cohortOf, median, gini, topShare,
  exitCapacity, summarize, zombieSensitivity,
} from "../src/census.mjs";

const pool = (reserveUsd, volume24hUsd = 0, tx24h = 0, createdAt = "2026-12-01T00:00:00Z", dex = "raydium") =>
  ({ address: Math.random().toString(36), name: "X / SOL", dex, reserveUsd, volume24hUsd, tx24h, createdAt, fdvUsd: null, strata: [] });

test("zombie definition is reserve AND volume below thresholds", () => {
  assert.equal(isZombie(pool(500, 50)), true);
  assert.equal(isZombie(pool(500, 5000)), false); // thin but trading
  assert.equal(isZombie(pool(50000, 0)), false); // dormant but deep
  assert.equal(isZombie(pool(1000, 100)), false); // boundary is exclusive
});

test("thin and dormant flags", () => {
  assert.equal(isThin(pool(9999)), true);
  assert.equal(isThin(pool(10000)), false);
  assert.equal(isDormant(pool(0, 0, 9)), true);
  assert.equal(isDormant(pool(0, 0, 10)), false);
});

test("age cohorts", () => {
  assert.equal(cohortOf(0.5).id, "<1d");
  assert.equal(cohortOf(3).id, "1-7d");
  assert.equal(cohortOf(20).id, "7-30d");
  assert.equal(cohortOf(60).id, "30-90d");
  assert.equal(cohortOf(400).id, "90d+");
  assert.equal(cohortOf(null), null);
});

test("median and gini", () => {
  assert.equal(median([1, 2, 3]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([]), null);
  assert.ok(Math.abs(gini([10, 10, 10, 10])) < 1e-9);
  assert.ok(gini([0, 0, 0, 100]) > 0.7);
});

test("topShare concentration", () => {
  const pools = [pool(100), pool(1), pool(1), pool(1)];
  assert.ok(Math.abs(topShare(pools, 0.25) - 100 / 103) < 1e-9);
});

test("exit capacity uses the stated 20x reserve model", () => {
  const pools = [pool(20000), pool(19999), pool(500)];
  const cap = exitCapacity(pools, 1000);
  assert.equal(cap.reserveNeededUsd, 20000);
  assert.equal(cap.poolsAble, 1);
});

test("summarize aggregates cohorts, dexes, buckets", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  const pools = [
    pool(100, 10, 2, "2026-12-12T00:00:00Z", "pump-fun"),       // zombie, <1d
    pool(500000, 90000, 4000, "2025-01-01T00:00:00Z", "raydium"), // deep, 90d+
    pool(2000, 300, 50, "2026-11-20T00:00:00Z", "orca"),          // thin, 7-30d
  ];
  const s = summarize(pools, now);
  assert.equal(s.pools, 3);
  assert.equal(s.zombie.pools, 1);
  assert.equal(s.thin.pools, 2);
  assert.equal(s.cohorts.find((c) => c.id === "<1d").zombieShare, 1);
  assert.equal(s.dexes[0].dex, "raydium");
  assert.equal(s.reserveBuckets.find((b) => b.id === "$1k-$10k").pools, 1);
  assert.equal(s.exitCapacity.length, 3);
});

test("zombie sensitivity is monotone in thresholds", () => {
  const pools = [pool(100, 10), pool(3000, 50), pool(50000, 5000)];
  const rows = zombieSensitivity(pools);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].pools >= rows[i - 1].pools);
});
