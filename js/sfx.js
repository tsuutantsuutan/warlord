// =====================================================================
// 音：物理の計算で作り込んだ波形（sfx/pack.bin、tools/mksfx.py で作成）を鳴らす
// ・1つの音に何通りも用意して、同じ音が続けて鳴らないようにする（高さと強さも毎回少し変える）
// ・遠い音ほど高音が削れ、音速(343m/s)で遅れて届く。近くの音は左右だけでなく前後の聞こえ方も変える
// ・残響は戦場ごとに変える（谷はこだま、森は短くこもる、城跡は石の反射、雪は響かない）
// ・環境音：風・鳥・虫・川・カエル、遠くの合戦、近くの斬り合い、行軍、騎馬の地響き
// =====================================================================
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const R = (a, b) => a + Math.random() * (b - a);
const MAX_VOICES = 44, MAX_HRTF = 8;
const LOOP = { Lmelee: 15, Lfar: 17, Lmarch: 8, Lgallop: 6, Lwind: 14, Lhowl: 14, Lwater: 9, Lbirds: 19, Lnight: 11, Lfrog: 13 }, LPAD = 0.4;
// 戦場ごとの響き：[余韻の長さ, 高音の残り(Hz), 反射 [[秒,強さ]...], 残響の量]
const SPACE = {
  _: [1.5, 2600, [[0.06, 0.25], [0.14, 0.18], [0.27, 0.1]], 0.26], mountain: [3.0, 2200, [[0.09, 0.3], [0.34, 0.42], [0.62, 0.3], [0.97, 0.2], [1.5, 0.1]], 0.5], hill: [1.7, 2600, [[0.08, 0.25], [0.24, 0.2], [0.45, 0.1]], 0.28],
  forest: [1.1, 1700, [[0.018, 0.3], [0.034, 0.28], [0.055, 0.25], [0.09, 0.18], [0.13, 0.12]], 0.36], ruins: [1.3, 4200, [[0.021, 0.45], [0.047, 0.4], [0.083, 0.3], [0.13, 0.2], [0.21, 0.12]], 0.42], mesa: [2.1, 3000, [[0.11, 0.35], [0.26, 0.3], [0.48, 0.16]], 0.36],
  snow: [0.8, 1300, [[0.12, 0.08]], 0.16], marsh: [1.2, 1500, [[0.1, 0.12]], 0.24], river: [1.5, 2600, [[0.05, 0.22], [0.16, 0.16]], 0.27],
};
let packP = null; // 読み込みはページを開いた時点で始める（ボタンを押すころには届いている）
const PACK = () => packP || (packP = (async () => { const q = new URL(import.meta.url).search; for (let k = 0; ; k++) { try { const r = await fetch(new URL('../sfx/pack.bin' + q, import.meta.url)); if (!r.ok) throw 0; return await r.arrayBuffer(); } catch (e) { if (k > 3) throw e; await new Promise(f => setTimeout(f, 800 * (k + 1))); } } })());
if (typeof window !== 'undefined') PACK().catch(() => {});

export const SFX = {
  ctx: null, last: {}, lastI: {}, voices: 0, hrtf: 0, battle: [], cam: null, stepAcc: 0, clatT: 0, amT: 0, buf: {}, loops: {}, ready: false, map: '', night: 0, surf: null, lite: false,
  setVol(v) { this.vol = clamp(v, 0, 1); if (this.master) { this.master.gain.cancelScheduledValues(0); this.master.gain.value = this.vol; } },
  init(map) {
    if (map) this.map = map; if (this.ctx) return;
    try {
      const C = window.AudioContext || window.webkitAudioContext, c = this.ctx = new C();
      const lim = c.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.09; lim.connect(c.destination);
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -15; comp.knee.value = 12; comp.ratio.value = 2.2; comp.attack.value = 0.008; comp.release.value = 0.22; // 打撃の頭をつぶさないよう、ゆっくりめに効かせる
      this.master = c.createGain(); this.master.gain.value = this.vol ?? 0.8; comp.connect(this.master).connect(lim);
      this.bus = c.createGain(); this.bus.gain.value = 1.15; this.bus.connect(comp);
      const S = SPACE[this.map] || SPACE._, rev = c.createConvolver(); rev.normalize = false; rev.buffer = this.makeIR(S); const wet = c.createGain(); wet.gain.value = S[3]; rev.connect(wet).connect(comp);
      this.send = c.createGain(); this.send.connect(rev);
      this.amb = c.createGain(); this.amb.connect(this.bus);
      this.decode();
    } catch (e) { this.ctx = null; }
  },
  async decode() {
    const c = this.ctx; let ab; try { ab = await PACK(); } catch (e) { return; }
    const n = new DataView(ab).getUint32(0, true), idx = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 4, n))), o = 4 + n;
    const names = Object.keys(idx).sort((a, b) => (a[0] === 'L') - (b[0] === 'L')); // 短い音を先に使えるようにする
    for (const k of names) { this.buf[k] = []; await Promise.all(idx[k].map(async ([a, l], i) => { try { this.buf[k][i] = await c.decodeAudioData(ab.slice(o + a, o + a + l)); } catch (e) {} })); this.buf[k] = this.buf[k].filter(Boolean); if (k[0] === 'L') this.startLoop(k); }
    this.ready = true;
  },
  startLoop(k) { const c = this.ctx, b = this.buf[k] && this.buf[k][0]; if (!b) return; const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : null; s.buffer = b; s.loop = true; s.loopStart = LPAD; s.loopEnd = LPAD + LOOP[k]; g.gain.value = 0; s.connect(g); if (p) g.connect(p).connect(this.amb); else g.connect(this.amb); s.start(0, LPAD + Math.random() * LOOP[k]); this.loops[k] = { g: g.gain, p: p && p.pan, s }; },
  lv(k, v, tc = 0.5) { const L = this.loops[k]; if (L) L.g.setTargetAtTime(v, this.ctx.currentTime, tc); },
  // 残響：はっきりした反射のあと、高い音から先に消えていく余韻
  makeIR([sec, cut, refl]) {
    const c = this.ctx, sr = c.sampleRate, n = Math.floor(sr * sec), b = c.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let l1 = 0, l2 = 0;
      for (let i = 0; i < n; i++) { const t = i / sr, f = cut * (0.25 + 0.75 * Math.exp(-t * 3 / sec)), a = 1 - Math.exp(-6.283 * f / sr); l1 += a * ((Math.random() * 2 - 1) - l1); l2 += a * (l1 - l2); d[i] = l2 * Math.exp(-6.91 * t / sec) * Math.min(1, t / 0.03); }
      for (const [t, g] of refl) { let l = 0; const i0 = Math.floor(t * R(0.96, 1.04) * sr), m = Math.floor(sr * 0.007), a = 1 - Math.exp(-6.283 * cut * 1.4 / sr); for (let k = 0; k < m && i0 + k < n; k++) { l += a * ((Math.random() * 2 - 1) - l); d[i0 + k] += l * g * 3 * (1 - k / m); } }
      let e = 0; for (let i = 0; i < n; i++) e += d[i] * d[i]; e = 1 / Math.sqrt(e + 1e-9); for (let i = 0; i < n; i++) d[i] *= e; }
    return b;
  },
  can(k, gap) { const t = performance.now(), l = this.last[k]; if (l !== undefined && l + gap > t) return false; this.last[k] = t; return true; },
  dist(x, y, z) { const p = this.cam ? this.cam.position : { x: 0, y: 0, z: 0 }; return Math.hypot(x - p.x, (y ?? p.y) - p.y, z - p.z); },
  pickBuf(k) { const L = this.buf[k]; if (!L || !L.length) return null; let i = Math.random() * L.length | 0; if (L.length > 1 && i === this.lastI[k]) i = (i + 1) % L.length; this.lastI[k] = i; return L[i]; },
  // 場所のある音。g=大きさ、o={rate, max=聞こえる限界m, ref=この距離まで弱まらない, roll, wet, delay, lp}
  play(k, x, y, z, g = 1, o = {}) {
    const c = this.ctx; if (!c) return null; const d = this.dist(x, y, z); if (d > (o.max || 110)) return null; if (!o.free && this.voices >= MAX_VOICES * (d > 25 ? 0.75 : 1)) return null; const b = this.pickBuf(k); if (!b) return null;
    const s = c.createBufferSource(), air = c.createBiquadFilter(), pn = c.createPanner(), a = c.createGain(), sg = c.createGain(), near = d < 13 && this.hrtf < MAX_HRTF && !this.lite && !o.flat; s.buffer = b; s.playbackRate.value = (o.rate || 1) * R(0.94, 1.06);
    air.type = 'lowpass'; air.Q.value = 0.3; air.frequency.value = Math.min(o.lp || 20000, clamp(19000 / (1 + d / 20), 700, 19000)); a.gain.value = g * R(0.85, 1.1);
    pn.panningModel = near ? 'HRTF' : 'equalpower'; pn.distanceModel = 'inverse'; pn.refDistance = o.ref || 3.5; pn.maxDistance = 600; pn.rolloffFactor = o.roll || 1;
    if (pn.positionX) { pn.positionX.value = x; pn.positionY.value = y; pn.positionZ.value = z; } else pn.setPosition(x, y, z);
    sg.gain.value = clamp(0.35 + d / 55, 0.35, 1.7) * (o.wet ?? 1); s.connect(air).connect(a).connect(pn); pn.connect(this.bus); pn.connect(sg).connect(this.send); // 遠いほど残響の割合が増える
    const t = c.currentTime + Math.min(d / 343, 1.2) + (o.delay || 0) + 0.004; const n = o.free ? 0 : 1; s.start(t); this.voices += n; if (near) this.hrtf++; s.onended = () => { this.voices -= n; if (near) this.hrtf--; pn.disconnect(); sg.disconnect(); }; return s;
  },
  // 自分のところで鳴る音・全体に広がる音
  here(k, g = 1, o = {}) {
    const c = this.ctx; if (!c) return null; const b = this.pickBuf(k); if (!b) return null; const s = c.createBufferSource(), a = c.createGain(); s.buffer = b; s.playbackRate.value = (o.rate || 1) * R(1 - (o.vary ?? 0.05), 1 + (o.vary ?? 0.05)); a.gain.value = g; let n = s.connect(a);
    if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = 0.3; n = n.connect(f); }
    if (c.createStereoPanner && (o.pan || o.pan2 !== undefined)) { const p = c.createStereoPanner(), t = c.currentTime + (o.delay || 0); p.pan.setValueAtTime(o.pan || 0, t); if (o.pan2 !== undefined) p.pan.linearRampToValueAtTime(o.pan2, t + b.duration); n = n.connect(p); }
    n.connect(this.bus); if (o.wet !== 0) { const sg = c.createGain(); sg.gain.value = o.wet ?? 0.3; n.connect(sg).connect(this.send); } s.start(c.currentTime + (o.delay || 0) + 0.002); return s;
  },
  // ---- 効果音 ----
  // kind: clang=刃と刃 clank=鎧 wood=盾 ting=矢が鎧で弾かれる arrow=矢が刺さる blunt=打撃 flesh=斬る。mine=自分の一撃（はっきり聞こえる）
  hit(x, y, z, kind, big, mine) {
    if (!this.ctx || !this.can('hit' + kind + (mine ? 'm' : ''), mine ? 20 : 30)) return; const Y = y + 1.3, o = { max: 110, ref: mine ? 6 : 3.5 }, k = (mine ? 1.15 : 0.85) * (big ? 1.15 : 1);
    if (kind === 'clang') this.play(big ? 'clangB' : 'clang', x, Y, z, 0.62 * k, o);
    else if (kind === 'clank') { this.play(big ? 'clankB' : 'clank', x, Y, z, 0.8 * k, o); if (mine) this.play('clang', x, Y, z, 0.2, o); }
    else if (kind === 'wood') this.play('wood', x, Y, z, 0.95 * k, o);
    else if (kind === 'ting') this.play('ting', x, Y, z, 0.42 * k, o);
    else if (kind === 'arrow') this.play('arrow', x, Y, z, 0.7 * k, o);
    else if (kind === 'blunt') { this.play('blunt', x, Y, z, 1.0 * k, o); this.play('clankB', x, Y, z, 0.6 * k, o); }
    else { this.play('flesh', x, Y, z, 0.95 * k, o); if (mine && big) this.play('blunt', x, Y, z, 0.6, o); }
  },
  grunt(x, y, z, hi) { if (!this.ctx || !this.can('grunt', 130)) return; this.play(Math.random() < 0.35 ? 'cry' : 'grunt', x, y + 1.6, z, 0.45, { max: 65, rate: hi ? 1.08 : 1 }); },
  hurt() { if (this.ctx && this.can('hurt', 420)) this.here('grunt', 0.42, { wet: 0.15, rate: 0.96 }); }, // 自分が傷を負ったとき
  fall(x, y, z, big) { if (this.ctx && this.can('fall', 60)) this.play('fall', x, y + 0.3, z, big ? 0.9 : 0.6, { max: 55 }); },
  // 突撃の鬨の声：部隊のいる方角から、人数に応じて厚く
  warcry(x, z, n) {
    if (!this.ctx || !this.can('cry' + Math.round(x / 30) + Math.round(z / 30), 2500)) return; const m = n > 60 ? 3 : n > 25 ? 2 : 1;
    for (let i = 0; i < m; i++) this.play('roarB', x + R(-9, 9), 1.7, z + R(-9, 9), 0.85, { max: 320, ref: 15, roll: 0.85, delay: i * 0.12, rate: R(0.94, 1.05), flat: 1 });
    if (this.dist(x, 1.7, z) < 45) for (let i = 0; i < 4; i++) this.play('yell', x + R(-8, 8), 1.7, z + R(-8, 8), 0.5, { delay: R(0, 1.1) });
  },
  whoosh(heavy) { if (this.ctx) this.here(heavy ? 'swingH' : 'swingL', heavy ? 0.5 : 0.42, { pan: 0.45, pan2: -0.45, wet: 0.05 }); },
  bow(x, z) { if (this.ctx && this.can('bow', 45)) this.play('bow', x, 1.5, z, 0.62, { max: 95 }); },
  whiz(x, y, z) { if (this.ctx && this.can('whiz', 60)) this.play('whiz', x, y, z, 0.8, { ref: 5, wet: 0.3 }); },
  thunk(x, y, z) { if (this.ctx && this.can('thunk', 40)) this.play('thunk', x, y, z, 0.55, { max: 50 }); },
  hoof(x, z, v = 1) { if (this.ctx && this.can('hoof', 40)) this.play('hoof', x, 0.2, z, 0.75 * v, { max: 80, lp: this.map === 'snow' ? 1500 : 0, ref: 4 }); },
  neigh(x, z) { if (this.ctx && this.can('neigh', 2200)) this.play('neigh', x, 2, z, 0.5, { max: 90, ref: 5 }); },
  thud(x, z, v = 1) { if (this.ctx && this.can('thud', 40)) { this.play('blunt', x, 1, z, 0.8 * v, { max: 80 }); this.play('clank', x, 1, z, 0.35 * v, { max: 80 }); } },
  step(heavy, x, z) { if (!this.ctx) return; const k = this.surf ? this.surf(x, z) : 'G'; this.foot = -(this.foot || 1); this.here('step' + k, (heavy ? 0.4 : 0.26) * (k === 'W' ? 1.2 : 1), { pan: this.foot * 0.12, wet: 0.08, vary: 0.08 }); },
  horn() { if (this.ctx && this.can('horn', 900)) this.here('hornS', 0.42, { vary: 0.01, wet: 0.5 }); }, // 伝令・合図の短い角笛
  drum() { if (this.ctx) this.here('drum', 0.3, { lp: 900, wet: 0.5 }); },
  // ---- 開戦：角笛の低い音でためて、高い音に上がった瞬間に全軍で「うぉおおおお！」 → 太鼓と盾の連打 → 敵の角笛と声が返ってくる ----
  // own/foe: 部隊の場所 [{x,z,n}]、foeBase: 敵の本陣 {x,z}、men: 近くの味方の兵 [{x,y,z}]。戻り値＝叫び始める秒（兵の動きを合わせる）
  open(own, foes, foeBase, men = []) {
    const T0 = 0.1, W = T0 + 1.75; if (!this.ctx || !this.can('open', 6000)) return W; const vb = { vary: 0.004 };
    this.here('hornA', 0.42, { ...vb, delay: T0, wet: 0.35 });
    for (const [t, g] of [[0, 0.7], [0.7, 0.75], [1.15, 0.8], [1.45, 0.85]]) this.here('drum', g, { delay: T0 + t, pan: R(-0.3, 0.3), wet: 0.4, vary: 0.03 });
    // 全員の叫び：全体の厚み ＋ 部隊ごとの場所から ＋ すぐそばの兵の一人ずつの声 ＋ 自分
    this.here('drum', 0.95, { delay: W, wet: 0.6 }); this.here('beat', 0.8, { delay: W + 0.02, wet: 0.4 });
    this.here('wohA', 1.3, { delay: W, wet: 0.28, vary: 0.015 }); this.here('wohN', 0.3, { delay: W + 0.06, wet: 0.2, lp: 3800 });
    const near = own.slice().sort((a, b) => this.dist(a.x, 1.7, a.z) - this.dist(b.x, 1.7, b.z)).slice(0, 7);
    for (const s of near) { this.play('wohB', s.x, 1.7, s.z, 0.85, { free: 1, max: 320, ref: 14, roll: 0.85, delay: W + R(0, 0.18), flat: 1 }); this.play('wohB', s.x, 1.7, s.z, 0.6, { free: 1, max: 320, ref: 14, roll: 0.85, delay: W + R(3.0, 3.8), flat: 1 }); }
    for (const m of men.slice(0, 10)) { this.play('wohN', m.x, (m.y || 0) + 1.7, m.z, 0.8, { free: 1, ref: 5, max: 90, delay: W + R(0, 0.3) }); }
    for (const m of men.slice(0, 6)) this.play('yell', m.x, (m.y || 0) + 1.7, m.z, 0.5, { free: 1, ref: 5, max: 90, delay: W + R(3.4, 5.6) });
    // 叫びの下で、太鼓と盾を打ち鳴らす
    for (let i = 1; i < 12; i++) { const t = W + i * 0.5; this.here(i % 2 ? 'drumS' : 'drum', 0.62, { delay: t + R(-0.01, 0.01), pan: i % 2 ? -0.3 : 0.3, wet: 0.4, vary: 0.03 }); if (i % 2 === 0) this.here('beat', 0.5, { delay: t + 0.01, wet: 0.35, vary: 0.04 }); }
    for (const s of near.filter(s => s.cav).slice(0, 2)) this.play('neigh', s.x, 2, s.z, 0.8, { free: 1, max: 140, ref: 9, delay: W + R(1.5, 5) });
    // 敵の角笛と鬨の声が、遠くから返ってくる
    for (const b of foeBase || []) this.play('hornF', b.x, 6, b.z, 1.0, { free: 1, max: 900, ref: 95, roll: 0.7, delay: W + 4.4 + R(0, 0.4), rate: R(0.97, 1.02), flat: 1, wet: 0.6 });
    for (const b of foes.slice(0, 1)) this.play('roarF', b.x, 2, b.z, 1.2, { free: 1, max: 900, ref: 95, roll: 0.75, delay: W + 6.0, flat: 1, wet: 0.5 });
    return W;
  },
  finale(win) { if (!this.ctx) return; if (win) { this.here('hornA', 0.5, { vary: 0.004, wet: 0.4 }); this.here('roarA', 0.85, { delay: 0.7, wet: 0.35 }); this.here('beat', 0.5, { delay: 1.2 }); this.here('beat', 0.5, { delay: 1.75 }); } else { this.here('hornF', 0.6, { vary: 0.01, wet: 0.6 }); this.here('roarF', 0.5, { delay: 1.2, wet: 0.5 }); } },
  // ---- 毎フレーム：聞き手の位置と環境音 ----
  setBattle(list, march, far, cav = 0) { this.battle = list; this.march = march; this.far = far; this.cav = cav; },
  update(dt, cam, p) {
    if (!this.ctx) return; this.cam = cam; const c = this.ctx, L = c.listener, t = c.currentTime, pos = cam.position, f = cam.getWorldDirection(this._v || (this._v = pos.clone()));
    if (L.positionX) { L.positionX.value = pos.x; L.positionY.value = pos.y; L.positionZ.value = pos.z; L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
    else { L.setPosition(pos.x, pos.y, pos.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
    // 近くの戦いの量と向き（距離で重み）
    let near = 0, nx = 0, nz = 0; for (const b of this.battle) { const dx = b.x - pos.x, dz = b.z - pos.z, d = Math.hypot(dx, dz), w = b.n * clamp(1 - d / 150, 0, 1) ** 1.7; near += w; nx += dx / (d + 6) * w; nz += dz / (d + 6) * w; }
    this.amT -= dt; if (this.amT <= 0) { this.amT = 0.15; const m = this.map, nk = this.night, calm = 1 - clamp(near / 120, 0, 0.85), nr = clamp(near / 190, 0, 1);
      const pan = near > 1 ? clamp((nx * -f.z + nz * f.x) / near, -1, 1) * 0.6 : 0; for (const k of ['Lmelee', 'Lfar']) if (this.loops[k] && this.loops[k].p) this.loops[k].p.setTargetAtTime(pan, t, 0.2);
      this.lv('Lmelee', Math.pow(nr, 0.75) * 0.4 * R(0.88, 1.08), 0.35); this.lv('Lfar', clamp((this.far || 0) / 420, 0, 1) ** 0.7 * (0.36 - 0.18 * nr), 0.9);
      this.lv('Lmarch', clamp((this.march || 0) / 170, 0, 1) ** 0.8 * 0.4 * (m === 'snow' ? 0.6 : 1), 0.45); this.lv('Lgallop', clamp((this.cav || 0) / 45, 0, 1) ** 0.8 * 0.55 * (m === 'snow' ? 0.6 : 1), 0.4);
      const howl = m === 'snow' || m === 'mountain' || m === 'mesa'; this.lv('Lwind', (howl ? 0.05 : 0.075) * R(0.8, 1.2), 1.2); this.lv('Lhowl', howl ? (m === 'snow' ? 0.16 : 0.1) * R(0.7, 1.2) : 0, 1.4);
      const bird = { forest: 0.17, field: 0.12, hill: 0.11, river: 0.1, ruins: 0.09, marsh: 0.05, mountain: 0.06 }[m] || 0; this.lv('Lbirds', bird * (1 - nk) * calm, 1.5); this.lv('Lnight', (m === 'snow' ? 0 : m === 'mesa' ? 0.03 : 0.055) * nk * (0.35 + 0.65 * calm), 1.5);
      this.lv('Lfrog', m === 'marsh' ? (0.05 + 0.1 * nk) * calm : 0, 1.5); const wd = this.water ? this.water(pos.x, pos.z) : 1e9; this.lv('Lwater', wd < 90 ? 0.34 * clamp(1 - wd / 90, 0, 1) ** 2 : 0, 0.6); }
    // 近くの戦いの場所から、向きのはっきりした音をまばらに足す
    this.clatT -= dt * clamp(near / 30, 0, 7); if (this.clatT <= 0 && near > 2) { this.clatT = R(0.6, 1.4); const b = this.pickBattle(pos);
      if (b) { const r = Math.random(), k = r < 0.34 ? 'clang' : r < 0.58 ? 'clank' : r < 0.74 ? 'wood' : r < 0.9 ? 'yell' : 'grunt'; this.play(k, b.x + R(-7, 7), 1.4, b.z + R(-7, 7), k === 'yell' || k === 'grunt' ? 0.36 : 0.6, { max: 100 }); } }
    if (p && p.alive && !p.mounted && !p.air && (p.spd || 0) > 0.8) { this.stepAcc += p.spd * dt; if (this.stepAcc > (p.spd > 6 ? 2.1 : 1.45)) { this.stepAcc = 0; this.step(p.spd > 6, p.x, p.z); } } // 自分の足音
  },
  pickBattle(pos) { let tot = 0; const w = this.battle.map(b => { const v = b.n * clamp(1 - Math.hypot(b.x - pos.x, b.z - pos.z) / 150, 0, 1) ** 2; tot += v; return v; }); let r = Math.random() * tot; for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return this.battle[i]; } return null; },
};
