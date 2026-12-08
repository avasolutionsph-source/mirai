/* MIRAI — Business settings + data management (local backup, restore, CSV export). */
(function () {
    'use strict';
    Views.settings = {
        nav: 'Settings', title: 'Settings', icon: 'settings', sub: 'Business details, receipts and your data',
        render: function (root) {
            var s = Store.data().settings;
            var snaps = Store.snapshots();
            var kb = Math.round(Store.bytesUsed() / 1024);
            root.innerHTML = '<div class="set-grid">' +
                '<div class="card"><div class="card-head"><h3>Business</h3></div>' +
                '<div class="logo-row"><div class="logo-box" id="logoBox"></div><div><b>Logo</b><p class="muted xs">Shown on the order summary. A square or wide PNG works best.</p><div id="logoActs"></div></div></div>' +
                '<label>Business name<input id="sBiz" maxlength="60" value="' + UI.esc(s.bizName) + '"></label>' +
                '<label>Address<textarea id="sAddr" rows="2" maxlength="160">' + UI.esc(s.address) + '</textarea></label>' +
                '<div class="grid2"><label>Contact number<input id="sContact" maxlength="40" value="' + UI.esc(s.contact) + '"></label>' +
                '<label>Email / page<input id="sEmail" maxlength="60" value="' + UI.esc(s.email) + '"></label></div>' +
                '<label>TIN (optional)<input id="sTin" maxlength="30" value="' + UI.esc(s.tin) + '"></label>' +
                '<button class="btn btn-primary" id="sSave">Save business details</button></div>' +

                '<div class="card"><div class="card-head"><h3>Receipts &amp; printing</h3></div>' +
                '<label>Paper<select id="sPaper"><option value="58"' + (s.paper === '58' ? ' selected' : '') + '>58 mm thermal</option><option value="80"' + (s.paper === '80' ? ' selected' : '') + '>80 mm thermal</option><option value="a4"' + (s.paper === 'a4' ? ' selected' : '') + '>A4 / letter printer</option></select></label>' +
                '<label>Footer message<input id="sFooter" maxlength="80" value="' + UI.esc(s.footer) + '"></label>' +
                '<label class="check"><input type="checkbox" id="sKit"' + (s.autoKitchenSlip ? ' checked' : '') + '> Print the kitchen slip automatically after every sale</label>' +
                '<label>Default low-stock alert level<input id="sLow" type="number" min="0" step="any" value="' + UI.esc(s.lowDefault) + '"></label>' +
                '<p class="muted xs">MIRAI prints an order summary, not an official receipt. Issue BIR-registered receipts separately if your business needs them.</p>' +
                '<button class="btn" id="sTest">' + UI.icon('print', 16) + ' Print a test summary</button> <button class="btn btn-primary" id="sSave2">Save</button></div>' +

                licenseCard() +
                '<div class="card span2"><div class="card-head"><h3>Data</h3><span class="muted">Stored on this device only · ' + kb + ' KB used</span></div>' +
                '<div class="data-grid">' +
                '<div class="data-box"><b>' + UI.icon('download', 16) + ' Backup</b><p class="muted xs">Download everything as one file. Keep it on a flash drive or in your email — clearing the browser deletes your data.</p><button class="btn btn-primary" id="dBackup">Download backup</button></div>' +
                '<div class="data-box"><b>' + UI.icon('upload', 16) + ' Restore</b><p class="muted xs">Replace all data on this device with a backup file.</p><button class="btn" id="dRestore">Restore from file</button></div>' +
                '<div class="data-box"><b>' + UI.icon('file', 16) + ' CSV export</b><p class="muted xs">Open in Excel or Google Sheets.</p><div class="btn-col">' +
                ['transactions', 'products', 'inventory', 'expenses', 'shifts'].map(function (k) { return '<button class="btn btn-sm" data-csv="' + k + '">' + k.charAt(0).toUpperCase() + k.slice(1) + '</button>'; }).join('') + '</div></div>' +
                '<div class="data-box"><b>' + UI.icon('history', 16) + ' Automatic copies</b><p class="muted xs">One copy is kept per day on this device (last 3 days).</p>' +
                (snaps.length ? snaps.map(function (x) { return '<div class="snap"><span>' + UI.esc(UI.date(Store.parseDay(x.day))) + ' <span class="muted xs">' + Math.round(x.size / 512) + ' KB</span></span><button class="btn btn-sm" data-snap="' + x.key + '">Restore</button></div>'; }).join('') : '<p class="muted xs">None yet.</p>') + '</div>' +
                '</div>' +
                '<div class="danger-zone"><div><b>Erase everything</b><p class="muted xs">Deletes all products, sales, users and settings on this device.</p></div><button class="btn btn-danger" id="dWipe">Erase all data</button></div></div>' +
                '</div>';
            drawLogo();
            UI.$('#sSave').addEventListener('click', saveBiz);
            UI.$('#sSave2').addEventListener('click', savePrint);
            UI.$('#sTest').addEventListener('click', function () {
                savePrint(true);
                Print.summary('TEST PRINT', Store.summary(Store.range('day').from, Store.range('day').to), 'Today');
            });
            UI.$('#dBackup').addEventListener('click', function () {
                UI.download('mirai-backup-' + Store.dayKey() + '.json', Store.exportData(), 'application/json');
                Store.data().settings.lastBackup = new Date().toISOString(); Store.save();
            });
            UI.$('#dRestore').addEventListener('click', function () {
                UI.confirm('Restoring replaces <b>all</b> data on this device with the backup. Continue?', 'Choose file', true).then(function (ok) { if (ok) App.restoreFromFile(); });
            });
            UI.$$('[data-snap]', root).forEach(function (b) {
                b.addEventListener('click', function () {
                    UI.confirm('Go back to this automatic copy? Everything after it will be lost.', 'Restore', true).then(function (ok) {
                        if (!ok) return;
                        if (Store.restoreSnapshot(b.getAttribute('data-snap'))) { UI.toast('Restored', 'success'); App.lock(); }
                    });
                });
            });
            UI.$$('[data-csv]', root).forEach(function (b) { b.addEventListener('click', function () { csv(b.getAttribute('data-csv')); }); });
            UI.$('#dWipe').addEventListener('click', wipe);
        }
    };

    function licenseCard() {
        var l = License.info() || {};
        if (l.demo) return '<div class="card span2 lic-card"><div class="card-head"><h3>License</h3>' + UI.chip('Demo', 'amber') + '</div><p class="muted">This is the demo. Buy MIRAI to keep your data and use it for real.</p></div>';
        return '<div class="card span2 lic-card"><div class="card-head"><h3>License</h3>' + UI.chip('Lifetime · active', 'green') + '</div>' +
            '<div class="lic-grid"><div><span class="muted xs">Licensed to</span><b>' + UI.esc(l.email || '') + '</b></div>' +
            '<div><span class="muted xs">Key</span><b>MIRAI-••••-••••-••••-' + UI.esc(l.key || '') + '</b></div>' +
            '<div><span class="muted xs">This device</span><b>' + UI.esc(License.deviceLabel()) + '</b></div>' +
            '<div><span class="muted xs">Activated</span><b>' + (l.iat ? UI.esc(UI.date(l.iat * 1000)) : '—') + '</b></div></div>' +
            '<p class="muted xs">One key works on one device. To move MIRAI to a new device, back up here, activate the key there and restore the backup.</p></div>';
    }

    function drawLogo() {
        var s = Store.data().settings;
        UI.$('#logoBox').innerHTML = s.logo ? '<img src="' + s.logo + '" alt="">' : UI.icon('image', 26);
        UI.$('#logoActs').innerHTML = '<button class="btn btn-sm" id="lPick">' + (s.logo ? 'Change' : 'Upload') + '</button>' + (s.logo ? ' <button class="btn btn-sm" id="lDel">Remove</button>' : '');
        UI.$('#lPick').addEventListener('click', function () {
            UI.pickFile('image/*').then(function (f) {
                if (!f) return;
                UI.readImage(f, 400).then(function (url) { s.logo = url; Store.save(); drawLogo(); UI.toast('Logo saved', 'success'); });
            });
        });
        var del = UI.$('#lDel'); if (del) del.addEventListener('click', function () { s.logo = ''; Store.save(); drawLogo(); });
    }
    function saveBiz() {
        var s = Store.data().settings;
        s.bizName = UI.$('#sBiz').value.trim(); s.address = UI.$('#sAddr').value.trim(); s.contact = UI.$('#sContact').value.trim();
        s.email = UI.$('#sEmail').value.trim(); s.tin = UI.$('#sTin').value.trim();
        if (Store.save()) UI.toast('Business details saved', 'success');
    }
    function savePrint(quiet) {
        var s = Store.data().settings;
        s.paper = UI.$('#sPaper').value; s.footer = UI.$('#sFooter').value.trim(); s.autoKitchenSlip = UI.$('#sKit').checked;
        var low = parseFloat(UI.$('#sLow').value); s.lowDefault = low >= 0 ? low : 5;
        if (Store.save() && quiet !== true) UI.toast('Saved', 'success');
    }

    function csv(kind) {
        var d = Store.data(), rows;
        if (kind === 'transactions') { App.go('transactions'); setTimeout(function () { var b = UI.$('#txCsv'); if (b) b.click(); }, 50); return; }
        if (kind === 'products') {
            rows = [['Name', 'Category', 'Variant', 'Price', 'Cost', 'Shown on POS', 'Stock used per sale']];
            d.products.forEach(function (p) {
                var rec = (p.recipe || []).map(function (r) { var s = Store.findStock(r.stockId); return s ? s.name + ' ' + r.qty + s.unit : ''; }).join('; ');
                if (!p.variants || !p.variants.length) rows.push([p.name, p.category, '', p.price, Store.productCost(p, null), p.active !== false ? 'Yes' : 'No', rec]);
                else p.variants.forEach(function (v) { rows.push([p.name, p.category, v.name, v.price, Store.productCost(p, v), p.active !== false ? 'Yes' : 'No', rec]); });
            });
        } else if (kind === 'inventory') {
            rows = [['Item', 'On hand', 'Unit', 'Alert at', 'Unit cost', 'Value', 'Status']];
            d.stock.forEach(function (s) { rows.push([s.name, s.qty, s.unit, s.low === '' || s.low == null ? d.settings.lowDefault : s.low, s.cost, Store.r2(Math.max(0, s.qty) * (Number(s.cost) || 0)), Store.stockStatus(s)]); });
        } else if (kind === 'expenses') {
            rows = [['Date', 'Category', 'Amount', 'Note', 'Paid from drawer', 'Recorded by']];
            d.expenses.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (e) { rows.push([e.date, e.category, e.amount, e.note, e.drawer ? 'Yes' : 'No', e.by]); });
        } else {
            rows = [['Opened', 'Opened by', 'Closed', 'Closed by', 'Opening cash', 'Cash sales', 'Cash in', 'Cash out', 'Expected', 'Counted', 'Over/short', 'Note']];
            d.shifts.forEach(function (sh) {
                var s = sh.summary || Store.shiftSummary(sh);
                rows.push([UI.dt(sh.openedAt), sh.openedBy, sh.closedAt ? UI.dt(sh.closedAt) : 'OPEN', sh.closedBy || '', sh.opening, s.byMethod.cash || 0, s.cashIn, s.cashOut, s.expected, sh.closedAt ? sh.counted : '', sh.closedAt ? sh.diff : '', sh.note || '']);
            });
        }
        UI.download('mirai-' + kind + '-' + Store.dayKey() + '.csv', UI.csv(rows), 'text/csv');
    }

    function wipe() {
        var m = UI.modal({
            title: 'Erase all data', size: 'sm',
            body: '<p>This cannot be undone. Download a backup first if you might need anything.</p><label>Type <b>ERASE</b> to confirm<input id="wTxt" autocomplete="off"></label>',
            footer: '<button class="btn" data-close>Cancel</button><button class="btn btn-danger" id="wOk">Erase</button>'
        });
        UI.$('#wOk', m.el).addEventListener('click', function () {
            if (UI.$('#wTxt', m.el).value.trim().toUpperCase() !== 'ERASE') { UI.toast('Type ERASE to confirm', 'error'); return; }
            m.close();
            UI.pinPad('Owner PIN', 'Confirm with the owner PIN', ['owner']).then(function (ok) {
                if (!ok) return;
                Store.wipe();
                try { sessionStorage.clear(); } catch (e) {}
                location.reload();
            });
        });
    }
})();
