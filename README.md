<div align="center">

# Claude Usage Overlay Pro

**Always-on-top liquid-glass widget showing your live Claude usage.**  
Session burn-rate · weekly limits · reset countdowns · desktop alerts — all from your existing Claude Code login.

![Windows 11](https://img.shields.io/badge/Windows_11-0078D4?style=flat&logo=windows11&logoColor=white)
![Electron](https://img.shields.io/badge/Electron_32-47848F?style=flat&logo=electron&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-22c55e?style=flat)
![Version](https://img.shields.io/badge/version-2.0-a78bfa?style=flat)

</div>

---

<div align="center">
  <img src="assets/screenshot.png" alt="Claude Usage Overlay — liquid glass card on Windows 11 desktop" width="360" />
</div>

---

## What it does

The overlay reads the same OAuth token Claude Code stores on your machine and polls `api.anthropic.com/api/oauth/usage` every 60 seconds. It shows:

- **5-hour session meter** with a live *"resets in Xh Ym"* countdown
- **Weekly meter** (and Opus / extra-usage rows if your plan has them)
- **Burn-rate pace line** — *"≈ limit 5:42 PM"* when you're on track to hit the cap, *"+8%/h · safe"* when you're not
- **5-hour sparkline** charting session utilization history
- **Desktop notifications** at 80 % and 95 % of any limit, plus a *"Session reset"* ping when your window clears

Everything else — window position, glass style, compact mode — is remembered between launches.

---

## Features

| Feature | Details |
|---|---|
| **Live meters** | Color-coded bars: green → amber → red as utilization climbs |
| **Reset countdowns** | Live `resets in Xh Ym` under each meter, ticking every second |
| **Burn-rate projection** | Learns your pace from local history; warns before you hit the wall |
| **5-hour sparkline** | Canvas chart of session usage over the last 5 hours |
| **Threshold notifications** | 80 % and 95 % alerts per limit; re-arms after each reset |
| **Compact pill mode** | Collapses to a tiny `5h 42% · 7d 18%` badge for your monitor corner |
| **4 glass styles** | Liquid glass · Acrylic frost · Mica · Acrylic solid |
| **System tray** | Hides on ✕; right-click for full controls including Start with Windows |
| **Offline-resilient** | Cached numbers survive restarts; exponential back-off on 429s |
| **Single instance** | Second launch brings the existing window to front |

---

## Prerequisites

| Requirement | Notes |
|---|---|
| **Windows 10 or 11** | Glass blur effects require Windows 11 + transparency enabled |
| **Node.js 18+** | Only needed for the install step |
| **Claude Code** | Must be installed and signed in with a **Pro or Max** subscription |

> The overlay reads `~/.claude/.credentials.json` — the file Claude Code already writes. No API key, no extra sign-in.

---

## Installation

```powershell
# 1. Clone the repo
git clone https://github.com/fourchika/claude-usage-overlay.git
cd claude-usage-overlay

# 2. Install (downloads Electron, ~130 MB one-time)
npm install

# 3. Run
npm start
```

The widget appears in the **top-right corner** of your primary display and starts fetching usage immediately.

---

## Desktop shortcut

Run once to create a **"Claude Usage Pro"** shortcut (with icon) on your Desktop and in the project folder — launches with no terminal window:

```powershell
npm run shortcut
```

---

## Usage

### Moving & resizing

| Action | How |
|---|---|
| **Move** | Drag the card anywhere; position is saved |
| **Nudge** | Arrow keys (hold `Shift` for ×10 px) |

### Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+Shift+U` | Show / hide overlay |
| `Ctrl+Shift+C` | Toggle compact pill mode |
| `Ctrl+Shift+G` | Cycle glass style |

All shortcuts work globally — even when the overlay isn't focused.

### Tray menu (right-click the tray icon)

- Show / hide
- Compact mode
- **Glass style** submenu — Liquid glass · Acrylic frost · Mica · Acrylic solid
- Notifications on/off
- Start with Windows
- Refresh now
- Quit

---

## Glass modes

| Mode | Effect | Best for |
|---|---|---|
| **Liquid glass** *(default)* | Transparent window, perfect round corners, CSS glow | Windows 11 / any OS |
| **Acrylic frost** | Real desktop blur via DWM, transparent window | Windows 11 |
| **Mica** | Desktop-sampled background tint, solid window | Windows 11 22H2+ |
| **Acrylic solid** | Desktop blur, solid rectangular window | Windows 10 / 11 |

> **Tip:** For any blur effect, enable **Settings → Personalization → Colors → Transparency effects**.

---

## How auth works

1. Reads `~/.claude/.credentials.json` (written by Claude Code).
2. If the access token is expired, refreshes it via the standard OAuth refresh grant against `platform.claude.com/v1/oauth/token`.
3. Writes rotated tokens back **atomically** (same-volume rename), with a one-time `.overlay-bak` backup.
4. Your token is sent **only to `api.anthropic.com`**. Nothing is logged or sent elsewhere.

---

## Data files

| File | Contents |
|---|---|
| `~/.usage-overlay-pro.json` | Window position, glass mode, compact flag, notifications toggle |
| `~/.usage-overlay-pro-cache.json` | Last good usage snapshot (shown on cold start while fetching) |
| `~/.usage-overlay-history.json` | Local 7-day history used for the sparkline and pace projection |

---

## Troubleshooting

**"No Claude login found" / red dot**  
Open Claude Code and sign in. The overlay picks up new credentials on the next poll (within 60 s).

**Amber dot, numbers frozen**  
You've been rate-limited by Anthropic's usage API. The overlay backs off automatically (2 → 4 → 8 min, capped at 10) and shows the last known numbers until the window clears.

**Overlay not visible**  
Press `Ctrl+Shift+U` or click the tray icon in the system notification area.

**No glass blur / rectangular window**  
Transparency effects are off. Enable them in **Settings → Personalization → Colors → Transparency effects**, or switch to **Liquid glass** mode which doesn't need them.

**Overlay jumps to the wrong monitor**  
Drag it to where you want it — the position is saved immediately on release.

---

## License

MIT © [fourchika](https://github.com/fourchika)
