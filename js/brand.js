/* MIRAI 未来 — brand marks. Drawn as vector paths so they work offline and print sharp. */
window.BRAND = (function () {
    'use strict';
    var NAME = 'MIRAI', KANJI = '未来', TAG = 'Business Systems';
    var RED = '#d32030', INK = '#111214';

    // Wordmark: M I R Λ I — the A is an open chevron with a red triangle inside.
    function wordmark(fill, accent) {
        fill = fill || INK; accent = accent || RED;
        return '<svg class="wordmark" viewBox="0 0 335 100" role="img" aria-label="MIRAI">' +
            '<path fill="' + fill + '" d="M0 100V0h20l25 45L70 0h20v100H72V38L50 78H40L18 38v62z"/>' +
            '<path fill="' + fill + '" d="M100 0h18v100h-18z"/>' +
            '<path fill="' + fill + '" fill-rule="evenodd" d="M128 0h45a28 28 0 0 1 4.5 55.6L203 100h-21l-23-44h-13v44h-18zM146 17v22h27a11 11 0 0 0 0-22z"/>' +
            '<path fill="' + fill + '" d="M215 100L250 0h22l35 100h-19L261 22l-27 78z"/>' +
            '<path fill="' + accent + '" d="M248 100l13-36 13 36z"/>' +
            '<path fill="' + fill + '" d="M317 0h18v100h-18z"/></svg>';
    }

    // App icon: the M with a red cut on the right leg.
    function icon(size) {
        size = size || 40;
        return '<svg class="app-icon" width="' + size + '" height="' + size + '" viewBox="0 0 64 64" role="img" aria-label="MIRAI">' +
            '<rect width="64" height="64" rx="14" fill="' + INK + '"/>' +
            '<path fill="#fff" d="M11 50V14h9l12 18 12-18h9v36h-9V31L33 47h-2L20 31v19z"/>' +
            '<path fill="' + RED + '" d="M53 30v20H40z"/></svg>';
    }

    // Sidebar / login lockup: wordmark + red kanji box + tagline.
    function lockup(light) {
        var c = light ? '#fff' : INK;
        return '<div class="lockup">' +
            '<div class="lockup-row">' + wordmark(c, RED) + '<span class="kanji-box">' + KANJI + '</span></div>' +
            '<div class="lockup-tag" style="color:' + (light ? 'rgba(255,255,255,.7)' : '#6b7078') + '">' + TAG + '</div></div>';
    }

    return { NAME: NAME, KANJI: KANJI, TAG: TAG, RED: RED, INK: INK, wordmark: wordmark, icon: icon, lockup: lockup };
})();
