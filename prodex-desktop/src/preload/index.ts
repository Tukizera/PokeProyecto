import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

const api = {
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  },
  db: {
    usageStats: (regulation: string) =>
      ipcRenderer.invoke('db:usageStats', regulation),
    pokemonBuilds: (pokemonName: string, regulation: string) =>
      ipcRenderer.invoke('db:pokemonBuilds', pokemonName, regulation),
    tournamentTeams: (regulation: string, limit: number) =>
      ipcRenderer.invoke('db:tournamentTeams', regulation, limit),
    teamCompositions: (regulation: string, limit: number) =>
      ipcRenderer.invoke('db:teamCompositions', regulation, limit),
    pokemonUsage: (pokemonName: string, regulation: string) =>
      ipcRenderer.invoke('db:pokemonUsage', pokemonName, regulation),
    pokemonDefaultSet: (pokemonName: string, regulation: string) =>
      ipcRenderer.invoke('db:pokemonDefaultSet', pokemonName, regulation),
    championsStats: (pokemonName: string, regulation: string) =>
      ipcRenderer.invoke('db:championsStats', pokemonName, regulation),
  },
  turnAssistant: {
    analyze: (payload: unknown, useMl = false) =>
      ipcRenderer.invoke('turn-assistant:analyze', payload, useMl),
  },
  groq: {
    chat: (apiKey: string, body: unknown) => ipcRenderer.invoke('groq:chat', apiKey, body),
  },
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore
  window.electron = electronAPI
  // @ts-ignore
  window.api = api
}
