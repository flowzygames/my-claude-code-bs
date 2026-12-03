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
import { Frame, Regions, Door, addFloor, buildingFor, inBuilding } from '../world/inworld.js';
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
  let reach = false; const spare = avail - (SD + BD + PT);
  if (!split && spare <= 30) { const a = Math.min(spare, 10); SD += a; BD += spare - a; reach = true; }
  SD = +SD.toFixed(2); BD = +BD.toFixed(2);
  const D = BD + PT + SD, H = clamp(Math.max(K.H || 3.35, 3.78), 3.78, 4.0);
  let left = fdx > W / 2, cType = null; // the counter and the stock room on the side away from the door
  const cornerL = s0 - bmin < 0.1, cornerR = bmax - s1 < 0.1;
  // the frame: the outer face of the front wall sits 2 cm behind the facade
  const wx = fz ? e.x : face, wz = fz ? face : e.z;
  const F = new Frame(OX + fdx, OZ + D + T + 0.02, wx, wz, rot, 0);
  const P = (x, z) => ({ x: F.X(OX + x, OZ + z), z: F.Z(OX + x, OZ + z) });
  // the back door outside: the rear face, else the side face of a corner bay, only onto walkable ground
  const outside = (p, nx, nz) => { const ex = p.x + nx * 1.1, ez = p.z + nz * 1.1; return !inBuilding(ex, ez) && !inBuilding(p.x + nx * 1.6, p.z + nz * 1.6) && !G.col.pointBlocked(ex, ez, 0.4, 0.3, 1.7) && !G.col.pointBlocked(p.x + nx * 1.6, p.z + nz * 1.6, 0.3, 0.3, 1.7) && M.groundHeight(ex, ez) > -0.2; };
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
  // ---- a venue's other level: the bank's vault down a stair, a lift up to the hotel floor, the office floor or the cinema's
  // screen. venuefloor.js lays these out beside the shop in source space (x from W + 14); each gets its own frame.
  const regs = [{ f: F }], AX = W + 14, vol = [];
  let annex = null, stair = null, floorHole = null;
  const RG = (x0, x1, f) => ({ x0, x1, z0: OZ - 60, z1: OZ + 100, f });
  if (e.kind === 'bank' && BD >= 6.2) {
    // down a stair along the outer wall of the staff room; the vault turned round so the stair comes in through its north wall
    const DY = -3.6, run = 4.5, sx = left ? 0.8 : W - 0.8, zt = BD - 0.4, zb = zt - run;
    stair = { x0: sx - 0.6, x1: sx + 0.6, zt, zb, dy: DY, hole: 2.9 };
    floorHole = { x0: stair.x0, x1: stair.x1, z0: zt - stair.hole, z1: zt + 0.02 };
    const fv = new Frame(OX + AX + 0.9, OZ + 0.3, F.X(OX + sx, OZ + zb), F.Z(OX + sx, OZ + zb), rot + 2, DY);
    regs.unshift(RG(OX + W + 7, OX + W + 80, fv));
    annex = { kind: 'vault', fv, DY };
    vol.push({ ...fv.rect(OX + AX - 0.3, OZ - 0.3, OX + AX + 13.3, OZ + 10.3), y0: DY - 0.1, y1: DY + 3.1 });
  } else if (e.kind === 'hotel' || e.kind === 'corporate' || e.kind === 'cinema') {
    // a floor upstairs, reached by the lift; where it sits is settled once the lobby is laid out (annexFix)
    const DY = +(H + 0.7).toFixed(2), hh = e.kind === 'cinema' ? 6.0 : e.kind === 'corporate' ? 3.2 : 2.8;
    const fa = new Frame(0, 0, 0, 0, rot, DY), fr = new Frame(0, 0, 0, 0, rot, DY);
    if (e.kind === 'hotel') { regs.unshift(RG(OX + W + 7, OX + AX + 6, fa)); regs.unshift(RG(OX + AX + 6, OX + W + 80, fr)); }
    else regs.unshift(RG(OX + W + 7, OX + W + 80, fa));
    annex = { kind: 'lift', fa, fr, DY, hh };
    vol.push({ x0: R.x0 + 0.05, z0: R.z0 + 0.05, x1: R.x1 - 0.05, z1: R.z1 - 0.05, y0: DY - 0.1, y1: DY + hh + 0.3 });
  }
  // the upper floor: placed once the lobby is laid out (where its lift is), inside the building
  const annexFix = (L) => {
    if (!annex || annex.kind !== 'lift') return;
    const V = L.v, up = V.marks.find((m) => (m.type === 'elevator' && m.area) || m.type === 'exitscreen');
    let lob = V.marks.find((m) => (m.type === 'elevator' && !m.area) || m.type === 'screen');
    if (!lob && up) { lob = { type: e.kind === 'cinema' ? 'screen' : 'elevator', x: OX + W / 2, z: OZ + L.S0 + 1.3, r: 1.4, yaw: 0 }; V.marks.push(lob); } // a narrow lobby: the lift by the back wall
    if (!lob || !up) { annex.failed = true; annex.fa.set(0, 0, 30000, 30000, 0, 0); annex.fr.set(0, 0, 30000, 30000, 0, 0); return; }
    const wx = F.X(lob.x, lob.z), wz = F.Z(lob.x, lob.z), wyaw = (lob.yaw || 0) + F.th, k = ((Math.round((wyaw - (up.yaw || 0)) / (Math.PI / 2)) % 4) + 4) % 4;
    const b = L.bounds, src = { hotel: [OX + AX - 0.3, OZ - 0.3, OX + AX + 3.3, OZ + 22.3], corporate: [OX + AX - 0.3, OZ - 0.3, OX + AX + 26.3, OZ + 20.3], cinema: [OX + AX - 0.3, OZ - 0.3, OX + AX + 14.3, OZ + 18.3] }[e.kind] || [b.x0, b.z0, b.x1, b.z1];
    // The floor (and a hotel's room off its corridor) stands wholly inside the building: over the lobby's lift, turned the
    // way the cab opens, when the building has room for it there; else turned and moved along to where it has (the cab
    // rides up its shaft with its doors shut and opens on the floor's own lift, inworld.js Lift). No room anywhere: no floor
    // upstairs in place (the lift stays down).
    const H2 = V.hotel && V.hotel.roomDoor, M = 0.3;
    const room = (fa) => { // the room opens off the corridor at your door: its +z runs away from the corridor (the corridor's +x)
      const cx = fa.X(H2.corr.x + 0.25, H2.corr.z), cz = fa.Z(H2.corr.x + 0.25, H2.corr.z), dx = fa.dx(1, 0), dz = fa.dz(1, 0), k2 = ((Math.round(Math.atan2(dx, dz) / (Math.PI / 2)) % 4) + 4) % 4;
      annex.fr.set(H2.x + 0.45, OZ, cx, cz, k2, annex.DY); return annex.fr.rect(H2.x - 0.85, OZ - 0.25, H2.x + 5.65, OZ + 7.25); // venuefloor.js: the 6 x 7 m room, its door 0.6 m along its north wall
    };
    const span = (fa) => { const r = fa.rect(src[0], src[1], src[2], src[3]); if (H2) { const q = room(fa); r.x0 = Math.min(r.x0, q.x0); r.z0 = Math.min(r.z0, q.z0); r.x1 = Math.max(r.x1, q.x1); r.z1 = Math.max(r.z1, q.z1); } return r; };
    const shift = (a0, a1, b0, b1) => (a1 - a0 > b1 - b0 - 2 * M ? null : a0 < b0 + M ? b0 + M - a0 : a1 > b1 - M ? b1 - M - a1 : 0);
    let best = null;
    for (const kk of [k, k + 2, k + 1, k + 3]) {
      annex.fa.set(up.x, up.z, wx, wz, kk, annex.DY); const r = span(annex.fa), sx = shift(r.x0, r.x1, R.x0, R.x1), sz = shift(r.z0, r.z1, R.z0, R.z1);
      if (sx === null || sz === null) continue; const cost = Math.hypot(sx, sz) + (kk === k || kk === k + 2 ? 0 : 0.5);
      if (!best || cost < best.cost) best = { kk, x: wx + sx, z: wz + sz, cost };
    }
    if (!best) { annex.failed = true; annex.fa.set(0, 0, 30000, 30000, 0, 0); annex.fr.set(0, 0, 30000, 30000, 0, 0); return; }
    annex.fa.set(up.x, up.z, best.x, best.z, best.kk, annex.DY);
    annex.lob = { x: wx, z: wz, yaw: wyaw }; annex.up = { x: best.x, z: best.z, yaw: (up.yaw || 0) + best.kk * Math.PI / 2 };
    if (H2) room(annex.fa);
  };
  // the stair down to the vault: steps, the shaft under the floor, rails round the opening
  const extra = (L, SI) => {
    if (!stair) return;
    const st = stair, n = 18, dh = -st.dy / n, dz = (st.zt - st.zb) / n;
    for (let i = 0; i < n; i++) { const top = -(i + 1) * dh; SI.deco(st.x0, top - 0.2, st.zt - (i + 1) * dz, st.x1, top, st.zt - i * dz, 0x9a968c, 'concrete'); }
    for (const [a, b2] of [[st.x0 - 0.18, st.x0], [st.x1, st.x1 + 0.18]]) SI.deco(a, st.dy, st.zb - 0.5, b2, 0, st.zt + 0.02, 0xc8c4b8, 'concrete');
    SI.deco(st.x0 - 0.18, st.dy, st.zt + 0.02, st.x1 + 0.18, -0.02, st.zt + 0.2, 0xc8c4b8, 'concrete');
    SI.B.quad('flat', OX + st.x0, -0.03, OZ + st.zb - 0.5, OX + st.x1, -0.03, OZ + st.zb - 0.5, OX + st.x1, -0.03, OZ + st.zt - st.hole, OX + st.x0, -0.03, OZ + st.zt - st.hole, 0, -1, 0, 0, 0, 1, 1, 0.7, 0.7, 0.68);
    const ix = left ? st.x1 : st.x0 - 0.05; SI.solid(ix, 0, st.zt - st.hole, ix + 0.05, 1.05, st.zt, 0x3a3e44, 'metal'); SI.solid(st.x0, 0, st.zt - st.hole - 0.05, st.x1, 1.05, st.zt - st.hole, 0x3a3e44, 'metal');
    SI.light((st.x0 + st.x1) / 2, -1.4, (st.zt + st.zb) / 2, [0.95, 0.97, 1], 0.45, 3.2); SI.lamp((st.x0 + st.x1) / 2, (st.zt + st.zb) / 2 - 0.6, -0.05, 'panel', [0.95, 0.97, 1]);
    L.rooms.unshift({ x0: OX + st.x0, z0: OZ + st.zb, x1: OX + st.x1, z1: OZ + st.zt, y1: 0.01 });
  };
  // facade openings: the shader's door and window panes for this bay (city.js shopfront / facade.js FC_SHOP)
  const holes = [], win = [], dx0 = -dw + 0.02, dx1 = dw - 0.02;
  const box = (a0, a1, y0, y1) => { const p0 = { x: e.x + ux * a0, z: e.z + uz * a0 }, p1 = { x: e.x + ux * a1, z: e.z + uz * a1 }, fo = fz ? (e.z - face) * fz : (e.x - face) * fx, o0 = -fo - 0.3, o1 = -fo + 0.5; const xs = [p0.x + e.dirX * o0, p1.x + e.dirX * o1, p0.x + e.dirX * o1, p1.x + e.dirX * o0], zs = [p0.z + e.dirZ * o0, p1.z + e.dirZ * o1, p0.z + e.dirZ * o1, p1.z + e.dirZ * o0]; holes.push({ x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), y0, y1 }); };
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
    kind: e.kind, rot, F, regs: new Regions(regs), annex, stair, floorHole, annexFix, extra, W, D, SD, BD, H, Ws, fdx, dw, left, cType, backNorth, bdx, bdz, reach, split, back, win, sill: 0.62, head: 3.56,
    front: { x: e.x, z: e.z }, holes, rect, inner, vol: [{ x0: inner.x0 - 0.2, z0: inner.z0 - 0.2, x1: inner.x1 + 0.2, z1: inner.z1 + 0.2, y0: -0.1, y1: H + 0.3 }, ...vol], bldg: buildingFor(R),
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
    // a venue's other level: its floors, the stair down or the lift shaft up, and the building cut away at that height
    const AR = L.v.areas || {}, hh = p.annex ? (p.annex.hh || 3.0) : 3.0;
    for (const k in AR) { const a = AR[k]; if (!a || a.x0 === undefined || p.annex && p.annex.failed) continue; const y = a.dy || 0; s.floors.push(addFloor({ x0: a.x0, z0: a.z0, x1: a.x1, z1: a.z1, h: y })); s.ins.push({ x0: a.x0, z0: a.z0, x1: a.x1, z1: a.z1, y0: y - 0.4, y1: y + hh, area: k }); if (p.bldg && y > 0) s.cuts.push({ b: p.bldg, x0: a.x0 - 0.3, z0: a.z0 - 0.3, x1: a.x1 + 0.3, z1: a.z1 + 0.3, y0: y - 0.4, y1: y + hh + 0.3 }); }
    if (p.stair) {
      const st = p.stair, a = W(st.x0, st.zb), c = W(st.x1, st.zt + 0.02), top = W((st.x0 + st.x1) / 2, st.zt), bot = W((st.x0 + st.x1) / 2, st.zb), ax = Math.abs(top.x - bot.x) > Math.abs(top.z - bot.z) ? 'x' : 'z';
      const r = { x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z) };
      // the open top of the stair (rails round it) and the covered part under the staff room floor, which only counts from below
      const cut = W((st.x0 + st.x1) / 2, st.zt - st.hole), hc = st.dy * st.hole / (st.zt - st.zb), ramp = (p0, p1, h0, h1, o) => { const a2 = { x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1 }; a2[ax + '0'] = Math.min(p0[ax], p1[ax]); a2[ax + '1'] = Math.max(p0[ax], p1[ax]); s.floors.push(addFloor({ ...a2, h: 0, ramp: { axis: ax, a0: p0[ax], a1: p1[ax], h0, h1, ...o } })); };
      ramp(cut, top, hc, 0, { dn: 3.2 }); ramp(bot, cut, st.dy, hc, { dn: 3.2, below: -1.0 });
      s.ins.push({ ...r, y0: st.dy - 0.4, y1: L.H, area: 'stair' });
    }
    if (p.annex && p.annex.kind === 'lift' && p.annex.lob && p.bldg) { const q = p.annex.lob; s.cuts.push({ b: p.bldg, x0: q.x - 1.1, z0: q.z - 1.1, x1: q.x + 1.1, z1: q.z + 1.1, y0: 0, y1: p.annex.DY + 2.8 }); }
    const HD = L.v.hotel && L.v.hotel.roomDoor, fr = p.annex && p.annex.fr;
    if (HD && fr && !p.annex.failed) s.roomDoor = mk({ kind: 'room', hx: HD.x, hz: HD.z, ux: fr.dx(1, 0), uz: fr.dz(1, 0), nx: fr.dx(0, 1), nz: fr.dz(0, 1), w: 0.9, y: p.annex.DY, hex: 0x5a3a24, locked: true });
    s.people = () => shopProvider.people(s);
  },
  people(s) { const S = G.shops, I = S && S.cur; const out = this._p || (this._p = []); out.length = 0; if (I && I.shell === s) for (const p of I.npcs) out.push(p); const P = G.player; if (Math.abs(P.x - s.plan.front.x) + Math.abs(P.z - s.plan.front.z) < 30) for (const p of G.peds.list) if (!p.dead && (p.state === 'attack' || p.state === 'flee' || p.role === 'cop') && Math.abs(p.x - s.plan.front.x) + Math.abs(p.z - s.plan.front.z) < 12) out.push(p); return out; },
  // how far inside the room a point is (for the light): metres behind the front wall's inner face, or from the side walls
  depth(s, x, z) { const F = s.plan.F, sx = F.sx(x, z) - OX, sz = F.sz(x, z) - OZ, L = s.L; if (!L) return 0; const d = Math.min(L.D + 0.3 - sz, sx + 0.3, L.W + 0.3 - sx, sz + 0.3) + 0.2; if (d < 1.6) for (const v of s.ins) if (v.area && x > v.x0 && x < v.x1 && z > v.z0 && z < v.z1) return 2; return d; },
  onReady(s) { if (G.shops) G.shops.inplaceReady(s); },
  onUnload(s) { if (G.shops) G.shops.inplaceUnload(s); },
  onInside(s, on, how) { if (G.shops) G.shops.inplaceInside(s, on, how); },
  deactivate(s) { if (G.shops && G.shops.cur && G.shops.cur.shell === s) G.shops.leave(true, true); },
};
void inOX;
