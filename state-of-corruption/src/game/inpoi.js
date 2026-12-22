// The hand-built rooms of the story's places (Rosa's diner, the Rusty Anchor, Club Elysium and the Neon Lotus, the Ledger's
// newsroom, the Meridian atrium, the hospitals, the police stations, the safehouses) placed inside their own buildings.
// interiors.js still builds each room once, far away; here its group is moved into the POI's building with a frame (its
// exit doorway on the building's street door, turned to face the street) and its colliders are copied there, turned.
// The story's own rooms (Rosa's flat, the VIP room, the back room, the interrogation room, the bullpen, the ward, the
// penthouse) sit upstairs in the same building, over the place's room, and are only entered by their scenes.
// I.toWorld(lx, lz) / I.at / I.p / I.p3 / I.yaw turn a room's local offsets (from its corner x0, z0) into the world.
import { G } from '../g.js';
import { POI } from '../world/map.js';
import { Frame, Door, addFloor, buildingFor } from '../world/inworld.js';
import { POI_ROOM } from './interiors.js';

const WALL = 0.4;
// one entry per place and room: {id, poi, t, kind, x, z}
const ENTRIES = new Map();
export function poiEntry(kind, poi) {
  const I = G.interiors; if (!I || !poi || !poi.door || !poi.rect) return null; const t = I.templateFor(kind, poi); if (!t) return null;
  const id = poi.id + ':' + t.key; let e = ENTRIES.get(id);
  if (!e) { e = { id, poi, t, kind, x: poi.door.x, z: poi.door.z, story: !POI_ROOM.has(t.kind) }; ENTRIES.set(id, e); }
  return e;
}
// How high the story's rooms sit: clear of the room at street level and of the slab over it (its ceiling is solid for
// 1.5 m). All of them used to be at 4.6 m, inside that slab everywhere but over the bar: the slab pushed the player out
// through the wall the moment a scene began, the room was dropped behind him, and the scene played out in mid-air.
const SLAB = 1.5;
function upstairs(p) { const g = POI_ROOM.has(p.kind) && G.interiors.templateFor(p.kind, p); return Math.max(4.6, g && g.h ? g.h + SLAB + 0.1 : 0); }
const KEYS = new Map(); let KN = 0; // a template is one group: two places sharing one can't both have it
export function planPoi(e) {
  if (e._plan !== undefined) return e._plan;
  e._plan = null; const p = e.poi, t = e.t; if (!t.group || !t.cols) return null;
  const dx = Math.round(p.dir.x), dz = Math.round(p.dir.z); if (Math.abs(dx) + Math.abs(dz) !== 1) return null;
  const rot = dz > 0 ? 0 : dx > 0 ? 1 : dz < 0 ? 2 : 3, dy = e.story ? upstairs(p) : 0;
  const F = new Frame(t.x0 + t.w / 2, t.z0 + t.d + WALL + 0.02, p.door.x, p.door.z, rot, dy);
  const rect = F.rect(t.x0 - WALL, t.z0 - WALL, t.x0 + t.w + WALL, t.z0 + t.d + WALL), R = p.rect;
  // the room must stand inside the building (a little slack for the porch line)
  const fits = rect.x0 > R.x0 - 0.6 && rect.x1 < R.x1 + 0.6 && rect.z0 > R.z0 - 0.6 && rect.z1 < R.z1 + 0.6;
  if (!fits && !e.story) return null;
  if (!KEYS.has(t.key)) KEYS.set(t.key, ++KN);
  const k = KEYS.get(t.key), inner = F.rect(t.x0, t.z0, t.x0 + t.w, t.z0 + t.d);
  const vol = [{ x0: inner.x0 - 0.2, z0: inner.z0 - 0.2, x1: inner.x1 + 0.2, z1: inner.z1 + 0.2, y0: dy - 0.1, y1: dy + t.h + 0.3 }, { x0: 1e6 + k, z0: 0, x1: 1e6 + k + 0.5, z1: 0.5, y0: 0, y1: 1 }];
  const ux = F.dx(1, 0), uz = F.dz(1, 0), xs = [], zs = []; for (const a of [-1.0, 1.0]) for (const o of [-0.3, 0.55]) { xs.push(p.door.x + ux * a + p.dir.x * o); zs.push(p.door.z + uz * a + p.dir.z * o); }
  const holes = e.story ? [] : [{ x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), y0: -0.8, y1: 2.6 }];
  e._plan = { F, rot, dy, rect, inner, vol, holes, front: { x: p.door.x, z: p.door.z }, back: null, bldg: buildingFor(R), t };
  return e._plan;
}

export const poiProvider = {
  key: (e) => 'p:' + e.id,
  // free roam streams the places' own rooms; the story's rooms are placed when their scene asks
  candidates(x, z, r, out) {
    out.length = 0; for (const id in POI) { const p = POI[id]; if (!p.kind || !p.door || Math.abs(p.door.x - x) > r || Math.abs(p.door.z - z) > r) continue; if (G.shops && G.shops.handles(id)) continue; if (!POI_ROOM.has(p.kind)) continue; const e = poiEntry(p.kind, p); if (e) out.push(e); }
    return out;
  },
  plan: (e) => planPoi(e),
  *gen(s) {
    const e = s.e, p = s.plan, t = e.t, F = p.F;
    // the room's group comes here (it is one group per room: whoever had it gives it up)
    if (t.owner && t.owner !== s && !t.owner.dead) G.inworld.unload(t.owner, true);
    t.owner = s; const g = t.group; g.matrixAutoUpdate = false; F.matrix(g.matrix); g.matrixWorldNeedsUpdate = true; g.visible = true;
    for (const b of t.cols) { if (b.dead && !b._tpl) continue; const r = F.rect(b.x0, b.z0, b.x1, b.z1); s.cols.push(G.col.addBox(r.x0, r.z0, r.x1, r.z1, b.y0 + F.dy, b.y1 + F.dy, { noCam: !!b.noCam })); }
    yield;
    s.floors.push(addFloor({ ...p.inner, h: F.dy, hole: F.dy === 0 }));
    if (!e.story) {
      const cx = t.x0 + t.w / 2, Z1 = t.z0 + t.d, a = { x: F.X(cx - 1.0, Z1 - 0.1), z: F.Z(cx - 1.0, Z1 - 0.1) }, c = { x: F.X(cx + 1.0, Z1 + WALL + 0.05), z: F.Z(cx + 1.0, Z1 + WALL + 0.05) };
      s.floors.push(addFloor({ x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z), h: 0, hole: true }));
      // two leaves in the doorway, hinged at the jambs, opening inwards
      const mk = (o) => { const d = new Door(o); s.group.add(d.root); s.doors.push(d); return d; };
      for (const sg of [-1, 1]) { const hx = F.X(cx + sg * 1.0, Z1 + 0.2), hz = F.Z(cx + sg * 1.0, Z1 + 0.2); mk({ kind: 'front', hx, hz, ux: F.dx(-sg, 0), uz: F.dz(-sg, 0), nx: F.dx(0, -1), nz: F.dz(0, -1), w: 1.0, h: 2.5, glass: true, swing: 1.4 }); }
      s.front = s.doors[0]; s.holes = p.holes;
      if (p.bldg) s.cuts.push({ b: p.bldg, ...F.rect(t.x0 - WALL - 0.05, t.z0 - WALL - 0.05, t.x0 + t.w + WALL + 0.05, t.z0 + t.d + WALL + 0.5), y1: t.h + 1.2 });
    } else if (p.bldg) s.cuts.push({ b: p.bldg, ...p.rect, y0: F.dy - 0.3, y1: F.dy + t.h + 1.2 });
    s.ins = [{ ...p.inner, y0: F.dy - 0.4, y1: F.dy + t.h }]; s.look = { tint: t.tint, level: t.level };
    s.people = () => (G.interiors.cur && G.interiors.cur.shell === s ? G.interiors.npcs : null);
  },
  depth(s, x, z) { const F = s.plan.F, t = s.e.t, sx = F.sx(x, z) - t.x0, sz = F.sz(x, z) - t.z0; return Math.min(t.d + WALL - sz, sx + WALL, t.w + WALL - sx, sz + WALL) + 0.2; },
  onUnload(s) { const t = s.e.t; if (G.interiors && G.interiors.cur && G.interiors.cur.shell === s) G.interiors.leave(true, true); if (t.owner === s) { t.owner = null; t.group.visible = false; t.group.matrix.identity(); t.group.matrixWorldNeedsUpdate = true; } },
  onInside(s, on) { if (G.interiors) G.interiors.inplaceInside(s, on); },
  deactivate(s) { if (G.interiors && G.interiors.cur && G.interiors.cur.shell === s) G.interiors.leave(true, true); },
};
