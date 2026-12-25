// Xe Buýt Việt — vòng lặp game, ca lái, điều khiển, giao diện
import * as THREE from 'three';
import { MAPS, LINES, BUSES, fmtMoney, fmtShort, rng } from './data.js';
import { City, loadCityData, TIMES } from './city.js';
import { buildBus, Driver, drawGauge, setMirrorRes } from './bus.js';
import { Traffic } from './traffic.js';
import { makePerson, animWalk, animIdle, animHop, personGeometry, PERSON_MAT } from './people.js';
import { Sound, TRACKS } from './audio.js';
import { Batch, toon, canvas, canvasTex, roundRect, fitText, FONT, UNIT_BOX } from './gfx.js';

const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'xbv.save.v1';
const DEFAULT = () => ({ money: 300000, owned: ['mini-1'], bus: 'mini-1', maps: ['hanoi'], q: null, steer: 'wheel', music: 0.6, sfx: 0.8, musicOn: true, track: 0, stats: { trips: 0, pax: 0, km: 0, earned: 0 }, tut: 0, xp: 0, route: '31', time: 'sang', rain: 0, half: 0, lim: 1, mir: 1, arrows: 1, v2: 0 });
const RANKS = ['Tập sự', 'Tài xế mới', 'Tài xế phố cổ', 'Tài xế vững tay', 'Tài xế giỏi', 'Tài xế xuất sắc', 'Tài xế trưởng', 'Bậc thầy phố cổ', 'Huyền thoại Bờ Hồ', 'Vua xe buýt Hà Nội'];
const XP = [0, 100, 260, 480, 760, 1100, 1500, 1960, 2480, 3060];
const level = () => { let l = 1; while (l < 10 && save.xp >= XP[l]) l++; return l; };
let save = DEFAULT();
const sound = new Sound();

function loadSave(data) {
  let s = null;
  try { const raw = localStorage.getItem(SAVE_KEY); if (raw) s = JSON.parse(raw); } catch (e) {}
  if (data && data.save && (!s || (data.save.stats?.earned || 0) >= (s.stats?.earned || 0))) s = data.save;
  if (s) save = Object.assign(DEFAULT(), s, { stats: Object.assign(DEFAULT().stats, s.stats || {}) });
  if (!BUSES.find(b => b.id === save.bus)) save.bus = 'mini-1';
  if (!save.v2) { // bản cũ: hoàn tiền các bản đồ đã mua, vì giờ game tập trung vào Hà Nội
    for (const id of save.maps || []) { const m = MAPS.find(x => x.id === id); if (m) save.money += m.price; }
    save.maps = ['hanoi']; save.v2 = 1; save.tut = 0;
  }
  if (!TIMES[save.time]) save.time = 'sang';
  if (!save.q) save.q = guessQuality();
}
let saveT = 0;
function persistNow() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
function persist() { clearTimeout(saveT); saveT = setTimeout(persistNow, 300); }
function guessQuality() { const m = matchMedia('(pointer:coarse)').matches, g = navigator.deviceMemory || 4; return m ? (g >= 6 ? 'mid' : 'low') : 'high'; }

let renderer, scene, camera, hemi, sun, spot, spotT;
let world = null, traffic = null, model = null, drv = null, preview = null, route = null, routes = [];
let mode = 'loading', camMode = 0, frameN = 0, tNow = 0;
const clock = { last: performance.now(), getDelta() { const n = performance.now(), d = (n - this.last) / 1000; this.last = n; return d; } };
const isTouch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
const ro = () => routes.find(r => r.ref === save.route) || routes[0];

function setupRenderer() {
  renderer = new THREE.WebGLRenderer({ antialias: save.q !== 'low', powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, save.q === 'high' ? 2 : save.q === 'mid' ? 1.5 : 1.1));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = save.q !== 'low'; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.autoClear = false;
  $('app').appendChild(renderer.domElement);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.15, 900); camera.rotation.order = 'YXZ';
  hemi = new THREE.HemisphereLight('#ffffff', '#888888', 1); scene.add(hemi);
  sun = new THREE.DirectionalLight('#ffffff', 2); scene.add(sun); scene.add(sun.target); sun.castShadow = true;
  const sz = save.q === 'high' ? 2048 : 1024; sun.shadow.mapSize.set(sz, sz);
  const sc = sun.shadow.camera; sc.left = -48; sc.right = 48; sc.top = 48; sc.bottom = -48; sc.near = 1; sc.far = 300;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.35;
  spot = new THREE.SpotLight('#fff2d0', 60, 70, 0.55, 0.5, 1.2); spotT = new THREE.Object3D(); scene.add(spot); scene.add(spotT); spot.target = spotT; spot.visible = false;
  addEventListener('resize', onResize);
}
let rotDismiss = false;
function onResize() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); checkRot(); mirRect = null; }
function checkRot() { $('rot').classList.toggle('hide', rotDismiss || !isTouch || innerWidth > innerHeight); }
$('rotOk').onclick = () => { rotDismiss = true; checkRot(); };
function disposeTree(o) { o.traverse(c => { if (c.geometry) c.geometry.dispose(); const ms = Array.isArray(c.material) ? c.material : c.material ? [c.material] : []; for (const m of ms) for (const k of ['map', 'emissiveMap']) if (m[k]) m[k].dispose(); }); }
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
function progress(p, msg) { $('loadBar').style.width = (p * 100).toFixed(0) + '%'; if (msg) $('loadMsg').textContent = msg; }

// ===== Thời tiết, giờ giấc =====
let rainMesh = null;
function applyTime() {
  const T = TIMES[save.time], rn = !!save.rain; world.setTime(T, rn);
  hemi.color.set(T.hemi[0]); hemi.groundColor.set(T.hemi[1]); hemi.intensity = T.hemi[2] * (rn ? 1.05 : 1);
  sun.color.set(T.sun[0]); sun.intensity = T.sun[1] * (rn ? 0.28 : 1);
  scene.fog = new THREE.Fog(world.fogC, world.R * (rn ? 0.15 : 0.4), world.R * (rn ? 0.85 : 1.02)); scene.background = world.fogC;
  spot.visible = T.night > 0.5 || (rn && T.night > 0); traffic.setRush(T.rush * (rn ? 0.75 : 1));
  if (!rainMesh) {
    const n = 900, p = new Float32Array(n * 6), k = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const x = Math.random() * 44 - 22, y = Math.random() * 18, z = Math.random() * 44 - 22; p.set([x, y, z, x, y, z], i * 6); k[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('k', new THREE.BufferAttribute(k, 1));
    rainMesh = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, v: { value: new THREE.Vector3() } }, vertexShader: 'attribute float k; uniform float t; uniform vec3 v; varying float a; void main(){ vec3 p=position; p.y=mod(p.y-t*19.,18.)-6.+k*.55; p.xz-=k*v.xz*.03; a=smoothstep(3.2,5.,length(p.xz))*(1.-k*.7); gl_Position=projectionMatrix*viewMatrix*vec4(p+cameraPosition,1.); }', fragmentShader: 'varying float a; void main(){ gl_FragColor=vec4(.86,.92,1.,a*.5); }' }));
    rainMesh.frustumCulled = false; rainMesh.renderOrder = 5; scene.add(rainMesh);
  }
  rainMesh.visible = rn; sound.rain && sound.rain(rn && mode === 'drive');
}

// ===== Chuyến xe =====
let stopGroup = null, stopsState = [], walkers = [], onboard = [], trip = null;
let comfort = 100, rating = 80, overT = 0, missMsgT = 0;
function clearRoute() { if (stopGroup) { scene.remove(stopGroup); disposeTree(stopGroup); stopGroup = null; } for (const s of stopsState) for (const w of s.waiting) scene.remove(w.p); for (const w of walkers) scene.remove(w.p); stopsState = []; walkers = []; onboard = []; }
function setRoute() {
  clearRoute(); const r = ro(); route = world.makeRoute(r.i, !!save.half); route.lv = r.lv;
  // biển trạm, nhà chờ
  stopGroup = new THREE.Group(); const b = new Batch();
  route.stops.forEach((st, k) => {
    const px = st.x + st.rx * 1.85, pz = st.z + st.rz * 1.85, x = px + st.tx * 5, z = pz + st.tz * 5, lb = /trung chuyển/.test(st.name);
    b.box(x, 0.15, z, 0.08, 2.6, 0.08, '#8a9098');
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.45), new THREE.MeshBasicMaterial({ map: stopTex(st.name, r.ref), side: THREE.DoubleSide })); m.position.set(x, 2.9, z); m.rotation.y = st.yaw + Math.PI; stopGroup.add(m);
    if (st.sw > 1.9 && !lb) { const q = 1.45 + Math.min(st.sw, 3) - 0.35, sx = st.x + st.rx * q - st.tx * 3, sz = st.z + st.rz * q - st.tz * 3; for (const s of [-2.2, 2.2]) b.box(sx + st.tx * s, 0.15, sz + st.tz * s, 0.1, 2.5, 0.1, '#c8ccd0', st.yaw); b.box(sx - st.rx * 0.5, 2.6, sz - st.rz * 0.5, 1.5, 0.12, 5, '#1e6fd9', st.yaw); b.box(sx - st.rx * 0.15, 0.35, sz - st.rz * 0.15, 0.4, 0.4, 3, '#8a6a4a', st.yaw); }
  });
  stopGroup.add(b.mesh(toon('#fff', { vertexColors: true }), true)); scene.add(stopGroup);
  const r0 = rng(Date.now() & 0xffff); stopsState = route.stops.map(st => ({ st, waiting: [], r: r0 }));
  resetTrip(); placeAtStart();
}
function resetTrip() {
  for (const s of stopsState) { for (const w of s.waiting) scene.remove(w.p); s.waiting.length = 0; } for (const w of walkers) scene.remove(w.p); walkers = []; onboard = [];
  const n = route.stops.length; trip = { phase: 'check', k: 0, ti: 0, i: 0, s: 0, sigOK: false, lost: 0, service: null, t0: tNow, fares: 0, tips: 0, fines: 0, pax: 0, served: 0, missed: 0, crash: 0, red: 0, noSig: 0, chk: [0, 0, 0], late: 0, park: 0, xp: 0 };
  comfort = 100; rating = 80; const cap = drv ? drv.spec.cap : 16, big = TIMES[save.time].rush;
  stopsState.forEach((s, k) => { if (k < n - 1) spawnWaiting(k, 1 + Math.floor(s.r() * (2 + Math.min(5, cap / 14)) * big)); });
}
function spawnWaiting(k, n) {
  const S = stopsState[k], st = S.st, r = S.r, N = route.stops.length;
  for (let q = 0; q < n && S.waiting.length < 9; q++) {
    const p = makePerson(r), a = (r() - 0.5) * 7 + 1; p.position.set(st.wait.x + st.tx * a, 0.15, st.wait.z + st.tz * a); p.rotation.y = Math.atan2(-st.rx, -st.rz) + (r() - 0.5) * 0.6; scene.add(p);
    S.waiting.push({ p, dest: Math.min(N - 1, k + 2 + Math.floor(r() * (N - k - 1))) });
  }
}
function placeAtStart() {
  if (!drv || !route) return; const o = {};
  if (save.free) { let e = null; for (const q of world.edges) if (q.name === 'Phố Đinh Tiên Hoàng' && (!e || q.L > e.L)) e = q; world.at(e, e.L * 0.4, 1, Math.max(0, e.h - 1.7), o); }
  else { const s = Math.max(route.L > 0 ? 3 : 0, route.stops[0].s - 30); route.at(s, 0, o); const h = o.e.h; route.at(s, Math.max(0, h - 1.6), o); trip.i = Math.floor(s / 2); trip.s = s; while (trip.ti < route.turns.length && route.turns[trip.ti].s < s) trip.ti++; }
  drv.place(o.x, o.z, Math.atan2(o.tx, o.tz)); drv.doors = false; drv.doorT = 0; drv.ind = 0; drv.handbrake = false; lever = 0; drv.engineOn = !!save.free; if (traffic) traffic.clearNear(o.x, o.z, 16); drv.apply(); camV.set(1e5, 0, 0);
}
function stopTex(name, ref) {
  const c = canvas(230, 290), x = c.getContext('2d'); x.fillStyle = '#fff'; roundRect(x, 0, 0, 230, 290, 16); x.fill(); x.fillStyle = '#1452a8'; roundRect(x, 8, 8, 214, 92, 10); x.fill(); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  roundRect(x, 82, 22, 66, 44, 8); x.fill(); x.fillStyle = '#1452a8'; x.fillRect(90, 30, 50, 16); x.fillStyle = '#fff'; for (const q of [96, 134]) { x.beginPath(); x.arc(q, 70, 7, 0, 7); x.fill(); } x.font = `800 17px ${FONT}`; x.fillText('ĐIỂM DỪNG XE BUÝT', 115, 88);
  x.fillStyle = '#1d2b4f'; const w = name.split(' '); const L = ['']; x.font = `800 22px ${FONT}`; for (const q of w) { if (x.measureText(L[L.length - 1] + ' ' + q).width > 200) L.push(q); else L[L.length - 1] += (L[L.length - 1] ? ' ' : '') + q; } L.slice(0, 4).forEach((t, i) => x.fillText(t, 115, 126 + i * 25)); x.fillStyle = '#e8452c'; x.font = `800 40px ${FONT}`; x.fillText(ref, 115, 258); return canvasTex(c);
}
function fareFor() { return Math.round(8000 * (1 + 0.12 * ((route ? route.lv : 1) - 1)) * drv.spec.fare / 1000) * 1000; }
function updateSeated() { if (!model || !model.seated) return; model.seated.forEach((m, i) => m.visible = i < onboard.length); $('hPax').textContent = `${onboard.length}/${drv.spec.cap}`; }

function setBus(id) {
  const spec = BUSES.find(b => b.id === id); let k = null; if (drv) k = [drv.x, drv.z, drv.yaw, drv.engineOn];
  if (model) { if (camera.parent === model.body) model.body.remove(camera); scene.remove(model.root); disposeTree(model.root); for (const m of model.mirrors || []) m.rt.dispose(); }
  model = buildBus(spec, { cockpit: true, route: ro().ref, dest: 'HÀ NỘI' }); scene.add(model.root); drv = new Driver(model, world);
  model.seated = model.seats.map((s, i) => { const m = new THREE.Mesh(personGeometry(rng(i * 13 + 5), { pose: 'sit' }), PERSON_MAT); m.position.set(s.x, s.y + 0.36, s.z); m.visible = false; model.body.add(m); return m; });
  // cần gạt nước
  model.wip = []; const o = model.o, wm = toon('#1a1a1e'); for (const s of [0.28, -0.24]) { const g = new THREE.Group(), a = new THREE.Mesh(UNIT_BOX, wm); a.scale.set(0.025, 0.78, 0.02); a.position.y = 0.4; g.add(a); g.position.set(o.W * s, o.sill + 0.03, o.L / 2 + 0.03); const p = new THREE.Group(); p.position.copy(g.position); g.position.set(0, 0, 0); p.rotation.x = -Math.atan(o.tilt); p.add(g); model.body.add(p); model.wip.push(g); }
  setupOverlay();
  if (k) { drv.place(k[0], k[1], k[2]); drv.engineOn = k[3]; } else if (route) placeAtStart(); drv.apply(); updateSeated(); if (trip && trip.phase === 'check') { resetTrip(); placeAtStart(); } setDest();
}
function doorWorld(i = 0) { const d = model.doors[Math.min(i, model.doors.length - 1)]; model.root.updateMatrixWorld(); return model.root.localToWorld(new THREE.Vector3(-model.o.W / 2 - 0.55, 0, d.zc)); }
function stopFrame(st) { const dx = drv.x - st.x, dz = drv.z - st.z; return { along: dx * st.tx + dz * st.tz, lat: dx * -st.tz + dz * st.tx, ang: Math.atan2(Math.sin(drv.yaw - st.yaw), Math.cos(drv.yaw - st.yaw)) }; }

function popMoney(v, label) { const d = document.createElement('div'); d.className = 'pop' + (v < 0 ? ' neg' : ''); d.textContent = (v >= 0 ? '+' : '−') + fmtMoney(Math.abs(v)) + (label ? ' ' + label : ''); const r = $('hMoney').getBoundingClientRect(); d.style.left = r.left + 'px'; d.style.top = (r.bottom + 8) + 'px'; $('hud').appendChild(d); setTimeout(() => d.remove(), 1300); }
function addMoney(v, label, kind) { save.money = Math.max(0, save.money + v); if (v > 0) save.stats.earned += v; if (trip) { if (kind === 'fare') trip.fares += v; else if (kind === 'tip') trip.tips += v; else if (kind === 'fine') trip.fines -= v; } if (mode === 'drive') popMoney(v, label); persist(); refreshMoney(); }
function penal(v, label, rt, msg) { rating = Math.max(0, rating - rt); toast(msg); if (save.free) return; addMoney(-v, label, 'fine'); }
let toastT = 0;
function toast(text, dur = 2.2) { const t = $('toast'); t.textContent = text; t.style.opacity = 1; toastT = dur; }
function hint(text) { const h = $('hint'); if (!text) h.classList.add('hide'); else { h.classList.remove('hide'); if (h.textContent !== text) h.textContent = text; } }
const key = (t, k) => isTouch ? t : `${t} (phím ${k})`;

// tìm vị trí xe trên lộ trình
function locate(dt) {
  const R = route, T = trip, fx = Math.sin(drv.yaw), fz = Math.cos(drv.yaw); let b = -1, bd = 1e9;
  for (let i = Math.max(0, T.i - 8); i < Math.min(R.n, T.i + 45); i++) { const d = Math.hypot(R.x[i] - drv.x, R.z[i] - drv.z) + (R.tx[i] * fx + R.tz[i] * fz < 0 ? 12 : 0); if (d < bd) { bd = d; b = i; } }
  if (bd < 24) { T.i = b; T.s = b * 2 + ((drv.x - R.x[b]) * R.tx[b] + (drv.z - R.z[b]) * R.tz[b]); T.lost = 0; }
  else { T.lost += dt; if (T.lost > 1 && frameN % 20 === 0) for (let i = T.i; i < R.n; i++) if (Math.hypot(R.x[i] - drv.x, R.z[i] - drv.z) < 9 && R.tx[i] * fx + R.tz[i] * fz > 0.5) { T.i = i; T.s = i * 2; T.lost = 0; break; } }
}
function fmtS(s) { s = Math.round(Math.abs(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
const dist = (d) => d >= 1000 ? (d / 1000).toFixed(1).replace('.', ',') + ' km' : Math.max(0, Math.round(d / 10) * 10) + ' m';

function updateTrip(dt) {
  const T = trip, R = route, st = R.stops[T.k], S = stopsState[T.k], last = T.k === R.stops.length - 1;
  if (T.phase === 'check') return preTrip();
  locate(dt); const f = stopFrame(st), left = st.s - T.s, stopped = Math.abs(drv.v) < 0.35;
  const inZone = Math.abs(f.along) < 9.5 && f.lat > -2.3 && f.lat < 1.5 && Math.abs(f.ang) < 0.5, sv = T.service, off = onboard.filter(o => o.dest === T.k).length;
  // chỗ rẽ kế tiếp + xi nhan
  const tn = R.turns[T.ti]; if (tn) {
    const d = tn.s - T.s; if (d < 65 && d > -8 && drv.ind === tn.d) T.sigOK = true;
    if (d < -12 && !T.lost) { if (!T.sigOK && d > -60) { T.noSig++; rating = Math.max(0, rating - 2); toast('Quên bật xi nhan khi rẽ!'); } T.sigOK = false; T.ti++; }
  }
  const near = left < 90 || sv; $('nav').classList.toggle('open', !!near);
  const nt = tn && tn.s - T.s < Math.max(140, 0) && tn.s < st.s + 5 ? tn : null;
  $('nIcon').textContent = T.lost > 1 ? '⟲' : nt ? (nt.u ? '↶' : nt.d > 0 ? '↱' : '↰') : '↑'; $('nIcon').className = nt && nt.s - T.s < 70 ? 'hot' : '';
  $('nTop').textContent = T.lost > 1 ? 'Lạc đường! Theo mũi tên cam trên bản đồ nhỏ' : nt ? `${dist(nt.s - T.s)} · ${nt.u ? 'Quay đầu' : nt.d > 0 ? 'Rẽ phải' : 'Rẽ trái'} ${nt.name ? 'vào ' + nt.name : ''}` : `${dist(left)} · ${st.name}`;
  $('nSub').textContent = `${last ? 'Về bến' : 'Trạm'}: ${st.name} · ${dist(left)}${sv ? '' : last ? '' : ` · chờ ${S.waiting.length}`} · xuống ${off}`;
  // đúng giờ
  const plan = 35 + (st.s - R.stops[0].s) / 5.6 + T.k * 15, el = tNow - T.t0; T.late = el - plan; $('hLate').textContent = T.late > 20 ? 'Trễ ' + fmtS(T.late) : 'Đúng giờ'; $('hLate').classList.toggle('bad', T.late > 20);
  let h = '';
  if (last) h = parkFlow(dt, f, left, stopped, off);
  else if (sv) h = sv.phase === 'done' ? key('Đóng cửa rồi chạy tiếp', 'F') : 'Chờ khách lên xuống…';
  else if (inZone) h = !stopped ? 'Dừng hẳn xe' : !drv.doors ? key('Mở cửa đón khách', 'F') : '';
  else if (left < 60 && left > 0) h = 'Tấp sát lề phải, dừng ở ô xanh';
  if (drv.doors && !sv && !inZone && !last) h = 'Cửa đang mở, đóng cửa để chạy';
  if (!h && nt && nt.s - T.s < 60 && drv.ind !== nt.d) h = nt.d > 0 ? key('Bật xi nhan phải', 'E') : key('Bật xi nhan trái', 'Q');
  if (!h && save.tut < 2) h = isTouch ? 'Gạt CẦN GA lên để chạy, gạt xuống để giảm. Đạp PHANH thì ga về 0.' : 'Giữ W để đẩy cần ga lên, thả ra vẫn giữ tốc độ. S để phanh, A/D để lái.';
  if (save.tut < 2 && T.s > R.stops[0].s + 40) { save.tut = 2; persist(); }
  hint(h);
  if (!last) {
    if (!sv && inZone && stopped && drv.doors && drv.doorT > 0.8) T.service = { k: T.k, phase: 'alight', t: 0, close: f.lat > -0.9 };
    if (T.service) serve(dt, inZone);
    else if (left < -24 && !T.lost) { if (S.waiting.length + off) { rating = Math.max(0, rating - 8); T.missed++; toast('Bỏ trạm! Khách phàn nàn'); for (const o of onboard) if (o.dest === T.k) o.dest++; } nextStop(); }
  }
  marker.visible = !(sv && sv.phase === 'done'); marker.position.set(st.x, 0.05, st.z); marker.rotation.y = st.yaw; marker.material.opacity = 0.32 + Math.sin(tNow * 4) * 0.14; marker.material.color.set(last ? '#ffb020' : '#3aff8a');
}
function preTrip() {
  const T = trip, c = T.chk; if (drv.ind < 0) c[0] = 1; if (drv.ind > 0) c[1] = 1;
  const L = [[drv.engineOn, 'Nổ máy'], [c[0], 'Thử xi nhan trái'], [c[1], 'Thử xi nhan phải'], [!drv.doors, 'Đóng cửa xe']];
  $('nav').classList.add('open'); $('nIcon').textContent = '✓'; $('nIcon').className = ''; $('nTop').textContent = 'Kiểm tra xe đầu ca'; $('nSub').textContent = L.map(x => (x[0] ? '✓ ' : '○ ') + x[1]).join('   '); $('hLate').textContent = 'Chuẩn bị'; $('hLate').classList.remove('bad'); marker.visible = false;
  hint(!drv.engineOn ? key('Bấm NỔ MÁY để bắt đầu', 'N') : !c[0] || !c[1] ? key('Thử đèn xi nhan hai bên, hoặc gạt ga để đi luôn', 'Q, E') : 'Xe ổn. Gạt cần ga để xuất bến!');
  const all = L.every(x => x[0]); if (drv.engineOn && (all && drv.v > 0.3 || drv.v > 1)) { if (all) { T.xp += 10; toast('Kiểm tra xe đầy đủ +10 điểm'); } T.phase = 'run'; T.t0 = tNow; drv.ind = 0; sound.announce('Xin chào quý khách. Điểm dừng tiếp theo, ' + say(route.stops[0].name)); }
}
const say = (n) => n.replace(/\(.*?\)/g, '').replace(/^E\d\.\d /, '').split(' - ')[0];
// vào bến cuối
function parkFlow(dt, f, left, stopped, off) {
  const T = trip, ok = Math.abs(f.along) < 4 && Math.abs(f.lat) < 1.1 && Math.abs(f.ang) < 0.22;
  if (T.park === 0) { if (left > 90) return ''; if (!ok) return Math.abs(left) < 12 ? 'Chỉnh xe ngay ngắn trong ô vàng' : 'Vào bến: đỗ xe vào ô vàng'; if (!stopped) return 'Dừng hẳn trong ô'; T.park = 1; sound.bell(); T.neat = Math.abs(f.lat) < 0.5 && Math.abs(f.ang) < 0.09; }
  if (T.park === 1) { if (!drv.handbrake) return key('Kéo phanh tay', 'Space'); T.park = 2; }
  if (T.park === 2) { if (!drv.doors) return key('Mở cửa trả khách', 'F'); if (onboard.length || walkers.some(w => w.fresh)) { T.st = (T.st || 0) - dt; if (T.st <= 0 && onboard.length) { alight(stopsState[T.k]); T.st = 0.35; } for (const w of walkers) if (w.life < 7.5) w.fresh = 0; return 'Chờ khách xuống hết…'; } T.park = 3; }
  if (T.park === 3) { if (drv.engineOn) return key('Tắt máy để kết thúc ca', 'N'); T.park = 4; setTimeout(finishTrip, 700); }
  return 'Hoàn thành!';
}
function alight(S) {
  const i = onboard.findIndex(o => o.dest <= S.st.k || S.st.k === route.stops.length - 1); if (i < 0) return false; onboard.splice(i, 1); updateSeated();
  const d = doorWorld(model.doors.length - 1), p = makePerson(S.r), st = S.st; p.position.set(d.x, 0.15, d.z); scene.add(p); const a = (S.r() - 0.5) * 9; walkers.push({ p, tx: st.wait.x + st.tx * a, tz: st.wait.z + st.tz * a, then: 'leave', life: 9, fresh: 1 });
  const tip = Math.round(fareFor() * 0.35 * (comfort / 100) * (rating / 100) / 500) * 500; if (tip > 0) addMoney(tip, 'tip', 'tip'); trip.pax++; save.stats.pax++; return true;
}
function serve(dt, inZone) {
  const sv = trip.service, S = stopsState[sv.k]; sv.t -= dt;
  if (!inZone && sv.phase !== 'done') { if (S.waiting.length) { rating = Math.max(0, rating - 5); toast('Khách chưa lên hết mà đã chạy!'); } for (const w of walkers) if (w.then === 'board') w.then = 'leave'; trip.service = null; return nextStop(); }
  if (sv.phase === 'alight') { if (sv.t <= 0) { if (alight(S)) sv.t = 0.45; else { sv.phase = 'board'; sv.t = 0.2; } } }
  else if (sv.phase === 'board') {
    const busy = walkers.filter(w => w.then === 'board').length;
    if (sv.t <= 0 && S.waiting.length && onboard.length + busy < drv.spec.cap) { const w = S.waiting.shift(), d = doorWorld(0); walkers.push({ p: w.p, tx: d.x, tz: d.z, then: 'board', dest: w.dest, life: 14 }); sv.t = 0.42; }
    if (!busy && (!S.waiting.length || onboard.length >= drv.spec.cap)) { sv.phase = 'done'; trip.served++; trip.xp += 5; if (sv.close) rating = Math.min(100, rating + 3); else toast('Lần sau tấp sát lề hơn nhé'); if (S.waiting.length) toast('Xe đã đầy khách!'); sound.bell(); }
  }
  if (sv.phase === 'done' && !drv.doors) { trip.service = null; nextStop(); }
}
function nextStop() { trip.k++; dots(); setDest(); sound.announce((trip.k === route.stops.length - 1 ? 'Sắp về bến, ' : 'Điểm dừng tiếp theo, ') + say(route.stops[trip.k].name)); }
function setDest() {
  if (!model || !model.root.userData.sign) return; const g = model.root.userData.sign, c = g.material.map.image, x = c.getContext('2d'), r = ro(), nm = (route ? say(route.stops[route.stops.length - 1].name) : 'HÀ NỘI').replace('Điểm trung chuyển ', '').replace('Trạm trung chuyển xe buýt ', '').toUpperCase();
  x.fillStyle = '#101010'; x.fillRect(0, 0, 512, 80); x.fillStyle = '#ff9a1a'; x.textBaseline = 'middle'; x.font = `900 50px ${FONT}`; x.textAlign = 'left'; x.fillText(save.free ? '' : r.ref, 14, 44); x.textAlign = 'center'; const t = save.free ? 'KHÔNG ĐÓN KHÁCH' : nm; fitText(x, t, 360, 42, 800); x.fillText(t, 312, 44); x.fillStyle = 'rgba(0,0,0,.35)'; for (let i = 0; i < 512; i += 4) x.fillRect(i, 0, 1, 80); for (let j = 0; j < 80; j += 4) x.fillRect(0, j, 512, 1); g.material.map.needsUpdate = true;
}
function finishTrip() {
  const T = trip, n = route.stops.length, km = (route.stops[n - 1].s - route.stops[0].s) / 1000, onT = T.late < 45; const base = T.served ? Math.round((25000 + T.served * 9000 + km * 9000) * (1 + 0.12 * (route.lv - 1)) * (0.5 + rating / 100) / 1000) * 1000 : 0, punct = T.served && onT ? Math.round(base * 0.25 / 1000) * 1000 : 0, neat = T.neat ? 20000 : 0;
  addMoney(base + punct + neat, '', 'bonus'); const l0 = level(); T.xp += T.served ? Math.round(25 + km * 4 + rating / 4 + (onT ? 10 : 0) + (T.neat ? 5 : 0)) : 0; save.xp += T.xp; save.stats.trips++; const l1 = level(); persistNow();
  const row = (a, b, c = '') => `<span class="${c}">${a}</span><span class="${c}">${b}</span>`;
  $('sTitle').textContent = l1 > l0 ? 'Lên cấp ' + l1 + '!' : 'Kết thúc ca';
  $('sBody').innerHTML = row('Khách đã chở', T.pax) + row('Trạm đã đón', `${T.served}/${n - 1}`) + row('Tiền vé + tip', fmtMoney(T.fares + T.tips)) + row('Lương chuyến', fmtMoney(base)) + (punct ? row('Thưởng đúng giờ', fmtMoney(punct)) : row('Trễ giờ', fmtS(T.late))) + (neat ? row('Đỗ xe đẹp', fmtMoney(neat)) : '') + row(`Phạt (đèn đỏ ${T.red}, va chạm ${T.crash})`, '−' + fmtMoney(T.fines), 'neg') + (T.noSig ? row('Quên xi nhan', T.noSig + ' lần', 'neg') : '') + row('Điểm kinh nghiệm', '+' + T.xp) + row('Tổng thu', fmtMoney(T.fares + T.tips + base + punct + neat - T.fines), 'tot');
  const nw = routes.filter(r => r.lv > l0 && r.lv <= l1); $('sNew').textContent = nw.length ? `Mở khóa tuyến ${nw.map(r => r.ref).join(', ')}` : l1 < 10 ? `Còn ${XP[l1] - save.xp} điểm nữa lên cấp ${l1 + 1}` : 'Bạn đã đạt cấp cao nhất!';
  mode = 'pause'; sound.horn(false); openSheet('summary'); sound.bell(); setTimeout(() => sound.cash(), 300);
}
function updateWalkers(dt) {
  for (let i = walkers.length - 1; i >= 0; i--) {
    const w = walkers[i]; w.life -= dt; if (w.then === 'board') { const d = doorWorld(0); w.tx = d.x; w.tz = d.z; }
    const dx = w.tx - w.p.position.x, dz = w.tz - w.p.position.z, d = Math.hypot(dx, dz);
    if (d > 0.2) { const q = Math.min(d, 2.6 * dt); w.p.position.x += dx / d * q; w.p.position.z += dz / d * q; w.p.rotation.y = Math.atan2(dx, dz); animWalk(w.p, tNow, 1); }
    if (w.then === 'board' && (d < 0.5 || w.life < 0)) { scene.remove(w.p); walkers.splice(i, 1); onboard.push({ dest: w.dest }); updateSeated(); addMoney(fareFor(), '', 'fare'); sound.coin(); continue; }
    if (w.then === 'leave' && w.life <= 0) { w.p.scale.multiplyScalar(0.9); if (w.p.scale.x < 0.1) { scene.remove(w.p); walkers.splice(i, 1); } }
  }
  for (const S of stopsState) { const d = drv ? Math.hypot(drv.x - S.st.x, drv.z - S.st.z) : 999, v = d < 150; for (const w of S.waiting) { w.p.visible = v; if (v) d < 40 && trip && S.st.k === trip.k ? animHop(w.p, tNow) : animIdle(w.p, tNow); } }
}
const marker = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 13).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#3aff8a', transparent: true, opacity: 0.4, depthWrite: false })); marker.renderOrder = 3; marker.visible = false;
// mũi tên chỉ đường trên mặt đường
const CHN = 13, chev = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.9, 0, -0.7, 0, 0, 0.5, 0, 0, 1.2, -0.9, 0, 0, 0.9, 0, -0.7, 0.9, 0, 0], 3)); g.setIndex([0, 3, 2, 0, 2, 1, 4, 1, 2, 4, 2, 5]); const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: '#ffb020', transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide }), CHN); m.frustumCulled = false; m.renderOrder = 3; m.visible = false; return m; })();
const M4 = new THREE.Matrix4();
function updateChevrons() {
  const on = save.arrows && mode === 'drive' && !save.free && trip && trip.phase !== 'end'; chev.visible = !!on; if (!on) return; const o = {}, s0 = Math.ceil((trip.s + model.o.L / 2 + 6) / 8) * 8, end = route.stops[trip.k].s; let n = 0;
  for (let i = 0; i < CHN; i++) { const s = s0 + i * 8; if (s > end - 4 || s > route.L - 2) break; route.at(s, 0, o); const l = Math.max(0, !o.e.two ? o.e.h - 2.1 : o.e.h * 0.5); route.at(s, l, o); M4.makeRotationY(Math.atan2(o.tx, o.tz)); M4.setPosition(o.x, 0.045, o.z); chev.setMatrixAt(n++, M4); } chev.count = n; chev.instanceMatrix.needsUpdate = true;
}

// ===== Điều khiển =====
const keys = new Set(), inp = { throttle: 0, brake: 0, steer: 0, steerAbs: false, handbrake: false, toggleReverse: false, coast: false };
const touch = { brake: false, left: false, right: false, wheel: 0, wheelHeld: false, tilt: 0 };
let lever = 0, leverHeld = false, street = '', limNow = 40, indYaw = 0;
const LV_MAX = 70;
let look = { yaw: 0, pitch: 0, drag: false, lx: 0, ly: 0, t: 0 };
addEventListener('keydown', e => {
  if (mode !== 'drive') { if (e.key === 'Escape') closeTopSheet(); return; } const k = e.key.toLowerCase();
  if (!keys.has(k)) ({ f: toggleDoors, c: cycleCam, r: toggleReverse, h: () => sound.horn(true), q: () => setInd(-1), e: () => setInd(1), m: () => { sound.next(); showRadio(); }, n: toggleEngine, ' ': toggleHand, l: toggleLim, v: toggleMir, escape: pauseGame, p: pauseGame })[k]?.();
  keys.add(k); if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
});
addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys.delete(k); if (k === 'h') sound.horn(false); });
addEventListener('blur', () => { keys.clear(); sound.horn(false); });
const setInd = (d) => { drv.ind = drv.ind === d ? 0 : d; indYaw = 0; sound.tick(); };
function toggleReverse() { if (Math.abs(drv.v) > 0.5) return toast('Dừng hẳn rồi mới đổi số'); drv.gear *= -1; lever = 0; toast(drv.gear < 0 ? 'Số lùi' : 'Số tiến', 1); }
function toggleHand() { drv.handbrake = !drv.handbrake; if (drv.handbrake) lever = 0; sound.tick(); }
function toggleEngine() { if (drv.engineOn && Math.abs(drv.v) > 0.5) return toast('Dừng xe rồi mới tắt máy'); drv.engineOn = !drv.engineOn; lever = 0; if (drv.engineOn) { sound.burst(0.7, 180, 1, 0.5, 'lowpass'); sound.tone(60, 0.7, 'sawtooth', 0.12, 0, 110); } else sound.burst(0.4, 140, 1, 0.3, 'lowpass'); }
function toggleLim() { save.lim = save.lim ? 0 : 1; persist(); toast(save.lim ? 'Bật giới hạn tốc độ' : 'Tắt giới hạn, tự canh tốc độ nhé', 1.6); }
function toggleMir() { save.mir = save.mir ? 0 : 1; persist(); mirRect = null; }
function toggleDoors() { if (!drv.doors && Math.abs(drv.v) > 0.6) return toast('Dừng xe rồi mới mở cửa'); drv.doors = !drv.doors; lever = 0; sound.door(drv.doors); }
function readInput(dt) {
  const up = keys.has('w') || keys.has('arrowup'), dn = keys.has('s') || keys.has('arrowdown') || touch.brake, kl = keys.has('a') || keys.has('arrowleft') || touch.left, kr = keys.has('d') || keys.has('arrowright') || touch.right;
  if (up) { if (drv.handbrake) { drv.handbrake = false; } lever = Math.min(1, lever + dt * 0.55); } if (dn) lever = 0;
  if (lever > 0.04 && drv.handbrake && leverHeld) drv.handbrake = false;
  // cần ga = tốc độ muốn đạt, xe tự giữ
  let tg = lever * LV_MAX / 3.6; if (drv.gear < 0) tg = Math.min(tg, 2.4); else if (save.lim) tg = Math.min(tg, limNow / 3.6); tg = Math.min(tg, drv.spec.vmax / 3.6); const er = tg - Math.abs(drv.v);
  const th = lever > 0.03 ? Math.max(0, Math.min(1, er * 0.75 + (tg > 0 ? 0.16 : 0))) : 0; inp.throttle += (th - inp.throttle) * Math.min(1, dt * 5); if (inp.throttle < 0.01) inp.throttle = 0; inp.coast = lever <= 0.03 || er < -0.6;
  inp.brake += ((dn ? 1 : 0) - inp.brake) * Math.min(1, dt * (dn ? 3.2 : 12)); if (inp.brake < 0.02) inp.brake = 0; inp.tg = tg;
  if (touch.wheelHeld || Math.abs(touch.wheel) > 0.001) { inp.steer = touch.wheel; inp.steerAbs = true; } else if (save.steer === 'tilt' && isTouch && tiltOn) { inp.steer = touch.tilt; inp.steerAbs = true; } else { inp.steer = (kr ? 1 : 0) - (kl ? 1 : 0); inp.steerAbs = false; }
  if (!touch.wheelHeld && touch.wheel !== 0) { touch.wheel *= Math.pow(0.004, dt); if (Math.abs(touch.wheel) < 0.01) touch.wheel = 0; } setWheelUI();
}
function cycleCam() { setCam((camMode + 1) % 3); }
function setCam(m) { camMode = m; if (m === 0) model.body.add(camera); else scene.add(camera); camera.fov = m ? 60 : (innerWidth / innerHeight > 1.9 ? 66 : 72); camera.updateProjectionMatrix(); look.yaw = look.pitch = 0; camV.set(1e5, 0, 0); mirRect = null; }
let tiltOn = false, wheelShown = 9;
function setWheelUI() { const w = isTouch && touch.wheelHeld ? touch.wheel : drv ? drv.steer * 1.9 : 0; if (Math.abs(w - wheelShown) > 0.004) { wheelShown = w; $('wheelSvg').style.transform = `rotate(${Math.max(-1, Math.min(1, w)) * 150}deg)`; } }
function bindTouch() {
  const wheel = $('wheel'); let a0 = 0, w0 = 0, pid = null; const ang = (e) => { const r = wheel.getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)); };
  wheel.addEventListener('pointerdown', e => { pid = e.pointerId; try { wheel.setPointerCapture(pid); } catch (x) {} a0 = ang(e); w0 = touch.wheel; touch.wheelHeld = true; e.preventDefault(); });
  wheel.addEventListener('pointermove', e => { if (e.pointerId !== pid) return; let a = ang(e), d = a - a0; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; w0 = Math.max(-1.05, Math.min(1.05, w0 + d / 2.4)); a0 = a; touch.wheel = Math.max(-1, Math.min(1, w0)); });
  const end = e => { if (e.pointerId === pid) { pid = null; touch.wheelHeld = false; } }; for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) wheel.addEventListener(ev, end);
  const hold = (id, k) => { const el = $(id); el.addEventListener('pointerdown', e => { touch[k] = true; el.classList.add('on'); try { el.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); sound.init(); }); const up = () => { touch[k] = false; el.classList.remove('on'); }; for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, up); };
  hold('pBrake', 'brake'); hold('bL', 'left'); hold('bR', 'right');
  // cần ga: kéo tới đâu giữ tới đó
  const lv = $('lever'), set = e => { const r = lv.getBoundingClientRect(); lever = Math.max(0, Math.min(1, 1 - (e.clientY - r.top - 24) / (r.height - 48))); if (lever < 0.05) lever = 0; };
  let lp = null; lv.addEventListener('pointerdown', e => { lp = e.pointerId; leverHeld = true; try { lv.setPointerCapture(lp); } catch (x) {} set(e); sound.init(); e.preventDefault(); }); lv.addEventListener('pointermove', e => { if (e.pointerId === lp) set(e); }); for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) lv.addEventListener(ev, e => { if (e.pointerId === lp) { lp = null; leverHeld = false; } });
  const tap = (id, f) => $(id).addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); sound.init(); if (mode === 'drive') f(); });
  tap('tDoor', toggleDoors); tap('tRev', toggleReverse); tap('tHand', toggleHand); tap('tEng', toggleEngine); tap('tL', () => setInd(-1)); tap('tR', () => setInd(1)); tap('tLim', toggleLim); tap('tHorn', () => sound.horn(true)); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('tHorn').addEventListener(ev, () => sound.horn(false));
  if (save.steer === 'tilt') enableTilt();
}
let tiltBound = false;
function enableTilt() { if (tiltBound) return; tiltBound = true; addEventListener('deviceorientation', e => { if (e.beta == null) return; tiltOn = true; const a = (screen.orientation && screen.orientation.angle) || window.orientation || 0; const v = a === 90 ? e.beta : a === -90 || a === 270 ? -e.beta : e.gamma; touch.tilt = Math.max(-1, Math.min(1, v / 28)); }); }
function applySteerMode() { $('wheel').classList.toggle('hide', isTouch && save.steer !== 'wheel'); $('bL').classList.toggle('hide', !isTouch || save.steer !== 'buttons'); $('bR').classList.toggle('hide', !isTouch || save.steer !== 'buttons'); }
function bindLook() {
  const el = renderer.domElement; el.addEventListener('pointerdown', e => { look.drag = true; look.lx = e.clientX; look.ly = e.clientY; look.t = 0; sound.init(); });
  addEventListener('pointermove', e => { if (!look.drag) return; const dx = e.clientX - look.lx, dy = e.clientY - look.ly; look.lx = e.clientX; look.ly = e.clientY; look.yaw = Math.max(-2.4, Math.min(2.4, look.yaw - dx * 0.005)); look.pitch = Math.max(-0.7, Math.min(0.5, look.pitch - dy * 0.004)); orbit.a -= dx * 0.008; orbit.h = Math.max(0.5, Math.min(14, orbit.h + dy * 0.03)); if (mode !== 'drive') orbit.user = true; });
  addEventListener('pointerup', () => { look.drag = false; });
  el.addEventListener('wheel', e => { if (mode === 'drive') lever = Math.max(0, Math.min(1, lever - e.deltaY * 0.0006)); else orbit.r = Math.max(8, Math.min(40, orbit.r + e.deltaY * 0.02)); }, { passive: true });
}

// ===== Camera =====
const orbit = { a: 0.4, h: 3.5, r: 16, user: false }, camV = new THREE.Vector3(1e5, 0, 0), camT = new THREE.Vector3(), tmpV = new THREE.Vector3(); let shake = 0;
function updateCamera(dt) {
  if (!drv) return; const fx = Math.sin(drv.yaw), fz = Math.cos(drv.yaw);
  if (mode === 'drive' && camMode === 0) {
    if (!look.drag) { look.t += dt; if (look.t > 1) { look.yaw *= Math.pow(0.05, dt); look.pitch *= Math.pow(0.05, dt); } }
    const bob = Math.sin(tNow * 9) * 0.004 * Math.min(1, Math.abs(drv.v) / 8) + (drv.offroad ? Math.sin(tNow * 23) * 0.015 : 0), e = model.o.eye;
    camera.position.set(e.x, e.y + 0.1 + bob + (Math.random() - 0.5) * shake * 0.1, e.z + 0.3); camera.rotation.set(-0.1 + look.pitch, Math.PI + look.yaw - drv.steer * 0.35 * Math.min(1, Math.abs(drv.v) / 4 + 0.3), 0);
  } else if (mode === 'drive') {
    const back = camMode === 1 ? model.o.L * 0.6 + 6 : 24, up = camMode === 1 ? model.o.H + 2 : 24, a = look.yaw; camT.set(drv.x - Math.sin(drv.yaw + a) * back, up, drv.z - Math.cos(drv.yaw + a) * back);
    if (camV.distanceTo(camT) > 60) camV.copy(camT); camV.lerp(camT, Math.min(1, dt * 5)); camera.position.copy(camV); camera.lookAt(tmpV.set(drv.x + fx * 5, 1.8, drv.z + fz * 5)); if (!look.drag) look.yaw *= Math.pow(0.1, dt);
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

// ===== Gương chiếu hậu: khung gương lớn ở hai góc =====
let ovS = null, ovC = null, ovQ = [], mirRect = null, mirN = 0;
function setupOverlay() { ovS = new THREE.Scene(); ovC = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1); ovQ = model.mirrors.slice(0, 2).map(m => { const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m.mesh.material), uv = q.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); ovS.add(q); return q; }); mirRect = null; }
function layoutMirrors() { const on = save.mir && camMode === 0 && mode === 'drive'; for (const i of ['mL', 'mR']) $(i).classList.toggle('hide', !on); for (const q of model.mirrors.slice(0, 2)) q.holder.visible = !on; for (const q of model.arms) q.visible = !on; mirRect = on ? ['mL', 'mR'].map(i => $(i).getBoundingClientRect()) : []; ovC.right = innerWidth; ovC.top = innerHeight; ovC.updateProjectionMatrix(); mirRect.forEach((r, i) => { ovQ[i].position.set(r.left + r.width / 2, innerHeight - r.top - r.height / 2, 0); ovQ[i].scale.set(r.width - 6, r.height - 6, 1); }); }
function renderMirrors() {
  if (mode !== 'drive' || camMode !== 0) return; if (save.q === 'low' && frameN % 2) return; mirN++; const M = model.mirrors, m = mirN % 5 === 4 ? M[2] : M[mirN % 2];
  for (const q of M) q.mesh.visible = false; const sm = rainMesh.visible; rainMesh.visible = false; renderer.setRenderTarget(m.rt); renderer.clear(); renderer.render(scene, m.cam); renderer.setRenderTarget(null); for (const q of M) q.mesh.visible = true; rainMesh.visible = sm;
}
let blinkT = 0, blinkOn = false;
function updateLights(dt) {
  const L = model.lightMats, night = world.night > 0.5 || save.rain; blinkT += dt; if (blinkT > 0.4) { blinkT = 0; blinkOn = !blinkOn; if (drv.ind && mode === 'drive') sound.tick(); }
  L.tail.color.set(inp.brake > 0.1 || drv.handbrake ? '#ff2a1a' : night ? '#c01a10' : '#8a1010'); L.ind.color.set(drv.ind && blinkOn ? '#ffb020' : '#6a4a10'); L.rev.color.set(drv.gear < 0 ? '#ffffff' : '#9a9a9a'); L.head.color.set(night ? '#ffffff' : '#e8e8dc'); L.cabin.color.set(night ? '#fffbe8' : '#d8dce4');
  $('tL').classList.toggle('on', drv.ind < 0 && blinkOn); $('tR').classList.toggle('on', drv.ind > 0 && blinkOn);
  if (spot.visible) { const fx = Math.sin(drv.yaw), fz = Math.cos(drv.yaw), l = model.o.L / 2; spot.position.set(drv.x + fx * (l + 0.3), 1.1, drv.z + fz * (l + 0.3)); spotT.position.set(drv.x + fx * 30, 0, drv.z + fz * 30); }
  if (save.rain) { const a = (Math.sin(tNow * 3.4) * 0.5 + 0.5) * 1.5 - 0.1; for (const g of model.wip) g.rotation.z = a; } else for (const g of model.wip) g.rotation.z = 1.45;
}

// ===== Bản đồ nhỏ =====
const mini = $('mini').getContext('2d');
function drawMini() {
  const c = mini, S = 300, h = S / 2, sc = 0.95, sy = Math.sin(drv.yaw), cy = Math.cos(drv.yaw), nt = world.night > 0.5, tr = (x, z) => { const dx = x - drv.x, dz = z - drv.z; return [h + (dx * -cy + dz * sy) * sc, h * 1.2 - (dx * sy + dz * cy) * sc]; };
  c.clearRect(0, 0, S, S); c.save(); c.beginPath(); c.arc(h, h, h - 4, 0, 7); c.clip(); c.fillStyle = nt ? '#2a3147' : '#e6ddcd'; c.fillRect(0, 0, S, S);
  c.fillStyle = nt ? '#24485e' : '#8fd0e8'; for (const w of world.waters) { let ok = false; for (let i = 0; i < w.length; i += 8) if (Math.abs(w[i] - drv.x) < 420 && Math.abs(w[i + 1] - drv.z) < 420) { ok = true; break; } if (!ok) continue; c.beginPath(); for (let i = 0; i < w.length; i += 2) { const q = tr(w[i], w[i + 1]); i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); } c.fill(); }
  c.lineCap = c.lineJoin = 'round'; c.strokeStyle = nt ? '#6d7894' : '#ffffff'; for (const e of world.edges) { const x = e.p[0] - drv.x, z = e.p[1] - drv.z; if (x * x + z * z > (190 + e.L) ** 2) continue; c.lineWidth = Math.max(4, e.h * 1.7 * sc); c.beginPath(); for (let i = 0; i < e.p.length; i += 2) { const q = tr(e.p[i], e.p[i + 1]); i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); } c.stroke(); }
  if (route && !save.free) {
    c.strokeStyle = '#ff7a1a'; c.lineWidth = 7; c.beginPath(); let pen = false; for (let i = Math.max(0, trip.i - 2); i < route.n; i += 2) { const dx = route.x[i] - drv.x, dz = route.z[i] - drv.z; if (dx * dx + dz * dz > 40000) { if (i > trip.i + 160) break; pen = false; continue; } const q = tr(route.x[i], route.z[i]); pen ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]); pen = true; } c.stroke();
    const mk = (x, z, on) => { let [a, b] = tr(x, z); const dx = a - h, dy = b - h, d = Math.hypot(dx, dy); if (d > h - 18) { if (!on) return; a = h + dx / d * (h - 18); b = h + dy / d * (h - 18); } c.fillStyle = on ? '#e8452c' : '#2fbf6f'; c.beginPath(); c.arc(a, b, on ? 12 : 7, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 3; c.stroke(); };
    route.stops.forEach((s, k) => k > trip.k && mk(s.x, s.z, 0)); if (trip.lost > 1) mk(route.x[trip.i], route.z[trip.i], 1); else mk(route.stops[trip.k].x, route.stops[trip.k].z, 1);
  }
  c.restore(); c.save(); c.translate(h, h * 1.2); c.fillStyle = '#1452a8'; c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, -17); c.lineTo(12, 13); c.lineTo(0, 7); c.lineTo(-12, 13); c.closePath(); c.stroke(); c.fill(); c.restore();
}
function dots() { $('hProg').innerHTML = save.free || !route ? '' : route.stops.map((s, k) => `<i class="${k < trip.k ? 'done' : k === trip.k ? 'now' : ''}"></i>`).join(''); }

// ===== Vòng lặp chính =====
let gaugeT = 0, miniT = 0, hudT = 0, redA = null, redL = 0;
function onCrash(power, what) { const st = what === 'static'; if (st && power < 2.4) return; comfort = Math.max(0, comfort - 15); sound.crash(power); shake = 1; if (trip) trip.crash++; penal(Math.round((15000 + power * 5000) / 1000) * 1000, 'va chạm', 6, st ? 'Ối! Quệt vào tường' : 'Ối! Va chạm xe khác'); }
function rules(dt) {
  const n = drv.near, e = n.e; if (!e) return; const dir = n.tx * Math.sin(drv.yaw) + n.tz * Math.cos(drv.yaw) >= 0 ? 1 : -1;
  if (n.over < 0.5) { if (e.name && e.name !== street) { street = e.name; $('hStreet').textContent = street; } if (e.lim !== limNow) { limNow = e.lim; $('hLimit').textContent = limNow; } }
  const A = e.sig[dir > 0 ? 0 : 1], left = (dir > 0 ? e.L - n.s : n.s) - model.o.L / 2;
  if (A && A === redA && redL > A.stop - 0.4 && left <= A.stop - 0.4 && drv.v > 0.8 && world.light(A) === 2) { trip && trip.red++; penal(150000, 'vượt đèn đỏ', 8, 'Vượt đèn đỏ!'); sound.crash(0.5); } redA = A; redL = left;
  const sg = $('hSig'); if (A && left < 70 && left > A.stop - 4) { const s = world.light(A); sg.className = 'sig s' + s; sg.textContent = world.lightLeft(A); } else sg.className = 'sig hide';
  const over = Math.abs(drv.kmh) > limNow + 6; $('hLimit').classList.toggle('over', over); if (over) { overT += dt; if (overT > 5) { overT = -7; penal(60000, 'quá tốc độ', 4, 'Bị phạt nguội vì quá tốc độ!'); } } else overT = Math.max(0, overT - dt);
  if (drv.offroad && n.over > 0.4 && Math.abs(drv.v) > 2 && missMsgT <= 0) { toast('Xe đang leo vỉa hè!'); rating = Math.max(0, rating - 1); missMsgT = 5; }
  if (!e.two && dir < 0 && n.over < -0.5 && drv.v > 2.5 && missMsgT <= 0 && e.c < 5) { toast('Đi ngược chiều!'); rating = Math.max(0, rating - 2); missMsgT = 6; }
  // xi nhan tự tắt sau khi rẽ xong
  if (drv.ind) { indYaw += Math.abs(Math.atan2(Math.sin(drv.yaw - (rules.y ?? drv.yaw)), Math.cos(drv.yaw - (rules.y ?? drv.yaw)))); if (indYaw > 0.75 && Math.abs(drv.steer) < 0.06) { drv.ind = 0; indYaw = 0; } } rules.y = drv.yaw;
}
function step(dt) {
  tNow += dt; frameN++; if (!world || !drv) return;
  if (mode === 'drive') {
    readInput(dt); for (let i = 0; i < 2; i++) drv.update(dt / 2, inp, traffic.agents, onCrash); rules(dt);
    if (onboard.length) { const q = Math.max(0, Math.abs(drv.lonAcc) - 3) + Math.max(0, Math.abs(drv.latAcc) - 2.6); comfort = Math.max(0, Math.min(100, comfort - q * dt * 6 + dt * 1.5)); if (q > 1.4 && missMsgT <= 0) { toast('Khách bị xóc! Nhẹ tay thôi'); missMsgT = 6; } } else comfort = Math.min(100, comfort + dt * 4);
    missMsgT -= dt; save.stats.km += Math.abs(drv.v) * dt / 1000;
    if (save.free) { hint(''); $('nav').classList.remove('open'); $('nIcon').textContent = '🧭'; $('nTop').textContent = 'Lái tự do · ' + street; marker.visible = false; } else updateTrip(dt);
    sound.engine(drv.rpm, inp.throttle, Math.abs(drv.kmh), drv.spec.electric, drv.engineOn);
    hudT -= dt; if (hudT <= 0) { hudT = 0.1; $('hSpd').textContent = Math.round(Math.abs(drv.kmh)); $('hStars').textContent = (rating / 20).toFixed(1).replace('.', ','); hudUI(); }
  } else sound.engine(750, 0, 0, drv.spec.electric, false);
  traffic.update(dt, tNow, drv, { honk: a => mode === 'drive' && sound.moto(Math.hypot(a.x - drv.x, a.z - drv.z)) });
  updateWalkers(dt); world.update(tNow, dt); if (frameN % 3 === 0) world.stream(drv.x, drv.z); updateLights(dt); updateChevrons(); updateCamera(dt);
}
function hudUI() {
  $('knob').style.bottom = (lever * 100) + '%'; $('fillG').style.height = (lever * 100) + '%'; $('lvTxt').textContent = Math.round(drv.gear < 0 ? lever * 9 : Math.min(lever * LV_MAX, save.lim ? limNow : 999));
  const c = (i, v) => $(i).classList.toggle('on', !!v); c('tDoor', drv.doors); c('tHand', drv.handbrake); c('tRev', drv.gear < 0); c('tLim', save.lim); c('tEng', drv.engineOn); $('tEng').innerHTML = drv.engineOn ? 'TẮT<br>MÁY' : 'NỔ<br>MÁY'; $('tEng').classList.toggle('call', !drv.engineOn);
  $('tLim').innerHTML = 'GIỚI<br>HẠN'; const T = trip; $('tDoor').classList.toggle('call', !!(T && !save.free && ((T.service && T.service.phase === 'done' && drv.doors) || (T.park === 2 && !drv.doors)))); $('tHand').classList.toggle('call', !!(T && T.park === 1 && !drv.handbrake));
}
function tick() {
  requestAnimationFrame(tick); const dt = Math.min(0.05, clock.getDelta()); if (window.__hold) return; step(dt); if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; } draw(dt);
}
function draw(dt) {
  if (!world || !drv) return; const d = world.time.sunDir; sun.position.set(drv.x + d[0] * 110, d[1] * 110, drv.z + d[2] * 110); sun.target.position.set(drv.x, 0, drv.z);
  if (window.__freeCam) { const f = window.__freeCam; if (camera.parent !== scene) scene.add(camera); camera.position.set(...f.pos); camera.lookAt(...f.look); camera.fov = f.fov || 60; camera.updateProjectionMatrix(); }
  scene.updateMatrixWorld(); world.sky.position.setFromMatrixPosition(camera.matrixWorld); if (rainMesh.visible) { rainMesh.material.uniforms.t.value = tNow; rainMesh.material.uniforms.v.value.set(Math.sin(drv.yaw) * drv.v, 0, Math.cos(drv.yaw) * drv.v); }
  renderer.shadowMap.needsUpdate = true;
  if (mode === 'drive') {
    gaugeT -= dt; if (gaugeT <= 0 && camMode === 0) { gaugeT = 1 / 12; const m = Math.floor(world.time.clock + (tNow - (trip ? trip.t0 : 0)) / 20); drawGauge(model.gauge, { kmh: drv.kmh, vmax: drv.spec.vmax, rpm: drv.engineOn ? drv.rpm : 0, power: drv.power, electric: drv.spec.electric, gear: drv.gear < 0 ? 'R' : Math.abs(drv.v) < 0.1 ? 'N' : 'D', doors: drv.doors, clock: String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'), ind: drv.ind, blinkOn, handbrake: drv.handbrake }); }
    miniT -= dt; if (miniT <= 0) { miniT = 1 / 10; drawMini(); } renderMirrors();
  }
  renderer.clear(); renderer.render(scene, camera);
  if (!mirRect) layoutMirrors(); if (mirRect.length) { const s = renderer.shadowMap.needsUpdate; renderer.clearDepth(); renderer.render(ovS, ovC); }
}

// ===== Giao diện =====
function refreshMoney() { const s = fmtMoney(save.money); $('menuMoney').textContent = s; $('hMoney').textContent = fmtShort(save.money); for (const el of document.querySelectorAll('.moneyTxt')) el.textContent = s; }
function refreshMenu() {
  refreshMoney(); const b = BUSES.find(x => x.id === save.bus), l = level(), r = ro(); $('menuBus').textContent = b.fullName; $('menuBusInfo').textContent = `${b.tier} · ${b.cap} khách · ${b.vmax} km/h`;
  $('menuMapName').textContent = `Hà Nội · Cấp ${l} – ${RANKS[l - 1]}`; const a = XP[l - 1], z = XP[l] || a + 1; $('xpBar').style.width = (l >= 10 ? 100 : (save.xp - a) / (z - a) * 100) + '%';
  $('menuRoute').textContent = save.free ? 'Lái tự do' : `Tuyến ${r.ref} · ${save.half ? 'nửa chuyến về bến' : 'cả vòng'}`; $('menuRouteInfo').textContent = `${TIMES[save.time].name}${save.rain ? ' · trời mưa' : ''}${save.free ? '' : ' · ' + ((save.half ? r.half : r.len) / 1000).toFixed(1).replace('.', ',') + ' km'}`;
}
let sheetStack = [];
function openSheet(id) { $(id).classList.remove('hide'); sheetStack.push(id); if (id === 'shift') renderShift(); if (id === 'garage') openGarage(); if (id === 'music') renderMusic(); if (id === 'settings') renderSettings(); }
function closeSheet(id) { $(id).classList.add('hide'); sheetStack = sheetStack.filter(s => s !== id); if (id === 'garage') closeGarage(); if (id === 'settings' && pendingQ) { pendingQ = false; persistNow(); location.reload(); } }
function closeTopSheet() { const id = sheetStack[sheetStack.length - 1]; if (id && id !== 'summary') { closeSheet(id); if (id === 'pause') resume(); } }
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { sound.ui(); closeSheet(b.closest('.screen').id); }));
function ask(title, text, okLabel, onOk) { $('dTitle').textContent = title; $('dText').textContent = text; $('dOk').textContent = okLabel; openSheet('dialog'); $('dOk').onclick = () => { closeSheet('dialog'); onOk(); }; $('dNo').onclick = () => closeSheet('dialog'); }

// --- Chọn ca, chọn tuyến ---
function applyShift() { persist(); if (model) { setRoute(); setDest(); applyTime(); traffic.reset(); world.stream(drv.x, drv.z, true); traffic.fill(drv.x, drv.z, true); traffic.clearNear(drv.x, drv.z, 14); dots(); refreshMenu(); updateSeated(); } }
function renderShift() {
  const seg = (id, items, cur, f) => { const e = $(id); e.innerHTML = ''; for (const [v, t] of items) { const b = document.createElement('button'); b.textContent = t; b.className = String(v) === String(cur) ? 'on' : ''; b.onclick = () => { sound.ui(); f(v); applyShift(); renderShift(); }; e.appendChild(b); } };
  seg('segMode', [[0, 'Chạy tuyến'], [1, 'Lái tự do']], save.free ? 1 : 0, v => save.free = v); seg('segTime', Object.values(TIMES).map(t => [t.id, t.name]), save.time, v => save.time = v); seg('segRain', [[0, 'Khô ráo'], [1, 'Trời mưa']], save.rain, v => save.rain = v); seg('segHalf', [[1, 'Nửa chuyến (ngắn)'], [0, 'Cả vòng']], save.half ? 1 : 0, v => save.half = v);
  $('rtBox').classList.toggle('hide', !!save.free); const L = $('rtList'), l = level(); L.innerHTML = ''; let lv = 0;
  for (const r of routes) {
    if (r.lv !== lv) { lv = r.lv; const h = document.createElement('div'); h.className = 'lvH'; h.textContent = `Cấp ${lv} · ${RANKS[lv - 1]}` + (lv > l ? ` (cần ${XP[lv - 1]} điểm)` : ''); L.appendChild(h); }
    const b = document.createElement('button'), ok = r.lv <= l; b.className = 'rt' + (r.ref === save.route ? ' sel' : '') + (ok ? '' : ' lock'); b.innerHTML = '<i></i><div><b></b><span></span><small></small></div>'; b.querySelector('i').textContent = r.ref; b.querySelector('b').textContent = r.name; b.querySelector('span').textContent = r.via;
    b.querySelector('small').textContent = `${((save.half ? r.half : r.len) / 1000).toFixed(1).replace('.', ',')} km · ${save.half ? r.nh : r.n} trạm · về ${say(r.to).replace('Điểm trung chuyển ', '').replace('Trạm trung chuyển xe buýt ', '')}`;
    b.onclick = () => { if (!ok) return toast('Lên cấp ' + r.lv + ' để mở tuyến ' + r.ref); sound.ui(); save.route = r.ref; applyShift(); renderShift(); }; L.appendChild(b);
  }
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
  preview = buildBus(BUSES.find(b => b.id === id), { route: ro().ref, dest: 'HÀ NỘI' });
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
  for (const b of $('segS').children) { b.classList.toggle('on', b.dataset.v === save.steer); b.onclick = async () => { save.steer = b.dataset.v; persist(); applySteerMode(); if (save.steer === 'tilt') { try { if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission(); } catch (e) {} enableTilt(); setTimeout(() => { if (!tiltOn) toast('Máy này chưa cho dùng cảm biến nghiêng'); }, 1200); } renderSettings(); }; }
  for (const [id, k] of [['segM', 'mir'], ['segA', 'arrows']]) for (const b of $(id).children) { b.classList.toggle('on', +b.dataset.v === save[k]); b.onclick = () => { save[k] = +b.dataset.v; persist(); mirRect = null; renderSettings(); }; }
  $('volSfx').value = save.sfx;
}
$('volSfx').oninput = e => { save.sfx = +e.target.value; sound.setSfxVol(save.sfx); persist(); };
$('bReset').onclick = () => ask('Chơi lại từ đầu?', 'Toàn bộ tiền, xe và cấp bậc sẽ bị xóa.', 'Xóa và chơi lại', () => { save = DEFAULT(); save.v2 = 1; save.q = guessQuality(); persistNow(); setTimeout(() => location.reload(), 100); });

function toMenu() { mode = 'menu'; sound.horn(false); sound.rain(false); $('menu').classList.remove('hide'); $('hud').classList.add('hide'); $('touch').classList.add('hide'); hint(''); marker.visible = false; mirRect = null; if (camera.parent !== scene) scene.add(camera); refreshMenu(); }
function startDrive() {
  sound.init(); mode = 'drive'; $('menu').classList.add('hide'); $('hud').classList.remove('hide'); $('touch').classList.remove('hide'); document.body.classList.toggle('desk', !isTouch); applySteerMode(); setCam(camMode); updateSeated(); refreshMoney(); dots(); setDest(); showRadio(); street = ''; $('hLate').textContent = ''; sound.rain(!!save.rain); redA = null; trip.t0 = trip.phase === 'check' ? tNow : trip.t0;
}
function pauseGame() { if (mode !== 'drive') return; mode = 'pause'; sound.horn(false); openSheet('pause'); }
function resume() { mode = 'drive'; }
function newTrip() { resetTrip(); placeAtStart(); dots(); updateSeated(); setDest(); traffic.reset(); world.stream(drv.x, drv.z, true); traffic.fill(drv.x, drv.z, true); traffic.clearNear(drv.x, drv.z, 14); }
$('bPlay').onclick = () => { sound.ui(); startDrive(); };
for (const [b, s] of [['bShift', 'shift'], ['bGarage', 'garage'], ['bMusic', 'music'], ['bSettings', 'settings']]) $(b).onclick = () => { sound.init(); sound.ui(); openSheet(s); };
$('bFull').onclick = () => { try { const p = document.documentElement.requestFullscreen?.(); p && p.catch(() => toast('Trình duyệt không cho toàn màn hình ở đây')); screen.orientation?.lock?.('landscape').catch(() => {}); } catch (e) {} };
$('hPause').onclick = pauseGame; $('hCam').onclick = cycleCam;
$('pResume').onclick = () => { closeSheet('pause'); resume(); }; $('pMusic').onclick = () => openSheet('music'); $('pSettings').onclick = () => openSheet('settings');
$('pRescue').onclick = () => { // kéo xe về giữa làn đường gần nhất
  closeSheet('pause'); const o = {}; if (save.free || trip.phase === 'check') { const n = drv.near, d = !n.e.two || n.tx * Math.sin(drv.yaw) + n.tz * Math.cos(drv.yaw) >= 0 ? 1 : -1; world.at(n.e, d > 0 ? n.s : n.e.L - n.s, d, n.e.two ? n.e.h * 0.5 : 0, o); } else { const s = Math.min(trip.s, route.stops[trip.k].s - 12); route.at(Math.max(2, s), 0, o); route.at(Math.max(2, s), o.e.two ? o.e.h * 0.5 : 0, o); trip.i = Math.max(1, s / 2 | 0); trip.lost = 0; }
  drv.place(o.x, o.z, Math.atan2(o.tx, o.tz)); lever = 0; traffic.clearNear(o.x, o.z, 14); resume(); addMoney(-Math.min(50000, save.money), 'cứu hộ', 'fine');
};
$('pRestart').onclick = () => { closeSheet('pause'); newTrip(); resume(); }; $('pMenu').onclick = () => { closeSheet('pause'); newTrip(); toMenu(); };
$('sGo').onclick = () => { closeSheet('summary'); newTrip(); resume(); }; $('sMenu').onclick = () => { closeSheet('summary'); newTrip(); toMenu(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) { pauseGame(); try { sound.ctx && sound.ctx.suspend(); } catch (e) {} } else { try { sound.ctx && sound.ctx.resume(); } catch (e) {} } });

async function boot(data) {
  loadSave(data); sound.musicVol = save.music; sound.sfxVol = save.sfx; sound.musicOn = save.musicOn; sound.track = save.track || 0; window.claude?.hot?.snapshot?.(() => ({ save }));
  progress(0.08, 'Đang tải bản đồ Hà Nội…'); const D = loadCityData(); try { await Promise.race([Promise.all(['500', '800'].map(w => document.fonts.load(w + ' 40px "Baloo 2"', 'Phố Hàng Đào'))), new Promise(r => setTimeout(r, 2500))]); } catch (e) {} const d = await D;
  setupRenderer(); setMirrorRes(save.q); bindTouch(); bindLook(); checkRot(); progress(0.4, 'Đang trải nhựa 102 km đường…'); await frame(); await frame();
  world = new City(d, save.q); scene.add(world.root); routes = world.routes(); if (ro().lv > level()) save.route = routes[0].ref; progress(0.7, 'Đang xây nhà ống, treo biển phố…'); await frame();
  traffic = new Traffic(world, save.q); scene.add(traffic.root); scene.add(marker); scene.add(chev); setBus(save.bus); setRoute(); setDest(); applyTime(); world.t = 0; world.stream(drv.x, drv.z, true); progress(0.92, 'Đang gọi xe máy ra đường…'); await frame(); traffic.fill(drv.x, drv.z, true); traffic.clearNear(drv.x, drv.z, 14);
  toMenu(); try { renderer.compile(scene, camera); } catch (e) {} progress(1, 'Xong!'); await frame(); $('loading').classList.add('hide'); clock.getDelta(); tick();
  if ('serviceWorker' in navigator && location.protocol === 'https:' && window.self === window.top) { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {} }
  window.__game = { get drv() { return drv; }, get world() { return world; }, get route() { return route; }, get trip() { return trip; }, get traffic() { return traffic; }, get mode() { return mode; }, set mode(v) { mode = v; }, get model() { return model; }, get onboard() { return onboard; }, get rating() { return rating; }, get lever() { return lever; }, set lever(v) { lever = v; }, stopsState, inp, keys, save, look, orbit, renderer, camera, scene, sound, step, draw, setCam, startDrive, toMenu, openSheet, closeSheet, setBus, applyShift, toggleDoors, toggleEngine, toggleHand, setInd, newTrip, touch };
}
window.addEventListener('error', e => { const m = $('loadMsg'); if (m && !$('loading').classList.contains('hide')) m.textContent = 'Lỗi: ' + e.message; });
window.addEventListener('unhandledrejection', e => { const m = $('loadMsg'); if (m && !$('loading').classList.contains('hide')) m.textContent = 'Lỗi: ' + (e.reason?.message || e.reason); });
const hot = window.claude?.hot;
if (hot && hot.ready) hot.ready(boot); else boot(hot?.data ?? {});
