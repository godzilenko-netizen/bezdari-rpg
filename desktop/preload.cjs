const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bezdariNative', {
  isDesktopExe: true,
  quitApp: () => ipcRenderer.invoke('bezdari:quit'),
  setFullscreen: (enabled) => ipcRenderer.invoke('bezdari:set-fullscreen', enabled),
  loadSettings: () => ipcRenderer.invoke('bezdari:load-settings'),
  saveSettings: (data) => ipcRenderer.invoke('bezdari:save-settings', data),
  loadCharacterSave: () => ipcRenderer.invoke('bezdari:load-character'),
  saveCharacterSave: (snapshot) => ipcRenderer.invoke('bezdari:save-character', snapshot),
  deleteCharacterSave: () => ipcRenderer.invoke('bezdari:delete-character'),
  appendLog: (line) => ipcRenderer.send('bezdari:append-log', line),
});
