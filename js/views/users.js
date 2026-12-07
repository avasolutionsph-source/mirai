/* MIRAI — User management: owner and cashier accounts (PIN sign-in). */
(function () {
    'use strict';
    Views.users = {
        nav: 'Users', title: 'Users', icon: 'users', sub: 'Owner and cashier accounts',
        render: function (root, top) {
            top.innerHTML = '<button class="btn btn-primary" id="uAdd">' + UI.icon('plus', 16) + ' Add user</button>';
            UI.$('#uAdd').addEventListener('click', function () { edit(null); });
            var d = Store.data();
            root.innerHTML = '<div class="card info-card"><b>What each role can do</b><div class="roles">' +
                '<div><span class="chip red">Owner</span> Everything: products, inventory, expenses, reports and profit, users, settings, backups. Approves voids.</div>' +
                '<div><span class="chip">Cashier</span> Point of Sale, Transactions (reprint) and the Cash Drawer. Voids need the owner\'s PIN.</div></div></div>' +
                '<div class="user-grid">' + d.users.map(function (u) {
                    var sales = d.orders.filter(function (o) { return o.byId === u.id && o.status === 'completed'; }).length;
                    return '<div class="user-card' + (u.active === false ? ' off' : '') + '"><span class="avatar lg">' + UI.esc(u.name.charAt(0).toUpperCase()) + '</span>' +
                        '<div class="grow"><b>' + UI.esc(u.name) + (u.id === App.user.id ? ' <span class="muted xs">(you)</span>' : '') + '</b>' +
                        '<div>' + (u.role === 'owner' ? UI.chip('Owner', 'red') : UI.chip('Cashier', '')) + (u.active === false ? ' ' + UI.chip('Disabled', '') : '') + '</div>' +
                        '<div class="muted xs">' + sales + ' sales · since ' + UI.esc(UI.date(u.createdAt)) + '</div></div>' +
                        '<button class="btn btn-sm" data-u="' + u.id + '">' + UI.icon('edit', 14) + ' Edit</button></div>';
                }).join('') + '</div>';
            UI.$$('[data-u]', root).forEach(function (b) { b.addEventListener('click', function () { edit(b.getAttribute('data-u')); }); });
        }
    };

    function edit(id) {
        var u = id ? Store.findUser(id) : null;
        var m = UI.modal({
            title: u ? 'Edit user' : 'Add user', size: 'sm',
            body: '<label>Name<input id="uName" maxlength="40" value="' + UI.esc(u ? u.name : '') + '"></label>' +
                '<label>Role<select id="uRole"><option value="cashier"' + (u && u.role === 'cashier' ? ' selected' : '') + '>Cashier</option><option value="owner"' + (u && u.role === 'owner' ? ' selected' : '') + '>Owner</option></select></label>' +
                '<div class="grid2"><label>' + (u ? 'New PIN (leave blank to keep)' : 'PIN (4–6 digits)') + '<input id="uPin" type="password" inputmode="numeric" maxlength="6"></label>' +
                '<label>Repeat PIN<input id="uPin2" type="password" inputmode="numeric" maxlength="6"></label></div>' +
                (u ? '<label class="check"><input type="checkbox" id="uActive"' + (u.active !== false ? ' checked' : '') + '> Can sign in</label>' : ''),
            footer: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="uOk">Save</button>'
        });
        UI.$('#uOk', m.el).addEventListener('click', function () {
            var name = UI.$('#uName', m.el).value.trim(), role = UI.$('#uRole', m.el).value, pin = UI.$('#uPin', m.el).value, pin2 = UI.$('#uPin2', m.el).value;
            var active = u ? UI.$('#uActive', m.el).checked : true;
            if (!name) { UI.toast('Enter a name', 'error'); return; }
            if ((pin || !u) && !/^\d{4,6}$/.test(pin)) { UI.toast('The PIN must be 4 to 6 digits', 'error'); return; }
            if (pin !== pin2) { UI.toast('The two PINs do not match', 'error'); return; }
            var clash = pin && Store.users().find(function (x) { return x !== u && x.active !== false && Store.checkPin(x, pin); });
            if (clash) { UI.toast('Another user already has that PIN. Choose a different one.', 'error'); return; }
            if (u && u.role === 'owner' && (role !== 'owner' || !active) && Store.ownersActive() <= 1) { UI.toast('Keep at least one active owner', 'error'); return; }
            if (!u) Store.addUser(name, role, pin);
            else {
                u.name = name; u.role = role; u.active = active;
                if (pin) Store.setPin(u, pin); else Store.save();
            }
            m.close(); UI.toast('Saved', 'success');
            if (u && u.id === App.user.id && (role !== 'owner' || !active)) { App.lock(); return; }
            App.refresh();
        });
    }
})();
