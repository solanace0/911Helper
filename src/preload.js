const { contextBridge, ipcRenderer: r } = require('electron');
const i = (n) => (...a) => r.invoke(n, ...a);
contextBridge.exposeInMainWorld('api', { win: i('win'), getCfg: i('cfg:get'), setCfg: i('cfg:set'), capture: i('capture'),
  process: i('process'), history: i('history'), openFolder: i('openFolder'), exportAs: i('export'), shortcut: i('shortcut'), diag: i('diag') });
