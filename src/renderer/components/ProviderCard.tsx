import type { UsageSnapshot } from '../types'
import { ConnectButton } from './ConnectButton'
import { WindowBar } from './WindowBar'
import { PROVIDER_META } from '../lib'
import { t } from '../../shared/i18n'

export function ProviderCard({ snap, use24h }: { snap: UsageSnapshot; use24h: boolean }) {
  const meta = PROVIDER_META[snap.provider]
  const isLocal = snap.source === 'local'

  if (!snap.available) {
    return (
      <div className={`card ${snap.needsLogin ? '' : 'card-disabled'}`}>
        <div className="card-head">
          <span className="dot" style={{ background: meta.color }} />
          <span className="provider-name">{meta.name}</span>
        </div>
        <div className="card-note">{snap.note ?? t('state.noData')}</div>
        {snap.needsLogin && <ConnectButton provider={snap.provider} />}
      </div>
    )
  }

  return (
    <div className="card">
      <div className="card-head">
        <span className="dot" style={{ background: meta.color }} />
        <span className="provider-name">{meta.name}</span>
        {snap.stale && <span className="stale-badge">{t('badge.cached')}</span>}
        {isLocal && <span className="src-badge">{t('badge.local')}</span>}
      </div>
      <div className="card-windows">
        {snap.windows.map((w, i) => (
          <WindowBar key={i} w={w} use24h={use24h} isLocal={isLocal} />
        ))}
        {/* Why these are not live numbers, and what would fix that. */}
        {snap.note && <div className="card-hint muted">{snap.note}</div>}
      </div>
    </div>
  )
}
