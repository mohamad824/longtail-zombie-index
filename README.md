# Long Tail Liquidity Census — Solana Zombie Index

**Live dashboard:** https://mohamad824.github.io/longtail-zombie-index/

How much of Solana's long-tail pool market is actually alive? This project
measures the sampled market as a whole — zombie share, liquidity
concentration, age cohorts, venue breakdown, and exit capacity — from a
stratified snapshot of CoinGecko onchain data. It does not score, rank, or
recommend any individual token.

![Dashboard](screenshots/dashboard-hero.png)
![Charts](screenshots/dashboard-charts.png)

## Headline findings (snapshot 1: 12 Dec 2026, 12:03 UTC, 652 pools)

A second snapshot with identical strata was recorded 13 Dec 2026, 00:00 UTC
(657 pools, 11.9 hours later): Zombie Index **8.4%** (55/657), median
reserve **$1,626**, exit capacity at $1,000 **24.8%**, sampled reserve
$146.01M. The findings below
are snapshot 1 as originally published (and as used in the demo video).
Two snapshots show a change, not a trend, and sample composition churns
between feeds (384 pools matched by address).

A third snapshot with identical strata was recorded 13 Dec 2026, 10:53 UTC
(661 pools, 10.9 hours after snapshot 2, 0 failed endpoints): Zombie Index
**7.7%** (51/661), median reserve **$1,680**, exit capacity at $1,000
**24.4%** ($100: 43.1%, $10,000: 12.3%), sampled reserve $146.99M, sampled
24h volume $718.58M. Early warnings snapshot 2 → 3: **44 pool warnings**
among 431 matched pools (29 volume-collapse, 16 reserve-collapse; a pool can
carry both) and **0 venue warnings**, versus 32 pool + 7 venue warnings
snapshot 1 → 2. Tier validation snapshot 2 → 3: high-tier precision 57.7%
(41/71), recall 100% (41/41), with 0 newly zombie matched pools — again
mostly persistence. The dashboard headline then showed snapshot 3. Three
snapshots show changes, not a trend.

A fourth snapshot with identical strata was recorded 14 Dec 2026, 23:02 UTC
(649 pools, 36.2 hours after snapshot 3, 0 failed endpoints): Zombie Index
**7.6%** (49/649), median reserve **$1,827**, exit capacity at $1,000
**28.4%** ($100: 48.1%, $10,000: 12.6%), sampled reserve $152.20M, sampled
24h volume $675.08M. Early warnings snapshot 3 → 4: **16 pool warnings**
among 209 matched pools and **3 venue warnings**, versus 44 pool + 0 venue
warnings snapshot 2 → 3. Tier validation snapshot 3 → 4: high-tier precision
69.0% (40/58), recall 100% (40/40), with 1 newly zombie matched pool — again
mostly persistence (39 of 40 were already zombies at snapshot 3). The
dashboard headline now shows snapshot 4. Four snapshots show changes, not a
trend.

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
npm test            # 13 unit tests for definitions/aggregation
npm run snapshot    # record a fresh snapshot into data/ (paced, ~4 min keyless)
npm run build       # regenerate docs/index.html + data/summary.json
```

No dependencies, no API key. Node ≥ 20. `.env.example` documents that no key
is required.

## Liquidity Risk Heatmap, Early Warning, venue Q&A, Zombie Risk Tier

Added 13 Dec 2026 on top of the two snapshots (`src/features.mjs`, tested):

- **Liquidity Risk Heatmap** — venue × pool-age cohort × sell size
  ($100/$1k/$10k): each cell is the share of that cell's pools able to
  absorb the sell under the stated 20× reserve model, with zombie share and
  median reserve on hover. Cells under 5 pools are flagged †; venues under
  10 sampled pools are grouped as "other venues". Reading it: launchpad
  venues' young cohorts (pump-fun <1d, meteora-dbc, raydium-launchlab) sit
  at 0% able to absorb $1k, mature venues' 90d+ cohorts (orca, raydium,
  meteora) at 83–92%, and the dead tail concentrates in old small venues
  (dexlab 90d+ 89% zombie, saros-amm 80%, fluxbeam 60%).
- **Early Warning** — thresholds defined in advance: pool reserve −50%+
  from ≥$1k, 24h volume −70%+ from ≥$1k, or activity from ≥100 tx/24h to
  dormant (<10); venue sampled reserve −30%+ or volume −50%+. Between the
  two snapshots: **32 pool warnings** among 384 matched pools (15
  reserve-collapse, 18 volume-collapse, 0 went-dormant, 0 newly zombie)
  and **7 venue warnings**, led by pumpswap sampled reserve −66.8% with
  volume only −11.0% and meteora reserve −38.8% / volume −50.8%.
  Reserve collapses with volume intact can be provider reserve-reporting
  changes or pool migrations, not only withdrawals — the dashboard flags
  near-zero-reserve/high-volume decliners as a data-quality check.
- **Venue Q&A** — pick a venue, get a deterministic structured answer to
  "why is liquidity falling here?" from the two snapshots: sampled
  reserve/volume/pool counts with both timestamps, largest decliners, and
  "consistent with" interpretation. No external cause is asserted; this
  data shows what moved, not why actors moved it.
- **Zombie Risk Tier** — transparent points from reserve/volume/activity/
  age (low/moderate/elevated/high), a descriptive tier of the stratified
  sample, **not a probability**. Snapshot-2 distribution: low 148,
  moderate 335, elevated 56, high 118. Temporal validation (tier at
  snapshot 1 vs zombie label at snapshot 2, 384 matched pools): high-tier
  precision **66.7%** (42/63), recall **100%** (42/42) — with the honest
  caveat that 41 of those 63 were already zombies at snapshot 1 and only
  1 matched pool newly became a zombie in 11.9 hours, so this mostly
  measures persistence over a short gap, not early prediction. Same-
  snapshot validation would be circular and is not reported.

## Report card generator

The dashboard generates a shareable report card from the exact snapshot:
**Download report card (PNG)** renders a 1200×630 card in the browser, and
**Copy summary text** copies a sourced summary with methodology caveats.

## Layout

- `scripts/snapshot.mjs` — re-runnable snapshot pipeline with provenance
- `src/census.mjs` — pure aggregation: definitions, cohorts, concentration,
  exit capacity, sensitivity
- `src/features.mjs` — heatmap, early warning, venue Q&A, zombie risk tier
  + temporal validation
- `scripts/build-site.mjs` — static dashboard generator (GitHub Pages)
- `data/` — recorded snapshots + computed summary
- `test/` — unit tests

Data: CoinGecko onchain data via the GeckoTerminal public API. Built for the
Long Tail hackathon, Analytics, Data & Media track.
