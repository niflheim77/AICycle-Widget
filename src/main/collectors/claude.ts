import { claudeLoginOpen, collectClaudeWeb, hasSession } from './claude-web'
import { sessionCollector } from './session-collector'

// Claude shows usage ONLY when logged in (claude.ai sessionKey → 남은 %).
// Not logged in → just a login button, nothing else.
export const collectClaude = sessionCollector({
  id: 'claude',
  interval: 25 * 1000,
  signedIn: hasSession,
  loggingIn: claudeLoginOpen,
  prompt: 'claude.loginPrompt',
  expired: 'claude.sessionExpired',
  fetch: collectClaudeWeb
})
