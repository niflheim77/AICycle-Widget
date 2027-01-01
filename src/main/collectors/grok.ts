import { collectGrokWeb, grokLoginOpen, hasGrokSession } from './grok-web'
import { sessionCollector } from './session-collector'

// Grok has no local logs, so everything comes from the grok.com session.
// Not logged in -> a login button, same as Claude.
export const collectGrok = sessionCollector({
  id: 'grok',
  interval: 50 * 1000, // short of the default one-minute poll, which would skip every other one
  signedIn: hasGrokSession,
  loggingIn: grokLoginOpen,
  prompt: 'grok.loginPrompt',
  expired: 'grok.sessionExpired',
  fetch: collectGrokWeb
})
