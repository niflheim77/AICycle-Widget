import type { UsageSnapshot } from '../types'
import { PROVIDER_META } from '../lib'
import { ConnectButton } from './ConnectButton'
import { WindowBar } from './WindowBar'
import { t } from '../../shared/i18n'

/** Providers read through a login of their own in the widget. */
const LOGIN = ['claude', 'grok']
const CURRENCY: Record<string, string> = { USD: '$', EUR: '€', GBP: '£' }

export function DetailView({
  snap, use24h, onBack
}: {
  snap: UsageSnapshot
  use24h: boolean
  onBack: () => void
}) {
  const meta = PROVIDER_META[snap.provider]
  const isLocal = snap.source === 'local'
  const sym = snap.extraUsage ? CURRENCY[snap.extraUsage.currency] ?? snap.extraUsage.currency + ' ' : '$'
  return (
    <div className="detail">
      <div className="detail-head">
        <button className="back-btn" onClick={onBack}>← {t('btn.back')}</button>
        <span className="dot" style={{ background: meta.color }} />
        <span className="provider-name">{meta.name}</span>
        {snap.plan && <span className="plan-badge">{snap.plan}</span>}
      </div>

      {!snap.available && <div className="card-note">{snap.note ?? t('state.noData')}</div>}

      {snap.windows.map((w, i) => (
        <WindowBar key={i} w={w} use24h={use24h} isLocal={isLocal} />
      ))}

      {snap.extraInfo && snap.extraInfo.length > 0 && (
        <div className="info-box">
          {snap.extraInfo.map((line, i) => (
            <div key={i} className="info-line">{line}</div>
          ))}
        </div>
      )}

      {snap.provider === 'claude' && snap.available && (
        <div className="extra-box">
          <div className="extra-title">{t('detail.extraTitle')}</div>
          {snap.extraUsage && snap.extraUsage.enabled ? (
            <div className="extra-body">
              <div className="extra-amount">
                {sym}{snap.extraUsage.used.toFixed(2)}
                {snap.extraUsage.limit != null && (
                  <span className="extra-limit"> / {sym}{snap.extraUsage.limit.toFixed(2)}</span>
                )}
              </div>
              {snap.extraUsage.balance != null && (
                <div className="extra-balance">{t('detail.prepaid', `${sym}${snap.extraUsage.balance.toFixed(2)}`)}</div>
              )}
            </div>
          ) : (
            <div className="extra-none muted">{t('detail.overageOff')}</div>
          )}
        </div>
      )}

      {snap.available && snap.note && <div className="detail-note muted">{snap.note}</div>}
      {/* Offered whenever something is off, not only when a login is known to be needed:
          if updates keep failing, the login page shows what is in the way. */}
      {snap.note && LOGIN.includes(snap.provider) && <ConnectButton provider={snap.provider} />}
    </div>
  )
}
