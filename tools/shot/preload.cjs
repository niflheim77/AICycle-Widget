// Mock `window.aicycle` so the real renderer bundle paints with fake (no-PII)
// data for README screenshots. Used only by tools/shot/capture.cjs.
const { ipcRenderer } = require('electron')

const now = Date.now()
const iso = (ms) => new Date(now + ms).toISOString()
const H = 3600e3, M = 60e3, D = 24 * H
const at = new Date(now).toISOString()

const snaps = {
  claude: {
    provider: 'claude', available: true, source: 'api', stale: false, plan: 'Max 20x', fetched_at: at,
    windows: [
      { window_type: 'five_hour', utilization: 0.46, label: '5H', resets_at: iso(2 * H + 13 * M) },
      { window_type: 'seven_day', utilization: 0.82, label: '7D', resets_at: iso(4 * D + 3 * H) }
    ],
    extraUsage: { used: 20.08, limit: 20.0, balance: 68.8, currency: 'USD', enabled: true },
    extraInfo: ['Limit resets: 1 of 1 left', ' expires 10/23', 'Cloud session credits: $100 of $100 left', ' expires 11/5']
  },
  codex: {
    provider: 'codex', available: true, source: 'api', stale: false, plan: 'Plus', fetched_at: at,
    windows: [
      { window_type: 'five_hour', utilization: 0.34, label: '5H', resets_at: iso(3 * H + 5 * M) },
      { window_type: 'seven_day', utilization: 0.61, label: '7D', resets_at: iso(5 * D) }
    ]
  },
  grok: {
    provider: 'grok', available: true, source: 'api', stale: false, fetched_at: at,
    windows: [
      { window_type: 'daily', utilization: 0.52, used: 13, limit: 25, remaining: 12, label: '2H', resets_at: iso(1 * H + 24 * M) }
    ],
    extraInfo: ['Model: grok-4-1', 'Queries used: 13 / 25']
  },
  antigravity: {
    provider: 'antigravity', available: true, source: 'api', stale: false, fetched_at: at,
    windows: [
      { window_type: 'seven_day', utilization: 0.27, label: '7D', resets_at: iso(6 * D + 4 * H) }
    ]
  }
}

const settings = {
  enabledProviders: { claude: true, codex: true, grok: true, antigravity: true },
  refreshSeconds: 60, use24h: true, alwaysOnTop: true, launchAtStartup: false, checkVersion: true,
  density: 'normal', showToggles: true, claudeLimit5h: 0, claudeLimit7d: 0
}

window.aicycle = {
  getLang: () => Promise.resolve('en'),
  getSettings: () => Promise.resolve({ ...settings }),
  getSnapshots: () => Promise.resolve(snaps),
  refresh: () => Promise.resolve(snaps),
  setEnabled: (provider, enabled) => { settings.enabledProviders[provider] = enabled; return Promise.resolve({ ...settings }) },
  patchSettings: (patch) => { Object.assign(settings, patch); return Promise.resolve({ ...settings }) },
  autosize: (h) => ipcRenderer.send('shot-autosize', h),
  claudeLogin: () => Promise.resolve(true),
  claudeLogout: () => Promise.resolve(true),
  getNewVersion: () => Promise.resolve(null),
  openReleases: () => {},
  quit: () => {},
  onSnapshots: () => () => {},
  // The real main process pushes settings it changed itself (the context menu).
  // Keep the callback reachable so a harness can drive that path.
  onSettings: (cb) => { window.__pushSettings = cb; return () => { window.__pushSettings = null } },
  onNewVersion: () => () => {},
  onOpenSettings: () => () => {}
}
