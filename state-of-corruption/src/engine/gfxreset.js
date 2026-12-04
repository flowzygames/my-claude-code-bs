// Losing the graphics: a browser can take the WebGL context away at any moment (a handheld's shared memory running
// short, a driver reset after a long frame, the GPU process restarting). The canvas then shows nothing while the page
// (HUD, captions) carries on, so the game looks frozen on a black screen. When it happens the game pauses and says so;
// when the browser hands the context back, everything that was drawn once into an offscreen target is drawn again
// (screen effects, the sky's reflections and shadows, the faces baked for the cast) and play resumes. If the browser
// never gives it back, the player is offered a reload, with the game saved first.
import * as THREE from 'three';
import { G } from '../g.js';
import { resetPostAfterLoss } from './renderer.js';
import { rebakeSkins } from '../entities/herotex.js';

let box = null, stuckT = null;
function note(state) {
  if (!box) {
    box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:50%;top:42%;transform:translate(-50%,-50%);z-index:9999;padding:18px 26px;border-radius:12px;background:rgba(9,12,18,.92);color:#eef1f5;font:600 18px/1.4 var(--body,system-ui),sans-serif;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.6);max-width:80vw';
    document.body.appendChild(box);
  }
  box.hidden = false;
  if (state === 'lost') box.innerHTML = 'Restoring graphics…<br><span style="font-weight:500;font-size:14px;opacity:.75">The browser reset the graphics. The game is paused.</span>';
  else {
    box.innerHTML = 'The browser switched the graphics off.<br><span style="font-weight:500;font-size:14px;opacity:.75">Your progress has been saved.</span><br><button type="button" style="margin-top:12px;padding:10px 22px;border-radius:8px;border:0;background:#ffb03d;color:#07090d;font:700 16px var(--body,system-ui),sans-serif;cursor:pointer">Reload</button>';
    const b = box.querySelector('button'); b.onclick = () => { try { if (G.save) G.save.save(true); } catch (e) { /* ignore */ } location.reload(); }; try { b.focus(); } catch (e) { /* ignore */ }
  }
}
function hideNote() { if (box) box.hidden = true; }

// redraw what lives only in offscreen targets
export function rebuildAfterLoss() {
  const r = G.renderer;
  try { resetPostAfterLoss(); } catch (e) { console.error(e); }
  const sky = G.sky;
  if (sky && sky.pmrem) { try { sky.pmrem = new THREE.PMREMGenerator(r); } catch (e) { console.error(e); } sky.envRT = null; sky.envKey = ''; sky._envCool = 0; }
  try { r.shadowMap.needsUpdate = true; G.scene.traverse((o) => { if (o.isLight && o.shadow) o.shadow.needsUpdate = true; }); } catch (e) { console.error(e); }
  const pr = G.gfx && G.gfx.lod && G.gfx.lod.probe; if (pr) { pr.face = 6; pr.wait = 0; }
  try { rebakeSkins(r); } catch (e) { console.error(e); }
}

export function installGfxReset() {
  const c = G.renderer && G.renderer.domElement; if (!c) return;
  c.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); // (three.js does too: it asks the browser to give the context back)
    G.gfxLost = true; G.gfxLosses = (G.gfxLosses || 0) + 1; note('lost');
    clearTimeout(stuckT); stuckT = setTimeout(() => { if (G.gfxLost) { try { if (G.save) G.save.save(true); } catch (err) { /* ignore */ } note('stuck'); } }, 8000);
  }, false);
  c.addEventListener('webglcontextrestored', () => {
    clearTimeout(stuckT);
    rebuildAfterLoss();
    G.gfxLost = false; hideNote();
  }, false);
}
