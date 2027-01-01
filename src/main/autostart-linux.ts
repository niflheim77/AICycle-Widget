import fs from 'fs'
import os from 'os'
import path from 'path'

// Electron's login-item API covers Windows and macOS only. Linux desktops start
// whatever has an entry in ~/.config/autostart.

/** Quote a path for an Exec= line. Special characters are escaped inside the quotes, the
 *  file format then wants every backslash doubled, and a percent sign would introduce a
 *  field code unless doubled too. */
function execPath(file: string): string {
  const quoted = file.replace(/(["`$\\])/g, '\\$1')
  return `"${quoted.replace(/\\/g, '\\\\').replace(/%/g, '%%')}"`
}

export function autostartFile(): string {
  const config = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config')
  return path.join(config, 'autostart', 'aicycle-widget.desktop')
}

/** An AppImage runs from a temporary mount, so it is started by its own path instead. */
export function setLinuxAutostart(enabled: boolean, app = process.env.APPIMAGE || process.execPath): void {
  const file = autostartFile()
  if (!enabled) {
    fs.rmSync(file, { force: true })
    return
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, [
    '[Desktop Entry]',
    'Type=Application',
    'Name=AICycle Widget',
    `Exec=${execPath(app)}`,
    'Terminal=false',
    ''
  ].join('\n'))
}
