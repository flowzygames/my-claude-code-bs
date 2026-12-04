// Assemble the folder that hosts the game on another website: the page, the built game, every voice pack and the
// hidden launcher. Copy the folder into the site's static files and add one tag to the site's page (see
// embed/qwerty-launch.js). usage: node tools/site-bundle.mjs [outDir]   (default ./site-bundle/soc; build first)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] || path.join(root, 'site-bundle', 'soc'));
const need = ['index.html', 'dist/game.js', 'dist/game.css', 'voice/index.js', 'embed/qwerty-launch.js'];
for (const f of need) if (!fs.existsSync(path.join(root, f))) { console.error(`missing ${f}: run "node build.mjs" first`); process.exit(1); }

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'dist'), { recursive: true });
fs.mkdirSync(path.join(out, 'voice'), { recursive: true });
fs.copyFileSync(path.join(root, 'index.html'), path.join(out, 'index.html'));
fs.copyFileSync(path.join(root, 'dist/game.js'), path.join(out, 'dist/game.js'));
fs.copyFileSync(path.join(root, 'dist/game.css'), path.join(out, 'dist/game.css'));
fs.copyFileSync(path.join(root, 'embed/qwerty-launch.js'), path.join(out, 'qwerty-launch.js'));
let n = 0, bytes = 0, biggest = 0;
for (const f of fs.readdirSync(path.join(root, 'voice'))) {
  if (!f.endsWith('.js')) continue;
  fs.copyFileSync(path.join(root, 'voice', f), path.join(out, 'voice', f));
  const s = fs.statSync(path.join(out, 'voice', f)).size; n++; bytes += s; biggest = Math.max(biggest, s);
}
const mb = (b) => (b / 1048576).toFixed(1) + ' MB';
console.log(`${out}\n  index.html, dist/game.js (${mb(fs.statSync(path.join(out, 'dist/game.js')).size)}), dist/game.css, qwerty-launch.js`);
console.log(`  voice/: ${n} packs, ${mb(bytes)} (largest ${mb(biggest)})`);
