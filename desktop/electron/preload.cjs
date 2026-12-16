const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('devusDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  launchMinecraft: (payload) => ipcRenderer.invoke('devus:launch-minecraft', payload),
  checkGithubUpdate: (repo) => ipcRenderer.invoke('devus:check-github-update', repo),
});
