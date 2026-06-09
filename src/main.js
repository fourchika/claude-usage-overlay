'use strict';

const {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  globalShortcut,
  Tray,
  Menu,
  Notification,
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { getUsage } = require('./account');
const history = require('./history');

// own config file so the v2 copy can run side by side with the original
const CONFIG_PATH = path.join(os.homedir(), '.usage-overlay-pro.json');
const DEFAULT_CONFIG = {
  x: null,
  y: null,
  glassMode: 'liquid', // liquid | acrylic | mica | acrylicSolid  (cycle with Ctrl+Shift+G)
  compact: false, // tiny pill view (Ctrl+Shift+C / tray / chevron)
  notifications: true, // 80% / 95% / session-reset alerts
  hideHintShown: false, // one-time "still in tray" balloon
};

// Glass presets. Transparent modes let CSS own the shape → perfectly round
// corners + an outer glow halo. Solid modes use the Win11 backdrop material
// (real desktop blur) but the window stays rectangular under DWM rounding.
const GLASS = {
  liquid: { label: 'Liquid glass', transparent: true, material: 'none', shadow: false },
  acrylic: { label: 'Acrylic frost', transparent: true, material: 'acrylic', shadow: false },
  mica: { label: 'Mica', transparent: false, material: 'mica', shadow: true },
  acrylicSolid: { label: 'Acrylic (solid)', transparent: false, material: 'acrylic', shadow: true },
};
const GLASS_ORDER = ['liquid', 'acrylic', 'mica', 'acrylicSolid'];

const MARGIN = 16; // transparent halo around the card for the outer glow
const CARD_W = 300;
const WIN_W = CARD_W + MARGIN * 2;
const HEADER_BLOCK = 60; // header + paddings
const ROW_H = 50; // per metric row
const ROW_GAP = 10;
const SPARK_BLOCK = 36; // 5-hour sparkline strip
const COMPACT_CARD_W = 230;
const COMPACT_CARD_H = 44;
const REFRESH_MS = 60000;

const ICON_PATH = path.join(
  __dirname,
  '..',
  'assets',
  process.platform === 'win32' ? 'icon.ico' : 'icon.png'
);

let win = null;
let tray = null;
let lastSnapshot = null;
let lastRows = 2;
let config = loadConfig();

// ---- config ----------------------------------------------------------------

function loadConfig() {
  try {
    return { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

let saveTimer = null;
function saveConfig() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
    } catch {
      /* ignore */
    }
  }, 400);
}

function heightFor(rows) {
  return MARGIN * 2 + HEADER_BLOCK + rows * ROW_H + (rows - 1) * ROW_GAP + SPARK_BLOCK;
}

function windowSize() {
  if (config.compact) return [COMPACT_CARD_W + MARGIN * 2, COMPACT_CARD_H + MARGIN * 2];
  return [WIN_W, heightFor(lastRows)];
}

function applyWindowSize() {
  if (!win || win.isDestroyed()) return;
  const [w, h] = windowSize();
  win.setSize(w, h, false);
}

// ---- notifications ---------------------------------------------------------

const THRESHOLDS = [80, 95];
const ALERT_LABELS = { session: '5-hour session', weekly: 'Weekly limit', opus: 'Weekly Opus limit' };
const alertState = {}; // key -> { level, prev }

function notify(title, body) {
  if (!config.notifications || !Notification.isSupported()) return;
  try {
    const n = new Notification({ title, body, icon: ICON_PATH });
    n.on('click', () => {
      if (win && !win.isDestroyed()) {
        win.show();
        win.focus();
      }
    });
    n.show();
  } catch {
    /* notifications are best-effort */
  }
}

function checkAlerts(snap) {
  for (const key of Object.keys(ALERT_LABELS)) {
    const m = snap[key];
    const st = alertState[key] || (alertState[key] = { level: 0, prev: null });
    if (!m) {
      st.level = 0;
      st.prev = null;
      continue;
    }
    const util = m.util;

    // a big drop = the window reset; release alerts and celebrate the session
    if (st.prev != null && st.prev - util >= 30) {
      if (key === 'session' && st.prev >= 60) {
        notify('Session reset', 'Your 5-hour Claude window is fresh — usage is back.');
      }
      st.level = 0;
    }

    let level = 0;
    for (const t of THRESHOLDS) if (util >= t) level = t;
    if (level > st.level) {
      notify(
        `${ALERT_LABELS[key]} at ${Math.round(util)}%`,
        level >= 95 ? 'Almost out — consider pausing heavy work.' : 'Heads up: usage is getting high.'
      );
      st.level = level;
    } else if (level < st.level) {
      st.level = level; // dropped back below a threshold → allow re-alerting later
    }
    st.prev = util;
  }
}

// ---- usage polling ---------------------------------------------------------

let pollScheduled = null;
async function poll() {
  let snap;
  try {
    snap = await getUsage();
  } catch (e) {
    snap = { error: 'network', message: String((e && e.message) || e) };
  }

  if (snap && snap.ok) {
    history.append(snap);
    snap.pace = history.pace(snap.session ? snap.session.resetsAt : null);
    snap.spark = history.sparkSeries();
    checkAlerts(snap);

    if (tray) {
      const s = snap.session ? Math.round(snap.session.util) + '%' : '—';
      const w = snap.weekly ? Math.round(snap.weekly.util) + '%' : '—';
      tray.setToolTip(`Claude · 5h ${s} · 7d ${w}`);
    }

    // Resize window to fit the number of meters we actually have.
    const rows = 2 + (snap.opus ? 1 : 0) + (snap.extra ? 1 : 0);
    if (rows !== lastRows) {
      lastRows = rows;
      applyWindowSize();
    }
  }
  lastSnapshot = snap;

  if (win && !win.isDestroyed()) win.webContents.send('usage:update', snap);

  // Adaptive cadence: honor the server's Retry-After when rate-limited,
  // retry sooner on transient errors, otherwise the steady interval.
  let delay = REFRESH_MS;
  if (snap && snap.error === 'rate') delay = Math.max((snap.retryAfter || 120) * 1000, 120000);
  else if (snap && snap.error) delay = 15000;

  clearTimeout(pollScheduled);
  pollScheduled = setTimeout(poll, delay);
}

// ---- window ----------------------------------------------------------------

function clampToDisplays(x, y, h) {
  for (const d of screen.getAllDisplays()) {
    const a = d.workArea;
    if (x + WIN_W > a.x + 8 && x < a.x + a.width - 8 && y + h > a.y + 8 && y < a.y + a.height - 8) {
      return { x, y };
    }
  }
  const wa = screen.getPrimaryDisplay().workArea;
  return { x: wa.x + wa.width - WIN_W - 24, y: wa.y + 24 };
}

function createWindow() {
  const mode = GLASS[config.glassMode] || GLASS.acrylic;
  const [w, h] = windowSize();
  const wa = screen.getPrimaryDisplay().workArea;

  let x = config.x;
  let y = config.y;
  if (x == null || y == null) {
    x = wa.x + wa.width - WIN_W - 24;
    y = wa.y + 24;
  } else {
    ({ x, y } = clampToDisplays(x, y, h));
  }

  const opts = {
    width: w,
    height: h,
    x,
    y,
    frame: false,
    transparent: mode.transparent,
    backgroundColor: '#00000000',
    hasShadow: mode.shadow,
    resizable: false,
    movable: true,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    roundedCorners: true,
    title: 'Claude Usage',
    icon: path.join(__dirname, '..', 'assets', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  };
  if (process.platform === 'win32' && mode.material !== 'none') {
    opts.backgroundMaterial = mode.material;
  }

  win = new BrowserWindow(opts);
  win.setAlwaysOnTop(true, 'screen-saver');
  try {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } catch {
    /* not everywhere */
  }

  win.loadFile(path.join(__dirname, 'index.html'));

  win.once('ready-to-show', () => {
    win.show();
    // Send whatever we already have, then ensure a fresh poll is running.
    if (lastSnapshot) win.webContents.send('usage:update', lastSnapshot);
    win.webContents.send('glass:mode', {
      mode: config.glassMode,
      label: mode.label,
      solid: !mode.transparent,
      silent: true,
    });
    win.webContents.send('view:mode', { compact: config.compact, silent: true });
  });

  win.on('moved', () => {
    if (!win || win.isDestroyed()) return;
    const [nx, ny] = win.getPosition();
    config.x = nx;
    config.y = ny;
    saveConfig();
  });

  win.on('closed', () => {
    win = null;
  });
}

function recreateWindow() {
  if (win && !win.isDestroyed()) {
    const [px, py] = win.getPosition();
    config.x = px;
    config.y = py;
    win.destroy();
    win = null;
  }
  createWindow();
}

function setGlass(next, silent) {
  config.glassMode = next;
  saveConfig();
  recreateWindow();
  const mode = GLASS[next];
  // ready-to-show will fire; show the label (non-silent) once loaded.
  win.webContents.once('did-finish-load', () => {
    win.webContents.send('glass:mode', {
      mode: next,
      label: mode.label,
      solid: !mode.transparent,
      silent: !!silent,
    });
  });
  updateTrayMenu();
}

function cycleGlass() {
  const idx = GLASS_ORDER.indexOf(config.glassMode);
  setGlass(GLASS_ORDER[(idx + 1) % GLASS_ORDER.length], false);
}

function setCompact(v) {
  config.compact = !!v;
  saveConfig();
  applyWindowSize();
  if (win && !win.isDestroyed()) {
    win.webContents.send('view:mode', { compact: config.compact, silent: false });
  }
  updateTrayMenu();
}

function toggleVisible() {
  if (!win) return;
  if (win.isVisible()) win.hide();
  else {
    win.show();
    win.focus();
  }
}

function hideToTray() {
  if (!win || win.isDestroyed()) return;
  win.hide();
  if (tray && !config.hideHintShown && process.platform === 'win32') {
    config.hideHintShown = true;
    saveConfig();
    try {
      tray.displayBalloon({
        title: 'Still running',
        content: 'Claude Usage is in the tray. Click the icon (or Ctrl+Shift+U) to bring it back.',
      });
    } catch {
      /* balloon is a nicety */
    }
  }
}

// ---- autostart ---------------------------------------------------------------

// In dev (`electron .`) the login item must point at electron.exe + the app dir.
function autostartTarget() {
  return process.defaultApp
    ? { path: process.execPath, args: [path.resolve(process.argv[1] || app.getAppPath())] }
    : {};
}

function getAutostart() {
  try {
    return app.getLoginItemSettings(autostartTarget()).openAtLogin;
  } catch {
    return false;
  }
}

function setAutostart(v) {
  try {
    app.setLoginItemSettings({ openAtLogin: !!v, ...autostartTarget() });
  } catch {
    /* unsupported platform */
  }
}

// ---- tray --------------------------------------------------------------------

function updateTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Show / hide', click: toggleVisible },
      { type: 'separator' },
      {
        label: 'Compact mode',
        type: 'checkbox',
        checked: config.compact,
        accelerator: 'CmdOrCtrl+Shift+C',
        click: () => setCompact(!config.compact),
      },
      {
        label: 'Glass style',
        submenu: GLASS_ORDER.map((m) => ({
          label: GLASS[m].label,
          type: 'radio',
          checked: config.glassMode === m,
          click: () => {
            if (config.glassMode !== m) setGlass(m, false);
          },
        })),
      },
      {
        label: 'Notifications',
        type: 'checkbox',
        checked: config.notifications,
        click: () => {
          config.notifications = !config.notifications;
          saveConfig();
          updateTrayMenu();
        },
      },
      {
        label: 'Start with Windows',
        type: 'checkbox',
        checked: getAutostart(),
        click: () => {
          setAutostart(!getAutostart());
          updateTrayMenu();
        },
      },
      { type: 'separator' },
      { label: 'Refresh now', click: () => poll() },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ])
  );
}

function createTray() {
  try {
    tray = new Tray(ICON_PATH);
  } catch {
    return; // no tray (e.g. missing icon) — the overlay still works
  }
  tray.setToolTip('Claude Usage');
  tray.on('click', toggleVisible);
  updateTrayMenu();
}

// ---- IPC -------------------------------------------------------------------

ipcMain.on('app:quit', () => app.quit());
ipcMain.on('window:hide', hideToTray);
ipcMain.on('glass:cycle', cycleGlass);
ipcMain.on('view:toggleCompact', () => setCompact(!config.compact));
ipcMain.on('window:nudge', (_e, { dx, dy }) => {
  if (!win || win.isDestroyed()) return;
  const [px, py] = win.getPosition();
  win.setPosition(px + dx, py + dy);
  config.x = px + dx;
  config.y = py + dy;
  saveConfig();
});
ipcMain.handle('usage:get', async () => lastSnapshot || (await getUsage()));

// ---- lifecycle -------------------------------------------------------------

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      win.show();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId('com.claude.usage-overlay-pro');
    poll(); // start fetching immediately
    createWindow();
    createTray();

    globalShortcut.register('CommandOrControl+Shift+U', toggleVisible);
    globalShortcut.register('CommandOrControl+Shift+G', cycleGlass);
    globalShortcut.register('CommandOrControl+Shift+C', () => setCompact(!config.compact));

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('window-all-closed', () => app.quit());
}
