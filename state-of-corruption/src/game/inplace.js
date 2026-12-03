// Shops in place: where each shop's room fits inside its building, and the provider that builds and runs it for the
// streaming manager (world/inworld.js). The shop system (shops.js) still runs everything that happens inside; this file
// decides the footprint and hands it the room.
//
// Fitting (deterministic per door, from the building and the registry alone):
//   * across the street face the room takes its own bay: from 0.26 m inside one pier to 0.26 m inside the next (its side
//     walls stand in its own bay, give or take the 4 cm they meet the neighbour's in); doors without a bay take a cell
//     around the door
//   * in depth it runs from the facade to the building's rear face when that is no more than 30 m beyond the room the shop
//     needs (the sales floor deepens first, up to 10 m, then the back rooms), so the back door opens on the real rear
//     face; a building with shops on both street faces is split down the middle, and a deeper building keeps the room
//     at its natural depth with the back door on a side face when the bay is on a corner, else a chained fire door
//   * the back door must open onto walkable ground outside (an alley, a yard); otherwise there is no way out the back
// Reservation: a plan's volumes are its walls' footprint over its floor-to-ceiling height. Two plans whose volumes overlap
// are never loaded together (the streaming manager keeps the one nearer the player, or the one the player is in).
import { G } from '../g.js';
import * as M from '../world/map.js';
import { Frame, Regions, Door, addFloor, buildingFor } from '../world/inworld.js';
import { OX, OZ } from '../world/shopint.js';
import { KINDS } from './shopdata.js';
import { clamp } from '../util.js';

const T = 0.3, PT = 0.2, MARGIN = 0.26;
const inOX = (x, z) => x > OX - 60 && x < OX + 160 && z > OZ - 60 && z < OZ + 160;
const rkey = (r) => r.x0.toFixed(1) + ',' + r.z0.toFixed(1) + ',' + r.x1.toFixed(1) + ',' + r.z1.toFixed(1);
let FACES = null; // building rect -> the street faces that have doors on them
function faces() {
  if (FACES) return FACES; FACES = new Map();
  const add = (e) => { if (!e.buildingRect) return; const k = rkey(e.buildingRect); let s = FACES.get(k); if (!s) FACES.set(k, s = new Set()); s.add(Math.round(e.dirX) + ',' + Math.round(e.dirZ)); };
  for (const e of (G.shops && G.shops.list) || []) add(e); for (const e of (G.buildings && G.buildings.list) || []) add(e);
  return FACES;
}

// ---------------------------------------------------------------- the plan for one shop door
export function planShop(e) {
  if (e._plan !== undefined) return e._plan;
  e._plan = null;
  const R = e.buildingRect; if (!R || e._noInWorld) return null;
  const fx = Math.round(e.dirX), fz = Math.round(e.dirZ); if (Math.abs(fx) + Math.abs(fz) !== 1) return null;
  const rot = fz > 0 ? 0 : fx > 0 ? 1 : fz < 0 ? 2 : 3, f0 = new Frame(0, 0, 0, 0, rot), ux = f0.dx(1, 0), uz = f0.dz(1, 0);
  const face = fz > 0 ? R.z1 : fz < 0 ? R.z0 : fx > 0 ? R.x1 : R.x0, depth = fz ? R.z1 - R.z0 : R.x1 - R.x0;
  const lat = (x, z) => (x - e.x) * ux + (z - e.z) * uz; // across the face, from the door
  const bl = [lat(R.x0, R.z0), lat(R.x1, R.z0), lat(R.x0, R.z1), lat(R.x1, R.z1)], bmin = Math.min(...bl), bmax = Math.max(...bl);
  let s0, s1, bs = null, bsg = 1;
  if (e.bay) { const a = lat(e.bay.x0, e.bay.z0), b = lat(e.bay.x1, e.bay.z1); s0 = Math.min(a, b); s1 = Math.max(a, b); bs = a; bsg = b > a ? 1 : -1; }
  else { const hw = Math.max(2.7, (e.w || 1.9) / 2 + 1.7); s0 = -hw; s1 = hw; }
  s0 = Math.max(s0, bmin); s1 = Math.min(s1, bmax);
  const W = +(s1 - s0 - 2 * MARGIN).toFixed(2); if (W < 3.8) return null;
  const fdx = -s0 - MARGIN, dw = e.bay ? 0.55 : clamp((e.w || 1.1) / 2 - 0.05, 0.55, 1.4);
  if (fdx - dw < 0.03 || fdx + dw > W - 0.03) return null;
  // depth: the room the kind wants, deepened towards the rear face when that is close enough
  const K = KINDS[e.kind] || KINDS.bodega, bdr = K.bd || [4.6, 5.4];
  const opp = faces().get(rkey(R)); const split = !!(opp && opp.has(-fx + ',' + -fz));
  const avail = (split ? depth / 2 : depth) - 2 * T - 0.06;
  let SD = Math.round((K.sales[0] + K.sales[1])) / 2, BD = Math.round((bdr[0] + bdr[1])) / 2;
  if (e.kind === 'bank') BD = Math.max(BD, 7.5);
  if (avail < SD + BD + PT) { SD = Math.max(5, avail - BD - PT); if (SD + BD + PT > avail) BD = Math.max(3.8, avail - PT - SD); if (SD + BD + PT > avail + 1e-6) return null; }
  let reach = false; const extra = avail - (SD + BD + PT);
  if (!split && extra <= 30) { const a = Math.min(extra, 10); SD += a; BD += extra - a; reach = true; }
  SD = +SD.toFixed(2); BD = +BD.toFixed(2);
  const D = BD + PT + SD, H = clamp(Math.max(K.H || 3.35, 3.78), 3.78, 4.0);
  let left = fdx > W / 2, cType = null; // the counter and the stock room on the side away from the door
  const cornerL = s0 - bmin < 0.1, cornerR = bmax - s1 < 0.1;
  // the frame: the outer face of the front wall sits 2 cm behind the facade
  const wx = fz ? e.x : face, wz = fz ? face : e.z;
  const F = new Frame(OX + fdx, OZ + D + T + 0.02, wx, wz, rot, 0);
  const P = (x, z) => ({ x: F.X(OX + x, OZ + z), z: F.Z(OX + x, OZ + z) });
  // the back door outside: the rear face, else the side face of a corner bay, only onto walkable ground
  const outside = (p, nx, nz) => { const ex = p.x + nx * 1.1, ez = p.z + nz * 1.1; return !G.col.pointBlocked(ex, ez, 0.4, 0.3, 1.7) && !G.col.pointBlocked(p.x + nx * 1.6, p.z + nz * 1.6, 0.3, 0.3, 1.7) && M.groundHeight(ex, ez) > -0.2; };
  const stockOf = (lf) => { const Ws = clamp(Math.round(W * 0.58 * 2) / 2, 2.4, W - 2.2); return lf ? [0, Ws] : [W - Ws, W]; };
  let backNorth = true, back = null, bdx = 0, bdz = clamp(BD * 0.42, 1.0, BD - 1.0);
  const rearAt = (lf) => { const st = stockOf(lf); return clamp((st[0] + st[1]) / 2 + (lf ? -0.6 : 0.6), st[0] + 0.85, st[1] - 0.85); };
  if (reach) { bdx = rearAt(left); const p = P(bdx, -T - 0.02), nx = F.dx(0, -1), nz = F.dz(0, -1); if (outside(p, nx, nz)) back = { x: p.x, z: p.z, nx, nz, tx: F.dx(1, 0), tz: F.dz(1, 0) }; }
  if (!back && (cornerL || cornerR)) for (const lf of cornerL && cornerR ? [left, !left] : [cornerL]) {
    const sd = lf ? -1 : 1, p = P(lf ? -T - 0.02 : W + T + 0.02, bdz), nx = F.dx(sd, 0), nz = F.dz(sd, 0);
    if (!outside(p, nx, nz)) continue;
    if (lf !== left) { left = lf; if (K.counter !== 'back') cType = 'back'; }
    backNorth = false; back = { x: p.x, z: p.z, nx, nz, tx: F.dx(0, 1), tz: F.dz(0, 1) }; break;
  }
  if (backNorth) bdx = rearAt(left);
  if (back) Object.assign(back, { ex: back.x + back.nx * 1.1, ez: back.z + back.nz * 1.1, yaw: Math.atan2(back.nx, back.nz) });
  const Ws = stockOf(left)[1] - stockOf(left)[0];
  // facade openings: the shader's door and window panes for this bay (city.js shopfront / facade.js FC_SHOP)
  const holes = [], win = [], dx0 = -dw + 0.02, dx1 = dw - 0.02;
  const box = (a0, a1, y0, y1) => { const p0 = { x: e.x + ux * a0, z: e.z + uz * a0 }, p1 = { x: e.x + ux * a1, z: e.z + uz * a1 }, o0 = -0.3, o1 = 0.06; const xs = [p0.x + e.dirX * o0, p1.x + e.dirX * o1, p0.x + e.dirX * o1, p1.x + e.dirX * o0], zs = [p0.z + e.dirZ * o0, p1.z + e.dirZ * o1, p0.z + e.dirZ * o1, p1.z + e.dirZ * o0]; holes.push({ x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), y0, y1 }); };
  // (e.x, e.z) is the storefront plane, 0.14 m out from the wall: the boxes run from 0.16 m inside the wall to just past the storefront
  box(dx0, dx1, -0.8, 2.55);
  if (e.bay) {
    const bw = Math.abs(e.w || (s1 - s0)), dl = Math.abs(bs) - 0.55; // the shader's door starts dl along the bay
    const wa = dl < bw / 2 ? dl + 1.2 : 0.26, wb = dl < bw / 2 ? bw - 0.26 : dl - 0.1;
    if (wb - wa > 0.6) {
      const la = bs + bsg * (wa + 0.05), lb = bs + bsg * (wb - 0.05); box(Math.min(la, lb), Math.max(la, lb), 0.15 + 0.54, 0.15 + 3.34);
      const sa = clamp(fdx + Math.min(la, lb) - 0.03, 0.12, W - 0.12), sb = clamp(fdx + Math.max(la, lb) + 0.03, 0.12, W - 0.12); if (sb - sa > 0.5) win.push([sa, sb]);
    }
  }
  const rect = F.rect(OX - T, OZ - T, OX + W + T, OZ + D + T + 0.02), inner = F.rect(OX, OZ, OX + W, OZ + D);
  const plan = {
    kind: e.kind, rot, F, regs: new Regions([{ f: F }]), W, D, SD, BD, H, Ws, fdx, dw, left, cType, backNorth, bdx, bdz, reach, split, back, win, sill: 0.62, head: 3.56,
    front: { x: e.x, z: e.z }, holes, rect, inner, vol: [{ x0: inner.x0 - 0.2, z0: inner.z0 - 0.2, x1: inner.x1 + 0.2, z1: inner.z1 + 0.2, y0: -0.1, y1: H + 0.3 }], bldg: buildingFor(R), annex: null,
    P,
  };
  e._plan = plan; return plan;
}

// ---------------------------------------------------------------- the provider for the streaming manager
export const shopProvider = {
  key: (e) => 's:' + e.id,
  candidates(x, z, r, out) { const S = G.shops; if (!S) return []; const L = S.nearby(x, z, r, out); for (let i = L.length - 1; i >= 0; i--) if (L[i]._noInWorld) L.splice(i, 1); return L; },
  plan: (e) => planShop(e),
  *gen(s) {
    const e = s.e, p = s.plan, S = G.shops;
    const L = yield* S.int.gen(e, { sec: 0, camN: 0 }, p, s);
    s.L = L; s.look = { tint: L.tint, level: L.level };
    // the doors: the shop door (glass), the back door, the staff and office doors
    const F = p.F, W = (x, z) => ({ x: F.X(OX + x, OZ + z), z: F.Z(OX + x, OZ + z) }), dir = (x, z) => ({ x: F.dx(x, z), z: F.dz(x, z) });
    const mk = (o) => { const d = new Door(o); s.group.add(d.root); s.doors.push(d); return d; };
    const leaf = (kind, h0, u, n, w, o = {}) => { const h = W(h0.x, h0.z), uu = dir(u[0], u[1]), nn = dir(n[0], n[1]); return mk({ kind, hx: h.x, hz: h.z, ux: uu.x, uz: uu.z, nx: nn.x, nz: nn.z, w, ...o }); };
    s.front = leaf('front', { x: p.fdx - p.dw, z: L.D + 0.22 }, [1, 0], [0, -1], p.dw * 2, { glass: true, h: 2.5, swing: 1.45 });
    const dd = L.doors;
    if (dd.back) { const b = dd.back; s.backDoor = b.axis === 'x' ? leaf('back', { x: b.a0, z: -0.12 }, [1, 0], [0, 1], b.a1 - b.a0, { hex: 0x4a5a4a, locked: true }) : leaf('back', { x: b.at + (b.n > 0 ? -0.12 : 0.12), z: b.a0 }, [0, 1], [b.n, 0], b.a1 - b.a0, { hex: 0x4a5a4a, locked: true }); }
    if (dd.staff) { const d = dd.staff; s.staffDoor = leaf('staff', { x: d.a0, z: d.at - 0.1 }, [1, 0], [0, d.n], d.a1 - d.a0, { hex: 0x8a8e94 }); }
    if (dd.office) { const d = dd.office; s.officeDoor = leaf('office', { x: d.at, z: d.a0 }, [0, 1], [d.n, 0], d.a1 - d.a0, { hex: 0x7a5a3a }); }
    s.doorObjs = { staff: s.staffDoor, office: s.officeDoor, back: s.backDoor };
    yield;
    // the floor (it replaces the street level under the room), the doorway out to the pavement
    s.floors.push(addFloor({ ...p.inner, h: 0, hole: true }));
    const dw0 = W(p.fdx - p.dw, L.D - 0.1), dw1 = W(p.fdx + p.dw, L.D + T + 0.04); s.floors.push(addFloor({ x0: Math.min(dw0.x, dw1.x), x1: Math.max(dw0.x, dw1.x), z0: Math.min(dw0.z, dw1.z), z1: Math.max(dw0.z, dw1.z), h: 0, hole: true }));
    if (dd.back && p.back) { const b = dd.back; let a, c; if (b.axis === 'x') { a = W(b.a0, -T - 0.04); c = W(b.a1, 0.1); } else { const sx = b.at, o = b.n > 0 ? -1 : 1; a = W(sx + o * (T + 0.04), b.a0); c = W(sx - o * 0.1, b.a1); } s.floors.push(addFloor({ x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z), h: 0, hole: true })); }
    s.holes = p.holes;
    if (p.bldg) s.cuts.push({ b: p.bldg, ...F.rect(OX - T - (p.backNorth ? 0.02 : 0.4), OZ - T - 0.4, OX + L.W + T + (p.backNorth ? 0.02 : 0.4), OZ + L.D + T + 0.4), y1: L.H + 0.25 }); // through to the facade and the rear face (clamped to the building)
    s.inner = p.inner; s.vol = p.vol; s.ins = [{ ...p.inner, y0: -0.4, y1: L.H }];
    s.people = () => shopProvider.people(s);
  },
  people(s) { const S = G.shops, I = S && S.cur; const out = this._p || (this._p = []); out.length = 0; if (I && I.shell === s) for (const p of I.npcs) out.push(p); const P = G.player; if (Math.abs(P.x - s.plan.front.x) + Math.abs(P.z - s.plan.front.z) < 30) for (const p of G.peds.list) if (!p.dead && (p.state === 'attack' || p.state === 'flee' || p.role === 'cop') && Math.abs(p.x - s.plan.front.x) + Math.abs(p.z - s.plan.front.z) < 12) out.push(p); return out; },
  // how far inside the room a point is (for the light): metres behind the front wall's inner face, or from the side walls
  depth(s, x, z) { const F = s.plan.F, sx = F.sx(x, z) - OX, sz = F.sz(x, z) - OZ, L = s.L; if (!L) return 0; return Math.min(L.D + 0.3 - sz, sx + 0.3, L.W + 0.3 - sx, sz + 0.3) + 0.2; },
  onReady(s) { if (G.shops) G.shops.inplaceReady(s); },
  onUnload(s) { if (G.shops) G.shops.inplaceUnload(s); },
  onInside(s, on) { if (G.shops) G.shops.inplaceInside(s, on); },
  deactivate(s) { if (G.shops && G.shops.cur && G.shops.cur.shell === s) G.shops.leave(true, true); },
};
void inOX;
