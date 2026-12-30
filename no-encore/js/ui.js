'use strict';
/* Everything drawn in HTML over the view: menus, dials, prompts. */
const coarse = matchMedia('(pointer: coarse)').matches;
const OPT = Object.assign({ vol: 0.8, bri: 1.25, sen: 1, qua: 'auto', inv: false, cap: true, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, diff: 'normal' }, store.get('opt', {}));
const DIFF_TEXT = { easy: 'He is slow, half deaf, and never checks a wardrobe.', normal: 'As intended. He may check a wardrobe if he lost you nearby.', hard: 'Fast, sharp-eared, and thorough about wardrobes.' };
const KEYS = [['W A S D', 'Move'], ['Mouse', 'Look'], ['Shift', 'Run'], ['C', 'Crouch, stand up'], ['E or click', 'Use, hold for long jobs'], ['F', 'Phone torch'], ['Q', 'Throw a bottle'], ['G', 'Throw a camera'], ['Tab', 'What is left to do'], ['Esc or P', 'Pause']];
const TOUCH_KEYS = [['Left thumb', 'Drag to move'], ['Push past the ring', 'Run'], ['Right thumb', 'Drag to look'], ['Use', 'Tap, or hold for long jobs']];

const UI = {
  icons: {}, tm: {}, get calm() { return OPT.calm; },
  show(id, on = true) { $(id).hidden = !on; }, open(id) { return !$(id).hidden; },
  timed(id, text, ms, cls) { const e = $(id); e.textContent = text; e.className = 'on' + (cls ? ' ' + cls : ''); clearTimeout(this.tm[id]); this.tm[id] = setTimeout(() => e.classList.remove('on'), ms); },
  toast(t) { this.timed('toast', t, 3600); }, caption(t) { if (OPT.cap) this.timed('cap', t, 1700); }, cue(k, t) { this.timed('cue', t, k === 'chase' ? 4000 : 2200, k); },
  flash(k) { $('flash').style.opacity = OPT.calm ? 0 : k; if (OPT.calm) $('fade').style.opacity = k || ''; $('flash').style.background = k >= 1 ? '#071110' : '#fff'; },
  fade(fn) { const f = $('fade'); f.classList.add('on'); this.busy = true; setTimeout(() => { fn(); f.classList.remove('on'); this.busy = false; }, 420); },
  noise(r, masked) { this.nz = Math.max(this.nz || 0, clamp(r / 13, 0.08, 1)); this.nm = masked; },
  goals() { const S = G.S; return Object.values(GOALS).map(g => `<div><h3>${g.title}</h3><ul>${g.rows.map(r => `<li class="${S && r[1](S) ? 'ok' : ''}">${r[0]}</li>`).join('')}</ul></div>`).join(''); },
  sync(g) {
    const S = g.S, p = g.pl; if (!S) return; const held = Object.keys(S.items).filter(k => S.items[k].at === 'held');
    $('inv').innerHTML = held.map(k => `<div class="it"><img src="${this.icons[k]}" alt="${ITEM_INFO[k].name}" title="${ITEM_INFO[k].name}"></div>`).join('') + [['bottle', S.bottles, 'Q'], ['flare', S.flares, 'G']].filter(c => c[1]).map(c => `<div class="it cons"><img src="${this.icons[c[0]]}" alt="${c[0] === 'bottle' ? 'Bottles' : 'Cameras'}"><kbd>${c[2]}</kbd><b>${c[1]}</b></div>`).join('');
    for (const [id, n] of [['tBottle', S.bottles], ['tFlare', S.flares]]) { $(id).querySelector('b').textContent = n; $(id).classList.toggle('off', !n); }
    $('tCrouch').classList.toggle('on', p.crouch); $('tTorch').classList.toggle('on', p.torch); $('slats').className = p.hide ? p.hide.hide : ''; [...$('sides').querySelectorAll('b')].forEach((e, i) => e.classList.toggle('on', i < S.tide)); $('sides').setAttribute('aria-label', 'Sides heard: ' + S.tide + ' of ' + TIDES);
  },
  frame(g, dt) {
    const S = g.S, p = g.pl, H = g.H, u = g.target, on = g.horn, start = HORN.every - HORN.len;
    $('hornF').style.strokeDashoffset = 169.6 * (1 - S.horn / HORN.every); const ht = String(Math.ceil(on ? HORN.every - S.horn : start - S.horn)); if ($('hornT').textContent !== ht) $('hornT').textContent = ht; $('horn').classList.toggle('on', on);
    const pr = $('prompt'), vis = u && !g.cut; pr.classList.toggle('on', !!vis); if (vis) { const t = u.label + (u.hold ? ' (hold)' : ''); if ($('promptT').textContent !== t) $('promptT').textContent = t; pr.classList.toggle('no', !!u.no); pr.classList.toggle('hold', !!u.hold); $('holdF').style.strokeDashoffset = 106.8 * (1 - (u.hold ? clamp(g.prog, 0, 1) : 0)); } $('tUse').classList.toggle('hot', !!(vis && !u.no)); $('dot').style.opacity = vis ? 1 : 0.5;
    const arc = $('arc'), k = H.mood === 'pink' ? 1 : H.mood === 'amber' ? 0.75 : clamp(H.aw * 1.8, 0, 1); arc.style.opacity = g.cut || H.dist > 24 ? 0 : k; if (k > 0.02) { arc.style.transform = `rotate(${-wrapAngle(Math.atan2(H.x - p.x, H.z - p.z) - p.yaw)}rad)`; arc.firstElementChild.style.stroke = H.mood === 'pink' ? '#ff4f86' : H.mood === 'amber' ? '#ffbe3d' : '#fff4e4'; }
    $('vig').classList.toggle('hot', H.mood === 'pink'); const st = $('stam'); st.classList.toggle('on', p.stam < 0.98); st.classList.toggle('out', p.tired); st.firstElementChild.style.transform = `scaleX(${p.stam})`; const br = $('breath'); br.classList.toggle('on', p.breath < 0.98); br.firstElementChild.style.transform = `scaleX(${p.breath})`; $('wet').style.opacity = p.under ? 1 : 0;
    this.nz = Math.max(0, (this.nz || 0) - dt * 1.5); const n = Math.ceil(this.nz * 5 - 0.01); if (n !== this.nn || this.nm !== this.nmo) { this.nn = n; this.nmo = this.nm; [...$('noise').children].slice(0, 5).forEach((e, i) => e.classList.toggle('on', i < n)); $('noise').classList.toggle('mask', !!this.nm); }
  },
  note(n) { const e = $('note'); e.querySelector('h2').textContent = n.title; const d = e.querySelector('.paper div'); d.textContent = ''; n.body.forEach(t => { const p = document.createElement('p'); p.textContent = t; d.append(p); }); this.modal('note'); },
  latch(g, o) {
    const S = g.S, d = $('dials'); const draw = () => { d.innerHTML = S.dial.map((v, i) => `<button data-i="${i}" aria-label="Dial ${i + 1}, ${COVER_NAMES[v]}. Change"><img src="${this.flagImg[v]}" alt="">${COVER_NAMES[v]}</button>`).join(''); }; draw(); $('latchT').textContent = '';
    d.onclick = e => { const b = e.target.closest('button'); if (!b) return; const i = +b.dataset.i; S.dial[i] = (S.dial[i] + 1) % 6; Snd.click(); draw(); $('latchT').textContent = ''; d.children[i].focus(); };
    $('bTry').onclick = () => { if (S.dial.every((v, i) => v === S.code[i])) { o.locked = false; S.tower = 1; Snd.unlock(); this.close('latch'); this.toast('The lift doors are open.'); g.noise(o.d.x, o.d.z, 5); g.save(); } else { Snd.locked(); $('latchT').textContent = 'Wrong records. Check the covers over the atrium again.'; g.noise(o.d.x, o.d.z, 6); } }; this.modal('latch', true);
  },
  /* live leaves the game running behind the panel */
  modal(id, live) { G.using = false; this.show(id); document.exitPointerLock && document.exitPointerLock(); this.halt = !live; Input.reset(); const b = $(id).querySelector('button'); if (b) b.focus({ preventScroll: true }); },
  close(id) { this.show(id, false); if (id === 'how' || id === 'set') { if (this.open('pause') || this.open('title')) return; } this.halt = false; if (G.mode === 'play') Input.lock(); },
  closeAll() { for (const id of ['note', 'latch', 'slate', 'pause', 'how', 'set']) this.show(id, false); this.halt = false; },
  pause() { if (G.mode !== 'play' || G.cut || this.anyOpen()) return; $('pause').querySelector('.goals').innerHTML = this.goals(); G.save(); this.modal('pause'); if (Snd.ctx) Snd.ctx.suspend(); },
  resume() { if (Snd.ctx) Snd.ctx.resume(); this.close('pause'); },
  slate() { if (this.open('slate')) { this.close('slate'); return; } if (G.mode !== 'play' || G.cut || this.anyOpen()) return; $('slate').querySelector('.goals').innerHTML = this.goals(); this.modal('slate'); },
  anyOpen() { return ['note', 'latch', 'slate', 'pause', 'how', 'set', 'veil'].some(i => this.open(i)); },
  veil(h, t, n, done) { const v = $('veil'); v.querySelector('h2').textContent = h; $('veilT').textContent = t; $('veilS').textContent = TIDIED.v ? 'He has put everything you were carrying on the island in his shoe closet.' : ''; TIDIED.v = false; this.show('veil'); this.halt = true; [...v.querySelectorAll('.disc')].forEach((e, i) => { e.classList.toggle('on', i < n); e.classList.toggle('now', i === n - 1); }); document.exitPointerLock && document.exitPointerLock(); Input.reset(); const b = v.querySelector('button'); b.onclick = () => { this.show('veil', false); this.halt = false; done(); Input.lock(); }; if (!coarse) setTimeout(() => b.focus(), 50); },
  time(s) { s = Math.round(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); },
  end(g, how) {
    const S = g.S, T = { lit: ['The city heard it', 'All four sides, live, to nine million people. There is a long silence. Then everybody on every street starts to laugh, and Magnus Vane quietly asks you to see yourself out.'], away: ['You left early', 'The gold buggy does eleven miles an hour, but he is in platform shoes. The last thing you hear is a key change, a long way behind you.'], over: ['You are in the entourage now', 'Side four ends. He asks what your favourite part was. There is a lanyard with your name on it, and the tour is eighteen months.'] }[how];
    $('endH').textContent = T[0]; $('endT').textContent = T[1]; $('endS').innerHTML = [['Time', this.time(S.time)], ['Sides heard', S.tide + ' of ' + TIDES], ['Difficulty', DIFFS[S.diff].name]].map(r => `<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join(''); this.show('hud', false); this.show('end'); $('vig').classList.remove('hot'); $('slats').className = ''; $('wet').style.opacity = 0; document.exitPointerLock && document.exitPointerLock(); Main.outside(how === 'lit' ? 'lit' : how === 'away' ? 'away' : 'over'); if (!coarse) setTimeout(() => $('bAgain').focus(), 50);
  },
  title() { G.mode = 'title'; this.closeAll(); this.show('hud', false); this.show('end', false); this.show('veil', false); this.flash(0); this.show('title'); this.show('menu'); $('vig').classList.remove('hot'); $('slats').className = ''; $('wet').style.opacity = 0; this.menu(); Main.outside('title'); },
  menu() {
    $('diff').innerHTML = Object.keys(DIFFS).map(k => `<button role="radio" aria-checked="${k === OPT.diff}" data-k="${k}">${DIFFS[k].name}</button>`).join(''); $('diffT').textContent = DIFF_TEXT[OPT.diff]; const run = store.get('run', null); this.show('bCont', !!run); $('bPlay').textContent = run ? 'New run' : 'Start'; $('bPlay').classList.toggle('pri', !run); $('bCont').classList.toggle('pri', !!run);
    const b = store.get('best', {}), l = b[OPT.diff + '.lit'], a = b[OPT.diff + '.away']; $('best').textContent = l || a ? 'Best: ' + [l && 'leak ' + this.time(l), a && 'buggy ' + this.time(a)].filter(Boolean).join(', ') : '';
  },
  saveOpt() { store.set('opt', OPT); },
  init() {
    $('diff').onclick = e => { const b = e.target.closest('button'); if (b) { OPT.diff = b.dataset.k; this.saveOpt(); this.menu(); } }; $('bPlay').onclick = () => Main.play(false); $('bCont').onclick = () => Main.play(true); $('bAgain').onclick = () => Main.play(false); $('bTitle').onclick = () => this.title();
    $('bHow').onclick = $('bHow2').onclick = () => this.show('how'); $('bSet').onclick = $('bSet2').onclick = () => this.show('set'); $('bPause').onclick = () => this.pause(); $('bResume').onclick = () => this.resume(); $('bSlate').onclick = () => this.slate(); $('bQuit').onclick = () => { if (Snd.ctx) Snd.ctx.resume(); Snd.stopHorn(); G.save(); this.title(); };
    document.querySelectorAll('.x').forEach(b => { b.onclick = () => this.close(b.closest('.scr').id); }); $('keys').innerHTML = (coarse ? TOUCH_KEYS : KEYS).map(k => `<tr><td>${k[0]}</td><td>${k[1]}</td></tr>`).join('');
    const bind = (id, k, ev, fn) => { const e = $(id), ck = e.type === 'checkbox'; ck ? (e.checked = OPT[k]) : (e.value = OPT[k]); e.addEventListener(ev, () => { OPT[k] = ck ? e.checked : e.type === 'range' ? +e.value : e.value; this.saveOpt(); fn && fn(); }); };
    bind('sVol', 'vol', 'input', () => Snd.setVol(OPT.vol)); bind('sBri', 'bri', 'input', () => Main.bright()); bind('sSen', 'sen', 'input'); bind('sQua', 'qua', 'change'); bind('sInv', 'inv', 'change'); bind('sCap', 'cap', 'change'); bind('sCalm', 'calm', 'change'); this.flagImg = [0, 1, 2, 3, 4, 5].map(i => coverCanvas(i, 200).toDataURL());
  }
};

/* ---- input ---------------------------------------------------------------- */
const Input = {
  k: {}, lx: 0, ly: 0, jx: 0, jy: 0, jrun: false, noLock: false, drag: null, sid: null, lid: null,
  reset() { this.k = {}; this.jx = this.jy = 0; this.jrun = false; this.sid = this.lid = null; this.drag = null; this.lx = this.ly = 0; $('stick').classList.remove('on'); G.release(); },
  get locked() { return document.pointerLockElement === $('c'); },
  lock() { if (document.body.classList.contains('touch') || this.noLock || this.locked) return; try { const r = $('c').requestPointerLock(); if (r && r.catch) r.catch(() => { this.refused(); }); } catch (e) { this.refused(); } },
  /* embedded frames may refuse capture: fall back to dragging */
  refused() { this.fails = (this.fails || 0) + 1; if (this.fails === 2) UI.toast('Hold the mouse button and drag to look.'); if (this.fails > 1) this.noLock = true; },
  read() { const k = this.k, o = { mx: (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + this.jx, my: (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + this.jy, run: !!(k.ShiftLeft || k.ShiftRight) || this.jrun, lx: this.lx * OPT.sen, ly: this.ly * OPT.sen * (OPT.inv ? -1 : 1) }; this.lx = this.ly = 0; return o; },
  init() {
    const c = $('c'), live = () => G.mode === 'play' && !UI.halt && !UI.anyOpen();
    addEventListener('keydown', e => {
      if (e.code === 'Tab' && G.mode === 'play' && !UI.open('latch') && !UI.open('pause') && !UI.open('veil') && !UI.open('how') && !UI.open('set') && !UI.open('note')) { e.preventDefault(); if (!e.repeat) UI.slate(); return; }
      if (e.code === 'Escape' || e.code === 'KeyP') { if (e.repeat) return; for (const id of ['how', 'set', 'note', 'latch', 'slate']) if (UI.open(id)) { UI.close(id); return; } if (UI.open('pause')) UI.resume(); else UI.pause(); return; }
      if (e.code === 'KeyE' && UI.open('note')) { UI.close('note'); return; } if (!live() || e.ctrlKey || e.metaKey) return; if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); this.k[e.code] = true; if (e.repeat) return;
      if (e.code === 'KeyE') G.press(); if (e.code === 'KeyC') G.crouch(); if (e.code === 'KeyF') G.torch(); if (e.code === 'KeyQ') G.throwIt('bottle'); if (e.code === 'KeyG') G.throwIt('flare');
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
    tap('tUse', () => G.press(), () => G.release()); tap('tCrouch', () => G.crouch()); tap('tTorch', () => G.torch()); tap('tBottle', () => G.throwIt('bottle')); tap('tFlare', () => G.throwIt('flare')); document.addEventListener('touchmove', e => { if (!e.target.closest('.scr')) e.preventDefault(); }, { passive: false }); document.addEventListener('gesturestart', e => e.preventDefault()); if (coarse) this.touchMode();
  },
  touchMode() { document.body.classList.add('touch'); },
  stick(e) { let dx = e.clientX - this.sx, dy = e.clientY - this.sy; const d = Math.hypot(dx, dy), R = 52, k = d > R ? R / d : 1; this.jrun = d > 82 && dy < 0; $('stick').classList.toggle('run', this.jrun); dx *= k; dy *= k; $('stick').firstElementChild.style.transform = `translate(${dx}px,${dy}px)`; const m = clamp((Math.min(d, R) / R - 0.14) / 0.86, 0, 1), l = Math.hypot(dx, dy) || 1; this.jx = dx / l * m; this.jy = -dy / l * m; }
};
