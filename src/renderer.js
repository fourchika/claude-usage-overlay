'use strict';

/* Renderer: paints live Claude usage (session + weekly meters) into the glass
   card. Data arrives from main via window.overlay; countdowns tick locally. */

const el = (id) => document.getElementById(id);

const dom = {
  card: el('card'),
  close: el('close'),
  plan: el('plan'),
  status: el('status'),
  hint: el('hint'),
  toast: el('toast'),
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

function setStatus(kind) {
  dom.status.classList.remove('idle', 'warn', 'err');
  if (kind) dom.status.classList.add(kind);
}

function setStatusTip(text) {
  dom.status.title = text || '';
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
  window.overlay.quit();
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
setInterval(tickCountdowns, 1000);

window.overlay.getUsage().then((snap) => {
  if (snap) render(snap);
});
