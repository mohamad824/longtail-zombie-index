# Long Tail Liquidity Census — Solana Zombie Index

**Live dashboard:** https://mohamad824.github.io/longtail-zombie-index/

How much of Solana's long-tail pool market is actually alive? This project
measures the sampled market as a whole — zombie share, liquidity
concentration, age cohorts, venue breakdown, and exit capacity — from a
stratified snapshot of CoinGecko onchain data. It does not score, rank, or
recommend any individual token.

![Dashboard](screenshots/dashboard-hero.png)
![Charts](screenshots/dashboard-charts.png)

## Headline findings (snapshot 12 Dec 2026, 12:03 UTC, 652 pools)

- **Zombie Index: 7.4%** — 48 of 652 sampled pools hold under $1,000 reserve
  *and* traded under $100 in 24h.
- **The median sampled pool holds $1,696 of reserve** (p25 $129, p75 $21,482);
  **70.7%** of sampled pools are thin (under $10k reserve).
- **Exit is the story:** only **25.5%** of sampled pools could absorb a $1,000
  sell at roughly ≤5% impact under the stated 20× reserve model; for $10,000
  it is 12.1%. A $100 sell fits in 45.6%.
- **Age is where death shows:** **22.5%** of sampled pools older than 90 days
  are zombies, versus 1.4% of pools under a day old and 7.4% overall.
- **Concentration:** the top 1% of sampled pools hold **38.3%** of sampled
  reserve, the top 10% hold 93.8% (Gini 0.934). Sampled reserve totals
  $170.98M against $966.29M of 24h volume.
- The headline is not threshold magic: zombie share is 6.0% under a stricter
  definition (<$500 / <$50) and 17.6% under a looser one (<$10k / <$1k).

## Definitions (operational, stated everywhere the numbers appear)

| Term | Definition |
|---|---|
| Zombie | reserve < $1,000 **and** 24h volume < $100 |
| Thin | reserve < $10,000 |
| Dormant | fewer than 10 transactions in 24h |
| Exit capacity | pool can absorb sell size S at ~≤5% impact when reserve ≥ 20×S (constant-product approximation — a measuring stick, not a quote) |

## Methodology & honest limits

**Sample, not census.** The snapshot is a stratified sample recorded from the
GeckoTerminal public API (CoinGecko's onchain data service, keyless):
global top-200 pools by 24h volume + 60 newest pools + per-DEX top pools by
24h volume (8 major venues × 40, 10 smaller venues × 20), deduplicated by
pool address into 652 unique pools across 39 endpoints, 0 failures. Keyless
pagination caps each feed at 10 pages.

**Bias, stated:** volume-ranked feeds over-represent active pools, so the
true zombie share across *all* Solana pools is very likely **higher** than
this sample shows. Per-DEX strata pull in smaller venues to partly offset
that. Pools are counted, not tokens — one token can have several pools, and
venue pool counts reflect sample attribution, not venue totals. Older age
cohorts in a volume-ranked sample are survivors: read cohort zombie share as
"of the pools still visible, how many are dead", not a launch survival rate.
Reserve and volume are as reported by the provider at snapshot time.

Every number on the dashboard is computed from `data/latest.json` by the
tested code in `src/census.mjs` — nothing is hand-typed.

## How CoinGecko API is used

CoinGecko onchain data is the core and only market data source, accessed
through its GeckoTerminal public API mirror (keyless, so the public demo and
pipeline need no key and none is stored anywhere in this repo):

- `GET /networks/solana/pools` — global pools ranked by 24h volume
- `GET /networks/solana/new_pools` — newest pools
- `GET /networks/solana/dexes/{dex}/pools` — per-venue pools for 18 DEXes

Fields used per pool: reserve (USD), 24h volume, 24h transactions, pool
creation time, FDV, venue. The same endpoints exist on the CoinGecko API
proper (`/onchain/networks/solana/pools`, …) for keyed use.

## How Solana is used

Everything measured is Solana onchain market structure: liquidity pools
across 18 Solana DEXes (Raydium, Orca, PumpSwap, Meteora, pump.fun, …),
their reserves, trading activity, and age. The project is read-only — no
wallet, no signing, no trading.

## Run it

```bash
npm test            # 8 unit tests for definitions/aggregation
npm run snapshot    # record a fresh snapshot into data/ (paced, ~4 min keyless)
npm run build       # regenerate docs/index.html + data/summary.json
```

No dependencies, no API key. Node ≥ 20. `.env.example` documents that no key
is required.

## Report card generator

The dashboard generates a shareable report card from the exact snapshot:
**Download report card (PNG)** renders a 1200×630 card in the browser, and
**Copy summary text** copies a sourced summary with methodology caveats.

## Layout

- `scripts/snapshot.mjs` — re-runnable snapshot pipeline with provenance
- `src/census.mjs` — pure aggregation: definitions, cohorts, concentration,
  exit capacity, sensitivity
- `scripts/build-site.mjs` — static dashboard generator (GitHub Pages)
- `data/` — recorded snapshots + computed summary
- `test/` — unit tests

Data: CoinGecko onchain data via the GeckoTerminal public API. Built for the
Long Tail hackathon, Analytics, Data & Media track.
