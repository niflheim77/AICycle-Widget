import { BrowserWindow } from 'electron'

interface LoginPage {
  /** Session partition the login is stored in; also identifies the window. */
  partition: string
  url: string
  title: string
  width: number
  height: number
}

const open = new Map<string, { win: BrowserWindow; result: Promise<boolean> }>()

export function loginOpen(partition: string): boolean {
  return open.has(partition)
}

/** Show a provider's own login page. `watch` calls `done` once the login has gone
 *  through and returns a cleanup function; closing the window before that resolves
 *  false. Asking again while the window is open brings it forward, not up twice. */
export function openLoginWindow(
  page: LoginPage,
  watch: (win: BrowserWindow, done: () => void) => () => void
): Promise<boolean> {
  const current = open.get(page.partition)
  if (current) {
    current.win.show()
    current.win.focus()
    return current.result
  }

  const win = new BrowserWindow({
    width: page.width,
    height: page.height,
    title: page.title,
    webPreferences: { partition: page.partition }
  })
  const result = new Promise<boolean>((resolve) => {
    let ok = false
    const stop = watch(win, () => {
      ok = true
      if (!win.isDestroyed()) win.destroy()
    })
    win.on('closed', () => {
      stop()
      open.delete(page.partition)
      resolve(ok)
    })
  })
  open.set(page.partition, { win, result })
  win.loadURL(page.url).catch(() => { /* the window shows the browser's own error page */ })
  return result
}
