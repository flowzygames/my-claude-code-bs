'use strict';
/* Everything drawn in HTML over the view: menus, the goal, the marker, prompts. */
const coarse = matchMedia('(pointer: coarse)').matches;
const OPT = Object.assign({ vol: 0.8, bri: 1.25, sen: 1, qua: 'auto', inv: false, cap: true, mark: true, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, diff: 'normal' }, store.get('opt', {}));
const DIFF_TEXT = { easy: 'He is slow, half deaf, and never checks a wardrobe.', normal: 'As intended. He may check a wardrobe if he lost you nearby.', hard: 'Fast, sharp-eared, and thorough about wardrobes.' };
const KEYS = [['W A S D', 'Move'], ['Mouse', 'Look'], ['Shift', 'Run'], ['C', 'Crouch, stand up'], ['E or click', 'Use, hold for long jobs'], ['F', 'Phone torch'], ['G', 'Throw a camera'], ['Esc or P', 'Pause']];
const TOUCH_KEYS = [['Left thumb', 'Drag to move'], ['Push past the ring', 'Run'], ['Right thumb', 'Drag to look'], ['Use', 'Tap, or hold for long jobs']];
const VEIL = [['Side one', 'Fourteen songs, all of them called “Magnus”. While he was bowing, you crawled back to the shoe closet.'], ['Side two', 'Forty minutes of him describing his own kitchen. There is only one side left. After that, you work here.']];
const ENDS = {
  away: ['You left early', 'The gold buggy does eleven miles an hour, but he is in platform shoes. The last thing you hear is a key change, a long way behind you.'],
  over: ['You are in the entourage now', 'Side three ends. He asks what your favourite part was. There is a lanyard with your name on it, and the tour is eighteen months.']
};

const UI = {
  icons: {}, tm: {}, get calm() { return OPT.calm; },
  show(id, on = true) { $(id).hidden = !on; }, open(id) { return !$(id).hidden; },
  timed(id, text, ms, cls) { const e = $(id); e.textContent = text; e.className = 'on' + (cls ? ' ' + cls : ''); clearTimeout(this.tm[id]); this.tm[id] = setTimeout(() => e.classList.remove('on'), ms); },
  hint(t, ms) { this.timed('toast', t, ms || 3600); }, caption(t) { if (OPT.cap) this.timed('cap', t, 1700); }, cue(k, t) { this.timed('cue', '“' + t + '”', k === 'chase' || k === 'statue' ? 3400 : 2600, k); },
  black(k) { $('fade').style.opacity = k ? 1 : ''; },
  /* the goal chip swells when it changes */
  goal(fresh) { const S = G.S, s = STEPS[S.step]; if (!s) return; $('goalN').textContent = (S.step + 1) + ' of ' + STEPS.length; $('goalT').textContent = s.text; if (fresh) { const e = $('goal'); e.classList.remove('new'); void e.offsetWidth; e.classList.add('new'); } },
  goals() { const n = G.S ? G.S.step : 0; return '<ol>' + STEPS.map((s, i) => `<li class="${i < n ? 'ok' : i === n ? 'now' : ''}">${s.text}</li>`).join('') + '</ol>'; },
  sync(g) {
    const S = g.S, p = g.pl; if (!S) return; const held = Object.keys(S.items).filter(k => S.items[k].at === 'held'); this.goal(false);
    $('inv').innerHTML = held.map(k => `<div class="it"><img src="${this.icons[k]}" alt="${ITEM_INFO[k].name}" title="${ITEM_INFO[k].name}"></div>`).join('') + (S.flares ? `<div class="it cons"><img src="${this.icons.flare}" alt="Cameras"><kbd>G</kbd><b>${S.flares}</b></div>` : '');
    $('tFlare').querySelector('b').textContent = S.flares; $('tFlare').classList.toggle('off', !S.flares); $('tCrouch').classList.toggle('on', p.crouch); $('tTorch').classList.toggle('on', p.torch); $('slats').className = p.hide ? p.hide.hide : '';
    [...$('sides').querySelectorAll('b')].forEach((e, i) => e.classList.toggle('on', i < S.strikes)); $('sides').setAttribute('aria-label', 'Caught ' + S.strikes + ' of ' + STRIKES + ' times');
  },
  frame(g) {
    const p = g.pl, H = g.H, u = g.target, busy = !!(g.cut || (g.intro && g.intro.n < 4)); $('hud').classList.toggle('cut', busy); $('hud').classList.toggle('held', !!g.cut);
    const pr = $('prompt'), vis = u && !g.cut; pr.classList.toggle('on', !!vis); if (vis) { const t = u.label + (u.hold ? ' (hold)' : ''); if ($('promptT').textContent !== t) $('promptT').textContent = t; pr.classList.toggle('no', !!u.no); pr.classList.toggle('hold', !!u.hold); $('holdF').style.strokeDashoffset = 106.8 * (1 - (u.hold ? clamp(g.prog, 0, 1) : 0)); } $('tUse').classList.toggle('hot', !!(vis && !u.no)); $('dot').style.opacity = busy ? 0 : vis ? 1 : 0.5;
    const arc = $('arc'), fake = H.state === 'statue' || H.state === 'plinth' || H.state === 'intro', k = fake ? 0 : H.mood === 'pink' ? 1 : H.mood === 'amber' ? 0.75 : clamp(H.aw * 1.8, 0, 1); arc.style.opacity = g.cut || H.dist > 24 ? 0 : k; if (k > 0.02) { arc.style.transform = `rotate(${-wrapAngle(Math.atan2(H.x - p.x, H.z - p.z) - p.yaw)}rad)`; arc.firstElementChild.style.stroke = H.mood === 'pink' ? '#ff4f86' : H.mood === 'amber' ? '#ffbe3d' : '#fff4e4'; }
    const st = $('stam'); st.classList.toggle('on', p.stam < 0.98); st.classList.toggle('out', p.tired); st.firstElementChild.style.transform = `scaleX(${p.stam})`; $('vig').classList.toggle('hot', H.mood === 'pink'); this.mark(g, busy);
  },
  /* pins the gold marker over the next doorway or the thing itself, and slides it round the edge when you look away */
  mark(g, busy) {
    const e = $('mark'), m = g.mk, p = g.pl; if (!m || busy || p.hide) { e.classList.remove('on'); if (!m) $('goalW').textContent = ''; return; }
    const d = m.len ? Math.max(1, Math.round(m.len)) : Math.round(Math.hypot(m.x - p.x, m.z - p.z)), where = m.room + (d > 2 ? ', ' + d + ' m' : ', right here'); if ($('goalW').textContent !== where) $('goalW').textContent = where; const near = m.last && Math.hypot(m.x - p.x, m.z - p.z) < 1.9; if (!OPT.mark || near || g.H.mood === 'pink') { e.classList.remove('on'); return; }
    const v = this.v || (this.v = new THREE.Vector3()), c = Main.cam, W = innerWidth, H = innerHeight; v.set(m.x, m.y, m.z).applyMatrix4(c.matrixWorldInverse); const front = v.z < -0.1; v.applyMatrix4(c.projectionMatrix); let x = v.x, y = v.y; if (!front) { x = -x; y = -1.4; const q = Math.abs(x) || 0.01; if (q < 1.2) x = Math.sign(x || 1) * 1.2; }
    const sx = (x * 0.5 + 0.5) * W, sy = (0.5 - y * 0.5) * H, T = coarse || document.body.classList.contains('touch'), L = 34, X = clamp(sx, L, W - L), Y = clamp(sy, 128, H - (T ? 236 : 110)), out = !front || Math.abs(X - sx) > 1; e.classList.add('on'); e.classList.toggle('out', out); e.style.transform = `translate(${X.toFixed(1)}px,${Y.toFixed(1)}px)`; const a = X < W / 2 ? 90 : -90; e.firstElementChild.style.transform = `rotate(${out ? a : 0}deg)`; const t = d + ' m'; if (e.lastElementChild.textContent !== t) e.lastElementChild.textContent = t;
  },
  modal(id) { G.using = false; this.show(id); document.exitPointerLock && document.exitPointerLock(); this.halt = true; Input.reset(); const b = $(id).querySelector('button'); if (b) b.focus({ preventScroll: true }); },
  close(id) { this.show(id, false); if (id === 'how' || id === 'set') { if (this.open('pause') || this.open('title')) return; } this.halt = false; if (G.mode === 'play') Input.lock(); },
  closeAll() { for (const id of ['pause', 'how', 'set']) this.show(id, false); this.halt = false; },
  pause() { if (G.mode !== 'play' || G.cut || this.anyOpen()) return; $('pause').querySelector('.goals').innerHTML = this.goals(); G.save(); this.modal('pause'); if (Snd.ctx) Snd.ctx.suspend(); },
  resume() { if (Snd.ctx) Snd.ctx.resume(); this.close('pause'); },
  anyOpen() { return ['pause', 'how', 'set', 'veil'].some(i => this.open(i)); },
  veil(n, done) { const v = $('veil'), T = VEIL[n - 1]; v.querySelector('h2').textContent = T[0]; $('veilT').textContent = T[1]; $('veilS').textContent = 'You kept everything you had. Your goal has not changed.'; this.show('veil'); this.halt = true; [...v.querySelectorAll('.disc')].forEach((e, i) => { e.classList.toggle('on', i < n); e.classList.toggle('now', i === n - 1); }); document.exitPointerLock && document.exitPointerLock(); Input.reset(); const b = v.querySelector('button'); b.onclick = () => { this.show('veil', false); this.halt = false; done(); Input.lock(); }; if (!coarse) setTimeout(() => b.focus(), 50); },
  time(s) { s = Math.round(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); },
  end(g, how) {
    const S = g.S, T = ENDS[how]; $('endH').textContent = T[0]; $('endT').textContent = T[1]; $('endS').innerHTML = [['Time', this.time(S.time)], [how === 'over' ? 'Goals done' : 'Times caught', how === 'over' ? S.step + ' of ' + STEPS.length : S.strikes], ['Difficulty', DIFFS[S.diff].name]].map(r => `<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join(''); this.show('hud', false); this.black(0); this.show('end'); $('vig').classList.remove('hot'); $('slats').className = ''; document.exitPointerLock && document.exitPointerLock(); Main.outside(how); if (!coarse) setTimeout(() => $('bAgain').focus(), 50);
  },
  title() { G.mode = 'title'; this.closeAll(); this.show('hud', false); this.show('end', false); this.show('veil', false); this.black(0); this.show('title'); this.show('menu'); $('vig').classList.remove('hot'); $('slats').className = ''; this.menu(); Main.outside('title'); },
  menu() {
    $('diff').innerHTML = Object.keys(DIFFS).map(k => `<button role="radio" aria-checked="${k === OPT.diff}" data-k="${k}">${DIFFS[k].name}</button>`).join(''); $('diffT').textContent = DIFF_TEXT[OPT.diff]; const r = store.get('run', null), run = !!(r && r.S && r.S.v === 2); this.show('bCont', run); $('bPlay').textContent = run ? 'New run' : 'Start'; $('bPlay').classList.toggle('pri', !run); $('bCont').classList.toggle('pri', run);
    const b = store.get('best2', {})[OPT.diff]; $('best').textContent = b ? 'Best escape: ' + this.time(b) : '';
  },
  saveOpt() { store.set('opt', OPT); },
  init() {
    $('diff').onclick = e => { const b = e.target.closest('button'); if (b) { OPT.diff = b.dataset.k; this.saveOpt(); this.menu(); } }; $('bPlay').onclick = () => Main.play(false); $('bCont').onclick = () => Main.play(true); $('bAgain').onclick = () => Main.play(false); $('bTitle').onclick = () => this.title();
    $('bHow').onclick = $('bHow2').onclick = () => this.show('how'); $('bSet').onclick = $('bSet2').onclick = () => this.show('set'); $('bPause').onclick = () => this.pause(); $('bResume').onclick = () => this.resume(); $('bQuit').onclick = () => { if (Snd.ctx) Snd.ctx.resume(); G.save(); this.title(); };
    document.querySelectorAll('.x').forEach(b => { b.onclick = () => this.close(b.closest('.scr').id); }); $('keys').innerHTML = (coarse ? TOUCH_KEYS : KEYS).map(k => `<tr><td>${k[0]}</td><td>${k[1]}</td></tr>`).join('');
    const bind = (id, k, ev, fn) => { const e = $(id), ck = e.type === 'checkbox'; ck ? (e.checked = OPT[k]) : (e.value = OPT[k]); e.addEventListener(ev, () => { OPT[k] = ck ? e.checked : e.type === 'range' ? +e.value : e.value; this.saveOpt(); fn && fn(); }); };
    bind('sVol', 'vol', 'input', () => Snd.setVol(OPT.vol)); bind('sBri', 'bri', 'input', () => Main.bright()); bind('sSen', 'sen', 'input'); bind('sQua', 'qua', 'change'); bind('sInv', 'inv', 'change'); bind('sCap', 'cap', 'change'); bind('sMark', 'mark', 'change'); bind('sCalm', 'calm', 'change');
  }
};

/* ---- input ---------------------------------------------------------------- */
const Input = {
  k: {}, lx: 0, ly: 0, jx: 0, jy: 0, jrun: false, noLock: false, drag: null, sid: null, lid: null,
  reset() { this.k = {}; this.jx = this.jy = 0; this.jrun = false; this.sid = this.lid = null; this.drag = null; this.lx = this.ly = 0; $('stick').classList.remove('on'); G.release(); },
  get locked() { return document.pointerLockElement === $('c'); },
  lock() { if (document.body.classList.contains('touch') || this.noLock || this.locked) return; try { const r = $('c').requestPointerLock(); if (r && r.catch) r.catch(() => { this.refused(); }); } catch (e) { this.refused(); } },
  /* embedded frames may refuse capture: fall back to dragging */
  refused() { this.fails = (this.fails || 0) + 1; if (this.fails === 2) UI.hint('Hold the mouse button and drag to look.', 3600); if (this.fails > 1) this.noLock = true; },
  read() { const k = this.k, o = { mx: (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + this.jx, my: (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + this.jy, run: !!(k.ShiftLeft || k.ShiftRight) || this.jrun, lx: this.lx * OPT.sen, ly: this.ly * OPT.sen * (OPT.inv ? -1 : 1) }; this.lx = this.ly = 0; return o; },
  init() {
    const c = $('c'), live = () => G.mode === 'play' && !UI.halt && !UI.anyOpen();
    addEventListener('keydown', e => {
      if (e.code === 'Escape' || e.code === 'KeyP') { if (e.repeat) return; for (const id of ['how', 'set']) if (UI.open(id)) { UI.close(id); return; } if (UI.open('pause')) UI.resume(); else UI.pause(); return; }
      if (!live() || e.ctrlKey || e.metaKey) return; if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); this.k[e.code] = true; if (e.repeat) return;
      if (e.code === 'KeyE') G.press(); if (e.code === 'KeyC') G.crouch(); if (e.code === 'KeyF') G.torch(); if (e.code === 'KeyG' || e.code === 'KeyQ') G.throwIt();
    });
    addEventListener('keyup', e => { this.k[e.code] = false; if (e.code === 'KeyE') G.release(); }); addEventListener('blur', () => { this.reset(); UI.pause(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) UI.pause(); });
    document.addEventListener('pointerlockerror', () => this.refused()); document.addEventListener('pointerlockchange', () => { if (this.locked) this.fails = 0; else if (live() && !this.noLock) UI.pause(); });
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('pointerdown', e => {
      Snd.init(); if (!live()) return; if (e.pointerType === 'mouse') { if (this.locked) { if (e.button === 0) G.press(); } else { this.lock(); this.drag = { x: e.clientX, y: e.clientY, m: 0 }; try { c.setPointerCapture(e.pointerId); } catch (x) { /* gone */ } } return; }
      this.touchMode(); try { c.setPointerCapture(e.pointerId); } catch (x) { /* gone */ }
      if (e.clientX < innerWidth * 0.45 && this.sid === null) { this.sid = e.pointerId; this.sx = Math.max(74, e.clientX); this.sy = Math.min(innerHeight - 74, e.clientY); const s = $('stick'); s.style.left = this.sx + 'px'; s.style.top = this.sy + 'px'; s.classList.add('on'); this.stick(e); } else if (this.lid === null) { this.lid = e.pointerId; this.px = e.clientX; this.py = e.clientY; }
    });
    c.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { if (!live()) return; if (this.locked) { this.lx += clamp(e.movementX, -180, 180) * 0.0022; this.ly += clamp(e.movementY, -180, 180) * 0.0022; } else if (this.drag) { this.lx += (e.clientX - this.drag.x) * 0.005; this.ly += (e.clientY - this.drag.y) * 0.005; this.drag.m += Math.abs(e.clientX - this.drag.x) + Math.abs(e.clientY - this.drag.y); this.drag.x = e.clientX; this.drag.y = e.clientY; } return; } if (e.pointerId === this.sid) this.stick(e); if (e.pointerId === this.lid) { const k = 2.6 / Math.min(innerWidth, 900); this.lx += (e.clientX - this.px) * k; this.ly += (e.clientY - this.py) * k; this.px = e.clientX; this.py = e.clientY; } });
    const up = e => { if (e.pointerType === 'mouse') { if (this.drag && this.drag.m < 6 && live() && this.noLock) { G.press(); setTimeout(() => G.release(), 60); } else G.release(); this.drag = null; return; } if (e.pointerId === this.sid) { this.sid = null; this.jx = this.jy = 0; this.jrun = false; $('stick').classList.remove('on', 'run'); } if (e.pointerId === this.lid) this.lid = null; }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    const tap = (id, dn, u) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch (x) { /* gone */ } if (live()) dn(); }); if (u) { b.addEventListener('pointerup', u); b.addEventListener('pointercancel', u); } b.addEventListener('contextmenu', e => e.preventDefault()); };
    tap('tUse', () => G.press(), () => G.release()); tap('tCrouch', () => G.crouch()); tap('tTorch', () => G.torch()); tap('tFlare', () => G.throwIt()); document.addEventListener('touchmove', e => { if (!e.target.closest('.scr')) e.preventDefault(); }, { passive: false }); document.addEventListener('gesturestart', e => e.preventDefault()); if (coarse) this.touchMode();
  },
  touchMode() { document.body.classList.add('touch'); },
  stick(e) { let dx = e.clientX - this.sx, dy = e.clientY - this.sy; const d = Math.hypot(dx, dy), R = 52, k = d > R ? R / d : 1; this.jrun = d > 82 && dy < 0; $('stick').classList.toggle('run', this.jrun); dx *= k; dy *= k; $('stick').firstElementChild.style.transform = `translate(${dx}px,${dy}px)`; const m = clamp((Math.min(d, R) / R - 0.14) / 0.86, 0, 1), l = Math.hypot(dx, dy) || 1; this.jx = dx / l * m; this.jy = -dy / l * m; }
};
