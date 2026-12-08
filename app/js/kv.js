/* MIRAI — kv.js
 * Where the app keeps its data.
 * Windows app: every save goes straight to a file on this computer (written and flushed before the
 * app continues), so a brownout or crash right after a sale loses nothing. localStorage keeps a copy.
 * Browser: localStorage only.
 */
window.KV = (function () {
    'use strict';
    var disk = window.miraiDisk || null;
    function get(k) {
        if (disk) { try { var v = disk.read(k); if (v != null) return v; } catch (e) {} }
        try { return localStorage.getItem(k); } catch (e) { return null; }
    }
    // true when the value is safely stored (on disk in the Windows app).
    function set(k, v) {
        var onDisk = false;
        if (disk) { try { onDisk = disk.write(k, v) === true; } catch (e) { onDisk = false; } }
        var inLs = true;
        try { localStorage.setItem(k, v); } catch (e) { inLs = false; }
        return disk ? onDisk : inLs;
    }
    function remove(k) {
        if (disk) { try { disk.remove(k); } catch (e) {} }
        try { localStorage.removeItem(k); } catch (e) {}
    }
    return { get: get, set: set, remove: remove, durable: !!disk };
})();
