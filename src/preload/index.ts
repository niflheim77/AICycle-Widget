import { contextBridge, ipcRenderer } from 'electron'

const api = {
  getLang: () => ipcRenderer.invoke('get-lang'),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  getSnapshots: () => ipcRenderer.invoke('get-snapshots'),
  refresh: () => ipcRenderer.invoke('refresh'),
  setEnabled: (provider: string, enabled: boolean) =>
    ipcRenderer.invoke('set-enabled', provider, enabled),
  patchSettings: (patch: Record<string, unknown>) =>
    ipcRenderer.invoke('patch-settings', patch),
  autosize: (width: number, height: number) => ipcRenderer.send('autosize', width, height),
  login: (provider: string) => ipcRenderer.invoke('login', provider),
  logout: (provider: string) => ipcRenderer.invoke('logout', provider),
  getNewVersion: () => ipcRenderer.invoke('get-new-version'),
  openReleases: () => ipcRenderer.send('open-releases'),
  quit: () => ipcRenderer.send('quit'),
  onSnapshots: (cb: (data: any) => void) => {
    const listener = (_e: unknown, data: any) => cb(data)
    ipcRenderer.on('snapshots', listener)
    return () => ipcRenderer.removeListener('snapshots', listener)
  },
  onSettings: (cb: (s: any) => void) => {
    const listener = (_e: unknown, s: any) => cb(s)
    ipcRenderer.on('settings', listener)
    return () => ipcRenderer.removeListener('settings', listener)
  },
  onNewVersion: (cb: (version: any) => void) => {
    const listener = (_e: unknown, version: any) => cb(version)
    ipcRenderer.on('new-version', listener)
    return () => ipcRenderer.removeListener('new-version', listener)
  },
  onOpenSettings: (cb: () => void) => {
    const listener = () => cb()
    ipcRenderer.on('open-settings', listener)
    return () => ipcRenderer.removeListener('open-settings', listener)
  }
}

contextBridge.exposeInMainWorld('aicycle', api)
export type AicycleApi = typeof api
