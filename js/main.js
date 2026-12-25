// Xe Buýt Việt — vòng lặp game, lối chơi, giao diện
import * as THREE from 'three';
import { MAPS, COMING, LINES, BUSES, fmtMoney, fmtShort, rng } from './data.js';
import { buildWorld, ROAD_HALF, SIDEWALK, LANE } from './world.js';
import { buildBus, Driver, drawGauge } from './bus.js';
import { Traffic } from './traffic.js';
import { makePerson, animWalk, animIdle, animHop, personGeometry, PERSON_MAT } from './people.js';
import { Sound, TRACKS } from './audio.js';
import { canvas, roundRect, FONT } from './gfx.js';

const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'xbv.save.v1';
const DEFAULT = () => ({ money: 300000, owned: ['mini-1'], bus: 'mini-1', maps: ['hanoi'], map: 'hanoi', q: null, steer: 'wheel', music: 0.6, sfx: 0.8, musicOn: true, track: 0, stats: { trips: 0, pax: 0, km: 0, earned: 0 }, tut: 0 });
let save = DEFAULT();
const sound = new Sound();

function loadSave(data) {
  let s = null;
  try { const raw = localStorage.getItem(SAVE_KEY); if (raw) s = JSON.parse(raw); } catch (e) {}
  if (data && data.save && (!s || (data.save.stats?.earned || 0) >= (s.stats?.earned || 0))) s = data.save;
  if (s) save = Object.assign(DEFAULT(), s, { stats: Object.assign(DEFAULT().stats, s.stats || {}) });
  if (!BUSES.find(b => b.id === save.bus)) save.bus = 'mini-1';
  if (!MAPS.find(m => m.id === save.map)) save.map = 'hanoi';
  if (!save.q) save.q = guessQuality();
}
let saveT = 0;
function persistNow() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
function persist() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }, 300); }
function guessQuality() {
  const mobile = matchMedia('(pointer:coarse)').matches;
  const mem = navigator.deviceMemory || 4;
  return mobile ? (mem >= 6 ? 'mid' : 'low') : 'high';
}

// ===== Ba.js cơ bản =====
let renderer, scene, camera, hemi, sun, spot, spotT;
let world = null, traffic = null, model = null, drv = null, preview = null;
let mode = 'loading', camMode = 0, frameN = 0, tNow = 0;
const clock = { last: performance.now(), getDelta() { const n = performance.now(), d = (n - this.last) / 1000; this.last = n; return d; } };
const isTouch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;

function setupRenderer() {
  renderer = new THREE.WebGLRenderer({ antialias: save.q !== 'low', powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, save.q === 'high' ? 2 : save.q === 'mid' ? 1.5 : 1));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = save.q !== 'low';
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  $('app').appendChild(renderer.domElement);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 1400);
  camera.rotation.order = 'YXZ';
  hemi = new THREE.HemisphereLight('#ffffff', '#888888', 1); scene.add(hemi);
  sun = new THREE.DirectionalLight('#ffffff', 2); scene.add(sun); scene.add(sun.target);
  sun.castShadow = true;
  const sz = save.q === 'high' ? 2048 : 1024;
  sun.shadow.mapSize.set(sz, sz);
  const sc = sun.shadow.camera; sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55; sc.near = 1; sc.far = 400;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
  addEventListener('resize', onResize);
}
let rotDismiss = false;
function onResize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  checkRot();
}
function checkRot() { $('rot').classList.toggle('hide', rotDismiss || !isTouch || innerWidth > innerHeight); }
$('rotOk').onclick = () => { rotDismiss = true; checkRot(); };

function disposeTree(o) {
  o.traverse(c => {
    if (c.geometry && !c.geometry.userData.shared) c.geometry.dispose();
    const ms = Array.isArray(c.material) ? c.material : c.material ? [c.material] : [];
    for (const m of ms) for (const k of ['map', 'emissiveMap']) if (m[k] && !m[k].userData.shared) m[k].dispose();
  });
}

// ===== Tải bản đồ =====
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
function progress(p, msg) { $('loadBar').style.width = (p * 100).toFixed(0) + '%'; if (msg) $('loadMsg').textContent = msg; }

async function loadMap(id, showLoading = true) {
  const map = MAPS.find(m => m.id === id);
  if (showLoading) { $('loading').classList.remove('hide'); progress(0.15, 'Đang dựng ' + map.name + '…'); await frame(); await frame(); }
  // dọn map cũ
  if (world) { scene.remove(world.root); disposeTree(world.root); }
  if (traffic) { scene.remove(traffic.group); disposeTree(traffic.group); }
  clearPassengers();
  if (model) { if (camera.parent === model.body) scene.add(camera); scene.remove(model.root); disposeTree(model.root); for (const m of model.mirrors || []) m.rt.dispose(); model = null; drv = null; }
  if (preview) { scene.remove(preview.root); disposeTree(preview.root); preview = null; }
  progress(0.3, 'Đang xây nhà, trồng cây ở ' + map.name + '…'); await frame();
  world = buildWorld(map, save.q);
  scene.add(world.root);
  progress(0.7, 'Đang cho xe máy ra đường…'); await frame();
  traffic = new Traffic(world, scene, save.q);
  // ánh sáng
  hemi.color.set(map.hemi[0]); hemi.groundColor.set(map.hemi[1]); hemi.intensity = map.hemi[2];
  sun.color.set(map.sunColor); sun.intensity = map.sunI;
  scene.fog = new THREE.Fog(map.fog[0], map.fog[1], map.fog[2]);
  scene.background = new THREE.Color(map.fog[0]);
  if (map.night) {
    if (!spot) {
      spot = new THREE.SpotLight('#fff2d0', 60, 70, 0.55, 0.5, 1.2); spotT = new THREE.Object3D();
      scene.add(spot); scene.add(spotT); spot.target = spotT;
    }
    spot.visible = true;
  } else if (spot) spot.visible = false;
  progress(0.8, 'Khách đang ra trạm chờ…'); await frame();
  route.k = 0; route.lap = 0; resetLapStats();
  setupPassengers();
  placeBusAtStart();
  progress(0.95, 'Gần xong rồi…'); await frame();
  $('menuMapName').textContent = map.name + ' — ' + map.sub;
  $('hLimit').textContent = map.speedLimit;
  buildProgressDots();
  // biên dịch trước shader để không giật lúc đầu
  try { renderer.compile(scene, camera); } catch (e) {}
  if (showLoading) { progress(1, 'Xong!'); await frame(); $('loading').classList.add('hide'); }
}

function setBus(id) {
  const spec = BUSES.find(b => b.id === id);
  const map = world.map;
  let keep = null;
  if (drv) { keep = { x: drv.x, z: drv.z, yaw: drv.yaw }; }
  if (model) { if (camera.parent === model.body) model.body.remove(camera); scene.remove(model.root); disposeTree(model.root); for (const m of model.mirrors || []) m.rt.dispose(); }
  model = buildBus(spec, { cockpit: true, route: map.route, dest: map.stops[route.k] ? map.stops[route.k].toUpperCase() : map.name.toUpperCase() });
  scene.add(model.root);
  drv = new Driver(model, world);
  // khách ngồi
  model.seated = model.seats.map((s, i) => {
    const m = new THREE.Mesh(personGeometry(rng(i * 13 + 5), { pose: 'sit' }), PERSON_MAT);
    m.position.set(s.x, s.y + 0.36, s.z); m.visible = false; model.body.add(m); return m;
  });
  if (keep) { drv.x = keep.x; drv.z = keep.z; drv.yaw = keep.yaw; drv.y = world.heightAt(drv.x, drv.z); }
  else placeBusAtStart();
  drv.apply();
  updateSeated();
}

function placeBusAtStart() {
  if (!drv || !world) return;
  const P = world.path, L = P.len;
  const s0 = world.stops[0].s;
  const i = Math.floor((((s0 - 70) % L + L) % L) / L * P.n) % P.n;
  drv.placeAt(i, LANE);
  drv.doors = false; drv.doorT = 0;
  // dời xe khác ra xa
  if (traffic) for (const a of traffic.agents) { const ds = Math.abs(((a.s - P.s[i] + L * 1.5) % L) - L / 2); if (ds < 25) a.s = (a.s + 60) % L; }
  route.lastDs = L;
  drv.apply();
}

// ===== Lộ trình, hành khách =====
const route = { k: 0, lap: 0, lastDs: 0, service: null, lapStats: null };
let stopsState = [], walkers = [], onboard = [];
let comfort = 100, rating = 80, overT = 0, missMsgT = 0;
function resetLapStats() { route.lapStats = { fares: 0, tips: 0, fines: 0, pax: 0, served: 0, missed: 0, t0: tNow, crash: 0 }; }
function fareFor() { const s = drv ? drv.spec : BUSES[0]; return Math.round(7000 * world.map.mult * s.fare / 1000) * 1000; }

function clearPassengers() {
  for (const st of stopsState) for (const w of st.waiting) scene.remove(w.p);
  for (const w of walkers) scene.remove(w.p);
  stopsState = []; walkers = []; onboard = [];
}
function setupPassengers() {
  const r = rng(Date.now() & 0xffff);
  stopsState = world.stops.map(st => ({ st, waiting: [], refill: 0, r }));
  stopsState.forEach((s, k) => spawnWaiting(k, 2 + Math.floor(r() * 4)));
}
function spawnWaiting(k, n) {
  const S = stopsState[k], st = S.st, r = S.r;
  const N = world.stops.length;
  for (let q = 0; q < n && S.waiting.length < 10; q++) {
    const p = makePerson(r);
    const along = (r() - 0.5) * 10, lat = 0.4 + r() * 1.2;
    const x = st.wait.x + st.tx * along + st.rx * (lat - 0.8), z = st.wait.z + st.tz * along + st.rz * (lat - 0.8);
    p.position.set(x, st.y + 0.22, z);
    p.rotation.y = Math.atan2(-st.rx, -st.rz) + (r() - 0.5) * 0.6;
    scene.add(p);
    const dest = (k + 1 + Math.floor(r() * (N - 2))) % N;
    S.waiting.push({ p, dest, state: 'wait' });
  }
}
function updateSeated() {
  if (!model || !model.seated) return;
  model.seated.forEach((m, i) => m.visible = i < onboard.length);
  $('hPax').innerHTML = `${ICON_PAX}<span>${onboard.length}/${drv.spec.cap}</span>`;
}
const ICON_PAX = '<svg width="20" height="20" viewBox="0 0 24 24" fill="#1d2b4f"><circle cx="9" cy="7" r="3.5"/><path d="M2 20c0-4 3-6.5 7-6.5s7 2.5 7 6.5z"/><circle cx="17" cy="8" r="2.8" opacity=".6"/><path d="M15 13.6c3.6-.4 7 1.6 7 5.8h-4.6" opacity=".6"/></svg>';

function doorWorld(i = 0) {
  const d = model.doors[Math.min(i, model.doors.length - 1)];
  model.root.updateMatrixWorld();
  return model.root.localToWorld(new THREE.Vector3(-model.o.W / 2 - 0.7, 0, d.zc));
}
function stopFrame(st) {
  const dx = drv.x - st.x, dz = drv.z - st.z;
  const along = dx * st.tx + dz * st.tz, lat = dx * -st.tz + dz * st.tx;
  const ang = Math.atan2(Math.sin(drv.yaw - st.yaw), Math.cos(drv.yaw - st.yaw));
  return { along, lat, ang };
}

function popMoney(v, label) {
  const d = document.createElement('div');
  d.className = 'pop' + (v < 0 ? ' neg' : '');
  d.textContent = (v >= 0 ? '+' : '−') + fmtMoney(Math.abs(v)) + (label ? ' ' + label : '');
  const r = $('hMoney').getBoundingClientRect();
  d.style.left = (r.left + 10) + 'px'; d.style.top = (r.bottom + 6) + 'px';
  $('hud').appendChild(d); setTimeout(() => d.remove(), 1300);
}
function addMoney(v, label, kind) {
  save.money = Math.max(0, save.money + v);
  if (v > 0) save.stats.earned += v;
  if (route.lapStats) { if (kind === 'fare') route.lapStats.fares += v; else if (kind === 'tip') route.lapStats.tips += v; else if (kind === 'fine') route.lapStats.fines += -v; }
  popMoney(v, label); persist(); refreshMoney();
}
let toastT = 0;
function toast(text, dur = 2.2) { const t = $('toast'); t.textContent = text; t.style.opacity = 1; toastT = dur; }
function hint(text) { const h = $('hint'); if (!text) h.classList.add('hide'); else { h.classList.remove('hide'); if (h.textContent !== text) h.textContent = text; } }

function updateRoute(dt) {
  const map = world.map, P = world.path, L = P.len;
  const nst = world.stops.length;
  const S = stopsState[route.k], st = S.st;
  const nr = world.nearest(drv.x, drv.z, {}, 2);
  const ds = ((nr.s - st.s) % L + L) % L; // >0 sau trạm
  const dist = ds > L / 2 ? L - ds : -ds;  // còn bao xa tới trạm (dương = trước trạm)
  const f = stopFrame(st);
  const inZone = Math.abs(f.along) < 13 && f.lat > -4.8 && f.lat < 1.9 && Math.abs(f.ang) < 0.6;
  const stopped = Math.abs(drv.v) < 0.35;
  const sv = route.service;
  const alighting = onboard.filter(o => o.dest === route.k).length;
  // thông tin HUD
  $('hStop').textContent = st.name;
  const dm = Math.max(0, Math.round(dist));
  $('hInfo').textContent = (sv ? (sv.phase === 'done' ? 'Đã đón xong' : 'Đang đón trả khách') : (dist > 0 ? dm + ' m' : 'Đã tới')) + ` • chờ ${S.waiting.length} • xuống ${alighting}`;
  // gợi ý
  let h = '';
  if (sv) {
    if (sv.phase === 'done') h = 'Đóng cửa rồi xuất bến (CỬA / phím F)';
    else h = 'Chờ khách lên xuống…';
  } else if (inZone) {
    if (!stopped) h = 'Dừng hẳn xe lại';
    else if (!drv.doors) h = 'Mở cửa đón khách (CỬA / phím F)';
  } else if (dist > 0 && dist < 140) h = 'Sắp tới trạm ' + st.name + ' — tấp vào vịnh dừng bên phải';
  if (drv.doors && !sv && !inZone) h = 'Cửa đang mở — đóng cửa để chạy';
  if (save.tut < 1 && !h) h = isTouch ? 'Giữ GA để chạy, xoay vô lăng để lái. Chạy tới trạm đầu tiên.' : 'Giữ W để chạy, A/D để lái. Chạy tới trạm đầu tiên.';
  hint(h);
  // bắt đầu phục vụ
  if (!sv && inZone && stopped && drv.doors && drv.doorT > 0.8) {
    route.service = { k: route.k, phase: 'alight', t: 0, bay: f.lat > -2.4 };
    if (save.tut < 1) { save.tut = 1; persist(); }
  }
  if (route.service) serve(dt, inZone);
  // chạy qua trạm không dừng
  if (!route.service && route.lastDs <= 25 && ds > 25 && ds < 150) {
    const left = S.waiting.length + alighting;
    if (left > 0) { rating = Math.max(0, rating - 8); toast('Bỏ trạm ' + st.name + '! Khách phàn nàn'); route.lapStats.missed++; for (const o of onboard) if (o.dest === route.k) o.dest = (route.k + 1) % nst; }
    advanceStop();
  }
  route.lastDs = ds;
  // biển trạm phát sáng chỉ đường
  marker.visible = !route.service || route.service.phase !== 'done';
  marker.position.set(st.x, st.y + 0.08, st.z); marker.rotation.y = st.yaw;
  marker.material.opacity = 0.35 + Math.sin(tNow * 4) * 0.15;
  // nạp thêm khách ở các trạm khác
  for (let k = 0; k < nst; k++) {
    const T = stopsState[k];
    if (k === route.k) continue;
    T.refill -= dt;
    if (T.refill <= 0) { T.refill = 25 + T.r() * 30; if (T.waiting.length < 3 + drv.spec.cap / 10) spawnWaiting(k, 1 + Math.floor(T.r() * 2)); }
  }
}

function serve(dt, inZone) {
  const sv = route.service, S = stopsState[sv.k];
  sv.t -= dt;
  // rời trạm khi chưa xong
  if (!inZone && sv.phase !== 'done') {
    const left = S.waiting.length;
    if (left) { rating = Math.max(0, rating - 5); toast('Khách chưa lên hết mà đã chạy!'); }
    for (const w of walkers) if (w.then === 'board') { w.then = 'back'; }
    finishService();
    return;
  }
  if (sv.phase === 'alight') {
    if (sv.t <= 0) {
      const idx = onboard.findIndex(o => o.dest === sv.k);
      if (idx < 0) { sv.phase = 'board'; sv.t = 0.3; }
      else {
        const o = onboard.splice(idx, 1)[0]; updateSeated();
        const dw = doorWorld(model.doors.length - 1);
        const p = makePerson(S.r); p.position.copy(dw); p.position.y = S.st.y + 0.2; scene.add(p);
        walkers.push({ p, tx: S.st.wait.x + S.st.rx * 1.5 + S.st.tx * (S.r() - 0.5) * 8, tz: S.st.wait.z + S.st.rz * 1.5 + S.st.tz * (S.r() - 0.5) * 8, then: 'leave', life: 9 });
        const tip = Math.round(fareFor() * 0.4 * (comfort / 100) * (rating / 100) / 500) * 500;
        if (tip > 0) addMoney(tip, 'tip', 'tip');
        route.lapStats.pax++; save.stats.pax++;
        sv.t = 0.45;
      }
    }
  } else if (sv.phase === 'board') {
    const busy = walkers.filter(w => w.then === 'board').length;
    if (sv.t <= 0 && S.waiting.length && onboard.length + busy < drv.spec.cap) {
      const w = S.waiting.shift();
      const dw = doorWorld(0);
      walkers.push({ p: w.p, tx: dw.x, tz: dw.z, then: 'board', dest: w.dest, life: 20 });
      sv.t = 0.42;
    }
    if (!S.waiting.length && busy === 0) {
      sv.phase = 'done'; route.lapStats.served++;
      if (sv.bay) rating = Math.min(100, rating + 3);
      sound.bell();
    } else if (onboard.length >= drv.spec.cap && busy === 0) {
      sv.phase = 'done'; toast('Xe đã đầy khách!');
    }
  }
  if (sv.phase === 'done' && !drv.doors) finishService();
}
function finishService() {
  route.service = null;
  // khách quay lại trạm
  advanceStop();
}
function advanceStop() {
  const nst = world.stops.length;
  const done = route.k;
  stopsState[done].refill = 30 + stopsState[done].r() * 30;
  route.k = (route.k + 1) % nst;
  route.lastDs = world.path.len;
  buildProgressDots();
  if (route.k === 0) lapComplete();
  else sound.announce('Điểm dừng tiếp theo, ' + world.stops[route.k].name);
  setDest();
}
function setDest() {
  if (!model || !model.root.userData.sign) return;
  // cập nhật bảng LED
  const sign = model.root.userData.sign;
  const c = sign.material.map.image, x = c.getContext('2d');
  x.fillStyle = '#101010'; x.fillRect(0, 0, 512, 80);
  x.fillStyle = '#ff9a1a'; x.textBaseline = 'middle'; x.font = `900 52px ${FONT}`; x.textAlign = 'left'; x.fillText(world.map.route, 14, 44);
  const name = world.stops[route.k].name.toUpperCase();
  x.textAlign = 'center'; let fs = 44; x.font = `800 ${fs}px ${FONT}`; while (x.measureText(name).width > 380 && fs > 14) { fs -= 2; x.font = `800 ${fs}px ${FONT}`; }
  x.fillText(name, 300, 44);
  x.fillStyle = 'rgba(0,0,0,.35)'; for (let i = 0; i < 512; i += 4) x.fillRect(i, 0, 1, 80); for (let j = 0; j < 80; j += 4) x.fillRect(0, j, 512, 1);
  sign.material.map.needsUpdate = true;
}
function lapComplete() {
  const ls = route.lapStats, map = world.map;
  const bonus = ls.served ? Math.round((20000 + ls.served * 8000) * map.mult * (0.5 + rating / 100) / 1000) * 1000 : 0;
  if (bonus) addMoney(bonus, 'thưởng chuyến', 'bonus');
  save.stats.trips++; persist();
  const mins = Math.max(1, Math.round((tNow - ls.t0) / 60));
  $('sTitle').textContent = 'Hoàn thành chuyến ' + (route.lap + 1) + '!';
  $('sBody').innerHTML = `
    <span>Khách đã chở</span><span>${ls.pax}</span>
    <span>Trạm đã đón</span><span>${ls.served}/${world.stops.length}</span>
    <span>Tiền vé</span><span>${fmtMoney(ls.fares)}</span>
    <span>Tiền tip (lái êm)</span><span>${fmtMoney(ls.tips)}</span>
    <span>Thưởng chuyến</span><span>${fmtMoney(bonus)}</span>
    <span class="neg">Phạt / va chạm</span><span class="neg">−${fmtMoney(ls.fines)}</span>
    <span>Thời gian</span><span>${mins} phút</span>
    <span class="tot">Tổng thu</span><span class="tot">${fmtMoney(ls.fares + ls.tips + bonus - ls.fines)}</span>`;
  route.lap++;
  resetLapStats();
  mode = 'pause'; sound.horn(false); inp.throttle = 0;
  openSheet('summary');
  sound.bell(); setTimeout(() => sound.cash(), 300);
}

function updateWalkers(dt) {
  for (let i = walkers.length - 1; i >= 0; i--) {
    const w = walkers[i];
    w.life -= dt;
    const dx = w.tx - w.p.position.x, dz = w.tz - w.p.position.z, d = Math.hypot(dx, dz);
    const sp = 2.4;
    if (d > 0.25) {
      w.p.position.x += dx / d * Math.min(d, sp * dt); w.p.position.z += dz / d * Math.min(d, sp * dt);
      w.p.rotation.y = Math.atan2(dx, dz);
      animWalk(w.p, tNow, 1);
      if (w.then === 'board') { const dw = doorWorld(0); w.tx = dw.x; w.tz = dw.z; }
    }
    if (w.then === 'board' && d < 0.6) {
      scene.remove(w.p);
      walkers.splice(i, 1);
      onboard.push({ dest: w.dest }); updateSeated();
      addMoney(fareFor(), '', 'fare'); sound.coin();
      continue;
    }
    if (w.then === 'back') { // quay về trạm
      const S = stopsState.find(s => Math.hypot(s.st.wait.x - w.p.position.x, s.st.wait.z - w.p.position.z) < 25);
      if (S) { w.tx = S.st.wait.x; w.tz = S.st.wait.z; w.then = 'wait2'; w.S = S; }
      else { w.then = 'leave'; }
    }
    if (w.then === 'wait2' && d < 0.4) { w.S.waiting.push({ p: w.p, dest: w.dest, state: 'wait' }); walkers.splice(i, 1); continue; }
    if (w.then === 'leave' && d < 0.3) { w.tx += (Math.random() - 0.5) * 10; w.tz += (Math.random() - 0.5) * 10; }
    if (w.then === 'leave' && w.life <= 0) {
      w.p.scale.multiplyScalar(0.9);
      if (w.p.scale.x < 0.1) { scene.remove(w.p); walkers.splice(i, 1); }
    }
  }
  // khách chờ: vẫy tay / nhảy khi xe tới gần
  const near = stopsState[route.k];
  for (const S of stopsState) for (const w of S.waiting) {
    if (S === near && drv && Math.hypot(drv.x - S.st.x, drv.z - S.st.z) < 45) animHop(w.p, tNow);
    else animIdle(w.p, tNow);
  }
}

// vùng dừng phát sáng
const marker = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#3aff8a', transparent: true, opacity: 0.4, depthWrite: false }));
marker.renderOrder = 3;

// ===== Điều khiển =====
const keys = new Set();
const inp = { throttle: 0, brake: 0, steer: 0, steerAbs: false, handbrake: false, toggleReverse: false };
const touch = { gas: false, brake: false, left: false, right: false, wheel: 0, wheelHeld: false, tilt: 0 };
let look = { yaw: 0, pitch: 0, drag: false, lx: 0, ly: 0, t: 0 };
addEventListener('keydown', e => {
  if (mode !== 'drive') { if (e.key === 'Escape') closeTopSheet(); return; }
  const k = e.key.toLowerCase();
  if (!keys.has(k)) {
    if (k === 'f') toggleDoors();
    if (k === 'c') cycleCam();
    if (k === 'r') inp.toggleReverse = true;
    if (k === 'h') sound.horn(true);
    if (k === 'q') drv.ind = drv.ind === -1 ? 0 : -1;
    if (k === 'e') drv.ind = drv.ind === 1 ? 0 : 1;
    if (k === 'm') { sound.next(); showRadio(); }
    if (k === 'escape' || k === 'p') pauseGame();
  }
  keys.add(k);
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
});
addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys.delete(k); if (k === 'h') sound.horn(false); });
addEventListener('blur', () => { keys.clear(); sound.horn(false); });

function readInput(dt) {
  const up = keys.has('w') || keys.has('arrowup') || touch.gas;
  const dn = keys.has('s') || keys.has('arrowdown') || touch.brake;
  const kl = keys.has('a') || keys.has('arrowleft') || touch.left;
  const kr = keys.has('d') || keys.has('arrowright') || touch.right;
  inp.throttle += ((up ? 1 : 0) - inp.throttle) * Math.min(1, dt * (up ? 3 : 10));
  inp.brake += ((dn ? 1 : 0) - inp.brake) * Math.min(1, dt * (dn ? 4 : 12));
  if (inp.throttle < 0.02) inp.throttle = 0; if (inp.brake < 0.02) inp.brake = 0;
  inp.handbrake = keys.has(' ') || touch.hand;
  if (touch.wheelHeld || Math.abs(touch.wheel) > 0.001) { inp.steer = touch.wheel; inp.steerAbs = true; }
  else if (save.steer === 'tilt' && isTouch && tiltOn) { inp.steer = touch.tilt; inp.steerAbs = true; }
  else { inp.steer = (kr ? 1 : 0) - (kl ? 1 : 0); inp.steerAbs = false; }
  if (!touch.wheelHeld && touch.wheel !== 0) { touch.wheel *= Math.pow(0.004, dt); if (Math.abs(touch.wheel) < 0.01) touch.wheel = 0; setWheelUI(); }
}

function toggleDoors() {
  if (!drv) return;
  if (!drv.doors && Math.abs(drv.v) > 1.2) { toast('Dừng xe rồi mới mở cửa'); return; }
  drv.doors = !drv.doors; sound.door(drv.doors);
  $('tDoor').classList.toggle('on', drv.doors);
}
function cycleCam() { setCam((camMode + 1) % 3); }
function setCam(m) {
  camMode = m;
  if (m === 0) { model.body.add(camera); camera.position.copy(model.o.eye); camera.fov = 72; }
  else { scene.add(camera); camera.fov = 60; }
  camera.updateProjectionMatrix();
  look.yaw = 0; look.pitch = 0;
  toast(['Buồng lái', 'Phía sau xe', 'Trên cao'][m], 1);
}

// cảm ứng: vô lăng
let tiltOn = false;
function setWheelUI() { $('wheelSvg').style.transform = `rotate(${touch.wheel * 150}deg)`; }
function bindTouch() {
  const wheel = $('wheel');
  let a0 = 0, w0 = 0, pid = null;
  const ang = (e) => { const r = wheel.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)); };
  wheel.addEventListener('pointerdown', e => { pid = e.pointerId; wheel.setPointerCapture(pid); a0 = ang(e); w0 = touch.wheel; touch.wheelHeld = true; e.preventDefault(); });
  wheel.addEventListener('pointermove', e => {
    if (e.pointerId !== pid) return;
    let a = ang(e), d = a - a0; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
    w0 += d / (150 * Math.PI / 180); a0 = a; touch.wheel = Math.max(-1, Math.min(1, w0)); setWheelUI();
  });
  const end = e => { if (e.pointerId !== pid) return; pid = null; touch.wheelHeld = false; };
  wheel.addEventListener('pointerup', end); wheel.addEventListener('pointercancel', end);
  const hold = (id, key) => {
    const el = $(id);
    el.addEventListener('pointerdown', e => { touch[key] = true; el.classList.add('on'); el.setPointerCapture(e.pointerId); e.preventDefault(); sound.init(); });
    const up = () => { touch[key] = false; el.classList.remove('on'); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
  };
  hold('pGas', 'gas'); hold('pBrake', 'brake'); hold('bL', 'left'); hold('bR', 'right'); hold('tHand', 'hand');
  $('tDoor').addEventListener('pointerdown', e => { e.preventDefault(); toggleDoors(); });
  $('tRev').addEventListener('pointerdown', e => { e.preventDefault(); inp.toggleReverse = true; });
  $('tHorn').addEventListener('pointerdown', e => { e.preventDefault(); sound.horn(true); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('tHorn').addEventListener(ev, () => sound.horn(false));
  if (save.steer === 'tilt') enableTilt();
}
let tiltBound = false;
function enableTilt() {
  if (tiltBound) return; tiltBound = true;
  addEventListener('deviceorientation', e => {
    if (e.beta == null) return; tiltOn = true;
    const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    let v = ang === 90 ? e.beta : ang === -90 || ang === 270 ? -e.beta : e.gamma;
    touch.tilt = Math.max(-1, Math.min(1, v / 28));
  });
}
function applySteerMode() {
  const w = save.steer === 'wheel' || !isTouch;
  $('wheel').classList.toggle('hide', save.steer !== 'wheel');
  $('bL').classList.toggle('hide', save.steer !== 'buttons');
  $('bR').classList.toggle('hide', save.steer !== 'buttons');
}
// nhìn quanh bằng chuột / vuốt màn hình
function bindLook() {
  const el = renderer.domElement;
  el.addEventListener('pointerdown', e => { look.drag = true; look.lx = e.clientX; look.ly = e.clientY; look.t = 0; sound.init(); });
  addEventListener('pointermove', e => {
    if (!look.drag) return;
    const dx = e.clientX - look.lx, dy = e.clientY - look.ly; look.lx = e.clientX; look.ly = e.clientY;
    look.yaw -= dx * 0.005; look.pitch -= dy * 0.004;
    look.yaw = Math.max(-2.4, Math.min(2.4, look.yaw)); look.pitch = Math.max(-0.7, Math.min(0.5, look.pitch));
    orbit.a -= dx * 0.008; orbit.h = Math.max(0.5, Math.min(14, orbit.h + dy * 0.03)); if (mode !== 'drive') orbit.user = true;
  });
  addEventListener('pointerup', () => { look.drag = false; });
  el.addEventListener('wheel', e => { orbit.r = Math.max(8, Math.min(40, orbit.r + e.deltaY * 0.02)); }, { passive: true });
}

// ===== Camera =====
const orbit = { a: 0.4, h: 3.5, r: 16, user: false };
const camV = new THREE.Vector3(), camT = new THREE.Vector3(), tmpV = new THREE.Vector3();
let shake = 0;
function updateCamera(dt) {
  if (!drv) return;
  const fx = Math.sin(drv.yaw), fz = Math.cos(drv.yaw);
  if (mode === 'drive' && camMode === 0) {
    if (!look.drag) { look.t += dt; if (look.t > 1.2) { look.yaw *= Math.pow(0.05, dt); look.pitch *= Math.pow(0.05, dt); } }
    const bob = Math.sin(tNow * 9) * 0.004 * Math.min(1, Math.abs(drv.v) / 8) + (drv.offroad ? Math.sin(tNow * 23) * 0.02 : 0);
    camera.position.set(model.o.eye.x, model.o.eye.y + bob + (Math.random() - 0.5) * shake * 0.1, model.o.eye.z);
    // nhìn về phía cửa phải khi dừng ở trạm
    camera.rotation.set(-0.16 + look.pitch, Math.PI + look.yaw, 0);
  } else if (mode === 'drive') {
    const back = camMode === 1 ? model.o.L * 0.75 + 7 : 26, up = camMode === 1 ? model.o.H + 2.6 : 20;
    const a = look.yaw;
    const bx = -Math.sin(drv.yaw + a) * back, bz = -Math.cos(drv.yaw + a) * back;
    camT.set(drv.x + bx, drv.y + up, drv.z + bz);
    const gy = world.heightAt(camT.x, camT.z) + 1.5; if (camT.y < gy) camT.y = gy;
    camV.lerp(camT, Math.min(1, dt * 4));
    if (camV.distanceTo(camT) > 60) camV.copy(camT);
    camera.position.copy(camV);
    tmpV.set(drv.x + fx * 5, drv.y + 1.8, drv.z + fz * 5);
    camera.lookAt(tmpV);
    if (!look.drag) look.yaw *= Math.pow(0.1, dt);
  } else {
    // xoay quanh xe ở menu/garage
    if (!look.drag) { orbit.t = (orbit.t || 0) + dt; const base = mode === 'garage' ? 0.42 : 0.4, amp = mode === 'garage' ? 0.18 : 0.3; orbit.a += (base + Math.sin(orbit.t * 0.18) * amp - orbit.a) * Math.min(1, dt * 0.8); }
    const tgt = preview || model;
    const L = tgt.o.L, H = tgt.o.H;
    const gar = mode === 'garage';
    const r = Math.max(gar ? 0 : 13, L * (gar ? 1.55 : 1.2), look.drag || orbit.user ? orbit.r : 0);
    const cx = drv.x, cz = drv.z, cy = drv.y;
    const ga = drv.yaw + orbit.a;
    camera.position.set(cx + Math.sin(ga) * r, cy + Math.max(orbit.user ? orbit.h : 2.6, gar ? H * 0.8 + 1 : 0), cz + Math.cos(ga) * r);
    const off = gar && innerWidth > 640 ? L * 0.42 : 0;
    tmpV.set(cx - Math.cos(ga) * off, cy + (gar ? H * 0.35 : 1.6), cz + Math.sin(ga) * off);
    camera.lookAt(tmpV);
    if (camera.parent !== scene) scene.add(camera);
    camera.fov = 55; camera.updateProjectionMatrix();
  }
  shake *= Math.pow(0.02, dt);
}

// ===== Gương chiếu hậu =====
function renderMirrors() {
  if (!(mode === 'drive' && camMode === 0) || !model.mirrors) return;
  const every = save.q === 'low' ? 3 : save.q === 'mid' ? 2 : 1;
  if (frameN % every) return;
  for (const m of model.mirrors) m.mesh.visible = false;
  for (const m of model.mirrors) {
    if (save.q !== 'high' && m.name === 'center' && frameN % (every * 2)) continue;
    renderer.setRenderTarget(m.rt);
    renderer.render(scene, m.cam);
  }
  renderer.setRenderTarget(null);
  for (const m of model.mirrors) m.mesh.visible = true;
}

// ===== Đèn xe =====
let blinkT = 0, blinkOn = false;
function updateLights(dt) {
  const L = model.lightMats, night = world.map.night;
  blinkT += dt; if (blinkT > 0.4) { blinkT = 0; blinkOn = !blinkOn; if (drv.ind && mode === 'drive') sound.tick(); }
  L.tail.color.set(inp.brake > 0.1 || Math.abs(drv.v) < 0.1 ? '#ff2a1a' : night ? '#c01a10' : '#8a1010');
  L.ind.color.set(drv.ind && blinkOn ? '#ffb020' : '#6a4a10');
  L.rev.color.set(drv.gear < 0 ? '#ffffff' : '#9a9a9a');
  L.head.color.set(night ? '#ffffff' : '#e8e8dc');
  L.cabin.color.set(night ? '#fffbe8' : '#d8dce4');
  if (spot && spot.visible) {
    const fx = Math.sin(drv.yaw), fz = Math.cos(drv.yaw);
    spot.position.set(drv.x + fx * (model.o.L / 2 + 0.3), drv.y + 1.1, drv.z + fz * (model.o.L / 2 + 0.3));
    spotT.position.set(drv.x + fx * 30, drv.y, drv.z + fz * 30);
  }
}

// ===== Bản đồ nhỏ =====
const mini = $('mini').getContext('2d');
function drawMini() {
  const c = mini, S = 300, cx = S / 2, cy = S / 2, sc = 0.55;
  c.clearRect(0, 0, S, S);
  c.save(); c.beginPath(); c.arc(cx, cy, S / 2 - 4, 0, 7); c.clip();
  c.fillStyle = world.map.night ? '#2a3550' : '#cfe8c0'; c.fillRect(0, 0, S, S);
  const sy = Math.sin(drv.yaw), cyw = Math.cos(drv.yaw);
  const tr = (x, z) => { const dx = x - drv.x, dz = z - drv.z; const f = dx * sy + dz * cyw, r = dx * -cyw + dz * sy; return [cx + r * sc, cy - f * sc]; };
  const P = world.path;
  // nước
  const wt = world.water;
  c.fillStyle = '#7ec8e8';
  if (wt.lake) { const [a, b] = tr(wt.lake.x, wt.lake.z); c.beginPath(); c.arc(a, b, (wt.lake.rx + wt.lake.rz) / 2 * sc, 0, 7); c.fill(); }
  c.strokeStyle = world.map.night ? '#8890a8' : '#ffffff'; c.lineWidth = 14; c.lineJoin = 'round'; c.beginPath();
  for (let i = 0; i <= P.n; i += 3) { const k = i % P.n; const [a, b] = tr(P.x[k], P.z[k]); i ? c.lineTo(a, b) : c.moveTo(a, b); }
  c.stroke();
  c.strokeStyle = world.map.night ? '#5a6280' : '#9aa4b8'; c.lineWidth = 3; c.stroke();
  for (const a of traffic.agents) { const [x, y] = tr(a.x, a.z); if (Math.abs(x - cx) < S && Math.abs(y - cy) < S) { c.fillStyle = a.type === 'moto' ? '#ff9a3d' : '#4a6af0'; c.fillRect(x - 3, y - 3, 6, 6); } }
  world.stops.forEach((st, k) => {
    const [x, y] = tr(st.x, st.z);
    const on = k === route.k;
    c.fillStyle = on ? '#ff7a1a' : '#2fbf6f'; c.beginPath(); c.arc(x, y, on ? 12 : 7, 0, 7); c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = 3; c.stroke();
    if (on) { c.fillStyle = '#fff'; c.font = `800 14px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(k + 1, x, y + 1); }
  });
  c.restore();
  // xe mình
  c.fillStyle = '#ff3a2a'; c.strokeStyle = '#fff'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(cx, cy - 16); c.lineTo(cx + 11, cy + 12); c.lineTo(cx, cy + 6); c.lineTo(cx - 11, cy + 12); c.closePath(); c.stroke(); c.fill();
  // mũi tên chỉ trạm khi xa
  const st = world.stops[route.k]; const [sx, syy] = tr(st.x, st.z);
  const d = Math.hypot(sx - cx, syy - cy);
  if (d > S / 2 - 16) { const a = Math.atan2(syy - cy, sx - cx); c.save(); c.translate(cx + Math.cos(a) * (S / 2 - 20), cy + Math.sin(a) * (S / 2 - 20)); c.rotate(a); c.fillStyle = '#ff7a1a'; c.beginPath(); c.moveTo(14, 0); c.lineTo(-8, -10); c.lineTo(-8, 10); c.fill(); c.restore(); }
}

function buildProgressDots() {
  if (!world) return;
  $('hProg').innerHTML = world.stops.map((s, k) => `<i class="${k < route.k ? 'done' : k === route.k ? 'now' : ''}"></i>`).join('');
}

// ===== Vòng lặp chính =====
let gaugeT = 0, miniT = 0, hudT = 0;
function onCrash(power, what) {
  const fine = Math.round((15000 + power * 6000) * world.map.mult / 1000) * 1000;
  addMoney(-fine, 'va chạm', 'fine');
  rating = Math.max(0, rating - 6); comfort = Math.max(0, comfort - 15);
  toast(what === 'static' ? 'Ối! Đâm vào vật cản' : 'Ối! Va chạm xe khác');
  sound.crash(power); shake = 1; route.lapStats.crash++;
}
function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(0.05, clock.getDelta());
  tNow += dt; frameN++;
  if (!world || !drv) return;
  if (mode === 'drive') {
    readInput(dt);
    const sub = 2;
    for (let i = 0; i < sub; i++) drv.update(dt / sub, inp, traffic.agents, onCrash);
    inp.toggleReverse = false;
    // lái êm
    if (onboard.length) {
      const harsh = Math.max(0, Math.abs(drv.lonAcc) - 2.6) + Math.max(0, Math.abs(drv.latAcc) - 2.4);
      comfort = Math.max(0, Math.min(100, comfort - harsh * dt * 6 + dt * 1.5));
      if (harsh > 1.2 && missMsgT <= 0) { toast('Khách bị xóc! Lái nhẹ nhàng thôi'); missMsgT = 6; }
    } else comfort = Math.min(100, comfort + dt * 4);
    missMsgT -= dt;
    // quá tốc độ
    const over = drv.kmh > world.map.speedLimit + 5;
    $('hLimit').classList.toggle('over', over);
    if (over) { overT += dt; if (overT > 4) { overT = -6; addMoney(-Math.round(50000 * world.map.mult / 1000) * 1000, 'phạt quá tốc độ', 'fine'); rating = Math.max(0, rating - 4); toast('Bị phạt nguội vì chạy quá tốc độ!'); } }
    else overT = Math.max(0, overT - dt);
    save.stats.km += Math.abs(drv.v) * dt / 1000;
    updateRoute(dt);
    sound.engine(drv.rpm, inp.throttle, Math.abs(drv.kmh), drv.spec.electric, true);
    hudT -= dt; if (hudT <= 0) { hudT = 0.1; $('hSpd').textContent = Math.round(Math.abs(drv.kmh)); $('hStars').textContent = '★'.repeat(Math.max(1, Math.round(rating / 20))) + '☆'.repeat(5 - Math.max(1, Math.round(rating / 20))); }
  } else {
    sound.engine(750, 0, 0, drv.spec.electric, mode !== 'loading');
  }
  traffic.update(dt, tNow, drv, { honk: (a) => { if (mode === 'drive') sound.moto(Math.hypot(a.x - drv.x, a.z - drv.z)); } });
  updateWalkers(dt);
  world.update(tNow);
  updateLights(dt);
  updateCamera(dt);
  // bóng đổ theo xe
  const sd = world.map.sunDir;
  sun.position.set(drv.x + sd[0] * 120, drv.y + sd[1] * 120, drv.z + sd[2] * 120);
  sun.target.position.set(drv.x, drv.y, drv.z);
  world.sky.position.copy(camera.getWorldPosition(tmpV));
  renderer.shadowMap.needsUpdate = true;
  if (mode === 'drive') {
    gaugeT -= dt;
    if (gaugeT <= 0 && model.gauge && camMode === 0) {
      gaugeT = 1 / 12;
      const d = new Date();
      drawGauge(model.gauge, { kmh: drv.kmh, vmax: drv.spec.vmax, rpm: drv.rpm, power: drv.power, electric: drv.spec.electric, gear: drv.gear < 0 ? 'R' : (Math.abs(drv.v) < 0.1 ? 'N' : 'D'), doors: drv.doors, clock: d.toTimeString().slice(0, 5), ind: drv.ind, blinkOn, handbrake: inp.handbrake });
    }
    miniT -= dt; if (miniT <= 0) { miniT = 1 / 15; drawMini(); }
    renderMirrors();
  }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; }
  if (window.__freeCam) { const f = window.__freeCam; if (camera.parent !== scene) scene.add(camera); camera.position.set(...f.pos); camera.lookAt(...f.look); camera.fov = 60; camera.updateProjectionMatrix(); }
  renderer.render(scene, camera);
}

// ===== Giao diện: menu, bản đồ, garage =====
function refreshMoney() {
  const s = fmtMoney(save.money);
  $('menuMoney').textContent = s; $('hMoney').textContent = s;
  for (const el of document.querySelectorAll('.moneyTxt')) el.textContent = s;
}
function refreshMenu() {
  refreshMoney();
  const b = BUSES.find(x => x.id === save.bus), line = LINES.find(l => l.id === b.line);
  $('menuBus').textContent = b.fullName;
  $('menuBusInfo').textContent = `${line.name} • ${b.tier} • ${b.cap} khách • ${b.vmax} km/h`;
}
const sheets = ['maps', 'garage', 'music', 'settings', 'pause', 'summary', 'dialog'];
let sheetStack = [];
function openSheet(id) {
  $(id).classList.remove('hide');
  sheetStack.push(id);
  if (id === 'maps') renderMaps();
  if (id === 'garage') openGarage();
  if (id === 'music') renderMusic();
  if (id === 'settings') renderSettings();
}
function closeSheet(id) {
  $(id).classList.add('hide');
  sheetStack = sheetStack.filter(s => s !== id);
  if (id === 'garage') closeGarage();
  if (id === 'settings' && pendingQ) { pendingQ = false; persistNow(); location.reload(); }
}
function closeTopSheet() { const id = sheetStack[sheetStack.length - 1]; if (id && id !== 'summary') { closeSheet(id); if (id === 'pause') resume(); } }
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { sound.ui(); closeSheet(b.closest('.screen').id); }));

function ask(title, text, okLabel, onOk) {
  $('dTitle').textContent = title; $('dText').textContent = text; $('dOk').textContent = okLabel;
  openSheet('dialog');
  $('dOk').onclick = () => { closeSheet('dialog'); onOk(); };
  $('dNo').onclick = () => closeSheet('dialog');
}

// --- Bản đồ ---
function mapThumb(m) {
  const c = canvas(420, 220), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 220); g.addColorStop(0, m.sky.top); g.addColorStop(1, m.sky.bottom);
  x.fillStyle = g; x.fillRect(0, 0, 420, 220);
  const r = rng(m.shape.seed);
  if (m.night) { x.fillStyle = '#fff'; for (let i = 0; i < 40; i++) x.fillRect(r() * 420, r() * 110, 2, 2); }
  x.fillStyle = m.sky.sun; x.beginPath(); x.arc(330, 60, 26, 0, 7); x.fill();
  // núi xa
  x.fillStyle = m.night ? '#2a2f55' : '#8fb0a0';
  x.beginPath(); x.moveTo(0, 160); for (let i = 0; i <= 10; i++) x.lineTo(i * 42, 120 + r() * 40); x.lineTo(420, 220); x.lineTo(0, 220); x.fill();
  // nhà
  const pal = m.buildings.palette;
  let px = 0;
  while (px < 420) {
    const w = 26 + r() * 30, h = m.buildings.kind === 'tower' ? 40 + r() * 110 : m.buildings.kind === 'hotel' ? 40 + r() * 80 : 30 + r() * 40;
    x.fillStyle = pal[Math.floor(r() * pal.length)]; x.fillRect(px, 185 - h, w - 2, h);
    x.fillStyle = m.night ? 'rgba(255,220,140,.9)' : 'rgba(40,60,90,.35)';
    for (let wy = 185 - h + 8; wy < 175; wy += 14) for (let wx = px + 5; wx < px + w - 8; wx += 10) if (!m.night || r() < 0.6) x.fillRect(wx, wy, 5, 7);
    if (m.buildings.roof === 'tile') { x.fillStyle = '#9a4a2a'; x.beginPath(); x.moveTo(px - 3, 185 - h); x.lineTo(px + w / 2, 185 - h - 14); x.lineTo(px + w + 1, 185 - h); x.fill(); }
    if (m.buildings.roof === 'pointy') { x.fillStyle = '#c0533a'; x.beginPath(); x.moveTo(px - 2, 185 - h); x.lineTo(px + w / 2, 185 - h - 22); x.lineTo(px + w, 185 - h); x.fill(); }
    px += w;
  }
  x.fillStyle = '#5b5f68'; x.fillRect(0, 185, 420, 35); x.fillStyle = '#ffcf3f'; for (let i = 0; i < 420; i += 40) x.fillRect(i, 201, 22, 4);
  // xe buýt nhỏ
  x.fillStyle = '#ff8a3d'; roundRect(x, 150, 160, 110, 40, 8); x.fill(); x.fillStyle = '#bfe8ff'; for (let i = 0; i < 4; i++) x.fillRect(158 + i * 24, 166, 18, 14);
  x.fillStyle = '#1d2b4f'; x.beginPath(); x.arc(175, 200, 9, 0, 7); x.arc(240, 200, 9, 0, 7); x.fill();
  return c;
}
function renderMaps() {
  const list = $('mapList'); list.innerHTML = '';
  for (const m of MAPS) {
    const owned = save.maps.includes(m.id);
    const b = document.createElement('button');
    b.className = 'mapC' + (m.id === save.map ? ' sel' : '');
    b.appendChild(mapThumb(m));
    const inn = document.createElement('div'); inn.className = 'in';
    inn.innerHTML = `<b></b><span></span><br><span class="tag ${owned ? '' : 'lock'}"></span>`;
    inn.querySelector('b').textContent = m.name;
    inn.querySelector('span').textContent = `${m.sub} • thu nhập x${m.mult}`;
    inn.querySelector('.tag').textContent = owned ? (m.id === save.map ? 'Đang chạy' : 'Chạy tuyến này') : 'Mở khóa ' + fmtShort(m.price);
    b.appendChild(inn);
    b.onclick = () => {
      sound.ui();
      if (owned) { if (m.id !== save.map) { save.map = m.id; persist(); closeSheet('maps'); switchMap(m.id); } else closeSheet('maps'); }
      else if (save.money >= m.price) ask('Mở khóa ' + m.name + '?', `Trả ${fmtMoney(m.price)} để mở tuyến ${m.name}. Thu nhập ở đây gấp ${m.mult} lần Hà Nội.`, 'Mở khóa', () => { save.money -= m.price; save.maps.push(m.id); save.map = m.id; persist(); refreshMoney(); sound.cash(); closeSheet('maps'); switchMap(m.id); });
      else toast('Cần thêm ' + fmtMoney(m.price - save.money) + ' để mở ' + m.name);
    };
    list.appendChild(b);
  }
  for (const n of COMING) {
    const d = document.createElement('div'); d.className = 'mapC soon';
    const c = canvas(420, 220), x = c.getContext('2d'); x.fillStyle = '#dfe3ea'; x.fillRect(0, 0, 420, 220); x.fillStyle = '#9aa0ae'; x.font = `800 44px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 210, 110);
    d.appendChild(c);
    const inn = document.createElement('div'); inn.className = 'in'; inn.innerHTML = '<b></b><span class="tag">Sắp ra mắt</span>'; inn.querySelector('b').textContent = n;
    d.appendChild(inn); list.appendChild(d);
  }
}
async function switchMap(id) {
  mode = 'loading';
  await loadMap(id, true);
  setBus(save.bus);
  toMenu();
}

// --- Garage ---
let gLine = 0, gSel = null;
const thumbCache = new Map();
function busThumb(b) {
  if (thumbCache.has(b.id)) return thumbCache.get(b.id);
  const c = canvas(240, 100), x = c.getContext('2d');
  const L = b.L, H = b.H, sc = 220 / 13;
  const w = L * sc, h = H * sc, x0 = (240 - w) / 2, y0 = 90 - h;
  const col = b.extras.gold ? '#d4af37' : b.color;
  x.fillStyle = col; roundRect(x, x0, y0, w, h - 6, b.front === 'round' ? 14 : 8); x.fill();
  x.fillStyle = b.stripe;
  if (b.pattern === 'wave' || b.pattern === 'clouds' || b.pattern === 'lotus') { x.beginPath(); x.moveTo(x0, y0 + h - 14); for (let i = 0; i <= 20; i++) x.lineTo(x0 + i / 20 * w, y0 + h * 0.72 + Math.sin(i) * 3); x.lineTo(x0 + w, y0 + h - 8); x.lineTo(x0, y0 + h - 8); x.fill(); }
  else if (b.pattern === 'dual') { x.beginPath(); x.moveTo(x0 + w * 0.55, y0); x.lineTo(x0 + w, y0); x.lineTo(x0 + w, y0 + h - 6); x.lineTo(x0 + w * 0.35, y0 + h - 6); x.fill(); }
  else x.fillRect(x0, y0 + h * 0.6, w, 6);
  x.fillStyle = b.accent; x.fillRect(x0, y0 + h * 0.6 + 7, w, 2);
  // cửa sổ
  x.fillStyle = '#bfe8ff';
  const rows = b.deck === 2 ? 2 : 1;
  for (let r = 0; r < rows; r++) {
    const wy = y0 + 5 + r * (h * 0.42), wh = b.deck === 2 ? h * 0.28 : h * 0.38;
    if (r === 1 && b.extras.openTop) continue;
    for (let px = x0 + 5; px < x0 + w - 16; px += 15) x.fillRect(px, wy + (b.deck === 2 && r === 0 && b.extras.openTop ? 0 : 0), 12, wh);
  }
  x.fillStyle = '#bfe8ff'; x.fillRect(x0 + w - 12, y0 + 5, 9, h * 0.5);
  if (b.extras.roofAC) { x.fillStyle = '#e8eaec'; x.fillRect(x0 + w * 0.35, y0 - 4, w * 0.3, 5); }
  x.fillStyle = '#1d2b4f';
  const axl = b.line === 'mini' ? [0.25, 0.85] : [0.27, 0.78];
  for (const a of axl) { x.beginPath(); x.arc(x0 + w * a, 88, 9, 0, 7); x.fill(); x.fillStyle = '#ccd'; x.beginPath(); x.arc(x0 + w * a, 88, 4, 0, 7); x.fill(); x.fillStyle = '#1d2b4f'; }
  x.fillStyle = '#fff7b0'; x.fillRect(x0 + w - 5, y0 + h - 22, 4, 6);
  const url = c.toDataURL();
  thumbCache.set(b.id, url);
  return url;
}
function openGarage() {
  mode = 'garage';
  $('menu').classList.add('hide');
  gSel = save.bus;
  gLine = BUSES.find(b => b.id === save.bus).lineIdx;
  renderGarage();
}
function closeGarage() {
  if (preview) { scene.remove(preview.root); disposeTree(preview.root); preview = null; }
  model.root.visible = true;
  toMenu();
}
function renderGarage() {
  $('lineTabs').innerHTML = '';
  LINES.forEach((l, i) => {
    const t = document.createElement('button'); t.className = 'tab' + (i === gLine ? ' on' : ''); t.textContent = l.name;
    t.onclick = () => { gLine = i; sound.ui(); renderGarage(); };
    $('lineTabs').appendChild(t);
  });
  const list = $('busList'); list.innerHTML = '';
  for (const b of BUSES.filter(b => b.lineIdx === gLine)) {
    const owned = save.owned.includes(b.id);
    const e = document.createElement('button');
    e.className = 'busC' + (b.id === gSel ? ' sel' : '') + (b.id === save.bus ? ' cur' : '');
    e.innerHTML = `<img alt=""><div class="tier"></div><b></b><span class="${owned ? 'own' : 'pr'}"></span>`;
    e.querySelector('img').src = busThumb(b);
    e.querySelector('.tier').textContent = b.tier;
    e.querySelector('b').textContent = b.name;
    e.querySelector('span').textContent = owned ? 'Đã sở hữu' : b.price ? fmtShort(b.price) : 'Miễn phí';
    e.onclick = () => { gSel = b.id; sound.ui(); renderGarage(); };
    list.appendChild(e);
  }
  renderDetail();
  showPreview(gSel);
}
function renderDetail() {
  const b = BUSES.find(x => x.id === gSel), line = LINES[b.lineIdx];
  const owned = save.owned.includes(b.id);
  const stat = (lbl, v, max, txt) => `<div class="stat"><span>${lbl}</span><i><u style="width:${Math.min(100, v / max * 100)}%"></u></i><span>${txt}</span></div>`;
  $('busDetail').innerHTML = `<h3></h3><div class="sub"></div>
    ${stat('Tốc độ', b.vmax, 120, b.vmax + ' km/h')}${stat('Tăng tốc', b.acc, 3.6, b.acc.toFixed(1))}${stat('Sức chứa', b.cap, 88, b.cap + ' khách')}${stat('Êm ái', b.comfort, 100, b.comfort)}${stat('Giá vé', line.fare, 2.6, 'x' + line.fare)}
    <button class="btn" id="gAct"></button>`;
  $('busDetail').querySelector('h3').textContent = b.fullName;
  $('busDetail').querySelector('.sub').textContent = `${b.tier} • ${line.desc}`;
  const btn = $('gAct');
  if (b.id === save.bus) { btn.textContent = 'Đang dùng xe này'; btn.className = 'btn dis'; }
  else if (owned) { btn.textContent = 'Dùng xe này'; btn.className = 'btn green'; btn.onclick = () => { save.bus = b.id; persist(); setBus(b.id); sound.ui(); renderGarage(); refreshMenu(); }; }
  else {
    const can = save.money >= b.price;
    btn.textContent = 'Mua ' + fmtMoney(b.price); btn.className = 'btn' + (can ? '' : ' dis');
    btn.onclick = () => {
      if (!can) { toast('Cần thêm ' + fmtMoney(b.price - save.money)); return; }
      ask('Mua ' + b.fullName + '?', `Giá ${fmtMoney(b.price)}. Bạn còn ${fmtMoney(save.money - b.price)} sau khi mua.`, 'Mua xe', () => {
        save.money -= b.price; save.owned.push(b.id); save.bus = b.id; persist(); sound.cash(); setBus(b.id); refreshMoney(); renderGarage(); refreshMenu();
        toast('Xe mới về garage!');
      });
    };
  }
}
function showPreview(id) {
  if (preview && preview.spec.id === id) return;
  if (preview) { scene.remove(preview.root); disposeTree(preview.root); preview = null; }
  if (id === save.bus) { model.root.visible = true; return; }
  preview = buildBus(BUSES.find(b => b.id === id), { route: world.map.route, dest: world.map.name.toUpperCase() });
  preview.root.position.copy(model.root.position); preview.root.rotation.copy(model.root.rotation);
  for (const w of preview.wheels) w.spin.rotation.x = 0;
  scene.add(preview.root);
  model.root.visible = false;
}

// --- Nhạc ---
function renderMusic() {
  $('npName').textContent = sound.nowPlaying();
  $('npSub').textContent = sound.mode === 'user' ? 'Nhạc của bạn' : 'Drill vùng cao • nhạc tự tạo trong game';
  $('mPlay').textContent = sound.musicOn ? 'Tắt nhạc' : 'Bật nhạc';
  $('volMusic').value = save.music;
  const tl = $('trackList'); tl.innerHTML = '';
  TRACKS.forEach((t, i) => {
    const b = document.createElement('button'); b.className = (sound.mode === 'gen' && sound.track === i) ? 'on' : '';
    b.innerHTML = `<span></span><span>${t.bpm} BPM</span>`; b.firstChild.textContent = t.name;
    b.onclick = () => { sound.init(); sound.musicOn = true; save.musicOn = true; sound.playTrack(i); save.track = i; persist(); renderMusic(); showRadio(); };
    tl.appendChild(b);
  });
  sound.userList.forEach((t, i) => {
    const b = document.createElement('button'); b.className = (sound.mode === 'user' && sound.userIdx === i) ? 'on' : '';
    b.innerHTML = '<span></span><span>Của bạn</span>'; b.firstChild.textContent = t.name;
    b.onclick = () => { sound.init(); sound.musicOn = true; sound.playUser(i); renderMusic(); showRadio(); };
    tl.appendChild(b);
  });
}
$('mPrev').onclick = () => { sound.init(); sound.prev(); renderMusic(); showRadio(); };
$('mNext').onclick = () => { sound.init(); sound.next(); renderMusic(); showRadio(); };
$('mPlay').onclick = () => { sound.init(); sound.toggleMusic(!sound.musicOn); save.musicOn = sound.musicOn; persist(); renderMusic(); showRadio(); };
$('volMusic').oninput = e => { save.music = +e.target.value; sound.setMusicVol(save.music); persist(); };
$('userFiles').onchange = e => { sound.init(); sound.musicOn = true; sound.loadUserFiles([...e.target.files]); renderMusic(); showRadio(); e.target.value = ''; };
let radioT = 0;
function showRadio() { $('hRadio').textContent = sound.musicOn ? '♪ ' + sound.nowPlaying() : '♪ Tắt nhạc'; }
$('hRadio').addEventListener('click', () => { sound.next(); showRadio(); });
$('hRadio').style.pointerEvents = 'auto';

// --- Cài đặt ---
let pendingQ = false;
function renderSettings() {
  for (const b of $('segQ').children) { b.classList.toggle('on', b.dataset.v === save.q); b.onclick = () => { if (save.q !== b.dataset.v) { save.q = b.dataset.v; persist(); pendingQ = true; } renderSettings(); }; }
  for (const b of $('segS').children) {
    b.classList.toggle('on', b.dataset.v === save.steer);
    b.onclick = async () => {
      save.steer = b.dataset.v; persist(); applySteerMode();
      if (save.steer === 'tilt') {
        try { if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission(); } catch (e) {}
        enableTilt();
        setTimeout(() => { if (!tiltOn) toast('Máy này chưa cho dùng cảm biến nghiêng'); }, 1200);
      }
      renderSettings();
    };
  }
  $('volSfx').value = save.sfx;
}
$('volSfx').oninput = e => { save.sfx = +e.target.value; sound.setSfxVol(save.sfx); persist(); };
$('bReset').onclick = () => ask('Chơi lại từ đầu?', 'Toàn bộ tiền, xe và bản đồ đã mở sẽ bị xóa.', 'Xóa và chơi lại', () => { save = DEFAULT(); save.q = guessQuality(); persistNow(); setTimeout(() => location.reload(), 100); });

// --- Menu / chế độ ---
function toMenu() {
  mode = 'menu';
  sound.horn(false);
  $('menu').classList.remove('hide'); $('hud').classList.add('hide'); $('touch').classList.add('hide');
  hint('');
  marker.visible = false;
  if (camera.parent !== scene) scene.add(camera);
  drv.doors = false;
  refreshMenu();
}
function startDrive() {
  sound.init();
  mode = 'drive';
  $('menu').classList.add('hide'); $('hud').classList.remove('hide');
  if (isTouch) { $('touch').classList.remove('hide'); applySteerMode(); }
  if (!marker.parent) scene.add(marker);
  setCam(camMode);
  camV.copy(camera.position);
  updateSeated(); refreshMoney(); buildProgressDots(); setDest(); showRadio();
  sound.announce('Xin chào quý khách. Điểm dừng tiếp theo, ' + world.stops[route.k].name);
}
function pauseGame() { if (mode !== 'drive') return; mode = 'pause'; sound.horn(false); openSheet('pause'); }
function resume() { mode = 'drive'; }
$('bPlay').onclick = () => { sound.ui(); startDrive(); };
$('bMaps').onclick = () => { sound.init(); sound.ui(); openSheet('maps'); };
$('bGarage').onclick = () => { sound.init(); sound.ui(); openSheet('garage'); };
$('bMusic').onclick = () => { sound.init(); sound.ui(); openSheet('music'); };
$('bSettings').onclick = () => { sound.init(); sound.ui(); openSheet('settings'); };
$('bFull').onclick = () => { try { const p = document.documentElement.requestFullscreen?.(); p && p.catch(() => toast('Trình duyệt không cho toàn màn hình ở đây')); screen.orientation?.lock?.('landscape').catch(() => {}); } catch (e) {} };
$('hPause').onclick = () => pauseGame();
$('hCam').onclick = () => cycleCam();
$('pResume').onclick = () => { closeSheet('pause'); resume(); };
$('pMusic').onclick = () => openSheet('music');
$('pSettings').onclick = () => openSheet('settings');
$('pMenu').onclick = () => { closeSheet('pause'); toMenu(); };
$('sGo').onclick = () => { closeSheet('summary'); mode = 'drive'; sound.announce('Điểm dừng tiếp theo, ' + world.stops[route.k].name); };
$('sMenu').onclick = () => { closeSheet('summary'); toMenu(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) { pauseGame(); try { sound.ctx && sound.ctx.suspend(); } catch (e) {} } else { try { sound.ctx && sound.ctx.resume(); } catch (e) {} } });

// ===== Khởi động =====
async function boot(data) {
  loadSave(data);
  sound.musicVol = save.music; sound.sfxVol = save.sfx; sound.musicOn = save.musicOn; sound.track = save.track || 0;
  window.claude?.hot?.snapshot?.(() => ({ save }));
  progress(0.05, 'Đang tải phông chữ…');
  try { await Promise.race([document.fonts.load('800 40px "Baloo 2"'), new Promise(r => setTimeout(r, 2500))]); } catch (e) {}
  setupRenderer();
  bindTouch(); bindLook(); checkRot();
  await loadMap(save.map, true);
  setBus(save.bus);
  toMenu();
  orbit.a = 0.4;
  clock.getDelta();
  tick();
  // gắn đơn vị cài đặt điện thoại
  if ('serviceWorker' in navigator && location.protocol === 'https:' && window.self === window.top) {
    try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {}
  }
  window.__game = { advanceStop, lapComplete, onCrash, sound, get onboard() { return onboard; }, get drv() { return drv; }, get world() { return world; }, get route() { return route; }, setCam, startDrive, toMenu, openSheet, closeSheet, inp, keys, save, get mode() { return mode; }, get model() { return model; }, toggleDoors, renderer, camera, scene, loadMap, setBus, look, orbit };
}
window.addEventListener('error', e => { const m = $('loadMsg'); if (m && !$('loading').classList.contains('hide')) m.textContent = 'Lỗi: ' + e.message; });
const hot = window.claude?.hot;
if (hot && hot.ready) hot.ready(boot); else boot(hot?.data ?? {});
