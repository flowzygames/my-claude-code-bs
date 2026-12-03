// Apartment blocks in place: the lobby behind the street door, the corridor of the floor you take the lift to (at its real
// height in the same building) and the flat behind the door you open. bldgint.js lays the three out side by side in source
// space; here each gets a frame. The lobby's street door sits on the real doorway; the corridor's lift on top of the lobby's
// (turned whichever way keeps it inside the building; the cab opens both sides); the flat behind the corridor wall at its door.
// A plan is per floor and flat (the shell is rebuilt when you change floor or open another door, while you ride or step).
import { G } from '../g.js';
import { Frame, Regions, Door, RollDoor, addFloor, buildingFor, inBuilding } from '../world/inworld.js';
import * as M from '../world/map.js';
import { BX, BZ } from '../world/bldgint.js';
import { seedOf } from '../world/shopint.js';
import { clamp } from '../util.js';

const T = 0.18, LW = 9, LD = 10, FH = 3.2;
const inside = (r, R, tol = 0.15) => r.x0 > R.x0 - tol && r.x1 < R.x1 + tol && r.z0 > R.z0 - tol && r.z1 < R.z1 + tol;

export function sel(e) { return e._sel || (e._sel = { floor: 1, unit: null }); }
export function planApt(e) {
  const s = sel(e), k = s.floor + ':' + s.unit; e._plans = e._plans || {};
  if (e._plans[k] !== undefined) return e._plans[k];
  e._plans[k] = null;
  const R = e.buildingRect; if (e.kind !== 'apartment' || !R || e._noInWorld) return null;
  const fx = Math.round(e.dirX), fz = Math.round(e.dirZ); if (Math.abs(fx) + Math.abs(fz) !== 1) return null;
  const rot = fz > 0 ? 0 : fx > 0 ? 1 : fz < 0 ? 2 : 3, face = fz > 0 ? R.z1 : fz < 0 ? R.z0 : fx > 0 ? R.x1 : R.x0;
  const F = new Frame(BX + 4.5, BZ + LD + T + 0.02, fz ? e.x : face, fz ? face : e.z, rot, 0);
  const lobby = F.rect(BX - T, BZ - T, BX + LW + T, BZ + LD + T); if (!inside(lobby, R)) return null;
  const floors = e.floors || 1, lift = floors >= 5, fl = clamp(s.floor, 1, Math.max(2, Math.min(12, floors))), yF = (fl - 1) * FH;
  const regs = [{ f: F }], vol = [{ ...lobby, y0: -0.1, y1: 3.2 }];
  let fc = null, ff = null, up = null, lob = null, cd = 0;
  if (fl >= 2) {
    // the corridor, wholly inside the building (hallFit); the lobby's lift rides up to the corridor's own
    const hall = hallFit(e, F, rot, lift); if (!hall) return null;
    fc = new Frame(BX + hall.cs[0], BZ + hall.cs[1], hall.x, hall.z, hall.rot, yF); cd = hall.cd;
    lob = { x: hall.wx, z: hall.wz, yaw: F.th }; up = { x: hall.x, z: hall.z, yaw: fc.th };
    regs.unshift({ x0: BX + 11, x1: BX + 20.5, z0: BZ - 60, z1: BZ + 100, f: fc });
    vol.push({ x0: R.x0 + 0.05, z0: R.z0 + 0.05, x1: R.x1 - 0.05, z1: R.z1 - 0.05, y0: yF - 0.1, y1: yF + 3.0 });
    if (s.unit != null) {
      // the flat behind the corridor wall at its door, running away from the corridor: only a door this corridor has, and
      // only a flat the building has room for (the others stay shut)
      ff = flatFrame(fc, s.unit, cd, yF); if (!ff || !inside(FLAT(ff), R)) return null;
      regs.unshift({ x0: BX + 20.5, x1: BX + 60, z0: BZ - 60, z1: BZ + 100, f: ff });
    }
  }
  // the street door: the facade's glass door gives way in the doorway (city.js entrance())
  const ux = F.dx(1, 0), uz = F.dz(1, 0), fo = fz ? (e.z - face) * fz : (e.x - face) * fx, dw = 0.92;
  const xs = [], zs = []; for (const a of [-dw, dw]) for (const o of [-fo - 0.3, -fo + 0.5]) { xs.push(e.x + ux * a + e.dirX * o); zs.push(e.z + uz * a + e.dirZ * o); }
  const holes = [{ x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), y0: -0.8, y1: 2.6 }];
  const plan = { kind: 'apartment', F, fc, ff, cd, regs: new Regions(regs), yF, floor: fl, unit: s.unit, lift, lob, up, front: { x: e.x, z: e.z }, back: null, vol, holes, bldg: buildingFor(R), inner: F.rect(BX, BZ, BX + LW, BZ + LD) };
  e._plans[k] = plan; return plan;
}
// The corridor upstairs (bldgint.js: 3 m wide, its lift or stair door at the near end, a pair of flat doors every 4.4 m),
// the same on every floor, placed wholly inside the building: of the corridors there is room for (shorter ones have fewer
// doors), the one with the most flats beside it that fit in the building too, then the longest, then the one nearest the
// lobby's lift and lined up with it (the cab rides up its shaft with its doors shut and opens on the corridor's own lift,
// inworld.js Lift). None fits: no upstairs in place.
const HALLS = [22, 17.6, 13.2, 8.8];
const FLAT = (f) => f.rect(BX + 22 - T, BZ - T, BX + 30 + T, BZ + 9 + T);
function hallFit(e, F, rot, lift) {
  if (e._hall !== undefined) return e._hall;
  const R = e.buildingRect, ls = lift ? [6.3, 1.1] : [1.45, 1.0], cs = lift ? [14 + 2.35, 1.1] : [14 + 1.0, 0.9], wx = F.X(BX + ls[0], BZ + ls[1]), wz = F.Z(BX + ls[0], BZ + ls[1]);
  let best = null;
  const steps = (a, b) => { if (a > b) return []; const o = [Math.max(a, Math.min(b, 0))]; for (let i = 0; i <= 6; i++) o.push(a + (b - a) * i / 6); return o; };
  for (const cd of HALLS) for (const kk of [rot + 2, rot, rot + 1, rot + 3]) {
    const r = new Frame(BX + cs[0], BZ + cs[1], wx, wz, kk, 0).rect(BX + 14 - T, BZ - T, BX + 17 + T, BZ + cd + T);
    for (const sx of steps(R.x0 - 0.1 - r.x0, R.x1 + 0.1 - r.x1)) for (const sz of steps(R.z0 - 0.1 - r.z0, R.z1 + 0.1 - r.z1)) {
      const f = new Frame(BX + cs[0], BZ + cs[1], wx + sx, wz + sz, kk, 0); let flats = 0;
      for (let u = 1; u <= 8; u++) { const ff = flatFrame(f, u, cd, 0); if (ff && inside(FLAT(ff), R)) flats++; }
      const cost = Math.hypot(sx, sz) + ((kk - rot) % 2 ? 0.5 : 0), q = { rot: kk, cd, wx, wz, cs, x: wx + sx, z: wz + sz, flats, cost };
      if (!best || flats > best.flats || (flats === best.flats && (cd > best.cd || (cd === best.cd && cost < best.cost)))) best = q;
    }
  }
  return (e._hall = best);
}
// the frame of flat `unit` (1-8: pairs of doors down the corridor, west then east), or null when this corridor has no such door
function flatFrame(fc, unit, cd, yF) {
  const j = Math.floor((unit - 1) / 2), west = (unit - 1) % 2 === 0, uz = 3.6 + 4.4 * j, at = west ? 14 - T : 17 + T, n = west ? 1 : -1;
  if (uz >= cd - 1.5) return null;
  const ix = fc.dx(-n, 0), iz = fc.dz(-n, 0), k2 = ((Math.round(Math.atan2(-ix, -iz) / (Math.PI / 2)) % 4) + 4) % 4;
  return new Frame(BX + 22 + 1.1, BZ + 9 + T, fc.X(BX + at, BZ + uz), fc.Z(BX + at, BZ + uz), k2, yF);
}
// how many flat doors the corridor upstairs has (8 when the building has room for the full corridor)
export function aptDoors(e) { if (e._hall === undefined) aptOk(e, 2); let n = 0; if (e._hall) for (let z = 3.6; z < e._hall.cd - 1.5; z += 4.4) n += 2; return n; }
// can the player go up to `floor` (and into flat `unit`) of this block in place? (the menus offer only what exists)
export function aptOk(e, floor, unit = null) { const s = sel(e), was = { floor: s.floor, unit: s.unit }; s.floor = floor; s.unit = unit; const ok = !!planApt(e); s.floor = was.floor; s.unit = was.unit; return ok; }

// ---------------------------------------------------------------- one-room buildings: houses, warehouses, the fire station
// The room is fitted to the building and lined up with its street door (frame as above: source BX/BZ, the front wall on the
// facade). A house takes the whole footprint (up to 16 x 16 m), so its back door opens on the real rear face, in the kitchen
// or at the end of the hall, whichever has a yard behind it (none if neither). A warehouse floor is up to 24 m wide and
// 34 m deep, placed so its roll-up door is the one you walked up to (the doors of one shed are 9 m apart, so their floors
// overlap and only the nearest is loaded). The fire station's room is its own, with the crew door between the engine bays.
export const ROOMK = new Set(['house', 'warehouse', 'firestation']);
const RH = { house: 2.8, warehouse: 7.5, firestation: 6 };
export function planRoom(e) {
  if (e._rplan !== undefined) return e._rplan;
  e._rplan = null;
  const R = e.buildingRect, k = e.kind; if (!R || e._noInWorld || !ROOMK.has(k)) return null;
  const fx = Math.round(e.dirX), fz = Math.round(e.dirZ); if (Math.abs(fx) + Math.abs(fz) !== 1) return null;
  const rot = fz > 0 ? 0 : fx > 0 ? 1 : fz < 0 ? 2 : 3, face = fz > 0 ? R.z1 : fz < 0 ? R.z0 : fx > 0 ? R.x1 : R.x0, f0 = new Frame(0, 0, 0, 0, rot), ux = f0.dx(1, 0), uz = f0.dz(1, 0);
  const lat = (x, z) => (x - e.x) * ux + (z - e.z) * uz, bl = [lat(R.x0, R.z0), lat(R.x1, R.z0), lat(R.x0, R.z1), lat(R.x1, R.z1)], bmin = Math.min(...bl), bmax = Math.max(...bl);
  const depth = fz ? R.z1 - R.z0 : R.x1 - R.x0, fo = fz ? (e.z - face) * fz : (e.x - face) * fx, H = RH[k];
  let w, d, dx, spec = {};
  if (k === 'house') {
    w = Math.min(e.big ? 16 : 12, 2 * Math.min(-bmin, bmax) - 2 * T - 0.06); d = Math.min(16, depth - 2 * T - 0.06); dx = w / 2;
    if (w < 8.4 || d < 7.4) return null;
  } else if (k === 'warehouse') {
    w = Math.min(24, bmax - bmin - 2 * T - 0.1); d = Math.min(34, depth - 2 * T - 0.1); if (w < 22 || d < 15) return null;
    const lo = clamp(-w / 2, bmin + T + 0.05, bmax - T - 0.05 - w); dx = -lo; if (dx < 2.6 || dx > w - 2.6) return null;
    spec.rollX = +dx.toFixed(2);
  } else { // the fire station's own layout
    w = 20; d = 22; dx = w / 2 - 0.2; if (-bmin < dx + T || bmax < w - dx + T || depth < d + 2 * T) return null;
  }
  w = +w.toFixed(2); d = +d.toFixed(2);
  const F = new Frame(BX + dx, BZ + d + T + 0.02, fz ? e.x : face, fz ? face : e.z, rot, 0);
  const P = (x, z) => ({ x: F.X(BX + x, BZ + z), z: F.Z(BX + x, BZ + z) });
  // a house's back door: onto walkable ground behind it (a yard, a path), in the kitchen or at the end of the hall
  let back = null;
  if (k === 'house' && d >= depth - 2 * T - 0.4) for (const bx of [1.5, w / 2]) {
    const p = P(bx, -T - 0.02), nx = F.dx(0, -1), nz = F.dz(0, -1), ex = p.x + nx * 1.1, ez = p.z + nz * 1.1;
    if (inBuilding(ex, ez) || inBuilding(p.x + nx * 1.8, p.z + nz * 1.8) || G.col.pointBlocked(ex, ez, 0.4, 0.3, 1.7) || G.col.pointBlocked(p.x + nx * 1.8, p.z + nz * 1.8, 0.3, 0.3, 1.7) || M.groundHeight(ex, ez) < -0.2 || M.groundHeight(ex, ez) > 0.6) continue;
    back = { bx, x: p.x, z: p.z, nx, nz, ex, ez, yaw: Math.atan2(nx, nz) }; break;
  }
  if (k === 'house') spec.backX = back ? back.bx : null;
  // the facade opening: the painted door (house), the roll-up door (warehouse), the glass doors (fire station)
  const hw = k === 'warehouse' ? 2.2 : k === 'house' ? 0.6 : 0.7, hy = k === 'warehouse' ? 4.4 : k === 'house' ? 2.2 : 2.45, xs = [], zs = [];
  for (const a of [-hw, hw]) for (const o of [-fo - 0.32, -fo + (k === 'house' ? 0.14 : 0.45)]) { xs.push(e.x + ux * a + e.dirX * o); zs.push(e.z + uz * a + e.dirZ * o); }
  const holes = [{ x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), y0: -0.8, y1: hy }];
  const inner = F.rect(BX, BZ, BX + w, BZ + d);
  const plan = { kind: k, F, regs: new Regions([{ f: F }]), w, d, dx, H, spec, front: { x: e.x, z: e.z }, back, vol: [{ x0: inner.x0 - 0.2, z0: inner.z0 - 0.2, x1: inner.x1 + 0.2, z1: inner.z1 + 0.2, y0: -0.1, y1: H + 0.3 }], holes, bldg: buildingFor(R), inner, P, room: true };
  e._rplan = plan; return plan;
}
const planFor = (e) => (e.kind === 'apartment' ? planApt(e) : planRoom(e));

export const bldgProvider = {
  key: (e) => { if (e.kind !== 'apartment') return 'b:' + e.id; const s = sel(e); return 'b:' + e.id + ':' + s.floor + ':' + s.unit; },
  candidates(x, z, r, out) { const B = G.buildings; if (!B) return []; const L = B.nearby(x, z, r, out); for (let i = L.length - 1; i >= 0; i--) if ((L[i].kind !== 'apartment' && !ROOMK.has(L[i].kind)) || L[i]._noInWorld) L.splice(i, 1); return L; },
  plan: (e) => planFor(e),
  *gen(s) {
    if (s.plan.room) { yield* this.genRoom(s); return; }
    const e = s.e, p = s.plan, B = G.buildings, st = B.st(e.bid);
    const spec = { kind: e.kind, id: e.bid, seed: seedOf(e.bid), floors: e.floors || 1, floor: p.floor, unit: p.unit, big: !!e.big, district: e.district, night: false, inworld: true, hallD: p.cd || 22 };
    const L = yield* B.int.gen(spec, p, s);
    s.L = L; s.spec = spec; s.look = { tint: L.areas.lobby.tint, level: L.areas.lobby.level }; void st;
    const F = p.F, Wd = (x, z) => ({ x: F.X(BX + x, BZ + z), z: F.Z(BX + x, BZ + z) });
    const mk = (o) => { const d = new Door(o); s.group.add(d.root); s.doors.push(d); return d; };
    // the street door (glass), the flat's door
    const h = Wd(3.6, LD + 0.1); s.front = mk({ kind: 'front', hx: h.x, hz: h.z, ux: F.dx(1, 0), uz: F.dz(1, 0), nx: F.dx(0, -1), nz: F.dz(0, -1), w: 1.8, h: 2.4, glass: true, swing: 1.45 });
    const ud = L.unitDoor; if (ud && p.fc) { const fc = p.fc, n = ud.side === 'w' ? 1 : -1, hx = fc.X(BX + ud.at + (n > 0 ? -0.09 : 0.09), BZ + ud.z - 0.48), hz = fc.Z(BX + ud.at + (n > 0 ? -0.09 : 0.09), BZ + ud.z - 0.48); s.unitDoor = mk({ kind: 'unit', hx, hz, ux: fc.dx(0, 1), uz: fc.dz(0, 1), nx: fc.dx(-n, 0), nz: fc.dz(-n, 0), w: 0.96, y: p.yF, hex: 0x5a3a24, locked: true }); }
    yield;
    // floors: the lobby replaces the street under it; the corridor and the flat at their height
    s.floors.push(addFloor({ ...p.inner, h: 0, hole: true })); const d0 = Wd(3.6, LD - 0.1), d1 = Wd(5.4, LD + T + 0.04); s.floors.push(addFloor({ x0: Math.min(d0.x, d1.x), x1: Math.max(d0.x, d1.x), z0: Math.min(d0.z, d1.z), z1: Math.max(d0.z, d1.z), h: 0, hole: true }));
    s.ins = [{ ...p.inner, y0: -0.4, y1: 3.0, area: 'lobby' }];
    for (const k of ['hall', 'flat']) { const a = L.areas[k]; if (!a || a.x0 === undefined || !p.fc) continue; s.floors.push(addFloor({ x0: a.x0, z0: a.z0, x1: a.x1, z1: a.z1, h: p.yF })); s.ins.push({ x0: a.x0, z0: a.z0, x1: a.x1, z1: a.z1, y0: p.yF - 0.4, y1: p.yF + 2.9, area: k }); if (p.bldg) s.cuts.push({ b: p.bldg, x0: a.x0 - 0.3, z0: a.z0 - 0.3, x1: a.x1 + 0.3, z1: a.z1 + 0.3, y0: p.yF - 0.4, y1: p.yF + 3.1 }); }
    if (ud && p.fc && L.areas.flat) { const a = s.unitDoor; s.floors.push(addFloor({ x0: Math.min(a.hx, a.hx + a.ux * 0.96) - 0.5, x1: Math.max(a.hx, a.hx + a.ux * 0.96) + 0.5, z0: Math.min(a.hz, a.hz + a.uz * 0.96) - 0.5, z1: Math.max(a.hz, a.hz + a.uz * 0.96) + 0.5, h: p.yF })); }
    s.holes = p.holes;
    if (p.bldg) { s.cuts.push({ b: p.bldg, ...F.rect(BX - T - 0.02, BZ - T - 0.02, BX + LW + T + 0.02, BZ + LD + T + 0.4), y1: 3.25 }); if (p.lob) s.cuts.push({ b: p.bldg, x0: p.lob.x - 1.1, z0: p.lob.z - 1.1, x1: p.lob.x + 1.1, z1: p.lob.z + 1.1, y0: 0, y1: p.yF + 2.8 }); }
    s.people = () => { const I = G.buildings.cur; return I && I.shell === s ? I.npcs : null; };
  },
  // a one-room building: the room, its street door (hinged, or the roll-up door), a house's back door, the floor, the cut
  *genRoom(s) {
    const e = s.e, p = s.plan, B = G.buildings, k = e.kind, F = p.F;
    const spec = { kind: k, id: e.bid, seed: seedOf(e.bid), floors: e.floors || 1, floor: 1, unit: null, big: !!e.big, district: e.district, night: false, inworld: true, fitW: p.w, fitD: p.d, ...p.spec };
    const L = yield* B.int.gen(spec, p, s);
    const A = L.areas.house || L.areas.main; s.L = L; s.spec = spec; s.look = { tint: A.tint, level: A.level };
    const mk = (o) => { const d = new (o.roll ? RollDoor : Door)(o); s.group.add(d.root); s.doors.push(d); return d; };
    const Wd = (x, z) => p.P(x, z), dw = k === 'warehouse' ? 2.4 : 0.55, zf = p.d + T / 2;
    // the street door: a roll-up door across the warehouse's loading bay, else a hinged leaf swinging in
    if (k === 'warehouse') { const h = Wd(p.dx - dw + 0.05, p.d + 0.05); s.front = mk({ roll: true, kind: 'front', hx: h.x, hz: h.z, ux: F.dx(1, 0), uz: F.dz(1, 0), nx: F.dx(0, -1), nz: F.dz(0, -1), w: dw * 2 - 0.1, h: 4.4 }); }
    else { const h = Wd(p.dx - dw, zf); s.front = mk({ kind: 'front', hx: h.x, hz: h.z, ux: F.dx(1, 0), uz: F.dz(1, 0), nx: F.dx(0, -1), nz: F.dz(0, -1), w: dw * 2, h: 2.15, hex: k === 'house' ? 0x7a2a22 : 0x8a1414, locked: true }); }
    if (p.back) { const bx = p.back.bx, h = Wd(bx - 0.5, -T / 2); s.backDoor = mk({ kind: 'back', hx: h.x, hz: h.z, ux: F.dx(1, 0), uz: F.dz(1, 0), nx: F.dx(0, 1), nz: F.dz(0, 1), w: 1.0, h: 2.15, hex: 0x5a3a24, locked: true }); }
    yield;
    // floors: the room replaces the street level under it; the doorways out to the pavement and the yard
    const strip = (a, c) => s.floors.push(addFloor({ x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z), h: 0, hole: true }));
    s.floors.push(addFloor({ ...p.inner, h: 0, hole: true })); strip(Wd(p.dx - dw, p.d - 0.1), Wd(p.dx + dw, p.d + T + 0.06));
    if (p.back) strip(Wd(p.back.bx - 0.5, -T - 0.06), Wd(p.back.bx + 0.5, 0.1));
    s.holes = p.holes;
    if (p.bldg) s.cuts.push({ b: p.bldg, ...F.rect(BX - T - (p.back ? 0.4 : 0.02), BZ - T - (p.back ? 0.4 : 0.02), BX + p.w + T + 0.02, BZ + p.d + T + 0.4), y1: p.H + 0.25 });
    s.ins = [{ ...p.inner, y0: -0.4, y1: p.H, area: L.areas.house ? 'house' : 'main' }];
    s.people = () => { const I = G.buildings.cur; return I && I.shell === s ? I.npcs : null; };
  },
  depth(s, x, z) {
    const F = s.plan.F, sx = F.sx(x, z) - BX, sz = F.sz(x, z) - BZ;
    if (s.plan.room) { const p = s.plan; return Math.min(p.d + T - sz, sx + T, p.w + T - sx, sz + T + (p.back ? 0 : 3)) + 0.2; }
    if (sx > -0.5 && sx < LW + 0.5 && sz > -0.5 && sz < LD + 0.5) return Math.min(LD + T - sz, sx + T, LW + T - sx, sz + T) + 0.2; return 2;
  },
  onReady(s) { if (G.buildings) G.buildings.inplaceReady(s); },
  onUnload(s) { if (G.buildings) G.buildings.inplaceUnload(s); },
  onInside(s, on, how) { if (G.buildings) G.buildings.inplaceInside(s, on, how); },
  deactivate(s) { const B = G.buildings; if (B && B.cur && B.cur.shell === s && !B.cur.switching) B.leave(true, true); },
};
