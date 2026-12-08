// MIRAI desktop app: the same offline app as /app/, in its own window with its own icon.
// Data stays in this app's own storage on this computer (back it up from Settings).
const { app, BrowserWindow, Menu, shell, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

// Tests only: run against a separate, empty storage folder so a real install is never touched.
if (process.env.MIRAI_USER_DATA) app.setPath('userData', process.env.MIRAI_USER_DATA);
if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null;

// Saves go straight to files: written, flushed to the disk, then swapped in, before the app continues.
// A power cut mid-save leaves the previous file whole.
function diskFile(name) {
    if (!/^[a-z0-9_-]{1,64}$/i.test(name)) throw new Error('bad name');
    return path.join(app.getPath('userData'), 'mirai-data', name + '.json');
}
ipcMain.on('mirai-disk', (e, op, name, value) => {
    try {
        const file = diskFile(name);
        if (op === 'read') { e.returnValue = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null; return; }
        if (op === 'remove') { fs.rmSync(file, { force: true }); e.returnValue = true; return; }
        if (op === 'write') {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            const tmp = file + '.tmp', fd = fs.openSync(tmp, 'w');
            try { fs.writeSync(fd, String(value)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
            fs.renameSync(tmp, file);
            e.returnValue = true; return;
        }
        e.returnValue = null;
    } catch (err) { e.returnValue = op === 'read' ? null : false; }
});
function create() {
    win = new BrowserWindow({
        width: 1366, height: 860, minWidth: 900, minHeight: 600,
        title: 'MIRAI', backgroundColor: '#ffffff', autoHideMenuBar: true, show: false,
        icon: path.join(__dirname, 'app', 'images', 'icon-512.png'),
        webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
    });
    Menu.setApplicationMenu(null);
    win.loadFile(path.join(__dirname, 'app', 'index.html'));
    win.once('ready-to-show', () => { win.maximize(); win.show(); });
    // Links to the website (buy, help) open in the normal browser, never inside the app.
    win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e, url) => {
        if (/^https?:/.test(url)) { e.preventDefault(); shell.openExternal(url); }
    });
    win.webContents.on('before-input-event', (e, input) => {
        if (input.type === 'keyDown' && (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r'))) win.webContents.reload();
        if (input.type === 'keyDown' && input.key === 'F11') win.setFullScreen(!win.isFullScreen());
    });
}
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(create);
app.on('window-all-closed', () => app.quit());
