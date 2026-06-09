'use strict';

/* Renderer: paints live Claude usage (meters + pace + sparkline) into the
   glass card. Data arrives from main via window.overlay; countdowns tick
   locally. Also drives the compact pill view. */

const el = (id) => document.getElementById(id);

const dom = {
  card: el('card'),
  close: el('close'),
  collapse: el('collapse'),
  plan: el('plan'),
  status: el('status'),
  hint: el('hint'),
  toast: el('toast'),
  pace: el('sessionPace'),
  spark: el('spark'),
  sparkWrap: el('sparkWrap'),
  cSession: el('cSession'),
  cWeekly: el('cWeekly'),
  cStatus: el('cStatus'),
  metrics: {
    session: { box: el('m-session'), val: el('sessionVal'), fill: el('sessionFill'), sub: el('sessionReset') },
    weekly: { box: el('m-weekly'), val: el('weeklyVal'), fill: el('weeklyFill'), sub: el('weeklyReset') },
    opus: { box: el('m-opus'), val: el('opusVal'), fill: el('opusFill'), sub: el('opusReset') },
    extra: { box: el('m-extra'), val: el('extraVal'), fill: el('extraFill'), sub: el('extraReset') },
  },
};

// resets[key] = epoch ms (or null); the 1s ticker rewrites the sub-labels.
const resets = { session: null, weekly: null, opus: null };
let lastError = null;
let lastSpark = null;

// ---- helpers ---------------------------------------------------------------

function colorFor(util) {
  if (util >= 85) return ['#ff6b62', '#ff453a', 'rgba(255,69,58,0.55)'];
  if (util >= 60) return ['#ffd34d', '#ff9f0a', 'rgba(255,159,10,0.5)'];
  return ['#41e0a3', '#30d158', 'rgba(48,209,88,0.5)'];
}

function untilText(ms, prefix) {
  if (ms == null) return '—';
  let t = Math.max(0, ms - Date.now());
  const d = Math.floor(t / 86400000);
  t -= d * 86400000;
  const h = Math.floor(t / 3600000);
  t -= h * 3600000;
  const m = Math.floor(t / 60000);
  let s;
  if (d > 0) s = `${d}d ${h}h`;
  else if (h > 0) s = `${h}h ${m}m`;
  else if (m > 0) s = `${m}m`;
  else s = `${Math.floor((ms - Date.now()) / 1000)}s`;
  return `${prefix} ${s}`;
}

function clockText(ms) {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function paintMeter(m, data, key) {
  if (!data) {
    m.box.classList.add('hidden');
    if (key) resets[key] = null;
    return;
  }
  m.box.classList.remove('hidden');
  const util = Math.round(data.util);
  m.val.textContent = util + '%';
  const [c0, c1] = colorFor(util);
  m.fill.style.width = Math.min(100, Math.max(2, util)) + '%';
  m.fill.style.background =
    `linear-gradient(180deg, rgba(255,255,255,0.42), rgba(255,255,255,0) 52%),` +
    `linear-gradient(90deg, ${c0}, ${c1})`;
  if (key) resets[key] = data.resetsAt ?? null;
}

function paintPace(pace) {
  if (!pace) {
    dom.pace.textContent = '';
    dom.pace.classList.remove('hot');
    return;
  }
  if (pace.etaMs && pace.hitsBeforeReset) {
    dom.pace.textContent = `≈ limit ${clockText(pace.etaMs)}`;
    dom.pace.classList.add('hot');
  } else if (pace.ratePerHour >= 0.5) {
    const r = pace.ratePerHour;
    dom.pace.textContent = `+${r >= 10 ? Math.round(r) : r.toFixed(1)}%/h · safe`;
    dom.pace.classList.remove('hot');
  } else {
    dom.pace.textContent = 'idle';
    dom.pace.classList.remove('hot');
  }
}

function paintCompact(snap) {
  const set = (node, m) => {
    if (!m) {
      node.textContent = '—';
      node.style.color = '';
      return;
    }
    const util = Math.round(m.util);
    node.textContent = util + '%';
    node.style.color = colorFor(util)[0];
  };
  set(dom.cSession, snap.session);
  set(dom.cWeekly, snap.weekly);
}

// ---- sparkline ---------------------------------------------------------------

function drawSpark(series) {
  lastSpark = series;
  const c = dom.spark;
  if (!c || !series || series.length < 2) return;

  const dpr = window.devicePixelRatio || 1;
  const w = c.clientWidth || 1;
  const h = c.clientHeight || 1;
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const t1 = Date.now();
  const t0 = t1 - 5 * 3600 * 1000;
  const X = (t) => ((t - t0) / (t1 - t0)) * w;
  const Y = (s) => h - 2 - (Math.min(100, Math.max(0, s)) / 100) * (h - 5);

  const cur = series[series.length - 1][1];
  const [c0] = colorFor(cur);

  // area fill under the line
  ctx.beginPath();
  ctx.moveTo(X(series[0][0]), h);
  for (const [t, s] of series) ctx.lineTo(X(t), Y(s));
  ctx.lineTo(X(series[series.length - 1][0]), h);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(255,255,255,0.20)');
  grad.addColorStop(1, 'rgba(255,255,255,0.02)');
  ctx.fillStyle = grad;
  ctx.fill();

  // the line itself
  ctx.beginPath();
  for (let i = 0; i < series.length; i++) {
    const [t, s] = series[i];
    if (i === 0) ctx.moveTo(X(t), Y(s));
    else ctx.lineTo(X(t), Y(s));
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.4;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // glowing tip at "now"
  const tip = series[series.length - 1];
  ctx.beginPath();
  ctx.arc(X(tip[0]), Y(tip[1]), 2, 0, Math.PI * 2);
  ctx.fillStyle = c0;
  ctx.shadowColor = c0;
  ctx.shadowBlur = 5;
  ctx.fill();
  ctx.shadowBlur = 0;
}

// ---- status / chrome ---------------------------------------------------------

function setStatus(kind) {
  for (const node of [dom.status, dom.cStatus]) {
    node.classList.remove('idle', 'warn', 'err');
    if (kind) node.classList.add(kind);
  }
}

function setStatusTip(text) {
  dom.status.title = text || '';
  dom.cStatus.title = text || '';
}

function showHint(msg) {
  if (!msg) {
    dom.hint.classList.add('hidden');
    return;
  }
  dom.hint.textContent = msg;
  dom.hint.classList.remove('hidden');
}

let toastTimer = null;
function showToast(text) {
  dom.toast.textContent = text;
  dom.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => dom.toast.classList.remove('show'), 1300);
}

// ---- render ----------------------------------------------------------------

function render(snap) {
  if (!snap) return;

  if (snap.error) {
    lastError = snap;
    if (snap.error === 'auth') {
      // needs action and there's no data — show one small muted line
      setStatus('err');
      setStatusTip('Sign in to Claude Code');
      showHint(snap.message || 'Open Claude Code to sign in');
    } else {
      // transient: keep the last good numbers, just amber the dot + tooltip
      setStatus('warn');
      const tips = {
        network: 'Offline — reconnecting',
        rate: 'Refresh paused — usage API busy',
        http: snap.message || 'API hiccup — retrying',
        parse: 'Unexpected response — retrying',
      };
      setStatusTip(tips[snap.error] || 'Reconnecting');
      showHint(null);
    }
    return;
  }

  lastError = null;
  setStatus('');
  setStatusTip('Live · refreshes every 60s');
  showHint(null);

  dom.plan.textContent = snap.plan || '';

  paintMeter(dom.metrics.session, snap.session, 'session');
  paintMeter(dom.metrics.weekly, snap.weekly, 'weekly');
  paintMeter(dom.metrics.opus, snap.opus, 'opus');
  paintMeter(dom.metrics.extra, snap.extra, null);
  if (snap.extra) dom.metrics.extra.sub.textContent = 'pay-as-you-go';

  paintPace(snap.pace);
  paintCompact(snap);
  if (snap.spark) drawSpark(snap.spark);

  tickCountdowns();
}

function tickCountdowns() {
  dom.metrics.session.sub.textContent = untilText(resets.session, 'resets in');
  dom.metrics.weekly.sub.textContent = untilText(resets.weekly, 'resets in');
  if (!dom.metrics.opus.box.classList.contains('hidden')) {
    dom.metrics.opus.sub.textContent = untilText(resets.opus, 'resets in');
  }
}

// ---- wiring ----------------------------------------------------------------

dom.close.addEventListener('click', (e) => {
  e.preventDefault();
  window.overlay.hide();
});

dom.collapse.addEventListener('click', (e) => {
  e.preventDefault();
  window.overlay.toggleCompact();
});

window.addEventListener('keydown', (e) => {
  const step = e.shiftKey ? 10 : 1;
  let dx = 0;
  let dy = 0;
  if (e.key === 'ArrowLeft') dx = -step;
  else if (e.key === 'ArrowRight') dx = step;
  else if (e.key === 'ArrowUp') dy = -step;
  else if (e.key === 'ArrowDown') dy = step;
  else if (e.key.toLowerCase() === 'g' && (e.ctrlKey || e.metaKey)) {
    window.overlay.cycleGlass();
    return;
  } else return;
  e.preventDefault();
  window.overlay.nudge(dx, dy);
});

window.overlay.onUsage(render);
window.overlay.onGlassMode((info) => {
  if (!info) return;
  document.body.classList.toggle('solid', !!info.solid);
  if (!info.silent) showToast('Glass: ' + info.label);
});
window.overlay.onViewMode((info) => {
  if (!info) return;
  document.body.classList.toggle('compact', !!info.compact);
  // canvas size changes with the layout; repaint once the resize settles
  if (!info.compact && lastSpark) setTimeout(() => drawSpark(lastSpark), 120);
});
setInterval(tickCountdowns, 1000);

window.overlay.getUsage().then((snap) => {
  if (snap) render(snap);
});
