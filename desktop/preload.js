// Gives the app a way to save straight to a file (see app/js/kv.js). Nothing else is exposed.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('miraiDisk', {
    read: (name) => ipcRenderer.sendSync('mirai-disk', 'read', String(name)),
    write: (name, value) => ipcRenderer.sendSync('mirai-disk', 'write', String(name), String(value)),
    remove: (name) => ipcRenderer.sendSync('mirai-disk', 'remove', String(name))
});
