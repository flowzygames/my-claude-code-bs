// Build script: bundles src/main.js into dist/game.js (classic script, runs from file://)
// and emits a fully self-contained single-file build at dist/state-of-corruption.html
import * as esbuild from 'esbuild';
import fs from 'node:fs';

const watch = process.argv.includes('--watch');
const dev = process.argv.includes('--dev') || watch;

const opts = {
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  minify: !dev,
  sourcemap: dev ? 'inline' : false,
  outfile: 'dist/game.js',
  loader: { '.css': 'text', '.glsl': 'text' },
  logLevel: 'info',
};

function single() {
  const js = fs.readFileSync('dist/game.js', 'utf8');
  const css = fs.readFileSync('src/style.css', 'utf8');
  fs.writeFileSync('dist/game.css', css);
  let html = fs.readFileSync('index.html', 'utf8');
  html = html.replace(/<link rel="stylesheet" href="dist\/game.css">/, () => `<style>\n${css}\n</style>`);
  html = html.replace(/<script src="dist\/game.js"><\/script>/, () => `<script>\n${js.replace(/<\/script/g, '<\\/script')}\n</script>`);
  fs.writeFileSync('dist/state-of-corruption.html', html);
  console.log('single-file build:', (html.length / 1024).toFixed(0) + ' KB');
}

if (watch) {
  const ctx = await esbuild.context({ ...opts, plugins: [{ name: 'single', setup(b) { b.onEnd(() => { try { single(); } catch (e) { console.error(e); } }); } }] });
  await ctx.watch();
} else {
  await esbuild.build(opts);
  single();
}
