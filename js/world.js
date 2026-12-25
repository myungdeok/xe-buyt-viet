// Dựng thế giới: đường, địa hình, nhà cửa, cây, trạm xe, cảnh đặc trưng từng tỉnh
import * as THREE from 'three';
import { Batch, toon, canvas, canvasTex, roundRect, fitText, shade, makeNoise, FONT,
  UNIT_BOX, UNIT_CYL, UNIT_CYL6, UNIT_CONE, UNIT_CONE4, UNIT_SPH, UNIT_SPH0, UNIT_SPH2, UNIT_PLANE, PRISM } from './gfx.js';
import { buildAtlas } from './atlas.js';
import { rng } from './data.js';

export const ROAD_HALF = 4.2;   // nửa bề rộng lòng đường
export const SIDEWALK = 3.2;    // vỉa hè
export const LANE = 1.9;        // tâm làn phải

const CHUNK = 140;

// Batch chia theo ô lưới để camera chỉ vẽ phần nhìn thấy
class Chunked {
  constructor() { this.map = new Map(); }
  get(x, z) {
    const k = Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK);
    let b = this.map.get(k);
    if (!b) { b = new Batch(); this.map.set(k, b); }
    return b;
  }
  meshes(mat, shadow = true) {
    const out = [];
    for (const b of this.map.values()) if (b.count) out.push(b.mesh(mat, shadow));
    return out;
  }
}

export function buildWorld(map, quality) {
  const rand = rng(map.shape.seed * 7919 + 1);
  const noise = makeNoise(map.shape.seed);
  const root = new THREE.Group();
  const W = { map, root, colliders: [], stops: [], animated: [], lights: [], glowMats: [] };
  const hi = quality !== 'low';

  // ========== 1. TUYẾN ĐƯỜNG ==========
  const sh = map.shape;
  const pts = [];
  for (let i = 0; i < sh.n; i++) {
    const a = (i / sh.n) * Math.PI * 2;
    let x, z;
    const c = Math.cos(a), s = Math.sin(a);
    if (sh.type === 'rect') {
      const p = 0.28; // siêu elip vuông vức
      x = sh.rx * Math.sign(c) * Math.pow(Math.abs(c), p);
      z = sh.rz * Math.sign(s) * Math.pow(Math.abs(s), p);
    } else { x = sh.rx * c; z = sh.rz * s; }
    const wob = sh.type === 'blob' ? (noise(i * 0.7, 3.3) - 0.5) * 2 * sh.wobble : (rand() - 0.5) * sh.wobble;
    const len = Math.hypot(x, z) || 1;
    x += (x / len) * wob; z += (z / len) * wob;
    pts.push(new THREE.Vector3(x, 0, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  const total = curve.getLength();
  const N = Math.floor(total / 2);
  const P = { x: new Float32Array(N), z: new Float32Array(N), y: new Float32Array(N), tx: new Float32Array(N), tz: new Float32Array(N), s: new Float32Array(N), n: N, len: total };
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    const u = i / N;
    curve.getPointAt(u, tmp); curve.getTangentAt(u, tmp2);
    P.x[i] = tmp.x; P.z[i] = tmp.z; P.s[i] = u * total;
    const tl = Math.hypot(tmp2.x, tmp2.z) || 1;
    P.tx[i] = tmp2.x / tl; P.tz[i] = tmp2.z / tl;
  }
  // chiều quay: muốn đi theo chiều kim đồng hồ khi nhìn từ trên → bên phải là phía ngoài vòng
  let area = 0;
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; area += P.x[i] * P.z[j] - P.x[j] * P.z[i]; }
  W.rightIsOutside = area > 0; // (x,z) với z hướng xuống màn hình

  // vùng đặc biệt
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9, cx = 0, cz = 0;
  for (let i = 0; i < N; i++) { minX = Math.min(minX, P.x[i]); maxX = Math.max(maxX, P.x[i]); minZ = Math.min(minZ, P.z[i]); maxZ = Math.max(maxZ, P.z[i]); cx += P.x[i]; cz += P.z[i]; }
  cx /= N; cz /= N;
  W.bounds = { minX, maxX, minZ, maxZ, cx, cz };
  const F = new Set(map.features);
  const zones = []; // vùng cấm xây {type, test(x,z,pad)}
  // hồ trung tâm
  let lake = null;
  if (F.has('lakeCenter')) {
    let dmin = 1e9;
    for (let i = 0; i < N; i++) dmin = Math.min(dmin, Math.hypot((P.x[i] - cx) / ((maxX - minX) / 2), (P.z[i] - cz) / ((maxZ - minZ) / 2)));
    lake = { x: cx, z: cz, rx: (maxX - minX) / 2 * 0.42, rz: (maxZ - minZ) / 2 * 0.38 };
    zones.push((x, z, p) => ((x - lake.x) / (lake.rx + p + 14)) ** 2 + ((z - lake.z) / (lake.rz + p + 14)) ** 2 < 1);
  }
  const inLake = (x, z) => lake && ((x - lake.x) / lake.rx) ** 2 + ((z - lake.z) / lake.rz) ** 2 < 1;
  // sông / biển
  let river = null, sea = null;
  if (F.has('riverSouth')) river = { axis: 'z', c: maxZ + 42, hw: 26 };
  if (F.has('riverEast')) river = { axis: 'x', c: maxX + 48, hw: 34 };
  if (F.has('dragonBridge')) river = { axis: 'x', c: minX + (maxX - minX) * 0.3, hw: 28, bridge: true };
  if (F.has('seaEast')) sea = { x: maxX + 34 };
  const riverDist = (x, z) => river ? Math.abs((river.axis === 'x' ? x : z) - river.c) - river.hw : 1e9;
  if (river) zones.push((x, z, p) => riverDist(x, z) < p + 6);
  if (sea) zones.push((x, z, p) => x > sea.x - 6 - p);

  // độ cao đường (đồi)
  const hills = map.hills || 0;
  const terrainRaw = (x, z) => hills ? (noise(x / 160 + 40, z / 160 + 40) - 0.5) * 2 * hills : 0;
  for (let i = 0; i < N; i++) P.y[i] = terrainRaw(P.x[i], P.z[i]);
  // làm mượt độ dốc
  for (let pass = 0; pass < 6; pass++) {
    const c = P.y.slice();
    for (let i = 0; i < N; i++) {
      let s = 0;
      for (let k = -12; k <= 12; k++) s += c[(i + k + N) % N];
      P.y[i] = s / 25;
    }
  }
  // cầu: nâng đường lên khi qua sông
  if (river && river.bridge) {
    for (let i = 0; i < N; i++) {
      const d = riverDist(P.x[i], P.z[i]);
      if (d < 70) { const t = Math.min(1, Math.max(0, (70 - d) / 60)); P.y[i] += 3.2 * (t * t * (3 - 2 * t)); }
    }
  }
  W.path = P;

  // ========== tra cứu nhanh điểm đường gần nhất ==========
  const GRID = 24, grid = new Map();
  const gk = (gx, gz) => gx * 73856093 ^ gz * 19349663;
  for (let i = 0; i < N; i++) {
    const k = gk(Math.floor(P.x[i] / GRID), Math.floor(P.z[i] / GRID));
    let a = grid.get(k); if (!a) { a = []; grid.set(k, a); } a.push(i);
  }
  const res = { i: 0, d: 0, lat: 0, y: 0 };
  W.nearest = (x, z, out = res, range = 2) => {
    const gx = Math.floor(x / GRID), gz = Math.floor(z / GRID);
    let best = -1, bd = 1e18;
    const r = range;
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const arr = grid.get(gk(gx + a, gz + b)); if (!arr) continue;
      for (const i of arr) { const dx = P.x[i] - x, dz = P.z[i] - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } }
    }
    if (best < 0) { out.i = 0; out.d = 999; out.lat = 999; out.y = 0; return out; }
    // nội suy giữa 2 điểm
    const i = best, j = (i + 1) % N, h = (i - 1 + N) % N;
    const dx = x - P.x[i], dz = z - P.z[i];
    const along = dx * P.tx[i] + dz * P.tz[i];
    const lat = dx * -P.tz[i] + dz * P.tx[i]; // >0: bên phải chiều chạy
    out.i = i; out.lat = lat; out.d = Math.abs(lat); out.along = along;
    const k2 = along >= 0 ? j : h, t = Math.min(1, Math.abs(along) / 2);
    out.y = P.y[i] + (P.y[k2] - P.y[i]) * t;
    out.s = (P.s[i] + along + total) % total;
    return out;
  };
  const tmpN = { i: 0, d: 0, lat: 0, y: 0 };
  // độ cao mặt đất (cùng công thức với lưới địa hình)
  const groundH = (x, z) => {
    const r = W.nearest(x, z, tmpN, 2);
    let h = terrainRaw(x, z);
    const edge = ROAD_HALF + SIDEWALK + 2;
    if (r.d < 90) {
      const t = r.d <= edge ? 0 : Math.min(1, (r.d - edge) / 45);
      const ry = r.y - (r.d <= ROAD_HALF ? 0.02 : 0.02);
      h = ry + (h - ry) * (t * t * (3 - 2 * t));
    }
    if (lake) { const q = ((x - lake.x) / lake.rx) ** 2 + ((z - lake.z) / lake.rz) ** 2; if (q < 1.15) h = Math.min(h, -2.4 * (1.15 - q) / 0.3 + 0.2 * 0); }
    if (river) { const d = riverDist(x, z); if (d < 8) { const t = Math.min(1, (8 - d) / 10); const bridgeRoad = river.bridge && r.d < ROAD_HALF + SIDEWALK + 1; if (!bridgeRoad || true) h = Math.min(h, h * (1 - t) - 4 * t); } }
    if (sea) { if (x > sea.x - 34) { const t = Math.min(1, (x - (sea.x - 34)) / 60); h = Math.min(h, -0.2 - t * 4); } }
    return h;
  };
  W.groundH = groundH;
  W.heightAt = (x, z) => {
    const r = W.nearest(x, z, tmpN, 2);
    if (r.d < ROAD_HALF + SIDEWALK + 3.5) return r.y;
    return groundH(x, z);
  };
  W.isFree = (x, z, rad) => {
    const r = W.nearest(x, z, tmpN, 2);
    if (r.d < ROAD_HALF + SIDEWALK + rad) return false;
    for (const zf of zones) if (zf(x, z, rad)) return false;
    return true;
  };

  // ========== 2. ĐỊA HÌNH ==========
  const M = 260;
  const gx0 = minX - M, gx1 = Math.max(maxX + M, sea ? sea.x + 400 : 0), gz0 = minZ - M, gz1 = maxZ + M;
  W.worldBox = { gx0, gx1, gz0, gz1 };
  {
    const step = quality === 'high' ? 4 : quality === 'mid' ? 5 : 7;
    const nx = Math.ceil((gx1 - gx0) / step), nz = Math.ceil((gz1 - gz0) / step);
    const geo = new THREE.PlaneGeometry(gx1 - gx0, gz1 - gz0, nx, nz);
    geo.rotateX(-Math.PI / 2);
    geo.translate((gx0 + gx1) / 2, 0, (gz0 + gz1) / 2);
    const pos = geo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const g1 = new THREE.Color(map.ground), g2 = new THREE.Color(map.ground2), sand = new THREE.Color('#f2dca0'), mud = new THREE.Color('#9b8a62'), cc = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      let h = groundH(x, z);
      // núi xa
      const far = Math.max(Math.max(minX - x, x - maxX, minZ - z, z - maxZ, 0) - 90, 0);
      if (far > 0 && !(sea && x > sea.x - 40)) h += Math.min(far, 160) * 0.35 * (0.6 + noise(x / 90, z / 90));
      if (F.has('mountainsNorth') && z < minZ - 60 && !(sea && x > sea.x)) h += (minZ - 60 - z) * 0.5 * (0.5 + noise(x / 60, z / 60));
      pos.setY(i, h);
      const nv = noise(x / 25 + 7, z / 25 + 3);
      cc.copy(g1).lerp(g2, nv);
      if (sea && x > sea.x - 40) cc.copy(sand);
      if (river && riverDist(x, z) < 4) cc.lerp(mud, 0.6);
      if (lake && ((x - lake.x) / lake.rx) ** 2 + ((z - lake.z) / lake.rz) ** 2 < 1.05) cc.lerp(mud, 0.5);
      if (h > 30) cc.lerp(new THREE.Color('#6f8f6a'), 0.3);
      cols[i * 3] = cc.r; cols[i * 3 + 1] = cc.g; cols[i * 3 + 2] = cc.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, toon('#ffffff', { vertexColors: true }));
    ground.receiveShadow = true;
    root.add(ground);
  }

  // ========== 3. NƯỚC ==========
  const waterMat = new THREE.ShaderMaterial({
    uniforms: { uFog: { value: new THREE.Color(map.fog[0]) }, uFN: { value: map.fog[1] }, uFF: { value: map.fog[2] }, uTime: { value: 0 }, uCol: { value: new THREE.Color(map.lakeColor) }, uDeep: { value: new THREE.Color(map.lakeColor).multiplyScalar(0.6) }, uSky: { value: new THREE.Color(map.sky.bottom) }, uNight: { value: map.night ? 1 : 0 } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uFog; uniform float uFN; uniform float uFF; uniform float uTime; uniform vec3 uCol; uniform vec3 uDeep; uniform vec3 uSky; uniform float uNight; varying vec3 vW;
      void main(){
        float w = sin(vW.x*.18+uTime*1.3)*sin(vW.z*.21-uTime*1.1)+sin((vW.x+vW.z)*.07+uTime*.6);
        vec3 c = mix(uDeep,uCol,.55+.25*w);
        float spark = smoothstep(.93,1.,sin(vW.x*.9+uTime*2.)*sin(vW.z*.8-uTime*1.7));
        c += spark*mix(vec3(.9),vec3(1.,.8,.5),uNight)*.55;
        vec3 V = normalize(cameraPosition - vW);
        float fr = pow(1.-max(V.y,0.),3.);
        c = mix(c,uSky,fr*.55);
        float fd = length(cameraPosition - vW); c = mix(c, uFog, smoothstep(uFN, uFF, fd));
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  W.waterMat = waterMat;
  if (lake) {
    const g = new THREE.CircleGeometry(1, 64); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, waterMat); m.scale.set(lake.rx * 1.08, 1, lake.rz * 1.08); m.position.set(lake.x, -0.35, lake.z);
    root.add(m);
  }
  if (river) {
    const len = river.axis === 'x' ? (gz1 - gz0) : (gx1 - gx0);
    const g = new THREE.PlaneGeometry(river.axis === 'x' ? river.hw * 2 + 20 : len, river.axis === 'x' ? len : river.hw * 2 + 20); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, waterMat);
    if (river.axis === 'x') m.position.set(river.c, -1.6, (gz0 + gz1) / 2); else m.position.set((gx0 + gx1) / 2, -1.6, river.c);
    root.add(m);
  }
  if (sea) {
    const g = new THREE.PlaneGeometry(2400, 3000); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, waterMat); m.position.set(sea.x + 1180, -1.2, (gz0 + gz1) / 2);
    root.add(m);
    // sóng bọt trắng
    const fg = new THREE.PlaneGeometry(6, gz1 - gz0); fg.rotateX(-Math.PI / 2);
    const foam = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.65 }));
    foam.position.set(sea.x + 26, -1.12, (gz0 + gz1) / 2); root.add(foam);
    W.animated.push(t => { foam.position.x = sea.x + 25 + Math.sin(t * 0.8) * 2.5; foam.material.opacity = 0.45 + Math.sin(t * 0.8) * 0.2; });
  }
  W.water = { lake, river, sea, inLake, riverDist };

  // ========== 4. MẶT ĐƯỜNG ==========
  const atlas = buildAtlas(map, rand);
  const roadTex = makeRoadTex(map);
  const stopS = [];
  {
    const nst = map.stops.length;
    for (let k = 0; k < nst; k++) {
      let s = (k + 0.15 + (rand() - 0.5) * 0.25) / nst * total;
      // tránh cầu
      for (let tries = 0; tries < 20; tries++) {
        const i = Math.floor(s / total * N) % N;
        if (riverDist(P.x[i], P.z[i]) > 90 && !(sea && P.x[i] > sea.x - 70 && false)) break;
        s = (s + 25) % total;
      }
      stopS.push(s);
    }
  }
  const nearStop = (s, pad) => stopS.some(q => { const d = Math.abs(((s - q + total * 1.5) % total) - total / 2); return d < pad; });
  W.stopS = stopS;
  // ribbon
  {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const k = i % N;
      const rx = -P.tz[k], rz = P.tx[k];
      for (const side of [-1, 1]) {
        pos.push(P.x[k] + rx * ROAD_HALF * side, P.y[k] + 0.03, P.z[k] + rz * ROAD_HALF * side);
        uv.push(side < 0 ? 0 : 1, (i * 2) / 10);
      }
      if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, toon('#ffffff', { map: roadTex }));
    m.receiveShadow = true; root.add(m);
  }
  // vỉa hè (bỏ đoạn tại trạm để làm vịnh dừng xe)
  const swMat = toon('#ffffff', { map: makeSidewalkTex(map), side: THREE.DoubleSide });
  {
    const pos = [], uv = [], idx = [], nor = [];
    let v = 0;
    const H = 0.16;
    for (const side of [-1, 1]) {
      for (let i = 0; i < N; i++) {
        const k = i, j = (i + 1) % N;
        if (side > 0 && nearStop(P.s[k], 16)) continue;
        const q = [];
        for (const t of [k, j]) {
          const rx = -P.tz[t] * side, rz = P.tx[t] * side;
          q.push([P.x[t] + rx * ROAD_HALF, P.y[t], P.z[t] + rz * ROAD_HALF, P.x[t] + rx * (ROAD_HALF + SIDEWALK), P.z[t] + rz * (ROAD_HALF + SIDEWALK)]);
        }
        // mặt trên
        const [a, b] = q;
        pos.push(a[0], a[1] + H, a[2], a[3], a[1] + H, a[4], b[0], b[1] + H, b[2], b[3], b[1] + H, b[4]);
        uv.push(0, i * 0.5, 1, i * 0.5, 0, i * 0.5 + 0.5, 1, i * 0.5 + 0.5);
        nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
        if (side > 0) idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); else idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        v += 4;
        // bó vỉa
        pos.push(a[0], a[1], a[2], a[0], a[1] + H, a[2], b[0], b[1], b[2], b[0], b[1] + H, b[2]);
        uv.push(0.98, 0, 1, 0, 0.98, 0.1, 1, 0.1);
        const nx = P.tz[k] * side, nz = -P.tx[k] * side;
        nor.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
        if (side > 0) idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); else idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
        v += 4;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, swMat); m.receiveShadow = true; root.add(m);
  }

  // ========== 5. NHÀ CỬA, CÂY, ĐỒ VẬT ==========
  const solid = new Chunked();     // mọi thứ dùng atlas (nhà, cây, cột...)
  const glow = new Chunked();      // vật phát sáng (đèn lồng, đèn đường ban đêm)
  const atlasMat = toon('#ffffff', { map: atlas.tex, vertexColors: true });
  if (atlas.emis) { atlasMat.emissiveMap = atlas.emis; atlasMat.emissive = new THREE.Color('#ffffff'); atlasMat.emissiveIntensity = 1.0; }
  const WHITE = atlas.tiles.white;
  const B = (x, z) => solid.get(x, z);
  const box = (x, y, z, w, h, d, col, ry = 0) => B(x, z).geo(UNIT_BOX, x, y + h / 2, z, w, h, d, col, ry, 0, 0, WHITE);
  const geo = (g, x, y, z, sx, sy, sz, col, ry = 0, rx = 0, rz = 0) => B(x, z).geo(g, x, y, z, sx, sy, sz, col, ry, rx, rz, WHITE);
  const glowGeo = (g, x, y, z, sx, sy, sz, col, ry = 0, rx = 0, rz = 0) => glow.get(x, z).geo(g, x, y, z, sx, sy, sz, col, ry, rx, rz);
  const plane = (x, y, z, w, h, ry, uvRect, col = '#ffffff') => B(x, z).geo(UNIT_PLANE, x, y + h / 2, z, w, h, 1, col, ry, 0, 0, uvRect);
  const addCircle = (x, z, r) => W.colliders.push({ t: 0, x, z, r });
  const addBox = (x, z, hw, hd, ry) => W.colliders.push({ t: 1, x, z, hw, hd, c: Math.cos(ry), s: Math.sin(ry), r: Math.hypot(hw, hd) });
  W.helpers = { box, geo, glowGeo, addCircle, addBox };

  // ---- Cây ----
  const tree = (type, x, z, sc = 1, collide = true) => {
    const y = groundH(x, z) - 0.1;
    const ry = rand() * 6.28;
    if (type === 'pine') {
      const h = (8 + rand() * 6) * sc;
      geo(UNIT_CYL6, x, y + h * 0.15, z, 0.5 * sc, h * 0.3, 0.5 * sc, '#6b4a2f');
      const gcol = ['#2f6b4a', '#2a5f45', '#3a7a52'][Math.floor(rand() * 3)];
      for (let k = 0; k < 4; k++) geo(UNIT_CONE, x, y + h * (0.32 + k * 0.17), z, (3.6 - k * 0.75) * sc, h * 0.32, (3.6 - k * 0.75) * sc, shade(gcol, k * 0.03), ry + k);
    } else if (type === 'palm') {
      const h = (7 + rand() * 4) * sc, lean = (rand() - 0.5) * 0.5;
      for (let k = 0; k < 5; k++) geo(UNIT_CYL6, x + lean * k * 0.6, y + k * h / 5 + h / 10, z, 0.45 * sc, h / 5 + 0.1, 0.45 * sc, k % 2 ? '#a8865a' : '#8f6f48', 0, 0, lean * 0.3);
      const tx = x + lean * 3, ty = y + h;
      for (let k = 0; k < 7; k++) {
        const a = k / 7 * 6.28 + ry;
        geo(UNIT_BOX, tx + Math.cos(a) * 1.6 * sc, ty - 0.3, z + Math.sin(a) * 1.6 * sc, 3.6 * sc, 0.12, 0.9 * sc, k % 2 ? '#3fa34d' : '#2f8f3f', -a, 0, -0.45);
      }
      geo(UNIT_SPH, tx, ty, z, 0.8, 0.8, 0.8, '#6b4a2f');
    } else if (type === 'willow') {
      const h = 5 * sc;
      geo(UNIT_CYL6, x, y + h / 2, z, 0.6 * sc, h, 0.6 * sc, '#6b4a2f');
      geo(UNIT_SPH, x, y + h + 1, z, 5 * sc, 3.4 * sc, 5 * sc, '#8cc152');
      for (let k = 0; k < 10; k++) { const a = k / 10 * 6.28 + ry; geo(UNIT_SPH0, x + Math.cos(a) * 2.2 * sc, y + h - 0.4, z + Math.sin(a) * 2.2 * sc, 1.1 * sc, 3.4 * sc, 1.1 * sc, k % 2 ? '#a6d65e' : '#94c850', a); }
    } else if (type === 'dau') {
      const h = 14 * sc;
      geo(UNIT_CYL6, x, y + h / 2, z, 0.7 * sc, h, 0.7 * sc, '#8a7560');
      geo(UNIT_SPH, x, y + h + 1, z, 5 * sc, 3.6 * sc, 5 * sc, '#3f8f45');
      geo(UNIT_SPH, x + 1.5, y + h - 0.5, z + 1, 3 * sc, 2.4 * sc, 3 * sc, '#4aa050');
    } else if (type === 'bougain' || type === 'daquy') {
      const col = type === 'daquy' ? '#ffcf1f' : '#ff4f9a';
      geo(UNIT_SPH, x, y + 1.1 * sc, z, 3 * sc, 2.2 * sc, 3 * sc, '#3f8f45');
      for (let k = 0; k < 7; k++) geo(UNIT_SPH0, x + (rand() - 0.5) * 2.4 * sc, y + (1.2 + rand() * 1.1) * sc, z + (rand() - 0.5) * 2.4 * sc, 0.9 * sc, 0.9 * sc, 0.9 * sc, col);
      collide = false;
    } else {
      // bàng / phượng / anh đào: tán tròn nhiều lớp
      const h = (4 + rand() * 2) * sc;
      geo(UNIT_CYL6, x, y + h / 2, z, 0.55 * sc, h, 0.55 * sc, '#6b4a2f');
      const cols = type === 'phuong' ? ['#3f8f45', '#ff4a2a', '#ff6a3a'] : type === 'cherry' ? ['#ffb7d0', '#ff9ac0', '#ffd0e0'] : ['#3f9a45', '#4aab50', '#36883e'];
      geo(UNIT_SPH, x, y + h + 0.8 * sc, z, 5.4 * sc, 2.6 * sc, 5.4 * sc, cols[0], ry);
      geo(UNIT_SPH, x + 0.4, y + h + 2.2 * sc, z - 0.3, 3.8 * sc, 2.2 * sc, 3.8 * sc, cols[1], ry);
      geo(UNIT_SPH, x - 0.3, y + h + 3.3 * sc, z + 0.2, 2.2 * sc, 1.6 * sc, 2.2 * sc, cols[2], ry);
    }
    if (collide) addCircle(x, z, 0.5 * sc);
  };
  W.tree = tree;
  const pickTree = () => map.trees[Math.floor(rand() * map.trees.length)];

  // ---- Đèn đường ----
  const lampPositions = [];
  const lamp = (x, z, yaw) => {
    const y = groundH(x, z);
    const ax = Math.sin(yaw), az = Math.cos(yaw);
    geo(UNIT_CYL6, x, y + 3.5, z, 0.22, 7, 0.22, '#4a4f5a');
    geo(UNIT_BOX, x + ax * 0.9, y + 6.9, z + az * 0.9, 0.14, 0.14, 1.9, '#4a4f5a', yaw);
    const hx = x + ax * 1.8, hz = z + az * 1.8;
    if (map.night) glowGeo(UNIT_SPH2, hx, y + 6.7, hz, 0.9, 0.45, 0.9, '#ffe7a8');
    else geo(UNIT_SPH2, hx, y + 6.7, hz, 0.9, 0.45, 0.9, '#f4f0e0');
    lampPositions.push([hx, y, hz]);
    addCircle(x, z, 0.3);
  };

  // ---- Người ngồi bán hàng, ghế nhựa (trang trí vỉa hè) ----
  const stool = (x, z) => {
    const y = groundH(x, z) + 0.15;
    const c = ['#e8452c', '#1e6fd9', '#2fa84f'][Math.floor(rand() * 3)];
    geo(UNIT_CYL, x, y + 0.2, z, 0.4, 0.4, 0.4, c);
  };

  // ---- Nhà ----
  const kind = map.buildings.kind;
  const floorH = kind === 'tower' || kind === 'hotel' ? 3.3 : 3.4;
  const house = (x, z, yaw, w, d, floors) => {
    const y0 = groundH(x, z) - 0.2;
    const f = atlas.tiles.floor, sp = atlas.tiles.shop;
    const fv = f[Math.floor(rand() * f.length)];
    const wall = fv.wall;
    const side = shade(wall, -0.08), roofC = kind === 'oldhouse' ? '#9a4a2a' : kind === 'villa' ? ['#c0533a', '#4a6a8a', '#6a4a3a', '#3a5a4a'][Math.floor(rand() * 4)] : shade(wall, -0.2);
    const H = floors * floorH;
    // khối nhà
    box(x, y0, z, w, H, d, side, yaw);
    // mặt tiền: chia cột x tầng
    const fx = Math.sin(yaw), fz = Math.cos(yaw);   // hướng ra đường (mặt tiền)
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);  // ngang mặt tiền
    const cols = Math.max(1, Math.round(w / (kind === 'tower' ? 6 : 5)));
    const cw = w / cols;
    const shopT = sp[Math.floor(rand() * sp.length)];
    for (let fl = 0; fl < floors; fl++) {
      for (let c = 0; c < cols; c++) {
        const off = -w / 2 + cw * (c + 0.5);
        const px = x + fx * (d / 2 + 0.02) + rx * off, pz = z + fz * (d / 2 + 0.02) + rz * off;
        const tile = fl === 0 ? (c === 0 || cols < 3 || rand() < 0.5 ? shopT : sp[Math.floor(rand() * sp.length)]) : fv;
        plane(px, y0 + fl * floorH + 0.2, pz, cw, floorH, yaw, tile.uv);
      }
      // ban công / mái hiên
      if (fl > 0 && (kind === 'tube' || kind === 'hotel')) box(x + fx * (d / 2 + 0.5), y0 + fl * floorH, z + fz * (d / 2 + 0.5), w * 0.96, 0.18, 1.0, '#e8e2d6', yaw);
    }
    if (kind === 'oldhouse' || kind === 'tube') {
      // mái hiên tầng trệt
      box(x + fx * (d / 2 + 0.7), y0 + floorH - 0.1, z + fz * (d / 2 + 0.7), w, 0.12, 1.4, kind === 'oldhouse' ? '#7a3a1a' : ['#e8452c', '#1e6fd9', '#2fa84f', '#f5b700'][Math.floor(rand() * 4)], yaw);
    }
    // mái
    if (kind === 'oldhouse') {
      B(x, z).geo(PRISM, x, y0 + H, z, d + 1, 2.4, w + 1.2, roofC, yaw + Math.PI / 2, 0, 0, WHITE);
      // đèn lồng dưới hiên
      for (let k = 0; k < 2; k++) {
        const off = (k ? 1 : -1) * w * 0.3;
        const lx = x + fx * (d / 2 + 1.2) + rx * off, lz = z + fz * (d / 2 + 1.2) + rz * off;
        const lc = ['#ff3a2a', '#ffb02a', '#ff5a8a', '#ffd23f'][Math.floor(rand() * 4)];
        glowGeo(UNIT_SPH2, lx, y0 + floorH - 0.9, lz, 0.7, 0.9, 0.7, lc);
      }
    } else if (kind === 'villa') {
      const g = rand() < 0.5 ? UNIT_CONE4 : PRISM;
      if (g === PRISM) B(x, z).geo(PRISM, x, y0 + H, z, d + 0.8, 3.4, w + 0.8, roofC, yaw + Math.PI / 2, 0, 0, WHITE);
      else B(x, z).geo(UNIT_CONE4, x, y0 + H + 2, z, Math.max(w, d) * 1.45, 4, Math.max(w, d) * 1.45, roofC, yaw + Math.PI / 4, 0, 0, WHITE);
      box(x + rx * w * 0.25, y0 + H, z + rz * w * 0.25, 0.8, 3.2, 0.8, '#b8a89a', yaw);
    } else {
      // mái bằng: tường chắn + bồn nước inox
      box(x, y0 + H, z, w, 0.5, d, shade(wall, -0.15), yaw);
      if (rand() < 0.6 && kind !== 'tower') { geo(UNIT_CYL, x - rx * w * 0.2, y0 + H + 1.1, z - rz * w * 0.2, 1.3, 1.6, 1.3, '#d8dde2', 0, 0, Math.PI / 2); }
      if (kind === 'tube' && rand() < 0.5) box(x - fx * d * 0.25, y0 + H, z - fz * d * 0.25, w * 0.7, 2.6, d * 0.35, wall, yaw);
      if (kind === 'tower' && floors > 12) {
        box(x, y0 + H, z, w * 0.5, 3, d * 0.5, '#3a4458', yaw);
        if (map.night) glowGeo(UNIT_SPH2, x, y0 + H + 3.4, z, 0.6, 0.6, 0.6, '#ff3030');
      }
      if (kind === 'tower' && F.has('neon') && rand() < 0.55) {
        // biển neon dọc
        const nc = ['#ff3ab0', '#3af0ff', '#ffd23f', '#7a5aff', '#3aff7a'][Math.floor(rand() * 5)];
        const ny = y0 + floorH * 1.3 + rand() * Math.min(H * 0.5, 20);
        glowGeo(UNIT_BOX, x + fx * (d / 2 + 0.4) + rx * (w / 2 - 0.6), ny + 3, z + fz * (d / 2 + 0.4) + rz * (w / 2 - 0.6), 0.5, 6, 0.3, nc, yaw);
      }
    }
    addBox(x, z, w / 2, d / 2, yaw);
  };

  // ---- Dãy nhà dọc tuyến ----
  const sideStreets = [];
  if (F.has('sideStreets')) {
    let s = 60;
    let k = 0;
    while (s < total - 40) {
      if (!nearStop(s, 40)) sideStreets.push({ s, side: k % 2 ? 1 : -1 });
      s += 110 + rand() * 60; k++;
    }
  }
  const nearSide = (s, side, pad) => sideStreets.some(q => q.side === side && Math.abs(((s - q.s + total * 1.5) % total) - total / 2) < pad);
  W.sideStreets = sideStreets;

  const fl = map.buildings.floors;
  const tmpR = { i: 0, d: 0, lat: 0, y: 0 };
  for (const side of [1, -1]) {
    let s = 0;
    // phía trong vòng và gần hồ: công viên nhiều cây hơn
    while (s < total) {
      const i = Math.floor(s / total * N) % N;
      const rx = -P.tz[i] * side, rz = P.tx[i] * side;
      const big = kind === 'tower' || kind === 'hotel';
      let w = big ? 12 + rand() * 10 : kind === 'villa' ? 8 + rand() * 4 : kind === 'oldhouse' ? 6 + rand() * 3 : 4 + rand() * 2.5;
      const d = big ? 12 + rand() * 10 : kind === 'villa' ? 8 + rand() * 4 : 10 + rand() * 5;
      let floors = fl[0] + Math.floor(Math.pow(rand(), big ? 1.6 : 1) * (fl[1] - fl[0] + 1));
      const setback = ROAD_HALF + SIDEWALK + (kind === 'villa' ? 5 + rand() * 6 : 0.6) + d / 2;
      const x = P.x[i] + rx * setback, z = P.z[i] + rz * setback;
      const yaw = Math.atan2(-rx, -rz); // mặt tiền nhìn về đường
      const skip = nearStop(s, side > 0 ? 18 : 6) || nearSide(s, side, 9 + w / 2);
      // kiểm tra các góc
      let ok = !skip;
      if (ok) {
        const ax = Math.cos(yaw), az = -Math.sin(yaw), bx = Math.sin(yaw), bz = Math.cos(yaw);
        for (const [u, v] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const qx = x + ax * u * w / 2 + bx * v * d / 2, qz = z + az * u * w / 2 + bz * v * d / 2;
          W.nearest(qx, qz, tmpR, 2);
          if (tmpR.d < ROAD_HALF + SIDEWALK + 0.4) { ok = false; break; }
          for (const zf of zones) if (zf(qx, qz, 0)) { ok = false; break; }
          if (!ok) break;
        }
      }
      // vùng công viên quanh hồ: chỉ trồng cây
      const insideLakePark = lake && side === (W.rightIsOutside ? -1 : 1);
      if (ok && insideLakePark) ok = false;
      if (ok) {
        if (kind === 'villa' && rand() < 0.25) {
          // khoảng vườn
          tree(pickTree(), x, z, 1); tree(pickTree(), x + rx * 6, z + rz * 6, 1.1);
        } else {
          house(x, z, yaw, w, d, floors);
          // dãy thứ 2 phía sau
          if (rand() < (big ? 0.6 : 0.75)) {
            const d2 = d * (0.8 + rand() * 0.4), f2 = Math.min(fl[1] + 2, floors + 1 + Math.floor(rand() * 3));
            const x2 = x + rx * (d / 2 + d2 / 2 + 1.5), z2 = z + rz * (d / 2 + d2 / 2 + 1.5);
            if (W.isFree(x2, z2, Math.max(w, d2) / 2)) house(x2, z2, yaw, w * (0.9 + rand() * 0.2), d2, f2);
          }
        }
      } else if (!skip && !insideLakePark) {
        if (W.isFree(x, z, 2)) tree(pickTree(), x, z, 1 + rand() * 0.3);
      }
      s += w + (big ? 2 + rand() * 4 : kind === 'villa' ? 3 + rand() * 5 : 0.15);
    }
  }

  // ---- Cây vỉa hè + đèn đường + đồ vỉa hè ----
  {
    let s = 5;
    let k = 0;
    while (s < total) {
      const i = Math.floor(s / total * N) % N;
      for (const side of [1, -1]) {
        if (nearStop(s, side > 0 ? 18 : 2) || nearSide(s, side, 6)) continue;
        const rx = -P.tz[i] * side, rz = P.tx[i] * side;
        const yaw = Math.atan2(-rx, -rz);
        const ox = P.x[i] + rx * (ROAD_HALF + 0.9), oz = P.z[i] + rz * (ROAD_HALF + 0.9);
        if (riverDist(ox, oz) < 8) continue;
        if ((k + (side > 0 ? 0 : 1)) % 3 === 0) lamp(ox, oz, yaw);
        else if (k % 3 === 1 && rand() < 0.75 * map.treeDensity) {
          const tt = map.trees.includes('pine') && rand() < 0.5 ? 'cherry' : pickTree();
          tree(tt === 'pine' ? 'bang' : tt, P.x[i] + rx * (ROAD_HALF + 1.2), P.z[i] + rz * (ROAD_HALF + 1.2), 0.8 + rand() * 0.3);
        }
        if (rand() < 0.18 && kind !== 'tower') { for (let q = 0; q < 3; q++) stool(P.x[i] + rx * (ROAD_HALF + SIDEWALK - 0.8) + P.tx[i] * q, P.z[i] + rz * (ROAD_HALF + SIDEWALK - 0.8) + P.tz[i] * q); }
      }
      s += 13; k++;
    }
  }
  W.lampPositions = lampPositions;

  // ---- Phố nhánh ----
  for (const st of sideStreets) {
    const i = Math.floor(st.s / total * N) % N;
    const rx = -P.tz[i] * st.side, rz = P.tx[i] * st.side;
    const L = 60;
    const cx0 = P.x[i] + rx * (ROAD_HALF + L / 2), cz0 = P.z[i] + rz * (ROAD_HALF + L / 2);
    const yaw = Math.atan2(rx, rz);
    const y = (P.y[i] + groundH(cx0 + rx * 25, cz0 + rz * 25)) / 2;
    const g = new THREE.PlaneGeometry(7, L); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, toon('#ffffff', { map: roadTex.side }));
    m.position.set(cx0, y + 0.04, cz0); m.rotation.y = yaw; m.receiveShadow = true;
    root.add(m);
    // nhà hai bên phố nhánh
    for (const sd of [-1, 1]) {
      for (let q = 0; q < 4; q++) {
        const along = ROAD_HALF + SIDEWALK + 6 + q * 13;
        const ox = P.x[i] + rx * along + P.tx[i] * sd * 11, oz = P.z[i] + rz * along + P.tz[i] * sd * 11;
        if (W.isFree(ox, oz, 5) && kind !== 'villa') house(ox, oz, Math.atan2(-P.tx[i] * sd, -P.tz[i] * sd), 10, 7, fl[0] + Math.floor(rand() * 2));
      }
    }
  }

  // ---- Cây rải rác / rừng / công viên ----
  {
    const area = (gx1 - gx0) * (gz1 - gz0);
    const n = Math.floor(area / (kind === 'villa' ? 380 : 900) * map.treeDensity * (hi ? 1 : 0.6));
    for (let k = 0; k < n; k++) {
      const x = gx0 + 40 + rand() * (gx1 - gx0 - 80), z = gz0 + 40 + rand() * (gz1 - gz0 - 80);
      if (sea && x > sea.x - 30) continue;
      if (!W.isFree(x, z, 3)) continue;
      // tránh nhà: dùng lưới va chạm thô
      if (hitsAny(W.colliders, x, z, 3)) continue;
      tree(pickTree(), x, z, 0.9 + rand() * 0.6, false);
    }
  }
  // ---- Công viên quanh hồ ----
  if (lake) {
    for (let k = 0; k < 90; k++) {
      const a = rand() * 6.28, rr = 1.12 + rand() * 0.5;
      const x = lake.x + Math.cos(a) * lake.rx * rr, z = lake.z + Math.sin(a) * lake.rz * rr;
      W.nearest(x, z, tmpR, 2);
      if (tmpR.d < ROAD_HALF + SIDEWALK + 3) continue;
      if (inLake(x, z)) continue;
      tree(map.trees[k % map.trees.length], x, z, 0.9 + rand() * 0.5);
    }
    // ghế đá ven hồ
    for (let k = 0; k < 24; k++) {
      const a = k / 24 * 6.28, x = lake.x + Math.cos(a) * lake.rx * 1.08, z = lake.z + Math.sin(a) * lake.rz * 1.08;
      box(x, groundH(x, z), z, 1.8, 0.45, 0.6, '#c8c0b0', -a + Math.PI / 2);
    }
  }

  // ========== 6. CẢNH ĐẶC TRƯNG ==========
  if (F.has('turtleTower') && lake) {
    // Tháp Rùa trên đảo nhỏ
    const x = lake.x + lake.rx * 0.15, z = lake.z + lake.rz * 0.1;
    geo(UNIT_SPH, x, -0.6, z, 16, 3, 12, '#6fae55');
    const y = 0.4;
    const tc = '#e8dcc0';
    box(x, y, z, 6, 3.6, 5, tc); box(x, y + 3.6, z, 6.6, 0.3, 5.6, '#9a8a6a');
    box(x, y + 3.9, z, 4.4, 2.8, 3.6, tc); box(x, y + 6.7, z, 5, 0.3, 4.2, '#9a8a6a');
    box(x, y + 7, z, 2.6, 2.2, 2.2, tc);
    B(x, z).geo(UNIT_CONE4, x, y + 10.2, z, 3.6, 2, 3.2, '#9a8a6a', Math.PI / 4, 0, 0, WHITE);
    for (const [ox, oz] of [[-1.6, 2.52], [0, 2.52], [1.6, 2.52]]) box(x + ox, y + 0.4, z + oz, 0.9, 2.2, 0.1, '#6a5a4a');
    for (const [ox, oz] of [[-1.2, 1.82], [1.2, 1.82]]) box(x + ox, y + 4.3, z + oz, 0.8, 1.6, 0.1, '#6a5a4a');
    tree('willow', x - 5, z + 2, 0.7, false);
  }
  if (F.has('redBridge') && lake) {
    // Cầu Thê Húc đỏ + đền nhỏ
    const a = -0.9;
    const sx = lake.x + Math.cos(a) * lake.rx * 1.02, sz = lake.z + Math.sin(a) * lake.rz * 1.02;
    const ex = lake.x + Math.cos(a) * lake.rx * 0.62, ez = lake.z + Math.sin(a) * lake.rz * 0.62;
    const n = 14;
    const yaw = Math.atan2(ex - sx, ez - sz);
    const len = Math.hypot(ex - sx, ez - sz);
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, x = sx + (ex - sx) * t, z = sz + (ez - sz) * t;
      const y = 0.3 + Math.sin(t * Math.PI) * 2.4;
      box(x, y, z, 3, 0.35, len / n + 0.1, '#d8302a', yaw);
      box(x + Math.cos(yaw) * 1.4, y + 0.35, z - Math.sin(yaw) * 1.4, 0.15, 0.9, len / n, '#b8201a', yaw);
      box(x - Math.cos(yaw) * 1.4, y + 0.35, z + Math.sin(yaw) * 1.4, 0.15, 0.9, len / n, '#b8201a', yaw);
      if (k % 3 === 0) { box(x, -1, z, 0.5, y + 1, 0.5, '#9a1a14', yaw); }
    }
    geo(UNIT_SPH, ex, -0.6, ez, 18, 3, 14, '#6fae55');
    box(ex, 0.5, ez, 8, 3.2, 6, '#e8c890', yaw);
    B(ex, ez).geo(PRISM, ex, 3.7, ez, 7.4, 2.4, 9.4, '#8a3a24', yaw + Math.PI / 2, 0, 0, WHITE);
    box(ex, 0.5, ez + 0.01, 2, 2.4, 6.05, '#b8201a', yaw);
    tree('bang', ex + 5, ez + 4, 0.9, false); tree('bang', ex - 5, ez - 3, 1, false);
  }
  if (F.has('lanternStrings')) {
    let s = 20;
    while (s < total) {
      const i = Math.floor(s / total * N) % N;
      if (!nearStop(s, 14)) {
        const rx = -P.tz[i], rz = P.tx[i];
        const y = P.y[i] + 6.2;
        const span = (ROAD_HALF + SIDEWALK) * 2;
        // dây
        geo(UNIT_BOX, P.x[i], y + 0.6, P.z[i], 0.05, 0.05, span, '#3a2a1a', Math.atan2(rx, rz));
        const lc = ['#ff3a2a', '#ffb02a', '#ff5a8a', '#ffd23f', '#3ab0ff', '#9a5aff'];
        for (let q = 0; q < 9; q++) {
          const t = (q + 0.5) / 9 - 0.5;
          const sag = (0.25 - t * t) * 1.6;
          glowGeo(UNIT_SPH2, P.x[i] + rx * span * t, y + 0.2 - sag, P.z[i] + rz * span * t, 0.55, 0.75, 0.55, lc[(q + Math.floor(s)) % lc.length]);
        }
      }
      s += 26;
    }
  }
  if (F.has('coveredBridge')) {
    // Chùa Cầu: cầu có mái hồng trong khu phía trong
    const x = cx + (maxX - minX) * 0.12, z = cz;
    if (true) {
      const g = new THREE.PlaneGeometry(80, 10); g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, waterMat); m.position.set(x, -0.15, z); root.add(m);
      box(x, 0, z, 6, 1.2, 14, '#c88a5a');
      box(x, 1.2, z, 5.6, 2.6, 13.6, '#e86a8a');
      box(x, 1.4, z, 5.7, 1.4, 4, '#8a3a24');
      B(x, z).geo(PRISM, x, 3.8, z, 7, 2.2, 15, '#7a3a2a', 0, 0, 0, WHITE);
      glowGeo(UNIT_SPH2, x - 3.2, 3.2, z, 0.7, 0.9, 0.7, '#ff3a2a'); glowGeo(UNIT_SPH2, x + 3.2, 3.2, z, 0.7, 0.9, 0.7, '#ffd23f');
    }
  }
  if (F.has('boats') && river) {
    for (let k = 0; k < 10; k++) {
      const along = (rand() - 0.5) * (river.axis === 'x' ? (gz1 - gz0) : (gx1 - gx0)) * 0.6;
      const across = (rand() - 0.5) * river.hw * 1.4;
      const x = river.axis === 'x' ? river.c + across : (gx0 + gx1) / 2 + along;
      const z = river.axis === 'x' ? (gz0 + gz1) / 2 + along : river.c + across;
      const g = new THREE.Group();
      const b = new Batch();
      b.box(0, -0.3, 0, 2.4, 0.9, 7, '#8a5a3a');
      b.box(0, 0.55, -0.5, 2, 1.4, 2.6, '#c8a070');
      b.box(0, 1.95, -0.5, 2.3, 0.12, 3, '#6a4a2a');
      const bm = b.mesh(toon('#ffffff', { vertexColors: true }), false);
      g.add(bm);
      if (map.night) {
        const lm = new THREE.Mesh(UNIT_SPH2, new THREE.MeshBasicMaterial({ color: ['#ff3a2a', '#ffd23f', '#ff5a8a'][k % 3] }));
        lm.scale.set(0.6, 0.8, 0.6); lm.position.set(0, 1.4, 2.4); g.add(lm);
      }
      g.position.set(x, -1.5, z); g.rotation.y = river.axis === 'x' ? 0 : Math.PI / 2;
      root.add(g);
      const ph = rand() * 6, sp = 0.6 + rand();
      W.animated.push(t => { g.position.y = -1.45 + Math.sin(t * 1.4 + ph) * 0.12; g.rotation.z = Math.sin(t * 1.1 + ph) * 0.04; if (river.axis === 'x') g.position.z = z + Math.sin(t * 0.02 * sp + ph) * 60; else g.position.x = x + Math.sin(t * 0.02 * sp + ph) * 60; });
    }
    // hoa đăng
    if (map.night) {
      for (let k = 0; k < 60; k++) {
        const along = (rand() - 0.5) * 300, across = (rand() - 0.5) * river.hw * 1.6;
        const x = river.axis === 'x' ? river.c + across : cx + along, z = river.axis === 'x' ? cz + along : river.c + across;
        glow.get(x, z).geo(UNIT_SPH2, x, -1.45, z, 0.35, 0.25, 0.35, ['#ffd23f', '#ff7a3a', '#ff4a8a'][k % 3]);
      }
    }
  }
  if (F.has('flowerFields')) {
    const fc = ['#ff4f8a', '#ffcf1f', '#ff7a2a', '#c05aff', '#ffffff', '#ff3a3a'];
    for (let k = 0; k < 28; k++) {
      const x = gx0 + 60 + rand() * (gx1 - gx0 - 120), z = gz0 + 60 + rand() * (gz1 - gz0 - 120);
      if (!W.isFree(x, z, 16) || hitsAny(W.colliders, x, z, 16)) continue;
      const yaw = rand() * 3, col = fc[k % fc.length];
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      if (rand() < 0.35) {
        // nhà kính
        const y = groundH(x, z);
        box(x, y, z, 14, 3.2, 26, '#eef6fa', yaw);
        B(x, z).geo(PRISM, x, y + 3.2, z, 14, 1.8, 26, '#ffffff', yaw, 0, 0, WHITE);
        addBox(x, z, 7, 13, yaw);
      } else {
        for (let r = -4; r <= 4; r++) {
          const ox = x + rx * r * 2.4, oz = z + rz * r * 2.4;
          const y = groundH(ox, oz);
          box(ox, y - 0.1, oz, 1.2, 0.6, 20, '#4a8a3a', yaw);
          box(ox, y + 0.45, oz, 1.3, 0.35, 19.6, r % 2 ? col : fc[(k + 2) % fc.length], yaw);
        }
      }
    }
  }
  if (F.has('station')) {
    // Ga Đà Lạt: 3 mái nhọn
    const i = Math.floor(stopS[2] / total * N) % N;
    const side = W.rightIsOutside ? 1 : -1;
    const rx = -P.tz[i] * side, rz = P.tx[i] * side;
    const x = P.x[i] + rx * 34, z = P.z[i] + rz * 34;
    const yaw = Math.atan2(-rx, -rz);
    if (W.isFree(x, z, 10)) {
      const y = groundH(x, z) - 0.2;
      const ax = Math.cos(yaw), az = -Math.sin(yaw);
      box(x, y, z, 36, 5, 12, '#f5e9c8', yaw);
      for (const o of [-11, 0, 11]) {
        const px = x + ax * o, pz = z + az * o;
        box(px, y + 5, pz, 9, 3, 11, '#f5e9c8', yaw);
        B(px, pz).geo(UNIT_CONE4, px, y + 11, pz, 12, 7, 12, '#c0533a', yaw + Math.PI / 4, 0, 0, WHITE);
        // kính màu
        const fx = Math.sin(yaw), fz = Math.cos(yaw);
        box(px + fx * 6.02, y + 5.6, pz + fz * 6.02, 5, 2, 0.05, '#4ab0e0', yaw);
      }
      addBox(x, z, 18, 6, yaw);
    }
  }
  if (F.has('beach') && sea) {
    for (let k = 0; k < 40; k++) {
      const x = sea.x - 22 + rand() * 30, z = gz0 + 60 + rand() * (gz1 - gz0 - 120);
      const y = groundH(x, z);
      const c = ['#ff5a5a', '#ffd23f', '#3ab0ff', '#ffffff', '#ff8a3d'][k % 5];
      geo(UNIT_CYL6, x, y + 1.4, z, 0.12, 2.8, 0.12, '#ffffff');
      geo(UNIT_CONE, x, y + 2.9, z, 4.2, 0.9, 4.2, c);
      box(x + 1.3, y, z + 0.5, 0.9, 0.3, 2, '#ffffff', 0.3);
    }
    for (let k = 0; k < 30; k++) { const x = sea.x - 30 + rand() * 12, z = gz0 + 40 + rand() * (gz1 - gz0 - 80); if (W.isFree(x, z, 2)) tree('palm', x, z, 1 + rand() * 0.3, false); }
  }
  if (F.has('dragonBridge') && river) {
    // tìm điểm đường qua sông phía bắc (z nhỏ)
    let best = -1, bz = 1e9;
    for (let i = 0; i < N; i++) if (Math.abs(P.x[i] - river.c) < 3 && P.z[i] < bz) { bz = P.z[i]; best = i; }
    if (best >= 0) {
      const i0 = best;
      const yaw = Math.atan2(P.tx[i0], P.tz[i0]);
      // thân rồng: chuỗi vòng cung vàng dọc giữa cầu
      const segs = 46;
      for (let k = 0; k < segs; k++) {
        const t = k / (segs - 1);
        const off = (t - 0.5) * 120;
        const lo = -(ROAD_HALF + SIDEWALK + 2.2);
        const x = P.x[i0] + P.tx[i0] * off - P.tz[i0] * lo, z = P.z[i0] + P.tz[i0] * off + P.tx[i0] * lo;
        const r = W.nearest(x, z, tmpR, 2);
        const y = r.y + 1.2 + Math.abs(Math.sin(t * Math.PI * 4)) * 9;
        geo(UNIT_SPH, x, y, z, 2.4, 2.4, 3.6, k % 2 ? '#f5b700' : '#ffcf1f', yaw);
        if (k % 3 === 0) geo(UNIT_CONE, x, y + 1.4, z, 0.6, 1.2, 0.6, '#ff8a2a', yaw);
        if (Math.abs(Math.sin(t * Math.PI * 4)) < 0.12) geo(UNIT_CYL6, x, (y - 4) / 2, z, 0.9, y + 4, 0.9, '#d8d0c0');
        if (k === segs - 1) {
          geo(UNIT_SPH, x + P.tx[i0] * 2.4, y + 2, z + P.tz[i0] * 2.4, 4, 3.4, 6, '#ffcf1f', yaw);
          geo(UNIT_CONE, x + P.tx[i0] * 2.6, y + 3.4, z + P.tz[i0] * 2.6, 0.5, 2, 0.5, '#ff6a2a', yaw, -0.5);
          geo(UNIT_SPH, x + P.tx[i0] * 4.4 + P.tz[i0] * 0.8, y + 2, z + P.tz[i0] * 4.4 - P.tx[i0] * 0.8, 0.5, 0.5, 0.5, '#1a1a1a');
        }
      }
    }
    // lan can + trụ cầu cho mọi đoạn qua sông
    for (let i = 0; i < N; i += 3) {
      if (riverDist(P.x[i], P.z[i]) > 6) continue;
      for (const sd of [-1, 1]) {
        const x = P.x[i] - P.tz[i] * (ROAD_HALF + SIDEWALK) * sd, z = P.z[i] + P.tx[i] * (ROAD_HALF + SIDEWALK) * sd;
        box(x, P.y[i] + 0.1, z, 0.3, 1.1, 6.2, '#e8e8f0', Math.atan2(P.tx[i], P.tz[i]));
      }
      box(P.x[i], P.y[i] - 1.2, P.z[i], (ROAD_HALF + SIDEWALK) * 2, 1.2, 6.1, '#b8b8c0', Math.atan2(P.tx[i], P.tz[i]));
      if (i % 12 === 0) box(P.x[i], -4, P.z[i], 3, P.y[i] + 2.8, 3, '#a8a8b0');
    }
  }
  if (F.has('landmarkTower')) {
    // tháp cao biểu tượng (dáng búp sen) gần trung tâm
    const x = cx - (maxX - minX) * 0.08, z = cz + (maxZ - minZ) * 0.05;
    const y = 0;
    for (let k = 0; k < 18; k++) {
      const t = k / 18, r = 9 * (1 - t * 0.55) * (1 + Math.sin(t * 3.0) * 0.12);
      geo(UNIT_CYL, x, y + k * 8 + 4, z, r * 2, 8.05, r * 1.6, k % 2 ? '#3a4a6a' : '#4a5a7a');
      if (map.night) for (let q = 0; q < 6; q++) { const a = q / 6 * 6.28 + k; glowGeo(UNIT_BOX, x + Math.cos(a) * r * 0.98, y + k * 8 + 4, z + Math.sin(a) * r * 0.8, 1.6, 0.5, 1.6, '#cfe6ff', -a); }
    }
    geo(UNIT_CYL, x + 8, y + 104, z, 16, 1.2, 16, '#5a6a8a');
    if (map.night) { glowGeo(UNIT_CYL, x + 8, y + 104.8, z, 14, 0.2, 14, '#3af0ff'); glowGeo(UNIT_SPH2, x, y + 150, z, 1.2, 1.2, 1.2, '#ff3030'); }
    geo(UNIT_CONE, x, y + 146, z, 4, 12, 4, '#5a6a8a');
    addCircle(x, z, 10);
  }
  if (F.has('market')) {
    // chợ có tháp đồng hồ cạnh trạm đầu tiên
    const i = Math.floor(stopS[0] / total * N) % N;
    const side = W.rightIsOutside ? -1 : 1;
    const rx = -P.tz[i] * side, rz = P.tx[i] * side;
    const x = P.x[i] + rx * 30, z = P.z[i] + rz * 30, yaw = Math.atan2(-rx, -rz);
    if (W.isFree(x, z, 12)) {
      box(x, 0, z, 46, 6, 30, '#f0e2c0', yaw);
      B(x, z).geo(PRISM, x, 6, z, 30, 4, 46, '#b85a3a', yaw + Math.PI / 2, 0, 0, WHITE);
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const tx = x + fx * 15, tz = z + fz * 15;
      box(tx, 0, tz, 7, 16, 7, '#f0e2c0', yaw);
      B(tx, tz).geo(UNIT_CONE4, tx, 18, tz, 9, 4, 9, '#b85a3a', yaw + Math.PI / 4, 0, 0, WHITE);
      const cl = map.night ? glowGeo : geo;
      cl(UNIT_CYL, tx + fx * 3.55, 12.5, tz + fz * 3.55, 3.4, 0.1, 3.4, '#fff8e0', yaw, Math.PI / 2);
      addBox(x, z, 23, 15, yaw); addBox(tx, tz, 3.5, 3.5, yaw);
    }
  }
  if (F.has('riverEast') && river) {
    // đường chân trời bên kia sông
    for (let k = 0; k < 40; k++) {
      const x = river.c + river.hw + 30 + rand() * 120, z = gz0 + 60 + rand() * (gz1 - gz0 - 120);
      const h = 20 + rand() * 90, w = 14 + rand() * 18;
      const y = groundH(x, z);
      box(x, y, z, w, h, w, ['#2a3450', '#34405e', '#2e3a54'][k % 3]);
      if (map.night) for (let q = 0; q < 8; q++) glowGeo(UNIT_BOX, x - w / 2 - 0.05, y + 4 + rand() * (h - 8), z + (rand() - 0.5) * w * 0.8, 0.1, 0.8, 1.6, rand() < 0.7 ? '#ffd890' : '#cfe6ff');
    }
  }

  // ========== 7. TRẠM XE BUÝT ==========
  const stopMat = toon('#ffffff');
  stopS.forEach((s, k) => {
    const i = Math.floor(s / total * N) % N;
    const rx = -P.tz[i], rz = P.tx[i];
    const y = P.y[i];
    // vịnh dừng
    const g = new THREE.PlaneGeometry(3.4, 30); g.rotateX(-Math.PI / 2);
    const bay = new THREE.Mesh(g, toon('#ffffff', { map: roadTex.bay }));
    const bx = P.x[i] + rx * (ROAD_HALF + 1.7), bz = P.z[i] + rz * (ROAD_HALF + 1.7);
    bay.position.set(bx, y + 0.035, bz); bay.rotation.y = Math.atan2(P.tx[i], P.tz[i]); bay.receiveShadow = true;
    root.add(bay);
    // nền chờ
    const px = P.x[i] + rx * (ROAD_HALF + 3.4 + 1.6), pz = P.z[i] + rz * (ROAD_HALF + 3.4 + 1.6);
    const yaw = Math.atan2(P.tx[i], P.tz[i]);
    box(px, y, pz, 3.2, 0.22, 30, '#d8d2c4', yaw);
    // nhà chờ
    const sx = px + rx * 0.4, sz = pz + rz * 0.4;
    const shelterCol = ['#1e6fd9', '#e8452c', '#2fa84f', '#f5b700'][k % 4];
    for (const o of [-3, 3]) {
      geo(UNIT_BOX, sx + P.tx[i] * o + rx * 1.1, y + 1.4, sz + P.tz[i] * o + rz * 1.1, 0.15, 2.8, 0.15, '#c8ccd0', yaw);
      addCircle(sx + P.tx[i] * o + rx * 1.1, sz + P.tz[i] * o + rz * 1.1, 0.2);
    }
    box(sx + rx * 1.1, y + 0.2, sz + rz * 1.1, 0.1, 2.4, 6.2, '#a8d8f0', yaw);
    box(sx, y + 2.8, sz, 2.8, 0.2, 7.2, shelterCol, yaw);
    box(sx + rx * 0.7, y + 0.2, sz + rz * 0.7, 0.6, 0.5, 4, '#8a6a4a', yaw);
    // biển trạm
    const sign = makeStopSign(map.stops[k], map.route, shelterCol);
    const sm = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.8), new THREE.MeshBasicMaterial({ map: sign, side: THREE.DoubleSide }));
    const spx = P.x[i] + rx * (ROAD_HALF + 3.6) + P.tx[i] * 6, spz = P.z[i] + rz * (ROAD_HALF + 3.6) + P.tz[i] * 6;
    sm.position.set(spx, y + 3.0, spz); sm.rotation.y = yaw + Math.PI / 2;
    root.add(sm);
    geo(UNIT_CYL6, spx, y + 1.3, spz, 0.12, 2.6, 0.12, '#888');
    W.stops.push({
      k, s, i, name: map.stops[k],
      x: bx, z: bz, y, yaw,
      wait: { x: px, z: pz },
      rx, rz, tx: P.tx[i], tz: P.tz[i],
    });
  });

  // ========== 8. GỘP MESH ==========
  for (const m of solid.meshes(atlasMat, true)) root.add(m);
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  for (const m of glow.meshes(glowMat, false)) { m.castShadow = false; root.add(m); }
  W.glowMat = glowMat;

  // vệt sáng đèn đường trên mặt đường ban đêm
  if (map.night) {
    const pool = poolTexture();
    const pm = new THREE.MeshBasicMaterial({ map: pool, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: '#ffcf8a', opacity: 0.55 });
    const b = new Batch();
    for (const [x, y, z] of lampPositions) {
      const r = W.nearest(x, z, tmpR, 2);
      b.geo(UNIT_PLANE, x, r.y + 0.1, z, 13, 13, 1, '#ffffff', 0, -Math.PI / 2);
    }
    const m = new THREE.Mesh(b.build(), pm); m.renderOrder = 2; root.add(m);
  }

  // ========== 9. BẦU TRỜI, MÂY ==========
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(map.sky.top) }, bot: { value: new THREE.Color(map.sky.bottom) }, sunC: { value: new THREE.Color(map.sky.sun) }, sunD: { value: new THREE.Vector3(...map.sunDir).normalize() }, night: { value: map.night ? 1 : 0 } },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w*0.9999; }`,
    fragmentShader: `uniform vec3 top; uniform vec3 bot; uniform vec3 sunC; uniform vec3 sunD; uniform float night; varying vec3 vD;
      float h(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
      void main(){ float y = max(vD.y,0.); vec3 c = mix(bot, top, pow(y,0.55));
        float s = max(dot(vD,sunD),0.);
        c += sunC * (pow(s,600.)*2. + pow(s,12.)*0.35*(1.-night*.5));
        if(night>0.5){ vec3 q = floor(vD*420.); float st = step(0.9965,h(q)); c += st*vec3(1.)*y*1.2; }
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -10;
  W.sky = sky;
  root.add(sky);
  // mây bông
  if (!map.night || map.mood === 'dusk') {
    const cb = new Batch();
    const cc = map.mood === 'dusk' ? '#ffb8a0' : '#ffffff';
    for (let k = 0; k < 26; k++) {
      const a = rand() * 6.28, r = 300 + rand() * 600;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, y = 110 + rand() * 80;
      for (let q = 0; q < 5; q++) cb.geo(UNIT_SPH, x + (q - 2) * 14 + rand() * 6, y + (q % 2) * 6, z + rand() * 10, 22 + rand() * 10, 14 + rand() * 6, 18, cc);
    }
    const clouds = new THREE.Mesh(cb.build(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.92 }));
    root.add(clouds);
    W.animated.push(t => { clouds.position.x = Math.sin(t * 0.01) * 60; });
  }

  W.update = (t) => { waterMat.uniforms.uTime.value = t; for (const f of W.animated) f(t); };

  // lưới va chạm
  W.colGrid = new Map();
  for (const c of W.colliders) {
    const r = c.r + 1;
    for (let a = Math.floor((c.x - r) / 16); a <= Math.floor((c.x + r) / 16); a++)
      for (let b = Math.floor((c.z - r) / 16); b <= Math.floor((c.z + r) / 16); b++) {
        const k = a * 100003 + b; let arr = W.colGrid.get(k); if (!arr) { arr = []; W.colGrid.set(k, arr); } arr.push(c);
      }
  }
  W.collidersNear = (x, z) => W.colGrid.get(Math.floor(x / 16) * 100003 + Math.floor(z / 16)) || EMPTY;
  return W;
}
const EMPTY = [];

function hitsAny(cols, x, z, r) {
  // kiểm tra thô (chỉ dùng lúc dựng map)
  for (let i = cols.length - 1, n = 0; i >= 0 && n < 4000; i--, n++) {
    const c = cols[i];
    const d = Math.hypot(c.x - x, c.z - z);
    if (d < c.r + r) return true;
  }
  return false;
}

function makeRoadTex(map) {
  const c = canvas(256, 512), x = c.getContext('2d');
  const base = map.night ? '#545866' : '#8c8c92';
  x.fillStyle = base; x.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 2500; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.08)'; x.fillRect(Math.random() * 256, Math.random() * 512, 2, 2); }
  // vệt bánh xe
  x.fillStyle = 'rgba(0,0,0,.08)';
  for (const o of [40, 88, 168, 216]) x.fillRect(o, 0, 14, 512);
  // vạch biên trắng
  x.fillStyle = '#f2f2f2'; x.fillRect(10, 0, 6, 512); x.fillRect(240, 0, 6, 512);
  // vạch giữa vàng đứt
  x.fillStyle = '#ffcf3f';
  x.fillRect(124, 0, 8, 200);
  const t = canvasTex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  // phố nhánh
  const c2 = canvas(64, 256), x2 = c2.getContext('2d');
  x2.fillStyle = base; x2.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 300; i++) { x2.fillStyle = 'rgba(0,0,0,.08)'; x2.fillRect(Math.random() * 64, Math.random() * 256, 2, 2); }
  x2.fillStyle = '#f2f2f2'; x2.fillRect(0, 248, 64, 8);
  for (let k = 0; k < 6; k++) x2.fillRect(4 + k * 10, 200, 6, 40);
  t.side = canvasTex(c2);
  // vịnh dừng xe buýt
  const c3 = canvas(128, 1024), x3 = c3.getContext('2d');
  x3.fillStyle = map.night ? '#5a4a3a' : '#a8705a'; x3.fillRect(0, 0, 128, 1024);
  x3.strokeStyle = '#ffd23f'; x3.lineWidth = 8;
  for (let y = 40; y < 1000; y += 60) { x3.beginPath(); x3.moveTo(10, y); x3.lineTo(64, y + 40); x3.lineTo(118, y); x3.stroke(); }
  x3.save(); x3.translate(64, 512); x3.rotate(Math.PI / 2); x3.fillStyle = '#ffd23f'; x3.font = `900 90px ${FONT}`; x3.textAlign = 'center'; x3.textBaseline = 'middle'; x3.fillText('BUÝT', 0, 0); x3.restore();
  t.bay = canvasTex(c3);
  return t;
}

function makeSidewalkTex(map) {
  const c = canvas(256, 256), x = c.getContext('2d');
  const palette = { hanoi: ['#c98a6a', '#b8775a'], hoian: ['#c8a070', '#b88f60'], dalat: ['#b8b8b0', '#a8a8a0'], danang: ['#d8c8b0', '#c8b8a0'], saigon: ['#8a8a92', '#7a7a82'] }[map.id] || ['#b8b0a8', '#a8a098'];
  x.fillStyle = palette[0]; x.fillRect(0, 0, 256, 256);
  x.fillStyle = palette[1];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) x.fillRect(i * 64, j * 64, 64, 64);
  x.strokeStyle = 'rgba(0,0,0,.2)'; x.lineWidth = 3;
  for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 64, 0); x.lineTo(i * 64, 256); x.stroke(); x.beginPath(); x.moveTo(0, i * 64); x.lineTo(256, i * 64); x.stroke(); }
  x.fillStyle = '#d0d0d0'; x.fillRect(248, 0, 8, 256);
  const t = canvasTex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function makeStopSign(name, route, col) {
  const c = canvas(256, 330), x = c.getContext('2d');
  x.fillStyle = '#ffffff'; roundRect(x, 0, 0, 256, 330, 20); x.fill();
  x.fillStyle = col; roundRect(x, 10, 10, 236, 120, 14); x.fill();
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  // hình xe buýt nhỏ
  x.fillRect(78, 34, 100, 54); x.fillStyle = col; x.fillRect(88, 42, 80, 22);
  x.fillStyle = '#fff'; x.beginPath(); x.arc(98, 94, 10, 0, 7); x.arc(158, 94, 10, 0, 7); x.fill();
  x.fillStyle = '#222';
  fitText(x, 'ĐIỂM DỪNG XE BUÝT', 230, 26, 800); x.fillText('ĐIỂM DỪNG XE BUÝT', 128, 160);
  fitText(x, name, 230, 40, 800); x.fillStyle = col; x.fillText(name, 128, 210);
  x.fillStyle = '#222'; x.font = `800 30px ${FONT}`; x.fillText('Tuyến ' + route, 128, 270);
  return canvasTex(c);
}

function poolTexture() {
  const c = canvas(128, 128), x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return canvasTex(c);
}
