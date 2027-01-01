<div align="center">

# AICycle Widget

**An always-on-top desktop widget that shows your AI usage for Claude, Codex, Grok, and Gemini — at a glance.**

<img src="assets/shots/normal.png" alt="AICycle Widget" width="320" />

</div>

---

AICycle Widget is a tiny, compact, always-on-top panel that unifies usage monitoring across **Claude**, **OpenAI Codex**, **Grok**, and **Gemini**. Each provider can be toggled on/off, every window shows how much you've used plus how long until it refreshes, and clicking a card opens a detail view with plan info and extra usage.

Inspired by [OpenTokenMonitor](https://github.com/Hitheshkaranth/OpenTokenMonitor) and [claude-usage-widget](https://github.com/SlavomirDurej/claude-usage-widget), rebuilt from scratch in **Electron** (Node only — no Rust toolchain required).

## Features

- 📊 **Four providers, one widget** — Claude, Codex, Grok, Gemini, each independently toggleable.
- 🟢 **Usage at a glance** — each window (5H / 7D) shows the **used %** with a matching bar.
- ⏱️ **Time-to-refresh first** — how much time is left is shown prominently, with the exact reset clock alongside.
- 🔍 **Detail view** — click any card for plan tier, extra usage / overage ($), credits, and account details.
- 🖱️ **Right-click menu** — hide the provider on/off bar once you have settled on what you watch, and get it back the same way. Settings, refresh and quit are there too.
- 🗜️ **Three densities** — the first title-bar button cycles normal → compact → super compact. Compact swaps the stacked cards for one icon per provider and a single row of slots; super compact drops the weekly row on top of that. With all four providers on that is 500px tall, then 159, then 116.
- 🌐 **Auto language** — UI follows your OS language (English / Korean); compact labels stay short (`5H`, `7D`).
- 🪶 **Compact & always-on-top** — auto-sizes to its content, stays inside the screen as it grows, and reopens where you left it.
- 📴 **Honest when offline** — if an update fails, the last values stay up marked as cached, and disappear once their window has reset.
- 🔔 **New version notice** — when a newer release is out, the tray menu, the right-click menu and the settings say so and take you to the download page. Nothing installs itself.
- ⚙️ **Settings screen** — always-on-top, launch-at-startup, 24-hour time, refresh interval, new version check, plus refresh / Claude and Grok logout / quit (open via the gear icon or the tray).

## Screenshots

| Normal | Compact | Super compact |
|---|---|---|
| <img src="assets/shots/normal.png" width="260" /> | <img src="assets/shots/compact-mode.png" width="260" /> | <img src="assets/shots/super-compact.png" width="260" /> |

| Detail | Settings |
|---|---|
| <img src="assets/shots/detail.png" width="260" /> | <img src="assets/shots/settings.png" width="260" /> |

Each window shows the **used %** with a bar, the time until refresh, and the exact reset clock. Click a card for plan tier and extra usage; open the gear (⚙) for settings. The first title-bar button cycles the density — its icon loses a row at each step — and the compact layouts also narrow the window to whatever the enabled providers actually need.

## How it gets your usage

All usage data is read locally or from the services you're already signed into, and none of it is sent anywhere else. Separately, the widget asks GitHub for the number of its own latest release, shortly after starting and then once a day. That request says nothing about you or your computer, and you can switch it off in the settings.

| Provider | Source | Notes |
|---|---|---|
| **Claude** | `claude.ai` usage API via a one-time in-app login (sessionKey, persisted as a cookie) | Shows 5H / 7D % + reset and extra usage (overage / prepaid). The detail view also lists your unused limit-reset tickets (Settings → Usage → Resets on claude.ai) and your cloud session credits, each with its expiry. Not logged in → just a login button. |
| **Codex** | `chatgpt.com/backend-api/codex/usage` using the token in `~/.codex/auth.json` | Fetched through a hidden Chromium window (passes Cloudflare). Shows 5H / weekly % + reset, plan, credits, and the tokens used on this machine, counted from the session files in `~/.codex/sessions`. Not signed in → those local counts alone. |
| **Grok** | `grok.com/rest/rate-limits` via a one-time in-app login | Fetched from inside the page so it carries the session. Shows the quota window (e.g. 2H) as used %, plus queries used / total. The endpoint reports the window length but no reset time, so the reset clock is estimated from when the window was first seen partly used. |
| **Gemini** | `agy usage --json`, the documented quota command of [Antigravity](https://antigravity.google)'s own CLI | Uses the sign-in Antigravity already has, works with the IDE closed, and costs no quota. Shows every Gemini limit your plan has (weekly, 5H, daily); limits for other vendors' models are listed in the detail view. Read every 5 minutes, because each call starts the CLI for a few seconds. |

## Requirements

- Windows, macOS (Apple Silicon), or Linux.
- For Gemini: a current version of Antigravity, or its `agy` CLI 1.5.22 or later.
- To build it yourself: **Node.js 22+**.

## Getting started

```bash
npm install
npm run dev        # launch the widget (development)
npm run build      # production bundle
npm test           # unit tests
npm run package    # installer for the OS you are on, via electron-builder
```

On first run, click **"Log in to Claude (once)"** to connect Claude. Codex works automatically if you're signed into the Codex CLI, and Gemini if you're signed into Antigravity.

## Project structure

```
src/
  main/            Electron main: window, tray, polling, settings
    collectors/    one per provider (claude · codex · grok · antigravity) plus what they share
  preload/         contextBridge IPC
  renderer/        React UI (cards, compact row, detail view, settings)
  shared/          i18n and provider names (shared by main + renderer)
```

## Notes & limitations

- The Claude OAuth usage endpoint (`api.anthropic.com/oauth/usage`) is heavily rate-limited and is **not** used; the widget uses the `claude.ai` web session instead.
- Reading the session straight out of Chrome's encrypted cookie store is intentionally not implemented.
- Codex renews its own sign-in when it runs. If you have not used it for about ten days the token runs out, and the card asks you to run Codex once.
- The login is kept as a cookie in the widget's own browser profile, plus a copy encrypted by the operating system. Logging out deletes both.
- Grok's quota endpoint is an internal grok.com API, not a documented one — it can change without notice.
- Claude's reset tickets and cloud session credits are read from fields in the `/usage` response with internal, obfuscated names (`cedar_ember`, which also has to be requested with `?cedar_ember=1`, and `iguana_necktie`). The names are whatever claude.ai's own page uses and the server rejects flags it does not recognise, so if either is renamed that line quietly disappears and the widget falls back to the plain `/usage` call: the 5H / 7D numbers are unaffected.

## Credits

- [OpenTokenMonitor](https://github.com/Hitheshkaranth/OpenTokenMonitor) — multi-provider monitoring approach
- [claude-usage-widget](https://github.com/SlavomirDurej/claude-usage-widget) — claude.ai session usage approach

## License

MIT
