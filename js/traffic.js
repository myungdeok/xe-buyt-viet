// Giao thông chạy trên mạng đường thật: xe máy, ô tô, taxi, xe tải, xích lô, người đi bộ
import * as THREE from 'three';
import { Batch, toon, UNIT_SPH, UNIT_SPH2 } from './gfx.js';
import { personGeometry } from './people.js';
import { rng } from './data.js';

const MAT = toon('#ffffff', { vertexColors: true });
const wheel = new THREE.CylinderGeometry(0.5, 0.5, 1, 9);
const CARS = ['#ff6f61', '#4a9df0', '#ffffff', '#c9ccd2', '#2a2a30', '#e8452c'], MOTOS = ['#e8452c', '#1e6fd9', '#ffffff', '#2a2a30', '#ff8ad0', '#3fbf9f', '#ffd23f'];

function moto(r, two) {
  const b = new Batch(), c = MOTOS[(r() * MOTOS.length) | 0];
  for (const z of [0.62, -0.6]) b.geo(wheel, 0, 0.3, z, 0.6, 0.12, 0.6, '#1e1e22', 0, 0, Math.PI / 2);
  b.box(0, 0.35, -0.15, 0.36, 0.5, 1.1, c); b.box(0, 0.85, -0.25, 0.34, 0.14, 0.8, '#2a2a2a'); b.box(0, 0.35, 0.5, 0.32, 0.85, 0.2, c, 0, -0.25); b.box(0, 1.15, 0.55, 0.65, 0.07, 0.07, '#3a3a3a');
  b.geo(UNIT_SPH2, 0, 1.0, 0.67, 0.2, 0.16, 0.08, '#fff4c0'); b.box(0, 0.6, -0.78, 0.18, 0.1, 0.05, '#ff3030');
  b.raw(personGeometry(r, { pose: 'ride', helmet: true }), 0, 0.42, -0.28);
  if (two === 1) b.raw(personGeometry(r, { pose: 'ride', helmet: true }), 0, 0.45, -0.78, 0, 0.9);
  if (two === 2) { b.box(0, 0.95, -0.85, 0.7, 0.7, 0.6, ['#ee4d2d', '#00b14f', '#c8a070'][(r() * 3) | 0]); }  // thùng giao hàng
  return b.build();
}
function car(r, type) {
  const b = new Batch(), c = type === 'taxi' ? ['#ffffff', '#ffd23f', '#1fb89a'][(r() * 3) | 0] : CARS[(r() * CARS.length) | 0];
  if (type === 'truck') { b.box(0, 0.35, 1.35, 1.8, 1.7, 1.4, '#4a9df0'); b.box(0, 1.25, 2.05, 1.6, 0.6, 0.05, '#2f3d4a'); b.box(0, 0.5, -0.8, 1.9, 2, 2.9, ['#f4f4f4', '#ffcf3f'][(r() * 2) | 0]); for (const z of [1.3, -1.4]) for (const s of [-1, 1]) b.geo(wheel, s * 0.82, 0.38, z, 0.76, 0.3, 0.76, '#1e1e22', 0, 0, Math.PI / 2); return b.build(); }
  b.box(0, 0.32, 0, 1.72, 0.62, 3.9, c); b.geo(UNIT_SPH, 0, 0.98, -0.2, 1.62, 1.0, 2.5, c); b.box(0, 0.92, -0.2, 1.5, 0.42, 2.12, '#27343f');
  for (const z of [2, -2]) b.box(0, 0.22, z * 0.98, 1.74, 0.28, 0.12, '#3a3a3a');
  for (const z of [1.25, -1.3]) for (const s of [-1, 1]) b.geo(wheel, s * 0.8, 0.34, z, 0.68, 0.22, 0.68, '#1e1e22', 0, 0, Math.PI / 2);
  for (const s of [-1, 1]) { b.geo(UNIT_SPH2, s * 0.6, 0.72, 1.95, 0.36, 0.2, 0.08, '#fff8e0'); b.box(s * 0.65, 0.62, -1.97, 0.32, 0.16, 0.04, '#ff2a2a'); }
  if (type === 'taxi') b.box(0, 1.42, -0.2, 0.6, 0.2, 0.26, '#ffd23f');
  return b.build();
}
function cyclo(r) { // xích lô chở khách
  const b = new Batch(); for (const [x, z] of [[-0.5, 0.75], [0.5, 0.75], [0, -0.85]]) b.geo(wheel, x, 0.36, z, 0.72, 0.07, 0.72, '#222', 0, 0, Math.PI / 2);
  b.box(0, 0.42, 0.62, 0.95, 0.16, 0.85, '#c8302a'); b.box(0, 0.58, 0.18, 0.95, 0.7, 0.1, '#c8302a'); b.box(0, 1.65, 0.5, 1.05, 0.08, 1.1, '#e8452c'); for (const s of [-1, 1]) b.box(s * 0.48, 0.6, 0.15, 0.05, 1.1, 0.05, '#c9ccd0'); b.box(0, 0.5, -0.4, 0.08, 0.4, 0.9, '#c9ccd0');
  b.raw(personGeometry(r, { pose: 'sit' }), 0, 0.45, 0.5); b.raw(personGeometry(r, { pose: 'ride', helmet: false }), 0, 0.75, -0.62); return b.build();
}

export class Traffic {
  constructor(city, quality) {
    this.w = city; this.root = new THREE.Group(); const r = this.r = rng(20261225);
    const f = quality === 'high' ? 1 : quality === 'mid' ? 0.72 : 0.45; this.base = { moto: Math.round(105 * f), car: Math.round(26 * f), ped: Math.round(46 * f) };
    this.types = [];
    for (let i = 0; i < 7; i++) this.types.push({ k: 'moto', g: moto(r, i % 3), r: 0.5, len: 1.7 });
    for (let i = 0; i < 3; i++) this.types.push({ k: 'car', g: car(r, 'car'), r: 1.05, len: 4 });
    this.types.push({ k: 'car', g: car(r, 'taxi'), r: 1.05, len: 4 }, { k: 'car', g: car(r, 'taxi'), r: 1.05, len: 4 }, { k: 'car', g: car(r, 'truck'), r: 1.15, len: 4.6 }, { k: 'moto', g: cyclo(r), r: 0.7, len: 2.2, slow: 1 });
    for (const t of this.types) { t.n = Math.ceil((t.k === 'moto' ? this.base.moto : this.base.car) * 0.75) + 4; t.m = new THREE.InstancedMesh(t.g, MAT, t.n); t.m.frustumCulled = false; t.m.castShadow = quality === 'high'; t.m.count = 0; this.root.add(t.m); }
    this.pt = []; for (let i = 0; i < 9; i++) { const m = new THREE.InstancedMesh(personGeometry(r, { pose: 'stand' }), MAT, 16); m.frustumCulled = false; m.castShadow = quality === 'high'; m.count = 0; this.root.add(m); this.pt.push(m); }
    this.agents = []; this.peds = []; this.o = {}; this.near = {}; this.rush = 1;
  }
  setRush(f) { this.rush = f; }
  // chọn chỗ xuất hiện quanh xe, ngoài tầm mắt
  spot(px, pz, rmin, rmax, yaw) {
    const r = this.r;
    for (let i = 0; i < 14; i++) {
      const a = r() * 6.283, d = rmin + r() * (rmax - rmin), x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d, o = this.w.nearest(x, z, this.near);
      if (o.e && o.over < 6 && o.e.c < 5 && o.e.L > 8) return { e: o.e, s: o.s };
    }
    return null;
  }
  fill(px, pz, first) {
    const nm = Math.round(this.base.moto * Math.min(1.35, this.rush)), nc = Math.round(this.base.car * Math.min(1.3, this.rush)), r = this.r; let cm = 0, cc = 0;
    for (const a of this.agents) a.t.k === 'moto' ? cm++ : cc++;
    const add = (k) => {
      const q = this.spot(px, pz, first ? 14 : 110, 210); if (!q) return; const e = q.e; if (k === 'car' && e.h < 3) return;
      const c = this.types.filter(t => t.k === k), t = c[(r() * (c.length - (k === 'moto' ? 0.7 : 0))) | 0], dir = e.ow ? 1 : r() < 0.5 ? 1 : -1;
      if (this.agents.filter(a => a.t === t).length >= t.n) return;
      const a = { t, e, dir, s: dir > 0 ? q.s : e.L - q.s, v: 4, u: r(), r: t.r, len: t.len, stun: 0, honk: 0, x: 0, z: 0, ox: 0, oz: 0, yaw: 0, vf: (t.slow ? 0.35 : 0.72 + r() * 0.4), wob: r() * 6, spin: 0 };
      this.lane(a); a.next = this.pick(a); this.w.at(e, a.s, dir, a.lat, this.o); a.x = this.o.x; a.z = this.o.z; a.yaw = Math.atan2(this.o.tx, this.o.tz);
      if (this.agents.some(b => Math.hypot(b.x - a.x, b.z - a.z) < 4)) return;
      a.bump = () => { a.stun = 1.8; a.v = 0; a.spin = (r() - 0.5) * 0.7; }; this.agents.push(a);
    };
    for (let i = 0; i < (first ? 400 : 3) && cm < nm; i++) { const n = this.agents.length; add('moto'); if (this.agents.length > n) cm++; }
    for (let i = 0; i < (first ? 160 : 2) && cc < nc; i++) { const n = this.agents.length; add('car'); if (this.agents.length > n) cc++; }
    while (this.peds.length < this.base.ped) { const q = this.spot(px, pz, first ? 8 : 60, 130); if (!q) break; const e = q.e; this.peds.push({ e, s: q.s, dir: r() < 0.5 ? 1 : -1, sd: r() < 0.5 ? 1 : -1, off: r(), v: 0.8 + r() * 0.7, m: this.peds.length % 9, ph: r() * 6 }); if (!first) break; }
  }
  lane(a) { const e = a.e, h = e.h - a.r - 0.15; if (a.t.k === 'moto') { const w1 = e.ow && !e.bus, lo = w1 ? -h : Math.min(0.75, h); a.lat0 = w1 ? lo + (h - lo) * (0.25 + 0.75 * a.u) : lo + (h - lo) * a.u; } else { const n = e.ow ? Math.max(1, Math.floor(e.h / 1.6)) : 1; a.lat0 = e.ow && !e.bus ? (n === 1 ? 0 : -e.h + e.h * 2 * (Math.floor(a.u * n) + 0.5) / n) : Math.max(1.05, Math.min(h, e.h * 0.42)); } if (a.lat === undefined) a.lat = a.lat0; }
  pick(a) { const nd = this.w.nodes[a.dir > 0 ? a.e.b : a.e.a]; let c = nd.out.filter(q => q[0] !== a.e && (a.t.k === 'moto' || q[0].h >= 2.95)); if (!c.length) return null; let W = 0; const w = c.map(q => { const v = [5, 4, 3, 1.4, 0.4, 0, 0][q[0].c] + (q[0].name === a.e.name ? 3 : 0); W += v; return v; }); let k = this.r() * W; for (let i = 0; i < c.length; i++) if ((k -= w[i]) <= 0) return c[i]; return c[0]; }
  update(dt, t, P, ev) {
    const W = this.w, o = this.o, px = P.x, pz = P.z, fx = Math.sin(P.yaw), fz = Math.cos(P.yaw), half = P.m.o.L / 2;
    if ((this.ft = (this.ft || 0) - dt) < 0) { this.ft = 0.12; this.fill(px, pz); }
    // lưới tìm xe gần
    const G = new Map(); for (const a of this.agents) { const k = Math.floor(a.x / 10) * 4099 + Math.floor(a.z / 10); let l = G.get(k); if (!l) G.set(k, l = []); l.push(a); }
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i], e = a.e, dx = a.x - px, dz = a.z - pz;
      if (dx * dx + dz * dz > 235 * 235) { this.agents.splice(i, 1); continue; }
      const ax = Math.sin(a.yaw), az = Math.cos(a.yaw); let gap = 99;
      const ca = Math.floor(a.x / 10), cb = Math.floor(a.z / 10);
      for (let q = -1; q <= 1; q++) for (let w = -1; w <= 1; w++) { const l = G.get((ca + q) * 4099 + cb + w); if (l) for (const b of l) { if (b === a) continue; const ex = b.x - a.x, ez = b.z - a.z, f = ex * ax + ez * az; if (f <= 0 || f > 13) continue; const s = Math.abs(ex * -az + ez * ax), same = Math.sin(b.yaw) * ax + Math.cos(b.yaw) * az; if (s < (a.r + b.r) * (same > 0.4 ? 0.95 : 0.7) && (same > -0.2 || a.u > b.u)) gap = Math.min(gap, f - (a.len + b.len) / 2 - (b.t.k === 'moto' ? 0.4 : 0.9)); } }
      { // tránh xe buýt của người chơi
        const ex = px - a.x, ez = pz - a.z; if (ex * ex + ez * ez < 900) {
          for (let c = -half; c <= half + 0.1; c += half / 2) { const qx = ex + fx * c, qz = ez + fz * c, f = qx * ax + qz * az, s = qx * -az + qz * ax; if (f > 0 && f < 14 && Math.abs(s) < a.r + 1.45) { gap = Math.min(gap, f - a.len / 2 - 1.9); if (a.t.k === 'moto' && f < 11) a.lat += (s > 0 ? -1 : 1) * dt * 0.9; } }
          if (gap < 2 && a.honk <= 0 && Math.abs(P.v) < 1) { a.honk = 7 + this.r() * 9; ev && ev.honk && ev.honk(a); }
        }
      }
      a.honk -= dt;
      const A = e.sig[a.dir > 0 ? 0 : 1], left = e.L - a.s; let vT = e.lim / 3.6 * a.vf;
      if (A && e.L > A.stop + 4) { const st = W.light(A), g = left - A.stop - a.len / 2; if (st > 0 && g > -1.2 && !(st === 1 && g < a.v * 0.9)) gap = Math.min(gap, g + 0.4); }
      if (left < 14 && a.next && !A) vT = Math.min(vT, 4.5 + left * 0.25);
      if (left < 9 && A) vT = Math.min(vT, 6.5);
      if (gap < 22) vT = Math.min(vT, Math.max(0, (gap - 0.6) * 0.75));
      // gỡ kẹt: chờ quá lâu mà không phải đèn đỏ thì lách qua, xa tầm nhìn thì biến mất
      if (a.v < 0.15 && !(A && left < 45 && W.light(A) > 0)) a.wait = (a.wait || 0) + dt; else a.wait = Math.max(0, (a.wait || 0) - dt * 2);
      if (a.wait > 3) a.go = 2.5; // chờ lâu: lách dần qua chỗ kẹt
      if (a.go > 0) { a.go -= dt; vT = Math.max(vT, 2.2); }
      if (a.wait > 2.5 && (dx * dx + dz * dz > 1600 || (dx * fx + dz * fz < -25))) { this.agents.splice(i, 1); continue; }
      if (a.stun > 0) { a.stun -= dt; vT = 0; }
      a.v += Math.max(-9 * dt, Math.min(2.6 * dt, vT - a.v)); if (a.v < 0.03) a.v = 0;
      a.s += a.v * dt; a.lat += (a.lat0 - a.lat) * dt * (a.v > 0.5 ? 0.6 : 0.1); const mx = e.h - a.r * 0.8, mn = e.ow && !e.bus ? -mx : Math.min(0.5, mx); a.lat = Math.max(mn, Math.min(mx, a.lat));
      if (a.s >= e.L) { if (!a.next) { this.agents.splice(i, 1); continue; } a.s -= e.L; a.e = a.next[0]; a.dir = a.next[1]; const old = a.lat; this.lane(a); a.lat = old * 0.3 + a.lat0 * 0.7; a.next = this.pick(a); }
      W.at(a.e, a.s, a.dir, a.lat, o); a.ox = Math.max(-4, Math.min(4, a.ox)) * Math.pow(0.45, dt); a.oz = Math.max(-4, Math.min(4, a.oz)) * Math.pow(0.45, dt); o.x += a.ox; o.z += a.oz;
      // đi mượt qua ngã rẽ
      const k = Math.min(1, dt * 7), dxx = o.x - a.x, dzz = o.z - a.z, d = Math.hypot(dxx, dzz); if (d > 14) { a.x = o.x; a.z = o.z; } else { a.x += dxx * k; a.z += dzz * k; }
      const ty = Math.atan2(o.tx + dxx * 0.3, o.tz + dzz * 0.3); let dy = Math.atan2(Math.sin(ty - a.yaw), Math.cos(ty - a.yaw)); a.yaw += dy * Math.min(1, dt * 6); a.roll = Math.max(-0.35, Math.min(0.35, -dy * 0.7)); a.spin *= Math.pow(0.3, dt);
    }
    // vẽ gộp
    for (const y of this.types) y.i = 0; const m = M4, q = Q, eu = E, v = V, s1 = S1;
    for (const a of this.agents) { const y = a.t; if (y.i >= y.n) continue; eu.set(0, a.yaw + a.spin, y.k === 'moto' ? a.roll + Math.sin(t * 2 + a.wob) * 0.03 * (a.v > 1 ? 1 : 0) : 0, 'YXZ'); q.setFromEuler(eu); m.compose(v.set(a.x, 0, a.z), q, s1); y.m.setMatrixAt(y.i++, m); }
    for (const y of this.types) { y.m.count = y.i; y.m.instanceMatrix.needsUpdate = true; }
    const pc = this.pc || (this.pc = new Array(9)); pc.fill(0);
    for (let i = this.peds.length - 1; i >= 0; i--) {
      const p = this.peds[i], e = p.e; p.s += p.v * dt * p.dir;
      if (p.s < 0 || p.s > e.L) { const nd = W.nodes[p.s < 0 ? e.a : e.b], c = nd.e.filter(x => x !== e && x.c !== 5); if (!c.length) p.dir *= -1; else { const n = c[(this.r() * c.length) | 0]; p.e = n; const st = n.a === (p.s < 0 ? e.a : e.b); p.s = st ? 0.1 : n.L - 0.1; p.dir = st ? 1 : -1; } p.s = Math.max(0, Math.min(p.e.L, p.s)); }
      W.at(p.e, p.s, 1, p.sd * (p.e.h + 0.35 + Math.max(0.15, Math.min(p.e.sw, 2.6) - 0.6) * p.off), o); let x = o.x, z = o.z; const ex = x - px, ez = z - pz, f = ex * fx + ez * fz, l = ex * -fz + ez * fx, d2 = ex * ex + ez * ez;
      if (d2 > 150 * 150) { this.peds.splice(i, 1); continue; }
      if (Math.abs(f) < half + 1 && Math.abs(l) < 2.1) { const sh = (l >= 0 ? 2.1 : -2.1) - l; x += -fz * sh; z += fx * sh; }
      p.x = p.x === undefined ? x : p.x + (x - p.x) * Math.min(1, dt * 5); p.z = p.z === undefined ? z : p.z + (z - p.z) * Math.min(1, dt * 5);
      const ph = t * 9 + p.ph; eu.set(0, Math.atan2(o.tx * p.dir, o.tz * p.dir), Math.sin(ph) * 0.1, 'YXZ'); q.setFromEuler(eu); m.compose(v.set(p.x, 0.15 + Math.abs(Math.sin(ph)) * 0.08, p.z), q, s1); const g = this.pt[p.m]; if (pc[p.m] < 16) g.setMatrixAt(pc[p.m]++, m);
    }
    this.pt.forEach((g, i) => { g.count = pc[i]; g.instanceMatrix.needsUpdate = true; });
  }
  clearNear(x, z, r) { this.agents = this.agents.filter(a => Math.hypot(a.x - x, a.z - z) > r); }
  reset() { this.agents.length = 0; this.peds.length = 0; }
}
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1);
