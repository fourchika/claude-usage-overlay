'use strict';

const { app, BrowserWindow, ipcMain, screen, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { getUsage } = require('./account');

const CONFIG_PATH = path.join(os.homedir(), '.usage-overlay.json');
const DEFAULT_CONFIG = {
  x: null,
  y: null,
  glassMode: 'liquid', // liquid | acrylic | mica | acrylicSolid  (cycle with Ctrl+Shift+G)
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
const REFRESH_MS = 60000;

let win = null;
let refreshTimer = null;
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
  return MARGIN * 2 + HEADER_BLOCK + rows * ROW_H + (rows - 1) * ROW_GAP;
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
  lastSnapshot = snap;

  // Resize window to fit the number of meters we actually have.
  if (snap && snap.ok) {
    const rows = 2 + (snap.opus ? 1 : 0) + (snap.extra ? 1 : 0);
    if (rows !== lastRows && win && !win.isDestroyed()) {
      lastRows = rows;
      const [w] = win.getSize();
      win.setSize(w, heightFor(rows), false);
    }
  }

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
  const h = heightFor(lastRows);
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
    width: WIN_W,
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

function cycleGlass() {
  const idx = GLASS_ORDER.indexOf(config.glassMode);
  const next = GLASS_ORDER[(idx + 1) % GLASS_ORDER.length];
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
      silent: false,
    });
  });
}

// ---- IPC -------------------------------------------------------------------

ipcMain.on('app:quit', () => app.quit());
ipcMain.on('glass:cycle', cycleGlass);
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
    if (process.platform === 'win32') app.setAppUserModelId('com.claude.usage-overlay');
    poll(); // start fetching immediately
    createWindow();

    globalShortcut.register('CommandOrControl+Shift+U', () => {
      if (!win) return;
      if (win.isVisible()) win.hide();
      else {
        win.show();
        win.focus();
      }
    });
    globalShortcut.register('CommandOrControl+Shift+G', cycleGlass);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('window-all-closed', () => app.quit());
}
