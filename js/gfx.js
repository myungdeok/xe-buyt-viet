// Công cụ đồ họa: vật liệu hoạt hình (toon), gộp hình khối, chữ trên canvas
import * as THREE from 'three';

// Bảng đổ bóng 3 nấc cho phong cách hoạt hình
let _grad;
export function gradientMap() {
  if (_grad) return _grad;
  const d = new Uint8Array([135, 135, 135, 255, 205, 205, 205, 255, 255, 255, 255, 255]);
  _grad = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat);
  _grad.minFilter = _grad.magFilter = THREE.NearestFilter;
  _grad.needsUpdate = true;
  return _grad;
}

export function toon(color, opts = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), ...opts });
}

export const FONT = '"Baloo 2", "Nunito", system-ui, sans-serif';

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();

// Gộp nhiều hình khối thành một mesh (vẽ nhanh trên điện thoại)
export class Batch {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; this.idx = []; this.count = 0; }
  addGeometry(geo, matrix, color, uvRect) {
    const g = geo.index ? geo : geo; // giữ index nếu có
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    _nm.getNormalMatrix(matrix);
    _c.set(color);
    const base = this.count;
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      this.pos.push(_v.x, _v.y, _v.z);
      if (n) { _n.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize(); this.nor.push(_n.x, _n.y, _n.z); }
      else this.nor.push(0, 1, 0);
      this.col.push(_c.r, _c.g, _c.b);
      if (uv) {
        let u = uv.getX(i), w = uv.getY(i);
        if (uvRect) { u = uvRect[0] + u * uvRect[2]; w = uvRect[1] + w * uvRect[3]; }
        this.uv.push(u, w);
      } else this.uv.push(0, 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    this.count += p.count;
  }
  // hộp: tâm (x,y,z) - y là đáy
  box(x, y, z, w, h, d, color, ry = 0, rx = 0, rz = 0) {
    _e.set(rx, ry, rz); _q.setFromEuler(_e);
    _m.compose(_v.set(x, y + h / 2, z), _q, _s.set(w, h, d));
    this.addGeometry(UNIT_BOX, _m, color);
  }
  geo(geo, x, y, z, sx, sy, sz, color, ry = 0, rx = 0, rz = 0, uvRect) {
    _e.set(rx, ry, rz); _q.setFromEuler(_e);
    _m.compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz));
    this.addGeometry(geo, _m, color, uvRect);
  }
  // tứ giác tự do: 4 điểm ngược chiều kim đồng hồ nhìn từ phía mặt trước
  quad(p, nx, ny, nz, color, uv) {
    _c.set(color); const b = this.count;
    for (let i = 0; i < 4; i++) { this.pos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); this.nor.push(nx, ny, nz); this.col.push(_c.r, _c.g, _c.b); }
    const [u, v, w, h] = uv; this.uv.push(u, v, u + w, v, u + w, v + h, u, v + h);
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3); this.count += 4;
  }
  // chép nguyên một hình đã có màu sẵn (người, xe máy...)
  raw(g, x, y, z, ry = 0, sc = 1, uv = [0, 0]) {
    const p = g.attributes.position.array, n = g.attributes.normal.array, c = g.attributes.color.array, k = p.length / 3, b = this.count, cs = Math.cos(ry), sn = Math.sin(ry);
    for (let i = 0; i < k; i++) {
      const a = p[i * 3] * sc, d = p[i * 3 + 2] * sc, e = n[i * 3], f = n[i * 3 + 2];
      this.pos.push(x + a * cs + d * sn, y + p[i * 3 + 1] * sc, z - a * sn + d * cs); this.nor.push(e * cs + f * sn, n[i * 3 + 1], -e * sn + f * cs);
      this.col.push(c[i * 3], c[i * 3 + 1], c[i * 3 + 2]); this.uv.push(uv[0], uv[1]);
    }
    const ix = g.index.array; for (let i = 0; i < ix.length; i++) this.idx.push(b + ix[i]);
    this.count += k;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.count > 65000 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }
  mesh(material, shadow = true) {
    const m = new THREE.Mesh(this.build(), material);
    m.castShadow = shadow; m.receiveShadow = true;
    m.matrixAutoUpdate = false; m.updateMatrix();
    return m;
  }
}

export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
export const UNIT_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
export const UNIT_CYL6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);
export const UNIT_CONE = new THREE.ConeGeometry(0.5, 1, 8);
export const UNIT_CONE4 = new THREE.ConeGeometry(0.5, 1, 4);
export const UNIT_SPH = new THREE.IcosahedronGeometry(0.5, 1);
export const UNIT_SPH0 = new THREE.IcosahedronGeometry(0.5, 0);
export const UNIT_SPH2 = new THREE.SphereGeometry(0.5, 8, 6);
export const UNIT_PLANE = new THREE.PlaneGeometry(1, 1);
// Mái nhà hình lăng trụ (2 mái dốc)
export const PRISM = (() => {
  const s = new THREE.Shape();
  s.moveTo(-0.5, 0); s.lineTo(0.5, 0); s.lineTo(0, 1); s.lineTo(-0.5, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  g.translate(0, 0, -0.5);
  return g.index ? g.toNonIndexed() : g;
})();
PRISM.computeVertexNormals();

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

export function canvasTex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export function fitText(ctx, text, maxW, size, weight = 800) {
  let s = size;
  ctx.font = `${weight} ${s}px ${FONT}`;
  while (ctx.measureText(text).width > maxW && s > 8) { s -= 2; ctx.font = `${weight} ${s}px ${FONT}`; }
  return s;
}

export function shade(hex, amt) {
  _c.set(hex);
  const hsl = {}; _c.getHSL(hsl);
  _c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)));
  return '#' + _c.getHexString();
}

// Nhiễu mượt đơn giản (value noise) cho đồi núi
export function makeNoise(seed) {
  const perm = new Uint8Array(512);
  let s = seed * 9301 + 49297;
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) { s = (s * 9301 + 49297) % 233280; const j = Math.floor(s / 233280 * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
  const val = (x, y) => perm[(perm[x & 255] + y) & 255] / 255;
  const sm = t => t * t * (3 - 2 * t);
  const n2 = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const a = val(xi, yi), b = val(xi + 1, yi), c = val(xi, yi + 1), d = val(xi + 1, yi + 1);
    const u = sm(xf), v = sm(yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return (x, y) => n2(x, y) * 0.6 + n2(x * 2.1 + 17, y * 2.1 + 9) * 0.3 + n2(x * 4.3 + 3, y * 4.3 + 31) * 0.1;
}
