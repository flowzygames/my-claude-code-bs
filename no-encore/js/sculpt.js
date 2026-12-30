'use strict';
/* Magnus Vane, sculpted at load. His shape is a list of soft solids blended together, turned into a mesh, then
   hung on a skeleton. The same sculpt, frozen in gold, makes the statues he likes to hide among. */

/* ---- soft solids: each returns a distance ------------------------------------------------------------ */
const Sd = {
  ell(cx, cy, cz, rx, ry, rz) { return (x, y, z) => { x -= cx; y -= cy; z -= cz; const a = x / rx, b = y / ry, c = z / rz, k0 = Math.sqrt(a * a + b * b + c * c), d = a / rx, e = b / ry, f = c / rz, k1 = Math.sqrt(d * d + e * e + f * f); return k1 < 1e-6 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1; }; },
  cap(a, b, ra, rb = ra) { const [ax, ay, az] = a, bx = b[0] - ax, by = b[1] - ay, bz = b[2] - az, L = bx * bx + by * by + bz * bz; return (x, y, z) => { x -= ax; y -= ay; z -= az; let t = (x * bx + y * by + z * bz) / L; t = t < 0 ? 0 : t > 1 ? 1 : t; x -= bx * t; y -= by * t; z -= bz * t; return Math.sqrt(x * x + y * y + z * z) - (ra + (rb - ra) * t); }; },
  box(cx, cy, cz, hx, hy, hz, r, rx = 0, ry = 0, rz = 0) { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).transpose().elements.slice(); return (X, Y, Z) => { X -= cx; Y -= cy; Z -= cz; const x = Math.abs(m[0] * X + m[4] * Y + m[8] * Z) - hx + r, y = Math.abs(m[1] * X + m[5] * Y + m[9] * Z) - hy + r, z = Math.abs(m[2] * X + m[6] * Y + m[10] * Z) - hz + r, a = x > 0 ? x : 0, b = y > 0 ? y : 0, c = z > 0 ? z : 0; return Math.sqrt(a * a + b * b + c * c) + Math.min(Math.max(x, y, z), 0) - r; }; }
};
/* Meshes the blend of a list of parts inside a box, h metres apart. Only blocks near the surface are worked out. */
function sculptMesh(parts, lo, hi, h) {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1, V = new Float32Array(nx * ny * nz).fill(1), own = new Int32Array(nx * ny * nz).fill(-1), lists = [], B = 8, R = B * h * 0.87, blocks = [];
  const ev = (L, x, y, z) => { let d = 1e3; for (const p of L) { if (p.op === 2) continue; const e = p.f(x, y, z), k = p.k; if (p.op) { const q = clamp(0.5 - 0.5 * (d + e) / k, 0, 1); d = d + (-e - d) * q + k * q * (1 - q); } else { const q = clamp(0.5 + 0.5 * (d - e) / k, 0, 1); d = d + (e - d) * q - k * q * (1 - q); } } return d; };
  for (let bz = 0; bz < nz; bz += B) for (let by = 0; by < ny; by += B) for (let bx = 0; bx < nx; bx += B) {
    const x = lo[0] + (bx + B / 2) * h, y = lo[1] + (by + B / 2) * h, z = lo[2] + (bz + B / 2) * h, ds = parts.map(p => p.f(x, y, z)); let m = 1e3; parts.forEach((p, i) => { if (!p.op) m = Math.min(m, ds[i]); }); if (m > R + 0.03) continue;
    const L = parts.filter((p, i) => ds[i] < Math.max(m, -R) + 2 * R + 0.05), id = lists.push(L) - 1; blocks.push([bx, by, bz, id]);
    for (let k = bz; k <= Math.min(bz + B, nz - 1); k++) for (let j = by; j <= Math.min(by + B, ny - 1); j++) for (let i = bx; i <= Math.min(bx + B, nx - 1); i++) { const n = (k * ny + j) * nx + i; if (own[n] < 0) { V[n] = ev(L, lo[0] + i * h, lo[1] + j * h, lo[2] + k * h); own[n] = id; } }
  }
  const P = [], N = [], K = [], I = [], at = new Int32Array(nx * ny * nz).fill(-1), sx = 1, sy = nx, sz = nx * ny, E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (const [bx, by, bz, id] of blocks) for (let k = bz; k < Math.min(bz + B, nz - 1); k++) for (let j = by; j < Math.min(by + B, ny - 1); j++) for (let i = bx; i < Math.min(bx + B, nx - 1); i++) {
    const n = k * sz + j * sy + i, c = [V[n], V[n + sx], V[n + sy], V[n + sx + sy], V[n + sz], V[n + sx + sz], V[n + sy + sz], V[n + sx + sy + sz]]; let mask = 0; for (let q = 0; q < 8; q++) if (c[q] < 0) mask |= 1 << q; if (mask === 0 || mask === 255) continue;
    let x = 0, y = 0, z = 0, m = 0; for (const [a, b] of E) { if ((c[a] < 0) === (c[b] < 0)) continue; const t = c[a] / (c[a] - c[b]); x += lerp(a & 1, b & 1, t); y += lerp((a >> 1) & 1, (b >> 1) & 1, t); z += lerp((a >> 2) & 1, (b >> 2) & 1, t); m++; }
    const X = lo[0] + (i + x / m) * h, Y = lo[1] + (j + y / m) * h, Z = lo[2] + (k + z / m) * h, L = lists[id], e = h * 0.6, gx = ev(L, X + e, Y, Z) - ev(L, X - e, Y, Z), gy = ev(L, X, Y + e, Z) - ev(L, X, Y - e, Z), gz = ev(L, X, Y, Z + e) - ev(L, X, Y, Z - e), l = Math.hypot(gx, gy, gz) || 1;
    /* the part that owns this point gives it its paint and its bones */
    let best = null, bd = 1e3, two = null, td = 1e3; for (const p of L) { const d = p.f(X, Y, Z); if (!p.op) { if (d < bd) { if (best && best.chain !== p.chain) { two = best.chain; td = bd; } bd = d; best = p; } else if (d < td && p.chain !== best.chain) { td = d; two = p.chain; } } else if (p.op === 1) { if (p.c && -d > bd - 0.0015) best = Object.assign({}, best, { c: p.c, kind: p.kind }); } else if (d < 0.003 && best && p.on === best.kind0) best = Object.assign({}, best, { ink: Math.max(best.ink || 0, clamp(0.5 - d / 0.006, 0, 1)) }); }
    if (two && two !== best.chain) best = Object.assign({}, best, { two, mix: 0.5 * smooth(clamp(1 - (td - bd) / 0.07, 0, 1)) });
    at[n] = P.length / 3; P.push(X, Y, Z); N.push(gx / l, gy / l, gz / l); K.push(best);
  }
  for (const [bx, by, bz] of blocks) for (let k = bz; k < Math.min(bz + B, nz - 1); k++) for (let j = by; j < Math.min(by + B, ny - 1); j++) for (let i = bx; i < Math.min(bx + B, nx - 1); i++) {
    const n = k * sz + j * sy + i, a = V[n] < 0; for (const [s, u, w, ok] of [[sx, sy, sz, j && k], [sy, sz, sx, i && k], [sz, sx, sy, i && j]]) { if (!ok || a === V[n + s] < 0) continue; const q = [at[n], at[n - u], at[n - u - w], at[n - w]]; if (q.some(v => v < 0)) continue; a ? I.push(q[0], q[1], q[2], q[0], q[2], q[3]) : I.push(q[0], q[2], q[1], q[0], q[3], q[2]); }
  }
  return { P, N, K, I };
}

/* ---- the skeleton: rest positions in metres, feet at 0, facing +z ------------------------------------ */
const ARM = 0.42, SA = Math.sin(ARM), CA = Math.cos(ARM), HY = 2.06, HZ = 0.035;
const BONES = [['hips', null, 0, 1.16, 0], ['spine', 'hips', 0, 1.30, 0], ['chest', 'spine', 0, 1.50, 0], ['neck', 'chest', 0, 1.81, -0.01], ['head', 'neck', 0, 1.95, 0.0], ['jaw', 'head', 0, HY - 0.028, HZ - 0.02]];
for (const [n, s] of [['L', 1], ['R', -1]]) { const j = (t, z = 0) => [s * (0.225 + SA * t), 1.745 - CA * t, z]; BONES.push(['ua' + n, 'chest', ...j(0)], ['fa' + n, 'ua' + n, ...j(0.36)], ['ha' + n, 'fa' + n, ...j(0.72)], ['fi' + n, 'ha' + n, ...j(0.83)], ['th' + n, 'hips', s * 0.085, 1.12, 0], ['sh' + n, 'th' + n, s * 0.095, 0.65, 0.012], ['ft' + n, 'sh' + n, s * 0.1, 0.17, -0.012], ['ta' + n, 'hips', s * 0.07, 1.2, -0.08]); }
const BI = Object.fromEntries(BONES.map((b, i) => [b[0], i])), BP = Object.fromEntries(BONES.map(b => [b[0], new THREE.Vector3(b[2], b[3], b[4])]));
/* which joints a part bends across: [joint, half-width of the bend] going down the limb */
const CHAIN = { body: [['hips'], ['spine', 0.07], ['chest', 0.08]], neck: [['chest'], ['neck', 0.03], ['head', 0.05]], head: [['head']] };
for (const n of ['L', 'R']) { CHAIN['arm' + n] = [['chest'], ['ua' + n, 0.045], ['fa' + n, 0.05], ['ha' + n, 0.02], ['fi' + n, 0.02]]; CHAIN['leg' + n] = [['hips'], ['th' + n, 0.06], ['sh' + n, 0.06], ['ft' + n, 0.03]]; CHAIN['tail' + n] = [['hips'], ['ta' + n, 0.12]]; }
const NEXT = {}; for (const k in CHAIN) CHAIN[k].forEach((c, i) => { if (!i) return; const a = BP[c[0]], e = CHAIN[k][i + 1], d = e ? BP[e[0]].clone().sub(a) : k.startsWith('arm') ? new THREE.Vector3(k.endsWith('L') ? SA : -SA, -CA, 0) : k.startsWith('leg') ? new THREE.Vector3(0, -1, 0.15) : k.startsWith('tail') ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(0, 1, 0); NEXT[k + i] = d.normalize(); });

/* kinds of surface, read by the shader: 0 velvet, 1 gilded skin, 2 hair, 3 sequins, 4 polished, 5 matte */
const VC = { gold: '#d9a23c', velvet: '#0f4a4d', velvet2: '#0b3437', cream: '#efe3cd', coral: '#d9503f', hair: '#c9cbd6', dark: '#0d0709', lip: '#7a1f2a', shoe: '#e0b04c', sock: '#1a1014' };
function vaneParts() {
  const A = (f, k, c, kind, chain, x) => Object.assign({ f, k, c, kind, kind0: kind, chain, op: 0 }, x), body = [], head = [], hands = [], both = fn => { fn(1, 'L'); fn(-1, 'R'); }, H = (x, y, z) => [x, HY + y, HZ + z], he = (x, y, z, a, b, c) => Sd.ell(x, HY + y, HZ + z, a, b, c), G = VC.gold;
  /* suit */
  body.push(A(Sd.ell(0, 1.125, -0.015, 0.152, 0.075, 0.112), 0.06, VC.velvet, 0, 'body'), A(Sd.ell(0, 1.165, 0, 0.122, 0.1, 0.092), 0.05, VC.velvet, 0, 'body'), A(Sd.cap([0, 1.22, 0], [0, 1.4, 0], 0.088, 0.1), 0.06, VC.velvet, 0, 'body'), A(Sd.ell(0, 1.58, -0.004, 0.172, 0.18, 0.112), 0.05, VC.velvet, 0, 'body'), A(Sd.ell(0, 1.75, -0.02, 0.13, 0.06, 0.075), 0.04, VC.velvet, 0, 'body'));
  both((s, n) => {
    const j = t => [s * (0.225 + SA * t), 1.745 - CA * t, 0], arm = 'arm' + n, leg = 'leg' + n;
    body.push(A(Sd.cap([s * 0.1, 1.735, -0.01], [s * 0.215, 1.75, -0.005], 0.055, 0.052), 0.04, VC.velvet, 0, arm), A(Sd.ell(s * 0.232, 1.772, -0.005, 0.088, 0.036, 0.078), 0.012, G, 3, arm), A(Sd.cap(j(0.01), j(0.36), 0.05, 0.04), 0.03, VC.velvet, 0, arm), A(Sd.cap(j(0.36), j(0.66), 0.041, 0.034), 0.02, VC.velvet, 0, arm), A(Sd.cap(j(0.63), j(0.69), 0.045, 0.05), 0.008, G, 3, arm), A(Sd.cap(j(0.69), j(0.725), 0.036, 0.042), 0.006, VC.cream, 5, arm));
    body.push(A(Sd.cap([s * 0.083, 1.12, 0], [s * 0.095, 0.65, 0.012], 0.082, 0.05), 0.04, VC.velvet2, 0, leg), A(Sd.cap([s * 0.095, 0.65, 0.012], [s * 0.1, 0.25, -0.01], 0.05, 0.044), 0.03, VC.velvet2, 0, leg), A(Sd.cap([s * 0.1, 0.27, -0.008], [s * 0.1, 0.17, -0.004], 0.046, 0.066), 0.02, VC.velvet2, 0, leg));
    body.push(A(Sd.ell(s * 0.1, 0.115, 0.055, 0.044, 0.045, 0.125), 0.02, VC.shoe, 4, leg), A(Sd.box(s * 0.1, 0.04, 0.09, 0.048, 0.04, 0.09, 0.014), 0.008, VC.shoe, 4, leg), A(Sd.box(s * 0.1, 0.055, -0.045, 0.036, 0.055, 0.034, 0.01), 0.008, VC.shoe, 4, leg));
    body.push(A(Sd.box(s * 0.07, 0.94, -0.088, 0.066, 0.29, 0.011, 0.01, 0.1, 0, s * 0.05), 0.02, VC.velvet, 0, 'tail' + n), A(Sd.cap([s * 0.13, 1.22, -0.05], [s * 0.128, 0.72, -0.12], 0.012), 0.012, G, 3, 'tail' + n));
    /* lapels */ body.push(A(Sd.cap([s * 0.075, 1.735, 0.062], [s * 0.072, 1.6, 0.098], 0.022, 0.03), 0.012, G, 3, 'body'), A(Sd.cap([s * 0.072, 1.6, 0.098], [s * 0.018, 1.36, 0.097], 0.03, 0.01), 0.012, G, 3, 'body'), A(Sd.cap([s * 0.125, 1.11, 0.02], [s * 0.147, 0.65, 0.02], 0.014, 0.011), 0.012, G, 3, leg));
    /* hand: palm, four long fingers in two joints, thumb */
    const d = [s * SA, -CA], P = (t, a, z) => [s * 0.225 + d[0] * t + -d[1] * a * s, 1.745 + d[1] * t + d[0] * a * s, z], c = G, q = (f, k) => hands.push(A(f, k, c, 1, arm));
    q(Sd.cap(P(0.7, 0, 0), P(0.77, 0, 0), 0.024, 0.026), 0.02); for (let i = 0; i < 4; i++) { const z = -0.03 + i * 0.02, L = [0.1, 0.122, 0.128, 0.112][i]; q(Sd.cap(P(0.755, 0, z * 0.75), P(0.83, 0, z), 0.013, 0.0115), 0.014); q(Sd.cap(P(0.83, 0, z), P(0.83 + L * 0.5, -0.008, z * 1.25), 0.0105, 0.0088), 0.004); q(Sd.cap(P(0.83 + L * 0.5, -0.008, z * 1.25), P(0.83 + L, -0.026, z * 1.35), 0.0088, 0.0062), 0.004); hands.push(A(Sd.ell(...P(0.83 + L - 0.004, -0.019, z * 1.35), 0.0055, 0.011, 0.0055), 0.002, VC.dark, 4, arm)); }
    q(Sd.cap(P(0.75, -0.006, 0.026), P(0.8, -0.02, 0.05), 0.0135, 0.011), 0.012); q(Sd.cap(P(0.8, -0.02, 0.05), P(0.856, -0.034, 0.052), 0.0105, 0.0075), 0.004);
  });
  /* shirt and ruffle */
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) body.push(A(Sd.ell(s * 0.014, 1.715 - i * 0.052, 0.094 + Math.sin(i * 0.8) * 0.012, 0.034 - i * 0.003, 0.02, 0.02), 0.006, i % 2 ? VC.cream : VC.coral, 5, 'body'));
  body.push(A(Sd.cap([0, 1.77, -0.01], [0, 1.84, -0.008], 0.062, 0.055), 0.01, VC.cream, 5, 'neck'), A(Sd.ell(0, 1.235, 0.09, 0.034, 0.03, 0.02), 0.006, G, 4, 'body'), A(Sd.ell(0, 1.235, 0, 0.12, 0.018, 0.1), 0.006, VC.dark, 4, 'body'));
  /* head: skull, long face, cheekbones, brow */
  const h = (f, k = 0.02, c = G, kind = 1) => head.push(A(f, k, c, kind, 'head')), cut = (f, k, c, kind = 5) => head.push(A(f, k, c, kind, 'head', { op: 1 })), paint = (f, c, kind, on) => head.push(A(f, 0, c, kind, 'head', { op: 2, on }));
  h(he(0, 0.04, -0.02, 0.08, 0.1, 0.1)); h(he(0, -0.03, 0.022, 0.062, 0.1, 0.07), 0.03); h(Sd.cap(H(0, -0.2, -0.045), H(0, -0.07, -0.03), 0.04, 0.045), 0.03); for (const s of [-1, 1]) h(Sd.cap(H(s * 0.03, -0.2, -0.005), H(s * 0.05, -0.05, -0.03), 0.007, 0.008), 0.012);
  h(he(0, -0.128, 0.062, 0.026, 0.024, 0.024), 0.022); both(s => {
    h(Sd.cap(H(s * 0.063, -0.045, -0.02), H(s * 0.022, -0.122, 0.05), 0.017, 0.017), 0.022); h(Sd.cap(H(s * 0.04, -0.014, 0.076), H(s * 0.068, -0.002, 0.02), 0.0135, 0.012), 0.014); h(Sd.cap(H(s * 0.01, 0.035, 0.09), H(s * 0.058, 0.044, 0.05), 0.0105, 0.009), 0.012); h(he(s * 0.082, -0.005, -0.02, 0.01, 0.031, 0.02), 0.008);
    /* hollows: sockets, temples, cheeks */ cut(he(s * 0.031, 0.008, 0.094, 0.024, 0.019, 0.03), 0.012); cut(he(s * 0.083, 0.03, 0.045, 0.02, 0.03, 0.03), 0.02); cut(he(s * 0.07, -0.058, 0.052, 0.022, 0.034, 0.028), 0.025); h(Sd.cap(H(s * 0.013, 0.02, 0.079), H(s * 0.05, 0.024, 0.06), 0.0055), 0.005); h(Sd.cap(H(s * 0.014, -0.008, 0.079), H(s * 0.049, -0.006, 0.062), 0.0045), 0.006);
    h(he(s * 0.0125, -0.039, 0.102, 0.0095, 0.0085, 0.0125), 0.006); cut(he(s * 0.007, -0.0465, 0.108, 0.0042, 0.004, 0.006), 0.003, VC.dark); cut(Sd.cap(H(s * 0.02, -0.036, 0.1), H(s * 0.056, -0.07, 0.066), 0.0022, 0.003), 0.012);
  });
  h(Sd.cap(H(0, 0.028, 0.088), H(0, -0.03, 0.115), 0.0075, 0.0115), 0.012);
  /* the grin */
  const G_ = u => H(u * 0.056, -0.078 + u * u * 0.034, 0.088 - u * u * 0.036); for (let i = -6; i < 6; i++) { const a = G_(i / 6), b = G_((i + 1) / 6), up = 0.0115, w = u => 0.0125 * (1 - 0.62 * u * u), wa = w(i / 6), wb = w((i + 1) / 6), o = (p, y) => [p[0], p[1] + y, p[2] + 0.001]; h(Sd.cap(o(a, wa + 0.004), o(b, wb + 0.004), 0.0062), 0.006, VC.lip, 1); h(Sd.cap(o(a, -wa - 0.004), o(b, -wb - 0.004), 0.0066), 0.006, VC.lip, 1); }
  for (let i = -6; i < 6; i++) { const a = G_(i / 6), b = G_((i + 1) / 6), w = u => 0.0125 * (1 - 0.62 * u * u); head.push(A(Sd.cap([a[0], a[1], a[2] - 0.006], [b[0], b[1], b[2] - 0.006], w(i / 6), w((i + 1) / 6)), 0.003, VC.dark, 5, 'head', { op: 1 })); }
  cut(he(0, -0.075, 0.05, 0.042, 0.026, 0.045), 0.008, VC.dark);
  /* eye black, run down the cheeks */
  both(s => { paint(he(s * 0.031, 0.008, 0.08, 0.029, 0.021, 0.04), VC.dark, 5, 1); paint(Sd.cap(H(s * 0.034, 0, 0.09), H(s * 0.043, -0.06, 0.07), 0.0045, 0.0015), VC.dark, 5, 1); paint(Sd.cap(H(s * 0.022, 0, 0.09), H(s * 0.024, -0.035, 0.09), 0.003, 0.001), VC.dark, 5, 1); paint(Sd.cap(H(s * 0.012, 0.046, 0.1), H(s * 0.062, 0.066, 0.06), 0.006, 0.0035), VC.dark, 5, 1); });
  /* silver quiff: a wave with combed ridges */
  const comb = f => (x, y, z) => f(x, y, z) + Math.sin(Math.atan2(x, y - HY + 0.02) * 26 + z * 40) * 0.0016, hr = (f, k) => h(comb(f), k, VC.hair, 2);
  hr(he(0, 0.072, -0.05, 0.088, 0.085, 0.088), 0.008); hr(he(0, 0.135, 0.0, 0.074, 0.046, 0.092), 0.03); hr(he(0.006, 0.172, 0.048, 0.062, 0.042, 0.062), 0.025); hr(he(0.02, 0.198, 0.074, 0.04, 0.03, 0.036), 0.02); both(s => hr(Sd.cap(H(s * 0.08, 0.055, 0.0), H(s * 0.077, -0.03, -0.012), 0.014, 0.006), 0.01)); cut(he(0, 0.05, 0.11, 0.06, 0.034, 0.05), 0.01);
  return { body, head, hands };
}
/* weights for one point: walks down the limb and keeps the last two bones it is between */
const _w = new THREE.Vector3(), _ink = new THREE.Color();
function skinOf(k, x, y, z) {
  if (k === 'head') { const v = y - (HY + lerp(-0.078, -0.045, clamp(Math.abs(x) / 0.056, 0, 1))), front = clamp((z - HZ + 0.02) / 0.06, 0, 1), j = clamp(0.5 - v / 0.012, 0, 1) * smooth(front) * (y > HY - 0.17 ? 1 : 0), nk = clamp((HY - 0.13 - y) / 0.05, 0, 1) * (1 - front); return nk > 0 ? [BI.head, BI.neck, 1 - nk] : [BI.jaw, BI.head, j]; }
  const c = CHAIN[k]; let a = BI[c[0][0]], b = a, w = 1; for (let i = 1; i < c.length; i++) { const n = c[i][0], t = _w.set(x, y, z).sub(BP[n]).dot(NEXT[k + i]), q = smooth(clamp(t / (2 * c[i][1]) + 0.5, 0, 1)); if (q <= 0) break; b = a; a = BI[n]; w = q; if (q < 1) break; } return [a, b, w];
}

/* one buffer for the whole man; fine is the detail in metres */
function sculptVane(fine) {
  const { body, head, hands } = vaneParts(), pos = [], nor = [], col = [], kin = [], si = [], sw = [], idx = [];
  const add = m => { const o = pos.length / 3; for (let i = 0; i < m.K.length; i++) { const x = m.P[i * 3], y = m.P[i * 3 + 1], z = m.P[i * 3 + 2], p = m.K[i], c = p.ink ? _ink.copy(_c(p.c)).lerp(_c(VC.dark), p.ink) : _c(p.c), s = skinOf(p.chain, x, y, z), f = p.mix || 0, s2 = f ? skinOf(p.two, x, y, z) : s; pos.push(x, y, z); nor.push(m.N[i * 3], m.N[i * 3 + 1], m.N[i * 3 + 2]); col.push(c.r, c.g, c.b); kin.push(p.kind); si.push(s[0], s[1], s2[0], s2[1]); sw.push(s[2] * (1 - f), (1 - s[2]) * (1 - f), s2[2] * f, (1 - s2[2]) * f); } for (const i of m.I) idx.push(o + i); };
  add(sculptMesh(body, [-0.56, -0.02, -0.24], [0.56, 1.92, 0.24], fine * 2.4)); add(sculptMesh(head, [-0.12, 1.84, -0.14], [0.12, 2.33, 0.2], fine)); for (const s of [1, -1]) { const x = s * (0.225 + SA * 0.84); add(sculptMesh(hands.filter(p => p.chain === (s > 0 ? 'armL' : 'armR')), [x - 0.13, 0.82, -0.09], [x + 0.13, 1.14, 0.1], fine * 1.1)); }
  /* teeth, eyes, the star collar and the lamp boom are plain shapes */
  const put = (g, c, kind, bone) => { const o = pos.length / 3, p = g.attributes.position, n = g.attributes.normal, q = _c(c); for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(q.r, q.g, q.b); kin.push(kind); si.push(BI[bone], 0, 0, 0); sw.push(1, 0, 0, 0); } if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(o + g.index.getX(i)); else for (let i = 0; i < p.count; i++) idx.push(o + i); }, M = (g, x, y, z, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z));
  for (const [n, dy, bone, k] of [[13, 0.0068, 'head', 1], [12, -0.0062, 'jaw', 0.92]]) for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n * 2 - 1) * 0.9, t = new THREE.SphereGeometry(1, 7, 6); t.scale(0.0046 * k, 0.0076 * k * (1 - 0.35 * u * u), 0.004); put(M(t, u * 0.054, HY - 0.078 + u * u * 0.034 + dy, HZ + 0.0835 - u * u * 0.036, 0, u * 0.9), hash2(i, bone.length) > 0.86 ? '#d9a23c' : '#e9dfc4', 6, bone); }
  for (const s of [-1, 1]) { put(M(new THREE.SphereGeometry(0.0165, 16, 12), s * 0.031, HY + 0.008, HZ + 0.066), '#e8e2d2', 6, 'head'); put(M(new THREE.SphereGeometry(0.0046, 10, 8).scale(1, 1, 0.5), s * 0.0295, HY + 0.0065, HZ + 0.082), '#050203', 6, 'head'); put(M(new THREE.SphereGeometry(0.0011, 6, 5), s * 0.0295 + 0.002, HY + 0.0088, HZ + 0.0846), '#ffffff', 7, 'head'); }
  for (let i = 0; i < 11; i++) { const a = Math.PI * (0.06 + 0.88 * i / 10), sh = new THREE.Shape(), l = 0.2 + 0.13 * Math.sin(a); sh.moveTo(-0.036, 0); sh.lineTo(0.036, 0); sh.lineTo(0.012, l * 0.7); sh.lineTo(0, l); sh.lineTo(-0.012, l * 0.7); sh.closePath(); put(M(new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: false }), Math.cos(a) * 0.135, 1.745, -Math.sin(a) * 0.085 - 0.005, 0, Math.atan2(Math.cos(a), -Math.sin(a) * 0.8)).applyMatrix4(new THREE.Matrix4()), i % 2 ? VC.gold : VC.velvet, i % 2 ? 4 : 0, 'chest'); }
  const pts = [[0, 1.5, -0.12], [0, 1.95, -0.3], [0, 2.38, -0.24], [0, 2.56, 0.0], [0, 2.5, 0.2]].map(p => new THREE.Vector3(...p)); put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 22, 0.011, 7), VC.gold, 4, 'chest'); put(M(new THREE.CylinderGeometry(0.085, 0.05, 0.13, 22, 1, true), 0, 2.47, 0.25, Math.PI / 2 + 0.12), '#2a2028', 4, 'chest'); put(M(new THREE.CylinderGeometry(0.0851, 0.0501, 0.13, 22, 1, true).scale(-0.99, 1, 0.99), 0, 2.47, 0.25, Math.PI / 2 + 0.12), VC.gold, 4, 'chest'); put(M(new THREE.TorusGeometry(0.085, 0.009, 7, 24), 0, 2.462, 0.314, 0.12), VC.gold, 4, 'chest');
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), col: new Float32Array(col), kin: new Float32Array(kin), si, sw, idx };
}
const LAMP_AT = new THREE.Vector3(0, 2.46, 0.32);
