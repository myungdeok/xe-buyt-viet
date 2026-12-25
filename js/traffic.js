// Giao thông: xe máy, ô tô, taxi, xe tải nhỏ, người đi bộ
import * as THREE from 'three';
import { Batch, toon, UNIT_BOX, UNIT_CYL, UNIT_SPH, UNIT_SPH2 } from './gfx.js';
import { personGeometry, PERSON_MAT, makePerson, animWalk } from './people.js';
import { ROAD_HALF, SIDEWALK } from './world.js';
import { rng } from './data.js';

const VMAT = toon('#ffffff', { vertexColors: true });
const CAR_COLS = ['#ff6f61', '#4a9df0', '#ffd23f', '#ffffff', '#3fbf9f', '#ff8ad0', '#9a9aa8', '#2a2a30', '#e8452c', '#7b5cd6'];
const MOTO_COLS = ['#e8452c', '#1e6fd9', '#ffffff', '#2a2a30', '#ff8ad0', '#3fbf9f', '#ffd23f', '#ff9a3d'];
const wheel = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);

function motoGeo(r, night) {
  const b = new Batch();
  const c = MOTO_COLS[Math.floor(r() * MOTO_COLS.length)];
  b.geo(wheel, 0, 0.3, 0.62, 0.12, 0.6, 0.6, '#1e1e22', 0, 0, Math.PI / 2);
  b.geo(wheel, 0, 0.3, -0.6, 0.14, 0.6, 0.6, '#1e1e22', 0, 0, Math.PI / 2);
  b.box(0, 0.35, -0.15, 0.42, 0.5, 1.1, c);           // thân
  b.box(0, 0.85, -0.25, 0.4, 0.14, 0.75, '#2a2a2a');  // yên
  b.box(0, 0.35, 0.5, 0.34, 0.85, 0.22, c, 0, -0.25); // yếm trước
  b.box(0, 1.15, 0.55, 0.65, 0.07, 0.07, '#3a3a3a');  // tay lái
  b.geo(UNIT_SPH2, 0, 1.0, 0.67, 0.2, 0.16, 0.08, night ? '#fff4c0' : '#e8e8d8');
  b.box(0, 0.6, -0.78, 0.18, 0.1, 0.05, '#ff3030');
  return b.build();
}
function carGeo(r, type) {
  const b = new Batch();
  const c = type === 'taxi' ? ['#ffffff', '#ffd23f', '#3fbf9f'][Math.floor(r() * 3)] : type === 'truck' ? '#4a9df0' : CAR_COLS[Math.floor(r() * CAR_COLS.length)];
  if (type === 'truck') {
    b.box(0, 0.35, 1.35, 1.9, 1.7, 1.5, c);
    b.box(0, 1.3, 1.95, 1.7, 0.6, 0.05, '#3a4a5a');
    b.box(0, 0.5, -0.8, 2.0, 2.0, 3.0, ['#f4f4f4', '#ffcf3f', '#ff8a3d'][Math.floor(r() * 3)]);
    for (const z of [1.3, -1.4]) for (const s of [-1, 1]) b.geo(wheel, s * 0.85, 0.38, z, 0.3, 0.76, 0.76, '#1e1e22', 0, 0, Math.PI / 2);
  } else {
    b.box(0, 0.3, 0, 1.75, 0.7, 4.0, c);
    b.geo(UNIT_SPH, 0, 1.05, -0.2, 1.6, 0.9, 2.3, c);
    b.box(0, 0.95, -0.2, 1.62, 0.45, 2.1, '#2a3a4a');
    b.box(0, 0.2, 2.0, 1.8, 0.3, 0.12, '#3a3a3a'); b.box(0, 0.2, -2.0, 1.8, 0.3, 0.12, '#3a3a3a');
    for (const z of [1.25, -1.3]) for (const s of [-1, 1]) b.geo(wheel, s * 0.82, 0.34, z, 0.24, 0.68, 0.68, '#1e1e22', 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) { b.geo(UNIT_SPH2, s * 0.6, 0.72, 2.0, 0.36, 0.2, 0.06, '#fff8e0'); b.box(s * 0.65, 0.62, -2.03, 0.32, 0.16, 0.04, '#ff2a2a'); }
    if (type === 'taxi') { b.box(0, 1.5, -0.2, 0.7, 0.25, 0.3, '#ffd23f'); }
  }
  return b.build();
}

export class Traffic {
  constructor(world, scene, quality) {
    this.w = world; this.scene = scene;
    const map = world.map, P = world.path, L = P.len;
    const r = rng(map.shape.seed * 31 + 7);
    this.agents = [];
    this.group = new THREE.Group(); scene.add(this.group);
    const scale = quality === 'low' ? 0.55 : quality === 'mid' ? 0.8 : 1;
    const nm = Math.round(map.traffic.moto * scale), nc = Math.round(map.traffic.car * scale);
    const total = nm + nc;
    for (let k = 0; k < total; k++) {
      const isMoto = k < nm;
      const type = isMoto ? 'moto' : (r() < 0.25 ? 'taxi' : r() < 0.2 ? 'truck' : 'car');
      const g = new THREE.Group();
      const mesh = new THREE.Mesh(isMoto ? motoGeo(r, map.night) : carGeo(r, type), VMAT);
      mesh.castShadow = true; g.add(mesh);
      if (isMoto) {
        const rider = new THREE.Mesh(personGeometry(r, { pose: 'ride', helmet: true }), PERSON_MAT);
        rider.position.set(0, 0.42, -0.28); rider.castShadow = true; g.add(rider);
        if (r() < 0.3) { const p2 = new THREE.Mesh(personGeometry(r, { pose: 'ride', helmet: true }), PERSON_MAT); p2.position.set(0, 0.45, -0.75); p2.scale.setScalar(0.9); g.add(p2); }
      }
      if (map.night && !isMoto) {
        // ánh đèn pha
        const beam = new THREE.Mesh(new THREE.PlaneGeometry(3, 8), BEAM); beam.rotation.x = Math.PI / 2; beam.position.set(0, 0.06, 6); g.add(beam);
      }
      this.group.add(g);
      const dir = k % 2 ? 1 : -1;
      const lat = isMoto ? 2.3 + r() * 1.3 : 1.9;
      const a = {
        g, type, dir, lat, baseLat: lat,
        s: (k / total) * L + r() * 8,
        v: 6, vT: (isMoto ? 8 + r() * 4.5 : 9 + r() * 4.5) * (map.speedLimit / 40),
        r: isMoto ? 0.55 : type === 'truck' ? 1.4 : 1.15, len: isMoto ? 1.6 : type === 'truck' ? 4.6 : 4.1,
        x: 0, z: 0, stun: 0, spin: 0, wob: r() * 6, honk: 0,
      };
      a.bump = (dx, dz, sp) => { a.stun = 2.2; a.v = 0; a.spin += (r() - 0.5) * Math.min(sp, 6) * 0.15; a.lat += (dx * -P.tz[0] + dz * P.tx[0]) * 0; };
      this.agents.push(a);
    }
    // người đi bộ
    this.peds = [];
    const np = quality === 'low' ? 10 : 22;
    for (let k = 0; k < np; k++) {
      const p = makePerson(r);
      this.group.add(p);
      this.peds.push({ p, s: r() * L, dir: r() < 0.5 ? 1 : -1, side: r() < 0.5 ? 1 : -1, off: ROAD_HALF + 1.6 + r() * (SIDEWALK - 1.8), v: 0.9 + r() * 0.6 });
    }
    this.tmp = {};
  }
  update(dt, t, player, events) {
    const P = this.w.path, L = P.len, N = P.n;
    // vị trí người chơi trên tuyến
    const pn = this.w.nearest(player.x, player.z, this.tmp, 2);
    const ps = pn.s, plat = pn.lat;
    const byDir = { 1: [], '-1': [] };
    for (const a of this.agents) byDir[a.dir].push(a);
    for (const d of [1, -1]) byDir[d].sort((p, q) => p.s - q.s);
    for (const a of this.agents) {
      // tìm xe phía trước cùng chiều cùng làn
      let gap = 1e9;
      const list = byDir[a.dir];
      for (const b of list) {
        if (b === a) continue;
        let ds = (b.s - a.s) * a.dir; ds = ((ds % L) + L) % L;
        if (ds > 40) continue;
        if (Math.abs(b.lat - a.lat) < (a.type === 'moto' && b.type === 'moto' ? 0.9 : 1.7)) gap = Math.min(gap, ds - (a.len + b.len) / 2);
      }
      // người chơi
      {
        let ds = (ps - a.s) * a.dir; ds = ((ds % L) + L) % L;
        const myLat = plat * a.dir;
        if (ds < 45 && Math.abs(myLat - a.lat) < 2.6) gap = Math.min(gap, ds - player.m.o.L / 2 - a.len / 2 - 0.5);
        // xe máy lách khi bị chặn
        if (a.type === 'moto' && ds < 18 && Math.abs(myLat - a.lat) < 2.4) {
          a.lat += (myLat > a.lat ? -1 : 1) * dt * 1.5;
          a.lat = Math.max(0.6, Math.min(ROAD_HALF - 0.4, a.lat));
          if (gap < 3 && a.honk <= 0) { a.honk = 6 + Math.random() * 6; events && events.honk && events.honk(a); }
        }
      }
      a.honk -= dt;
      if (Math.abs(a.lat - a.baseLat) > 0.01 && gap > 15) a.lat += (a.baseLat - a.lat) * dt * 0.4;
      let vT = a.vT;
      if (gap < 25) vT = Math.min(vT, Math.max(0, (gap - 2.5) * 0.6));
      if (a.stun > 0) { a.stun -= dt; vT = 0; }
      a.v += Math.max(-8 * dt, Math.min(2.5 * dt, vT - a.v));
      if (a.v < 0) a.v = 0;
      a.s = ((a.s + a.v * dt * a.dir) % L + L) % L;
      // đặt vị trí
      const f = a.s / L * N, i = Math.floor(f) % N, j = (i + 1) % N, u = f - Math.floor(f);
      const x = P.x[i] + (P.x[j] - P.x[i]) * u, z = P.z[i] + (P.z[j] - P.z[i]) * u, y = P.y[i] + (P.y[j] - P.y[i]) * u;
      const tx = P.tx[i], tz = P.tz[i];
      const lat = a.lat * a.dir;
      a.x = x - tz * lat; a.z = z + tx * lat;
      a.g.position.set(a.x, y, a.z);
      a.spin *= Math.pow(0.3, dt);
      a.g.rotation.y = Math.atan2(tx * a.dir, tz * a.dir) + a.spin;
      if (a.type === 'moto') a.g.rotation.z = Math.sin(t * 2 + a.wob) * 0.04;
    }
    // người đi bộ
    for (const q of this.peds) {
      q.s = ((q.s + q.v * dt * q.dir) % L + L) % L;
      const i = Math.floor(q.s / L * N) % N;
      const off = q.off * q.side;
      const x = P.x[i] - P.tz[i] * off, z = P.z[i] + P.tx[i] * off;
      // né xe buýt
      const dx = x - player.x, dz = z - player.z;
      let ox = 0, oz = 0;
      const d = Math.hypot(dx, dz);
      if (d < 7) { ox = dx / d * (7 - d) * 0.5; oz = dz / d * (7 - d) * 0.5; }
      q.p.position.set(x + ox, P.y[i] + 0.16, z + oz);
      q.p.rotation.y = Math.atan2(P.tx[i] * q.dir, P.tz[i] * q.dir);
      animWalk(q.p, t, 1);
    }
  }
}
const BEAM = (() => {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 128, 0, 0); g.addColorStop(0, 'rgba(255,240,200,.9)'); g.addColorStop(1, 'rgba(255,240,200,0)');
  x.fillStyle = g; x.beginPath(); x.moveTo(24, 128); x.lineTo(40, 128); x.lineTo(64, 0); x.lineTo(0, 0); x.fill();
  const t = new THREE.CanvasTexture(c);
  return new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5, side: THREE.DoubleSide });
})();
