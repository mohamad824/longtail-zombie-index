// Liquidity Risk Heatmap, Early Warning, venue Q&A data, Zombie Risk Tier.
// Pure functions over pool records (see src/census.mjs for the shape).
// Every threshold is defined here, stated on the dashboard/README, and was
// fixed before the second snapshot's results were examined.
import {
  DEFINITIONS, AGE_COHORTS, ageDays, cohortOf, isZombie, isDormant, median,
} from "./census.mjs";

// ---------- Liquidity Risk Heatmap ----------
// Venue x age-cohort cells; each cell carries the share of its pools able to
// absorb each sell size under the stated 20x reserve model, plus zombie
// share and median reserve. Cells with few pools are flagged, not hidden.
export const HEATMAP_MIN_POOLS = 10; // venues below this are grouped as "other venues"
export const SMALL_CELL_POOLS = 5;

export function heatmap(pools, nowMs) {
  const byDex = new Map();
  for (const p of pools) {
    if (!byDex.has(p.dex)) byDex.set(p.dex, []);
    byDex.get(p.dex).push(p);
  }
  const rows = [];
  const other = [];
  for (const [dex, members] of byDex) {
    if (members.length >= HEATMAP_MIN_POOLS) rows.push({ dex, members });
    else other.push(...members);
  }
  rows.sort((a, b) => b.members.length - a.members.length);
  if (other.length) rows.push({ dex: "other venues", members: other });

  return rows.map(({ dex, members }) => ({
    dex,
    pools: members.length,
    cells: AGE_COHORTS.map((c) => {
      const cell = members.filter((p) => cohortOf(ageDays(p, nowMs))?.id === c.id);
      const able = {};
      for (const size of DEFINITIONS.exitSizesUsd) {
        const need = DEFINITIONS.exitReserveMultiple * size;
        able[size] = cell.length
          ? cell.filter((p) => p.reserveUsd >= need).length / cell.length
          : null;
      }
      return {
        cohort: c.id,
        label: c.label,
        pools: cell.length,
        smallN: cell.length > 0 && cell.length < SMALL_CELL_POOLS,
        shareAble: able,
        zombieShare: cell.length ? cell.filter((p) => isZombie(p)).length / cell.length : null,
        medianReserveUsd: median(cell.map((p) => p.reserveUsd).sort((a, b) => a - b)),
      };
    }),
  }));
}

// ---------- Early Warning (snapshot vs snapshot) ----------
// Thresholds defined in advance. Floors on the previous value keep tiny
// pools from firing percentage alarms on noise. Two snapshots are two
// points, not a trend — stated wherever warnings are shown.
export const EARLY_WARNING = {
  reserveDropPct: 0.5, // reserve fell >= 50%
  reserveFloorUsd: 1000, // ...from at least $1k
  volumeDropPct: 0.7, // 24h volume fell >= 70%
  volumeFloorUsd: 1000, // ...from at least $1k/day
  dormantTxBelow: DEFINITIONS.dormantTx24hBelow, // activity fell to dormant
  dormantFromTxAtLeast: 100, // ...from at least 100 tx/24h
  venueReserveDropPct: 0.3,
  venueVolumeDropPct: 0.5,
};

const pctChange = (prev, curr) => (prev > 0 ? (curr - prev) / prev : null);

export function venueAggregates(pools) {
  const map = new Map();
  for (const p of pools) {
    const v = map.get(p.dex) ?? {
      dex: p.dex, pools: 0, reserveUsd: 0, volume24hUsd: 0, tx24h: 0, zombies: 0, dormant: 0,
    };
    v.pools += 1; v.reserveUsd += p.reserveUsd; v.volume24hUsd += p.volume24hUsd;
    v.tx24h += p.tx24h;
    if (isZombie(p)) v.zombies += 1;
    if (isDormant(p)) v.dormant += 1;
    map.set(p.dex, v);
  }
  for (const v of map.values()) {
    v.zombieShare = v.pools ? v.zombies / v.pools : null;
    v.dormantShare = v.pools ? v.dormant / v.pools : null;
  }
  return map;
}

export function earlyWarnings(prevPools, currPools, def = EARLY_WARNING) {
  const prevByAddr = new Map(prevPools.map((p) => [p.address, p]));
  const warnings = [];
  let matched = 0;
  for (const curr of currPools) {
    const prev = prevByAddr.get(curr.address);
    if (!prev) continue;
    matched += 1;
    const kinds = [];
    if (prev.reserveUsd >= def.reserveFloorUsd &&
        curr.reserveUsd <= prev.reserveUsd * (1 - def.reserveDropPct)) kinds.push("reserve-collapse");
    if (prev.volume24hUsd >= def.volumeFloorUsd &&
        curr.volume24hUsd <= prev.volume24hUsd * (1 - def.volumeDropPct)) kinds.push("volume-collapse");
    if (prev.tx24h >= def.dormantFromTxAtLeast && curr.tx24h < def.dormantTxBelow) kinds.push("went-dormant");
    if (kinds.length) {
      warnings.push({
        address: curr.address, name: curr.name, dex: curr.dex, kinds,
        prev: { reserveUsd: prev.reserveUsd, volume24hUsd: prev.volume24hUsd, tx24h: prev.tx24h },
        curr: { reserveUsd: curr.reserveUsd, volume24hUsd: curr.volume24hUsd, tx24h: curr.tx24h },
        reserveChangePct: pctChange(prev.reserveUsd, curr.reserveUsd),
        volumeChangePct: pctChange(prev.volume24hUsd, curr.volume24hUsd),
        becameZombie: !isZombie(prev) && isZombie(curr),
      });
    }
  }
  warnings.sort((a, b) =>
    (b.kinds.length - a.kinds.length) ||
    ((a.reserveChangePct ?? 0) - (b.reserveChangePct ?? 0)));

  const prevVenues = venueAggregates(prevPools);
  const currVenues = venueAggregates(currPools);
  const venueWarnings = [];
  for (const [dex, curr] of currVenues) {
    const prev = prevVenues.get(dex);
    if (!prev) continue;
    const kinds = [];
    if (prev.reserveUsd > 0 && curr.reserveUsd <= prev.reserveUsd * (1 - def.venueReserveDropPct)) kinds.push("venue-reserve-drop");
    if (prev.volume24hUsd > 0 && curr.volume24hUsd <= prev.volume24hUsd * (1 - def.venueVolumeDropPct)) kinds.push("venue-volume-drop");
    if (kinds.length) {
      venueWarnings.push({
        dex, kinds,
        prev: { pools: prev.pools, reserveUsd: prev.reserveUsd, volume24hUsd: prev.volume24hUsd },
        curr: { pools: curr.pools, reserveUsd: curr.reserveUsd, volume24hUsd: curr.volume24hUsd },
        reserveChangePct: pctChange(prev.reserveUsd, curr.reserveUsd),
        volumeChangePct: pctChange(prev.volume24hUsd, curr.volume24hUsd),
      });
    }
  }
  venueWarnings.sort((a, b) => (a.reserveChangePct ?? 0) - (b.reserveChangePct ?? 0));
  return { matched, warnings, venueWarnings };
}

// ---------- Venue Q&A: "why is liquidity on DEX X falling?" ----------
// Deterministic structured answer from the two snapshots. Every figure is
// carried with the snapshot it came from; interpretation lines use
// "consistent with" language — the data shows what moved, not why actors
// moved it. No external cause is asserted.
export function venueReport(prevPools, currPools, dex, prevAt, currAt) {
  const prev = venueAggregates(prevPools).get(dex) ?? null;
  const curr = venueAggregates(currPools).get(dex) ?? null;
  if (!curr) return null;
  const prevByAddr = new Map(prevPools.map((p) => [p.address, p]));
  const decliners = currPools
    .filter((p) => p.dex === dex && prevByAddr.has(p.address))
    .map((p) => {
      const q = prevByAddr.get(p.address);
      return {
        address: p.address, name: p.name,
        prevReserveUsd: q.reserveUsd, currReserveUsd: p.reserveUsd,
        reserveChangePct: pctChange(q.reserveUsd, p.reserveUsd),
        reserveChangeUsd: p.reserveUsd - q.reserveUsd,
        prevVolume24hUsd: q.volume24hUsd, currVolume24hUsd: p.volume24hUsd,
      };
    })
    .filter((d) => d.reserveChangeUsd < 0)
    .sort((a, b) => a.reserveChangeUsd - b.reserveChangeUsd)
    .slice(0, 5);
  const matchedHere = currPools.filter((p) => p.dex === dex && prevByAddr.has(p.address)).length;

  const lines = [];
  if (prev) {
    const rCh = pctChange(prev.reserveUsd, curr.reserveUsd);
    const vCh = pctChange(prev.volume24hUsd, curr.volume24hUsd);
    lines.push(
      `Sampled reserve on ${dex} moved from $${Math.round(prev.reserveUsd).toLocaleString("en-US")} ` +
      `(${prev.pools} pools, ${prevAt}) to $${Math.round(curr.reserveUsd).toLocaleString("en-US")} ` +
      `(${curr.pools} pools, ${currAt}), a change of ${rCh == null ? "n/a" : `${(rCh * 100).toFixed(1)}%`}. ` +
      `Sampled 24h volume moved ${vCh == null ? "n/a" : `${(vCh * 100).toFixed(1)}%`} over the same interval.`);
    if (rCh != null && rCh <= -0.1 && vCh != null && vCh > -0.1) {
      lines.push("Reserve fell while trading held up — consistent with liquidity being withdrawn or migrating while activity stayed, rather than traders leaving first.");
    } else if (rCh != null && rCh <= -0.1 && vCh != null && vCh <= -0.3) {
      lines.push("Reserve and volume fell together — consistent with both liquidity and trading activity leaving the sampled pools on this venue.");
    } else if (rCh != null && rCh > -0.1) {
      lines.push("On this sample the venue's reserve did not fall materially between the two snapshots; a decline seen elsewhere may be pool-specific or outside the sampled strata.");
    }
    if (prev.zombieShare != null && curr.zombieShare != null && curr.zombieShare > prev.zombieShare + 0.02) {
      lines.push(`Zombie share on ${dex} rose from ${(prev.zombieShare * 100).toFixed(1)}% to ${(curr.zombieShare * 100).toFixed(1)}% of sampled pools — consistent with the tail of this venue going quiet, not only its large pools shrinking.`);
    }
    const anomalies = decliners.filter((d) => d.currReserveUsd < 10 && d.currVolume24hUsd > 10000);
    if (anomalies.length) {
      lines.push(`Data-quality flag: ${anomalies.length} of the largest decliners report near-zero reserve while still trading over $10k/day — consistent with a provider reserve-reporting change or pool migration as well as a genuine withdrawal. Verify onchain before treating those as liquidity exits.`);
    }
    if (decliners.length) {
      const top = decliners[0];
      lines.push(`The largest single sampled decline was ${top.name || top.address} (${(top.reserveChangePct * 100).toFixed(1)}% reserve). Concentration of the drop in a few pools vs spread across many is visible in the table below.`);
    }
  }
  lines.push("Caveat: venue pool counts are sample attribution from stratified feeds, not venue totals; a pool can enter or leave the sample between snapshots. Three snapshots show changes, not a trend, and this data cannot by itself establish why liquidity moved.");

  return {
    dex, prevAt, currAt, prev, curr, matchedPools: matchedHere,
    reserveChangePct: prev ? pctChange(prev.reserveUsd, curr.reserveUsd) : null,
    volumeChangePct: prev ? pctChange(prev.volume24hUsd, curr.volume24hUsd) : null,
    decliners, lines,
  };
}

// ---------- Zombie Risk Tier (transparent rules, not a probability) ----------
// Points from reserve, volume, activity, age. Tier is a descriptive risk
// grouping of the stratified sample. It is validated temporally: tier from
// snapshot 1 vs the defined zombie label in snapshot 2 (matched pools).
// Validating against the same snapshot's label would be circular, because
// the tier uses reserve/volume like the label does — that is stated, and
// the temporal check is the one reported.
export function riskTier(p, nowMs) {
  let points = 0;
  if (p.reserveUsd < 1000) points += 3;
  else if (p.reserveUsd < 10000) points += 2;
  else if (p.reserveUsd < 100000) points += 1;
  if (p.volume24hUsd < 100) points += 3;
  else if (p.volume24hUsd < 1000) points += 2;
  else if (p.volume24hUsd < 10000) points += 1;
  if (p.tx24h < 10) points += 2;
  else if (p.tx24h < 100) points += 1;
  const age = ageDays(p, nowMs);
  if (age != null && age > 90) points += 1;
  const tier = points >= 6 ? "high" : points >= 4 ? "elevated" : points >= 2 ? "moderate" : "low";
  return { points, tier };
}

export function tierDistribution(pools, nowMs) {
  const dist = { low: 0, moderate: 0, elevated: 0, high: 0 };
  for (const p of pools) dist[riskTier(p, nowMs).tier] += 1;
  return dist;
}

// Temporal validation: tier at t1 (flag = high, or high+elevated) vs zombie
// label at t2, matched pools only. Reports precision/recall as measured.
export function tierValidation(prevPools, currPools, prevMs) {
  const currByAddr = new Map(currPools.map((p) => [p.address, p]));
  const rows = [];
  for (const p of prevPools) {
    const q = currByAddr.get(p.address);
    if (!q) continue;
    rows.push({ tier: riskTier(p, prevMs).tier, zombieAtT2: isZombie(q), zombieAtT1: isZombie(p) });
  }
  const evaluate = (flagTiers) => {
    const tp = rows.filter((r) => flagTiers.includes(r.tier) && r.zombieAtT2).length;
    const fp = rows.filter((r) => flagTiers.includes(r.tier) && !r.zombieAtT2).length;
    const fn = rows.filter((r) => !flagTiers.includes(r.tier) && r.zombieAtT2).length;
    const tn = rows.filter((r) => !flagTiers.includes(r.tier) && !r.zombieAtT2).length;
    return {
      flagTiers, tp, fp, fn, tn,
      precision: tp + fp ? tp / (tp + fp) : null,
      recall: tp + fn ? tp / (tp + fn) : null,
    };
  };
  const byTier = {};
  for (const tier of ["low", "moderate", "elevated", "high"]) {
    const members = rows.filter((r) => r.tier === tier);
    byTier[tier] = {
      pools: members.length,
      zombieAtT2: members.filter((r) => r.zombieAtT2).length,
      zombieShareAtT2: members.length ? members.filter((r) => r.zombieAtT2).length / members.length : null,
    };
  }
  const highRows = rows.filter((r) => r.tier === "high");
  return {
    matched: rows.length,
    highAlreadyZombieAtT1: highRows.filter((r) => r.zombieAtT1).length,
    highNonZombieAtT1: highRows.filter((r) => !r.zombieAtT1).length,
    becameZombie: rows.filter((r) => !r.zombieAtT1 && r.zombieAtT2).length,
    recovered: rows.filter((r) => r.zombieAtT1 && !r.zombieAtT2).length,
    zombieAtT2: rows.filter((r) => r.zombieAtT2).length,
    byTier,
    highOnly: evaluate(["high"]),
    highOrElevated: evaluate(["high", "elevated"]),
  };
}
