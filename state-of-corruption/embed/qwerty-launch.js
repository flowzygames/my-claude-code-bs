// Hidden launcher for State of Corruption: type "qwerty" anywhere on the page and the game opens. Nothing is drawn on
// the page. Add to a site with one tag:
//   <script src="/qwerty-launch.js" defer></script>
// Optional attributes: data-url (where the game lives, default the published build), data-code (the word to type),
// data-target="tab" to open the game in a new tab instead of replacing the page.
(() => {
  const el = document.currentScript, cfg = (el && el.dataset) || {};
  const CODE = (cfg.code || 'qwerty').toLowerCase();
  const URL = cfg.url || 'https://claude.ai/artifact/1ZQThbH49uwtA8KW7zWzur';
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
    if (cfg.target === 'tab' && window.open(URL, '_blank', 'noopener')) return;
    location.assign(URL);
  }, true);
})();
