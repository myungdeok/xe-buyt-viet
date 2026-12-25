// Người chibi dễ thương (gộp thành 1 khối để vẽ nhanh): hành khách, người đi bộ, người lái xe máy
import * as THREE from 'three';
import { toon, Batch } from './gfx.js';

const G = {
  body: new THREE.CapsuleGeometry(0.26, 0.42, 3, 8),
  head: new THREE.SphereGeometry(0.27, 12, 8),
  hair: new THREE.SphereGeometry(0.285, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
  hat: new THREE.ConeGeometry(0.52, 0.3, 14),
  helmet: new THREE.SphereGeometry(0.31, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6),
  leg: new THREE.CapsuleGeometry(0.09, 0.32, 2, 6),
  arm: new THREE.CapsuleGeometry(0.075, 0.3, 2, 6),
  eye: new THREE.SphereGeometry(0.045, 6, 4),
  cheek: new THREE.SphereGeometry(0.05, 6, 4),
  bag: new THREE.BoxGeometry(0.28, 0.3, 0.14),
};
// bản ít chi tiết cho xe cộ và người đi đường
const GL = { ...G, body: new THREE.CylinderGeometry(0.2, 0.28, 0.9, 7), head: new THREE.SphereGeometry(0.27, 8, 6), hair: new THREE.SphereGeometry(0.285, 7, 3, 0, Math.PI * 2, 0, Math.PI * 0.55), hat: new THREE.ConeGeometry(0.52, 0.3, 8, 1), helmet: new THREE.SphereGeometry(0.31, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.6), leg: new THREE.BoxGeometry(0.17, 0.5, 0.17), arm: new THREE.BoxGeometry(0.14, 0.44, 0.14), eye: new THREE.BoxGeometry(0.07, 0.09, 0.04), cheek: null };
export const PERSON_MAT = toon('#ffffff', { vertexColors: true });

const SHIRTS = ['#ff6f61', '#4a9df0', '#ffd23f', '#3fbf9f', '#ff8ad0', '#ffffff', '#9a7aff', '#ff9a3d', '#2fa84f', '#e8452c', '#f5e6c8', '#6ad0ff'];
const PANTS = ['#2a3a5a', '#3a3a3a', '#5a4a3a', '#1e4a7a', '#7a5a3a', '#e8e0d0'];
const SKIN = ['#ffd9b8', '#f5c9a0', '#e8b088', '#d9a070'];
const HAIR = ['#1a1414', '#2a1e18', '#3a2a20', '#1a1414', '#6a4a30', '#c8c8c8'];
const HELM = ['#e8452c', '#1e6fd9', '#ffd23f', '#ffffff', '#2fa84f', '#ff8ad0'];

const pick = (r, a) => a[Math.floor(r() * a.length)];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
function put(b, geo, x, y, z, col, rx = 0, ry = 0, rz = 0, sc = 1) {
  _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sc, sc, sc);
  _m.compose(_p, _q, _s); b.addGeometry(geo, _m, col);
}

// pose: 'stand' | 'sit' | 'ride'
export function personGeometry(rand, opt = {}) {
  const H = opt.hd ? G : GL;
  const b = new Batch();
  const pose = opt.pose || 'stand';
  const shirt = pick(rand, SHIRTS), skin = pick(rand, SKIN), pant = pick(rand, PANTS);
  const by = pose === 'stand' ? 0 : -0.3;
  put(b, H.body, 0, 0.72 + by, 0, shirt);
  put(b, H.head, 0, 1.28 + by, 0, skin);
  put(b, H.hair, 0, 1.3 + by, -0.02, pick(rand, HAIR), -0.35);
  for (const s of [-1, 1]) { put(b, H.eye, s * 0.1, 1.3 + by, 0.245, '#1a1414'); if (H.cheek) put(b, H.cheek, s * 0.17, 1.22 + by, 0.22, '#ff9a9a'); }
  const hr = rand();
  if (opt.helmet || pose === 'ride') put(b, H.helmet, 0, 1.32 + by, 0, pick(rand, HELM), -0.25);
  else if (hr < 0.3) put(b, H.hat, 0, 1.62 + by, 0, '#f2dc9a');
  else if (hr < 0.4) put(b, H.helmet, 0, 1.33 + by, 0, pick(rand, HELM), -0.25);
  for (const s of [-1, 1]) {
    if (pose === 'stand') put(b, H.leg, s * 0.11, 0.24, 0, pant);
    else put(b, H.leg, s * 0.11, 0.38 + by + 0.05, 0.2, pant, Math.PI / 2);
    if (pose === 'ride') put(b, H.arm, s * 0.25, 0.95 + by, 0.25, shirt, Math.PI / 2.4);
    else put(b, H.arm, s * 0.33, 0.8 + by, 0, shirt, 0, 0, s * 0.15);
  }
  if (pose === 'stand' && rand() < 0.3) put(b, H.bag, 0, 0.8, -0.3, pick(rand, ['#8a5a3a', '#e8452c', '#2a2a2a']));
  return b.build();
}

export function makePerson(rand, opt = {}) {
  const m = new THREE.Mesh(personGeometry(rand, opt), PERSON_MAT);
  m.castShadow = true;
  const g = new THREE.Group(); g.add(m);
  g.userData = { inner: m, phase: rand() * 6.28 };
  g.scale.setScalar(opt.scale || (0.92 + rand() * 0.16));
  return g;
}

// đi lạch bạch kiểu chibi
export function animWalk(p, t, amount) {
  const u = p.userData, ph = t * 9 + u.phase;
  u.inner.position.y = Math.abs(Math.sin(ph)) * 0.09 * amount;
  u.inner.rotation.z = Math.sin(ph) * 0.12 * amount;
}
export function animIdle(p, t) {
  const u = p.userData;
  u.inner.position.y = 0;
  u.inner.rotation.z = Math.sin(t * 1.2 + u.phase) * 0.03;
  u.inner.rotation.y = Math.sin(t * 0.4 + u.phase) * 0.5;
}
// nhảy vui khi xe tới
export function animHop(p, t) {
  const u = p.userData;
  u.inner.position.y = Math.abs(Math.sin(t * 7 + u.phase)) * 0.25;
  u.inner.rotation.y = 0;
}
