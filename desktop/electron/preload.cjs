const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('devusDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  launchMinecraft: (payload) => ipcRenderer.invoke('devus:launch-minecraft', payload),
  checkGithubUpdate: (repo) => ipcRenderer.invoke('devus:check-github-update', repo),
  onLaunchProgress: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('devus:launch-progress', handler);
    return () => ipcRenderer.removeListener('devus:launch-progress', handler);
  },
});
