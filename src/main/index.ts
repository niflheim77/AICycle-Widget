import { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, powerMonitor, screen, shell } from 'electron'
import path from 'path'
import { getSettings, setEnabled, patchSettings, getHome, saveHome, Settings } from './settings'
import {
  startPolling, stopPolling, schedulePolling, pollOnce, providerSwitched, repoll, getLastSnapshots, setWidgetWindow
} from './poller'
import { ProviderId } from './collectors/types'
import { PROVIDER_IDS, PROVIDER_NAMES } from '../shared/providers'
import { loginClaude, clearSession } from './collectors/claude-web'
import { loginGrok, clearGrokSession } from './collectors/grok-web'
import { forget } from './collectors/last-good'
import { Rect, isReachable, placeWidget } from './placement'
import {
  RELEASES_PAGE, getNewVersion, onNewVersion, startVersionChecks, stopVersionChecks, versionCheckSwitched
} from './version-check'
import { setLinuxAutostart } from './autostart-linux'
import { setLang, detectLang, getLang, t } from '../shared/i18n'

let win: BrowserWindow | null = null
let tray: Tray | null = null

// Width is measured from content like height. Normal mode pins itself to 300 in
// CSS; compact mode reports whatever its row needs, floored by the title bar.
const WIDGET_W = 254
const WIDGET_MIN_W = 120
const WIDGET_MAX_W = 420
// Low enough for compact mode (one row, possibly a single provider). Normal mode
// always renders taller than this, so autosize still fits content in both modes.
const WIDGET_MIN_H = 70
const WIDGET_MAX_H = 900
// Dev: <root>/resources. Packaged: extraResources at process.resourcesPath/resources.
const ICON_PATH = app.isPackaged
  ? path.join(process.resourcesPath, 'resources', 'icon.png')
  : path.join(__dirname, '../../resources/icon.png')

function loadIcon() {
  const img = nativeImage.createFromPath(ICON_PATH)
  return img.isEmpty() ? nativeImage.createEmpty() : img
}

/** Register/unregister the app as a login item.
 *  Only writes when the state actually changes: re-asserting on every launch makes
 *  unsigned/translocated macOS builds log "Unable to set login item: Operation not
 *  permitted" even when nothing needs doing. */
function applyLaunchAtStartup(enabled: boolean) {
  // A development run shares its settings with the installed app, and would sign up the
  // bare Electron binary to start with the computer.
  if (!app.isPackaged) return
  try {
    if (process.platform === 'linux') {
      setLinuxAutostart(enabled)
      return
    }
    if (app.getLoginItemSettings().openAtLogin === enabled) return
    app.setLoginItemSettings({ openAtLogin: enabled, args: [] })
  } catch { /* unsupported on this platform */ }
}

/** Heads both menus while a newer release is out. */
function newVersionItems(): Electron.MenuItemConstructorOptions[] {
  const version = getNewVersion()
  return version ? [{ label: t('version.new', version), click: openReleases }, { type: 'separator' }] : []
}

function openReleases(): void {
  shell.openExternal(RELEASES_PAGE).catch(() => { /* no browser to open it with */ })
}

/** Right-click menu on the widget itself. The provider bar is the thing people
 *  set once and then stop touching, so it lives here rather than taking up a
 *  row — and here is also how you get it back once hidden. */
function popupWidgetMenu() {
  if (!win || win.isDestroyed()) return
  const s = getSettings()
  Menu.buildFromTemplate([
    ...newVersionItems(),
    ...PROVIDER_IDS.map((id) => ({
      label: PROVIDER_NAMES[id],
      type: 'checkbox' as const,
      checked: s.enabledProviders[id],
      click: () => toggleProvider(id, !s.enabledProviders[id])
    })),
    { type: 'separator' },
    {
      label: t('menu.providerBar'),
      type: 'checkbox',
      checked: s.showToggles,
      click: () => applySettings({ showToggles: !s.showToggles })
    },
    { type: 'separator' },
    { label: t('tray.settings'), click: () => openSettings() },
    { label: t('tray.refresh'), click: () => void pollOnce(true) },
    { type: 'separator' },
    { label: t('tray.quit'), click: () => app.quit() }
  ]).popup({ window: win })
}

/** Persist a settings change made outside the renderer and push it back, so the
 *  window re-renders instead of drifting from what is stored. */
function applySettings(patch: Partial<Settings>): void {
  push('settings', patchSettings(patch))
}

/** Same, for a provider switch — which also has to start or stop collecting it,
 *  exactly as the in-app toggle does. */
function toggleProvider(id: ProviderId, enabled: boolean): void {
  push('settings', setEnabled(id, enabled))
  providerSwitched(id, enabled)
}

function push(channel: 'settings' | 'new-version', data: unknown): void {
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) {
    win.webContents.send(channel, data)
  }
}

function rebuildTrayMenu() {
  if (!tray) return
  const menu = Menu.buildFromTemplate([
    ...newVersionItems(),
    { label: t('tray.settings'), click: () => openSettings() },
    { label: t('tray.refresh'), click: () => void pollOnce(true) },
    { type: 'separator' },
    { label: t('tray.quit'), click: () => app.quit() }
  ])
  tray.setContextMenu(menu)
}

/** Bring the widget up. Closing its window (Alt+F4) leaves the app running in the tray,
 *  so there may be no window left to show. */
function showWidget(): BrowserWindow {
  if (!win || win.isDestroyed()) return createWindow()
  if (win.isMinimized()) win.restore()
  if (!onScreen(win.getBounds())) win.center()
  win.show()
  return win
}

/** False for a spot on a monitor that is gone, or outside the current resolution. */
function onScreen(spot: Rect): boolean {
  return isReachable(spot, screen.getAllDisplays().map((d) => d.bounds))
}

function openSettings() {
  const existed = !!win && !win.isDestroyed()
  const w = showWidget()
  if (existed) w.webContents.send('open-settings')
  else w.webContents.once('did-finish-load', () => w.webContents.send('open-settings'))
}

// Where the user left the widget, and its size at that moment. Everything that changes
// the size works from this spot, so the widget comes back to it by itself.
let home: Rect | null = null
/** Where we last put the window ourselves, to tell our own moves from the user's. */
let placed: { x: number; y: number } | null = null
let placing = false
let saveTimer: NodeJS.Timeout | null = null
/** The size the content last asked for. */
let wanted = { width: WIDGET_W, height: WIDGET_MIN_H }

function fitWidget(w: BrowserWindow): void {
  if (w.isMinimized()) return // done on restoring: a minimized window would be misplaced
  const { width, height } = wanted
  const [curW, curH] = w.getSize()
  if (Math.abs(curW - width) <= 1 && Math.abs(curH - height) <= 1) return
  home ??= w.getNormalBounds()
  const area = screen.getDisplayMatching(home).workArea
  placing = true
  w.setContentBounds({ ...placeWidget(home, width, height, area), width, height })
  placing = false
  placed = w.getNormalBounds()
}

function onWidgetMoved(w: BrowserWindow): void {
  if (placing || w.isDestroyed() || w.isMinimized()) return
  const now = w.getNormalBounds()
  // Some platforms report our own move late, or a pixel off on a scaled display.
  if (placed && Math.abs(now.x - placed.x) <= 2 && Math.abs(now.y - placed.y) <= 2) return
  placed = null
  home = now
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(saveHomeNow, 500)
}

function saveHomeNow(): void {
  if (!saveTimer) return
  clearTimeout(saveTimer)
  saveTimer = null
  try { if (home) saveHome(home) } catch { /* file busy: the next move saves it */ }
}

function createWindow(): BrowserWindow {
  const saved = home ?? getHome()
  home = saved && onScreen(saved) ? saved : null
  const w = new BrowserWindow({
    ...(home ? { x: home.x, y: home.y } : {}), // centred the first time
    width: WIDGET_W,
    height: WIDGET_MIN_H,
    frame: false,
    resizable: true,
    useContentSize: true,
    transparent: true,
    icon: loadIcon(),
    skipTaskbar: false,
    fullscreenable: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  win = w
  placed = null
  applyOnTop()
  setWidgetWindow(w)
  w.on('move', () => onWidgetMoved(w))
  w.on('restore', () => fitWidget(w))
  w.on('closed', () => {
    if (win !== w) return
    win = null
    setWidgetWindow(null)
  })
  w.webContents.on('context-menu', () => popupWidgetMenu())

  if (process.env['ELECTRON_RENDERER_URL']) {
    w.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    w.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
  return w
}

/** Login windows open right now. The widget steps down meanwhile: floating above
 *  everything, it would sit in the middle of the page being typed into. */
let logins = 0

function applyOnTop(): void {
  if (!win) return
  const on = getSettings().alwaysOnTop && logins === 0
  win.setAlwaysOnTop(on, 'floating')
  // On Windows that level means right behind the taskbar. While a full-screen app is in
  // front the taskbar is not on top itself, and neither is anything placed behind it.
  if (on && !win.isAlwaysOnTop()) win.setAlwaysOnTop(true, 'pop-up-menu')
}

async function login(provider: ProviderId): Promise<boolean> {
  logins++
  applyOnTop()
  let ok = false
  try {
    ok = provider === 'grok' ? await loginGrok() : await loginClaude()
  } finally {
    logins--
    applyOnTop()
  }
  if (ok) await repoll(provider)
  return ok
}

function createTray() {
  const img = loadIcon().resize({ width: 16, height: 16 })
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img)
  tray.setToolTip('AICycle Widget')
  rebuildTrayMenu()
  tray.on('click', () => {
    if (win && !win.isDestroyed() && win.isVisible() && !win.isMinimized()) win.hide()
    else showWidget()
  })
}

function registerIpc() {
  ipcMain.handle('get-lang', () => getLang())
  ipcMain.handle('get-settings', () => getSettings())
  ipcMain.handle('get-snapshots', () => getLastSnapshots())
  ipcMain.handle('refresh', () => pollOnce(true))
  ipcMain.handle('set-enabled', (_e, provider: ProviderId, enabled: boolean) => {
    const s = setEnabled(provider, enabled)
    providerSwitched(provider, enabled)
    return s
  })
  ipcMain.handle('patch-settings', (_e, patch) => {
    const s = patchSettings(patch)
    if (Object.prototype.hasOwnProperty.call(patch, 'launchAtStartup')) {
      applyLaunchAtStartup(s.launchAtStartup)
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'alwaysOnTop')) applyOnTop()
    if (Object.prototype.hasOwnProperty.call(patch, 'refreshSeconds')) schedulePolling()
    if (Object.prototype.hasOwnProperty.call(patch, 'checkVersion')) versionCheckSwitched(s.checkVersion)
    return s
  })
  ipcMain.handle('get-new-version', () => getNewVersion())
  ipcMain.on('open-releases', () => openReleases())
  ipcMain.handle('login', (_e, provider: ProviderId) => login(provider))
  ipcMain.handle('logout', async (_e, provider: ProviderId) => {
    await (provider === 'grok' ? clearGrokSession() : clearSession())
    forget(provider)
    await repoll(provider)
    return true
  })
  ipcMain.on('autosize', (_e, width: number, height: number) => {
    wanted = {
      width: Math.min(Math.max(Math.round(width), WIDGET_MIN_W), WIDGET_MAX_W),
      height: Math.min(Math.max(Math.round(height), WIDGET_MIN_H), WIDGET_MAX_H)
    }
    if (win && !win.isDestroyed()) fitWidget(win)
  })
  ipcMain.on('quit', () => app.quit())
}

function start() {
  setLang(detectLang(process.env['FORCE_LANG'] || app.getLocale()))
  registerIpc()
  createWindow()
  createTray()
  // Keep the OS login-item registration in sync with the saved preference.
  applyLaunchAtStartup(getSettings().launchAtStartup)
  startPolling()
  onNewVersion((version) => {
    rebuildTrayMenu()
    push('new-version', version)
  })
  startVersionChecks()
  registerPowerHandlers()
  // macOS: a click on the Dock icon. The hidden collector windows count as windows too,
  // so "no windows left" is not what to look for here.
  app.on('activate', () => showWidget())
  app.on('second-instance', () => showWidget())
}

// There is nothing to spell-check here, yet Electron has each session download a
// dictionary from Google first (11 MB for Korean). Switching the checker off does not
// prevent that, leaving it without a language does.
app.on('session-created', (ses) => ses.setSpellCheckerLanguages([]))

// One widget is enough: starting it again brings up the one already running. A
// development run is let through, since it would otherwise lose out to the installed app.
if (app.isPackaged && !app.requestSingleInstanceLock()) app.quit()
else app.whenReady().then(start)

// Sleep/wake handling. The hidden collector windows hold remote pages (claude.ai,
// chatgpt.com); across a suspend their render processes can be reaped while the
// BrowserWindow objects survive, and the poll that fires immediately on wake then
// touches dead renderers. stopPolling tears them down before sleeping; they are rebuilt
// after, giving the network a few seconds to come back first.
const RESUME_DELAY_MS = 5000
let resumeTimer: NodeJS.Timeout | null = null

function registerPowerHandlers() {
  powerMonitor.on('suspend', () => {
    if (resumeTimer) { clearTimeout(resumeTimer); resumeTimer = null }
    stopPolling()
    stopVersionChecks()
  })
  powerMonitor.on('resume', () => {
    stopPolling() // anything left from before the sleep is suspect
    if (resumeTimer) clearTimeout(resumeTimer)
    resumeTimer = setTimeout(() => {
      resumeTimer = null
      startPolling()
      startVersionChecks()
    }, RESUME_DELAY_MS)
  })
}

app.on('window-all-closed', () => {
  // Keep running in tray; quit only on explicit action.
})

app.on('before-quit', () => {
  saveHomeNow()
  stopPolling()
})
