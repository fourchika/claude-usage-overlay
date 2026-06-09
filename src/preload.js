'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlay', {
  onUsage: (cb) => {
    const h = (_e, data) => cb(data);
    ipcRenderer.on('usage:update', h);
    return () => ipcRenderer.removeListener('usage:update', h);
  },
  onGlassMode: (cb) => {
    const h = (_e, data) => cb(data);
    ipcRenderer.on('glass:mode', h);
    return () => ipcRenderer.removeListener('glass:mode', h);
  },
  onViewMode: (cb) => {
    const h = (_e, data) => cb(data);
    ipcRenderer.on('view:mode', h);
    return () => ipcRenderer.removeListener('view:mode', h);
  },
  getUsage: () => ipcRenderer.invoke('usage:get'),
  quit: () => ipcRenderer.send('app:quit'),
  hide: () => ipcRenderer.send('window:hide'),
  cycleGlass: () => ipcRenderer.send('glass:cycle'),
  toggleCompact: () => ipcRenderer.send('view:toggleCompact'),
  nudge: (dx, dy) => ipcRenderer.send('window:nudge', { dx, dy }),
});
