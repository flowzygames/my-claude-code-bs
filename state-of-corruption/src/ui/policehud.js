// What the police know, on screen: a phone badge over a witness who is calling it in (its ring fills as the call goes
// through), and small tags under the wanted stars - a witness calling, a patrol on its way to check a report, the car
// you are in reported stolen. police.js drives it; the radar shows the same callers (radar.js).
import * as THREE from 'three';
import { G } from '../g.js';

const _v = new THREE.Vector3();
const CSS = `
.polmk{position:absolute;left:0;top:0;width:30px;height:30px;margin:-15px 0 0 -15px;border-radius:50%;pointer-events:none;will-change:transform;display:none}
.polmk i{position:absolute;inset:0;border-radius:50%;background:conic-gradient(#ff4a3a var(--p),rgba(255,255,255,.18) 0)}
.polmk b{position:absolute;inset:3px;border-radius:50%;background:rgba(10,12,16,.9);color:#fff;font:700 15px/24px system-ui,sans-serif;text-align:center}
.polmk.hot b{color:#ff6a5a}
.poltags{display:flex;flex-direction:column;align-items:flex-end;gap:4px;margin:2px 0 4px}
.poltag{display:none;padding:2px 9px 1px;border-radius:4px;font:700 13px/18px var(--body,system-ui);letter-spacing:1.4px;color:#fff;background:rgba(10,12,16,.82);border:1px solid rgba(255,255,255,.18);text-shadow:none}
.poltag.on{display:inline-block}
.poltag.call{border-color:#ff4a3a;color:#ffb0a8}
.poltag.call.blink{color:#fff}
.poltag.stolen{background:#b3241a;border-color:#ff6a5a}
.poltag.resp{border-color:#5a9bff;color:#b8d4ff}
`;

export class PoliceHud {
  constructor() {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.layer = document.createElement('div'); this.layer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
    (document.getElementById('ui') || document.body).appendChild(this.layer);
    this.pool = [];
    const box = document.createElement('div'); box.className = 'poltags';
    const mk = (cls, txt) => { const e = document.createElement('div'); e.className = 'poltag ' + cls; e.textContent = txt; box.appendChild(e); return e; };
    this.tCall = mk('call', '☎ WITNESS CALLING'); this.tResp = mk('resp', 'PATROL RESPONDING'); this.tHot = mk('stolen', 'CAR REPORTED STOLEN');
    const stars = G.hud && G.hud.e && G.hud.e.stars; if (stars && stars.parentNode) stars.after(box); else this.layer.appendChild(box);
    this.box = box;
  }
  _mark(i) { let m = this.pool[i]; if (!m) { m = document.createElement('div'); m.className = 'polmk'; m.innerHTML = '<i></i><b>☎</b>'; this.layer.appendChild(m); this.pool[i] = m; } return m; }
  update() {
    const P = G.player, pol = G.police, cam = G.camera, W = window.innerWidth, H = window.innerHeight;
    const live = G.mode === 'play' && G.hud && G.hud.visible !== false && !P.dead;
    let n = 0, calling = false;
    if (live) for (const p of G.peds.list) {
      if (!p.calling || p.dead || p.removed || p.alarmByP === false || p.state !== 'call') continue;
      const d = Math.hypot(p.x - P.x, p.z - P.z); if (d > 90) continue;
      calling = true;
      _v.set(p.x, p.y + 2.05, p.z).project(cam); if (_v.z > 1 || _v.z < -1 || Math.abs(_v.x) > 1.05 || Math.abs(_v.y) > 1.05) continue;
      const m = this._mark(n++), k = Math.min(1, p.stateT / (p.callDur || 4));
      m.style.display = 'block'; m.style.transform = `translate(${((_v.x + 1) / 2 * W).toFixed(0)}px,${((1 - _v.y) / 2 * H - 50).toFixed(0)}px) scale(${d < 25 ? 1 : d < 50 ? 0.85 : 0.7})`;
      m.firstChild.style.setProperty('--p', (k * 360).toFixed(0) + 'deg'); m.classList.toggle('hot', k > 0.7);
    }
    for (let i = n; i < this.pool.length; i++) if (this.pool[i].style.display !== 'none') this.pool[i].style.display = 'none';
    const lvl = pol ? pol.level : 0, hot = live && P.inVehicle && P.vehicle && P.vehicle.hot;
    let resp = false; if (live && lvl === 0 && pol) for (const u of pol.units) if (u.kind === 'invest' && !u.gone && u.state !== 'leave') { resp = true; break; }
    this.tCall.classList.toggle('on', calling); this.tCall.classList.toggle('blink', calling && Math.sin(G.time * 9) > 0);
    this.tResp.classList.toggle('on', resp); this.tHot.classList.toggle('on', !!hot);
  }
}
