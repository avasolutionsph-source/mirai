// MIRAI desktop app: the same offline app as /app/, in its own window with its own icon.
// Data stays in this app's own storage on this computer (back it up from Settings).
const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');

if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null;
function create() {
    win = new BrowserWindow({
        width: 1366, height: 860, minWidth: 900, minHeight: 600,
        title: 'MIRAI', backgroundColor: '#111214', autoHideMenuBar: true, show: false,
        icon: path.join(__dirname, 'app', 'images', 'icon-512.png'),
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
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
