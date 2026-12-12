// Record a Liquidity Census snapshot from the GeckoTerminal public API
// (CoinGecko's onchain data service, keyless mirror). No API key is used or
// stored. Re-runnable: `npm run snapshot` writes data/snapshot-<date>.json
// plus data/latest.json with full provenance (provider, endpoints, time).
//
// Sampling design (stated on the dashboard — this is a sample, not a census
// of every Solana pool):
//   - global top pools by 24h volume, pages 1-10 (200 pools, keyless cap)
//   - newest pools, pages 1-3 (60 pools)
//   - per-DEX top pools by 24h volume for major venues (pages 1-2) and
//     smaller venues (page 1), so the long tail across venues is represented
// Pools are deduplicated by address; each record keeps the strata it came from.

import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = "https://api.geckoterminal.com/api/v2";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PACE_MS = 4000; // keyless limit is tight on shared egress; pace + backoff

const MAJOR_DEXES = ["raydium", "orca", "pumpswap", "meteora", "meteora-dlmm-pro", "raydium-clmm", "pump-fun", "meteora-damm-v2"];
const MINOR_DEXES = ["fluxbeam", "dexlab", "boop-fun", "saros-amm", "meteora-dbc", "raydium-launchlab", "moonshot", "letsbonk-fun", "bags-fm", "heaven"];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchPage(path, attempt = 0) {
  const res = await fetch(`${BASE}${path}`, { headers: { accept: "application/json" } });
  if (res.status === 429 && attempt < 4) {
    const wait = 20000 * (attempt + 1);
    console.warn(`429 on ${path}; backing off ${wait / 1000}s (attempt ${attempt + 1}/4)`);
    await sleep(wait);
    return fetchPage(path, attempt + 1);
  }
  if (!res.ok) throw new Error(`GET ${path} -> HTTP ${res.status}`);
  const body = await res.json();
  return body.data ?? [];
}

function normalize(raw, dex, stratum) {
  const a = raw.attributes ?? {};
  const tx = a.transactions?.h24 ?? {};
  return {
    address: a.address,
    name: a.name ?? "",
    dex: raw.relationships?.dex?.data?.id ?? dex ?? "unknown",
    reserveUsd: Number(a.reserve_in_usd ?? 0),
    volume24hUsd: Number(a.volume_usd?.h24 ?? 0),
    tx24h: (tx.buys ?? 0) + (tx.sells ?? 0),
    createdAt: a.pool_created_at ?? null,
    fdvUsd: a.fdv_usd == null ? null : Number(a.fdv_usd),
    strata: [stratum],
  };
}

async function main() {
  const startedAt = new Date().toISOString();
  const byAddress = new Map();
  const endpoints = [];
  const failures = [];

  async function collect(path, dex, stratum) {
    endpoints.push(`GET ${path}`);
    try {
      const rows = await fetchPage(path);
      for (const raw of rows) {
        const rec = normalize(raw, dex, stratum);
        if (!rec.address) continue;
        const prev = byAddress.get(rec.address);
        if (prev) {
          if (!prev.strata.includes(stratum)) prev.strata.push(stratum);
        } else {
          byAddress.set(rec.address, rec);
        }
      }
      console.log(`${path}: ${rows.length} pools, unique so far ${byAddress.size}`);
    } catch (err) {
      failures.push({ endpoint: path, error: String(err.message ?? err) });
      console.warn(`FAILED ${path}: ${err.message}`);
    }
    await sleep(PACE_MS);
  }

  for (let p = 1; p <= 10; p++) await collect(`/networks/solana/pools?page=${p}`, null, "global-top-volume");
  for (let p = 1; p <= 3; p++) await collect(`/networks/solana/new_pools?page=${p}`, null, "newest");
  for (const dex of MAJOR_DEXES) {
    for (let p = 1; p <= 2; p++) await collect(`/networks/solana/dexes/${dex}/pools?page=${p}`, dex, `dex:${dex}`);
  }
  for (const dex of MINOR_DEXES) {
    await collect(`/networks/solana/dexes/${dex}/pools?page=1`, dex, `dex:${dex}`);
  }

  const pools = [...byAddress.values()].sort((a, b) => b.reserveUsd - a.reserveUsd);
  const snapshot = {
    recordedAt: new Date().toISOString(),
    startedAt,
    provider: "GeckoTerminal public API (CoinGecko onchain data, keyless)",
    network: "solana",
    endpoints,
    failures,
    sampling:
      "Stratified sample, NOT a census of all Solana pools: global top-200 by 24h volume + 60 newest + per-DEX top pools by 24h volume (major venues 40 each, smaller venues 20 each), deduplicated by pool address. Keyless pagination caps each feed at 10 pages.",
    pools,
  };

  mkdirSync(join(ROOT, "data"), { recursive: true });
  const stamp = snapshot.recordedAt.slice(0, 10);
  writeFileSync(join(ROOT, "data", `snapshot-${stamp}.json`), JSON.stringify(snapshot, null, 1));
  writeFileSync(join(ROOT, "data", "latest.json"), JSON.stringify(snapshot, null, 1));
  console.log(`\nRecorded ${pools.length} unique pools, ${failures.length} failed endpoints.`);
}

main().catch((err) => { console.error(err); process.exit(1); });
