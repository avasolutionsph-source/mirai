// Copy ../app into ./app for packaging (the desktop build ships the exact same files as the website app).
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'app'), dst = path.join(__dirname, 'app');
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true, filter: (p) => !p.endsWith('sw.js') && !p.endsWith('manifest.json') });
console.log('app copied');
