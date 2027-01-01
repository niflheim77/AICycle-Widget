import { useState } from 'react'
import type { ProviderId } from '../types'
import { PROVIDER_META } from '../lib'
import { t } from '../../shared/i18n'

/** Opens the provider's login window. Shown on the card and in the detail view, which
 *  is where the compact layouts lead. */
export function ConnectButton({ provider }: { provider: ProviderId }) {
  const [busy, setBusy] = useState(false)
  const meta = PROVIDER_META[provider]
  return (
    <div className="connect">
      <button
        className="login-btn"
        style={provider === 'grok' ? { background: meta.color, color: '#1a1a1f' } : undefined}
        disabled={busy}
        onClick={async (e) => {
          e.stopPropagation()
          setBusy(true)
          try { await window.aicycle.login(provider) } finally { setBusy(false) }
        }}
      >
        {busy ? t('btn.loggingIn') : t('btn.login', meta.name)}
      </button>
    </div>
  )
}
