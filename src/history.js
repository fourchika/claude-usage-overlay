'use strict';

/**
 * history.js
 * -------------------------------------------------------------
 * Rolling local log of usage snapshots (~/.usage-overlay-history.json).
 * Powers the 5-hour sparkline and the burn-rate pace projection.
 * Nothing ever leaves the machine.
 *
 * Point shape: { t: epochMs, s: sessionUtil, w: weeklyUtil|null, o: opusUtil|null }
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const HISTORY_PATH = path.join(os.homedir(), '.usage-overlay-history.json');
const WEEK_MS = 7 * 24 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;
const COARSE_MS = 5 * 60 * 1000; // resolution kept for points older than a day
const SPARK_WINDOW_MS = 5 * 3600 * 1000;

let points = load();

function load() {
  try {
    const d = JSON.parse(fs.readFileSync(HISTORY_PATH, 'utf8'));
    return Array.isArray(d.points) ? d.points : [];
  } catch {
    return [];
  }
}

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.writeFileSync(HISTORY_PATH, JSON.stringify({ points }));
    } catch {
      /* never let a write failure crash the poll loop */
    }
  }, 1500);
}

/** Drop points older than 7 days; thin >1-day-old points to 5-min spacing. */
function prune() {
  const now = Date.now();
  const out = [];
  let lastOldT = 0;
  for (const p of points) {
    if (now - p.t > WEEK_MS) continue;
    if (now - p.t > DAY_MS) {
      if (p.t - lastOldT < COARSE_MS) continue;
      lastOldT = p.t;
    }
    out.push(p);
  }
  points = out;
}

function append(snap) {
  if (!snap || !snap.ok || !snap.session) return;
  points.push({
    t: snap.fetchedAt || Date.now(),
    s: snap.session.util,
    w: snap.weekly ? snap.weekly.util : null,
    o: snap.opus ? snap.opus.util : null,
  });
  prune();
  save();
}

/** Session points in the last 5h, decimated to ≤ max — feeds the sparkline. */
function sparkSeries(max = 160) {
  const cutoff = Date.now() - SPARK_WINDOW_MS;
  const recent = points.filter((p) => p.t >= cutoff && typeof p.s === 'number');
  if (recent.length <= max) return recent.map((p) => [p.t, p.s]);
  const step = recent.length / max;
  const out = [];
  for (let i = 0; i < max; i++) out.push(recent[Math.floor(i * step)]);
  const last = recent[recent.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out.map((p) => [p.t, p.s]);
}

/**
 * Burn-rate projection for the 5-hour session meter.
 * Uses the current session segment (points after the last visible reset, i.e.
 * after any drop in utilization) and fits a first→last slope.
 *
 * Returns null when there isn't enough signal yet, otherwise:
 *   { ratePerHour, etaMs|null, hitsBeforeReset }
 */
function pace(resetsAt) {
  const cutoff = Date.now() - SPARK_WINDOW_MS;
  const recent = points.filter((p) => p.t >= cutoff && typeof p.s === 'number');
  if (recent.length < 3) return null;

  // walk back to the start of the current (non-decreasing) segment;
  // tolerate 1pt of jitter so integer rounding doesn't split a session
  let start = recent.length - 1;
  while (start > 0 && recent[start - 1].s <= recent[start].s + 1) start--;
  const seg = recent.slice(start);
  if (seg.length < 3) return null;

  const first = seg[0];
  const last = seg[seg.length - 1];
  const spanMs = last.t - first.t;
  if (spanMs < 10 * 60 * 1000) return null; // need ≥10 min of signal

  const ratePerHour = ((last.s - first.s) / spanMs) * 3600000;
  if (ratePerHour < 0.5) {
    return { ratePerHour: Math.max(0, ratePerHour), etaMs: null, hitsBeforeReset: false };
  }

  const etaMs = Date.now() + ((100 - last.s) / ratePerHour) * 3600000;
  const hitsBeforeReset = resetsAt != null && etaMs < resetsAt;
  return { ratePerHour, etaMs, hitsBeforeReset };
}

module.exports = { append, sparkSeries, pace };
