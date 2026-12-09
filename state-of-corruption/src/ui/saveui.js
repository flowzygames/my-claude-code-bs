// Save Game / Load Game: the slot screen (pause menu and title menu), the save-code screens that carry a save from one
// browser to another, and the small "Autosaved" chip. The slots themselves are in game/save.js.
import { G } from '../g.js';
import { el, fmtMoney } from '../util.js';

const CSS = `.svlist{display:flex;flex-direction:column;gap:8px}
.svrow{display:flex;align-items:center;gap:14px;padding:10px 14px;background:rgba(255,255,255,.04);border:1px solid var(--line);border-radius:10px}
.svrow.auto{border-color:rgba(122,208,255,.35)}
.svrow.empty .svi b,.svrow.empty .svt{color:var(--dim)}
.svi{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.svi b{font:400 22px/1 var(--head);letter-spacing:2px;color:var(--amber)}
.svrow.auto .svi b{color:#7ad0ff}
.svi .svt{font:700 17px var(--body);color:#fff}
.svi small{font:600 13px/1.3 var(--body);color:var(--dim)}
.sva{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.sva .btn{padding:7px 14px;font-size:14px!important}
.svnote{margin:0 0 10px;padding:9px 12px;border-radius:8px;border:1px solid var(--line);background:rgba(255,255,255,.05);font:600 15px/1.35 var(--body);color:#dfe5ee}
.svnote.warn{border-color:rgba(255,176,61,.6);background:rgba(255,176,61,.12);color:#ffd9a0}
.svnote.ok{border-color:rgba(111,208,140,.5);background:rgba(111,208,140,.1);color:#a8ebbd}
.svnote.bad{border-color:rgba(255,90,74,.55);background:rgba(255,90,74,.1);color:#ffb0a6}
.svp{margin:0 0 10px;font:500 16px/1.4 var(--body);color:#cfd5dd}
.svcode{display:block;width:100%;box-sizing:border-box;height:150px;resize:none;margin:0 0 10px;padding:10px;border-radius:8px;border:1px solid var(--line);background:#06080c;color:#9fe38a;font:13px/1.35 ui-monospace,Menlo,Consolas,monospace;word-break:break-all;user-select:text;-webkit-user-select:text;pointer-events:auto}
.svcode:focus{outline:none;border-color:var(--amber)}
.svchip{position:absolute;top:12px;left:50%;transform:translate(-50%,-8px);padding:5px 12px;border-radius:999px;background:rgba(9,12,18,.82);border:1px solid var(--line);font:700 12px var(--body);letter-spacing:2px;text-transform:uppercase;color:#a8ebbd;opacity:0;transition:opacity .35s,transform .35s;pointer-events:none;z-index:5}
.svchip.on{opacity:1;transform:translate(-50%,0)}
@media (max-width:760px){.svrow{flex-direction:column;align-items:stretch}.sva{justify-content:flex-start}}`;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const slotName = (s) => (s === 'auto' ? 'AUTOSAVE' : 'SLOT ' + s);
function played(sec) { const m = Math.floor(sec / 60), h = Math.floor(m / 60); return h ? `${h} h ${m % 60} min played` : `${Math.max(1, m)} min played`; }
function savedAt(when) { try { return new Date(when).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
// a page inside someone else's frame (the published artifact) cannot start a download; a page of its own can
const canDownload = () => { try { return window.top === window.self; } catch (e) { return false; } };

export class SaveUI {
  constructor(menus) {
    this.m = menus; this.on = false; this.mode = 'load'; this.from = 'pause'; this.view = 'list'; this.slot = null; this.msg = ''; this._nav = null;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.chipEl = el('div', 'svchip', '', document.getElementById('ui'));
  }
  // the corner note for an autosave
  chip(text) { const c = this.chipEl; c.textContent = '● ' + text; c.classList.add('on'); clearTimeout(this._ct); this._ct = setTimeout(() => c.classList.remove('on'), 2400); }
  _reg() {
    if (this._nav || !G.padnav) return;
    // above the pause / panel screen: B steps back out of this screen instead of closing the whole menu
    this._nav = G.padnav.register({ id: 'saves', priority: 26, active: () => this.on && this.m.modal.classList.contains('on'), root: () => this.m.panel, back: () => this.back(), start: () => { this.on = false; this.m.close(); }, initial: (L) => L.find((e) => e.classList.contains('pri')) || L[0], hints: () => [['A', 'Select'], ['B', 'Back']] });
  }
  _ask(o) { return G.padnav && G.padnav.confirm ? G.padnav.confirm(o) : Promise.resolve(true); }

  // mode: 'save' | 'load'; from: 'pause' | 'main'
  open(mode, from) {
    const m = this.m; this._reg(); this.mode = mode; this.from = from; this.view = 'list'; this.msg = ''; this.slot = null;
    m.panel.classList.remove('wide');
    if (from === 'main') { m.fromMain = true; m.open = 'panel'; m._show(); } else m.wmap.unmount();
    this.on = true; this.render();
  }
  back() { if (this.view !== 'list') { this.view = 'list'; this.render(); return; } this.leave(); }
  leave() { this.on = false; if (this.from === 'main') this.m.close(); else this.m.renderPause(); }

  render() {
    if (this.view === 'export') return this._export(); if (this.view === 'import') return this._import();
    const S = G.save, p = this.m.panel, save = this.mode === 'save', why = save ? S.blocked() : '';
    let h = `<div class="ph"><h2>${save ? 'SAVE GAME' : 'LOAD GAME'}</h2><div class="sub">${save ? 'Pick a slot to save in' : 'Pick a save to load'}</div></div><div class="pb">`;
    if (!S.persistent()) h += '<div class="svnote warn">This browser is not keeping saves (a guest or private window, or storage is blocked), so they will be gone when this tab closes. Use <b>Copy code</b> on a save and keep the code somewhere safe.</div>';
    if (why) h += `<div class="svnote warn">${esc(why)}</div>`;
    if (this.msg) h += `<div class="svnote ok">${esc(this.msg)}</div>`;
    h += '<div class="svlist">';
    for (const { slot, info } of S.list()) {
      const auto = slot === 'auto'; let body, acts = '';
      if (!info) { body = `<span class="svt">${auto ? 'Nothing yet. The game saves here by itself as you play.' : 'Empty'}</span>`; if (save && !auto) acts = `<button class="btn pri" data-a="save" data-s="${slot}"${why ? ' disabled' : ''}>Save here</button>`; }
      else if (info.bad) { body = '<span class="svt">Damaged save</span><small>It cannot be read. Deleting it frees the slot.</small>'; acts = `<button class="btn" data-a="del" data-s="${slot}">Delete</button>`; }
      else {
        const bits = [info.district, `Day ${info.day}${info.clock ? ', ' + info.clock : ''}`, info.car ? 'in the ' + info.car : '', info.playT >= 0 ? played(info.playT) : '', info.when ? 'saved ' + savedAt(info.when) : ''].filter(Boolean);
        body = `<span class="svt">${esc(info.title)} · ${info.pct}% · ${fmtMoney(info.money)}</span><small>${esc(bits.join(' · '))}</small>`;
        if (save) acts = auto ? '' : `<button class="btn pri" data-a="save" data-s="${slot}"${why ? ' disabled' : ''}>Save here</button>`; else acts = `<button class="btn pri" data-a="load" data-s="${slot}">Load</button>`;
        acts += `<button class="btn" data-a="code" data-s="${slot}">Copy code</button><button class="btn" data-a="del" data-s="${slot}">Delete</button>`;
      }
      h += `<div class="svrow${auto ? ' auto' : ''}${info ? '' : ' empty'}"><div class="svi"><b>${slotName(slot)}</b>${body}</div><div class="sva">${acts}</div></div>`;
    }
    h += '</div></div><div class="pf"><button class="btn" data-a="import">Enter save code</button><button class="btn pri" data-a="back">Back</button></div>';
    p.innerHTML = h; this.msg = '';
    const slotOf = (b) => (b.dataset.s === 'auto' ? 'auto' : +b.dataset.s);
    for (const b of p.querySelectorAll('button[data-a]')) {
      const a = b.dataset.a;
      b.onclick = a === 'back' ? () => this.back() : a === 'import' ? () => { this.view = 'import'; this.render(); } : a === 'save' ? () => this._save(slotOf(b)) : a === 'load' ? () => this._load(slotOf(b)) : a === 'code' ? () => { this.slot = slotOf(b); this.view = 'export'; this.render(); } : () => this._delete(slotOf(b));
    }
  }
  async _save(slot) {
    const S = G.save; if (S.blocked()) { this.render(); return; }
    const i = S.info(slot);
    if (i && !(await this._ask({ title: `SAVE OVER ${slotName(slot)}?`, text: i.bad ? 'The damaged save in this slot is replaced.' : `This replaces: ${S.summary(slot)}.`, yes: 'Save over it', no: 'Cancel' }))) return;
    if (!this.on) return;
    S.save(false, slot); this.msg = `Saved to ${slotName(slot).toLowerCase()}.`; this.render();
  }
  async _load(slot) {
    const S = G.save, i = S.info(slot); if (!i || i.bad) { this.render(); return; }
    if (this.from === 'pause' && !(await this._ask({ title: `LOAD ${slotName(slot)}?`, text: `${S.summary(slot)}. Anything you did since your last save is lost${G.missions && G.missions.active ? ', and the current job is abandoned' : ''}.`, yes: 'Load it', no: 'Cancel' }))) return;
    if (!this.on) return;
    const m = this.m, fromMain = this.from === 'main'; this.on = false; m.close();
    if (fromMain) { m.hideMain(); G.story.continueGame(slot); } else G.story.loadGame(slot);
  }
  async _delete(slot) {
    const S = G.save;
    if (!(await this._ask({ title: `DELETE ${slotName(slot)}?`, text: (S.summary(slot) || 'This save') + ' will be gone for good.', yes: 'Delete it', no: 'Keep it' }))) return;
    if (!this.on) return;
    S.remove(slot); this.msg = `${slotName(slot).charAt(0) + slotName(slot).slice(1).toLowerCase()} deleted.`; this.render();
  }

  // ---------------------------------------------------------------- a save as a code
  _export() {
    const S = G.save, p = this.m.panel, slot = this.slot;
    p.innerHTML = `<div class="ph"><h2>SAVE CODE</h2><div class="sub">${slotName(slot)} · ${esc(S.summary(slot))}</div></div><div class="pb"><p class="svp">This code is your save. Keep it somewhere you can open on the other computer: email it to yourself, or paste it into a document. There, open <b>Load Game</b>, choose <b>Enter save code</b> and paste it in.</p><textarea class="svcode" readonly spellcheck="false">Working…</textarea><div class="svnote" style="display:none"></div></div><div class="pf">${canDownload() ? '<button class="btn" data-a="file">Download as a file</button>' : ''}<button class="btn pri" data-a="copy" disabled>Copy code</button><button class="btn" data-a="back">Back</button></div>`;
    const ta = p.querySelector('textarea'), note = p.querySelector('.svnote'), copy = p.querySelector('[data-a=copy]'), file = p.querySelector('[data-a=file]');
    const say = (t, cls) => { note.className = 'svnote ' + cls; note.textContent = t; note.style.display = ''; };
    p.querySelector('[data-a=back]').onclick = () => this.back();
    let code = '';
    S.exportCode(slot).then((c) => { code = c; if (this.view !== 'export' || !ta.isConnected) return; ta.value = c; copy.disabled = false; }).catch((e) => say(e.message, 'bad'));
    const selectAll = () => { try { ta.focus(); ta.select(); } catch (e) { /* ignore */ } };
    ta.onclick = selectAll;
    copy.onclick = () => {
      if (!code) return;
      const fail = () => { selectAll(); say('The code is selected: press Ctrl+C (or long-press and Copy) to copy it.', 'warn'); };
      try { navigator.clipboard.writeText(code).then(() => say('Copied. Paste it somewhere you can reach from the other computer.', 'ok'), fail); } catch (e) { fail(); }
    };
    if (file) file.onclick = () => {
      if (!code) return;
      try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([code], { type: 'text/plain' })); a.download = `state-of-corruption-save-${slot}.txt`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); say('Saved to your downloads as a text file. Its contents are the code.', 'ok'); } catch (e) { say('This page cannot download files. Copy the code instead.', 'warn'); }
    };
  }
  _import() {
    const S = G.save, p = this.m.panel;
    p.innerHTML = '<div class="ph"><h2>ENTER SAVE CODE</h2><div class="sub">Bring a save from another computer</div></div><div class="pb"><p class="svp">Click the box and paste the code (Ctrl+V), or load the save file. The save is added to an empty slot. Nothing you have is replaced.</p><textarea class="svcode" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="SOC2…"></textarea><div class="svnote" style="display:none"></div><input type="file" accept=".txt,text/plain" style="display:none"></div><div class="pf"><button class="btn" data-a="file">Load a save file</button><button class="btn pri" data-a="use">Use this code</button><button class="btn" data-a="back">Back</button></div>';
    const ta = p.querySelector('textarea'), note = p.querySelector('.svnote'), fi = p.querySelector('input[type=file]');
    const say = (t, cls) => { note.className = 'svnote ' + cls; note.textContent = t; note.style.display = ''; };
    const use = () => {
      if (!ta.value.trim()) { say('Paste a save code into the box first.', 'warn'); return; }
      S.importCode(ta.value).then((slot) => { if (this.view !== 'import') return; this.msg = `Save added to ${slotName(slot).toLowerCase()}: ${S.summary(slot)}.`; this.view = 'list'; this.mode = this.from === 'main' ? 'load' : this.mode; this.render(); }).catch((e) => say(e.message, 'bad'));
    };
    p.querySelector('[data-a=back]').onclick = () => this.back();
    p.querySelector('[data-a=use]').onclick = use;
    p.querySelector('[data-a=file]').onclick = () => fi.click();
    fi.onchange = () => { const f = fi.files && fi.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { ta.value = String(r.result || ''); use(); }; r.onerror = () => say('That file could not be read.', 'bad'); r.readAsText(f); fi.value = ''; };
    if (G.input && G.input.lastDevice !== 'pad') setTimeout(() => { try { ta.focus(); } catch (e) { /* ignore */ } }, 30);
  }
}
