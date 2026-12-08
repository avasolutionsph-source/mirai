/* Motion: the Hinomaru intro plays once per visit; everything stays still for "Reduce Motion" and for tests.
 * Loaded in <head> (before the page paints) as a file, so the Content-Security-Policy needs no inline script. */
(function (d) {
    var still = window.__noAnim || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches), seen = false;
    try { seen = sessionStorage.getItem('mirai_intro') === '1'; } catch (e) {}
    d.className += still ? ' still' : ' anim' + (seen ? '' : ' intro');
})(document.documentElement);
