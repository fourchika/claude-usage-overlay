# Claude Usage Overlay

A small always-on-top **liquid-glass** widget that shows your **live Claude
usage** — the rolling **5-hour session** limit and the **weekly** limit, with
reset countdowns — and drags anywhere on your screen.

**v2** turns it from a passive meter into something that actively keeps you
from getting surprised by limits:

- **Burn-rate projection** — learns your pace from local history and warns
  *"≈ limit 5:42 PM"* when you're on track to hit 100% before the reset
  (or shows *"+8%/h · safe"* when you're not).
- **Native notifications** at **80%** and **95%** of any limit, plus a
  *"Session reset"* note when your 5-hour window is fresh again.
- **5-hour sparkline** — a tiny chart of your session usage history right in
  the card.
- **System tray** — show/hide, compact mode, glass style, notifications
  on/off, start with Windows, refresh now, quit. The ✕ now hides to the tray
  instead of quitting.
- **Compact pill mode** — a tiny `5h 42% · 7d 67%` pill for when the full
  card is too much (chevron button, tray, or `Ctrl+Shift+C`).
- **Start with Windows** — toggle from the tray menu.

It reads the live data from the same account endpoint Claude Code's own
`/usage` command uses, authenticated with the OAuth token Claude Code already
stores on your machine. **No network setup, no API key, nothing hardcoded** —
each user's own local token is used, and it's only ever sent to Anthropic's
API. Usage history stays in a local file and never leaves your machine.

## Requirements

- **Windows** (the frosted-glass materials are Win11; the default transparent
  liquid-glass mode also works on Win10 / macOS / Linux)
- **Node.js** 18+
- **Claude Code installed and logged in** with a **Pro or Max subscription**
  (the `/usage` data is a subscription feature; API-key logins don't have it)

## Install & run

```powershell
npm install
npm start
```

### Launch from a desktop icon

```powershell
npm run shortcut
```

Creates a **"Claude Usage"** shortcut (with icon) on your Desktop and in the
project folder. Double-click it to launch the overlay — no terminal window.

## Use

- **Move it:** drag the card anywhere. Arrow keys nudge 1px (Shift = 10px).
  Position is remembered.
- **Hide / show:** `Ctrl+Shift+U` from anywhere, or click the tray icon.
- **Compact mode:** `Ctrl+Shift+C`, the chevron button (hover the card), or
  the tray menu.
- **Glass style:** `Ctrl+Shift+G` cycles **Liquid glass → Acrylic frost → Mica
  → Acrylic (solid)** — also available as a tray submenu. Your choice is saved.
- **Hide to tray:** hover the card → click the ✕ (top-right). The app keeps
  running and notifying; **Quit** lives in the tray menu.

## What it shows

- **5-hour session** — % of your rolling session limit, live *"resets in …"*,
  and the **pace line**: *"≈ limit 5:42 PM"* (red) if your current burn rate
  hits 100% before the reset, *"+X%/h · safe"* otherwise, *"idle"* when
  you're not using Claude.
- **Weekly** — % of your 7-day limit + reset countdown
- **Weekly · Opus** and **Extra usage** rows appear automatically only if your
  plan has them
- **Sparkline** — your session utilization over the last 5 hours
- A small status dot: green = live, amber = a refresh is paused/reconnecting
  (hover for detail), red = needs sign-in

Refreshes every 60 seconds; the countdowns tick every second between refreshes.

## Notifications

Enabled by default; toggle in the tray menu. You get one alert when a limit
crosses **80%**, another at **95%**, and a friendly *"Session reset"* when a
heavily-used 5-hour window rolls over. Alerts re-arm automatically after each
reset. Clicking a notification brings the overlay to the front.

## Glass & corners (Windows note)

There's an OS trade-off: a fully **transparent** window gives perfectly round
corners (the default **Liquid glass** mode) but no desktop blur, while the
**acrylic/mica** materials give real desktop frost but force a rectangular
window. Pick whichever you prefer with `Ctrl+Shift+G`. For any glass effect,
**Settings → Personalization → Colors → Transparency effects** must be **on**.

## Config & data files

| file                            | contents                                          |
| ------------------------------- | ------------------------------------------------- |
| `~/.usage-overlay.json`         | position, glass mode, compact, notifications      |
| `~/.usage-overlay-history.json` | local usage history (7 days, pruned automatically) |

Config keys: `x`, `y`, `glassMode` (`liquid` \| `acrylic` \| `mica` \|
`acrylicSolid`), `compact`, `notifications`.

## How auth works

The overlay reads `~/.claude/.credentials.json` (written by Claude Code). If the
access token has expired it refreshes it via the standard OAuth refresh grant
and writes the rotated tokens back atomically (with a one-time `.overlay-bak`
backup). Nothing is sent anywhere except Anthropic's own API.
