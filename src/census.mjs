// Long Tail Liquidity Census — pure aggregation logic.
// Every definition is operational and stated on the dashboard/README.
// A "pool record" is the normalized shape produced by scripts/snapshot.mjs:
// { address, name, dex, reserveUsd, volume24hUsd, tx24h, createdAt, fdvUsd, strata[] }

export const DEFINITIONS = {
  zombie: { reserveBelowUsd: 1000, volume24hBelowUsd: 100 },
  thinReserveBelowUsd: 10000,
  dormantTx24hBelow: 10,
  // Exit-capacity model (stated, simplified): a pool can absorb a sell of
  // size S with roughly <=5% price impact when reserve >= 20 * S
  // (constant-product approximation, reserve counted both sides).
  exitReserveMultiple: 20,
  exitSizesUsd: [100, 1000, 10000],
};

export function isZombie(p, def = DEFINITIONS.zombie) {
  return p.reserveUsd < def.reserveBelowUsd && p.volume24hUsd < def.volume24hBelowUsd;
}
export function isThin(p) {
  return p.reserveUsd < DEFINITIONS.thinReserveBelowUsd;
}
export function isDormant(p) {
  return p.tx24h < DEFINITIONS.dormantTx24hBelow;
}

export function ageDays(p, nowMs) {
  const t = Date.parse(p.createdAt);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, (nowMs - t) / 86400000);
}

export const AGE_COHORTS = [
  { id: "<1d", label: "Under 1 day", maxDays: 1 },
  { id: "1-7d", label: "1-7 days", maxDays: 7 },
  { id: "7-30d", label: "7-30 days", maxDays: 30 },
  { id: "30-90d", label: "30-90 days", maxDays: 90 },
  { id: "90d+", label: "90+ days", maxDays: Infinity },
];

export function cohortOf(days) {
  if (days == null) return null;
  return AGE_COHORTS.find((c) => days < c.maxDays) ?? AGE_COHORTS.at(-1);
}

export function median(sortedNums) {
  if (!sortedNums.length) return null;
  const m = Math.floor(sortedNums.length / 2);
  return sortedNums.length % 2 ? sortedNums[m] : (sortedNums[m - 1] + sortedNums[m]) / 2;
}

export function percentile(sortedNums, q) {
  if (!sortedNums.length) return null;
  const idx = Math.min(sortedNums.length - 1, Math.floor(q * sortedNums.length));
  return sortedNums[idx];
}

// Gini coefficient of a non-negative distribution (0 = equal, 1 = one holder).
export function gini(nums) {
  const xs = [...nums].filter((n) => Number.isFinite(n) && n >= 0).sort((a, b) => a - b);
  const n = xs.length;
  const sum = xs.reduce((a, b) => a + b, 0);
  if (!n || sum === 0) return null;
  let cum = 0;
  xs.forEach((x, i) => { cum += (i + 1) * x; });
  return (2 * cum) / (n * sum) - (n + 1) / n;
}

// Share of total reserve held by the top `fraction` of pools (by reserve).
export function topShare(pools, fraction) {
  const sorted = [...pools].sort((a, b) => b.reserveUsd - a.reserveUsd);
  const total = sorted.reduce((a, p) => a + p.reserveUsd, 0);
  if (!total) return null;
  const k = Math.max(1, Math.ceil(fraction * sorted.length));
  return sorted.slice(0, k).reduce((a, p) => a + p.reserveUsd, 0) / total;
}

export function exitCapacity(pools, sizeUsd) {
  const need = DEFINITIONS.exitReserveMultiple * sizeUsd;
  const able = pools.filter((p) => p.reserveUsd >= need);
  return {
    sizeUsd,
    reserveNeededUsd: need,
    poolsAble: able.length,
    shareAble: pools.length ? able.length / pools.length : null,
  };
}

const RESERVE_BUCKETS = [
  { id: "<$100", max: 100 },
  { id: "$100-$1k", max: 1000 },
  { id: "$1k-$10k", max: 10000 },
  { id: "$10k-$100k", max: 100000 },
  { id: "$100k-$1M", max: 1000000 },
  { id: "$1M+", max: Infinity },
];

export function summarize(pools, nowMs) {
  const n = pools.length;
  const reserves = pools.map((p) => p.reserveUsd).sort((a, b) => a - b);
  const volumes = pools.map((p) => p.volume24hUsd).sort((a, b) => a - b);
  const totalReserve = reserves.reduce((a, b) => a + b, 0);
  const totalVolume = volumes.reduce((a, b) => a + b, 0);
  const zombies = pools.filter((p) => isZombie(p));
  const thin = pools.filter(isThin);
  const dormant = pools.filter(isDormant);

  const cohorts = AGE_COHORTS.map((c) => {
    const members = pools.filter((p) => cohortOf(ageDays(p, nowMs))?.id === c.id);
    return {
      ...c,
      pools: members.length,
      share: n ? members.length / n : null,
      zombieShare: members.length ? members.filter((p) => isZombie(p)).length / members.length : null,
      medianReserveUsd: median(members.map((p) => p.reserveUsd).sort((a, b) => a - b)),
      reserveUsd: members.reduce((a, p) => a + p.reserveUsd, 0),
    };
  });

  const dexMap = new Map();
  for (const p of pools) {
    const d = dexMap.get(p.dex) ?? { dex: p.dex, pools: 0, reserveUsd: 0, volume24hUsd: 0, zombies: 0 };
    d.pools += 1; d.reserveUsd += p.reserveUsd; d.volume24hUsd += p.volume24hUsd;
    if (isZombie(p)) d.zombies += 1;
    dexMap.set(p.dex, d);
  }
  const dexes = [...dexMap.values()]
    .map((d) => ({ ...d, zombieShare: d.pools ? d.zombies / d.pools : null, reserveShare: totalReserve ? d.reserveUsd / totalReserve : null }))
    .sort((a, b) => b.reserveUsd - a.reserveUsd);

  const buckets = RESERVE_BUCKETS.map((b, i) => {
    const lo = i === 0 ? 0 : RESERVE_BUCKETS[i - 1].max;
    const members = pools.filter((p) => p.reserveUsd >= lo && p.reserveUsd < b.max);
    return { id: b.id, pools: members.length, share: n ? members.length / n : null };
  });

  return {
    pools: n,
    totalReserveUsd: totalReserve,
    totalVolume24hUsd: totalVolume,
    medianReserveUsd: median(reserves),
    p25ReserveUsd: percentile(reserves, 0.25),
    p75ReserveUsd: percentile(reserves, 0.75),
    medianVolume24hUsd: median(volumes),
    zombie: { pools: zombies.length, share: n ? zombies.length / n : null },
    thin: { pools: thin.length, share: n ? thin.length / n : null },
    dormant: { pools: dormant.length, share: n ? dormant.length / n : null },
    concentration: {
      top1PctShare: topShare(pools, 0.01),
      top5PctShare: topShare(pools, 0.05),
      top10PctShare: topShare(pools, 0.10),
      giniReserve: gini(reserves),
    },
    exitCapacity: DEFINITIONS.exitSizesUsd.map((s) => exitCapacity(pools, s)),
    cohorts,
    dexes,
    reserveBuckets: buckets,
  };
}

// Sensitivity: zombie share under alternative thresholds, so the headline
// number never depends on one magic cutoff.
export function zombieSensitivity(pools) {
  const variants = [
    { reserveBelowUsd: 500, volume24hBelowUsd: 50 },
    { reserveBelowUsd: 1000, volume24hBelowUsd: 100 },
    { reserveBelowUsd: 5000, volume24hBelowUsd: 100 },
    { reserveBelowUsd: 10000, volume24hBelowUsd: 1000 },
  ];
  return variants.map((v) => ({
    ...v,
    pools: pools.filter((p) => isZombie(p, v)).length,
    share: pools.length ? pools.filter((p) => isZombie(p, v)).length / pools.length : null,
  }));
}
