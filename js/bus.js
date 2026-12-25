// Mô hình xe buýt 3D (ngoài + trong buồng lái + gương) và vật lý lái xe
import * as THREE from 'three';
import { Batch, toon, canvas, canvasTex, roundRect, fitText, shade, FONT, UNIT_BOX, UNIT_CYL, UNIT_SPH2 } from './gfx.js';

let MIR = [240, 340];
export const setMirrorRes = (q) => { MIR = q === 'high' ? [360, 510] : q === 'mid' ? [240, 340] : [170, 240]; };
const GLASS = new THREE.MeshPhongMaterial({ color: '#9fd0ea', transparent: true, opacity: 0.16, side: THREE.DoubleSide, shininess: 120, specular: '#ffffff', depthWrite: false });
const GLASS_F = new THREE.MeshPhongMaterial({ color: '#d8f0ff', transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false });
const GLASS_DARK = new THREE.MeshPhongMaterial({ color: '#2a3a4a', transparent: true, opacity: 0.55, side: THREE.DoubleSide, shininess: 120, depthWrite: false });
const RUBBER = toon('#232328');

function layout(spec) {
  const L = spec.L, W = spec.W, H = spec.H, line = spec.line;
  const o = { L, W, H };
  o.fy = { mini: 0.55, city: 0.42, ev: 0.4, double: 0.45, limo: 1.15 }[line];
  o.wr = line === 'mini' ? 0.4 : 0.52;      // bán kính bánh
  o.ohF = { mini: 1.15, city: 2.55, ev: 2.6, double: 2.4, limo: 2.45 }[line];
  o.ohR = { mini: 1.5, city: 3.0, ev: 3.1, double: 2.6, limo: 3.4 }[line];
  o.zF = L / 2 - o.ohF; o.zR = -L / 2 + o.ohR;
  o.axles = [o.zF, o.zR];
  if (line === 'limo' && spec.idx >= 10) o.axles.push(o.zR + 1.45);
  o.wb = o.zF - o.zR;
  o.sill = o.fy + (line === 'limo' ? 0.7 : 0.85);
  o.deck2 = spec.deck === 2 ? o.fy + 2.05 : null;
  o.winTop = spec.deck === 2 ? o.deck2 - 0.08 : H - 0.38;
  o.tilt = { mini: 0.32, city: 0.04, ev: 0.1, double: 0.03, limo: 0.22 }[line];
  if (line === 'mini') o.doors = [[o.zF - 1.05, 0.95]];
  else if (line === 'limo') o.doors = [[L / 2 - 0.95, 0.9]];
  else o.doors = [[L / 2 - 1.0, 1.1], [(o.zF + o.zR) / 2 - 0.3, 1.25]];
  o.eye = new THREE.Vector3(W / 2 - 0.62, o.fy + 1.55, L / 2 - (line === 'mini' ? 1.2 : 1.1));
  return o;
}

// ===== Họa tiết sơn xe =====
function drawLivery(spec, o, frontAtLeft, routeLabel) {
  const CW = 1024, CH = 320;
  const c = canvas(CW, CH), x = c.getContext('2d');
  const base = spec.extras.gold ? '#d4af37' : spec.color;
  x.fillStyle = base; x.fillRect(0, 0, CW, CH);
  const Y = (y) => CH - (y - 0.3) / (o.H - 0.3) * CH;       // độ cao (m) -> pixel
  const Z = (z) => frontAtLeft ? (o.L / 2 - z) / o.L * CW : (z + o.L / 2) / o.L * CW; // vị trí dọc xe -> pixel
  const pat = spec.pattern;
  x.save();
  if (pat === 'stripe') {
    x.fillStyle = spec.stripe; x.fillRect(0, Y(o.sill - 0.08), CW, Y(o.sill - 0.42) - Y(o.sill - 0.08));
    x.fillStyle = spec.accent; x.fillRect(0, Y(o.sill - 0.5), CW, 10);
  } else if (pat === 'wave') {
    x.fillStyle = spec.stripe; x.beginPath(); x.moveTo(0, CH);
    for (let i = 0; i <= 64; i++) { const px = i / 64 * CW; x.lineTo(px, Y(o.fy + 0.35) + Math.sin(i / 64 * 9) * 16); }
    x.lineTo(CW, CH); x.fill();
    x.strokeStyle = spec.accent; x.lineWidth = 10; x.beginPath();
    for (let i = 0; i <= 64; i++) { const px = i / 64 * CW; x.lineTo(px, Y(o.fy + 0.55) + Math.sin(i / 64 * 9 + 1) * 14); }
    x.stroke();
  } else if (pat === 'dual') {
    x.fillStyle = spec.stripe; x.beginPath();
    const a = Z(o.L * 0.15), b = Z(-o.L * 0.2);
    x.moveTo(a, 0); x.lineTo(b, CH); x.lineTo(frontAtLeft ? CW : 0, CH); x.lineTo(frontAtLeft ? CW : 0, 0); x.fill();
    x.fillStyle = spec.accent; x.beginPath(); x.moveTo(a - 30, 0); x.lineTo(b - 30, CH); x.lineTo(b - 10, CH); x.lineTo(a - 10, 0); x.fill();
  } else if (pat === 'lotus') {
    x.fillStyle = spec.stripe; x.fillRect(0, Y(o.fy + 0.5), CW, CH);
    for (let k = 0; k < 6; k++) {
      const px = 90 + k * 170, py = Y(o.fy + 0.5);
      x.fillStyle = k % 2 ? spec.accent : '#ff8ab0';
      for (let p = -2; p <= 2; p++) { x.save(); x.translate(px, py); x.rotate(p * 0.42); x.beginPath(); x.ellipse(0, -30, 13, 34, 0, 0, 7); x.fill(); x.restore(); }
    }
  } else if (pat === 'gradient') {
    const g = x.createLinearGradient(0, 0, CW, 0);
    g.addColorStop(0, frontAtLeft ? spec.stripe : base); g.addColorStop(1, frontAtLeft ? base : spec.stripe);
    x.fillStyle = g; x.fillRect(0, Y(o.sill), CW, CH);
    x.fillStyle = spec.accent; x.fillRect(0, Y(o.sill) - 12, CW, 12);
  } else if (pat === 'dots') {
    x.fillStyle = spec.stripe;
    for (let i = 0; i < 40; i++) for (let j = 0; j < 4; j++) { x.beginPath(); x.arc(i * 28 + (j % 2) * 14, Y(o.fy + 0.2 + j * 0.2), 9 - j * 1.5, 0, 7); x.fill(); }
  } else if (pat === 'zigzag') {
    x.strokeStyle = spec.stripe; x.lineWidth = 18; x.beginPath();
    for (let i = 0; i <= 40; i++) x.lineTo(i * 26, Y(o.sill - 0.25) + (i % 2 ? -18 : 18));
    x.stroke();
    x.strokeStyle = spec.accent; x.lineWidth = 6; x.beginPath();
    for (let i = 0; i <= 40; i++) x.lineTo(i * 26, Y(o.sill - 0.55) + (i % 2 ? -12 : 12));
    x.stroke();
  } else if (pat === 'clouds') {
    x.fillStyle = spec.stripe;
    for (let k = 0; k < 7; k++) { const px = 60 + k * 150, py = Y(o.fy + 0.4); for (const [dx, dy, r] of [[0, 0, 26], [28, -10, 30], [58, 0, 24], [28, 8, 24]]) { x.beginPath(); x.arc(px + dx, py + dy, r, 0, 7); x.fill(); } }
  }
  x.restore();
  // dải dưới tối
  x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(0, Y(0.62), CW, CH);
  // vạch chrome
  if (spec.extras.chrome) { x.fillStyle = '#e8eef2'; x.fillRect(0, Y(o.sill) - 2, CW, 7); x.fillStyle = '#a8b0b8'; x.fillRect(0, Y(o.sill) + 5, CW, 2); }
  // chữ
  x.textBaseline = 'middle'; x.textAlign = 'center';
  const label = spec.line === 'limo' ? 'LIMOUSINE' : spec.line === 'ev' ? 'XE BUÝT ĐIỆN' : spec.line === 'double' ? 'CITY TOUR' : 'XE BUÝT';
  const ty = Y((o.fy + o.sill) / 2 + 0.05);
  const tx = Z(spec.line === 'mini' ? -0.8 : -o.L * 0.08);
  const fs = fitText(x, label, CW * 0.38, 62, 900);
  x.lineWidth = 8; x.strokeStyle = 'rgba(0,0,0,.25)'; x.strokeText(label, tx, ty);
  x.fillStyle = spec.extras.gold ? '#1a1a1a' : '#ffffff'; x.fillText(label, tx, ty);
  // tên xe nhỏ
  x.font = `800 30px ${FONT}`; x.fillStyle = spec.extras.gold ? '#1a1a1a' : spec.accent;
  x.fillText(spec.name, tx, ty + fs * 0.75);
  // số tuyến tròn
  const rx = Z(o.L / 2 - 0.35 - (spec.line === 'mini' ? 0.3 : 0.2)), ry = Y(o.sill - 0.3);
  x.fillStyle = '#ffffff'; x.beginPath(); x.arc(rx, ry, 30, 0, 7); x.fill();
  x.fillStyle = '#e8452c'; x.font = `900 32px ${FONT}`; x.fillText(routeLabel, rx, ry + 2);
  if (spec.electric) { x.fillStyle = '#ffffff'; x.font = `900 26px ${FONT}`; x.fillText('⚡', Z(-o.L / 2 + 1.2), Y(o.sill - 0.3)); }
  // khung trên cửa sổ (đầu xe)
  x.fillStyle = shade(base, -0.12); x.fillRect(0, 0, CW, Y(o.H - 0.12));
  const t = canvasTex(c); t.anisotropy = 8;
  return t;
}

function makeDestSign(text) {
  const c = canvas(512, 80), x = c.getContext('2d');
  x.fillStyle = '#101010'; x.fillRect(0, 0, 512, 80);
  x.fillStyle = '#ff9a1a'; x.textBaseline = 'middle';
  x.font = `900 52px ${FONT}`; x.textAlign = 'left';
  const [num, name] = text;
  x.fillText(num, 14, 44);
  x.textAlign = 'center'; fitText(x, name, 380, 44, 800); x.fillText(name, 300, 44);
  // hiệu ứng LED chấm
  x.fillStyle = 'rgba(0,0,0,.35)';
  for (let i = 0; i < 512; i += 4) x.fillRect(i, 0, 1, 80);
  for (let j = 0; j < 80; j += 4) x.fillRect(0, j, 512, 1);
  const t = canvasTex(c); return t;
}

// ===== Dựng xe =====
export function buildBus(spec, opts = {}) {
  const o = layout(spec);
  const { L, W, H, fy } = o;
  const root = new THREE.Group();       // đặt trên mặt đường
  const body = new THREE.Group();       // thân (lắc lư khi ôm cua)
  root.add(body);
  const paint = spec.extras.gold ? '#d4af37' : spec.color;
  const dark = '#2a2d33';
  const interior = spec.line === 'limo' ? '#e8dcc8' : '#e6e8ea';
  const seatCol = spec.line === 'limo' ? '#6a3a2a' : spec.line === 'ev' ? '#2fa88a' : ['#1e6fd9', '#e8452c', '#2a5a9a'][spec.idx % 3];
  const b = new Batch();
  const routeLabel = opts.route || '01';

  // sàn
  b.box(0, fy - 0.15, 0, W - 0.1, 0.15, L - 0.1, '#5a5e66');
  b.box(0, fy - 0.01, 0, W - 0.2, 0.02, L - 0.3, spec.line === 'limo' ? '#7a5a3a' : '#8a9098');
  // khung gầm
  b.box(0, 0.35, 0, W - 0.3, fy - 0.5 > 0.05 ? fy - 0.5 : 0.08, L - 0.5, '#1e2024');
  // tường dưới + trên (2 bên), chừa vòm bánh & cửa
  const doorZ = o.doors.map(([zc, w]) => [zc - w / 2, zc + w / 2]);
  const archZ = o.axles.map(z => [z - o.wr - 0.15, z + o.wr + 0.15]);
  const segs = (z0, z1, holes) => {
    let out = [[z0, z1]];
    for (const [a, c] of holes) {
      const n = [];
      for (const [p, q] of out) { if (c <= p || a >= q) n.push([p, q]); else { if (a > p) n.push([p, a]); if (c < q) n.push([c, q]); } }
      out = n;
    }
    return out;
  };
  const wallT = 0.06;
  const skins = { left: [], right: [] };
  const skinPiece = (side, z0, z1, y0, y1) => skins[side].push([z0, z1, y0, y1]);
  const archTop = o.wr * 2 + 0.12;
  for (const side of ['left', 'right']) {
    const sx = side === 'left' ? W / 2 - wallT / 2 : -W / 2 + wallT / 2;
    const holesLow = side === 'right' ? [...archZ, ...doorZ] : archZ;
    const holesUp = side === 'right' ? doorZ : [];
    // dưới vòm bánh
    for (const [z0, z1] of segs(-L / 2, L / 2 - 0.05, holesLow)) {
      b.box(sx, 0.3, (z0 + z1) / 2, wallT, archTop - 0.3, z1 - z0, paint);
      skinPiece(side, z0, z1, 0.3, archTop);
    }
    // trên vòm tới bậu cửa sổ
    for (const [z0, z1] of segs(-L / 2, L / 2 - 0.05, holesUp)) {
      if (o.sill > archTop) { b.box(sx, archTop, (z0 + z1) / 2, wallT, o.sill - archTop, z1 - z0, paint); skinPiece(side, z0, z1, archTop, o.sill); }
    }
    // đầu xe trên cửa sổ
    const topY = spec.deck === 2 ? o.deck2 : o.winTop;
    if (spec.deck === 2) {
      b.box(sx, o.winTop, 0, wallT, o.deck2 + 0.85 - o.winTop, L - 0.05, paint); skinPiece(side, -L / 2, L / 2 - 0.05, o.winTop, o.deck2 + 0.85);
      if (!spec.extras.openTop) { b.box(sx, H - 0.3, 0, wallT, 0.3, L - 0.05, paint); skinPiece(side, -L / 2, L / 2, H - 0.3, H); }
    } else {
      b.box(sx, topY, 0, wallT, H - topY, L - 0.05, paint); skinPiece(side, -L / 2, L / 2, topY, H);
    }
    // lót trong (phần trên cửa sổ)
    b.box(side === 'left' ? W / 2 - wallT - 0.01 : -W / 2 + wallT + 0.01, spec.deck === 2 ? o.deck2 + 0.85 : o.winTop, 0, 0.01, spec.deck === 2 && spec.extras.openTop ? 0.01 : (spec.deck === 2 ? H - 0.3 - o.deck2 - 0.85 + 0.3 : H - o.winTop) - 0.14, L - 0.2, interior);
    // lót trong
    b.box(side === 'left' ? W / 2 - wallT - 0.01 : -W / 2 + wallT + 0.01, fy, 0, 0.01, o.sill - fy, L - 0.2, interior);
  }
  // vòm bánh (hốc tối)
  for (const z of o.axles) for (const s of [-1, 1]) b.box(s * (W / 2 - 0.35), 0.3, z, 0.7, archTop - 0.2, o.wr * 2 + 0.3, '#16171a');
  // cột cửa sổ + kính
  const glassB = new Batch();
  const pillar = (x, z, y0, y1) => b.box(x, y0, z, wallT + 0.02, y1 - y0, 0.12, dark);
  const winRow = (y0, y1, hasDoors) => {
    for (const side of [-1, 1]) {
      const x = side * (W / 2 - wallT / 2);
      const holes = side < 0 && hasDoors ? doorZ : [];
      const zFront = L / 2 - 0.06 - o.tilt * (o.winTop - o.sill) * 0.55, zBack = -L / 2 + 0.25;
      for (const [z0, z1] of segs(zBack, zFront, holes)) {
        const n = Math.max(1, Math.round((z1 - z0) / 1.45));
        for (let k = 0; k <= n; k++) pillar(x, z0 + (z1 - z0) * k / n, y0, y1);
        glassB.box(x, y0, (z0 + z1) / 2, 0.02, y1 - y0, z1 - z0, '#ffffff');
      }
    }
  };
  winRow(o.sill, o.winTop, true);
  if (spec.deck === 2) winRow(o.deck2 + 0.85, spec.extras.openTop ? o.deck2 + 0.85 : H - 0.3, false);
  // mái
  if (!(spec.deck === 2 && spec.extras.openTop)) {
    b.box(0, H - 0.1, 0, W, 0.12, L, shade(paint, 0.05));
    b.box(0, H - 0.14, 0, W - 0.15, 0.02, L - 0.2, interior);
    if (spec.extras.roofAC) b.box(0, H, -L * 0.05, W * 0.7, spec.electric ? 0.32 : 0.26, L * (spec.electric ? 0.55 : 0.3), spec.electric ? shade(paint, 0.1) : '#e8eaec');
    if (spec.extras.spoiler) b.box(0, H, -L / 2 + 0.3, W * 0.9, 0.25, 0.5, shade(paint, -0.2));
  } else {
    // tầng 2 mui trần: lan can
    for (const s of [-1, 1]) b.box(s * (W / 2 - 0.04), o.deck2 + 0.85, 0, 0.06, 0.12, L, '#e8e8e8');
  }
  if (spec.deck === 2) {
    b.box(0, o.deck2 - 0.1, -0.3, W - 0.12, 0.12, L - 0.8, '#6a6e76');
    b.box(-W / 2 + 0.6, fy, -L / 2 + 1.2, 0.9, o.deck2 - fy, 1.2, '#4a4e56'); // cầu thang
  }
  // đuôi xe
  b.box(0, 0.3, -L / 2 + 0.03, W, o.sill - 0.3, 0.06, paint);
  b.box(0, o.winTop, -L / 2 + 0.03, W, H - o.winTop, 0.06, paint);
  glassB.box(0, o.sill, -L / 2 + 0.03, W - 0.3, o.winTop - o.sill, 0.02, '#ffffff');
  b.box(0, 0.25, -L / 2 - 0.05, W + 0.04, 0.32, 0.18, '#303338'); // cản sau
  // đầu xe
  const fz = L / 2 - 0.03;
  b.box(0, 0.3, fz, W, o.sill - 0.3, 0.06, paint);
  b.box(0, 0.22, fz + 0.06, W + 0.06, 0.34, 0.2, '#303338'); // cản trước
  b.box(0, 0.62, fz + 0.04, W * 0.42, 0.22, 0.04, '#1a1c20'); // lưới tản nhiệt
  b.box(0, 0.4, fz + 0.06, 0.52, 0.12, 0.03, '#f8f8f0'); // biển số
  // kính chắn gió nghiêng
  const wsH = o.winTop - o.sill - 0.05;
  const wsBack = o.tilt * wsH;
  {
    const g = new THREE.PlaneGeometry(W - 0.12, Math.hypot(wsH, wsBack));
    const m = new THREE.Mesh(g, opts.cockpit ? GLASS_F : GLASS);
    m.position.set(0, o.sill + wsH / 2, fz - wsBack / 2 + 0.02); m.rotation.x = -Math.atan2(wsBack, wsH);
    body.add(m);
    // khung kính
    for (const s of [-1, 1]) b.geo(UNIT_BOX, s * (W / 2 - 0.04), o.sill + wsH / 2, fz - wsBack / 2, 0.08, Math.hypot(wsH, wsBack), 0.08, dark, 0, -Math.atan2(wsBack, wsH));
    b.box(0, o.sill - 0.06, fz, W, 0.1, 0.14, dark);
    // phần đầu phía trên kính
    b.box(0, o.winTop, fz - wsBack, W, H - o.winTop, 0.1, paint);
    b.box(0, o.winTop, fz - wsBack - 0.06, W - 0.12, H - o.winTop - 0.14, 0.02, interior);
    // bảng hiệu đích đến
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.78, 0.32), new THREE.MeshBasicMaterial({ map: makeDestSign([routeLabel, opts.dest || 'XE BUÝT VIỆT']), toneMapped: false }));
    sign.position.set(0, (spec.deck === 2 ? H - 0.45 : (o.winTop + H) / 2 - 0.02), fz - wsBack + 0.07);
    if (spec.deck === 2) { sign.position.z = fz + 0.04; }
    body.add(sign);
    root.userData.sign = sign;
    if (spec.deck === 2) {
      // kính trước tầng 2
      glassB.box(0, o.deck2 + 0.85, fz, W - 0.2, (spec.extras.openTop ? 0.4 : H - 0.3 - o.deck2 - 0.85), 0.02, '#ffffff');
      b.box(0, o.winTop, fz, W, o.deck2 + 0.85 - o.winTop, 0.06, paint);
    }
  }
  // cửa sổ góc trước 2 bên (tam giác che bởi cột)

  // ===== Bên trong =====
  // táp-lô
  b.box(0, fy, L / 2 - 0.45, W - 0.14, o.sill - fy + 0.06, 0.55, '#3a3f4a');
  b.box(0, o.sill + 0.06, L / 2 - 0.45, W - 0.14, 0.03, 0.55, '#4a505c');
  b.box(o.eye.x, o.sill, o.eye.z + 0.86, 0.72, Math.max(0.05, o.eye.y - 0.53 - o.sill), 0.32, '#25282e'); // hộp đồng hồ
  // ghế tài xế
  b.box(o.eye.x, fy, o.eye.z - 0.35, 0.55, 0.5, 0.55, '#333');
  b.box(o.eye.x, fy + 0.5, o.eye.z - 0.62, 0.55, 0.8, 0.12, '#3a3a3a');
  // máy bán vé / bảng điều khiển
  b.box(-W / 2 + 0.9, fy, L / 2 - 1.75, 0.3, 1.2, 0.3, '#4a5a6a');
  b.box(o.eye.x - 0.55, fy + 0.6, L / 2 - 0.95, 0.25, 0.2, 0.6, '#3a3d44');
  // ghế khách
  const seats = [];
  const seatStep = spec.line === 'limo' ? 1.05 : 0.82;
  const zStart = spec.line === 'mini' ? L / 2 - 2.0 : L / 2 - 2.2;
  for (let z = zStart; z > -L / 2 + 0.6; z -= seatStep) {
    for (const side of [1, -1]) {
      if (side < 0 && doorZ.some(([a, c]) => z > a - 0.5 && z < c + 0.4)) continue;
      if (side > 0 && Math.abs(z - o.eye.z) < 0.8) continue;
      if (spec.deck === 2 && side < 0 && z < -L / 2 + 1.9) continue;
      const pair = spec.line === 'limo' ? [W / 2 - 0.45] : [W / 2 - 0.32, W / 2 - 0.78];
      for (const px of pair) {
        const x = side * px;
        const onArch = o.axles.some(az => Math.abs(z - az) < o.wr + 0.2);
        const sy = fy + (onArch && spec.line !== 'limo' ? 0.25 : 0);
        b.box(x, sy + 0.35, z, spec.line === 'limo' ? 0.62 : 0.44, 0.12, 0.45, seatCol);
        b.box(x, sy + 0.45, z - 0.23, spec.line === 'limo' ? 0.62 : 0.44, 0.62, 0.08, seatCol);
        b.box(x, sy, z, 0.08, 0.35, 0.3, '#888');
        seats.push(new THREE.Vector3(x, sy + 0.12, z - 0.02));
      }
    }
  }
  if (spec.deck === 2) {
    for (let z = L / 2 - 0.9; z > -L / 2 + 2.2; z -= 0.85) for (const side of [1, -1]) for (const px of [W / 2 - 0.32, W / 2 - 0.78]) {
      const x = side * px, sy = o.deck2 + 0.02;
      b.box(x, sy + 0.35, z, 0.44, 0.12, 0.45, seatCol);
      b.box(x, sy + 0.45, z - 0.23, 0.44, 0.62, 0.08, seatCol);
      b.box(x, sy, z, 0.08, 0.35, 0.3, '#888');
    }
  }
  // cột vịn vàng
  if (spec.line !== 'limo') {
    for (let z = zStart + 0.4; z > -L / 2 + 1; z -= 1.65) for (const s of [-1, 1]) b.geo(UNIT_CYL, s * 0.45, (fy + H - 0.15) / 2 + (spec.deck === 2 ? -0.6 : 0), z, 0.05, (spec.deck === 2 ? o.deck2 : H - 0.15) - fy, 0.05, '#ffcf1f');
    for (const s of [-1, 1]) b.geo(UNIT_CYL, s * 0.45, (spec.deck === 2 ? o.deck2 - 0.15 : H - 0.3), 0, 0.045, L - 2, 0.045, '#ffcf1f', 0, Math.PI / 2);
  }
  // ===== Cửa =====
  const doors = o.doors.map(([zc, w]) => {
    const leaves = [];
    const h = o.winTop - 0.32;
    for (const k of [-1, 1]) {
      const g = new THREE.Group();
      const fr = new THREE.Mesh(UNIT_BOX, toon(dark)); fr.scale.set(0.05, h, w / 2 - 0.02); g.add(fr);
      const gl = new THREE.Mesh(UNIT_BOX, GLASS_DARK); gl.scale.set(0.06, h - 0.25, w / 2 - 0.14); g.add(gl);
      g.position.set(-W / 2 + 0.03, 0.32 + h / 2, zc + k * w / 4);
      body.add(g);
      leaves.push({ g, k, z0: zc + k * w / 4, w });
    }
    // bậc lên xuống
    b.box(-W / 2 + 0.4, 0.3, zc, 0.6, Math.max(0.05, fy - 0.3), w, '#5a5e66');
    return { zc, w, leaves };
  });

  const mainMat = toon('#ffffff', { vertexColors: true });
  const mainMesh = b.mesh(mainMat, true);
  body.add(mainMesh);
  const glassMesh = new THREE.Mesh(glassB.build(), GLASS); glassMesh.renderOrder = 1; body.add(glassMesh);

  // lớp sơn họa tiết 2 bên
  const texL = drawLivery(spec, o, true, routeLabel), texR = drawLivery(spec, o, false, routeLabel);
  for (const side of ['left', 'right']) {
    const sb = new Batch();
    const sgn = side === 'left' ? 1 : -1;
    for (const [z0, z1, y0, y1] of skins[side]) {
      const u0 = side === 'left' ? (L / 2 - z1) / L : (z0 + L / 2) / L;
      const v0 = (y0 - 0.3) / (H - 0.3);
      sb.geo(new THREE.PlaneGeometry(1, 1), sgn * (W / 2 + 0.004), (y0 + y1) / 2, (z0 + z1) / 2, z1 - z0, y1 - y0, 1, '#ffffff', sgn * Math.PI / 2, 0, 0, [u0, v0, (z1 - z0) / L, (y1 - y0) / (H - 0.3)]);
    }
    const m = sb.mesh(toon('#ffffff', { map: side === 'left' ? texL : texR }), false);
    body.add(m);
  }

  // ===== Đèn =====
  const lightMats = {
    head: new THREE.MeshBasicMaterial({ color: '#fffbe8', toneMapped: false }),
    tail: new THREE.MeshBasicMaterial({ color: '#8a1010', toneMapped: false }),
    ind: new THREE.MeshBasicMaterial({ color: '#6a4a10', toneMapped: false }),
    cabin: new THREE.MeshBasicMaterial({ color: '#f4f6ff', toneMapped: false }),
    rev: new THREE.MeshBasicMaterial({ color: '#c8c8c8', toneMapped: false }),
  };
  const lb = { head: new Batch(), tail: new Batch(), ind: new Batch(), cabin: new Batch(), rev: new Batch() };
  for (const s of [-1, 1]) {
    lb.head.geo(UNIT_SPH2, s * (W / 2 - 0.32), 0.78, fz + 0.05, 0.42, 0.24, 0.1, '#fff');
    if (spec.extras.lightbar) lb.head.box(s * (W / 2 - 0.6), 0.95, fz + 0.045, 0.6, 0.04, 0.02, '#fff');
    lb.ind.box(s * (W / 2 - 0.08), 0.72, fz + 0.04, 0.14, 0.16, 0.04, '#fff');
    lb.ind.box(s * (W / 2 - 0.08), 0.95, -L / 2 - 0.01, 0.14, 0.16, 0.04, '#fff');
    lb.tail.box(s * (W / 2 - 0.22), 0.55, -L / 2 - 0.01, 0.22, 0.4, 0.04, '#fff');
    lb.tail.box(s * (W / 2 - 0.12), H - 0.25, -L / 2 - 0.01, 0.1, 0.1, 0.04, '#fff');
    lb.rev.box(s * (W / 2 - 0.5), 0.5, -L / 2 - 0.01, 0.16, 0.12, 0.04, '#fff');
  }
  if (!(spec.deck === 2 && spec.extras.openTop)) for (let z = L / 2 - 1.5; z > -L / 2 + 0.6; z -= 2.2) lb.cabin.box(0, H - 0.17, z, 0.35, 0.03, 1.4, '#fff');
  if (spec.deck === 2) for (let z = L / 2 - 1.5; z > -L / 2 + 0.6; z -= 2.2) lb.cabin.box(0, o.deck2 - 0.13, z, 0.35, 0.03, 1.4, '#fff');
  for (const k in lb) { const m = new THREE.Mesh(lb[k].build(), lightMats[k]); body.add(m); }
  // đèn lồng trang trí (phiên bản đặc biệt)
  if (spec.extras.lanterns) for (const s of [-1, 1]) { const m = new THREE.Mesh(UNIT_SPH2, new THREE.MeshBasicMaterial({ color: '#ff3a2a' })); m.scale.set(0.35, 0.45, 0.35); m.position.set(s * (W / 2 - 0.3), H + 0.25, L / 2 - 0.5); body.add(m); }

  // ===== Bánh xe =====
  const wheels = [];
  const rimC = spec.extras.chrome ? '#dfe6ee' : spec.extras.gold ? '#f5d46a' : '#b8bcc4';
  const tireG = new THREE.CylinderGeometry(o.wr, o.wr, 0.34, 20); tireG.rotateZ(Math.PI / 2);
  const rimB = new Batch();
  rimB.geo(UNIT_CYL, 0.18, 0, 0, o.wr * 1.25, 0.04, o.wr * 1.25, rimC, 0, 0, Math.PI / 2);
  const spokes = spec.extras.rims === 'star' ? 5 : spec.extras.rims === 'spoke' ? 8 : 0;
  for (let k = 0; k < spokes; k++) rimB.geo(UNIT_BOX, 0.2, 0, 0, 0.03, o.wr * 1.1, 0.08, shade(rimC, -0.2), 0, k / spokes * Math.PI);
  rimB.geo(UNIT_CYL, 0.21, 0, 0, 0.22, 0.04, 0.22, '#7a7e86', 0, 0, Math.PI / 2);
  const rimGeo = rimB.build();
  const rimMat = toon('#ffffff', { vertexColors: true });
  o.axles.forEach((z, ai) => {
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(s * (W / 2 - 0.2), o.wr, z);
      const spin = new THREE.Group(); pivot.add(spin);
      const t = new THREE.Mesh(tireG, RUBBER); t.castShadow = true; spin.add(t);
      const r = new THREE.Mesh(rimGeo, rimMat); r.scale.x = s; spin.add(r);
      root.add(pivot);
      wheels.push({ pivot, spin, front: ai === 0 });
    }
  });

  // ===== Buồng lái chi tiết (chỉ xe của người chơi) =====
  const out = { root, body, o, wheels, doors, seats, lightMats, spec, mainMesh };
  if (opts.cockpit) {
    // vô lăng
    const wheel = new THREE.Group();
    const torus = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.028, 8, 28), toon('#1e1e22'));
    wheel.add(torus);
    for (let k = 0; k < 3; k++) { const sp = new THREE.Mesh(UNIT_BOX, toon('#2a2a30')); sp.scale.set(0.04, 0.22, 0.02); sp.position.y = -0.1; sp.rotation.z = 0; const h = new THREE.Group(); h.rotation.z = k * 2.094 + Math.PI; h.add(sp); wheel.add(h); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 16), toon('#3a3a40')); hub.rotation.x = Math.PI / 2; wheel.add(hub);
    const wheelMount = new THREE.Group();
    wheelMount.position.set(o.eye.x, o.eye.y - 0.68, o.eye.z + 0.56);
    wheelMount.rotation.x = 1.0; // nghiêng về phía tài xế (gần nằm ngang như xe buýt)
    wheelMount.add(wheel);
    const col = new THREE.Mesh(UNIT_CYL, toon('#2a2a30')); col.scale.set(0.07, 0.5, 0.07); col.position.set(0, 0, 0.25); col.rotation.x = Math.PI / 2; wheelMount.add(col);
    body.add(wheelMount);
    out.steerWheel = wheel;
    // đồng hồ (vẽ canvas)
    const gc = canvas(512, 200);
    const gt = canvasTex(gc);
    const gauge = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.217), new THREE.MeshBasicMaterial({ map: gt, toneMapped: false }));
    gauge.position.set(o.eye.x, o.eye.y - 0.4, o.eye.z + 0.88); gauge.rotation.y = Math.PI; gauge.rotation.x = 0.55;
    body.add(gauge);
    out.gauge = { canvas: gc, tex: gt, ctx: gc.getContext('2d') };
    // gương chiếu hậu
    out.mirrors = [];
    const mkMirror = (pos, size, camYaw, faceYaw, res, name) => {
      const rt = new THREE.WebGLRenderTarget(res[0], res[1], { samples: 0 });
      rt.texture.colorSpace = THREE.SRGBColorSpace;
      const g = new THREE.PlaneGeometry(size[0], size[1]);
      const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); // lật như gương
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: rt.texture, toneMapped: false }));
      const frame = new THREE.Mesh(UNIT_BOX, toon('#1e1e22')); frame.scale.set(size[0] + 0.06, size[1] + 0.06, 0.06);
      const holder = new THREE.Group(); holder.position.copy(pos); holder.rotation.y = faceYaw;
      m.position.z = -0.035; m.rotation.y = Math.PI; holder.add(frame); holder.add(m);
      body.add(holder);
      const cam = new THREE.PerspectiveCamera(name === 'center' ? 30 : 46, res[0] / res[1], 0.3, 260);
      cam.position.copy(pos); cam.rotation.order = 'YXZ'; cam.rotation.y = camYaw; cam.rotation.x = name === 'center' ? -0.02 : -0.13;
      body.add(cam);
      out.mirrors.push({ rt, cam, mesh: m, holder, name });
      return holder;
    };
    const my = o.eye.y - 0.15, mz = L / 2 + 0.45;
    // tay gương
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(UNIT_BOX, toon('#1e1e22'));
      arm.scale.set(0.05, 0.05, 0.62); arm.position.set(s * (W / 2 - 0.05), my + 0.5, L / 2 + 0.16); body.add(arm); (out.arms ||= []).push(arm);
      const arm2 = new THREE.Mesh(UNIT_BOX, toon('#1e1e22')); arm2.scale.set(0.05, 0.3, 0.05); arm2.position.set(s * (W / 2 + 0.02), my + 0.35, mz); body.add(arm2); out.arms.push(arm2);
    }
    mkMirror(new THREE.Vector3(W / 2 + 0.08, my, mz), [0.26, 0.42], -0.16, 0.55, MIR, 'left');
    mkMirror(new THREE.Vector3(-W / 2 - 0.08, my, mz), [0.26, 0.42], 0.16, -0.75, MIR, 'right');
    mkMirror(new THREE.Vector3(o.eye.x - 0.75, o.winTop - 0.1, fz - wsBack - 0.06), [0.28, 0.08], 0, -0.6, [300, 84], 'center');
    // hình người lái (thấy ở gương/ngoài)
  }
  // người lái ngồi (luôn có, ẩn khi ở buồng lái)
  return out;
}

// ===== Vẽ đồng hồ táp-lô =====
export function drawGauge(G, st) {
  const x = G.ctx;
  x.fillStyle = '#0e1014'; x.fillRect(0, 0, 512, 200);
  const dial = (cx, cy, r, val, max, label, ticks, col) => {
    x.strokeStyle = '#3a3f48'; x.lineWidth = 10; x.beginPath(); x.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 2.25); x.stroke();
    const a = Math.PI * 0.75 + Math.min(1, val / max) * Math.PI * 1.5;
    x.strokeStyle = col; x.beginPath(); x.arc(cx, cy, r, Math.PI * 0.75, a); x.stroke();
    x.fillStyle = '#ffffff'; x.font = `600 13px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let i = 0; i <= ticks; i++) { const t = Math.PI * 0.75 + i / ticks * Math.PI * 1.5; x.fillText(Math.round(max * i / ticks), cx + Math.cos(t) * (r - 20), cy + Math.sin(t) * (r - 20)); }
    x.strokeStyle = '#ff4a3a'; x.lineWidth = 4; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6)); x.stroke();
    x.fillStyle = '#ddd'; x.beginPath(); x.arc(cx, cy, 7, 0, 7); x.fill();
    x.fillStyle = '#9aa'; x.font = `700 13px ${FONT}`; x.fillText(label, cx, cy + r * 0.55);
  };
  const vmaxD = Math.ceil((st.vmax + 20) / 20) * 20;
  dial(120, 105, 82, Math.abs(st.kmh), vmaxD, 'km/h', vmaxD / 20, '#4ad0ff');
  if (st.electric) dial(392, 105, 82, st.power * 100, 100, 'kW %', 5, '#5aff8a');
  else dial(392, 105, 82, st.rpm / 100, 30, 'x100 v/p', 6, '#ffb03a');
  // giữa
  x.fillStyle = '#ffffff'; x.font = `900 46px ${FONT}`; x.textAlign = 'center';
  x.fillText(Math.round(Math.abs(st.kmh)), 256, 70);
  x.font = `800 28px ${FONT}`; x.fillStyle = st.gear === 'R' ? '#ff6a4a' : '#5aff8a'; x.fillText(st.gear, 256, 118);
  x.font = `700 15px ${FONT}`; x.fillStyle = st.doors ? '#ffb03a' : '#556'; x.fillText(st.doors ? 'CỬA MỞ' : 'CỬA ĐÓNG', 256, 150);
  x.fillStyle = '#889'; x.fillText(st.clock, 256, 178);
  // xi nhan
  x.fillStyle = st.blinkOn && st.ind < 0 ? '#5aff5a' : '#223';
  x.beginPath(); x.moveTo(205, 25); x.lineTo(225, 12); x.lineTo(225, 38); x.fill();
  x.fillStyle = st.blinkOn && st.ind > 0 ? '#5aff5a' : '#223';
  x.beginPath(); x.moveTo(307, 25); x.lineTo(287, 12); x.lineTo(287, 38); x.fill();
  if (st.handbrake) { x.fillStyle = '#ff3a3a'; x.font = `900 18px ${FONT}`; x.fillText('(P)', 256, 25); }
  G.tex.needsUpdate = true;
}

// ===== Vật lý lái xe =====
export class Driver {
  constructor(model, world) {
    this.m = model; this.w = world; const o = model.o;
    this.spec = model.spec;
    this.x = 0; this.z = 0; this.yaw = 0; this.v = 0; this.steer = 0; this.y = 0; this.pitch = 0;
    this.gear = 1; this.doors = false; this.doorT = 0; this.rpm = 700; this.power = 0; this.gearIdx = 1;
    this.roll = 0; this.pitchDyn = 0; this.wheelRot = 0; this.handbrake = false;
    this.latAcc = 0; this.lonAcc = 0; this.prevV = 0; this.prevYaw = 0;
    this.ind = 0; this.offroad = false; this.near = {}; this.engineOn = true;
    this.r = o.W / 2 + 0.02;
    const n = Math.max(2, Math.ceil(o.L / (o.W * 0.95)));
    this.circles = [];
    for (let k = 0; k < n; k++) this.circles.push(-o.L / 2 + o.W / 2 + (o.L - o.W) * k / (n - 1));
    this.crashCooldown = 0;
  }
  place(x, z, yaw) { this.x = x; this.z = z; this.yaw = yaw; this.v = 0; this.steer = 0; this.prevYaw = yaw; this.prevV = 0; this.y = 0; this.pitch = 0; this.gear = 1; }
  update(dt, inp, agents, onCrash) {
    const s = this.spec, o = this.m.o;
    const vmax = s.vmax / 3.6;
    // cần số tự động: giữ phanh khi dừng => lùi
    if (inp.toggleReverse) { if (Math.abs(this.v) < 0.5) this.gear = this.gear > 0 ? -1 : 1; }
    let throttle = inp.throttle, brake = inp.brake;
    if (this.doors || !this.engineOn || this.handbrake) throttle = 0; // khóa an toàn khi mở cửa, chưa nổ máy
    // lái
    const sMax = 0.74 / (1 + Math.abs(this.v) / 13);
    const target = inp.steer * sMax;
    const rate = inp.steerAbs ? 6 : 1.7;
    this.steer += Math.max(-rate * dt, Math.min(rate * dt, target - this.steer));
    if (inp.steer === 0 && !inp.steerAbs) this.steer *= Math.pow(0.02, dt * (0.5 + Math.abs(this.v) / 12));
    // lực
    const dir = this.gear;
    let acc = 0;
    if (throttle > 0) {
      const vlim = dir > 0 ? vmax : 4.5;
      const sp = Math.abs(this.v);
      acc += dir * throttle * s.acc * Math.max(0, 1 - Math.pow(sp / vlim, 2.2)) * (s.electric ? 1.1 : 1);
    }
    const sgnV = Math.sign(this.v);
    let decel = 0;
    if (brake > 0) decel += brake * (this.w.rain ? 5.2 : 6.6);
    if (this.handbrake || inp.handbrake) decel += 5;
    decel += 0.25 + 0.0009 * this.v * this.v;
    if (this.offroad) decel += 1.2;
    if (inp.coast) decel += 0.9; // nhả ga: phanh động cơ
    // dốc
    acc += -9.8 * Math.sin(this.pitch) * -1 * 0.9 * (Math.cos(0));
    const dv = acc * dt;
    this.v += dv;
    const dec = decel * dt;
    if (Math.abs(this.v) <= dec && throttle < 0.05) this.v = 0;
    else this.v -= Math.sign(this.v || sgnV) * dec;
    if (this.v > vmax * 1.08) this.v = vmax * 1.08;
    // hướng
    const yawRate = -this.v * Math.tan(this.steer) / o.wb * s.grip;
    this.yaw += yawRate * dt;
    this.x += Math.sin(this.yaw) * this.v * dt;
    this.z += Math.cos(this.yaw) * this.v * dt;
    // va chạm
    this.crashCooldown -= dt;
    this.collide(agents, onCrash, dt);
    // độ cao + chúi
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const hF = this.w.heightAt(this.x + fx * o.zF, this.z + fz * o.zF);
    const hR = this.w.heightAt(this.x + fx * o.zR, this.z + fz * o.zR);
    const yT = (hF * (-o.zR) + hR * o.zF) / (o.zF - o.zR);
    this.y += (yT - this.y) * Math.min(1, dt * 12);
    const pT = Math.atan2(hR - hF, o.wb);
    this.pitch += (pT - this.pitch) * Math.min(1, dt * 8);
    this.w.nearest(this.x, this.z, this.near, this.yaw);
    this.offroad = this.near.over > -0.2;
    // gia tốc cảm nhận (lắc thân)
    this.latAcc = this.v * yawRate;
    this.lonAcc = (this.v - this.prevV) / Math.max(dt, 1e-3);
    this.prevV = this.v;
    const kRoll = 0.012 * (100 / (60 + s.comfort));
    this.roll += ((this.latAcc * kRoll) - this.roll) * Math.min(1, dt * 5);
    this.pitchDyn += ((-this.lonAcc * 0.006) - this.pitchDyn) * Math.min(1, dt * 5);
    // vòng tua giả lập số tự động
    const kmh = Math.abs(this.v) * 3.6;
    if (s.electric) { this.rpm = kmh * 60; this.power = Math.max(throttle * 0.9 * (1 - kmh / (s.vmax * 1.2)), 0); }
    else {
      const shifts = [0, 14, 26, 40, 56, 74, 200];
      while (this.gearIdx < 6 && kmh > shifts[this.gearIdx]) this.gearIdx++;
      while (this.gearIdx > 1 && kmh < shifts[this.gearIdx - 1] - 4) this.gearIdx--;
      const lo = shifts[this.gearIdx - 1], hi = shifts[this.gearIdx];
      const t = Math.min(1, (kmh - lo) / Math.max(1, Math.min(hi, 120) - lo));
      const targ = 750 + t * 1500 + throttle * 350;
      this.rpm += (targ - this.rpm) * Math.min(1, dt * 6);
    }
    // cửa
    this.doorT += ((this.doors ? 1 : 0) - this.doorT) * Math.min(1, dt * 3.2);
    this.wheelRot += this.v * dt / o.wr;
    this.apply();
  }
  collide(agents, onCrash, dt) {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    let px = 0, pz = 0, hit = null, hitN = 0;
    const r = this.r;
    for (const cz of this.circles) {
      const cx = this.x + fx * cz, czz = this.z + fz * cz;
      for (const c of this.w.collidersNear(cx, czz)) {
        let dx, dz, d, pen;
        if (c.t === 0) {
          dx = cx - c.x; dz = czz - c.z; d = Math.hypot(dx, dz); pen = r + c.r - d;
          if (pen > 0) { dx /= d || 1; dz /= d || 1; }
        } else {
          const lx0 = cx - c.x, lz0 = czz - c.z;
          const lx = lx0 * c.c - lz0 * c.s, lz = lx0 * c.s + lz0 * c.c;
          const qx = Math.max(-c.hw, Math.min(c.hw, lx)), qz = Math.max(-c.hd, Math.min(c.hd, lz));
          let ex = lx - qx, ez = lz - qz; d = Math.hypot(ex, ez);
          if (d < 1e-4) { // bên trong hộp
            const ax = c.hw - Math.abs(lx), az = c.hd - Math.abs(lz);
            if (ax < az) { ex = Math.sign(lx); ez = 0; d = -ax; } else { ex = 0; ez = Math.sign(lz); d = -az; }
            pen = r - d;
          } else { pen = r - d; ex /= d; ez /= d; }
          if (pen > 0) { dx = ex * c.c + ez * c.s; dz = -ex * c.s + ez * c.c; }
        }
        if (pen > 0) { px += dx * pen; pz += dz * pen; hit = 'static'; hitN = Math.max(hitN, Math.abs(this.v * (dx * fx + dz * fz))); }
      }
      if (agents) for (const a of agents) {
        const dx = cx - a.x, dz = czz - a.z;
        if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
        const d = Math.hypot(dx, dz), pen = r + a.r - d;
        if (pen > 0) {
          const nx = dx / (d || 1), nz = dz / (d || 1);
          const moto = a.t.k === 'moto' || Math.abs(this.v) < 2.2, cl = this.v * -(nx * fx + nz * fz); // tốc độ lao vào nhau
          a.ox -= nx * pen * (moto ? 1 : 0.55); a.oz -= nz * pen * (moto ? 1 : 0.55);
          if (!moto) { px += nx * pen * 0.45; pz += nz * pen * 0.45; hit = a; }
          if (cl > (moto ? 3.2 : 2.3)) { hit = a; hitN = Math.max(hitN, cl); a.bump(); }
        }
      }
    }
    if (hit) {
      this.x += px; this.z += pz;
      const fwd = (px * fx + pz * fz);
      if (fwd * this.v < 0) this.v *= 0.35;
      if (hitN > 1.6 && this.crashCooldown <= 0) { this.crashCooldown = 1.2; onCrash && onCrash(hitN, hit); }
    }
    // giới hạn thế giới
    const B = this.w.worldBox;
    this.x = Math.max(B.gx0 + 4, Math.min(B.gx1 - 4, this.x));
    this.z = Math.max(B.gz0 + 4, Math.min(B.gz1 - 4, this.z));
  }
  apply() {
    const m = this.m;
    m.root.position.set(this.x, this.y, this.z);
    m.root.rotation.order = 'YXZ';
    m.root.rotation.set(this.pitch, this.yaw, 0);
    m.body.rotation.z = Math.max(-0.06, Math.min(0.06, this.roll));
    m.body.rotation.x = Math.max(-0.03, Math.min(0.03, this.pitchDyn));
    for (const w of m.wheels) {
      w.spin.rotation.x = this.wheelRot;
      if (w.front) w.pivot.rotation.y = -this.steer;
    }
    if (m.steerWheel) m.steerWheel.rotation.z = this.steer * 7;
    // cửa trượt ra ngoài và sang 2 bên
    const t = this.doorT;
    for (const d of m.doors) for (const l of d.leaves) {
      l.g.position.x = -m.o.W / 2 + 0.03 - Math.min(t * 3, 1) * 0.12;
      l.g.position.z = l.z0 + l.k * Math.max(0, t * 1.2 - 0.2) * (l.w / 2 - 0.05);
    }
  }
  get kmh() { return this.v * 3.6; }
}
