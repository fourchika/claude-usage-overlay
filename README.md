# Claude Usage Overlay

A small always-on-top **liquid-glass** widget that shows your **live Claude
usage** — the rolling **5-hour session** limit and the **weekly** limit, with
reset countdowns — and drags anywhere on your screen.

It reads the live data from the same account endpoint Claude Code's own
`/usage` command uses, authenticated with the OAuth token Claude Code already
stores on your machine. **No network setup, no API key, nothing hardcoded** —
each user's own local token is used, and it's only ever sent to Anthropic's API.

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
- **Hide / show:** `Ctrl+Shift+U` from anywhere.
- **Glass style:** `Ctrl+Shift+G` cycles **Liquid glass → Acrylic frost → Mica
  → Acrylic (solid)**. A label shows the current mode; your choice is saved.
- **Quit:** hover the card → click the ✕ (top-right).

## What it shows

- **5-hour session** — % of your rolling session limit + live "resets in …"
- **Weekly** — % of your 7-day limit + reset countdown
- **Weekly · Opus** and **Extra usage** rows appear automatically only if your
  plan has them
- A small status dot: green = live, amber = a refresh is paused/reconnecting
  (hover for detail), red = needs sign-in

Refreshes every 60 seconds; the countdowns tick every second between refreshes.

## Glass & corners (Windows note)

There's an OS trade-off: a fully **transparent** window gives perfectly round
corners (the default **Liquid glass** mode) but no desktop blur, while the
**acrylic/mica** materials give real desktop frost but force a rectangular
window. Pick whichever you prefer with `Ctrl+Shift+G`. For any glass effect,
**Settings → Personalization → Colors → Transparency effects** must be **on**.

## Config — `~/.usage-overlay.json`

| key         | meaning                                                    |
| ----------- | ---------------------------------------------------------- |
| `x`, `y`    | window position (auto-saved)                               |
| `glassMode` | `liquid` \| `acrylic` \| `mica` \| `acrylicSolid`          |

## How auth works

The overlay reads `~/.claude/.credentials.json` (written by Claude Code). If the
access token has expired it refreshes it via the standard OAuth refresh grant
and writes the rotated tokens back atomically (with a one-time `.overlay-bak`
backup). Nothing is sent anywhere except Anthropic's own API.
