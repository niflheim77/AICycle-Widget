import Store from 'electron-store'
import { ProviderId } from './collectors/types'
import { Rect } from './placement'

export type Density = 'normal' | 'compact' | 'super'

export interface Settings {
  enabledProviders: Record<ProviderId, boolean>
  refreshSeconds: number
  use24h: boolean
  alwaysOnTop: boolean
  launchAtStartup: boolean
  /** Ask GitHub once a day whether a newer release is out. */
  checkVersion: boolean
  /** How tightly the widget packs, cycled from the title bar:
   *  normal  — stacked provider cards
   *  compact — one row of slots, short window over weekly
   *  super   — the same row without the weekly window */
  density: Density
  /** Show the provider on/off bar. Hidden by default once a user has settled on
   *  which providers they watch; toggled from the widget's context menu. */
  showToggles: boolean
  /** Local-mode token limits (0 = unset). Used to show 남은 % without login. */
  claudeLimit5h: number
  claudeLimit7d: number
}

const defaults: Settings = {
  enabledProviders: { claude: true, codex: true, grok: false, antigravity: false },
  refreshSeconds: 60,
  use24h: true,
  alwaysOnTop: true,
  launchAtStartup: false,
  checkVersion: true,
  density: 'normal',
  showToggles: true,
  claudeLimit5h: 0,
  claudeLimit7d: 0
}

/** `home` is where the user left the widget. It sits beside the settings rather than in
 *  them, as it is no business of the settings screen. */
const store = new Store<Settings & { home?: Rect }>({ name: 'aicycle-settings', defaults })

export function getSettings(): Settings {
  return {
    enabledProviders: { ...defaults.enabledProviders, ...store.get('enabledProviders') },
    refreshSeconds: store.get('refreshSeconds'),
    use24h: store.get('use24h'),
    alwaysOnTop: store.get('alwaysOnTop'),
    launchAtStartup: store.get('launchAtStartup'),
    checkVersion: store.get('checkVersion'),
    density: store.get('density'),
    showToggles: store.get('showToggles'),
    claudeLimit5h: store.get('claudeLimit5h'),
    claudeLimit7d: store.get('claudeLimit7d')
  }
}

export function setEnabled(provider: ProviderId, enabled: boolean): Settings {
  const cur = getSettings().enabledProviders
  store.set('enabledProviders', { ...cur, [provider]: enabled })
  return getSettings()
}

export function getHome(): Rect | undefined {
  return store.get('home')
}

export function saveHome(home: Rect): void {
  store.set('home', home)
}

export function patchSettings(patch: Partial<Settings>): Settings {
  for (const [k, v] of Object.entries(patch)) store.set(k, v as never)
  return getSettings()
}
