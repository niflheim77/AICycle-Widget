// Tiny i18n shared by the main and renderer processes. Each process sets its
// own `currentLang` (detected from the OS locale in main, passed to renderer).

export type Lang = 'en' | 'ko'

export function detectLang(locale: string | undefined): Lang {
  return (locale ?? '').toLowerCase().startsWith('ko') ? 'ko' : 'en'
}

const messages: Record<Lang, Record<string, string>> = {
  ko: {
    // window labels — kept short/English in both languages
    'w.5h': '5H',
    'w.7d': '7D',
    'w.7dOpus': '7D Opus',
    'w.5hLocal': '5H·local',
    'w.7dLocal': '7D·local',
    // window bar — compact/English in both languages
    'bar.usedPct': '{0}%',
    'bar.refreshAt': '{0} reset',
    'bar.timeLeft': '{0} left',
    'bar.tokens': '{0} tok',
    // countdown — compact/English in both languages
    'cd.soon': 'now',
    'cd.dh': '{0}d {1}h',
    'cd.hm': '{0}h {1}m',
    'cd.m': '{0}m',
    'cd.none': '—',
    // cards / buttons
    'btn.login': '{0} 로그인 (한 번만)',
    'btn.loggingIn': '로그인 창에서 진행…',
    'btn.back': '뒤로',
    'login.title': '{0} 로그인',
    'toggle.on': '{0} 켜기',
    'toggle.off': '{0} 끄기',
    'badge.cached': '캐시',
    'badge.local': '로컬',
    'density.toCompact': '컴팩트 모드로',
    'density.toSuper': '슈퍼 컴팩트로',
    'density.toNormal': '일반 모드로',
    'compact.login': '로그인',
    'compact.noData': '없음',
    'compact.tokens': 'tok',
    'state.loading': '로딩…',
    'state.noData': '데이터 없음',
    'state.noProviders': '표시할 프로바이더가 없습니다. 위에서 켜주세요.',
    'state.collectError': '수집 오류: {0}',
    'state.lastValue': '갱신 실패 — 마지막 값',
    'state.retrying': '갱신 실패 — 다시 시도 중',
    // detail
    'detail.extraTitle': '추가 사용량 (Extra usage)',
    'detail.prepaid': '선불 잔액: {0}',
    'detail.overageOff': '추가 과금 비활성 또는 데이터 없음',
    // tray
    'tray.refresh': '새로고침',
    'menu.providerBar': '프로바이더 바',
    'tray.settings': '설정',
    'tray.onTop': '항상 위',
    'tray.startup': 'Windows 시작 시 자동 실행',
    'tray.claudeLogout': 'Claude 로그아웃',
    'tray.quit': '종료',
    // both menus and the settings screen
    'version.new': '새 버전 {0}',
    // settings screen
    'settings.title': '설정',
    'settings.onTop': '항상 위에 표시',
    'settings.startup': '컴퓨터 시작 시 자동 실행',
    'settings.use24h': '24시간 형식',
    'settings.refresh': '새로고침 주기',
    'settings.checkVersion': '새 버전 확인',
    'settings.refreshNow': '지금 새로고침',
    'settings.claudeLogout': 'Claude 로그아웃',
    'settings.grokLogout': 'Grok 로그아웃',
    'settings.quit': '종료',
    // claude notes
    'w.grok': 'Grok',
    'grok.loginPrompt': 'grok.com에 로그인하면 사용량(%)이 표시됩니다',
    'grok.sessionExpired': 'grok.com 세션 만료 — 다시 로그인하세요',
    'grok.model': '모델: {0}',
    'grok.queries': '사용한 쿼리: {0}',
    'claude.loginPrompt': 'claude.ai에 로그인하면 사용량(%)이 표시됩니다',
    'claude.sessionExpired': 'claude.ai 세션 만료 — 다시 로그인하세요',
    // codex
    'codex.loginNeeded': 'ChatGPT 로그인 필요 (공식 % 표시)',
    'codex.expired': '로그인 만료 — Codex를 한 번 실행하세요',
    'codex.noData': 'Codex 데이터 없음 또는 읽기 실패',
    'codex.account': '계정: {0}',
    'codex.creditsUnlimited': '크레딧: 무제한',
    'codex.creditBalance': '크레딧 잔액: {0}',
    'codex.creditNone': ' (없음)',
    'codex.resetCredits': '리셋 크레딧: {0}개',
    'claude.resetTickets': '리셋권: {0}/{1}개 남음',
    'claude.resetExpires': '{0} 만료',
    'claude.cloudCredits': '클라우드 세션 크레딧: {0} 중 {1} 남음',
    'codex.localTokens5h': '로컬 토큰 (5시간): {0}',
    'codex.localTokens7d': '로컬 토큰 (주간): {0}',
    // gemini, read through Antigravity
    'ag.install': 'Antigravity를 설치하거나 업데이트하세요',
    'ag.signIn': 'Antigravity에서 로그인하세요',
    'ag.models': '모델: {0}'
  },
  en: {
    'w.5h': '5H',
    'w.7d': '7D',
    'w.7dOpus': '7D Opus',
    'w.5hLocal': '5H·local',
    'w.7dLocal': '7D·local',
    'bar.usedPct': '{0}%',
    'bar.refreshAt': '{0} reset',
    'bar.timeLeft': '{0} left',
    'bar.tokens': '{0} tok',
    'cd.soon': 'now',
    'cd.dh': '{0}d {1}h',
    'cd.hm': '{0}h {1}m',
    'cd.m': '{0}m',
    'cd.none': '—',
    'btn.login': 'Log in to {0} (once)',
    'btn.loggingIn': 'Continue in login window…',
    'btn.back': 'Back',
    'login.title': 'Log in to {0}',
    'toggle.on': 'Turn on {0}',
    'toggle.off': 'Turn off {0}',
    'badge.cached': 'cached',
    'badge.local': 'local',
    'density.toCompact': 'Switch to compact',
    'density.toSuper': 'Switch to super compact',
    'density.toNormal': 'Switch to normal',
    'compact.login': 'Log in',
    'compact.noData': 'No data',
    'compact.tokens': 'tok',
    'state.loading': 'Loading…',
    'state.noData': 'No data',
    'state.noProviders': 'No providers to show. Enable one above.',
    'state.collectError': 'Collection failed: {0}',
    'state.lastValue': 'Update failed — last value',
    'state.retrying': 'Update failed — retrying',
    'detail.extraTitle': 'Extra usage',
    'detail.prepaid': 'Prepaid balance: {0}',
    'detail.overageOff': 'Overage disabled or no data',
    'tray.refresh': 'Refresh',
    'menu.providerBar': 'Provider bar',
    'tray.settings': 'Settings',
    'tray.onTop': 'Always on top',
    'tray.startup': 'Launch at startup',
    'tray.claudeLogout': 'Log out of Claude',
    'tray.quit': 'Quit',
    'version.new': 'New version {0}',
    'settings.title': 'Settings',
    'settings.onTop': 'Always on top',
    'settings.startup': 'Launch at startup',
    'settings.use24h': '24-hour time',
    'settings.refresh': 'Refresh interval',
    'settings.checkVersion': 'Check for new versions',
    'settings.refreshNow': 'Refresh now',
    'settings.claudeLogout': 'Log out of Claude',
    'settings.grokLogout': 'Log out of Grok',
    'settings.quit': 'Quit',
    'w.grok': 'Grok',
    'grok.loginPrompt': 'Log in to grok.com to see usage (%)',
    'grok.sessionExpired': 'grok.com session expired — log in again',
    'grok.model': 'Model: {0}',
    'grok.queries': 'Queries used: {0}',
    'claude.loginPrompt': 'Log in to claude.ai to see usage (%)',
    'claude.sessionExpired': 'claude.ai session expired — log in again',
    'codex.loginNeeded': 'ChatGPT login required (for official %)',
    'codex.expired': 'Sign-in expired — run Codex once',
    'codex.noData': 'No Codex data or read failed',
    'codex.account': 'Account: {0}',
    'codex.creditsUnlimited': 'Credits: unlimited',
    'codex.creditBalance': 'Credit balance: {0}',
    'codex.creditNone': ' (none)',
    'codex.resetCredits': 'Reset credits: {0}',
    'claude.resetTickets': 'Limit resets: {0} of {1} left',
    'claude.resetExpires': 'expires {0}',
    'claude.cloudCredits': 'Cloud session credits: {1} of {0} left',
    'codex.localTokens5h': 'Local tokens (5h): {0}',
    'codex.localTokens7d': 'Local tokens (weekly): {0}',
    'ag.install': 'Install or update Antigravity',
    'ag.signIn': 'Sign in to Antigravity',
    'ag.models': 'Models: {0}'
  }
}

let currentLang: Lang = 'en'

export function setLang(l: Lang) { currentLang = l }
export function getLang(): Lang { return currentLang }
export function localeTag(): string { return currentLang === 'ko' ? 'ko-KR' : 'en-US' }

export function t(key: string, ...args: Array<string | number>): string {
  let s = messages[currentLang][key] ?? messages.en[key] ?? key
  args.forEach((a, i) => { s = s.replace(`{${i}}`, String(a)) })
  return s
}
