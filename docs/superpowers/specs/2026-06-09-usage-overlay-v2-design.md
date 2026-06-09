# Claude Usage Overlay v2 — Design

Date: 2026-06-09
Status: implemented (this copy of the project; the original `usage-overlay/` is untouched)

## Goal

Upgrade the v1 passive usage meter into a tool that actively prevents the two
real user pains: **getting surprised by hitting a limit** and **having no
visibility into usage trends**, while fixing v1 UX gaps (everything was hidden
hotkeys; closing the card killed the app; manual startup).

## Features

1. **Local usage history** (`src/history.js`, new)
   - Appends `{t, s, w, o}` after every successful poll to
     `~/.usage-overlay-history.json`.
   - Pruning: drop >7 days; thin points older than 24h to 5-min resolution.
   - Never leaves the machine.

2. **Burn-rate pace projection** (`history.pace()`)
   - Finds the current session segment (points after the last utilization
     drop, with 1pt jitter tolerance), needs ≥3 points spanning ≥10 min.
   - Slope first→last → `%/h`; ETA to 100%; `hitsBeforeReset` compares ETA
     with the session reset time.
   - UI: pace line on the session meter — red `≈ limit 5:42 PM` when on track
     to hit the cap, `+X%/h · safe` otherwise, `idle` when flat.

3. **Threshold notifications** (main process)
   - Electron `Notification` at 80% and 95% per metric (session/weekly/opus),
     re-armed when utilization falls back below a threshold (i.e. after reset).
   - "Session reset" notification when a ≥60% session drops by ≥30pts.
   - Click → focus the overlay. Toggle in tray; persisted as
     `config.notifications`.

4. **System tray**
   - Icon + tooltip with live `5h X% · 7d Y%`.
   - Menu: Show/hide, Compact mode, Glass style (radio submenu),
     Notifications, Start with Windows, Refresh now, Quit.
   - The card's ✕ now hides to tray (one-time balloon explains this);
     quitting moves to the tray menu.

5. **Compact pill mode**
   - 230×44 card showing `5h N%` / `7d N%` + status dot.
   - Toggled by chevron button on the card, `Ctrl+Shift+C`, or tray.
   - Persisted as `config.compact`; main resizes the window, renderer flips a
     `body.compact` class.

6. **5-hour sparkline**
   - Canvas strip under the meters; series decimated to ≤160 points in main
     and shipped inside each `usage:update` payload (`snap.spark`).
   - White line + soft area fill; tip dot colored by current utilization.

7. **Start with Windows**
   - `app.setLoginItemSettings`; in dev mode points at `electron.exe` + app
     dir (`process.defaultApp` branch). Read back live for the tray checkbox.

## Architecture notes

- All new computation (history, pace, alerts, spark decimation) lives in the
  **main** process; the renderer stays a dumb painter fed via the existing
  `usage:update` channel plus a new `view:mode` channel.
- IPC additions: `window:hide`, `view:toggleCompact` (sends), `view:mode`
  (receives). Preload bridge extended accordingly; contextIsolation unchanged.
- Window sizing: `heightFor(rows)` gains a `SPARK_BLOCK`; compact mode uses
  fixed pill dimensions. Glass-mode recreation re-sends both glass and view
  modes on `ready-to-show`.
- Config gains `compact`, `notifications`, `hideHintShown` — same file,
  backward compatible with v1 configs.

## Error handling

- History/save/notification/tray failures are all best-effort try/catch —
  nothing can crash the poll loop (same philosophy as v1).
- Pace returns `null` (UI hides the line) until there's ≥10 min of signal.

## Testing

- `node --check` on all source files.
- Manual launch (`npm start`): meters render, sparkline appears after a few
  polls, tray menu items work, compact toggles, ✕ hides to tray.
