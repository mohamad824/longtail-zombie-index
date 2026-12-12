# Draf submission Superteam — Long Tail, Analytics, Data & Media
# (BELUM di-submit; menunggu tinjauan Zul + video ≤3 menit)
# Deadline: 16 Des 2026 06:59 WIB. Listing 459 submission per 12 Des 18:55 WIB.

## Title
Long Tail Liquidity Census — Solana Zombie Index

## Pitch (one line)
How much of Solana's long tail is actually alive? A stratified CoinGecko
onchain snapshot of 652 pools measuring zombie share, liquidity
concentration, age cohorts, and real exit capacity.

## Live app
https://mohamad824.github.io/longtail-zombie-index/

## Repo
https://github.com/mohamad824/longtail-zombie-index

## Video
(BELUM DIBUAT — ≤3 menit, publik: masalah → census → kartu laporan → metodologi jujur)

## Description (draft)
Everyone quotes Solana's millions of tokens. Almost nobody measures how many
of its pools are actually alive. The Long Tail Liquidity Census does: a
stratified snapshot of 652 Solana pools from CoinGecko onchain data
(GeckoTerminal public API — global top-200 by volume, newest pools, and
per-DEX strata across 18 venues), recorded 12 Dec 2026 with full provenance
and a re-runnable pipeline.

Findings: the Zombie Index is 7.4% (48/652 pools under $1k reserve and
<$100/day volume) — but the deeper story is thinness and exit. The median
sampled pool holds $1,696 of reserve; 70.7% are thin (<$10k); only 25.5%
could absorb a $1,000 sell at roughly ≤5% impact under a stated 20× reserve
model. Death concentrates with age: 22.5% of sampled pools older than 90
days are zombies. Liquidity is extremely concentrated: the top 1% of pools
hold 38.3% of sampled reserve (Gini 0.934).

The dashboard presents concentration, exit capacity at $100/$1k/$10k, zombie
share by age cohort, reserve distribution, venue breakdown, and a threshold
sensitivity table so the headline never depends on one cutoff. A report-card
generator exports a shareable PNG and sourced summary text from the exact
snapshot.

Honest limits, stated on the page: this is a stratified sample, not a census
of all Solana pools; volume-ranked feeds over-represent active pools, so the
true zombie share is very likely higher. Definitions are operational and
published; every number is computed from the recorded snapshot by tested
code (8 unit tests). Read-only measurement — no token is scored or
recommended. This is a separate project from my AI Agents track entry: that
agent judges one token; this census measures the whole sampled market.

## Team members' X handles
@MZ255o2

## Checklist sebelum submit
- [ ] Video ≤3 menit publik (YouTube), link dimasukkan
- [ ] Zul meninjau dashboard + draf ini
- [ ] Submit formulir + verifikasi baca-ulang (sebelum 16 Des 06:59 WIB)
