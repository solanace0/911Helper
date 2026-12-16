const { contextBridge, ipcRenderer: r } = require('electron');
const i = (n) => (...a) => r.invoke(n, ...a);
contextBridge.exposeInMainWorld('api', { win: i('win'), getCfg: i('cfg:get'), setCfg: i('cfg:set'), capture: i('capture'),
  process: i('process'), history: i('history'), openFolder: i('openFolder'), shortcut: i('shortcut'), diag: i('diag'), windows: i('windows'), clip: i('clip'),
  scanStart: i('scan:start'), scanCancel: i('scan:cancel'), onScan: f => r.on('scan:progress', (_, o) => f(o)), uiaProbe: i('uia:probe'), scanProbe: i('scan:probe'), debugFolder: i('scan:debugfolder'),
  dbMonth: i('db:month'), dbView: i('db:view'), dbStatus: i('db:status'), dbApply: i('db:apply'), dbPending: i('db:pending'), dbRetry: i('db:retry'), dbDiscard: i('db:discard'),
  dbManual: i('db:manual'), dbClear: i('db:clear'), dbOps: i('db:ops'), tableXlsx: i('table:xlsx'), dbOp: i('db:op'), dbRestorePreview: i('db:restorePreview'), dbRestore: i('db:restore'),
  groups: () => r.invoke('cfg:get').then(c => c.groups) });
