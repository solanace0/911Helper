// Імітує середовище Electron для воркерів tesseract.js (process.versions.electron) — саме тут раніше падало «Only absolute URLs are supported»
try { Object.defineProperty(process.versions, 'electron', { value: '33.0.0', enumerable: true }); } catch (e) { console.error('defprop failed', e.message); }
