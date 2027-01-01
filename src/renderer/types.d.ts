export type ProviderId = 'claude' | 'codex' | 'grok' | 'antigravity'

export type Density = 'normal' | 'compact' | 'super'

export interface UsageWindow {
  window_type: 'five_hour' | 'seven_day' | 'seven_day_opus' | 'daily'
  utilization: number
  used?: number
  limit?: number
  remaining?: number
  resets_at?: string
  label?: string
}

export interface ExtraUsage {
  used: number
  limit?: number
  balance?: number
  currency: string
  enabled: boolean
}

export interface UsageSnapshot {
  provider: ProviderId
  available: boolean
  windows: UsageWindow[]
  extraUsage?: ExtraUsage
  plan?: string
  fetched_at: string
  stale: boolean
  note?: string
  source: 'api' | 'local' | 'none'
  needsLogin?: boolean
  extraInfo?: string[]
}

export interface Settings {
  enabledProviders: Record<ProviderId, boolean>
  refreshSeconds: number
  use24h: boolean
  alwaysOnTop: boolean
  launchAtStartup: boolean
  checkVersion: boolean
  density: Density
  showToggles: boolean
  claudeLimit5h: number
  claudeLimit7d: number
}

declare global {
  interface Window {
    aicycle: {
      getLang: () => Promise<'en' | 'ko'>
      getSettings: () => Promise<Settings>
      getSnapshots: () => Promise<Record<string, UsageSnapshot>>
      refresh: () => Promise<Record<string, UsageSnapshot>>
      setEnabled: (provider: ProviderId, enabled: boolean) => Promise<Settings>
      patchSettings: (patch: Partial<Settings>) => Promise<Settings>
      autosize: (width: number, height: number) => void
      login: (provider: ProviderId) => Promise<boolean>
      logout: (provider: ProviderId) => Promise<boolean>
      getNewVersion: () => Promise<string | null>
      openReleases: () => void
      quit: () => void
      onSnapshots: (cb: (data: Record<string, UsageSnapshot>) => void) => () => void
      onSettings: (cb: (s: Settings) => void) => () => void
      onNewVersion: (cb: (version: string | null) => void) => () => void
      onOpenSettings: (cb: () => void) => () => void
    }
  }
}
