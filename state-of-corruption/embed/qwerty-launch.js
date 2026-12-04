// Hidden launcher for State of Corruption: type "qwerty" anywhere on the page and the game opens. Nothing is drawn on
// the page. The game is served from the same site: this file sits in the game's own folder (see tools/site-bundle.mjs)
// and opens that folder, so no other host is involved. Add to a page with one tag:
//   <script src="/soc/qwerty-launch.js" defer></script>
// Optional attributes: data-url (where the game lives, default this script's own folder), data-code (the word to type).
(() => {
  const el = document.currentScript, cfg = (el && el.dataset) || {};
  const CODE = (cfg.code || 'qwerty').toLowerCase();
  const URL_ = cfg.url || (el && el.src ? new URL('./', el.src).href : '/soc/');
  let typed = '';
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    // typing in a form field is just typing
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) { typed = ''; return; }
    if (!e.key || e.key.length !== 1) return; // Shift, arrows and the like neither count nor break the word
    typed = (typed + e.key.toLowerCase()).slice(-CODE.length);
    if (typed !== CODE) return;
    typed = '';
    location.assign(URL_);
  }, true);
})();
