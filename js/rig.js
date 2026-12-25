// WARLORD — 関節アニメーション（兵士・将・馬）。ゲーム本体・武具画面・確認ページで共通。
// 人体: 原点は足元, +z が前, キャラの右手は -x 側。
// 角度の向き: sh(肩)・hip(股) は負で前へ, el(肘) は負で曲がる, knee(膝) は正で曲がる。
import * as THREE from 'three';
import { HORSE_JOINTS } from './models.js';

export const HIP_Y = 1.03, HEAD_SC = 0.87, TOR_SC = 0.95; // 頭と胴を少し詰めて、すらっとした等身に
const TAU = Math.PI * 2;
const L = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sstep = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const easeOut = t => t <= 0 ? 0 : t >= 1 ? 1 : 1 - (1 - t) * (1 - t) * (1 - t);
const frac = x => x - Math.floor(x);

// ------------------------------------------------------------------
// 構えと攻撃：武器ごとに「握りの位置 p」と「刃の向き d」で決める（単位 m、原点は腰、+z 前、+y 上、右手側は -x）。
// 腕は肩から手までを逆算して解くので、手は必ず柄を握る。両手武器の左手は柄に沿って GRIP_L だけ離れた所。
// ------------------------------------------------------------------
export const SWINGS = { diag: { dur: 0.6, hit: 0.46 }, kata: { dur: 0.5, hit: 0.46 }, sweep: { dur: 0.95, hit: 0.52 }, over: { dur: 0.85, hit: 0.56 }, thrust: { dur: 0.65, hit: 0.5 },
  dual: { dur: 0.34, hit: 0.46, twin: true }, dualL: { dur: 0.34, hit: 0.46, twin: true }, stab: { dur: 0.28, hit: 0.48 }, couch: { dur: 0.6, hit: 0.42 }, draw: { dur: 1.0, hit: 0.62, bow: true } };
// 1つの姿勢 = { p, d, L=左手の位置（柄から離すとき）, dl=左手で握る物の向き, lw=左手が柄を握る割合, b=[ひねり, 前傾, 踏み込み, 沈み, 横傾き] }
const K = (p, d, b, o) => { const l = Math.hypot(...d); return { p, d: d.map(v => v / l), L: [0.27, -0.09, 0.06], dl: [-0.85, 0.05, 0.5], lw: 1, b: b || [0, 0, 0, 0, 0], ...o }; };
const cut = (rows, o) => rows.map(([t, p, d, b]) => [t, K(p, d, b, o)]);
const CUT1 = o => cut([[0.3, [-0.3, 0.56, 0.02], [-0.3, 0.55, -0.78], [-0.55, -0.05, 0, 0.02, -0.05]], [0.41, [-0.26, 0.5, 0.42], [-0.32, 0.78, 0.54], [-0.05, 0.1, 0.14, -0.03, 0]], [0.48, [-0.08, 0.25, 0.6], [0.2, 0.08, 0.97], [0.3, 0.18, 0.22, -0.06, 0.03]], [0.57, [0.1, 0.04, 0.42], [0.74, -0.45, 0.5], [0.5, 0.2, 0.24, -0.08, 0.05]], [0.76, [0.06, 0.05, 0.38], [0.66, -0.3, 0.68], [0.32, 0.13, 0.14, -0.05, 0.02]]], o);
const LANCE_L = [0.08, 0.06, 0.38]; // 手綱を持つ左手
const STANCE = {
  longsword: { lead: 'L', idle: K([-0.13, 0.03, 0.33], [-0.12, 0.72, 0.68]), ready: K([-0.07, 0.15, 0.4], [0.06, 0.56, 0.82], [-0.12, 0.08, 0, 0, 0]), block: K([0.03, 0.36, 0.4], [-0.76, 0.62, 0.12], [-0.1, 0.02, 0, 0, 0]),
    keys: cut([[0.3, [-0.17, 0.6, 0.06], [-0.25, 0.6, -0.76], [-0.5, -0.06, 0, 0.02, -0.05]], [0.41, [-0.12, 0.52, 0.42], [-0.26, 0.82, 0.5], [-0.05, 0.1, 0.14, -0.03, 0]], [0.48, [0.0, 0.24, 0.55], [0.12, 0.08, 0.99], [0.25, 0.2, 0.24, -0.06, 0.03]], [0.57, [0.12, 0.03, 0.4], [0.58, -0.5, 0.64], [0.45, 0.22, 0.26, -0.09, 0.05]], [0.76, [0.09, 0.05, 0.37], [0.5, -0.3, 0.8], [0.28, 0.14, 0.15, -0.05, 0.02]]]) },
  katana: { lead: 'L', idle: K([-0.06, 0.02, 0.35], [0.0, 0.42, 0.9]), ready: K([-0.03, 0.11, 0.42], [0.0, 0.42, 0.91], [-0.08, 0.06, 0, 0, 0]), block: K([0.03, 0.36, 0.4], [-0.78, 0.6, 0.1], [-0.1, 0.02, 0, 0, 0]),
    keys: cut([[0.29, [-0.08, 0.66, 0.12], [-0.12, 0.62, -0.77], [-0.3, -0.07, 0, 0.03, -0.03]], [0.4, [-0.05, 0.57, 0.43], [-0.1, 0.88, 0.46], [0, 0.1, 0.18, -0.02, 0]], [0.47, [0.0, 0.26, 0.56], [0.06, 0.1, 0.99], [0.18, 0.2, 0.3, -0.06, 0.02]], [0.56, [0.08, 0.02, 0.42], [0.36, -0.52, 0.78], [0.34, 0.22, 0.32, -0.1, 0.04]], [0.76, [0.05, 0.05, 0.4], [0.28, -0.2, 0.94], [0.2, 0.14, 0.18, -0.06, 0.02]]]) },
  arming: { lead: 'L', idle: K([-0.3, -0.03, 0.22], [-0.06, 0.6, 0.8], null, { lw: 0 }), ready: K([-0.27, 0.22, 0.31], [0.1, 0.8, 0.6], [-0.18, 0.08, 0, 0, 0], { lw: 0, L: [0.18, 0.2, 0.32] }), block: K([-0.29, 0.26, 0.2], [0.02, 0.92, 0.38], [-0.1, 0.1, 0, 0, 0], { lw: 0 }), keys: CUT1({ lw: 0, L: [0.2, 0.16, 0.24] }) },
  dagger: { lead: 'L', idle: K([-0.29, -0.05, 0.17], [0.02, 0.25, 0.97], null, { lw: 0 }), ready: K([-0.22, 0.17, 0.33], [0.12, 0.3, 0.95], [-0.15, 0.12, 0, 0, 0], { lw: 0, L: [0.14, 0.27, 0.36], dl: [-0.3, 0.9, 0.3] }), block: K([-0.08, 0.32, 0.38], [0.45, 0.88, 0.1], [0, 0.05, 0, 0, 0], { lw: 0, L: [0.16, 0.24, 0.34], dl: [-0.3, 0.9, 0.3] }),
    keys: cut([[0.28, [-0.27, 0.17, 0.06], [0.06, 0.12, 0.99], [-0.45, 0.02, 0, 0, 0]], [0.48, [-0.03, 0.36, 0.64], [0, 0.04, 1], [0.45, 0.24, 0.32, -0.06, 0]], [0.72, [-0.12, 0.28, 0.46], [0.06, 0.15, 0.98], [0.15, 0.14, 0.18, -0.03, 0]]], { lw: 0, L: [0.18, 0.2, 0.24], dl: [-0.3, 0.9, 0.3] }) },
  mace: { lead: 'L', idle: K([-0.31, -0.02, 0.2], [-0.08, 0.62, 0.78], null, { lw: 0 }), ready: K([-0.29, 0.28, 0.24], [0.04, 0.96, 0.28], [-0.2, 0.08, 0, 0, 0], { lw: 0, L: [0.18, 0.2, 0.32] }), block: K([-0.3, 0.26, 0.18], [0.02, 0.95, 0.3], [-0.1, 0.1, 0, 0, 0], { lw: 0 }),
    keys: cut([[0.38, [-0.28, 0.6, -0.02], [-0.1, 0.45, -0.89], [-0.45, -0.1, 0, 0.03, -0.04]], [0.5, [-0.24, 0.56, 0.4], [-0.05, 0.88, 0.46], [-0.05, 0.1, 0.12, -0.03, 0]], [0.58, [-0.14, 0.22, 0.58], [0.05, 0.0, 1], [0.25, 0.24, 0.22, -0.08, 0]], [0.67, [-0.08, 0.05, 0.46], [0.14, -0.55, 0.82], [0.32, 0.26, 0.24, -0.1, 0]], [0.83, [-0.1, 0.07, 0.42], [0.1, -0.25, 0.96], [0.2, 0.15, 0.14, -0.06, 0]]], { lw: 0, L: [0.2, 0.16, 0.22] }) },
  // 長柄：立っている間は右脇に立て、戦うときは右足・右肩を前に出した半身で、左手を腰の横に置く
  glaive: { lead: 'R', idle: K([-0.32, 0.12, 0.2], [0.0, 1, 0.03], null, { lw: 0 }), ready: K([0.08, 0.19, 0.44], [-0.24, 0.26, 0.93], [0.7, 0.07, 0, 0, 0]), block: K([-0.2, 0.38, 0.4], [-0.94, 0.32, 0.06], [0.15, 0, 0, 0, 0]),
    keys: cut([[0.36, [-0.36, 0.3, 0.12], [-0.92, 0.16, -0.36], [-0.75, -0.03, 0, 0.02, -0.06]], [0.46, [-0.22, 0.28, 0.44], [-0.62, 0.08, 0.78], [-0.2, 0.06, 0.14, -0.02, 0]], [0.53, [0.02, 0.26, 0.54], [0.12, 0.02, 0.99], [0.3, 0.12, 0.24, -0.06, 0.04]], [0.63, [0.26, 0.25, 0.38], [0.92, 0.0, 0.38], [0.75, 0.14, 0.26, -0.08, 0.07]], [0.8, [0.2, 0.22, 0.4], [0.62, 0.16, 0.77], [0.72, 0.1, 0.14, -0.04, 0.02]]]) },
  poleaxe: { lead: 'R', idle: K([-0.32, 0.12, 0.2], [0.0, 1, 0.03], null, { lw: 0 }), ready: K([0.06, 0.22, 0.43], [-0.2, 0.42, 0.88], [0.6, 0.07, 0, 0, 0]), block: K([-0.2, 0.38, 0.4], [-0.94, 0.32, 0.06], [0.15, 0, 0, 0, 0]),
    keys: cut([[0.38, [-0.12, 0.68, 0.14], [-0.04, 0.7, -0.71], [0.05, -0.14, 0, 0.04, 0]], [0.49, [-0.06, 0.64, 0.42], [0, 0.96, 0.27], [0.2, 0.06, 0.12, -0.02, 0]], [0.57, [0.02, 0.36, 0.58], [0.0, 0.1, 0.99], [0.35, 0.22, 0.24, -0.07, 0]], [0.67, [0.05, 0.18, 0.5], [0.0, -0.36, 0.93], [0.45, 0.28, 0.27, -0.11, 0]], [0.84, [0.07, 0.17, 0.46], [-0.06, -0.12, 0.99], [0.5, 0.16, 0.15, -0.06, 0]]]) },
  lance: { lead: 'R', idle: K([-0.32, 0.1, 0.18], [0.0, 1, 0.06], null, { lw: 0 }), ready: K([-0.27, 0.13, 0.16], [0.05, 0.06, 1], [0.12, 0.08, 0, 0, 0], { lw: 0, L: LANCE_L }), block: K([-0.29, 0.16, 0.12], [0.05, 0.14, 0.99], null, { lw: 0, L: LANCE_L }),
    keys: cut([[0.22, [-0.28, 0.14, 0.08], [0.05, 0.05, 1], [-0.08, 0.1, 0, 0, 0]], [0.42, [-0.24, 0.17, 0.3], [0.05, 0.01, 1], [0.28, 0.36, 0, 0, 0]], [0.7, [-0.25, 0.15, 0.24], [0.05, 0.03, 1], [0.2, 0.24, 0, 0, 0]]], { lw: 0, L: LANCE_L }) },
  // 弓：p,d は左手と弓の縦（上の弭の向き）、L は弦を引く右手
  bow: { lead: 'L', bow: true, idle: K([0.27, 0.0, 0.24], [-0.28, 0.86, 0.42], null, { lw: 0, L: [-0.27, -0.08, 0.07] }), ready: K([0.15, 0.16, 0.42], [-0.3, 0.94, 0.1], [-0.45, 0.02, 0, 0, 0], { lw: 0, L: [0.03, 0.14, 0.24], dl: [-0.3, 0.94, 0.1] }), block: K([0.15, 0.16, 0.42], [-0.3, 0.94, 0.1], null, { lw: 0 }),
    keys: [[0.24, K([0.08, 0.42, 0.6], [-0.06, 1, 0], [-0.75, 0, 0, 0, 0], { lw: 0, L: [0.04, 0.42, 0.41], dl: [0, 1, 0] })], [0.52, K([0.07, 0.43, 0.63], [-0.04, 1, 0], [-1.05, -0.02, 0, 0, 0], { lw: 0, L: [-0.1, 0.47, 0.03], dl: [0, 1, 0] })], [0.62, K([0.07, 0.43, 0.63], [-0.04, 1, 0], [-1.05, -0.02, 0, 0, 0], { lw: 0, L: [-0.1, 0.47, 0.03], dl: [0, 1, 0] })], [0.67, K([0.08, 0.42, 0.62], [-0.04, 0.98, 0.18], [-1.1, -0.03, 0, 0, 0], { lw: 0, L: [-0.27, 0.45, -0.1], dl: [0, 1, 0] })], [0.86, K([0.14, 0.24, 0.48], [-0.2, 0.96, 0.15], [-0.6, 0, 0, 0, 0], { lw: 0, L: [-0.2, 0.12, 0.16] })]] },
  baton: { lead: 'L', idle: K([-0.29, -0.02, 0.24], [0.1, 0.5, 0.86], null, { lw: 0 }), ready: K([-0.26, 0.2, 0.32], [0.05, 0.7, 0.7], null, { lw: 0 }), keys: CUT1({ lw: 0 }) },
  none: { lead: 'L', idle: K([-0.27, -0.09, 0.06], [0, 0.1, 1], null, { lw: 0 }), ready: K([-0.2, 0.15, 0.3], [0, 0.8, 0.6], null, { lw: 0 }), keys: CUT1({ lw: 0 }) },
};
STANCE.spear = { ...STANCE.glaive, ready: K([0.1, 0.2, 0.42], [-0.2, 0.1, 0.97], [0.8, 0.09, 0, 0, 0]), keys: cut([[0.32, [0.14, 0.2, 0.22], [-0.16, 0.07, 0.98], [0.5, 0.0, -0.08, 0, 0]], [0.5, [0.03, 0.31, 0.68], [-0.06, 0.03, 1], [0.95, 0.22, 0.36, -0.07, 0]], [0.72, [0.06, 0.26, 0.56], [-0.12, 0.06, 0.99], [0.85, 0.14, 0.2, -0.04, 0]]]) };
{ const ml = k => ({ ...k, L: [-k.p[0], k.p[1], k.p[2]], dl: [-k.d[0], k.d[1], k.d[2]], lw: 0 }), rd = K([-0.23, 0.18, 0.34], [0.08, 0.72, 0.7], [0, 0.1, 0, 0, 0]), g = ml(rd);
  const R1 = CUT1({ lw: 0, L: [0.25, 0.2, 0.24], dl: g.dl }), L1 = R1.map(([t, k]) => [t, { ...k, p: [-0.25, 0.2, 0.24], d: rd.d, L: [-k.p[0], k.p[1], k.p[2]], dl: [-k.d[0], k.d[1], k.d[2]], b: [-k.b[0], k.b[1], k.b[2], k.b[3], -k.b[4]] }]);
  const bk = K([-0.05, 0.33, 0.42], [0.62, 0.78, 0.05]); STANCE.dual = { lead: 'L', idle: ml(K([-0.29, 0.0, 0.24], [-0.04, 0.45, 0.9])), ready: g, block: { ...ml(bk), L: [0.05, 0.31, 0.37] }, keys: R1, keysL: L1 }; }
const REINS = [0.08, 0.06, 0.38];
// 盾：肘の位置 E と盾の向き（左向きの角度, 傾き）。前腕を盾の裏の革帯に通す
const SHD = { idle: [0.27, 0.17, 0.07, 0.8, -0.16, -0.06], ready: [0.28, 0.24, 0.2, 0.32, -0.2, 0.0], block: [0.26, 0.34, 0.24, 0.08, -0.06, 0.0] };
export const WEAPON_SWING = { arming: 'diag', longsword: 'diag', glaive: 'sweep', poleaxe: 'over', mace: 'over', lance: 'couch', spear: 'thrust', bow: 'draw', baton: 'diag', dual: 'dual', dagger: 'stab', katana: 'kata' };
const P0 = { lean: 0, twist: 0, side: 0, head: 0, headY: 0, drop: 0, lunge: 0, sway: 0, armR: 0, armL: 0, hipR: 0, hipL: 0, kneeR: 0.05, kneeL: 0.05, abdR: 0.03, abdL: 0.03, amt: 0, run: 0, look: 0, ready: 0, block: 0, fall: 0, fallDir: 1, fallSide: 0, wDrop: false, cape: 0 };
export function newPose() { return { ...P0 }; }

// 歩幅に合わせて足の位相を進める（足が滑らない）。向きを変えるだけでも足踏みする
export function advanceWalk(e, dt) {
  const turn = e._lf === undefined ? 0 : Math.abs(((e.face - e._lf + Math.PI) % TAU + TAU) % TAU - Math.PI) / Math.max(dt, 1e-3);
  e._lf = e.face;
  const v = e.spd + Math.min(turn * 0.35, 1.2), run = clamp((v - 3.2) / 2.5, 0, 1), stride = L(1.45, 2.7, run);
  e.phase += v / stride * TAU * dt;
}
// 馬：速さで歩き・速歩・駆け足を切り替え、歩幅に合わせて周期を進める
export function horseGait(spd) { const s = Math.abs(spd); return s < 0.3 ? 0 : s < 3.4 ? 1 : s < 7.5 ? 2 : 3; }
const STRIDE = [1, 1.7, 2.8, 6.2];
export function advanceHorse(h, dt) { const g = horseGait(h.spd); h.gait = g; h.cyc = (h.cyc || 0) + (g ? Math.abs(h.spd) / STRIDE[g] : 0) * dt; h.t = (h.t || 0) + dt; }

function legCycle(u, duty, A, kSw, kSt) { // 返り値 [股, 膝]
  if (u < duty) { const k = u / duty; return [-A + 2 * A * k, kSt * Math.sin(k * Math.PI)]; }
  const k = (u - duty) / (1 - duty), e = 0.5 - 0.5 * Math.cos(k * Math.PI); return [A - 2 * A * e, kSw * Math.sin(k * Math.PI) + 0.04];
}


// ------------------------------------------------------------------
// 馬
// ------------------------------------------------------------------
// 馬の脚順: 0=右前 1=左前 2=右後 3=左後。オフセットは周期の何割ずれるか
const GAIT = [null,
  { off: [0.75, 0.25, 0.5, 0.0], duty: 0.65, A: 0.3, kf: 0.9, kh: 0.6 },  // 歩き（4拍子）
  { off: [0.5, 0.0, 0.0, 0.5], duty: 0.5, A: 0.42, kf: 1.25, kh: 0.9 },   // 速歩（対角の2拍子）
  { off: [0.62, 0.52, 0.1, 0.0], duty: 0.38, A: 0.62, kf: 1.6, kh: 1.15 }, // 駆け足（ギャロップ）
];
export function poseHorse(h, O) {
  const g = h.gait ?? horseGait(h.spd || 0), G = GAIT[g], u = frac(h.cyc || 0), tt = h.t || 0, dead = h.alive === false;
  O.hb.makeTranslation(h.x, h.y, h.z); RY(O.hb, h.face);
  let neckA = 0;
  if (dead) { const d = h.deadT || 0, b = sstep(d / 0.35), f = sstep((d - 0.2) / 0.7); T(O.hb, 0, -0.35 * b * (1 - f) - 0.88 * f, 0); T(O.hb, 0, 1.3, 0); RZ(O.hb, f * Math.PI / 2 * ((h.id || 0) % 2 ? 1 : -1)); T(O.hb, 0, -1.3, 0); neckA = 0.5 * f + 0.3 * b; }
  else if (g === 0) { T(O.hb, 0, Math.sin(tt * 1.3 + (h.x || 0)) * 0.006, 0); neckA = Math.sin(tt * 0.6 + (h.z || 0)) * 0.12 + 0.05; }
  else if (g === 1) { T(O.hb, 0, Math.abs(Math.sin(u * TAU * 2)) * 0.025, 0); RX(O.hb, Math.sin(u * TAU * 2) * 0.012); neckA = Math.sin(u * TAU * 2 + 0.5) * 0.08; }
  else if (g === 2) { T(O.hb, 0, Math.abs(Math.sin(u * TAU * 2)) * 0.07, 0); neckA = Math.sin(u * TAU * 2) * 0.05 - 0.05; }
  else { T(O.hb, 0, Math.sin(u * TAU - 0.6) * 0.11 + 0.04, 0); RX(O.hb, Math.sin(u * TAU + 1.2) * 0.075); neckA = Math.sin(u * TAU + 2.2) * 0.2 - 0.1; }
  const nj = HORSE_JOINTS.neck; O.hn.copy(O.hb); T(O.hn, nj[0], nj[1], nj[2]); RX(O.hn, neckA);
  for (let i = 0; i < 4; i++) {
    const j = HORSE_JOINTS.legs[i], front = i < 2; let hip = front ? 0 : 0.12, knee = front ? 0 : -0.1;
    if (dead) { const f = sstep((h.deadT || 0) / 0.5); hip = front ? -0.6 * f : 0.5 * f; knee = front ? 1.4 * f : -1.0 * f; }
    else if (G) { const [a, k] = legCycle(frac(u + G.off[i]), G.duty, G.A, front ? G.kf : G.kh, 0.08); hip += a; knee += front ? k : -k * 0.8; }
    else if (!front) { hip += Math.sin(tt * 0.45 + i) * 0.02; }
    const U = O.hl[i], D = O.hl[i + 4];
    U.copy(O.hb); T(U, j[0], j[1], j[2]); RX(U, hip);
    D.copy(U); T(D, 0, -0.57, 0); RX(D, knee);
  }
  h._bob = O.hb.elements[13] - h.y;
}

// ------------------------------------------------------------------
// 姿勢のパラメータ
// ------------------------------------------------------------------
// 両手武器の左手の位置（柄の軸に沿った、右手からの距離。負=石突き側）
export const GRIP_L = { longsword: -0.17, katana: -0.16, glaive: -0.55, poleaxe: -0.48, spear: -0.6, bow: null, arming: null, mace: null, lance: null, baton: null };
const newKey = () => ({ p: [0, 0, 0], d: [0, 0, 1], L: [0, 0, 0], dl: [0, 0, 1], lw: 0, b: [0, 0, 0, 0, 0] });
function mixKey(o, a, b, t) { for (let i = 0; i < 3; i++) { o.p[i] = L(a.p[i], b.p[i], t); o.d[i] = L(a.d[i], b.d[i], t); o.L[i] = L(a.L[i], b.L[i], t); o.dl[i] = L(a.dl[i], b.dl[i], t); } for (let i = 0; i < 5; i++) o.b[i] = L(a.b[i], b.b[i], t); o.lw = L(a.lw, b.lw, t); return o; }
// 攻撃の途中の姿勢：点と点を、速度が途切れない曲線（Catmull-Rom）でつなぐ
const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
function sampleKeys(keys, base, k, o) { const n = keys.length, T0 = i => i < 0 ? 0 : i >= n ? 1 : keys[i][0], Q = i => i < 0 || i >= n ? base : keys[i][1]; let i = 0; while (i < n && k > keys[i][0]) i++; const a = T0(i - 1), b = T0(i), t = clamp((k - a) / Math.max(1e-4, b - a), 0, 1);
  if (i === 0 || i === n) return mixKey(o, Q(i - 1), Q(i), sstep(t)); const A = Q(i - 2), B = Q(i - 1), C = Q(i), D = Q(i + 1); mixKey(o, B, C, t); for (let c = 0; c < 3; c++) { o.p[c] = cr(A.p[c], B.p[c], C.p[c], D.p[c], t); o.d[c] = cr(A.d[c], B.d[c], C.d[c], D.d[c], t); o.L[c] = cr(A.L[c], B.L[c], C.L[c], D.L[c], t); } return o; }
const _base = newKey(), _cur = newKey();
// ===== 鬨の声：武器を天に突き上げて叫ぶ。CHEER.at[軍] = 始まる時刻（windU の時間） =====
export const CHEER = { at: [], dur: 5.4 };
const UP1 = { lw: 0, L: [0.3, 0.1, 0.24] }, CHEER_K = {
  one: K([-0.25, 0.87, 0.12], [0.03, 0.97, 0.22], [-0.12, 0, 0, 0, -0.04], UP1), pole: K([-0.26, 0.82, 0.16], [0.02, 1, 0.05], [-0.12, 0, 0, 0, -0.04], UP1),
  bow: K([0.25, 0.86, 0.14], [-0.12, 0.98, 0.12], [0.1, 0, 0, 0, 0.03], { lw: 0, L: [-0.24, 0.12, 0.3], dl: [0, 1, 0.1] }), dual: K([-0.25, 0.86, 0.12], [0.03, 0.97, 0.22], null, { lw: 0, L: [0.25, 0.86, 0.12], dl: [-0.03, 0.97, 0.22] }) };
const _chk = newKey();
export function cheerAmt(e, t) { // 上げ具合 0〜1（人ごとに少しずつずらす）
  const a = CHEER.at[e.team]; if (a === undefined || e.alive === false) return 0; const h = frac((e.id || 0) * 0.618), u = t - a - h * 0.3, end = CHEER.dur - 0.6 + h * 1.4; if (u <= 0 || u > end + 0.7) return 0;
  return sstep(clamp(u / 0.3, 0, 1)) * (1 - sstep(clamp((u - end) / 0.7, 0, 1)));
}
export const cheerPump = (e, t) => Math.sin((t - (CHEER.at[e.team] || 0)) * 8.4 + frac((e.id || 0) * 0.618) * 1.6); // 声に合わせて上下に突き上げる
export function poseParams(e, P, t = 0) {
  Object.assign(P, P0);
  const st = STANCE[e.wpn] || STANCE.none, seed = (e.id || 0) * 1.37, dead = e.alive === false;
  // 構えの切り替えはなめらかに
  const dt = e._pt === undefined || t === 0 ? 9 : clamp(t - e._pt, 0, 0.25); e._pt = t; const f = 1 - Math.exp(-dt * 11), ch = e.ready || e.anim > 0 ? 0 : cheerAmt(e, t), rT = !(ch > 0.02) && (e.ready || e.blocking || (e.anim > 0)) && !dead ? 1 : 0, bT = e.blocking && !dead && !(ch > 0.02) ? 1 : 0;
  e._rd = L(e._rd ?? rT, rT, f); e._bl = L(e._bl ?? bT, bT, f); const ready = P.ready = e._rd > 0.995 ? 1 : e._rd < 0.005 ? 0 : e._rd, block = P.block = e._bl < 0.005 ? 0 : e._bl;
  P.look = e.look || 0; let amt = 0;
  // ---- 足まわり ----
  if (e.mounted && !dead) { P.hipR = P.hipL = -0.8; P.kneeR = P.kneeL = 0.86; P.abdR = P.abdL = 0.7; }
  else if (!dead) {
    const v = e.spd || 0, run = P.run = clamp((v - 3.2) / 2.5, 0, 1), ph = e.phase || 0, u = frac(ph / TAU); amt = P.amt = clamp(v / 1.4, 0, 1);
    const duty = L(0.6, 0.38, run), A = L(0.42, 0.72, run) * amt, kSw = L(1.0, 1.85, run) * amt, kSt = L(0.12, 0.4, run) * amt;
    const [hr, kr] = legCycle(u, duty, A, kSw, kSt), [hl, kl] = legCycle(frac(u + 0.5), duty, A, kSw, kSt);
    P.hipR = hr; P.kneeR = kr + 0.04; P.hipL = hl; P.kneeL = kl + 0.04;
    P.drop = -(L(0.025, 0.055, run) * Math.cos(ph * 2) + L(0.0, 0.03, run)) * amt;
    P.twist = Math.sin(ph) * 0.12 * amt; P.side = Math.sin(ph) * 0.03 * amt; P.lean = 0.04 * amt + 0.2 * run;
    P.armR = hl; P.armL = hr; P.head = -P.lean * 0.6; P.cape = 0.06 + v * 0.07;
    const idle = 1 - amt; // 立ち止まり：呼吸・重心の左右移動・見回し
    if (idle > 0) { P.lean += Math.sin(t * 1.7 + seed) * 0.012 * idle; P.sway = Math.sin(t * 0.45 + seed) * 0.022 * idle; P.side += Math.sin(t * 0.45 + seed) * 0.02 * idle;
      P.headY = Math.sin(t * 0.31 + seed * 3) * 0.35 * idle * (1 - ready) * (Math.sin(t * 0.13 + seed) > 0.3 ? 1 : 0.2); }
    P.drop -= 0.075 * ready * (1 - amt * 0.6);
  }
  // ---- 手の位置と刃の向き ----
  const q = P.key = mixKey(_base, st.idle, st.ready, ready); if (block > 0 && st.block) mixKey(q, q, st.block, block);
  if (e.mounted && !dead) { q.p[1] += 0.07 * q.lw; q.b[0] *= 0.5; if (q.lw < 0.5 && e.wpn !== 'dual' && !st.bow) { const m = 1 - ready * 0.0; for (let i = 0; i < 3; i++) q.L[i] = L(q.L[i], REINS[i], m); } }
  if (ch > 0 && !dead) { const c = ch * (1 - ready * 0.6), pm = cheerPump(e, t), k = mixKey(_chk, CHEER_K.one, e.wpn === 'dual' ? CHEER_K.dual : st.bow ? CHEER_K.bow : st.lead === 'R' ? CHEER_K.pole : CHEER_K.one, 1); k.p[1] += 0.1 * pm; k.d[0] += (frac((e.id || 0) * 0.37) - 0.5) * 0.3; if (e.wpn === 'dual') { k.L[1] += 0.1 * pm; k.dl[0] = -k.d[0]; } if (e.mounted && e.wpn !== 'dual' && !st.bow) for (let i = 0; i < 3; i++) k.L[i] = REINS[i];
    mixKey(q, q, k, c); P.head -= 0.2 * c; P.lean -= 0.05 * c; P.drop += 0.022 * c * pm; }
  if (e.anim > 0 && !dead) { const sw = SWINGS[e.swing] || SWINGS.diag, k = clamp(1 - e.anim / (e.animDur || sw.dur), 0, 1), ks = e.swing === 'dualL' && st.keysL ? st.keysL : st.keys; P.key = sampleKeys(ks, q, k, _cur); if (e.mounted) { P.key.b[2] = 0; if (!st.bow) P.key.b[0] *= 0.7; } if (e.wpn !== 'dual' && !st.bow && e.mounted && P.key.lw < 0.5) for (let i = 0; i < 3; i++) P.key.L[i] = REINS[i]; }
  if (!dead) { const b = P.key.b; P.twist = P.twist * (1 - 0.5 * ready) + b[0]; P.lean += b[1]; P.lunge += b[2]; P.drop += b[3]; P.side += b[4]; P.head -= b[1] * 0.7; }
  if (dead) P.key = q;
  // ---- 被弾ののけぞり ----
  const hA = e.hitAge ?? 9;
  if (hA < 0.4 && !dead) { const k = (hA < 0.06 ? hA / 0.06 : 1 - sstep((hA - 0.06) / 0.34)) * 0.85, sd = (e.hitSide || 1);
    P.lean -= 0.32 * k; P.head -= 0.35 * k; P.twist += 0.22 * k * sd; P.lunge -= 0.1 * k; P.drop -= 0.03 * k; P.side += 0.06 * k * sd; }
  // ---- 盾で受けた：腕が押し戻され、上半身ごと衝撃を受ける ----
  const bA = e.blockAge ?? 9; P.push = 0;
  if (bA < 0.4 && e.shieldKind && !dead) { const k = P.push = bA < 0.05 ? bA / 0.05 : 1 - sstep((bA - 0.05) / 0.35); P.block = Math.max(P.block, k); P.lean -= 0.16 * k; P.twist += 0.14 * k; P.lunge -= 0.07 * k; P.head -= 0.12 * k; }
  // ---- 騎乗 ----
  if (e.mounted && !dead && e._horse) { const h = e._horse, g = h.gait || 0, u = frac(h.cyc || 0);
    if (g === 1) P.drop += Math.abs(Math.sin(u * TAU * 2)) * 0.02;
    if (g === 2) { P.drop += Math.abs(Math.sin(u * TAU * 2)) * 0.06 - 0.02; P.lean += 0.06; }
    if (g === 3) { P.drop += Math.sin(u * TAU - 0.6) * 0.06 + 0.05; P.lean += 0.3; P.head -= 0.25; P.kneeR = P.kneeL = 1.08; P.hipR = P.hipL = -0.92; }
    P.cape = 0.1 + Math.abs(h.spd || 0) * 0.07;
  }
  // ---- 死：膝から崩れて倒れる（4通り） ----
  if (dead) {
    const v = (e.id || 0) % 4, dt0 = e.deadT || 0, b = sstep(dt0 / 0.32), f = sstep((dt0 - 0.18) / 0.62);
    P.fallDir = v === 0 ? -1 : 1; P.fallSide = v === 2 ? 1 : 0;
    P.kneeR = L(0, 1.25, b) * (1 - f) + 0.15 * f; P.kneeL = L(0, v === 3 ? 1.6 : 1.1, b) * (1 - f) + 0.25 * f;
    P.hipR = L(0, -0.6, b) * (1 - f) + (v === 0 ? 0.05 : -0.15) * f; P.hipL = L(0, -0.4, b) * (1 - f) + 0.1 * f;
    P.drop = -0.32 * b * (1 - f); P.lean = (v === 0 ? -0.35 : 0.4) * b * (1 - f);
    P.head = v === 0 ? 0.3 * f : -0.3 * f; P.headY = (v - 1.5) * 0.4 * f; P.fall = f; P.wDrop = dt0 > 0.12; P.cape = 0.0;
  }
  if (!dead) P.head += e.headP || 0;
  P.cape = (P.cape || 0.05) + Math.sin(t * 2.1 + seed) * 0.03;
}

// ------------------------------------------------------------------
// 出力：パーツごとの行列。sided は [0]=右(鏡), [1]=左
// ------------------------------------------------------------------
export const SIDED = ['pauldron', 'uarm', 'couter', 'farm', 'hand', 'tasset', 'thigh', 'poleyn', 'shin', 'foot', 'skirtF', 'skirtB'];
export const SINGLE = ['torso', 'head', 'cape'];
export function newOut() {
  const M = () => new THREE.Matrix4(), p = {};
  for (const k of SIDED) p[k] = [M(), M()]; for (const k of SINGLE) p[k] = [M()];
  return { p, root: M(), wpn: M(), shd: M(), hb: M(), hn: M(), hl: [M(), M(), M(), M(), M(), M(), M(), M()], hand: [new THREE.Vector3(), new THREE.Vector3()] };
}
const _t = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _w = new THREE.Vector3();
const MIRROR = new THREE.Matrix4().makeScale(-1, 1, 1);
const T = (m, x, y, z) => { _t.makeTranslation(x, y, z); return m.multiply(_t); };
const RX = (m, a) => { if (a) { _t.makeRotationX(a); m.multiply(_t); } return m; };
const RY = (m, a) => { if (a) { _t.makeRotationY(a); m.multiply(_t); } return m; };
const RZ = (m, a) => { if (a) { _t.makeRotationZ(a); m.multiply(_t); } return m; };
const ptOf = (m, x, y, z, v) => v.set(x, y, z).applyMatrix4(m);
const axisOf = (m, i, v) => { const e = m.elements; return v.set(e[i * 4], e[i * 4 + 1], e[i * 4 + 2]).normalize(); };
// 原点 o、-y が dir を向く行列（腕の骨）。ref で回転の向きを決める
function boneTo(m, o, dir, ref) { _y.copy(dir).multiplyScalar(-1).normalize(); _x.crossVectors(_y, ref).normalize(); if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0); _z.crossVectors(_x, _y); m.makeBasis(_x, _y, _z); m.setPosition(o); return m; }

const V = () => new THREE.Vector3(), SH_Y = 0.452 * TOR_SC, SH_X = 0.196, UA = 0.3, FA = 0.28, HP = 0.075, FL_M = new THREE.Matrix4(), TI = new THREE.Matrix4();
const _S = [V(), V()], _E = V(), _W = V(), _D = V(), _pole = V(), _u = V(), _f = V(), _h = V(), _ax = V(), _g = V(), _n = V(), _pR = V(), _pL = V(), _dR = V(), _dL = V(), _xb = V(), _q2 = new THREE.Quaternion(), DOWN = new THREE.Vector3(0, -1, 0);
const dirOf = (m, a, v) => v.set(a[0], a[1], a[2]).transformDirection(m);
const scl = (m, sc) => { if (sc !== 1) m.scale(_s.set(sc, sc, sc)); };
function pauldronTo(O, i, tor, up, sc) { // 肩当て：腕の動きに4割だけついていく
  const m = O.p.pauldron[i]; m.copy(tor); T(m, i ? SH_X : -SH_X, SH_Y, 0); _n.copy(up).transformDirection(TI); _n.x += (i ? 1 : -1) * 0.05; _n.multiplyScalar(0.42); _n.y -= 0.58; _q2.setFromUnitVectors(DOWN, _n.normalize()); _t.makeRotationFromQuaternion(_q2); m.multiply(_t); }
// 腕：肩から手のひら palm（柄の向き ax）までを逆算して、上腕・肘・前腕・手を置く
function armTo(O, i, tor, palm, ax, sc) {
  const p = O.p, S = _g.copy(_S[i]), out = i ? 1 : -1; _h.subVectors(palm, S); _h.addScaledVector(ax, -_h.dot(ax)); if (_h.lengthSq() < 1e-4) _h.set(0, 1, 0); _h.normalize(); let st = 1, Ls = 0, Lf = 0;
  const lift = clamp((palm.y - S.y) / (0.3 * sc) + 0.35, 0, 1); _pole.set(out * L(0.42, 0.95, lift), L(-1, -0.35, lift), L(-0.42, 0.1, lift)).transformDirection(tor);
  for (let k = 0; k < 2; k++) { _W.copy(palm).addScaledVector(_h, -HP * sc); _D.subVectors(_W, S); let d = _D.length(); _D.divideScalar(d || 1); const max = (UA + FA - 0.004) * sc; if (k === 0 && d > max) { const sl = Math.min(d - max, 0.09 * sc); S.addScaledVector(_D, sl); d -= sl; } st = clamp(d / max, 1, 1.12); Ls = UA * sc * st; Lf = FA * sc * st; d = clamp(d, 0.12 * sc, Ls + Lf - 0.002);
    const ca = clamp((Ls * Ls + d * d - Lf * Lf) / (2 * Ls * d), -1, 1), sa = Math.sqrt(1 - ca * ca); _n.copy(_pole).addScaledVector(_D, -_pole.dot(_D)); if (_n.lengthSq() < 1e-5) _n.set(0, -1, 0); _n.normalize(); _E.copy(S).addScaledVector(_D, Ls * ca).addScaledVector(_n, Ls * sa);
    _f.subVectors(_W, _E).normalize(); _h.copy(_f).addScaledVector(ax, -_f.dot(ax)); if (_h.lengthSq() < 0.02) _h.copy(_n).multiplyScalar(-1).addScaledVector(ax, _n.dot(ax)); _h.normalize(); }
  _xb.crossVectors(_h, ax).normalize(); const hm = p.hand[i]; hm.makeBasis(_xb, _h, ax); hm.setPosition(palm); scl(hm, sc);
  _u.subVectors(_E, S).normalize(); _n.multiplyScalar(-1); const ref = _ax.copy(_n); // 肘の内側
  boneTo(p.uarm[i], S, _u, ref); if (sc !== 1 || st > 1) p.uarm[i].scale(_s.set(sc, sc * st, sc));
  // 前腕：手の甲の向きへ6割ねじる
  boneTo(p.farm[i], _E, _f, _n.copy(ref)); { const e = p.farm[i].elements; _w.set(e[0], e[1], e[2]); _xb.multiplyScalar(-1).addScaledVector(_f, _xb.dot(_f)); if (_xb.lengthSq() > 1e-3) { _xb.normalize(); if (_xb.dot(_w) > -0.5) _w.lerp(_xb, 0.6).normalize(); } _y.copy(_f).multiplyScalar(-1); _z.crossVectors(_w, _y).normalize(); _w.crossVectors(_y, _z); p.farm[i].makeBasis(_w, _y, _z); p.farm[i].setPosition(_E); } if (sc !== 1 || st > 1) p.farm[i].scale(_s.set(sc, sc * st, sc));
  _D.addVectors(_u, _f); if (_D.lengthSq() < 0.05) _D.copy(_u); boneTo(p.couter[i], _E, _D, ref); scl(p.couter[i], sc); O.hand[i].copy(_W); pauldronTo(O, i, tor, _u, sc);
}
// 脚：股から足首 _W（向き yaw、足の傾き pit）までを逆算。膝は爪先の方を向く
function legTo(O, i, H, ax, ay, az, yaw, pit, sc) {
  const p = O.p, R = O.root; ptOf(H, i ? 0.1 : -0.1, -0.02, 0, _g); _W.set(ax, ay, az).applyMatrix4(R); _D.subVectors(_W, _g); let d = _D.length(); _D.divideScalar(d); const A = 0.49 * sc, B = 0.47 * sc; if (d > A + B - 0.003) { d = A + B - 0.003; _W.copy(_g).addScaledVector(_D, d); } d = Math.max(d, 0.25);
  const ca = clamp((A * A + d * d - B * B) / (2 * A * d), -1, 1), sa = Math.sqrt(1 - ca * ca); _pole.set(Math.sin(yaw * 0.85), 0, Math.cos(yaw * 0.85)).transformDirection(R); _n.copy(_pole).addScaledVector(_D, -_pole.dot(_D)).normalize(); _E.copy(_g).addScaledVector(_D, A * ca).addScaledVector(_n, A * sa); _u.subVectors(_E, _g).normalize(); _f.subVectors(_W, _E).normalize();
  boneTo(p.thigh[i], _g, _u, _n); boneTo(p.shin[i], _E, _f, _n); _D.addVectors(_u, _f); boneTo(p.poleyn[i], _E, _D, _n); const m = p.foot[i]; m.copy(R); m.setPosition(_W); RY(m, yaw); RX(m, pit); if (sc !== 1) for (const k of ['thigh', 'shin', 'poleyn']) scl(p[k][i], sc);
  TI.copy(H).invert(); _u.transformDirection(TI); return [Math.atan2(-_u.z, -_u.y), Math.atan2(_u.x, -_u.y)]; // 股の角度 [前後, 左右]
}
const FEET = { idle: [[-0.135, -0.05, -0.26], [0.135, 0.05, 0.24]], L: [[-0.17, -0.25, -0.75], [0.14, 0.25, 0.1]], R: [[-0.12, 0.25, -0.08], [0.18, -0.25, 0.8]] }; // [横, 前後, 爪先の開き] 右,左

// 人の姿勢。horse を渡すと騎乗（馬の姿勢も O に入る）。t は時刻（呼吸など）
export function computePose(e, P, O, horse, t = 0) {
  if (horse && e.mounted) { e._horse = horse; poseHorse(horse, O); } else e._horse = null;
  poseParams(e, P, t);
  const sc = e.scale || 1, dead = e.alive === false, p = O.p, st = STANCE[e.wpn] || STANCE.none, ride = !!(horse && e.mounted);
  if (ride) { O.root.copy(O.hb); T(O.root, 0, HORSE_JOINTS.saddleY + 0.03 - HIP_Y, -0.02); }
  else {
    O.root.makeTranslation(e.x, e.y, e.z); RY(O.root, e.face);
    if (dead) { const f = P.fall; T(O.root, 0, f * 0.14, 0); if (P.fallSide) RZ(O.root, f * Math.PI / 2 * 0.95); else RX(O.root, P.fallDir * f * Math.PI / 2 * 0.97); }
  }
  if (sc !== 1) O.root.scale(_s.set(sc, sc, sc));
  // 腰と胴。F = 手の位置を測る枠（ひねりは入れない）
  const H = O._H || (O._H = new THREE.Matrix4()), y0 = HIP_Y + P.drop;
  H.copy(O.root); T(H, P.sway, y0, P.lunge); RY(H, P.twist * 0.42);
  const F = FL_M; F.copy(O.root); T(F, P.sway, y0, P.lunge); RY(F, P.look); RX(F, P.lean * 0.8);
  const tor = p.torso[0]; tor.copy(O.root); T(tor, P.sway, y0, P.lunge); RY(tor, P.twist + P.look * 0.75); RZ(tor, P.side); RX(tor, P.lean);
  p.head[0].copy(tor); T(p.head[0], 0, 0.558 * TOR_SC, 0); RY(p.head[0], clamp(-P.twist * 0.92 + P.look * 0.25, -1.25, 1.25) + P.headY); RX(p.head[0], P.head); p.head[0].scale(_s.set(HEAD_SC, HEAD_SC, HEAD_SC)); // 頭（兜）は身長の約1/7.5に
  p.cape[0].copy(tor); T(p.cape[0], 0, 0.5 * TOR_SC, -0.12); RX(p.cape[0], -clamp(P.cape, 0, 1.1));
  // 脚
  const hip = [P.hipR, P.hipL], kn = [P.kneeR, P.kneeL], ab = [P.abdR, P.abdL], Fa = FEET.idle, Fb = FEET[st.lead];
  for (let i = 0; i < 2; i++) {
    const sx = i ? 0.1 : -0.1, sg = i ? 1 : -1; let hh, ha;
    if (dead || e.mounted) { hh = dead ? 0 : hip[i]; const kk = dead ? 0.05 : kn[i], th = p.thigh[i]; ha = sg * ab[i]; th.copy(H); T(th, sx, -0.02, 0); RZ(th, ha); RX(th, hh);
      p.poleyn[i].copy(th); T(p.poleyn[i], 0, -0.49, 0); RX(p.poleyn[i], kk * 0.5); const s = p.shin[i]; s.copy(th); T(s, 0, -0.49, 0);
      if (!dead) { RX(s, -hh); RZ(s, -sg * (ab[i] - 0.17)); RX(s, hh + kk); } else RX(s, kk); // 騎乗：膝から下はまっすぐ鐙へ
      p.foot[i].copy(s); T(p.foot[i], 0, -0.47, 0); RX(p.foot[i], dead ? 0.35 : -hh - kk - 0.08); }
    else { // 止まっているとき＝構えの足場、動くとき＝歩幅の周期。間はなめらかに混ぜる
      const a = P.amt, r = P.ready, s = hip[i] + kn[i], cz = -0.49 * Math.sin(hip[i]) - 0.47 * Math.sin(s) + P.lunge, cy = y0 - 0.02 - 0.49 * Math.cos(hip[i]) - 0.47 * Math.cos(s), cp = s > 0 ? Math.max(0, s - 0.3) * 0.85 : Math.max(-0.3, s * 0.55);
      const front = (st.lead === 'L') === (i === 1), stand = L(Fa[i][1], Fb[i][1], r) + (front ? Math.max(0, P.lunge) * 1.15 : 0), back = !front ? clamp((P.lunge - 0.12) * 2.2, 0, 0.55) : 0; const pit = L(back, cp, a), x = L(L(Fa[i][0], Fb[i][0], r), sg * L(0.105, 0.085, P.run), a), yaw = L(L(Fa[i][2], Fb[i][2], r), sg * 0.1, a);
      [hh, ha] = legTo(O, i, H, x, Math.max(L(0.073, cy, a), 0.073 + 0.13 * Math.max(0, Math.sin(pit)) + 0.03 * Math.max(0, -Math.sin(pit))), L(stand, cz, a), yaw, pit, sc); }
    const ts = p.tasset[i]; ts.copy(H); T(ts, sx, -0.02, 0); RZ(ts, ha * 0.65); RX(ts, Math.min(0, hh) * 0.92 + Math.max(0, hh) * 0.15);
    const sf = p.skirtF[i]; sf.copy(H); T(sf, sx, -0.02, 0); RZ(sf, ha * 0.4); RX(sf, Math.min(0, hh) * 0.8 + Math.max(0, hh) * 0.2);
    const sb = p.skirtB[i]; sb.copy(H); T(sb, sx, -0.02, 0); RZ(sb, ha * 0.4); RX(sb, Math.max(0, hh) * 0.75 + Math.min(0, hh) * 0.15 + clamp((e.spd || 0) * 0.04, 0, 0.35)); // 後ろの裾は遅れてなびく
  }
  // 腕と武器
  TI.copy(tor).invert(); for (let i = 0; i < 2; i++) ptOf(tor, i ? SH_X : -SH_X, SH_Y, 0, _S[i]);
  const mi = st.bow ? 1 : 0, oi = 1 - mi, Q = P.key;
  if (dead) { for (let i = 0; i < 2; i++) { const sg = i ? 1 : -1, ua = p.uarm[i], f = P.fall; ua.copy(tor); T(ua, sg * SH_X, SH_Y, 0); p.pauldron[i].copy(ua); RZ(ua, sg * (0.25 + 0.75 * f)); RX(ua, -0.3); p.farm[i].copy(ua); T(p.farm[i], 0, -UA, 0); RX(p.farm[i], -0.35); p.couter[i].copy(ua); T(p.couter[i], 0, -UA, 0); RX(p.couter[i], -0.17); p.hand[i].copy(p.farm[i]); T(p.hand[i], 0, -FA - HP, 0); RZ(p.hand[i], Math.PI); ptOf(p.farm[i], 0, -FA, 0, O.hand[i]); }
    ptOf(p.hand[mi], 0, 0, 0, _pR);
    if (P.wDrop) { _q.setFromEuler(_e.set(0, e.face + 1.1 + (e.id || 0) * 0.7, Math.PI / 2, 'YXZ')); O.wpn.compose(_c.set(_pR.x, e.y + 0.04, _pR.z), _q, _s.set(sc, sc, sc)); } else O.wpn.copy(p.hand[mi]);
  } else {
    const sway = 1 - P.amt, sd = (e.id || 0) * 1.37, a = 0.3, sR = mi ? P.armL : P.armR, sL = mi ? P.armR : P.armL, free = (1 - Q.lw) * (e.mounted ? 0 : 1) * (1 - P.ready * 0.7), one = L(0.12, 0.45, 1 - Q.lw) * (e.mounted ? 0 : 1) * (1 - P.ready * 0.6); // 歩くとき手が前後に振れる
    _pR.set(Q.p[0], Q.p[1] + Math.abs(sR) * 0.05 * one + Math.sin(t * 1.7 + sd) * 0.004 * sway, Q.p[2] - sR * a * one).applyMatrix4(F); _dR.set(Q.d[0] + Math.sin(t * 0.8 + sd * 2) * 0.014 * sway, Q.d[1], Q.d[2] + Math.sin(t * 1.1 + sd) * 0.014 * sway).transformDirection(F);
    armTo(O, mi, tor, _pR, _dR, sc); O.wpn.copy(p.hand[mi]);
    if (e.shieldKind && e.shieldKind !== 'pavise') { // 盾：肘の位置と盾の向きから、前腕と拳を革帯へ通す
      const r = P.ready, b = P.block, g = k => L(L(SHD.idle[k], SHD.ready[k], r), SHD.block[k], b), M = O.shd; M.copy(F); if (sc !== 1) M.scale(_s.set(1 / sc, 1 / sc, 1 / sc)); RY(M, g(3)); RX(M, g(4)); RZ(M, g(5)); _E.set(g(0), g(1) + 0.02 * Math.sin((e.phase || 0) * 2) * P.amt, g(2) - 0.07 * P.push).applyMatrix4(F); const S = _S[1]; _u.subVectors(_E, S).normalize(); _E.copy(S).addScaledVector(_u, UA * sc);
      M.setPosition(0, 0, 0); _w.set(0.165, 0.085, -0.118).multiplyScalar(sc).applyMatrix4(M); M.setPosition(_c.copy(_E).sub(_w)); scl(M, sc); ptOf(M, -0.113, 0.093, -0.118, _W); ptOf(M, -0.186, 0.098, -0.118, _g); axisOf(M, 0, _x); axisOf(M, 1, _y); axisOf(M, 2, _z); _dL.copy(_z); _f.subVectors(_W, _E).normalize();
      _h.copy(_x).multiplyScalar(-1); _xb.crossVectors(_h, _y); p.hand[1].makeBasis(_xb, _h, _y); p.hand[1].setPosition(_g); scl(p.hand[1], sc); O.hand[1].copy(_W);
      boneTo(p.farm[1], _E, _f, _dL); scl(p.farm[1], sc); boneTo(p.couter[1], _E, _f, _dL); scl(p.couter[1], sc); _n.copy(_f); boneTo(p.uarm[1], S, _u, _n); scl(p.uarm[1], sc); pauldronTo(O, 1, tor, _u, sc);
    } else {
      const gl = GRIP_L[e.wpn] || 0; _pL.set(Q.L[0], Q.L[1] + Math.abs(sL) * 0.06 * free + 0.12 * P.run * free, Q.L[2] - sL * (a + 0.12) * free + 0.05 * P.run * free); _dL.set(Q.dl[0], Q.dl[1], Q.dl[2]);
      if (e.shieldKind === 'pavise') { // 大楯：体の前に立て、裏の取っ手を左手で支える
        const bob = Math.sin((e.phase || 0) * 2) * 0.02 * Math.min(1, (e.spd || 0) / 3), M = O.shd; M.copy(O.root); T(M, 0.13, 0.78 + bob, 0.52); RY(M, 0.1); RX(M, -0.05); ptOf(M, 0.02, 0.32, -0.07, _pL); _dL.set(0, 1, 0).transformDirection(F); }
      else { _pL.applyMatrix4(F); _dL.transformDirection(F); }
      if (Q.lw > 0.001 && gl) { _c.copy(_pR).addScaledVector(_dR, gl * sc); _pL.lerp(_c, sstep(Q.lw)); _dL.lerp(_dR, sstep(Q.lw)).normalize(); }
      armTo(O, oi, tor, _pL, _dL, sc);
      if (e.wpn === 'dual') O.shd.copy(p.hand[1]);
    }
  }
  if (dead && P.fall > 0.6) { _q.setFromEuler(_e.set(-Math.PI / 2, e.face, 0, 'YXZ')); O.shd.compose(_c.set(O.hand[1].x, e.y + 0.05, O.hand[1].z), _q, _s.set(sc, sc, sc)); } else if (dead) O.shd.copy(p.hand[1]);
  // 右側のパーツは左用の形を鏡に映す
  for (const k of SIDED) p[k][0].multiply(MIRROR);
  p.torso[0].scale(_s.set(1, TOR_SC, 1));
  return O;
}

// 将・プレイヤー用：個別メッシュで描く（細かい形状）
export class Rig {
  constructor(scene, mat, parts, partsLo) {
    this.scene = scene; this.O = newOut(); this.P = newPose(); this.parts = parts; this.partsLo = partsLo; this.lod = false;
    const mk = geo => { if (!geo) return null; const m = new THREE.Mesh(geo, mat); m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; };
    this.meshes = {}; for (const k of SIDED) this.meshes[k] = [mk(parts[k]), mk(parts[k])]; for (const k of SINGLE) this.meshes[k] = [mk(parts[k])];
    this.meshes.wpn = mk(parts.weapon); this.meshes.shd = mk(parts.shield);
    this.meshes.hb = mk(parts.horse && parts.horse.body); this.meshes.hn = mk(parts.horse && parts.horse.neck);
    this.meshes.hl = parts.horse ? [0, 1, 2, 3, 4, 5, 6, 7].map(i => mk([parts.horse.leg, parts.horse.leg, parts.horse.legH, parts.horse.legH, parts.horse.legL, parts.horse.legL, parts.horse.legHL, parts.horse.legHL][i])) : [];
  }
  setLod(lo) { if (!this.partsLo || lo === this.lod) return; this.lod = lo; const q = lo ? this.partsLo : this.parts, M = this.meshes, g = (m, x) => { if (m && x) m.geometry = x; };
    for (const k of [...SIDED, ...SINGLE]) for (const m of M[k]) g(m, q[k]); g(M.wpn, q.weapon); g(M.shd, q.shield); if (q.horse) { g(M.hb, q.horse.body); g(M.hn, q.horse.neck); M.hl.forEach((m, i) => g(m, q.horse[['leg', 'leg', 'legH', 'legH', 'legL', 'legL', 'legHL', 'legHL'][i]])); } }
  set(m, mat, vis = true) { if (!m) return; m.visible = vis; if (vis) { m.matrix.copy(mat); m.matrixWorld.copy(mat); } }
  update(e, horse, opts = {}) {
    const O = this.O, M = this.meshes; computePose(e, this.P, O, horse, opts.t || 0);
    const body = !opts.hideBody;
    for (const k of SIDED) for (let i = 0; i < 2; i++) this.set(M[k][i], O.p[k][i], body);
    for (const k of SINGLE) this.set(M[k][0], O.p[k][0], body);
    this.set(M.wpn, O.wpn, body); this.set(M.shd, O.shd, body);
    if (horse) { if (!e.mounted) poseHorse(horse, O); this.set(M.hb, O.hb); this.set(M.hn, O.hn); for (let i = 0; i < 8; i++) this.set(M.hl[i], O.hl[i]); }
  }
  setVisible(v) { for (const m of Object.values(this.meshes).flat()) if (m) m.visible = v; }
  dispose() { for (const m of Object.values(this.meshes).flat()) if (m) this.scene.remove(m); }
}
