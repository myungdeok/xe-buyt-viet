// Âm thanh: động cơ, còi, cửa hơi, chuông, tiền, va chạm + nhạc nền drill vùng cao tự tạo
export class Sound {
  constructor() { this.ctx = null; this.enabled = true; this.musicVol = 0.6; this.sfxVol = 0.8; this.track = 0; this.musicOn = true; this.userList = []; this.userIdx = 0; this.mode = 'gen'; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.ctx = null; return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = this.sfxVol; this.sfx.connect(this.master);
    this.music = c.createGain(); this.music.gain.value = this.musicVol * 0.55; this.music.connect(this.master);
    // nhiễu trắng dùng chung
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    this.buildEngine();
    this.musicGen = new DrillGen(c, this.music, this.noiseBuf);
    if (this.musicOn && this.mode === 'gen') this.musicGen.start(this.track);
  }
  noise() { const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; return s; }
  buildEngine() {
    const c = this.ctx;
    const out = c.createGain(); out.gain.value = 0; out.connect(this.sfx);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500; lp.Q.value = 2; lp.connect(out);
    const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 40;
    const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = 20;
    const g1 = c.createGain(); g1.gain.value = 0.35; const g2 = c.createGain(); g2.gain.value = 0.25;
    o1.connect(g1).connect(lp); o2.connect(g2).connect(lp);
    const n = this.noise(); const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 180; nf.Q.value = 0.8;
    const ng = c.createGain(); ng.gain.value = 0.25; n.connect(nf).connect(ng).connect(lp);
    // tiếng điện rít
    const ev = c.createOscillator(); ev.type = 'sine'; ev.frequency.value = 300; const evg = c.createGain(); evg.gain.value = 0; ev.connect(evg).connect(this.sfx);
    // tiếng lốp/gió
    const rn = this.noise(); const rf = c.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 600; const rg = c.createGain(); rg.gain.value = 0;
    rn.connect(rf).connect(rg).connect(this.sfx);
    for (const s of [o1, o2, n, ev, rn]) s.start();
    this.eng = { out, lp, o1, o2, ng, ev, evg, rg, rf };
  }
  engine(rpm, throttle, kmh, electric, on) {
    if (!this.ctx || !this.eng) return;
    const e = this.eng, t = this.ctx.currentTime;
    if (!on) { e.out.gain.setTargetAtTime(0, t, 0.1); e.evg.gain.setTargetAtTime(0, t, 0.1); e.rg.gain.setTargetAtTime(0, t, 0.1); return; }
    if (electric) {
      e.out.gain.setTargetAtTime(0.03, t, 0.1);
      e.ev.frequency.setTargetAtTime(220 + kmh * 14, t, 0.05);
      e.evg.gain.setTargetAtTime(0.012 + throttle * 0.03 * Math.min(1, kmh / 20 + 0.3), t, 0.08);
    } else {
      const f = rpm / 60 * 3;
      e.o1.frequency.setTargetAtTime(f, t, 0.05); e.o2.frequency.setTargetAtTime(f / 2, t, 0.05);
      e.lp.frequency.setTargetAtTime(300 + throttle * 700 + rpm * 0.15, t, 0.05);
      e.out.gain.setTargetAtTime(0.16 + throttle * 0.22, t, 0.06);
      e.evg.gain.setTargetAtTime(0, t, 0.1);
    }
    e.rg.gain.setTargetAtTime(Math.min(0.18, kmh / 400), t, 0.1);
    e.rf.frequency.setTargetAtTime(300 + kmh * 12, t, 0.1);
  }
  tone(f, dur, type = 'sine', vol = 0.3, when = 0, slideTo) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + when;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.sfx); o.start(t); o.stop(t + dur + 0.05);
  }
  burst(dur, freq, q, vol, type = 'bandpass', when = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + when;
    const n = c.createBufferSource(); n.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    n.connect(f).connect(g).connect(this.sfx); n.start(t, Math.random()); n.stop(t + dur + 0.05);
  }
  horn(on) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    if (on && !this.hornN) {
      const g = c.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(0.22, t + 0.03);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1700;
      const a = c.createOscillator(); a.type = 'square'; a.frequency.value = 311;
      const b = c.createOscillator(); b.type = 'square'; b.frequency.value = 392;
      a.connect(lp); b.connect(lp); lp.connect(g).connect(this.sfx); a.start(); b.start();
      this.hornN = { g, a, b };
    } else if (!on && this.hornN) {
      const h = this.hornN; h.g.gain.setTargetAtTime(0, t, 0.03); h.a.stop(t + 0.2); h.b.stop(t + 0.2); this.hornN = null;
    }
  }
  door(open) { this.burst(0.9, 2600, 0.7, 0.35, 'bandpass'); this.burst(0.25, 400, 1, 0.3, 'lowpass', 0.6); this.tone(open ? 880 : 660, 0.12, 'square', 0.05, 0); this.tone(open ? 880 : 660, 0.12, 'square', 0.05, 0.18); }
  bell() { this.tone(1568, 0.8, 'sine', 0.2); this.tone(2093, 0.6, 'sine', 0.12, 0.02); }
  cash() { this.tone(1975, 0.12, 'square', 0.06); this.tone(2637, 0.3, 'square', 0.06, 0.07); }
  crash(power) { this.burst(0.6, 300, 0.5, Math.min(0.9, 0.3 + power * 0.06), 'lowpass'); this.tone(70, 0.4, 'sine', 0.5, 0, 35); this.burst(0.3, 3000, 1, 0.2); }
  tick() { this.tone(1400, 0.03, 'square', 0.04); }
  moto(d) { const v = Math.max(0, 0.12 - d * 0.004); if (v > 0.01) { this.tone(520, 0.14, 'square', v); this.tone(520, 0.14, 'square', v, 0.2); } }
  coin() { this.tone(1318, 0.08, 'square', 0.05); this.tone(1760, 0.18, 'square', 0.05, 0.06); }
  ui() { this.tone(880, 0.06, 'sine', 0.12); }
  rain(on) {
    if (!this.ctx) return; if (!this.rn) { const n = this.noise(), f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.4; this.rn = this.ctx.createGain(); this.rn.gain.value = 0; n.connect(f).connect(this.rn).connect(this.sfx); n.start(); }
    this.rn.gain.setTargetAtTime(on ? 0.12 : 0, this.ctx.currentTime, 0.4);
  }
  // loa thông báo trạm (giọng tiếng Việt nếu máy có)
  announce(text) {
    this.tone(784, 0.25, 'sine', 0.15); this.tone(988, 0.25, 'sine', 0.15, 0.25); this.tone(1175, 0.4, 'sine', 0.15, 0.5);
    try {
      const ss = window.speechSynthesis; if (!ss) return;
      const u = new SpeechSynthesisUtterance(text); u.lang = 'vi-VN'; u.rate = 1.0;
      const vs = ss.getVoices().filter(v => /vi/i.test(v.lang)); if (vs[0]) u.voice = vs[0]; else return;
      setTimeout(() => { try { ss.speak(u); } catch (e) {} }, 900);
    } catch (e) {}
  }
  setMusicVol(v) { this.musicVol = v; if (this.music) this.music.gain.value = v * 0.55; if (this.userAudio) this.userAudio.volume = v; }
  setSfxVol(v) { this.sfxVol = v; if (this.sfx) this.sfx.gain.value = v; }
  playTrack(i) {
    this.track = (i + TRACKS.length) % TRACKS.length; this.mode = 'gen';
    if (this.userAudio) this.userAudio.pause();
    if (this.musicGen) { this.musicGen.stop(); if (this.musicOn) this.musicGen.start(this.track); }
  }
  toggleMusic(on) {
    this.musicOn = on;
    if (!on) { this.musicGen && this.musicGen.stop(); this.userAudio && this.userAudio.pause(); }
    else if (this.mode === 'gen') this.musicGen && this.musicGen.start(this.track);
    else this.userAudio && this.userAudio.play().catch(() => {});
  }
  loadUserFiles(files) {
    for (const f of files) this.userList.push({ name: f.name.replace(/\.[^.]+$/, ''), url: URL.createObjectURL(f) });
    if (this.userList.length) this.playUser(this.userList.length - files.length);
  }
  playUser(i) {
    if (!this.userList.length) return;
    this.userIdx = (i + this.userList.length) % this.userList.length;
    this.mode = 'user';
    this.musicGen && this.musicGen.stop();
    if (!this.userAudio) { this.userAudio = new Audio(); this.userAudio.addEventListener('ended', () => this.playUser(this.userIdx + 1)); }
    this.userAudio.src = this.userList[this.userIdx].url; this.userAudio.volume = this.musicVol;
    if (this.musicOn) this.userAudio.play().catch(() => {});
  }
  nowPlaying() { return this.mode === 'user' && this.userList.length ? this.userList[this.userIdx].name : TRACKS[this.track].name; }
  next() { this.mode === 'user' ? this.playUser(this.userIdx + 1) : this.playTrack(this.track + 1); }
  prev() { this.mode === 'user' ? this.playUser(this.userIdx - 1) : this.playTrack(this.track - 1); }
}

// ===== Máy tạo nhạc drill vùng cao (bài gốc, tự sinh) =====
export const TRACKS = [
  { name: 'Đèo Mây Trắng', bpm: 142, key: 45, seed: 3 },
  { name: 'Lên Bản Đêm Nay', bpm: 144, key: 43, seed: 11 },
  { name: 'Chợ Phiên Ngày Mai', bpm: 140, key: 47, seed: 23 },
  { name: 'Sương Núi Lạnh', bpm: 138, key: 42, seed: 37 },
  { name: 'Lửa Trại Bản Xa', bpm: 146, key: 44, seed: 51 },
  { name: 'Tuyến Xe Cuối Ngày', bpm: 141, key: 46, seed: 67 },
];
const PENTA = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24];
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

class DrillGen {
  constructor(c, out, noiseBuf) {
    this.c = c; this.noiseBuf = noiseBuf;
    this.out = c.createGain(); this.out.gain.value = 1;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.out.connect(comp).connect(out);
    // vang cho sáo
    this.verb = c.createConvolver();
    const len = c.sampleRate * 2.2, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    this.verb.buffer = ir; const vg = c.createGain(); vg.gain.value = 0.35; this.verb.connect(vg).connect(this.out);
    // méo cho 808
    this.dist = c.createWaveShaper();
    const curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 2.6); }
    this.dist.curve = curve; const dg = c.createGain(); dg.gain.value = 0.85; this.dist.connect(dg).connect(this.out);
    this.timer = null;
  }
  start(ti) {
    this.stop();
    const tr = TRACKS[ti]; this.tr = tr;
    let s = tr.seed * 9301 + 7; this.r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    this.step = 0; this.next = this.c.currentTime + 0.1; this.spb = 60 / tr.bpm / 4;
    // dựng mẫu nhịp + giai điệu cho bài
    const r = this.r;
    this.bass = []; this.mel = []; this.hat = [];
    for (let v = 0; v < 2; v++) {
      const b = new Array(32).fill(null);
      const hits = [0, 3, 6, 10, 11, 14, 16, 19, 22, 26, 28, 30];
      for (const h of hits) if (r() < 0.78 || h % 16 === 0) b[h] = { n: [0, 0, 7, 3, 5, 10, -2][Math.floor(r() * 7)], len: [2, 3, 4, 6][Math.floor(r() * 4)], slide: r() < 0.35 };
      b[0] = { n: 0, len: 5, slide: false };
      this.bass.push(b);
    }
    for (let p = 0; p < 3; p++) {
      const m = new Array(64).fill(null);
      let idx = 4 + Math.floor(r() * 3);
      for (let i = 0; i < 64; i++) {
        if ((i % 16 === 0) || (r() < 0.32 && i % 2 === 0) || (r() < 0.08)) {
          idx = Math.max(2, Math.min(PENTA.length - 1, idx + [-2, -1, -1, 0, 1, 1, 2][Math.floor(r() * 7)]));
          m[i] = { n: PENTA[idx], len: [2, 2, 4, 6, 8][Math.floor(r() * 5)] };
        }
      }
      this.mel.push(m);
    }
    this.chords = [[0, 7, 12, 15], [-2, 5, 10, 14], [3, 10, 15, 19], [-4, 3, 8, 12]].map(ch => ch);
    this.timer = setInterval(() => this.tick(), 25);
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  tick() {
    const c = this.c;
    if (this.next < c.currentTime - 0.5) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.12) { this.play(this.step, this.next); this.next += this.spb; this.step++; }
  }
  play(st, t) {
    const tr = this.tr, r = this.r, bar = Math.floor(st / 16), s16 = st % 16, s32 = st % 32, s64 = st % 64;
    const section = Math.floor(bar / 8) % 4; // 0 intro, 1 verse, 2 hook, 3 break
    const full = section === 1 || section === 2;
    const key = tr.key;
    // trống hi-hat drill
    if (section !== 0 || bar % 8 >= 4) {
      const hatOn = [1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 0][s16];
      if (hatOn) this.hat1(t, s16 % 4 === 0 ? 0.16 : 0.1);
      if ((s16 === 15 && bar % 2 === 1) || (s16 === 7 && bar % 4 === 3)) { for (let k = 1; k < 3; k++) this.hat1(t + this.spb * k / 3, 0.08); }
      if (s16 === 14 && bar % 4 === 1) for (let k = 0; k < 4; k++) this.hat1(t + this.spb * k / 4, 0.06 + k * 0.01);
    }
    if (full) {
      if (s16 === 8) this.snare(t, 0.5);
      if ((s32 === 30 || s32 === 19) && bar % 2 === 1) this.snare(t, 0.22);
      const b = this.bass[bar % 4 === 3 ? 1 : 0][s32];
      if (b) { this.b808(t, key + b.n, this.spb * b.len, b.slide ? key + b.n + (r() < 0.5 ? 12 : -5) : null); this.kick(t); }
    } else if (section === 3 && s16 === 0) this.b808(t, key, this.spb * 12, null);
    // đàn môi (twang) nhịp lẻ
    if (full && (s16 === 6 || s16 === 14) && r() < 0.6) this.jaw(t, key + 24 + [0, 7, 5][Math.floor(r() * 3)]);
    // khèn: hợp âm mỗi 2 ô nhịp
    if (s32 === 0) { const ch = this.chords[Math.floor(bar / 2) % 4]; this.khen(t, key + 12, ch, this.spb * 32); }
    // sáo mèo
    if (section !== 3) {
      const ph = this.mel[section === 2 ? 2 : (Math.floor(bar / 4) % 2)][s64];
      if (ph && (section !== 0 || bar % 2 === 0)) this.flute(t, key + 24 + ph.n, this.spb * ph.len);
    }
  }
  env(g, t, a, peak, dur) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); }
  hat1(t, v) {
    const c = this.c, n = c.createBufferSource(); n.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 8000;
    const g = c.createGain(); this.env(g, t, 0.001, v, 0.05);
    n.connect(f).connect(g).connect(this.out); n.start(t, Math.random()); n.stop(t + 0.07);
  }
  snare(t, v) {
    const c = this.c, n = c.createBufferSource(); n.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 0.6;
    const g = c.createGain(); this.env(g, t, 0.002, v, 0.22);
    n.connect(f).connect(g).connect(this.out); n.start(t, Math.random()); n.stop(t + 0.25);
    const o = c.createOscillator(); o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.1);
    const og = c.createGain(); this.env(og, t, 0.002, v * 0.6, 0.12); o.connect(og).connect(this.out); o.start(t); o.stop(t + 0.15);
  }
  kick(t) {
    const c = this.c, o = c.createOscillator(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.06);
    const g = c.createGain(); this.env(g, t, 0.001, 0.5, 0.09); o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.1);
  }
  b808(t, m, dur, slideTo) {
    const c = this.c, o = c.createOscillator(); o.type = 'sine';
    const f = mtof(m - 12);
    o.frequency.setValueAtTime(f * 1.6, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.04);
    if (slideTo) { o.frequency.setValueAtTime(f, t + dur * 0.45); o.frequency.exponentialRampToValueAtTime(mtof(slideTo - 12), t + dur * 0.9); }
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.75, t + 0.005);
    g.gain.setValueAtTime(0.7, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.15);
    o.connect(g).connect(this.dist); o.start(t); o.stop(t + dur + 0.2);
  }
  flute(t, m, dur) {
    const c = this.c, f = mtof(m);
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(f * 0.97, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    const o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2;
    const lfo = c.createOscillator(); lfo.frequency.value = 5.5; const lg = c.createGain(); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.018, t + dur * 0.6);
    lfo.connect(lg); lg.connect(o.frequency);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13, t + 0.04); g.gain.setValueAtTime(0.11, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0008, t + dur + 0.25);
    const g2 = c.createGain(); g2.gain.value = 0.18;
    o.connect(g); o2.connect(g2).connect(g);
    // tiếng thổi hơi
    const n = c.createBufferSource(); n.buffer = this.noiseBuf; const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = f * 2; nf.Q.value = 3;
    const ng = c.createGain(); this.env(ng, t, 0.01, 0.05, 0.18); n.connect(nf).connect(ng).connect(g);
    g.connect(this.out); g.connect(this.verb);
    for (const x of [o, o2, lfo]) { x.start(t); x.stop(t + dur + 0.3); }
    n.start(t, Math.random()); n.stop(t + 0.2);
  }
  khen(t, root, ch, dur) {
    const c = this.c;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.035, t + 0.6); g.gain.setValueAtTime(0.035, t + dur * 0.8); g.gain.linearRampToValueAtTime(0, t + dur);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.9;
    g.connect(bp).connect(this.out); bp.connect(this.verb);
    for (const n of ch) {
      for (const det of [-6, 6]) {
        const o = c.createOscillator(); o.type = 'square'; o.frequency.value = mtof(root + n); o.detune.value = det;
        o.connect(g); o.start(t); o.stop(t + dur + 0.05);
      }
    }
  }
  jaw(t, m) {
    const c = this.c, f = mtof(m - 12);
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 8;
    bp.frequency.setValueAtTime(f * 3, t); bp.frequency.exponentialRampToValueAtTime(f * 8, t + 0.08); bp.frequency.exponentialRampToValueAtTime(f * 2, t + 0.3);
    const g = c.createGain(); this.env(g, t, 0.003, 0.12, 0.35);
    o.connect(bp).connect(g).connect(this.out); g.connect(this.verb); o.start(t); o.stop(t + 0.4);
  }
}
