import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { autostartFile, setLinuxAutostart } from './autostart-linux'

let config: string
beforeEach(() => {
  config = fs.mkdtempSync(path.join(os.tmpdir(), 'autostart-'))
  vi.stubEnv('XDG_CONFIG_HOME', config)
})
afterEach(() => {
  vi.unstubAllEnvs()
  fs.rmSync(config, { recursive: true, force: true })
})

const exec = () => fs.readFileSync(autostartFile(), 'utf8').split('\n').find((l) => l.startsWith('Exec='))

describe('setLinuxAutostart', () => {
  it('writes an entry the desktop will start, and takes it away again', () => {
    setLinuxAutostart(true, '/opt/AICycle Widget/aicycle-widget')
    expect(fs.readFileSync(autostartFile(), 'utf8')).toMatch(/^\[Desktop Entry\]\nType=Application\n/)
    expect(exec()).toBe('Exec="/opt/AICycle Widget/aicycle-widget"')
    setLinuxAutostart(false)
    expect(fs.existsSync(autostartFile())).toBe(false)
  })

  it('has nothing to do when it was never switched on', () => {
    expect(() => setLinuxAutostart(false)).not.toThrow()
  })

  it('starts an AppImage by its own path, not by where it is mounted', () => {
    vi.stubEnv('APPIMAGE', '/home/me/Apps/AICycle-Widget-x86_64.AppImage')
    setLinuxAutostart(true)
    expect(exec()).toBe('Exec="/home/me/Apps/AICycle-Widget-x86_64.AppImage"')
  })

  // `$` needs a backslash inside the quotes, which the file format wants doubled.
  it('escapes what a desktop entry treats as special', () => {
    setLinuxAutostart(true, '/home/me/50% $off/app')
    expect(exec()).toBe('Exec="/home/me/50%% \\\\$off/app"')
  })
})
