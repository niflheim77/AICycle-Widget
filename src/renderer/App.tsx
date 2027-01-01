import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Density, ProviderId, Settings, UsageSnapshot } from './types'
import { ProviderCard } from './components/ProviderCard'
import { ProviderToggles } from './components/ProviderToggles'
import { DetailView } from './components/DetailView'
import { SettingsView } from './components/SettingsView'
import { CompactRow } from './components/CompactRow'
import { t, setLang } from '../shared/i18n'
import { PROVIDER_IDS } from '../shared/providers'



// The title-bar button cycles the three layouts. The icon is a box with one row
// per step of compaction, so it reads as the density you are currently in; the
// tooltip names the layout the next click gives you.
const NEXT_DENSITY: Record<Density, Density> = {
  normal: 'compact',
  compact: 'super',
  super: 'normal'
}
const DENSITY_ICON: Record<Density, string> = {
  normal: 'M4 4h16v16H4zM4 10h16M4 15h16',
  compact: 'M4 4h16v16H4zM4 10h16',
  super: 'M4 4h16v16H4z'
}
const DENSITY_LABEL: Record<Density, string> = {
  normal: 'density.toCompact',
  compact: 'density.toSuper',
  super: 'density.toNormal'
}

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [snaps, setSnaps] = useState<Record<string, UsageSnapshot>>({})
  const [detail, setDetail] = useState<ProviderId | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [newVersion, setNewVersion] = useState<string | null>(null)
  const [, force] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Detect OS language first so the first rendered strings are localized.
    window.aicycle.getLang().then((l) => {
      setLang(l)
      window.aicycle.getSettings().then(setSettings)
    })
    window.aicycle.getSnapshots().then(setSnaps)
    window.aicycle.getNewVersion().then(setNewVersion)
    const off = window.aicycle.onSnapshots(setSnaps)
    const offPush = window.aicycle.onSettings(setSettings)
    const offVersion = window.aicycle.onNewVersion(setNewVersion)
    const offSettings = window.aicycle.onOpenSettings(() => { setDetail(null); setShowSettings(true) })
    // Re-render every 30s so countdowns stay fresh between polls.
    const timer = setInterval(() => force((n) => n + 1), 30_000)
    return () => { off(); offPush(); offVersion(); offSettings(); clearInterval(timer) }
  }, [])

  // A provider can be switched off from the right-click menu while its details are open.
  useEffect(() => {
    if (detail && settings && !settings.enabledProviders[detail]) setDetail(null)
  }, [detail, settings])

  const onPatch = async (patch: Partial<Settings>) => setSettings(await window.aicycle.patchSettings(patch))

  // Auto-size the window to fit the rendered content (any toggle combination).
  // Measured after every commit so it both grows and shrinks deterministically.
  useLayoutEffect(() => {
    const box = rootRef.current?.getBoundingClientRect()
    if (box?.height) window.aicycle.autosize(Math.ceil(box.width), Math.ceil(box.height))
  })

  if (!settings) return <div className="app loading" ref={rootRef}>{t('state.loading')}</div>

  const use24h = settings.use24h
  const enabledIds = PROVIDER_IDS.filter((id) => settings.enabledProviders[id])
  // Both dense layouts share the one-row body; only 'compact' keeps the weekly row.
  const dense = settings.density !== 'normal'

  if (showSettings) {
    return (
      <div className="app" ref={rootRef}>
        <div className="drag-bar" />
        <SettingsView
          settings={settings}
          newVersion={newVersion}
          onPatch={onPatch}
          onClose={() => setShowSettings(false)}
        />
      </div>
    )
  }

  if (detail) {
    const snap = snaps[detail]
    return (
      <div className="app" ref={rootRef}>
        <div className="drag-bar" />
        {snap ? (
          <DetailView snap={snap} use24h={use24h} onBack={() => setDetail(null)} />
        ) : (
          <div className="card-note">{t('state.loading')}</div>
        )}
      </div>
    )
  }

  const onToggle = async (id: ProviderId, enabled: boolean) => {
    const s = await window.aicycle.setEnabled(id, enabled)
    setSettings(s)
  }

  return (
    <div className={`app ${dense ? 'app-compact' : ''}`} ref={rootRef}>
      <div className="drag-bar">
        <span className="title">AICycle</span>
        <div className="drag-actions">
          <button
            className={`icon-btn ${dense ? 'on' : ''}`}
            title={t(DENSITY_LABEL[settings.density])}
            onClick={() => onPatch({ density: NEXT_DENSITY[settings.density] })}
          >
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
              <g strokeWidth="2">
                <path d={DENSITY_ICON[settings.density]} />
              </g>
            </svg>
          </button>
          <button className="icon-btn" title={t('settings.refreshNow')} onClick={() => window.aicycle.refresh()}>
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
              <g strokeWidth="2">
                <polyline points="23 4 23 10 17 10" />
                <polyline points="1 20 1 14 7 14" />
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
              </g>
            </svg>
          </button>
          <button className="icon-btn" title={t('settings.title')} onClick={() => setShowSettings(true)}>
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
              <g transform="translate(0.84 0.84) scale(0.93)" strokeWidth="2.15">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </g>
            </svg>
          </button>
          <button className="icon-btn" title={t('settings.quit')} onClick={() => window.aicycle.quit()}>
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
              <g transform="translate(-6 -6) scale(1.5)" strokeWidth="1.33">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </g>
            </svg>
          </button>
        </div>
      </div>

      {settings.showToggles && (
        <ProviderToggles settings={settings} onToggle={onToggle} compact={dense} />
      )}

      {dense ? (
        <CompactRow ids={enabledIds} snaps={snaps} weekly={settings.density === 'compact'} onOpen={setDetail} />
      ) : (
        <div className="cards">
          {enabledIds.length === 0 && <div className="card-note">{t('state.noProviders')}</div>}
          {enabledIds.map((id) => {
            const snap = snaps[id]
            if (!snap) return <div key={id} className="card"><div className="card-note">{t('state.loading')}</div></div>
            return (
              <div key={id} className="card-click" onClick={() => setDetail(id)}>
                <ProviderCard snap={snap} use24h={use24h} />
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
