// Build the static census dashboard (docs/index.html for GitHub Pages)
// from data/latest.json. All numbers come from the recorded snapshot via
// src/census.mjs — nothing is hand-typed into the page.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { summarize, zombieSensitivity, DEFINITIONS, AGE_COHORTS } from "../src/census.mjs";
import { heatmap, earlyWarnings, venueReport, tierDistribution, tierValidation, EARLY_WARNING } from "../src/features.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const snap = JSON.parse(readFileSync(join(ROOT, "data/latest.json"), "utf8"));
const nowMs = Date.parse(snap.recordedAt);
const s = summarize(snap.pools, nowMs);
const sens = zombieSensitivity(snap.pools);
// Previous snapshot (third census) for change / early-warning / tier validation.
let prevSnap = null;
try { prevSnap = JSON.parse(readFileSync(join(ROOT, "data/snapshot-2026-12-13-1053utc.json"), "utf8")); } catch {}
const prevMs = prevSnap ? Date.parse(prevSnap.recordedAt) : null;
const prevSummary = prevSnap ? summarize(prevSnap.pools, prevMs) : null;
const hm = heatmap(snap.pools, nowMs);
const ew = prevSnap ? earlyWarnings(prevSnap.pools, snap.pools) : null;
const tierDist = tierDistribution(snap.pools, nowMs);
const tierVal = prevSnap ? tierValidation(prevSnap.pools, snap.pools, prevMs) : null;
const venueReports = prevSnap
  ? [...new Set(snap.pools.map((p) => p.dex))].sort()
      .map((dex) => venueReport(prevSnap.pools, snap.pools, dex, prevSnap.recordedAt, snap.recordedAt))
      .filter(Boolean)
  : [];
const gapHours = prevSnap ? ((nowMs - prevMs) / 3600000).toFixed(1) : null;

const pct = (x, d = 1) => (x == null ? "—" : `${(x * 100).toFixed(d)}%`);
const usd = (x) => {
  if (x == null) return "—";
  if (x >= 1e9) return `$${(x / 1e9).toFixed(2)}B`;
  if (x >= 1e6) return `$${(x / 1e6).toFixed(2)}M`;
  if (x >= 1e3) return `$${(x / 1e3).toFixed(1)}k`;
  return `$${x.toFixed(0)}`;
};
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const dateLabel = new Date(snap.recordedAt).toUTCString().replace("GMT", "UTC");

function bars(rows, valueKey, labelKey, fmt) {
  const max = Math.max(...rows.map((r) => r[valueKey] ?? 0), 0.0001);
  return rows.map((r) => `
    <div class="bar-row"><span class="bar-label">${esc(r[labelKey])}</span>
    <span class="bar-track"><span class="bar-fill" style="width:${(((r[valueKey] ?? 0) / max) * 100).toFixed(1)}%"></span></span>
    <span class="bar-value">${fmt(r)}</span></div>`).join("");
}

const cohortRows = s.cohorts.map((c) => ({ ...c, z: c.zombieShare ?? 0 }));
const dexRows = s.dexes.slice(0, 12);
const topPools = snap.pools.slice(0, 10);

const oldCohort = s.cohorts.at(-1);
const insight = [
  `The median sampled pool holds just ${usd(s.medianReserveUsd)} of reserve, and ${pct(s.thin.share)} of sampled pools are thin (under $10k reserve).`,
  `Only ${pct(s.exitCapacity[1].shareAble)} of sampled pools could absorb a $1,000 sell at roughly \u22645% impact under the stated 20\u00d7 reserve model; for $10,000 it is ${pct(s.exitCapacity[2].shareAble)}.`,
  `Age is where death shows: ${pct(oldCohort.zombieShare)} of sampled pools older than 90 days are zombies, versus ${pct(s.zombie.share)} across the whole sample. The top 1% of pools hold ${pct(s.concentration.top1PctShare)} of sampled reserve (Gini ${s.concentration.giniReserve?.toFixed(2)}).`,
];

const cardText = [
  `🧟 Solana Long Tail Liquidity Census — ${dateLabel}`,
  `${pct(s.zombie.share)} of ${s.pools} sampled pools are zombies (<$1k reserve, <$100/day volume).`,
  `Median pool reserve: ${usd(s.medianReserveUsd)}; ${pct(s.thin.share)} of pools are thin (<$10k). Top 1% hold ${pct(s.concentration.top1PctShare)} of sampled reserve.`,
  `Pools able to absorb a $1k sell (~≤5% impact model): ${pct(s.exitCapacity[1].shareAble)}.`,
  `Sample: stratified CoinGecko onchain (GeckoTerminal) snapshot, not a census of all pools. Methodology + data: repo README.`,
].join("\n");

const signedPct = (x) => (x == null ? "—" : `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%`);
const heatColor = (share) => {
  if (share == null) return "background:#182118;color:var(--muted)";
  const hue = Math.round(share * 120); // red (0% able) -> green (100% able)
  return `background:hsl(${hue} 45% 22%);color:#e8f2e9`;
};
function heatTable(size) {
  const head = AGE_COHORTS.map((c) => `<th>${esc(c.label)}</th>`).join("");
  const rows = hm.map((r) => `<tr><td>${esc(r.dex)}<br><span class="note">${r.pools} pools</span></td>` +
    r.cells.map((c) => c.pools === 0
      ? `<td style="${heatColor(null)}">—</td>`
      : `<td style="${heatColor(c.shareAble[size])}" title="zombie ${pct(c.zombieShare)} · median reserve ${usd(c.medianReserveUsd)}">${pct(c.shareAble[size], 0)}<br><span class="note">n=${c.pools}${c.smallN ? " †" : ""}</span></td>`).join("") +
    "</tr>").join("");
  return `<table class="heat"><tr><th>Venue \\ age</th>${head}</tr>${rows}</table>`;
}
const featureSections = prevSnap ? `
<h2>Snapshot change — early warning</h2>
<div class="card">
<p>Fourth snapshot recorded <strong>${dateLabel}</strong> (${s.pools} pools), ${gapHours} hours after the third (${new Date(prevSnap.recordedAt).toUTCString().replace("GMT", "UTC")}, ${prevSummary.pools} pools), same strata. Zombie Index ${pct(prevSummary.zombie.share)} → <strong>${pct(s.zombie.share)}</strong>; median reserve ${usd(prevSummary.medianReserveUsd)} → ${usd(s.medianReserveUsd)}; sampled reserve ${usd(prevSummary.totalReserveUsd)} → ${usd(s.totalReserveUsd)}. <strong>Four snapshots show changes, not a trend</strong>, and sample composition churns between feeds (${ew.matched} pools matched by address).</p>
<p class="note">Early-warning thresholds, defined in advance: pool reserve fell ≥${EARLY_WARNING.reserveDropPct * 100}% from ≥$${EARLY_WARNING.reserveFloorUsd.toLocaleString("en-US")}, or 24h volume fell ≥${EARLY_WARNING.volumeDropPct * 100}% from ≥$${EARLY_WARNING.volumeFloorUsd.toLocaleString("en-US")}, or activity fell from ≥${EARLY_WARNING.dormantFromTxAtLeast} tx/24h to dormant (&lt;${EARLY_WARNING.dormantTxBelow}). Venue warnings: sampled reserve −${EARLY_WARNING.venueReserveDropPct * 100}%+ or volume −${EARLY_WARNING.venueVolumeDropPct * 100}%+.</p>
<p><strong>${ew.warnings.length} pool warnings</strong> among ${ew.matched} matched pools; <strong>${ew.venueWarnings.length} venue warnings</strong>. Reserve collapses with volume intact can also be provider reserve-reporting changes or pool migrations — flagged in the venue answers below; verify onchain before treating them as exits.</p>
<table><tr><th>Pool</th><th>Venue</th><th>Warning</th><th>Reserve</th><th>24h volume</th></tr>
${ew.warnings.slice(0, 12).map((w) => `<tr><td>${esc(w.name || w.address)}</td><td>${esc(w.dex)}</td><td>${esc(w.kinds.join(", "))}</td><td>${usd(w.prev.reserveUsd)} → ${usd(w.curr.reserveUsd)} (${signedPct(w.reserveChangePct)})</td><td>${usd(w.prev.volume24hUsd)} → ${usd(w.curr.volume24hUsd)} (${signedPct(w.volumeChangePct)})</td></tr>`).join("")}
</table>
<table style="margin-top:14px"><tr><th>Venue warning</th><th>Kind</th><th>Sampled reserve</th><th>Sampled volume</th></tr>
${ew.venueWarnings.map((w) => `<tr><td>${esc(w.dex)}</td><td>${esc(w.kinds.join(", "))}</td><td>${usd(w.prev.reserveUsd)} → ${usd(w.curr.reserveUsd)} (${signedPct(w.reserveChangePct)})</td><td>${usd(w.prev.volume24hUsd)} → ${usd(w.curr.volume24hUsd)} (${signedPct(w.volumeChangePct)})</td></tr>`).join("")}
</table></div>

<h2>Liquidity Risk Heatmap — venue × pool age × sell size</h2>
<div class="card">
<p class="note">Cell = share of that venue-age cell's pools able to absorb the selected sell at roughly ≤5% impact under the stated 20× reserve model. Hover a cell for zombie share and median reserve. † = small cell (under 5 pools) — read with care. Venues with under 10 sampled pools are grouped as "other venues".</p>
<p><button class="secondary heatBtn" data-size="100">Sell $100</button><button class="secondary heatBtn" data-size="1000">Sell $1,000</button><button class="secondary heatBtn" data-size="10000">Sell $10,000</button></p>
<div id="heat-100" class="heatWrap" hidden>${heatTable(100)}</div>
<div id="heat-1000" class="heatWrap">${heatTable(1000)}</div>
<div id="heat-10000" class="heatWrap" hidden>${heatTable(10000)}</div>
</div>

<h2>Ask the census — why is liquidity on a venue falling?</h2>
<div class="card">
<p class="note">Deterministic answer from the second and third recorded snapshots: every figure carries its source snapshot, and interpretation says "consistent with" — this data shows what moved, not why actors moved it.</p>
<p><label>Venue <select id="venueSelect">${venueReports.map((r) => `<option value="${esc(r.dex)}">${esc(r.dex)}</option>`).join("")}</select></label></p>
<div id="venueAnswer"></div>
</div>

<h2>Zombie Risk Tier — transparent rules, temporally validated</h2>
<div class="card">
<p>Points from reserve, 24h volume, activity, and age (rules in <code>src/features.mjs</code>): low 0–1, moderate 2–3, elevated 4–5, high 6+. This is a <strong>descriptive risk tier of the stratified sample, not a probability</strong> — no calibrated probability is claimed.</p>
<p>Current snapshot distribution: low ${tierDist.low} · moderate ${tierDist.moderate} · elevated ${tierDist.elevated} · <strong>high ${tierDist.high}</strong> of ${s.pools} pools.</p>
<p>Temporal validation — tier from snapshot 2 vs the defined zombie label in snapshot 3, ${tierVal.matched} matched pools: high tier precision <strong>${pct(tierVal.highOnly.precision)}</strong> (${tierVal.highOnly.tp}/${tierVal.highOnly.tp + tierVal.highOnly.fp}), recall <strong>${pct(tierVal.highOnly.recall)}</strong> (${tierVal.highOnly.tp}/${tierVal.highOnly.tp + tierVal.highOnly.fn}). Honest reading: ${tierVal.highAlreadyZombieAtT1} of the high-tier pools were already zombies at snapshot 2 and only ${tierVal.becameZombie} matched pool newly became a zombie in ${gapHours} hours, so this mostly measures <em>persistence</em> over a short gap, not early prediction. Validating against the same snapshot's label would be circular (tier and label both use reserve/volume) and is not reported.</p>
<table><tr><th>Tier at snapshot 2</th><th>Matched pools</th><th>Zombie at snapshot 3</th><th>Share</th></tr>
${["low", "moderate", "elevated", "high"].map((t) => `<tr><td>${t}</td><td>${tierVal.byTier[t].pools}</td><td>${tierVal.byTier[t].zombieAtT2}</td><td>${pct(tierVal.byTier[t].zombieShareAtT2)}</td></tr>`).join("")}
</table></div>
` : "";

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Long Tail Liquidity Census — Solana Zombie Index</title>
<meta name="description" content="How much of Solana's long-tail pool market is actually alive? A stratified CoinGecko onchain snapshot: zombie share, liquidity concentration, age cohorts, exit capacity.">
<style>
:root{--bg:#0b0f0c;--panel:#121a14;--line:#243528;--text:#e8f2e9;--muted:#9db8a4;--accent:#7ee787;--warn:#ffb86b;--bad:#ff7b72}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.55 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif}
.wrap{max-width:1020px;margin:0 auto;padding:32px 20px 64px}
h1{font-size:clamp(28px,5vw,44px);line-height:1.1;margin:8px 0}
.kicker{color:var(--accent);text-transform:uppercase;letter-spacing:.14em;font-size:12px;font-weight:700}
.sub{color:var(--muted);max-width:760px}
.hero{display:grid;grid-template-columns:1.2fr .8fr;gap:16px;margin:28px 0}
@media(max-width:760px){.hero{grid-template-columns:1fr}}
.card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:20px}
.big{font-size:clamp(52px,9vw,84px);font-weight:800;color:var(--bad);line-height:1}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px;margin:16px 0}
.stat{font-size:30px;font-weight:750}.label{color:var(--muted);font-size:13px;text-transform:uppercase;letter-spacing:.08em}
h2{margin:36px 0 12px;font-size:22px}
.bar-row{display:grid;grid-template-columns:130px 1fr 170px;gap:10px;align-items:center;margin:7px 0;font-size:14px}
@media(max-width:640px){.bar-row{grid-template-columns:96px 1fr 120px}}
.bar-track{background:#1b2a1f;border-radius:6px;height:16px;overflow:hidden}
.bar-fill{display:block;height:100%;background:var(--accent)}
.bar-value{color:var(--muted);text-align:right;font-variant-numeric:tabular-nums}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{padding:8px 10px;border-bottom:1px solid var(--line);text-align:right;font-variant-numeric:tabular-nums}
th:first-child,td:first-child{text-align:left}th{color:var(--muted);font-weight:600}
.note{color:var(--muted);font-size:14px}.warn{color:var(--warn)}
button{background:var(--accent);color:#06130a;border:0;border-radius:9px;padding:10px 16px;font-weight:700;cursor:pointer;margin-right:8px}
button.secondary{background:transparent;color:var(--accent);border:1px solid var(--accent)}
a{color:var(--accent)}code{background:#1b2a1f;padding:1px 6px;border-radius:5px}
table.heat td{text-align:center}table.heat th{text-align:center}table.heat td:first-child,table.heat th:first-child{text-align:left}
select{background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:8px 10px}
footer{margin-top:44px;color:var(--muted);font-size:13px;border-top:1px solid var(--line);padding-top:16px}
</style></head><body><div class="wrap">
<div class="kicker">Long Tail Liquidity Census · Solana</div>
<h1>How much of Solana's long tail is actually alive?</h1>
<p class="sub">A stratified snapshot of <strong>${s.pools} pools</strong> from CoinGecko onchain data (GeckoTerminal public API), recorded <strong>${dateLabel}</strong>. Not a per-token score — a measurement of the whole sampled market: zombie share, liquidity concentration, age cohorts, and how much you could actually sell.</p>

<div class="hero">
  <div class="card"><div class="label">Zombie Index — share of sampled pools</div>
    <div class="big">${pct(s.zombie.share)}</div>
    <p class="note">${s.zombie.pools} of ${s.pools} sampled pools hold under <strong>$1,000</strong> reserve <em>and</em> traded under <strong>$100</strong> in 24h. Listed, quotable, and effectively dead.</p></div>
  <div class="card"><div class="label">What the numbers mean</div>
    ${insight.map((t) => `<p>${esc(t)}</p>`).join("")}</div>
</div>

<div class="grid">
  <div class="card"><div class="label">Median pool reserve</div><div class="stat">${usd(s.medianReserveUsd)}</div><div class="note">p25 ${usd(s.p25ReserveUsd)} · p75 ${usd(s.p75ReserveUsd)}</div></div>
  <div class="card"><div class="label">Thin pools (&lt;$10k reserve)</div><div class="stat">${pct(s.thin.share)}</div><div class="note">${s.thin.pools} of ${s.pools} sampled pools</div></div>
  <div class="card"><div class="label">Dormant (&lt;10 tx / 24h)</div><div class="stat">${pct(s.dormant.share)}</div><div class="note">${s.dormant.pools} of ${s.pools} sampled pools</div></div>
  <div class="card"><div class="label">Sampled reserve / 24h volume</div><div class="stat">${usd(s.totalReserveUsd)}</div><div class="note">${usd(s.totalVolume24hUsd)} traded in 24h across the sample</div></div>
</div>

<h2>Liquidity concentration</h2>
<div class="card">
${bars([
  { label: "Top 1% pools", v: s.concentration.top1PctShare },
  { label: "Top 5% pools", v: s.concentration.top5PctShare },
  { label: "Top 10% pools", v: s.concentration.top10PctShare },
], "v", "label", (r) => `${pct(r.v)} of reserve`)}
<p class="note">Gini coefficient of pool reserve: <strong>${s.concentration.giniReserve?.toFixed(3)}</strong> (0 = perfectly equal, 1 = one pool holds everything).</p>
</div>

<h2>Exit capacity — could you actually sell?</h2>
<div class="card"><table><tr><th>Sell size</th><th>Reserve needed (20× model)</th><th>Pools able</th><th>Share</th></tr>
${s.exitCapacity.map((e) => `<tr><td>${usd(e.sizeUsd)}</td><td>${usd(e.reserveNeededUsd)}</td><td>${e.poolsAble}</td><td>${pct(e.shareAble)}</td></tr>`).join("")}
</table><p class="note">Model, stated plainly: a pool absorbs a sell of size S at roughly ≤5% price impact when its reserve is at least 20×S (constant-product approximation). It is a measuring stick, not a quote.</p></div>

<h2>Zombie share by pool age</h2>
<div class="card">
${bars(cohortRows, "z", "label", (r) => `${pct(r.z)} zombie · ${r.pools} pools`)}
<p class="note">Age = time since pool creation in the snapshot. Older cohorts in a volume-ranked sample are survivors, so read this as "of the pools still visible, how many are dead" — not a launch survival rate.</p></div>

<h2>Reserve distribution</h2>
<div class="card">${bars(s.reserveBuckets.map((b) => ({ ...b, v: b.share ?? 0 })), "v", "id", (r) => `${pct(r.share)} · ${r.pools} pools`)}</div>

<h2>By venue (top ${dexRows.length} by sampled reserve)</h2>
<div class="card"><table><tr><th>DEX</th><th>Pools</th><th>Reserve</th><th>Share</th><th>Zombie share</th></tr>
${dexRows.map((d) => `<tr><td>${esc(d.dex)}</td><td>${d.pools}</td><td>${usd(d.reserveUsd)}</td><td>${pct(d.reserveShare)}</td><td>${pct(d.zombieShare)}</td></tr>`).join("")}
</table></div>

<h2>Is the headline threshold-dependent?</h2>
<div class="card"><table><tr><th>Zombie definition</th><th>Pools</th><th>Share</th></tr>
${sens.map((r) => `<tr><td>reserve &lt; ${usd(r.reserveBelowUsd)} and 24h volume &lt; ${usd(r.volume24hBelowUsd)}</td><td>${r.pools}</td><td>${pct(r.share)}</td></tr>`).join("")}
</table><p class="note">The story does not hinge on one cutoff: even the strictest definition leaves a large dead tail, and loosening it only grows.</p></div>

${featureSections}
<h2>Share this census</h2>
<div class="card">
<p class="note">Generate a report card from this exact snapshot.</p>
<button id="pngBtn">Download report card (PNG)</button>
<button class="secondary" id="copyBtn">Copy summary text</button>
<span class="note" id="copyMsg"></span>
<canvas id="cardCanvas" width="1200" height="630" style="display:none"></canvas>
</div>

<h2>Methodology &amp; honest limits</h2>
<div class="card">
<p><strong>Sample, not census.</strong> ${esc(snap.sampling)}</p>
<p><strong>Definitions.</strong> Zombie = reserve &lt; $1,000 and 24h volume &lt; $100. Thin = reserve &lt; $10,000. Dormant = fewer than 10 transactions in 24h. Exit capacity uses the 20× reserve model above.</p>
<p><strong>Bias, stated:</strong> volume-ranked feeds over-represent active pools, so the true zombie share across <em>all</em> Solana pools is very likely <span class="warn">higher</span> than this sample shows. Per-DEX strata pull in smaller venues to partly offset that. Pools are counted, not tokens — one token can have several pools. Reserve is as reported by the provider at snapshot time.</p>
<p><strong>Provenance.</strong> Provider: ${esc(snap.provider)}. Recorded ${dateLabel} from ${snap.endpoints.length} endpoints${snap.failures.length ? ` (${snap.failures.length} failed, listed in the data file)` : ""}. Raw snapshot and re-runnable pipeline are in the repository; every number on this page is computed from that file by tested code.</p>
</div>

<footer>Data: CoinGecko onchain data via the GeckoTerminal public API. Built for the Long Tail hackathon (Analytics, Data &amp; Media track). Read-only measurement — no token is scored, ranked, or recommended here.</footer>
</div>
<script>
const cardLines = ${JSON.stringify(cardText.split("\n"))};
document.getElementById("copyBtn").onclick = async () => {
  await navigator.clipboard.writeText(cardLines.join("\\n"));
  document.getElementById("copyMsg").textContent = "Copied.";
};
document.getElementById("pngBtn").onclick = () => {
  const c = document.getElementById("cardCanvas"), x = c.getContext("2d");
  x.fillStyle = "#0b0f0c"; x.fillRect(0, 0, 1200, 630);
  x.fillStyle = "#7ee787"; x.font = "700 30px sans-serif";
  x.fillText("SOLANA LONG TAIL LIQUIDITY CENSUS", 60, 90);
  x.fillStyle = "#ff7b72"; x.font = "800 150px sans-serif";
  x.fillText(${JSON.stringify(pct(s.zombie.share))}, 56, 260);
  x.fillStyle = "#e8f2e9"; x.font = "34px sans-serif";
  const lines = [
    "of ${s.pools} sampled pools are zombies",
    "(<$1k reserve, <$100/day volume)",
    "",
    "Median pool reserve: ${usd(s.medianReserveUsd)} · Top 1% hold ${pct(s.concentration.top1PctShare)} of reserve",
    "Pools able to absorb a $1k sell: ${pct(s.exitCapacity[1].shareAble)}",
  ];
  lines.forEach((l, i) => x.fillText(l, 60, 340 + i * 48));
  x.fillStyle = "#9db8a4"; x.font = "24px sans-serif";
  x.fillText("Stratified CoinGecko onchain snapshot · ${dateLabel} · sample, not census", 60, 580);
  const a = document.createElement("a");
  a.download = "zombie-index-card.png"; a.href = c.toDataURL("image/png"); a.click();
};
document.querySelectorAll(".heatBtn").forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll(".heatWrap").forEach((w) => { w.hidden = w.id !== "heat-" + b.dataset.size; });
  };
});
const venueReports = ${JSON.stringify(Object.fromEntries(venueReports.map((r) => [r.dex, r])))};
const venueSelect = document.getElementById("venueSelect");
function renderVenue() {
  const r = venueReports[venueSelect.value];
  if (!r) return;
  const escH = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const usdH = (x) => x == null ? "—" : "$" + Math.round(x).toLocaleString("en-US");
  let h = "<p><strong>Why is liquidity on " + escH(r.dex) + " falling?</strong></p>" +
    r.lines.map((l) => "<p>" + escH(l) + "</p>").join("");
  if (r.decliners.length) {
    h += "<table><tr><th>Largest sampled reserve declines</th><th>Reserve before</th><th>Reserve after</th><th>Change</th></tr>" +
      r.decliners.map((d) => "<tr><td>" + escH(d.name || d.address) + "</td><td>" + usdH(d.prevReserveUsd) + "</td><td>" + usdH(d.currReserveUsd) + "</td><td>" + (d.reserveChangePct == null ? "—" : (d.reserveChangePct * 100).toFixed(1) + "%") + "</td></tr>").join("") +
      "</table>";
  }
  h += '<p class="note">Source: GeckoTerminal public API (CoinGecko onchain data, keyless), snapshots ' + escH(r.prevAt) + " and " + escH(r.currAt) + "; " + r.matchedPools + " pools matched by address on this venue.</p>";
  document.getElementById("venueAnswer").innerHTML = h;
}
if (venueSelect) { venueSelect.onchange = renderVenue; renderVenue(); }
</script></body></html>`;

mkdirSync(join(ROOT, "docs"), { recursive: true });
writeFileSync(join(ROOT, "docs/index.html"), html);
writeFileSync(join(ROOT, "data/summary.json"), JSON.stringify({
  recordedAt: snap.recordedAt, summary: s, sensitivity: sens, insight, cardText,
  previousSnapshot: prevSnap ? { recordedAt: prevSnap.recordedAt, summary: prevSummary } : null,
  heatmap: hm, earlyWarning: ew, tierDistribution: tierDist, tierValidation: tierVal,
  venueReports,
}, null, 1));
console.log(`Built docs/index.html — ${s.pools} pools, zombie ${pct(s.zombie.share)}, median reserve ${usd(s.medianReserveUsd)}`);
