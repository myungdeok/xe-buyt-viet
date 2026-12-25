// Hà Nội dựng từ bản đồ thật (dữ liệu © OpenStreetMap contributors, giấy phép ODbL)
import * as THREE from 'three';
import { Batch, toon, canvas, canvasTex, roundRect, fitText, shade, FONT,
  UNIT_BOX, UNIT_CYL, UNIT_CYL6, UNIT_CONE, UNIT_CONE4, UNIT_SPH, UNIT_SPH0, UNIT_SPH2, UNIT_PLANE, PRISM } from './gfx.js';
import { buildAtlas } from './atlas.js';
import { personGeometry } from './people.js';
import { rng } from './data.js';

const CH = 100;               // ô dựng nhà (mét)
const KERB = 0.15;            // độ cao vỉa hè
const LIMIT = [50, 45, 40, 30, 20, 30, 20];
export const SIGNS = ['PHỞ BÒ', 'BÚN CHẢ', 'CÀ PHÊ TRỨNG', 'BÁNH MÌ', 'TẠP HÓA', 'TRÀ ĐÁ', 'BIA HƠI', 'TƠ LỤA', 'VÀNG BẠC', 'ĐÈN LỒNG', 'GIÀY DÉP', 'THUỐC BẮC', 'Ô MAI', 'MAY ĐO', 'KHÁCH SẠN', 'HIỆU SÁCH', 'CHÈ', 'XÔI', 'NEM RÁN', 'PHỞ GÀ', 'BÁNH CUỐN', 'BÚN ĐẬU', 'ĐỒ THỜ', 'QUÀ TẶNG', 'SỬA XE', 'HOA TƯƠI', 'QUẦN ÁO', 'BÚN BÒ', 'CƠM RANG', 'KEM', 'TRANH', 'BÚN RIÊU'];
const PAL = ['#f6d77a', '#f2b47e', '#9fd3c7', '#f7a8a8', '#c9d6e4', '#f4e1c1', '#a8c8f0'];

// bộ giờ trong ngày
export const TIMES = {
  sang: { id: 'sang', name: 'Sáng sớm', clock: 390, rush: 1.15, sky: ['#7cc0ee', '#ffe7c4', '#fff4d0'], sunDir: [0.75, 0.42, 0.25], sun: ['#ffe6bf', 2.3], hemi: ['#d8ecff', '#b5a184', 1.68], fog: '#efe2cf', night: 0 },
  trua: { id: 'trua', name: 'Buổi trưa', clock: 690, rush: 0.8, sky: ['#3f9fe8', '#d6eefc', '#ffffff'], sunDir: [0.2, 0.9, 0.35], sun: ['#fff6e6', 2.6], hemi: ['#dcf0ff', '#b8ab92', 1.75], fog: '#dbe9f0', night: 0 },
  chieu: { id: 'chieu', name: 'Giờ tan tầm', clock: 1050, rush: 1.6, sky: ['#5a86c8', '#ffb27a', '#ffdf9a'], sunDir: [-0.8, 0.3, 0.2], sun: ['#ffc487', 2.1], hemi: ['#c9cff0', '#a08468', 1.54], fog: '#eec3a0', night: 0.25 },
  toi: { id: 'toi', name: 'Phố đêm', clock: 1200, rush: 1.0, sky: ['#0b1030', '#3b3158', '#c8d4ff'], sunDir: [-0.4, 0.7, -0.4], sun: ['#93a5e2', 0.55], hemi: ['#6a78c8', '#4a3a40', 1.40], fog: '#2e2746', night: 1 },
};

const dec = (a) => { const o = new Float32Array(a.length); let x = a[0], z = a[1]; o[0] = x / 10; o[1] = z / 10; for (let i = 2; i < a.length; i += 2) { x += a[i]; z += a[i + 1]; o[i] = x / 10; o[i + 1] = z / 10; } return o; };
const hash = (a, b = 0) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

let DATA = null;
export async function loadCityData() {
  if (!DATA) { const r = await fetch('data/hanoi.json'); if (!r.ok) throw new Error('Không tải được bản đồ (' + r.status + ')'); DATA = await r.json(); }
  return DATA;
}

export class City {
  constructor(D, quality) {
    this.D = D; this.q = quality; this.root = new THREE.Group();
    this.R = quality === 'high' ? 300 : quality === 'mid' ? 230 : 170;
    this.worldBox = { gx0: D.box[0], gx1: D.box[2], gz0: D.box[1], gz1: D.box[3] };
    this.names = D.names; this.animated = [];
    this.rand = rng(77);
    this.parseRoads(); this.parseSignals(); this.parseBuildings();
    this.atlas = buildAtlas({ buildings: { kind: 'tube', palette: PAL }, signs: SIGNS, night: true }, rng(5));
    this.mat = toon('#ffffff', { map: this.atlas.tex, vertexColors: true, side: THREE.FrontSide });
    this.mat.emissiveMap = this.atlas.emis; this.mat.emissive = new THREE.Color('#ffffff'); this.mat.emissiveIntensity = 0;
    this.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    this.poolMat = new THREE.MeshBasicMaterial({ map: poolTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: '#ffcf8a', opacity: 0.5 });
    this.buildGround(); this.buildMarkings(); this.buildWater(); this.buildNameSigns(); this.placeProps();
    this.buildSignals(); this.buildLandmarks(); this.buildSky();
    this.chunks = new Map(); this.queue = [];
    this.setTime(TIMES.sang, false);
  }

  // ===== Đường sá =====
  parseRoads() {
    const D = this.D;
    this.nodes = D.N.map(p => ({ x: p[0] / 10, z: p[1] / 10, e: [] }));
    this.edges = D.R.map((r, i) => {
      const p = dec(r[7]), n = p.length / 2, s = new Float32Array(n);
      for (let k = 1; k < n; k++) s[k] = s[k - 1] + Math.hypot(p[k * 2] - p[k * 2 - 2], p[k * 2 + 1] - p[k * 2 - 1]);
      const e = { i, a: r[0], b: r[1], name: D.names[r[2]], c: r[3], ow: r[4] ? 1 : 0, two: r[4] !== 1, bus: r[4] === 2, h: r[5] / 10, sw: r[6] / 10, p, s, n, L: s[n - 1], lim: LIMIT[r[3]], sig: [null, null] };
      this.nodes[e.a].e.push(e); if (e.a !== e.b) this.nodes[e.b].e.push(e);
      return e;
    });
    // lối ra tại mỗi nút: [cạnh, chiều]
    for (const n of this.nodes) n.out = [];
    for (const e of this.edges) { if (e.c === 6) continue; this.nodes[e.a].out.push([e, 1]); if (!e.ow) this.nodes[e.b].out.push([e, -1]); }
    const G = this.grid = new Map();
    for (const e of this.edges) for (let k = 0; k < e.n - 1; k++) {
      const x0 = e.p[k * 2], z0 = e.p[k * 2 + 1], x1 = e.p[k * 2 + 2], z1 = e.p[k * 2 + 3];
      for (let a = Math.floor((Math.min(x0, x1) - 14) / 24); a <= Math.floor((Math.max(x0, x1) + 14) / 24); a++)
        for (let b = Math.floor((Math.min(z0, z1) - 14) / 24); b <= Math.floor((Math.max(z0, z1) + 14) / 24); b++) {
          const q = a * 100003 + b; let l = G.get(q); if (!l) G.set(q, l = []); l.push([e, k]);
        }
    }
  }
  // vị trí trên cạnh theo chiều chạy; lat > 0 là bên phải
  at(e, s, dir, lat, o) {
    let q = dir > 0 ? s : e.L - s; q = Math.max(0, Math.min(e.L, q));
    let k = 0; while (k < e.n - 2 && e.s[k + 1] < q) k++;
    const x0 = e.p[k * 2], z0 = e.p[k * 2 + 1], x1 = e.p[k * 2 + 2], z1 = e.p[k * 2 + 3], l = e.s[k + 1] - e.s[k] || 1, t = (q - e.s[k]) / l;
    const tx = (x1 - x0) / l * dir, tz = (z1 - z0) / l * dir;
    o.x = x0 + (x1 - x0) * t - tz * lat; o.z = z0 + (z1 - z0) * t + tx * lat; o.tx = tx; o.tz = tz; return o;
  }
  // đường gần nhất; over = khoảng cách tính từ mép đường (âm là đang trên lòng đường)
  nearest(x, z, o = {}, yaw = null) {
    const l = this.grid.get(Math.floor(x / 24) * 100003 + Math.floor(z / 24)); o.e = null; o.over = 99; o.d = 99; let bs = 1e9;
    if (l) for (const [e, k] of l) {
      const x0 = e.p[k * 2], z0 = e.p[k * 2 + 1], dx = e.p[k * 2 + 2] - x0, dz = e.p[k * 2 + 3] - z0, L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / L2)), ex = x - x0 - dx * t, ez = z - z0 - dz * t, d = Math.hypot(ex, ez), ov = d - e.h;
      if (ov < o.over) o.over = ov;
      const L = Math.sqrt(L2); let sc = ov;
      if (yaw !== null) sc = Math.max(ov, -1.5) + 3.5 * (1 - Math.abs((dx * Math.sin(yaw) + dz * Math.cos(yaw)) / L));
      if (sc < bs) { bs = sc; o.e = e; o.d = d; o.s = e.s[k] + L * t; o.tx = dx / L; o.tz = dz / L; o.lat = ex * -o.tz + ez * o.tx; }
    }
    return o;
  }
  heightAt(x, z) { const o = this.nearest(x, z, TMP); return o.over < 0.05 ? 0 : o.over > 0.45 ? KERB : KERB * (o.over - 0.05) / 0.4; }

  // ===== Đèn giao thông =====
  parseSignals() {
    this.sigs = this.D.G.map((g, i) => {
      const J = { x: g[0] / 10, z: g[1] / 10, ap: [], off: hash(i, 9) * 34 };
      for (let k = 0; k < g[2].length; k += 3) {
        const e = this.edges[g[2][k]], dir = g[2][k + 1], nd = this.nodes[dir > 0 ? e.b : e.a];
        let w = 3; for (const f of nd.e) if (f !== e) w = Math.max(w, f.h);
        const A = { e, dir, ph: g[2][k + 2], J, stop: Math.min(e.L * 0.6, w + 2.6) };
        J.ap.push(A); e.sig[dir > 0 ? 0 : 1] = A;
      }
      return J;
    });
  }
  light(A) { // 0 xanh, 1 vàng, 2 đỏ
    let t = (this.t + A.J.off) % 36; if (A.ph) t = (t + 18) % 36; return t < 14 ? 0 : t < 17 ? 1 : 2;
  }
  lightLeft(A) { let t = (this.t + A.J.off) % 36; if (A.ph) t = (t + 18) % 36; return Math.ceil(t < 14 ? 14 - t : t < 17 ? 17 - t : 36 - t); }

  // ===== Nhà =====
  parseBuildings() {
    this.cells = new Map(); this.colG = new Map();
    const B = this.D.B; this.D.B = null; this.bl = B ? B.map((b, i) => ({ lv: b[0], near: b[1], m: b[2], ar: b[3], rel: b[4], p: dec(b[5]), i })) : this.D.bl; this.D.bl = this.bl;
    for (const b of this.bl) {
      const x = b.p[0], z = b.p[1]; this.cell(x, z).b.push(b);
      if (!b.near || b.rel === 2) continue;
      const n = b.p.length / 2;
      for (let k = 0; k < n; k++) {
        const j = (k + 1) % n; this.wall(b.p[k * 2], b.p[k * 2 + 1], b.p[j * 2], b.p[j * 2 + 1]);
      }
    }
    for (const w of this.D.WB) { const p = dec(w); for (let k = 0; k < p.length - 2; k += 2) this.wall(p[k], p[k + 1], p[k + 2], p[k + 3]); }
  }
  cell(x, z) { const a = Math.floor(x / CH), b = Math.floor(z / CH), k = a * 100003 + b; let c = this.cells.get(k); if (!c) this.cells.set(k, c = { a, b, k, b_: 0, b: [], pr: [], cx: a * CH + CH / 2, cz: b * CH + CH / 2 }); return c; }
  wall(x0, z0, x1, z1) {
    const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.6) return;
    const o = this.nearest((x0 + x1) / 2, (z0 + z1) / 2, TMP); if (o.over > 9 && L < 30) return;
    const ry = Math.atan2(x1 - x0, z1 - z0), c = { t: 1, x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: 0.12, hd: L / 2, c: Math.cos(ry), s: Math.sin(ry), r: L / 2 };
    const n = Math.max(1, Math.ceil(L / 8)), seen = new Set();
    for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const k = Math.floor((x + a * 3) / 16) * 100003 + Math.floor((z + b * 3) / 16); if (seen.has(k)) continue; seen.add(k); let l = this.colG.get(k); if (!l) this.colG.set(k, l = []); l.push(c); } }
  }
  collidersNear(x, z) { return this.colG.get(Math.floor(x / 16) * 100003 + Math.floor(z / 16)) || EMPTY; }

  // ===== Mặt đường, vỉa hè =====
  buildGround() {
    const g = this.ground = new THREE.Group(); this.root.add(g);
    const ta = noiseTex('#9a9ca3', 0.1, 0), tb = paveTex();
    this.roadMat = toon('#8f9198', { map: ta }); this.paveMat = toon('#ffffff', { map: tb });
    this.grassMat = toon('#86bd5c'); this.kerbMat = toon('#ffffff', { vertexColors: true, side: THREE.DoubleSide });
    for (const [ix, iz, A, B] of this.D.T) {
      const ga = polyGeo(A, 0, 6), gb = polyGeo(B, KERB, 3.2);
      if (ga) { const m = new THREE.Mesh(ga, this.roadMat); m.receiveShadow = true; g.add(m); }
      if (gb) { const m = new THREE.Mesh(gb, this.paveMat); m.receiveShadow = true; g.add(m); }
    }
    const pk = this.D.K.map(k => [k[1]]); this.parks = this.D.K.map(k => ({ name: k[0], p: dec(k[1]) }));
    const pg = polyGeo(pk, KERB + 0.04, 6); if (pg) { const m = new THREE.Mesh(pg, this.grassMat); m.receiveShadow = true; g.add(m); }
    // bó vỉa sáng màu
    const cb = new Map();
    for (const k of this.D.KB) {
      const p = dec(k);
      for (let i = 0; i < p.length - 2; i += 2) {
        const x0 = p[i], z0 = p[i + 1], x1 = p[i + 2], z1 = p[i + 3], L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.05) continue;
        const key = Math.floor(x0 / 400) + ',' + Math.floor(z0 / 400); let b = cb.get(key); if (!b) cb.set(key, b = new Batch());
        const nx = -(z1 - z0) / L, nz = (x1 - x0) / L;
        b.quad([x0, -0.02, z0, x1, -0.02, z1, x1, KERB + 0.02, z1, x0, KERB + 0.02, z0], nx, 0, nz, '#d9d4c8', W0);
        // mép trên: nới cả hai phía
        b.quad([x0 - nx * 0.16, KERB + 0.02, z0 - nz * 0.16, x1 - nx * 0.16, KERB + 0.02, z1 - nz * 0.16, x1 + nx * 0.02, KERB + 0.02, z1 + nz * 0.02, x0 + nx * 0.02, KERB + 0.02, z0 + nz * 0.02], 0, 1, 0, '#e6e1d5', W0);
      }
    }
    for (const b of cb.values()) { const m = b.mesh(this.kerbMat, false); g.add(m); }
  }
  buildMarkings() {
    const cb = new Map(), o = {}, o2 = {};
    const get = (x, z) => { const k = Math.floor(x / 300) + ',' + Math.floor(z / 300); let b = cb.get(k); if (!b) cb.set(k, b = new Batch()); return b; };
    const strip = (e, s0, s1, lat, w, col) => {
      this.at(e, s0, 1, lat, o); this.at(e, s1, 1, lat, o2); const hx = -o.tz * w / 2, hz = o.tx * w / 2, gx = -o2.tz * w / 2, gz = o2.tx * w / 2;
      get(o.x, o.z).quad([o.x - hx, 0.025, o.z - hz, o.x + hx, 0.025, o.z + hz, o2.x + gx, 0.025, o2.z + gz, o2.x - gx, 0.025, o2.z - gz], 0, 1, 0, col, W0);
    };
    for (const e of this.edges) {
      if (e.c > 5 || e.h < 2.9) continue;
      const cut = (nd) => { if (this.nodes[nd].e.length < 3) return 0; let w = 3; for (const f of this.nodes[nd].e) if (f !== e) w = Math.max(w, f.h); return w + 2.5; };
      const c0 = cut(e.a), c1 = e.L - cut(e.b);
      const lanes = []; if (e.ow && !e.bus) { const n = Math.max(1, Math.round(e.h * 2 / 3.3)); for (let k = 1; k < n; k++) lanes.push([-e.h + 2 * e.h * k / n, '#f4f4f0']); } else if (e.h > 2.9) lanes.push([0, '#ffd23f']);
      for (const [lat, col] of lanes) for (let s = c0 + 1; s < c1 - 2; s += 7.5) strip(e, s, Math.min(c1, s + 3), lat, 0.16, col);
      for (const A of e.sig) if (A) {
        const s = A.dir > 0 ? e.L - A.stop : A.stop; if (e.L < A.stop + 6) continue;
        const l0 = e.ow && !e.bus ? -e.h : 0, l1 = e.h; const f = A.dir > 0 ? 1 : -1;
        // vạch dừng + vạch sang đường
        this.at(e, s, 1, 0, o); const mk = (sa, sb, la, lb) => { const c = []; for (const [q, l] of [[sa, la], [sa, lb], [sb, lb], [sb, la]]) { this.at(e, q, 1, l, o2); c.push(o2.x, 0.026, o2.z); } get(o.x, o.z).quad(c, 0, 1, 0, '#f8f8f4', W0); };
        mk(Math.min(s, s - 0.4 * f), Math.max(s, s - 0.4 * f), f > 0 ? l0 : -l1, f > 0 ? l1 : -l0);
        for (let l = -e.h + 0.4; l < e.h - 0.4; l += 1.1) { const a = s + 0.9 * f, b = s + 3.2 * f; if (a < 0 || b < 0 || a > e.L || b > e.L) break; mk(Math.min(a, b), Math.max(a, b), l, l + 0.55); }
      }
    }
    this.markMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: this.roadMat.gradientMap, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
    for (const b of cb.values()) { const m = b.mesh(this.markMat, false); this.root.add(m); }
  }

  // ===== Nước: Hồ Gươm, sông Hồng =====
  buildWater() {
    const D = this.D;
    this.waterMat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { uT: { value: 0 }, uC: { value: new THREE.Color('#5aa58c') }, uS: { value: new THREE.Color('#fff') }, uF: { value: new THREE.Color('#fff') }, uN: { value: 0 }, uR: { value: this.R } },
      vertexShader: 'varying vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
      fragmentShader: `uniform float uT,uN,uR; uniform vec3 uC,uS,uF; varying vec3 w; void main(){
        float a=sin(w.x*.18+uT*1.2)*sin(w.z*.21-uT)+sin((w.x+w.z)*.07+uT*.6); vec3 c=uC*(.78+.14*a);
        float k=smoothstep(.965,1.,sin(w.x*.9+w.z*.35+uT*1.6)*sin(w.z*1.3-w.x*.3-uT*1.3))*smoothstep(-.2,1.,a)*(1.-smoothstep(60.,140.,length(cameraPosition-w))); c+=k*mix(vec3(.5),vec3(.9,.65,.3),uN);
        vec3 V=normalize(cameraPosition-w); c=mix(c,uS,pow(1.-max(V.y,0.),3.)*.5);
        c=mix(c,uF,smoothstep(uR*.45,uR*1.9,length(cameraPosition-w))); gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }` });
    const polys = D.W.map(w => [w[1], ...w[2]]); polys.push([D.RV]);
    const m = new THREE.Mesh(polyGeo(polys, -0.55, 1), this.waterMat); this.root.add(m);
    this.lake = dec(D.W.find(w => w[0] === 'Hồ Hoàn Kiếm')[1]); this.waters = D.W.map(w => dec(w[1])); this.waters.push(dec(D.RV));
    const b = new Batch();
    for (const w of D.WB) { const p = dec(w); for (let i = 0; i < p.length - 2; i += 2) { const x0 = p[i], z0 = p[i + 1], x1 = p[i + 2], z1 = p[i + 3], L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.2) continue; b.quad([x0, -1, z0, x1, -1, z1, x1, 0.5, z1, x0, 0.5, z0], -(z1 - z0) / L, 0, (x1 - x0) / L, '#b9b2a4', W0); b.box((x0 + x1) / 2, 0.45, (z0 + z1) / 2, 0.4, 0.14, L, '#d6cfc0', Math.atan2(x1 - x0, z1 - z0)); } }
    const k = b.mesh(this.kerbMat, false); this.root.add(k);
  }

  // ===== Biển tên đường =====
  buildNameSigns() {
    const used = new Map(), list = [];
    this.nodes.forEach((n, i) => {
      const by = new Map(); for (const e of n.e) if (e.name && e.c < 6 && e.L > 12 && !by.has(e.name)) by.set(e.name, e);
      if (by.size < 2) return;
      const es = [...by.values()].slice(0, 3), dirs = es.map(e => { const o = {}; const f = e.a === i ? 1 : -1; this.at(e, Math.min(9, e.L * 0.5), f, 0, o); const l = Math.hypot(o.x - n.x, o.z - n.z) || 1; return [(o.x - n.x) / l, (o.z - n.z) / l]; });
      for (let k = 0; k < es.length; k++) {
        const a = es[k], da = dirs[k], j = (k + 1) % es.length, b = es[j], db = dirs[j]; if (es.length === 2 && k === 1) break;
        const cr = Math.abs(da[0] * db[1] - da[1] * db[0]); if (cr < 0.35) continue;
        const x = n.x + (da[0] * (b.h + 1) + db[0] * (a.h + 1)) / cr, z = n.z + (da[1] * (b.h + 1) + db[1] * (a.h + 1)) / cr;
        if (this.nearest(x, z, TMP).over < 0.3) continue;
        for (const q of [a, b]) if (!used.has(q.name)) used.set(q.name, used.size);
        list.push([x, z, a.name, Math.atan2(da[0], da[1]), b.name, Math.atan2(db[0], db[1])]);
      }
    });
    const W = 2048, cw = 341, chh = 60, cols = 6, c = canvas(W, W), x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle';
    for (const [nm, i] of used) {
      if (i >= cols * 34) continue; const u = (i % cols) * cw, v = Math.floor(i / cols) * chh;
      x.fillStyle = '#ffffff'; roundRect(x, u + 1, v + 1, cw - 2, chh - 2, 8); x.fill(); x.fillStyle = '#1452a8'; roundRect(x, u + 5, v + 5, cw - 10, chh - 10, 6); x.fill();
      const t = nm.toUpperCase(); fitText(x, t, cw - 26, 34, 800); x.fillStyle = '#fff'; x.fillText(t, u + cw / 2, v + chh / 2 + 3);
    }
    this.signTex = canvasTex(c); this.signTex.anisotropy = 8;
    this.signMat = new THREE.MeshBasicMaterial({ map: this.signTex });
    this.nSigns = list.length;
    for (const s of list) this.cell(s[0], s[1]).pr.push({ t: 'sign', x: s[0], z: s[1], a: used.get(s[2]), ya: s[3], b: used.get(s[4]), yb: s[5] });
    this.signUV = (i) => [(i % cols) * cw / W, 1 - (Math.floor(i / cols) + 1) * chh / W, cw / W, chh / W];
    this.maxSign = cols * 34;
  }

  // ===== Cây, cột đèn, xe máy đỗ, hàng rong =====
  placeProps() {
    const o = {}, add = (t, x, z, y, v) => this.cell(x, z).pr.push({ t, x, z, y, v });
    const inB = (x, z) => { for (const c of this.collidersNear(x, z)) { const lx = (x - c.x) * c.c - (z - c.z) * c.s, lz = (x - c.x) * c.s + (z - c.z) * c.c; if (Math.abs(lx) < 0.9 && Math.abs(lz) < c.hd + 0.6) return true; } return false; };
    for (const e of this.edges) {
      if (e.c === 5 || e.L < 14) continue;
      const old = e.c >= 3;
      for (const sd of [1, -1]) {
        let k = Math.floor(hash(e.i, sd + 5) * 3);
        for (let s = 9; s < e.L - 9; s += 7.5, k++) {
          const h = hash(e.i * 31 + k, sd + 2), lat = e.h + Math.min(1.1, Math.max(0.45, e.sw * 0.4));
          this.at(e, s, 1, sd * lat, o); if (this.nearest(o.x, o.z, TMP).over < 0.35 || inB(o.x, o.z)) continue;
          const yaw = Math.atan2(o.tz * sd, -o.tx * sd); // quay mặt ra lòng đường
          const f = Math.atan2(o.tx, o.tz);
          if (k % 4 === (sd > 0 ? 0 : 2)) add(old ? 'pole' : 'lamp', o.x, o.z, yaw, f);
          else if (e.sw > 1.15 && h < (old ? 0.28 : 0.62)) add('tree', o.x, o.z, h * 6, Math.floor(h * 97) % 5);
          else if (h > 0.5 && e.sw > 0.8) { this.at(e, s, 1, sd * (e.h + Math.min(e.sw, 2.4) * 0.62), o); if (!inB(o.x, o.z)) add(h > 0.9 ? 'vendor' : h > 0.84 ? 'stools' : 'motos', o.x, o.z, yaw, f + (sd > 0 ? -1.2 : 1.9)); }
        }
      }
    }
    // hàng cây quanh hồ
    for (const [w, step] of this.waters.slice(0, -1).map(w => [w, 8])) {
      let acc = 0; const n = w.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, x0 = w[i * 2], z0 = w[i * 2 + 1], x1 = w[j * 2], z1 = w[j * 2 + 1], L = Math.hypot(x1 - x0, z1 - z0) || 1;
        for (let s = acc; s < L; s += step) { for (const sg of [3, -3]) { const x = x0 + (x1 - x0) * s / L - (z1 - z0) / L * sg, z = z0 + (z1 - z0) * s / L + (x1 - x0) / L * sg; if (this.inWater(x, z)) continue; const ov = this.nearest(x, z, TMP).over; if (ov > 1) add('tree', x, z, i, hash(i, s | 0) < 0.45 ? 5 : hash(i, 3) < 0.3 ? 6 : 1); else break; } acc = s + step - L; }
        if (acc < 0) acc = 0;
      }
    }
    for (const pk of this.parks) {
      let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < pk.p.length; i += 2) { a = Math.min(a, pk.p[i]); b = Math.max(b, pk.p[i]); c = Math.min(c, pk.p[i + 1]); d = Math.max(d, pk.p[i + 1]); }
      for (let x = a + 3; x < b; x += 9) for (let z = c + 3; z < d; z += 9) { const h = hash(x | 0, z | 0), q = x + h * 5, r = z + hash(z | 0, x | 0) * 5; if (inside(pk.p, q, r) && !this.inWater(q, r) && this.nearest(q, r, TMP).over > 1.4 && !inB(q, r)) add('tree', q, r, h * 6, (h * 97 | 0) % 7); }
    }
  }
  inWater(x, z) { for (const w of this.waters) if (inside(w, x, z)) return true; return false; }

  // ===== Dựng một ô phố =====
  buildChunk(c) {
    const b = new Batch(), gl = new Batch(), sg = new Batch(), pl = new Batch(), W = this.atlas.tiles.white, T = this.atlas.tiles, low = this.q === 'low';
    const box = (x, y, z, w, h, d, col, ry = 0) => b.geo(UNIT_BOX, x, y + h / 2, z, w, h, d, col, ry, 0, 0, W);
    const geo = (g, x, y, z, sx, sy, sz, col, ry = 0, rx = 0, rz = 0) => b.geo(g, x, y, z, sx, sy, sz, col, ry, rx, rz, W);
    for (const h of c.b) this.house(b, gl, h, W, T, box, geo);
    for (const p of c.pr) {
      const y = KERB, x = p.x, z = p.z;
      if (p.t === 'tree') tree(geo, p.v, x, y, z, p.y);
      else if (p.t === 'lamp') {
        const ax = Math.sin(p.y), az = Math.cos(p.y);
        geo(UNIT_CYL6, x, y + 3.5, z, 0.2, 7, 0.2, '#4a4f5a'); box(x + ax * 0.9, y + 6.9, z + az * 0.9, 0.12, 0.12, 1.9, '#4a4f5a', p.y);
        gl.geo(UNIT_SPH2, x + ax * 1.8, y + 6.75, z + az * 1.8, 0.9, 0.4, 0.9, '#ffe7a8'); pl.geo(UNIT_PLANE, x + ax * 2.2, 0.06, z + az * 2.2, 13, 13, 1, '#ffffff', 0, -Math.PI / 2);
      } else if (p.t === 'pole') { // cột điện phố cổ với búi dây
        geo(UNIT_CYL6, x, y + 3.6, z, 0.24, 7.2, 0.24, '#8d8a84'); box(x, y + 6.3, z, 1.5, 0.1, 0.1, '#5a5650', p.y); box(x, y + 5.2, z, 0.34, 0.6, 0.3, '#5d6068', p.y);
        for (let k = 0; k < 4; k++) box(x + Math.sin(p.y) * (0.15 * k - 0.25), y + 5.75 + k * 0.17, z + Math.cos(p.y) * (0.15 * k - 0.25), 0.045, 0.045, 30, '#1f1f22', p.v);
        geo(UNIT_SPH0, x, y + 5.9, z, 0.6, 0.35, 0.5, '#1f1f22');
        const ax = Math.sin(p.y), az = Math.cos(p.y); gl.geo(UNIT_SPH2, x + ax * 0.7, y + 5.1, z + az * 0.7, 0.55, 0.3, 0.55, '#ffd890'); pl.geo(UNIT_PLANE, x + ax * 1.8, 0.06, z + az * 1.8, 9, 9, 1, '#ffffff', 0, -Math.PI / 2);
      } else if (p.t === 'motos') { const n = low ? 2 : 3 + (hash(x | 0, z | 0) * 3 | 0); for (let k = 0; k < n; k++) parkedMoto(box, geo, x + Math.sin(p.y + 1.57) * (k - n / 2) * 0.75, y, z + Math.cos(p.y + 1.57) * (k - n / 2) * 0.75, p.y + 0.35, hash(x * 7 | 0, k)); }
      else if (p.t === 'stools') { for (let k = 0; k < 5; k++) { const a = k * 1.3; geo(UNIT_CYL6, x + Math.cos(a) * 0.7, y + 0.18, z + Math.sin(a) * 0.7, 0.34, 0.36, 0.34, k % 2 ? '#e8452c' : '#1e6fd9'); } geo(UNIT_CYL6, x, y + 0.25, z, 0.6, 0.5, 0.6, '#c9ccd0'); b.raw(PEOPLE(1), x + 0.7, y + 0.1, z, 2, 0.95, W); b.raw(PEOPLE(4), x - 0.6, y + 0.1, z + 0.3, 5, 0.95, W); }
      else if (p.t === 'vendor') { // gánh hàng rong
        b.raw(PEOPLE(2 + (x & 1)), x, y, z, p.y, 1, W);
        for (const s of [-1, 1]) { const bx = x + Math.sin(p.y + 1.57) * s * 0.85, bz = z + Math.cos(p.y + 1.57) * s * 0.85; geo(UNIT_CYL6, bx, y + 0.18, bz, 0.75, 0.3, 0.75, '#b98a4e'); for (let k = 0; k < 3; k++) geo(UNIT_SPH0, bx + (k - 1) * 0.18, y + 0.4, bz, 0.26, 0.26, 0.26, ['#ff8a3d', '#ffd23f', '#e8452c', '#7ac142'][(k + (s > 0 ? 1 : 0)) % 4]); }
      } else if (p.t === 'sign') {
        geo(UNIT_CYL6, x, y + 1.6, z, 0.09, 3.2, 0.09, '#7f868e');
        for (const [i, yw, h] of [[p.a, p.ya, 3.0], [p.b, p.yb, 2.5]]) if (i < this.maxSign) {
          const dx = Math.sin(yw), dz = Math.cos(yw), hw = 0.95, hh = 0.2, uv = this.signUV(i), nx = dz, nz = -dx;
          const P = (s, v, o) => [x + dx * s + nx * o, y + h + v, z + dz * s + nz * o];
          sg.quad([...P(-hw, -hh, .02), ...P(hw, -hh, .02), ...P(hw, hh, .02), ...P(-hw, hh, .02)].slice(0), nx, 0, nz, '#fff', uv);
          sg.quad([...P(hw, -hh, -.02), ...P(-hw, -hh, -.02), ...P(-hw, hh, -.02), ...P(hw, hh, -.02)], -nx, 0, -nz, '#fff', uv);
        }
      }
    }
    const g = new THREE.Group();
    if (b.count) g.add(b.mesh(this.mat, true)); if (gl.count) g.add(gl.mesh(this.glowMat, false)); if (sg.count) g.add(sg.mesh(this.signMat2 || (this.signMat2 = fixSign(this.signMat)), false));
    if (pl.count) { const m = pl.mesh(this.poolMat, false); m.renderOrder = 2; m.receiveShadow = false; m.userData.pool = 1; m.visible = this.night > 0.2; g.add(m); }
    return g;
  }
  house(b, gl, h, W, T, box, geo) {
    if (h.rel === 2) return this.canopy(b, h, W, geo);
    const p = h.p, n = p.length / 2, r = hash(h.i, 1), r2 = hash(h.i, 2), ar = h.ar;
    const big = ar > 420, off = h.lv >= 9 || (big && r > 0.82), inst = big && !off;
    let lv = h.lv; if (!lv) lv = ar < 30 ? 1 + (r * 2 | 0) : ar < 160 ? 2 + (r * 3.6 | 0) : ar < 420 ? 3 + (r * 3 | 0) : off ? 6 + (r2 * 5 | 0) : 2 + (r * 2.4 | 0); lv = Math.min(lv, 22);
    const F = off ? 3.4 : inst ? 4.1 : 3.3, H = lv * F, y0 = 0;
    const set = off ? T.off : inst ? T.col : T.floor, tl = set[(r2 * set.length) | 0], wall = tl.wall, side = shade(wall, -0.06 - r * 0.06);
    for (let k = 0; k < n; k++) {
      const j = (k + 1) % n, ax = p[k * 2], az = p[k * 2 + 1], cx = p[j * 2], cz = p[j * 2 + 1], L = Math.hypot(cx - ax, cz - az); if (L < 0.15) continue;
      const nx = (cz - az) / L, nz = -(cx - ax) / L, front = (h.m >> (n - 1 - k)) & 1;
      if ((front || (big && h.near)) && L > 1.6) {
        const cols = Math.max(1, Math.round(L / (off ? 6 : inst ? 5 : 4.2)));
        for (let q = 0; q < cols; q++) {
          // bên trái người nhìn là điểm c
          const x0 = cx + (ax - cx) * q / cols, z0 = cz + (az - cz) * q / cols, x1 = cx + (ax - cx) * (q + 1) / cols, z1 = cz + (az - cz) * (q + 1) / cols;
          for (let f = 0; f < lv; f++) {
            const t = f === 0 && front && !inst ? T.shop[(hash(h.i, k * 7 + q) * T.shop.length) | 0] : tl, ya = f * F, yb = ya + F;
            b.quad([x0, ya, z0, x1, ya, z1, x1, yb, z1, x0, yb, z0], nx, 0, nz, '#ffffff', t.uv);
          }
          if (front && !inst && !off && L > 2.4) {
            const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, w = L / cols, ry = Math.atan2(nx, nz), a = hash(h.i, q + 20);
            if (a < 0.75) box(mx + nx * 0.55, F - 0.15, mz + nz * 0.55, w * 0.98, 0.1, 1.1, ['#e8452c', '#1e6fd9', '#2fa84f', '#f5b700', '#c8552f'][(a * 6.6) | 0], ry);
            for (let f = 1; f < lv; f++) if (hash(h.i, f + 40) < 0.6) box(mx + nx * 0.35, f * F, mz + nz * 0.35, w * 0.92, 0.14, 0.7, '#e8e2d6', ry);
            if (a > 0.8 && lv > 1) { // đèn lồng, cờ đỏ sao vàng
              if (a > 0.9) { geo(UNIT_CYL6, mx + nx * 0.6, F + 0.9, mz + nz * 0.6, 0.05, 1.8, 0.05, '#e8e0d0'); box(mx + nx * 0.62, F + 0.9, mz + nz * 0.62, 0.95, 0.62, 0.03, '#da251d', ry + 1.57); geo(UNIT_SPH0, mx + nx * 0.62, F + 1.2, mz + nz * 0.62, 0.26, 0.26, 0.1, '#ffde3b', ry + 1.57); }
              else for (const s of [-0.28, 0.28]) gl.geo(UNIT_SPH2, mx + nx * 1.0 + nz * s * w, F - 0.6, mz + nz * 1.0 - nx * s * w, 0.42, 0.52, 0.42, s < 0 ? '#ff4a2a' : '#ffb02a');
            }
          }
        }
      } else b.quad([cx, y0, cz, ax, y0, az, ax, H, az, cx, H, cz], nx, 0, nz, side, W);
    }
    // mái
    const roofC = inst || (ar < 160 && r2 < 0.3) ? '#b0583a' : shade(wall, -0.18), pts = []; for (let k = 0; k < n; k++) pts.push(new THREE.Vector2(p[k * 2], p[k * 2 + 1]));
    const ff = THREE.ShapeUtils.triangulateShape(pts, []), base = b.count, co = COL.set(roofC);
    for (const q of pts) { b.pos.push(q.x, H, q.y); b.nor.push(0, 1, 0); b.col.push(co.r, co.g, co.b); b.uv.push(W[0], W[1]); } b.count += n;
    for (const [i, j, k] of ff) up(b.idx, pts, i, j, k, base);
    if (h.near && ar < 200 && r > 0.45) { const x = (p[0] + p[4 % p.length]) / 2, z = (p[1] + p[5 % p.length]) / 2; geo(UNIT_CYL6, x, H + 0.9, z, 1.1, 1.3, 1.1, r > 0.7 ? '#d8dde2' : '#3f7fc0', 0, 0, r > 0.7 ? Math.PI / 2 : 0); }
  }

  canopy(b, h, W, geo) { // mái che (trạm xe, chợ)
    const p = h.p, n = p.length / 2, pts = []; for (let k = 0; k < n; k++) { pts.push(new THREE.Vector2(p[k * 2], p[k * 2 + 1])); geo(UNIT_CYL6, p[k * 2], 2.1, p[k * 2 + 1], 0.16, 4.2, 0.16, '#b9bec6'); }
    for (const [y, col] of [[4.45, '#2f73c9'], [4.15, '#dfe5ec']]) { const base = b.count, co = COL.set(col), t = []; for (const q of pts) { b.pos.push(q.x, y, q.y); b.nor.push(0, y > 4.3 ? 1 : -1, 0); b.col.push(co.r, co.g, co.b); b.uv.push(W[0], W[1]); } b.count += n; for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(pts, [])) up(t, pts, i, j, k, base); if (y < 4.3) t.reverse(); b.idx.push(...t); }
    for (let k = 0; k < n; k++) { const j = (k + 1) % n, ax = p[k * 2], az = p[k * 2 + 1], cx = p[j * 2], cz = p[j * 2 + 1], L = Math.hypot(cx - ax, cz - az) || 1; b.quad([cx, 4.15, cz, ax, 4.15, az, ax, 4.45, az, cx, 4.45, cz], (cz - az) / L, 0, -(cx - ax) / L, '#ffd23f', W); }
  }

  // nạp / gỡ ô phố quanh xe
  stream(x, z, all) {
    const R = this.R, need = [];
    for (let a = Math.floor((x - R) / CH); a <= Math.floor((x + R) / CH); a++) for (let b = Math.floor((z - R) / CH); b <= Math.floor((z + R) / CH); b++) {
      const k = a * 100003 + b, c = this.cells.get(k); if (!c || this.chunks.has(k)) continue;
      const d = Math.hypot(Math.max(Math.abs(c.cx - x) - CH / 2, 0), Math.max(Math.abs(c.cz - z) - CH / 2, 0)); if (d < R) need.push([d, c]);
    }
    need.sort((p, q) => p[0] - q[0]);
    for (const [, c] of need) { const g = this.buildChunk(c); this.root.add(g); this.chunks.set(c.k, { g, c }); if (!all) break; }
    for (const [k, v] of this.chunks) if (Math.hypot(v.c.cx - x, v.c.cz - z) > R + 130) { this.root.remove(v.g); v.g.traverse(m => m.geometry && m.geometry.dispose()); this.chunks.delete(k); }
    return need.length;
  }

  // ===== Cột đèn đỏ =====
  buildSignals() {
    const b = new Batch(), o = {}; this.apList = [];
    for (const J of this.sigs) for (const A of J.ap) {
      if (A.e.L < A.stop + 4) continue; this.at(A.e, A.e.L - A.stop + 0.3, A.dir, A.e.h + 0.55, o); A.x = o.x; A.z = o.z; A.tx = o.tx; A.tz = o.tz;
      const ry = Math.atan2(-o.tx, -o.tz); b.geo(UNIT_CYL6, o.x, 2.4, o.z, 0.16, 4.8, 0.16, '#3d434c');
      const ax = o.x + o.tz * 1.2, az = o.z - o.tx * 1.2; b.box((o.x + ax) / 2, 4.7, (o.z + az) / 2, 1.4, 0.1, 0.1, '#3d434c', ry);
      A.hx = ax; A.hz = az; b.box(ax, 3.75, az, 0.5, 1.45, 0.3, '#1d2025', ry); this.apList.push(A);
    }
    this.root.add(b.mesh(toon('#fff', { vertexColors: true }), true));
    this.lamps = new THREE.InstancedMesh(UNIT_SPH0, new THREE.MeshBasicMaterial({ toneMapped: false }), this.apList.length); this.lamps.frustumCulled = false;
    this.root.add(this.lamps); this.lampT = 0;
  }
  updateLamps() {
    const m = MAT4, c = COL;
    this.apList.forEach((A, i) => { const s = this.light(A); m.makeScale(0.36, 0.36, 0.2); m.setPosition(A.hx - A.tx * 0.16, 4.95 - [0.9, 0.46, 0.02][s], A.hz - A.tz * 0.16); this.lamps.setMatrixAt(i, m); this.lamps.setColorAt(i, c.set(['#2bff7a', '#ffc420', '#ff3426'][s])); });
    this.lamps.instanceMatrix.needsUpdate = true; if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;
  }

  // ===== Công trình nổi tiếng =====
  buildLandmarks() {
    const mat = toon('#fff', { vertexColors: true }), glm = this.glowMat, D = this.D; this.marks = [];
    for (const [k, x, z, w, d, yaw] of D.L) {
      const b = new Batch(), c = Math.cos(yaw), s = Math.sin(yaw);
      const B = (lx, y, lz, bw, h, bd, col, r = 0) => b.box(x + lx * c + lz * s, y, z - lx * s + lz * c, bw, h, bd, col, yaw + r);
      const G = (g, lx, y, lz, sx, sy, sz, col, r = 0, rx = 0, rz = 0) => b.geo(g, x + lx * c + lz * s, y, z - lx * s + lz * c, sx, sy, sz, col, yaw + r, rx, rz);
      LM[k] && LM[k](B, G, w, d); if (!b.count) continue;
      this.root.add(b.mesh(mat, true)); this.marks.push({ k, x, z });
      if (!['oquan', 'rua', 'ngocson', 'but'].includes(k)) { const q = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, e]) => [x + a * c + e * s, z - a * s + e * c]); for (let i = 0; i < 4; i++) this.wall(...q[i], ...q[(i + 1) % 4]); }
    }
    // Cầu Thê Húc
    const b = new Batch();
    for (const t of D.TH) { const p = dec(t); const x0 = p[0], z0 = p[1], x1 = p[p.length - 2], z1 = p[p.length - 1], L = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0), n = 16; for (let i = 0; i < n; i++) { const u = (i + .5) / n, x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u, y = 0.2 + Math.sin(u * Math.PI) * 1.8; b.box(x, y, z, 2.8, 0.3, L / n + .1, '#d8302a', ry); for (const s of [-1, 1]) { b.box(x + Math.cos(ry) * 1.35 * s, y + .3, z - Math.sin(ry) * 1.35 * s, .12, .85, .12, '#b8201a', ry); b.box(x + Math.cos(ry) * 1.35 * s, y + 1.0, z - Math.sin(ry) * 1.35 * s, .12, .12, L / n + .1, '#d8302a', ry); } if (i % 3 === 0) b.box(x, -1, z, 2.2, y + 1, .3, '#9a1a14', ry); } }
    // Cầu Long Biên (thép, nhịp tam giác) và cầu Chương Dương
    const br = (lines, col, w, tall, y1) => { for (const t of lines) { const p = dec(t); for (let i = 0; i < p.length - 2; i += 2) { const x0 = p[i], z0 = p[i + 1], x1 = p[i + 2], z1 = p[i + 3], L = Math.hypot(x1 - x0, z1 - z0); if (L < 1) continue; const ry = Math.atan2(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 9)); for (let k = 0; k < n; k++) { const u = (k + .5) / n, x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u; const west = Math.max(0, Math.min(1, (x + 120) / 160)), y = y1 * west; if (y < 1.5) continue; b.box(x, y, z, w, .5, L / n + .1, '#8b8378', ry); for (const s of [-1, 1]) { const ex = x + Math.cos(ry) * w / 2 * s, ez = z - Math.sin(ry) * w / 2 * s, hh = tall * (0.55 + 0.45 * Math.abs(Math.sin((x + z) / 38))); b.box(ex, y, ez, .25, hh, .25, col, ry); b.box(ex, y + hh - .3, ez, .28, .3, L / n + .1, col, ry); b.geo(UNIT_BOX, ex, y + hh / 2, ez, .2, Math.hypot(hh, L / n) * .96, .2, col, ry, (k % 2 ? 1 : -1) * Math.atan2(L / n, hh)); } if (k % 4 === 0 && this.nearest(x, z, TMP).over > 1.5) b.box(x, -2, z, 1.6, y + 2, 1.6, '#a79d8d', ry); } } } };
    br(D.LBB, '#7a4a36', 3.4, 7, 6.2); br(D.CDB, '#7f8a94', 9, 6, 6.2);
    // mái chờ điểm trung chuyển Long Biên
    for (const t of D.PF) { const p = dec(t), x0 = p[0], z0 = p[1], x1 = p[p.length - 2], z1 = p[p.length - 1], L = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0), x = (x0 + x1) / 2, z = (z0 + z1) / 2; b.box(x, KERB, z, 2.2, .12, L, '#d8d2c4', ry); b.box(x, 3.3, z, 2.6, .18, L * .96, '#1e6fd9', ry); b.box(x, 3.5, z, 1.4, .12, L * .96, '#ffffff', ry); for (let u = .06; u < 1; u += .126) b.box(x0 + (x1 - x0) * u, KERB, z0 + (z1 - z0) * u, .14, 3.2, .14, '#c8ccd0', ry); for (let u = .12; u < 1; u += .25) b.box(x0 + (x1 - x0) * u, KERB + .1, z0 + (z1 - z0) * u, .5, .45, 2.6, '#8a6a4a', ry); }
    this.root.add(b.mesh(mat, true)); this.lmMat = mat;
  }

  buildSky() {
    this.skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, c: { value: new THREE.Color() }, d: { value: new THREE.Vector3() }, n: { value: 0 }, r: { value: 0 } },
      vertexShader: 'varying vec3 v; void main(){ v=normalize(position); vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=p; gl_Position.z=p.w*.99999; }',
      fragmentShader: `uniform vec3 a,b,c,d; uniform float n,r; varying vec3 v; float h(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);}
       float no(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i.xyx),h((i+vec2(1,0)).xyx),f.x),mix(h((i+vec2(0,1)).xyx),h((i+vec2(1,1)).xyx),f.x),f.y);}
       void main(){ float y=max(v.y,0.); vec3 o=mix(b,a,pow(y,.55)); float s=max(dot(v,d),0.); o+=c*(pow(s,700.)*2.+pow(s,14.)*.3*(1.-n*.6))*(1.-r);
       if(y>.03){ vec2 q=v.xz/(y+.12)*1.6; float k=no(q)*.6+no(q*2.3)*.4; k=smoothstep(.52,.62,k)*smoothstep(.03,.2,y); o=mix(o,mix(vec3(1.),o*1.5,n),k*.75*(1.-r)); }
       if(n>.5&&r<.5) o+=step(.9968,h(floor(v*380.)))*y; o=mix(o,b,r*.8); gl_FragColor=vec4(o,1.);
       #include <colorspace_fragment>
       }` });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(600, 24, 12), this.skyMat); this.sky.renderOrder = -10; this.sky.frustumCulled = false; this.root.add(this.sky);
  }
  setTime(T, rain) {
    this.time = T; this.rain = rain; this.night = T.night; const u = this.skyMat.uniforms, F = new THREE.Color(rain ? (T.night > .5 ? '#262a3c' : '#aeb6bd') : T.fog); this.fogC = F;
    u.a.value.set(rain ? (T.night > .5 ? '#141828' : '#8d98a3') : T.sky[0]); u.b.value.copy(F); if (!rain) u.b.value.set(T.sky[1]).lerp(F, 0.5); u.c.value.set(T.sky[2]); u.d.value.set(...T.sunDir).normalize(); u.n.value = T.night; u.r.value = rain ? 1 : 0;
    this.mat.emissiveIntensity = T.night > .5 ? 1 : T.night > 0 ? 0.55 : 0; this.glowMat.color.setScalar(T.night > .5 ? 1 : T.night > 0 ? .95 : .8); this.poolMat.opacity = T.night > .5 ? .5 : .22;
    this.waterMat.uniforms.uS.value.copy(u.b.value); this.waterMat.uniforms.uF.value.copy(F); this.waterMat.uniforms.uN.value = T.night; this.waterMat.uniforms.uC.value.set(T.night > .5 ? '#254a52' : '#5aa58c');
    this.roadMat.color.set(rain ? '#5f636c' : '#8f9198'); this.signMat.color.setScalar(1);
    for (const v of this.chunks ? this.chunks.values() : []) v.g.children.forEach(m => { if (m.userData.pool) m.visible = this.night > .2; });
  }
  update(t, dt) { this.t = t; this.waterMat.uniforms.uT.value = t; this.lampT -= dt; if (this.lampT <= 0) { this.lampT = .2; this.updateLamps(); } }

  // ===== Tuyến buýt =====
  routes() { return this.D.X.map((x, i) => ({ i, ref: x[0], name: x[1], via: x[2], lv: x[3], len: x[6][x[6].length - 1][1] / 10, n: x[6].length, half: (x[6][x[6].length - 1][1] - x[6][x[4]][1]) / 10, nh: x[6].length - x[4], from: x[6][0][0], to: x[6][x[6].length - 1][0] })); }
  makeRoute(i, half) {
    const X = this.D.X[i], P = X[5], o = {}, x = [], z = [], tx = [], tz = [], ed = []; let L = 0; const seg = [];
    for (let k = 0; k < P.length; k += 2) { const e = this.edges[P[k]], dir = P[k + 1]; seg.push({ e, dir, s0: L }); L += e.L; }
    const at = (s, lat, out) => { let a = 0, b = seg.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (seg[m].s0 <= s) a = m; else b = m - 1; } const g = seg[a]; this.at(g.e, s - g.s0, g.dir, lat, out); out.e = g.e; out.dir = g.dir; return out; };
    for (let s = 0; s < L; s += 2) { at(s, 0, o); x.push(o.x); z.push(o.z); tx.push(o.tx); tz.push(o.tz); ed.push(o.e); }
    let st = X[6].map(q => ({ name: q[0], s: q[1] / 10 })); if (half) st = st.slice(X[4]);
    st = st.map((q, k) => { at(q.s, 0, o); const lat = o.e.h - 1.45, a = {}; at(q.s, lat, a); const rx = -a.tz, rz = a.tx, w = Math.min(1.3, Math.max(.7, o.e.sw * .55)); return { k, name: q.name, s: q.s, x: a.x, z: a.z, y: 0, yaw: Math.atan2(a.tx, a.tz), tx: a.tx, tz: a.tz, rx, rz, h: o.e.h, sw: o.e.sw, wait: { x: a.x + rx * (1.45 + w), z: a.z + rz * (1.45 + w) }, street: o.e.name }; });
    // các chỗ rẽ
    const turns = []; let last = -99;
    for (let k = 1; k < seg.length; k++) {
      const s = seg[k].s0, a = {}, b = {}; at(Math.max(0, s - 9), 0, a); at(Math.min(L - .5, s + 11), 0, b);
      const cr = a.tx * b.tz - a.tz * b.tx, dt = a.tx * b.tx + a.tz * b.tz, ang = Math.atan2(cr, dt); // > 0: rẽ phải
      if (Math.abs(ang) < .55 || s - last < 14) continue; const nd = this.nodes[seg[k].dir > 0 ? seg[k].e.a : seg[k].e.b]; if (nd.out.length < 2 && nd.e.length < 3) continue;
      last = s; turns.push({ s, d: ang > 0 ? 1 : -1, u: Math.abs(ang) > 2.5, name: at(Math.min(L - 1, s + 25), 0, {}).e.name || seg[k].e.name });
    }
    return { i, ref: X[0], title: X[1], half, L, x: Float32Array.from(x), z: Float32Array.from(z), tx, tz, ed, n: x.length, stops: st, turns, at, s0: half ? Math.max(0, st[0].s - 60) : 0 };
  }
}
const TMP = {}, EMPTY = [], W0 = [0, 0, 0, 0], COL = new THREE.Color(), MAT4 = new THREE.Matrix4();
const _pp = []; const PEOPLE = (i) => _pp[i] || (_pp[i] = personGeometry(rng(i * 91 + 13), { pose: 'stand' }));
const fixSign = (m) => { m.vertexColors = false; return m; };
function inside(p, x, z) { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; }
function up(idx, pts, i, j, k, b) { const a = pts[i], q = pts[j], c = pts[k]; if ((q.y - a.y) * (c.x - a.x) - (q.x - a.x) * (c.y - a.y) > 0) idx.push(b + i, b + j, b + k); else idx.push(b + i, b + k, b + j); }
function polyGeo(polys, y, uvS) {
  const pos = [], nor = [], uv = [], idx = [];
  for (const rings of polys) {
    const R = rings.map(r => { const p = r instanceof Float32Array ? r : dec(r), o = []; for (let i = 0; i < p.length; i += 2) o.push(new THREE.Vector2(p[i], p[i + 1])); return o; });
    if (!R.length || R[0].length < 3) continue; const base = pos.length / 3, all = R.flat();
    for (const q of all) { pos.push(q.x, y, q.y); nor.push(0, 1, 0); uv.push(q.x / uvS, q.y / uvS); }
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(R[0], R.slice(1))) up(idx, all, i, j, k, base);
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere(); return g;
}
function noiseTex(col, a) { const c = canvas(256, 256), x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 2600; i++) { x.fillStyle = i % 2 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`; x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); } for (let i = 0; i < 5; i++) { x.fillStyle = 'rgba(0,0,0,.05)'; x.fillRect(Math.random() * 200, Math.random() * 200, 40 + Math.random() * 40, 30 + Math.random() * 30); } const t = canvasTex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; }
function paveTex() { const c = canvas(256, 256), x = c.getContext('2d'); for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.fillStyle = ['#c9bfb0', '#c2b7a7', '#cfc6b8', '#beb2a1'][(i * 5 + j * 3 + (i * j) % 3) % 4]; x.fillRect(i * 32, j * 32, 32, 32); x.strokeStyle = 'rgba(90,75,60,.28)'; x.lineWidth = 2; x.strokeRect(i * 32, j * 32, 32, 32); } const t = canvasTex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; }
function poolTex() { const c = canvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.5, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return canvasTex(c); }
function parkedMoto(box, geo, x, y, z, ry, r) { const c = ['#e8452c', '#1e6fd9', '#ffffff', '#33343a', '#c8ccd0', '#3fbf9f'][(r * 6) | 0], s = Math.sin(ry), k = Math.cos(ry); box(x, y + .3, z, .3, .5, 1.05, c, ry); box(x - s * .12, y + .8, z - k * .12, .28, .12, .7, '#222', ry); box(x + s * .55, y + .4, z + k * .55, .26, .75, .14, c, ry); box(x + s * .52, y + 1.1, z + k * .52, .6, .06, .06, '#333', ry); for (const q of [.62, -.58]) geo(UNIT_CYL6, x + s * q, y + .28, z + k * q, .56, .1, .56, '#1e1e22', ry, 0, Math.PI / 2); }
function tree(geo, v, x, y, z, r) {
  const s = .85 + (Math.sin(r * 7 + x) * .5 + .5) * .4;
  if (v === 5) { geo(UNIT_CYL6, x, y + 2, z, .4, 4, .4, '#6b4a2f'); geo(UNIT_SPH, x, y + 5, z, 4.4 * s, 2.8 * s, 4.4 * s, '#8cc152', r); for (let k = 0; k < 7; k++) { const a = k / 7 * 6.28 + r; geo(UNIT_SPH0, x + Math.cos(a) * 1.9 * s, y + 3.7, z + Math.sin(a) * 1.9 * s, .9 * s, 3 * s, .9 * s, k % 2 ? '#a6d65e' : '#94c850', a); } return; }
  const h = (v < 3 ? 5.2 : 4) * s; geo(UNIT_CYL6, x, y + h / 2, z, .42 * s, h, .42 * s, v % 2 ? '#7a5a40' : '#6b4a2f');
  const c = v === 6 ? ['#3f8f45', '#ff5a3a', '#ff7a4a'] : v === 3 ? ['#57a84a', '#68b856', '#4a9a40'] : v === 4 ? ['#3a8a4a', '#4a9a55', '#f2a7c3'] : ['#3f9a45', '#4aab50', '#36883e'];
  geo(UNIT_SPH, x, y + h + .5 * s, z, 4.4 * s, 2.5 * s, 4.4 * s, c[0], r); geo(UNIT_SPH0, x + .4, y + h + 1.7 * s, z - .3, 3.2 * s, 2 * s, 3.2 * s, c[1], r); geo(UNIT_SPH0, x - .9 * s, y + h + .9 * s, z + .8 * s, 2 * s, 1.6 * s, 2 * s, c[2], r);
}
// ---- hình dáng từng công trình (trục z hướng ra phố) ----
const LM = {
  opera(B, G, w, d) { const y = '#f2d27a', wh = '#fff4d8', gr = '#6d7480'; B(0, 0, 0, w, 13, d * .8, y); B(0, 0, d * .34, w * .5, 15, d * .3, y); for (let i = 0; i < 8; i++) G(UNIT_CYL, (i - 3.5) * w * .062, 8.4, d * .5, 1.1, 9, 1.1, wh); for (let i = 0; i < 7; i++) B((i - 3) * w * .062, .2, d * .492, 1.8, 3.8, .2, '#5a3a2a'); B(0, 0, d * .53, w * .52, 4, 1.5, wh); B(0, 13, d * .5, w * .53, 1.6, 2.4, wh); for (const s of [-1, 1]) { B(s * w * .4, 0, d * .3, w * .17, 15, d * .4, y); G(UNIT_SPH2, s * w * .4, 15, d * .3, w * .17, 9, w * .17, gr); G(UNIT_CONE, s * w * .4, 20.5, d * .3, .8, 3, .8, wh); for (let q = 0; q < 2; q++) B(s * w * .4 + (q - .5) * 4.4, 5.5, d * .505, 2, 5, .2, '#46617a'); } G(UNIT_CONE4, 0, 17.5, 0, w * .62, 7, d * 1.05, gr, Math.PI / 4); for (const s of [-1, 1]) for (let i = 0; i < 9; i++) for (const y2 of [1.2, 7]) B(s * w * .502, y2, d * (.3 - i * .075), .2, 4, 2.4, '#46617a'); for (let i = 0; i < 6; i++) B(0, i * .18, d * .56 + 3 - i * .5, w * .5, .18, 1, '#ddd5c4'); },
  cathedral(B, G, w, d) { const W = Math.min(w, d), L = Math.max(w, d), f = w < d ? 1 : 1, g = '#8f8c86', dk = '#6f6c66'; const z = d / 2; B(0, 0, 0, w * .9, 14, d * .92, g); B(0, 14, 0, w * .5, 3, d * .9, '#9a5a40'); const tw = Math.max(5.5, W * .3); for (const s of [-1, 1]) { B(s * W * .36, 0, z - tw / 2, tw, 29, tw, g); for (const y of [6, 14, 22]) { B(s * W * .36, y, z + .02, tw * .3, 4.6, .15, '#33383e'); B(s * W * .36, y + 5.6, z, tw * 1.08, .5, .5, dk); } B(s * W * .36, 29, z - tw / 2, tw * 1.12, 1, tw * 1.12, dk); } B(0, 0, z - 1.5, W * .5, 19, 3, g); G(UNIT_CYL, 0, 13.5, z + .1, 5, .2, 5, '#4a6a8a', 0, Math.PI / 2); B(0, 0, z + .06, 3, 5.6, .15, '#4a3226'); B(0, 19, z - 1.5, .5, 4, .4, dk); B(0, 21, z - 1.5, 2, .5, .4, dk); },
  dongxuan(B, G, w, d) { B(0, 0, -2, w, 9, d * .9, '#e9d9a8'); const n = 5, u = w / n; for (let i = 0; i < n; i++) { const x = (i - 2) * u, h = i === 2 ? 15 : 12.5; B(x, 0, d * .45, u * .94, 9, 1.5, '#f3e6bb'); G(PRISM, x, 9, d * .45, u * .94, h - 9, 1.6, '#f3e6bb'); B(x, 0, d * .47, u * .42, 5.6, .8, '#5a6a72'); G(UNIT_CYL, x, 9.8, d * .465, 2, .4, 2, '#b8443a', 0, Math.PI / 2); } B(0, 6.4, d * .478, w * .34, 1.7, .4, '#c8302a'); G(UNIT_CONE4, 0, 11, -4, w * 1.2, 5, d * 1.1, '#a8553c', Math.PI / 4); },
  rua(B, G) { G(UNIT_SPH, 0, -.6, 0, 20, 2.6, 15, '#6fae55'); const y = .4, c = '#e3d6b8'; B(0, y, 0, 6.2, 3.6, 5, c); B(0, y + 3.6, 0, 6.8, .3, 5.6, '#9a8a6a'); B(0, y + 3.9, 0, 4.6, 2.8, 3.6, c); B(0, y + 6.7, 0, 5.2, .3, 4.2, '#9a8a6a'); B(0, y + 7, 0, 2.6, 2.2, 2.2, c); G(UNIT_CONE4, 0, y + 10.2, 0, 4, 2, 3.6, '#9a8a6a', Math.PI / 4); for (const s of [-1, 1]) { for (const x of [-1.9, 0, 1.9]) B(x, y + .3, s * 2.52, 1, 2.4, .1, '#5f5040'); for (const x of [-1.2, 1.2]) B(x, y + 4.2, s * 1.82, .85, 1.8, .1, '#5f5040'); } G(UNIT_CYL6, -5, 1.8, 2, .3, 3, .3, '#6b4a2f'); G(UNIT_SPH, -5, 4, 2, 3, 2.4, 3, '#4aab50'); },
  ngocson(B, G, w, d) { for (const [z, k] of [[d * .28, .8], [-d * .22, 1]]) { B(0, .15, z, w * .7 * k, 4, d * .34, '#d9b98a'); for (let i = 0; i < 5; i++) B((i - 2) * w * .15 * k, .15, z + d * .18, .4, 4, .4, '#8a2a20'); G(PRISM, 0, 4.1, z, d * .52, 3, w * .9 * k, '#8a3f2a', Math.PI / 2); for (const s of [-1, 1]) G(UNIT_CONE, s * w * .44 * k, 5, z + d * .24, .5, 1.6, .5, '#c8a040', 0, 0, -s * .7); } },
  oquan(B, G, w, d) { const W = Math.max(w, d) + 2, D = Math.min(w, d), r = w < d ? Math.PI / 2 : 0, b = '#a5532f'; const P = (x, y, sx, sy, sz, c) => r ? B(0, y, x, sz, sy, sx, c) : B(x, y, 0, sx, sy, sz, c); for (const s of [-1, 1]) P(s * (W / 2 - 1.4), 0, 4.2, 5, D, b); P(0, 4.9, W + 1.4, 1.2, D, b); P(0, 6.1, W + 2, .4, D + .5, '#8a4226'); P(0, 6.5, 5, 2.6, D * .6, '#b8693f'); G(PRISM, 0, 9.1, 0, D * .9, 1.6, 6.4, '#7a3a24', r ? 0 : Math.PI / 2); },
  ga(B, G, w, d) { const y = '#f0dfb4'; B(0, 0, 0, w, 9, d * .85, y); B(0, 9, 0, w + .6, .7, d * .9, '#fff4dc'); B(0, 0, d * .1, 34, 16, d, '#d7d2c8'); for (let i = 0; i < 9; i++) B((i - 4) * 3.6, .5, d * .61, .5, 14, .6, '#ffffff'); B(0, 11, d * .62, 24, 2.6, .4, '#c8302a'); G(UNIT_CYL, 0, 14.6, d * .63, 2.4, .3, 2.4, '#ffffff', 0, Math.PI / 2); for (let i = -14; i <= 14; i++) if (Math.abs(i) > 2) { B(i * w / 30, 1, d * .43, 3, 3.4, .15, '#4a6070'); B(i * w / 30, 5.4, d * .43, 2.4, 2.4, .15, '#4a6070'); } },
  buudien(B, G, w, d) { B(0, 0, 0, w, 19, d * .8, '#ece7da'); for (let f = 0; f < 5; f++) for (let i = 0; i < Math.floor(w / 4); i++) B((i - Math.floor(w / 8)) * 4, 1.4 + f * 3.6, d * .4 + .06, 2.6, 2.1, .1, '#52728a'); B(0, 0, d * .3, 11, 26, d * .3, '#f6f2e8'); G(UNIT_CYL, 0, 22.5, d * .46, 5, .3, 5, '#ffffff', 0, Math.PI / 2); B(0, 22.5, d * .47, .25, 1.9, .1, '#222'); B(.6, 22.4, d * .47, 1.4, .25, .1, '#222'); B(0, 26, d * .3, 1, 5, 1, '#c8ccd0'); },
  plaza(B, G, w, d) { B(0, 0, 0, w, 21, d * .9, '#f4ead2'); for (let i = 0; i < Math.floor(w / 5); i++) for (let f = 0; f < 5; f++) B((i - Math.floor(w / 10)) * 5, 1 + f * 4.1, d * .45 + .06, 3.2, 3, .12, f ? '#4f6c84' : '#ffe9b8'); B(0, 21, 0, w + 1, 1, d * .95, '#fff6e4'); for (const s of [-1, 1]) { G(UNIT_CYL, s * w * .47, 12, d * .4, 9, 24, 9, '#f4ead2'); G(UNIT_SPH2, s * w * .47, 24, d * .4, 9, 8, 9, '#59636f'); } },
  but(B, G) { for (let i = 0; i < 5; i++) B(0, i * 2, 0, 3.2 - i * .5, 2, 3.2 - i * .5, i % 2 ? '#a89f8e' : '#b8ae9c'); G(UNIT_CONE, 0, 11.2, 0, .6, 2.4, .6, '#8a8272'); },
};
