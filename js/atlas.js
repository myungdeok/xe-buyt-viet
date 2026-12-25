// Vẽ mặt tiền nhà (cửa sổ, ban công, biển hiệu) vào một tấm ảnh lớn dùng chung
import * as THREE from 'three';
import { canvas, canvasTex, roundRect, fitText, shade, FONT } from './gfx.js';

const T = 256, G = 8, SIZE = T * G;

export function buildAtlas(map, rand) {
  const c = canvas(SIZE, SIZE), ctx = c.getContext('2d');
  const e = canvas(SIZE, SIZE), ex = e.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, SIZE, SIZE);
  ex.fillStyle = '#000'; ex.fillRect(0, 0, SIZE, SIZE);
  let slot = 1;
  const tiles = { floor: [], shop: [] };
  const rectOf = (k) => {
    const gx = k % G, gy = Math.floor(k / G);
    const pad = 3 / SIZE;
    // UV: v tính từ dưới lên
    return [gx / G + pad, 1 - (gy + 1) / G + pad, 1 / G - 2 * pad, 1 / G - 2 * pad];
  };
  const next = () => { const k = slot++; return { k, x: (k % G) * T, y: Math.floor(k / G) * T }; };
  const kind = map.buildings.kind;
  const pal = map.buildings.palette;
  const night = map.night;

  // ===== Tầng trên =====
  pal.forEach((wall, pi) => {
    for (let v = 0; v < 3; v++) {
      const s = next();
      ctx.save(); ctx.translate(s.x, s.y); ex.save(); ex.translate(s.x, s.y);
      drawFloor(ctx, ex, kind, wall, v, rand, night);
      ctx.restore(); ex.restore();
      tiles.floor.push({ uv: rectOf(s.k), wall, pi });
    }
  });
  // ===== Tầng trệt: cửa hàng có biển hiệu =====
  const signColors = ['#e8452c', '#1e6fd9', '#f5b700', '#2fa84f', '#8e44ad', '#ff6f91', '#00a6a6', '#c0392b'];
  const nShop = Math.min(64 - slot - 8, 40);
  for (let i = 0; i < nShop; i++) {
    const s = next();
    const wall = pal[i % pal.length];
    const text = map.signs[i % map.signs.length];
    const sc = signColors[(i * 3 + 1) % signColors.length];
    ctx.save(); ctx.translate(s.x, s.y); ex.save(); ex.translate(s.x, s.y);
    drawShop(ctx, ex, kind, wall, text, sc, i, rand, night);
    ctx.restore(); ex.restore();
    tiles.shop.push({ uv: rectOf(s.k), wall });
  }
  // công sở kiểu Pháp (4) + nhà văn phòng kính (4)
  tiles.col = []; tiles.off = [];
  for (let i = 0; i < 8 && slot < 64; i++) {
    const s = next();
    ctx.save(); ctx.translate(s.x, s.y); ex.save(); ex.translate(s.x, s.y);
    if (i < 4) { drawColonial(ctx, ex, ['#f0c75e', '#f3d583', '#efe3c4', '#e9b84f'][i], i, rand); tiles.col.push({ uv: rectOf(s.k), wall: ['#f0c75e', '#f3d583', '#efe3c4', '#e9b84f'][i] }); }
    else { const w = ['#cfd8de', '#b8c6d2', '#d9cdbb', '#a9bccb'][i - 4]; drawFloor(ctx, ex, i % 2 ? 'hotel' : 'tower', w, i % 3, rand, true); tiles.off.push({ uv: rectOf(s.k), wall: w }); }
    ctx.restore(); ex.restore();
  }
  tiles.white = [1 / SIZE * 2, 1 - 1 / G + 2 / SIZE, 1 / SIZE * 4, 1 / SIZE * 4];
  const tex = canvasTex(c); tex.generateMipmaps = true;
  const emis = night ? canvasTex(e) : null;
  return { tex, emis, tiles };
}

function drawColonial(ctx, ex, wall, v, rand) {
  ctx.fillStyle = wall; ctx.fillRect(0, 0, T, T);
  ctx.fillStyle = '#fff6dc'; ctx.fillRect(0, 0, T, 14); ctx.fillRect(0, T - 20, T, 20); ctx.fillRect(0, 0, 14, T); ctx.fillRect(T - 14, 0, 14, T);
  for (const wx of [46, 146]) {
    ctx.fillStyle = '#fff6dc'; ctx.beginPath(); ctx.arc(wx + 32, 66, 42, Math.PI, 0); ctx.fill(); ctx.fillRect(wx - 10, 66, 84, 158);
    ctx.fillStyle = '#35506a'; ctx.beginPath(); ctx.arc(wx + 32, 68, 32, Math.PI, 0); ctx.fill(); ctx.fillRect(wx, 68, 64, 146);
    windowGlow(ex, wx, 68, 64, 146, rand, 0.5);
    ctx.fillStyle = v % 2 ? '#2f7a5a' : '#3a8a62';
    ctx.fillRect(wx, 78, 28, 136); ctx.fillRect(wx + 36, 78, 28, 136);
    ctx.fillStyle = 'rgba(0,0,0,.18)'; for (let k = 84; k < 210; k += 9) { ctx.fillRect(wx + 3, k, 22, 3); ctx.fillRect(wx + 39, k, 22, 3); }
  }
}

function windowGlow(ex, x, y, w, h, rand, p = 0.6) {
  if (rand() < p) {
    const cols = ['#ffd890', '#fff0c8', '#ffc070', '#cfe6ff', '#ffb0d0'];
    ex.fillStyle = cols[Math.floor(rand() * cols.length)];
    ex.fillRect(x, y, w, h);
  }
}

function drawFloor(ctx, ex, kind, wall, v, rand, night) {
  ctx.fillStyle = wall; ctx.fillRect(0, 0, T, T);
  // đường viền sàn
  ctx.fillStyle = shade(wall, -0.12); ctx.fillRect(0, T - 14, T, 14);
  ctx.fillStyle = shade(wall, 0.08); ctx.fillRect(0, 0, T, 6);
  if (kind === 'tube') {
    // cửa sổ cao với cửa chớp xanh kiểu Hà Nội
    const wx = 58, wy = 36, ww = 140, wh = 160;
    ctx.fillStyle = shade(wall, -0.25); ctx.fillRect(wx - 8, wy - 10, ww + 16, wh + 14);
    ctx.fillStyle = '#3b4b5c'; ctx.fillRect(wx, wy, ww, wh);
    windowGlow(ex, wx, wy, ww, wh, rand, 0.7);
    const sh = ['#2f8f5f', '#3a7fb5', '#7a5a3a', '#2f8f5f'][v % 4];
    if (v !== 2) {
      for (const sx of [wx - 34, wx + ww + 4]) {
        ctx.fillStyle = sh; ctx.fillRect(sx, wy, 30, wh);
        ctx.fillStyle = shade(sh, -0.15);
        for (let k = 8; k < wh; k += 10) ctx.fillRect(sx + 3, wy + k, 24, 4);
      }
    } else {
      ctx.fillStyle = '#f0f0f0'; ctx.fillRect(wx + ww / 2 - 3, wy, 6, wh);
      ctx.fillRect(wx, wy + wh / 2 - 3, ww, 6);
    }
    // lan can ban công
    ctx.fillStyle = '#2a2a2a';
    ctx.fillRect(20, 196, T - 40, 6);
    for (let k = 24; k < T - 20; k += 14) ctx.fillRect(k, 200, 4, 40);
    ctx.fillRect(20, 236, T - 40, 5);
    // chậu cây
    if (rand() < 0.7) { ctx.fillStyle = '#b5543a'; ctx.fillRect(40, 220, 30, 18); ctx.fillStyle = '#3d9a4a'; ctx.beginPath(); ctx.arc(55, 214, 16, 0, 7); ctx.fill(); }
    if (rand() < 0.5) { ctx.fillStyle = '#e8e8e8'; roundRect(ctx, 180, 150, 50, 34, 4); ctx.fill(); ctx.fillStyle = '#999'; ctx.fillRect(186, 158, 38, 3); ctx.fillRect(186, 166, 38, 3); }
  } else if (kind === 'oldhouse') {
    ctx.fillStyle = '#6b3b1f'; ctx.fillRect(18, 40, T - 36, 180);
    ctx.fillStyle = '#8b5a2b';
    for (let k = 0; k < 4; k++) { ctx.fillRect(28 + k * 52, 52, 44, 156); }
    ctx.fillStyle = '#3a2010';
    for (let k = 0; k < 4; k++) for (let j = 0; j < 6; j++) ctx.fillRect(34 + k * 52, 60 + j * 24, 32, 6);
    windowGlow(ex, 28, 52, 200, 156, rand, 0.5);
    if (night) { ex.globalAlpha = 0.35; ex.fillStyle = '#ff9a40'; ex.fillRect(18, 40, T - 36, 180); ex.globalAlpha = 1; }
    ctx.fillStyle = '#5a2f15'; ctx.fillRect(10, 222, T - 20, 10);
  } else if (kind === 'villa') {
    const n = v === 1 ? 1 : 2;
    for (let k = 0; k < n; k++) {
      const ww = n === 1 ? 120 : 80, wx = n === 1 ? 68 : 30 + k * 116, wy = 50, wh = 130;
      ctx.fillStyle = '#ffffff'; ctx.fillRect(wx - 8, wy - 8, ww + 16, wh + 16);
      ctx.fillStyle = '#6a8fb0'; ctx.fillRect(wx, wy, ww, wh);
      windowGlow(ex, wx, wy, ww, wh, rand, 0.4);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(wx + ww / 2 - 3, wy, 6, wh); ctx.fillRect(wx, wy + 50, ww, 5);
      ctx.beginPath(); ctx.moveTo(wx - 10, wy - 8); ctx.lineTo(wx + ww / 2, wy - 36); ctx.lineTo(wx + ww + 10, wy - 8); ctx.fill();
      // hộp hoa
      ctx.fillStyle = '#7a4a2a'; ctx.fillRect(wx - 4, wy + wh + 6, ww + 8, 14);
      const fl = ['#ff5a8a', '#ffd23f', '#ff8a3d', '#c05aff', '#ffffff'];
      for (let j = 0; j < 8; j++) { ctx.fillStyle = fl[(j + v) % 5]; ctx.beginPath(); ctx.arc(wx + 6 + j * (ww / 8), wy + wh + 4, 7, 0, 7); ctx.fill(); }
    }
  } else if (kind === 'hotel') {
    ctx.fillStyle = ['#5fa8d8', '#6fbad0', '#86a8e0'][v]; ctx.fillRect(14, 22, T - 28, 170);
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.beginPath(); ctx.moveTo(30, 22); ctx.lineTo(90, 22); ctx.lineTo(40, 192); ctx.lineTo(14, 192); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(T / 2 - 4, 22, 8, 170);
    windowGlow(ex, 14, 22, T - 28, 170, rand, 0.5);
    // ban công kính
    ctx.fillStyle = '#e8f6ff'; ctx.fillRect(6, 196, T - 12, 46);
    ctx.fillStyle = '#b8d8ea'; ctx.fillRect(6, 196, T - 12, 6);
  } else {
    // tower: lưới cửa sổ kính
    const glass = ['#1e2d4a', '#22344f', '#2a2e48'][v];
    ctx.fillStyle = glass; ctx.fillRect(0, 10, T, T - 30);
    for (let k = 0; k < 4; k++) {
      const wx = 8 + k * 62;
      ctx.fillStyle = shade(glass, 0.12); ctx.fillRect(wx, 22, 52, 190);
      windowGlow(ex, wx, 22, 52, 190, rand, night ? 0.55 : 0);
      ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(wx, 22, 14, 190);
    }
    ctx.fillStyle = shade(wall, 0.1); ctx.fillRect(0, T - 20, T, 20);
  }
}

function drawShop(ctx, ex, kind, wall, text, sc, i, rand, night) {
  ctx.fillStyle = wall; ctx.fillRect(0, 0, T, T);
  if (kind === 'tower' || kind === 'hotel') {
    // sảnh kính
    ctx.fillStyle = '#2a3550'; ctx.fillRect(10, 80, T - 20, 176);
    ctx.fillStyle = '#ffe9b8'; ctx.fillRect(20, 96, T - 40, 160);
    ex.fillStyle = '#ffdca0'; ex.fillRect(20, 96, T - 40, 160);
    ctx.fillStyle = '#c7a06a'; for (let k = 0; k < 5; k++) ctx.fillRect(24 + k * 46, 170, 34, 86);
    ctx.fillStyle = '#2a3550'; for (let k = 0; k < 4; k++) ctx.fillRect(68 + k * 46, 96, 4, 160);
  } else {
    // mặt tiền cửa hàng mở
    ctx.fillStyle = '#3a2a22'; ctx.fillRect(14, 86, T - 28, 170);
    ctx.fillStyle = '#ffe2a8'; ctx.fillRect(20, 96, T - 40, 160);
    ex.fillStyle = night ? '#ffc070' : '#000'; ex.fillRect(20, 96, T - 40, 160);
    // hàng hóa
    const g = ['#e8452c', '#f5b700', '#2fa84f', '#1e6fd9', '#ff8a3d', '#ffffff'];
    for (let r = 0; r < 3; r++) for (let k = 0; k < 7; k++) {
      ctx.fillStyle = g[(k + r + i) % g.length];
      ctx.fillRect(28 + k * 30, 118 + r * 34, 22, 22);
    }
    ctx.fillStyle = '#8b5a2b'; ctx.fillRect(20, 220, T - 40, 36);
    // cửa cuốn kéo lên một nửa
    ctx.fillStyle = '#b8b8b8'; ctx.fillRect(14, 86, T - 28, 12);
    ctx.fillStyle = '#999'; for (let k = 0; k < 3; k++) ctx.fillRect(14, 88 + k * 4, T - 28, 1);
  }
  // biển hiệu
  ctx.fillStyle = sc; roundRect(ctx, 8, 10, T - 16, 66, 8); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; roundRect(ctx, 14, 16, T - 28, 54, 6); ctx.stroke();
  const fs = fitText(ctx, text, T - 44, 40, 800);
  ctx.fillStyle = '#fff7d6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, T / 2, 44);
  if (night) {
    ex.fillStyle = sc; ex.globalAlpha = 0.6; roundRect(ex, 8, 10, T - 16, 66, 8); ex.fill(); ex.globalAlpha = 1;
    ex.font = `800 ${fs}px ${FONT}`; ex.fillStyle = '#ffffff'; ex.textAlign = 'center'; ex.textBaseline = 'middle';
    ex.fillText(text, T / 2, 44);
  }
}
