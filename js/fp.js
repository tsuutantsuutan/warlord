// WARLORD — 一人称の腕・武器（作り直し版）。座標はカメラ基準：x 右、y 上、-z 前
// 考え方：武器の「握りの位置 p」と「刃の向き d」をなめらかな曲線でつなぎ、刃筋（刃が進む向き）は曲線から自動で求める。
// 腕は毎フレーム、手首がいちばん楽になる肘の位置を探して解く（肩→肘→手首）。手は柄の上で少し回ったり傾いたりして、手首の無理を減らす。
import * as THREE from 'three';
import { buildBody, buildWeapon, buildShield, buildArrow, WEAPONS } from './models.js';
import { bowLimbs } from './weapons.js';
import { GB, makeCtx } from './models.js';
const V = THREE.Vector3, PI = Math.PI, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, sst = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const ZS = 1.22; // 奥行きの伸ばし（一人称の手元だけ画角を狭くしたのと同じ効果）

// ---------------- 動きの表 ----------------
// 1つの動き = [進み 0〜1, 握りの位置 p, 刃の向き d, 刃が向く側 u（省くと刃の進む向き）]。hit の瞬間（SWINGS の hit）に刃が画面の中央を通る
const mirK = ks => ks.map(([t, p, d, u]) => [t, [-p[0], p[1], p[2]], [-d[0], d[1], d[2]], u && [-u[0], u[1], u[2]]]);
const DOWN = [0, -0.8, -0.6];
const MOVES = {
  longsword: { rear: -0.158, slip: 0.35, idle: [[0.085, -0.2, -0.5], [0.05, 0.66, -0.75], [-0.35, -0.7, -0.6]], block: [[0.02, -0.13, -0.45], [0.94, 0.36, -0.1], [-0.15, 0.6, -0.78]],
    cuts: [
      [[0.15, [0.17, -0.12, -0.42], [0.05, 0.97, -0.2], [0, -0.2, -1]], [0.29, [0.22, 0.0, -0.35], [0.42, 0.62, 0.66], [-0.3, 0.6, -0.72]], [0.38, [0.2, -0.03, -0.46], [0.42, 0.9, -0.05]], [0.44, [0.15, -0.09, -0.54], [-0.12, 0.88, -0.46]], [0.49, [0.08, -0.16, -0.56], [-0.62, 0.42, -0.66]], [0.55, [0.0, -0.2, -0.6], [-0.88, -0.02, -0.48]], [0.64, [-0.05, -0.24, -0.58], [-0.86, -0.22, -0.46]], [0.76, [-0.02, -0.25, -0.55], [-0.72, 0.0, -0.69]]],
      [[0.15, [0.0, -0.13, -0.43], [-0.32, 0.93, -0.18], [0.1, -0.2, -1]], [0.29, [-0.06, -0.01, -0.38], [-0.55, 0.6, 0.58], [0.4, 0.6, -0.7]], [0.38, [-0.05, -0.04, -0.47], [-0.52, 0.85, -0.05]], [0.44, [0.0, -0.1, -0.54], [0.02, 0.88, -0.47]], [0.49, [0.07, -0.17, -0.56], [0.55, 0.42, -0.72]], [0.55, [0.14, -0.2, -0.59], [0.86, 0.0, -0.51]], [0.64, [0.18, -0.24, -0.56], [0.86, -0.18, -0.48]], [0.76, [0.17, -0.25, -0.53], [0.72, 0.05, -0.69]]]] },
  katana: { rear: -0.15, slip: 0.35, idle: [[0.08, -0.2, -0.5], [0.04, 0.6, -0.8], [-0.35, -0.7, -0.6]], block: [[-0.01, -0.12, -0.45], [0.95, 0.3, -0.1], [-0.12, 0.6, -0.79]],
    cuts: [
      [[0.14, [0.1, -0.11, -0.43], [0.02, 0.95, -0.3], [0, -0.3, -0.95]], [0.28, [0.14, 0.05, -0.36], [0.2, 0.6, 0.78], [-0.1, 0.78, -0.62]], [0.37, [0.15, 0.03, -0.46], [0.24, 0.97, 0.0]], [0.43, [0.12, -0.05, -0.56], [-0.12, 0.88, -0.46]], [0.48, [0.07, -0.13, -0.59], [-0.52, 0.42, -0.74]], [0.54, [0.01, -0.19, -0.61], [-0.82, -0.04, -0.57]], [0.63, [-0.04, -0.24, -0.58], [-0.82, -0.26, -0.5]], [0.76, [-0.01, -0.25, -0.55], [-0.66, 0.0, -0.75]]],
      [[0.14, [0.02, -0.12, -0.43], [-0.25, 0.93, -0.25], [0.1, -0.3, -0.93]], [0.28, [-0.03, 0.03, -0.38], [-0.4, 0.6, 0.7], [0.2, 0.75, -0.62]], [0.37, [-0.02, 0.01, -0.48], [-0.4, 0.92, 0.0]], [0.43, [0.02, -0.06, -0.57], [0.05, 0.88, -0.47]], [0.48, [0.07, -0.14, -0.59], [0.5, 0.42, -0.75]], [0.54, [0.13, -0.19, -0.6], [0.82, -0.04, -0.57]], [0.63, [0.18, -0.24, -0.56], [0.82, -0.24, -0.5]], [0.76, [0.16, -0.25, -0.53], [0.66, 0.02, -0.75]]]] },
  arming: { slip: 0.35, idle: [[0.21, -0.26, -0.45], [-0.26, 0.8, -0.54], [-0.1, -0.56, -0.82]], block: [[0.22, -0.3, -0.36], [0.02, 0.9, -0.42], [-0.1, -0.4, -0.9]],
    cuts: [[[0.16, [0.26, -0.12, -0.4], [0.12, 0.95, 0.1], [0, 0.1, -1]], [0.29, [0.29, 0.0, -0.33], [0.45, 0.5, 0.74], [-0.35, 0.6, -0.7]], [0.38, [0.27, -0.03, -0.46], [0.5, 0.86, -0.05]], [0.44, [0.23, -0.09, -0.56], [-0.1, 0.88, -0.46]], [0.49, [0.16, -0.15, -0.59], [-0.62, 0.42, -0.66]], [0.55, [0.09, -0.16, -0.61], [-0.86, 0.06, -0.5]], [0.64, [0.05, -0.18, -0.6], [-0.86, -0.06, -0.5]], [0.76, [0.09, -0.2, -0.56], [-0.7, 0.22, -0.68]]],
      [[0.16, [0.06, -0.15, -0.42], [-0.45, 0.88, -0.1], [0.1, 0, -1]], [0.29, [-0.02, -0.06, -0.38], [-0.72, 0.45, 0.52], [0.6, 0.45, -0.65]], [0.38, [0.0, -0.08, -0.47], [-0.72, 0.69, -0.08]], [0.44, [0.07, -0.12, -0.56], [-0.2, 0.8, -0.56]], [0.49, [0.15, -0.17, -0.58], [0.42, 0.42, -0.8]], [0.55, [0.23, -0.21, -0.52], [0.86, 0.02, -0.5]], [0.64, [0.29, -0.25, -0.44], [0.93, -0.25, -0.28]], [0.76, [0.28, -0.26, -0.43], [0.8, -0.1, -0.6]]]] },
  mace: { slip: 0.6, idle: [[0.22, -0.26, -0.44], [-0.16, 0.9, -0.4], [-0.05, -0.42, -0.9]], block: [[0.24, -0.3, -0.36], [0.05, 0.93, -0.35], [-0.1, -0.35, -0.93]],
    cuts: [[[0.18, [0.27, -0.12, -0.39], [0.08, 0.96, 0.25], [0, 0.25, -0.97]], [0.36, [0.29, 0.02, -0.3], [0.2, 0.4, 0.89], [-0.1, 0.92, -0.35]], [0.48, [0.26, 0.0, -0.47], [0.16, 0.98, 0.0]], [0.54, [0.2, -0.08, -0.58], [-0.12, 0.84, -0.52]], [0.59, [0.13, -0.17, -0.6], [-0.45, 0.38, -0.8]], [0.65, [0.09, -0.17, -0.61], [-0.62, 0.12, -0.77]], [0.74, [0.08, -0.18, -0.6], [-0.66, 0.08, -0.74]], [0.84, [0.12, -0.2, -0.56], [-0.5, 0.35, -0.79]]],
      [[0.18, [0.06, -0.15, -0.4], [-0.35, 0.93, 0.05], [0.1, 0, -1]], [0.36, [-0.03, -0.03, -0.36], [-0.62, 0.45, 0.64], [0.5, 0.6, -0.6]], [0.48, [0.0, -0.05, -0.47], [-0.55, 0.83, 0.0]], [0.54, [0.07, -0.11, -0.57], [-0.12, 0.82, -0.56]], [0.59, [0.15, -0.18, -0.58], [0.35, 0.38, -0.86]], [0.65, [0.22, -0.23, -0.52], [0.72, 0.0, -0.69]], [0.74, [0.27, -0.26, -0.45], [0.82, -0.2, -0.53]], [0.84, [0.26, -0.26, -0.44], [0.62, 0.05, -0.78]]]] },
  dagger: { slip: 0.5, tilt: 0.55, idle: [[0.16, -0.23, -0.43], [-0.3, 0.6, -0.74], [-0.45, -0.6, -0.4]], block: [[0.08, -0.17, -0.42], [-0.72, 0.66, -0.2], [-0.15, -0.3, -0.94]],
    cuts: [[[0.14, [0.23, -0.27, -0.34], [-0.1, 0.3, -0.95], DOWN], [0.28, [0.26, -0.27, -0.25], [-0.12, 0.22, -0.97], DOWN], [0.42, [0.17, -0.22, -0.5], [-0.36, 0.42, -0.83], [-0.5, -0.6, -0.4]], [0.49, [0.11, -0.2, -0.57], [-0.34, 0.46, -0.82], [-0.5, -0.6, -0.4]], [0.6, [0.12, -0.2, -0.55], [-0.36, 0.47, -0.8], [-0.5, -0.6, -0.4]], [0.78, [0.15, -0.23, -0.48], [-0.28, 0.42, -0.86], [-0.3, -0.7, -0.5]]],
      [[0.15, [0.25, -0.17, -0.38], [0.1, 0.8, -0.6], [-0.4, -0.5, -0.75]], [0.29, [0.32, -0.13, -0.34], [0.72, 0.5, -0.45], [-0.6, 0.2, -0.75]], [0.41, [0.2, -0.16, -0.54], [0.4, 0.35, -0.85]], [0.48, [0.04, -0.18, -0.6], [-0.35, 0.16, -0.92]], [0.58, [-0.12, -0.24, -0.5], [-0.86, -0.12, -0.5]], [0.76, [-0.05, -0.27, -0.46], [-0.7, 0.05, -0.7]]]] },
  glaive: { rear: -0.5, slip: 1.2, idle: [[0.14, -0.24, -0.5], [-0.08, 0.5, -0.86], [-0.7, -0.45, -0.5]], block: [[0.22, -0.16, -0.46], [0.97, 0.22, -0.08], [-0.1, 0.55, -0.83]],
    cuts: [ // 右後ろへ大きく引いて右から左へ薙ぐ → 左から右へ返す
      [[0.16, [0.24, -0.2, -0.42], [0.62, 0.42, -0.66], [-0.6, -0.3, -0.7]], [0.35, [0.35, -0.17, -0.28], [0.92, 0.16, 0.36], [-0.36, 0.0, -0.93]], [0.45, [0.27, -0.2, -0.46], [0.86, 0.13, -0.5]], [0.52, [0.1, -0.22, -0.58], [0.14, 0.08, -0.99]], [0.58, [-0.09, -0.23, -0.56], [-0.62, 0.02, -0.78]], [0.67, [-0.24, -0.25, -0.42], [-0.97, -0.05, -0.22]], [0.8, [-0.24, -0.27, -0.4], [-0.95, -0.02, -0.3]]],
      [[0.16, [-0.02, -0.2, -0.47], [-0.4, 0.5, -0.76], [0.6, -0.2, -0.77]], [0.35, [-0.22, -0.18, -0.36], [-0.95, 0.2, 0.22], [0.22, 0.0, -0.97]], [0.45, [-0.15, -0.2, -0.49], [-0.84, 0.15, -0.52]], [0.52, [0.04, -0.22, -0.59], [-0.08, 0.08, -0.99]], [0.58, [0.2, -0.24, -0.54], [0.62, 0.0, -0.78]], [0.67, [0.31, -0.26, -0.4], [0.95, -0.08, -0.28]], [0.8, [0.3, -0.27, -0.39], [0.9, -0.03, -0.42]]]] },
  poleaxe: { rear: -0.46, slip: 1.2, idle: [[0.13, -0.24, -0.5], [-0.12, 0.56, -0.82], [-0.7, -0.45, -0.5]], block: [[0.22, -0.16, -0.46], [0.97, 0.2, -0.08], [-0.1, 0.55, -0.83]],
    cuts: [ // 頭上から叩き割る → 右から斜めに打ち下ろす
      [[0.18, [0.13, -0.12, -0.42], [0.08, 0.95, -0.28], [0, -0.28, -0.95]], [0.37, [0.14, 0.04, -0.36], [0.12, 0.62, 0.77], [0, 0.78, -0.62]], [0.49, [0.1, 0.0, -0.5], [0.06, 0.99, -0.1]], [0.56, [0.05, -0.17, -0.62], [0.0, 0.42, -0.9]], [0.62, [0.04, -0.25, -0.6], [-0.12, 0.03, -0.99]], [0.72, [0.05, -0.3, -0.54], [-0.17, -0.06, -0.98], [-0.35, -0.8, -0.1]], [0.83, [0.07, -0.29, -0.52], [-0.16, 0.08, -0.98], [-0.45, -0.75, -0.2]]],
      [[0.18, [0.2, -0.13, -0.42], [0.35, 0.9, -0.25], [-0.2, -0.2, -0.95]], [0.37, [0.29, 0.0, -0.32], [0.6, 0.45, 0.66], [-0.5, 0.65, -0.57]], [0.49, [0.23, -0.04, -0.48], [0.66, 0.73, -0.2]], [0.56, [0.09, -0.17, -0.61], [0.05, 0.38, -0.92]], [0.62, [-0.05, -0.3, -0.58], [-0.5, -0.2, -0.84]], [0.72, [-0.14, -0.37, -0.47], [-0.72, -0.5, -0.48]], [0.83, [-0.12, -0.36, -0.46], [-0.66, -0.46, -0.59]]]] },
  lance: { slip: 1.4, tilt: 0.8, idle: [[0.24, -0.33, -0.4], [-0.09, 0.09, -0.99], DOWN], block: [[0.26, -0.35, -0.34], [-0.05, 0.16, -0.98], DOWN],
    cuts: [[[0.22, [0.27, -0.33, -0.31], [-0.1, 0.07, -0.99], DOWN], [0.42, [0.17, -0.28, -0.62], [-0.065, 0.035, -1], DOWN], [0.52, [0.18, -0.29, -0.6], [-0.07, 0.055, -1], DOWN], [0.72, [0.21, -0.31, -0.52], [-0.08, 0.075, -0.99], DOWN]]] },
  baton: { slip: 0.6, idle: [[0.2, -0.29, -0.43], [-0.24, 0.72, -0.65], [-0.1, -0.6, -0.8]], cuts: [[[0.2, [0.26, -0.1, -0.36], [0.2, 0.95, 0.1], [0, 0.1, -1]], [0.46, [0.12, -0.14, -0.6], [-0.05, 0.4, -0.92]], [0.62, [0.02, -0.22, -0.55], [-0.35, 0.1, -0.93]], [0.8, [0.1, -0.25, -0.5], [-0.25, 0.4, -0.88]]]] },
};
// 振り抜き：当たった後は勢いのまま画面の外へ腕を抜き、見えないところで持ち直して、下から構えへ戻る
// t0=ここまでの点を残す、dt=抜ける速さ、side=-1 左下へ / 1 右下へ / 0 真下へ、flat=横薙ぎ
const follow = (id, i, t0, side, o = {}) => { const M = MOVES[id], ks = M.cuts[i].filter(k => k[0] <= t0), [ip, id_, iu] = M.idle, h = o.h || 0, q = o.flat ? 1 : 0, t = t0;
  if (o.long) { ks.push([t + 0.05, [h + side * 0.05, -0.33, -0.54], [side * 0.22, -0.2, -0.95]], [t + 0.11, [h + side * 0.1, -0.53, -0.42], [side * 0.28, -0.36, -0.89]], [t + 0.18, [h + side * 0.12, -0.74, -0.32], [side * 0.28, -0.45, -0.85]], [0.84, [ip[0] + 0.02, -0.74, -0.32], [id_[0], -0.3, id_[2]], iu]); M.cuts[i] = ks; return; } // 長柄：寝かせたまま落とす（立てると石突が跳ね上がる）
  ks.push([t + 0.05, [h + side * (q ? 0.14 : 0.06), q ? -0.3 : -0.3, -0.54], q ? [side * 0.72, -0.12, -0.68] : [side * 0.42, -0.42, -0.8]],
    [t + 0.11, [h + side * (q ? 0.3 : 0.12), q ? -0.44 : -0.5, -0.4], q ? [side * 0.96, -0.22, -0.15] : [side * 0.42, -0.86, -0.3]],
    [t + 0.19, [h + side * (q ? 0.32 : 0.13), -0.64, -0.26], q ? [side * 0.9, -0.4, 0.1] : [side * 0.35, -0.93, 0.05]],
    [Math.min(0.84, t + 0.31), [ip[0] + 0.02, -0.66, -0.3], [id_[0], id_[1] * 0.4, id_[2]], iu]); M.cuts[i] = ks; };
follow('longsword', 0, 0.49, -1); follow('longsword', 1, 0.49, 1, { h: 0.1 }); follow('katana', 0, 0.48, -1); follow('katana', 1, 0.48, 1, { h: 0.1 });
follow('arming', 0, 0.49, -1, { h: 0.06 }); follow('arming', 1, 0.49, 1, { h: 0.18 }); follow('mace', 0, 0.59, -1, { h: 0.08 }); follow('mace', 1, 0.59, 1, { h: 0.18 });
follow('dagger', 1, 0.48, -1, { flat: 1 }); follow('glaive', 0, 0.52, -1, { flat: 1, h: 0.04 }); follow('glaive', 1, 0.52, 1, { flat: 1, h: 0.1 });
follow('poleaxe', 0, 0.56, 0, { h: 0.05, long: 1 }); follow('poleaxe', 1, 0.56, -1, { h: 0.05, long: 1 }); follow('baton', 0, 0.46, -1, { h: 0.08 });
MOVES.spear = { ...MOVES.glaive, rear: -0.55 };
MOVES.dual = { twin: true, slip: 0.35, idle: [[0.21, -0.28, -0.44], [-0.3, 0.74, -0.6], [-0.1, -0.6, -0.8]], block: [[0.13, -0.24, -0.44], [-0.66, 0.72, -0.2], [-0.1, -0.35, -0.93]], cuts: [MOVES.arming.cuts[0]] };

// ---------------- なめらかな曲線 ----------------
const A3 = a => new V(a[0], a[1], a[2]);
function basisQ(d, u, q = new THREE.Quaternion()) { const z = A3(d).normalize(), y = A3(u); y.addScaledVector(z, -y.dot(z)).normalize(); const x = new V().crossVectors(y, z); return q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); }
class Track { // 時刻つきの点を、速度が途切れない3次曲線でつなぐ
  constructor(ks) { this.t = ks.map(k => k[0]); const n = ks.length, P = ks.map(k => k[1]), D = ks.map(k => A3(k[2]).normalize().toArray()), tip = i => P[i].map((v, j) => v + D[i][j] * 0.65);
    const Q = ks.map((k, i) => { let u = k[3]; if (!u) { const a = tip(Math.max(0, i - 1)), b = tip(Math.min(n - 1, i + 1)); u = b.map((v, j) => v - a[j]); } return basisQ(D[i], u).toArray(); }); for (let i = 1; i < n; i++) if (Q[i].reduce((s, v, j) => s + v * Q[i - 1][j], 0) < 0) Q[i] = Q[i].map(v => -v);
    this.v = ks.map((_, i) => [...P[i], ...Q[i]]); this.m = this.v.map((v, i) => v.map((x, c) => { if (i === 0 || i === n - 1) return 0; const h0 = this.t[i] - this.t[i - 1], h1 = this.t[i + 1] - this.t[i], s0 = (x - this.v[i - 1][c]) / h0, s1 = (this.v[i + 1][c] - x) / h1; if (s0 * s1 <= 0) return 0; const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0; return (w0 + w1) / (w0 / s0 + w1 / s1); })); }
  at(k, out) { const T = this.t; let i = 0; while (i < T.length - 2 && k > T[i + 1]) i++; const h = T[i + 1] - T[i], t = clamp((k - T[i]) / h, 0, 1), t2 = t * t, t3 = t2 * t, a = 2 * t3 - 3 * t2 + 1, b = (t3 - 2 * t2 + t) * h, c = 3 * t2 - 2 * t3, d = (t3 - t2) * h, f = j => a * this.v[i][j] + b * this.m[i][j] + c * this.v[i + 1][j] + d * this.m[i + 1][j]; out.p.set(f(0), f(1), f(2)); out.q.set(f(3), f(4), f(5), f(6)).normalize(); return out; }
}
const pose = () => ({ p: new V(), q: new THREE.Quaternion() });
const setPose = (o, k) => { o.p.fromArray(k[0]); basisQ(k[1], k[2], o.q); return o; };
const mix = (o, b, t) => { o.p.lerp(b.p, t); o.q.slerp(b.q, t); return o; };
class Spring { constructor(k = 90, c = 13) { this.x = 0; this.v = 0; this.k = k; this.c = c; } step(to, dt) { const n = Math.max(1, Math.ceil(dt / 0.008)), h = Math.min(dt, 0.05) / n; for (let i = 0; i < n; i++) { this.v += ((to - this.x) * this.k - this.v * this.c) * h; this.x += this.v * h; } return this.x; } }

// ---------------- 腕 ----------------
const MIR = new THREE.Matrix4().makeScale(-1, 1, 1), LS = 0.3, LF = 0.28;
const S_ = new V(), W_ = new V(), D_ = new V(), E_ = new V(), a1 = new V(), a2 = new V(), F_ = new V(), bx = new V(), by = new V(), bz = new V(), hx = new V(), hy = new V(), hz = new V(), qd = new THREE.Quaternion();
class Arm {
  constructor(parts, side, mk) { this.s = side; this.mir = side > 0; this.ua = mk(parts.uarm); this.co = mk(parts.couter); this.fa = mk(parts.farm); this.hd = mk(parts.hand); this.sh0 = new V(0.205 * side, -0.27, 0.1); this.phi = null; this.sl = 0; this.tl = 0; this.reach = 1.1; }
  show(v) { for (const m of [this.ua, this.co, this.fa, this.hd]) if (m) m.visible = v; }
  put(m, x, y, z, p, st = 1) { if (!m) return; m.visible = true; m.matrix.makeBasis(x, y, z); if (st !== 1) { const e = m.matrix.elements; e[4] *= st; e[5] *= st; e[6] *= st; } m.matrix.setPosition(p); if (this.mir) m.matrix.multiply(MIR); m.matrixWorldNeedsUpdate = true; }
  bone(m, o, to, back, st) { by.subVectors(o, to).normalize(); bz.copy(back).negate(); bz.addScaledVector(by, -bz.dot(by)); if (bz.lengthSq() < 1e-6) bz.set(0, 0, -1).addScaledVector(by, by.z); bz.normalize(); bx.crossVectors(by, bz); this.put(m, bx, by, bz, o, st); }
  // 手のひら palm、武器の軸 (x,y,z)。slip=柄の上で手が回れる量、tilt=柄を斜めに握れる量
  solve(palm, x, y, z, dt, slip = 0.35, tilt = 0.4, pole = 0) {
    hx.copy(x); hy.copy(y); hz.copy(z); const sd = this.s, k = dt ? 1 - Math.exp(-dt * 16) : 1;
    let best = 0, slipT = 0, tiltT = 0;
    for (let pass = 0; pass < 2; pass++) { // 1回目で肘と握りの角度を決め、2回目で確定
      W_.copy(palm).addScaledVector(hy, -0.075); S_.copy(this.sh0); S_.y += clamp(W_.y + 0.25, 0, 0.45) * 0.3; S_.z -= clamp(-W_.z - 0.42, 0, 0.3) * 0.35;
      D_.subVectors(W_, S_); let L = D_.length(); D_.divideScalar(L); let st = clamp(L / (LS + LF - 0.004), 1, this.reach); const mx = (LS + LF - 0.004) * st; if (L > mx) { S_.addScaledVector(D_, L - mx); L = mx; } L = Math.max(L, 0.16); this.st = st; const ls = LS * st, lf = LF * st;
      const ca = clamp((ls * ls + L * L - lf * lf) / (2 * ls * L), -1, 1), sa = Math.sqrt(1 - ca * ca); a1.set(0, -1, 0).addScaledVector(D_, D_.y); if (a1.lengthSq() < 1e-4) a1.set(sd, 0, 0); a1.normalize(); a2.crossVectors(D_, a1); if (a2.x * sd < 0) a2.negate(); // a1=真下、a2=外側
      const elbow = f => E_.copy(S_).addScaledVector(D_, ls * ca).addScaledVector(a1, ls * sa * Math.cos(f)).addScaledVector(a2, ls * sa * Math.sin(f));
      if (pass === 0) { let bc = 1e9; for (let i = 0; i <= 22; i++) { const f = lerp(-0.5, 1.85, i / 22); elbow(f); F_.subVectors(W_, E_).normalize(); const fx = F_.dot(x), fu = F_.dot(y), fd = F_.dot(z), sl = Math.abs(Math.atan2(fx, Math.max(0.05, fu))), c = Math.max(0, sl - slip) ** 2 * 1.4 + sl * 0.12 + Math.max(0, 0.2 - fu) * 1.2 + Math.max(0, fd - 0.75) ** 2 * 4 + Math.max(0, -0.35 - fd) ** 2 * 3 + (f - (0.55 + pole)) ** 2 * 0.14; if (c < bc) { bc = c; best = f; } }
        this.phi = this.phi === null ? best : lerp(this.phi, best, k); elbow(this.phi); F_.subVectors(W_, E_).normalize(); slipT = clamp(Math.atan2(-F_.dot(x), Math.max(0.12, F_.dot(y))) * 0.85, -slip, slip); this.sl = lerp(this.sl, slipT, k); qd.setFromAxisAngle(z, this.sl); hx.applyQuaternion(qd); hy.applyQuaternion(qd);
        const fd = F_.dot(z), fp = Math.hypot(F_.dot(hx), F_.dot(hy)); tiltT = clamp((Math.atan2(fd, fp) - 0.25) * 0.7, -0.15, tilt); this.tl = lerp(this.tl, tiltT, k); const c = Math.cos(this.tl), s = Math.sin(this.tl); a1.copy(hy).multiplyScalar(c).addScaledVector(hz, s); hz.multiplyScalar(c).addScaledVector(hy, -s); hy.copy(a1); }
      else { elbow(this.phi); this.place(st); } }
    this.put(this.hd, hx, hy, hz, palm); }
  place(st) { // S_→E_→W_ に骨を置く。前腕は手の甲の向きへねじる
    F_.copy(E_).addScaledVector(D_, -a1.subVectors(E_, S_).dot(D_)).sub(S_); if (F_.lengthSq() < 1e-6) F_.set(0, -1, 0); this.bone(this.ua, S_, E_, F_, st); const back = a2.copy(F_).normalize();
    by.subVectors(E_, W_).normalize(); // 前腕の外側(+x)を手の甲へ向ける
    bx.copy(hx); bx.addScaledVector(by, -bx.dot(by)); if (bx.lengthSq() < 1e-4) bx.crossVectors(by, hz); bx.normalize(); if (!this.mir) bx.negate(); if (this.mir) bx.negate(), bx.negate(); bz.crossVectors(bx, by); const tx = bx.clone(), tz = bz.clone(); this.put(this.fa, tx, by.clone(), tz, E_, st);
    this.bone(this.co, E_, W_, back, 1); }
  // 盾用：前腕の位置が決まっている
  fixed(E, W, palm, x, y, z) { S_.copy(this.sh0); D_.subVectors(E, S_); const L = D_.length(); if (L > LS) S_.addScaledVector(D_, 1 - LS / L); else S_.copy(E).addScaledVector(D_.normalize(), -LS); E_.copy(E); W_.copy(W); D_.subVectors(W_, S_).normalize(); hx.copy(x); hy.copy(y); hz.copy(z); this.st = 1; this.place(1); this.put(this.hd, hx, hy, hz, palm); }
}

// ---------------- 本体 ----------------
const _m = new THREE.Matrix4(), X = new V(), Y = new V(), Z = new V(), PP = new V(), q1 = new THREE.Quaternion(), e1 = new THREE.Euler();
export class FirstPerson {
  constructor(camera, MAT, player, team, armor) {
    this.p = player; this.id = player.wpn; this.W = WEAPONS[player.wpn]; this.g = new THREE.Group(); camera.add(this.g); this.camera = camera;
    const parts = buildBody(team, armor, true), mk = g => { if (!g) return null; const m = new THREE.Mesh(g, MAT); m.matrixAutoUpdate = false; this.g.add(m); return m; }; this.mk = mk;
    this.R = new Arm(parts, 1, mk); this.L = new Arm(parts, -1, mk); this.mv = MOVES[this.id] || MOVES.arming; this.cur = pose(); this.curL = pose(); this.from = pose(); this.fromL = pose(); this.raise = 0; this.block = 0; this.sp = 0; this.variant = 0; this.lastEnd = 9; this.on = false; this.k = 0; this.land = 0; this.mdx = this.mdy = 0; this.t = 0;
    this.sx = new Spring(120, 15); this.sy = new Spring(120, 15); this.rx = new Spring(150, 11); this.rk = new Spring(220, 14); this.bk = new Spring(180, 14); this.camR = new Spring(140, 18); this.camP = new Spring(140, 18); this.lastHit = 9; this.lastKick = 0;
    if (this.W.bow) this.initBow(MAT, team);
    else { const M = this.mv, full = ks => new Track([[0, ...M.idle], ...ks, [1, ...M.idle]]); this.idle = setPose(pose(), M.idle); this.blk = M.block && setPose(pose(), M.block); this.tr = M.cuts.map(full); if (M.twin) { const mi = mirK([[0, ...M.idle]])[0].slice(1); this.idleL = setPose(pose(), mi); this.blkL = setPose(pose(), mirK([[0, ...M.block]])[0].slice(1)); this.trL = M.cuts.map(ks => new Track([[0, ...mi], ...mirK(ks), [1, ...mi]])); }
      this.wpn = mk(buildWeapon(this.id, team, true)); if (M.twin) this.wpn2 = mk(buildWeapon(this.id, team, true)); if (player.shieldKind && !M.twin && M.rear === undefined) this.shield = mk(buildShield(team, player.shieldKind, true));
      this.cur.p.copy(this.idle.p); this.cur.q.copy(this.idle.q); if (M.twin) { this.curL.p.copy(this.idleL.p); this.curL.q.copy(this.idleL.q); }
      this.initTrail(); }
    this.g.traverse(o => { o.frustumCulled = false; }); }
  dispose(camera) { camera.remove(this.g); }
  // 刃の軌跡：振っている間だけ、うすい光の帯
  initTrail() { const n = 14, g = new THREE.BufferGeometry(); this.tn = n; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); g.setAttribute('al', new THREE.BufferAttribute(new Float32Array(n * 2), 1)); const ix = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(ix);
    this.trail = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'attribute float al; varying float vA; void main(){ vA = al; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(0.93, 0.96, 1.0, vA); }' })); this.trail.frustumCulled = false; this.trail.renderOrder = 3; this.g.add(this.trail); this.hist = []; const b = new THREE.Box3().setFromBufferAttribute(this.wpn.geometry.attributes.position); this.tipZ = b.max.z; this.baseZ = this.tipZ * (this.mv.rear < -0.3 || this.id === 'mace' ? 0.74 : 0.35); }
  trailStep(P, act) { const T = this.trail; if (!T) return; X.set(0, 0, 1).applyQuaternion(P.q); if (act) this.hist.unshift([P.p.x + X.x * this.baseZ, P.p.y + X.y * this.baseZ, P.p.z + X.z * this.baseZ, P.p.x + X.x * this.tipZ, P.p.y + X.y * this.tipZ, P.p.z + X.z * this.tipZ]); else this.hist.pop(); if (this.hist.length > this.tn) this.hist.length = this.tn; T.visible = this.hist.length > 2; if (!T.visible) return;
    const pa = T.geometry.attributes.position.array, al = T.geometry.attributes.al.array; for (let i = 0; i < this.tn; i++) { const h = this.hist[Math.min(i, this.hist.length - 1)]; for (let j = 0; j < 6; j++) pa[i * 6 + j] = h[j]; const f = Math.max(0, 1 - i / Math.min(this.hist.length - 1, this.tn - 1)); al[i * 2] = 0; al[i * 2 + 1] = 0.2 * f * f; } T.geometry.attributes.position.needsUpdate = T.geometry.attributes.al.needsUpdate = true; }
  hitJolt(a) { this.rk.v += a * 7; } // 当たった手ごたえ
  update(dt, S) { // S: {horse, windT, kick, hitAge, blockAge}
    const p = this.p, on = p.anim > 0, k = on ? 1 - p.anim / p.animDur : 0; this.t += dt; const h = S.horse, amt = clamp(p.spd / 5, 0, 1), sprint = !p.mounted && p.spd > 7 && !on && !p.blocking ? 1 : 0;
    this.raise = Math.min(1, this.raise + dt * 2.6); this.sp = lerp(this.sp, sprint, 1 - Math.exp(-dt * 8)); if (p.air) this.land = 1; else this.land = Math.max(0, this.land - dt * 3.5);
    // 揺れ：歩きは8の字、向きを変えると腕が遅れてついてくる、息
    let bobX = 0, bobY = Math.sin(this.t * 1.5) * 0.0035; const run = clamp((p.spd - 4) / 4, 0, 1); if (p.mounted && h) { const u = (h.cyc || 0) % 1, g = h.gait || 0; bobY += g === 3 ? Math.sin(u * PI * 2 - 0.6) * 0.024 : g ? Math.abs(Math.sin(u * PI * 4)) * (g === 2 ? 0.02 : 0.008) : 0; bobX = g ? Math.sin(u * PI * 2) * 0.006 : 0; } else { bobX = Math.sin(p.phase) * lerp(0.011, 0.02, run) * amt; bobY += -Math.abs(Math.cos(p.phase)) * lerp(0.013, 0.024, run) * amt; }
    const sx = this.sx.step(clamp(-this.mdx * 0.0011, -0.07, 0.07), dt), sy = this.sy.step(clamp(this.mdy * 0.0011, -0.06, 0.06), dt), rr = this.rx.step(clamp(-this.mdx * 0.004, -0.22, 0.22), dt), rk = this.rk.step(0, dt); this.mdx *= Math.exp(-dt * 28); this.mdy *= Math.exp(-dt * 28);
    if (S.blockAge < 0.05 && this.lastHit > 0.1) { this.bk.v += 2.2; } this.lastHit = S.blockAge; const bk = this.bk.step(0, dt); if (S.kick > this.lastKick + 0.2) this.hitJolt(S.kick); this.lastKick = S.kick;
    const up = 1 - sst(this.raise), ld = Math.sin(this.land * PI) * 0.035;
    this.g.position.set(bobX + sx, bobY + sy - up * 0.42 - ld - this.sp * 0.035, bk * 0.05); this.g.rotation.set(-up * 0.7 - this.sp * 0.1 + sy * 0.6, rr * 0.45 + bobX * 0.6, rr * 0.35 + bobX * 0.8 + this.sp * 0.1, 'YXZ'); this.g.scale.z = ZS;
    if (this.bow) return this.updateBow(dt, on, k);
    this.block = lerp(this.block, p.blocking && !on ? 1 : 0, 1 - Math.exp(-dt * 15)); const M = this.mv, left = M.twin && p.swing === 'dualL';
    if (on && (!this.on || k < this.k - 0.2)) { this.variant = this.lastEnd < 0.95 ? (this.variant + 1) % this.tr.length : 0; this.from.p.copy(this.cur.p); this.from.q.copy(this.cur.q); this.fromL.p.copy(this.curL.p); this.fromL.q.copy(this.curL.q); }
    this.lastEnd = on ? 0 : this.lastEnd + dt; this.on = on; this.k = k; const C = this.cur, CL = this.curL, ez = 1 - Math.exp(-dt * 14), join = sst(k / 0.17);
    if (on && !left) { this.tr[this.variant].at(k, C); if (join < 1) { q1.copy(C.q); PP.copy(C.p); C.p.copy(this.from.p).lerp(PP, join); C.q.copy(this.from.q).slerp(q1, join); } } else { this.tmp = this.tmp || pose(); this.tmp.p.copy(this.idle.p); this.tmp.q.copy(this.idle.q); if (this.blk && this.block > 0.01) mix(this.tmp, this.blk, this.block); if (left && on) { this.tmp.p.x += 0.03; this.tmp.p.z += 0.05; } if (this.sp > 0.01) { this.tmp.p.y -= 0.03 * this.sp; q1.setFromAxisAngle(X.set(0, 0, 1), 0.35 * this.sp); this.tmp.q.premultiply(q1); } mix(C, this.tmp, ez); }
    if (M.twin) { if (on && left) { this.trL[0].at(k, CL); if (join < 1) { q1.copy(CL.q); PP.copy(CL.p); CL.p.copy(this.fromL.p).lerp(PP, join); CL.q.copy(this.fromL.q).slerp(q1, join); } } else { const T = this.tmpL = this.tmpL || pose(); T.p.copy(this.idleL.p); T.q.copy(this.idleL.q); if (this.block > 0.01) mix(T, this.blkL, this.block); if (on) { T.p.x -= 0.03; T.p.z += 0.05; } mix(CL, T, ez); } }
    // 体の動き：振りに合わせて視点がわずかに傾く
    const w = on ? Math.sin(clamp((k - 0.12) / 0.6, 0, 1) * PI) : 0, dir = left ? -1 : this.variant ? -1 : 1, wind = on ? clamp(1 - Math.abs(k - 0.28) / 0.16, 0, 1) : 0; this.roll = this.camR.step((on ? (k > 0.4 ? 0.014 : -0.007) * w * dir : 0), dt); this.pit = this.camP.step(on ? (wind * 0.008 - (k > 0.42 ? 0.014 * w : 0)) : 0, dt);
    PP.copy(C.p); PP.z += rk * 0.02; PP.y += rk * 0.012; q1.setFromAxisAngle(X.set(1, 0, 0), rk * 0.05 + this.pit); const Q = this.qq = (this.qq || new THREE.Quaternion()).copy(C.q).premultiply(q1); _m.makeRotationFromQuaternion(Q); _m.extractBasis(X, Y, Z); this.wpn.matrix.copy(_m).setPosition(PP); this.wpn.matrixWorldNeedsUpdate = true; const x = X.clone(), y = Y.clone(), z = Z.clone(), pr = PP.clone();
    this.R.solve(pr, x, y, z, dt, M.slip, M.tilt ?? 0.4); const act = on && k > 0.33 && k < 0.68; this.trailStep(left ? CL : C, act && this.id !== 'lance' && this.id !== 'baton');
    if (M.twin) { _m.makeRotationFromQuaternion(CL.q); _m.extractBasis(X, Y, Z); this.wpn2.matrix.copy(_m).setPosition(CL.p); this.wpn2.matrixWorldNeedsUpdate = true; this.L.solve(CL.p.clone(), X.clone(), Y.clone(), Z.clone(), dt, M.slip, 0.4); }
    else if (M.rear !== undefined) this.L.solve(pr.addScaledVector(z, M.rear), x, y, z, dt, Math.max(0.8, M.slip), 0.4);
    else if (this.shield) this.updateShield(dt, on, k, bk);
    else this.L.show(false); }
  updateShield(dt, on, k, bk) { const b = sst(this.block), back = on ? Math.sin(clamp(k / 0.8, 0, 1) * PI) : 0, kite = this.p.shieldKind === 'kite'; // 前腕を盾の裏の革帯に通す
    PP.set(lerp(-0.33 - back * 0.03, -0.085, b), lerp(-0.35 - back * 0.02, kite ? -0.27 : -0.21, b), lerp(-0.47 + back * 0.05, -0.47 + bk * 0.05, b)); e1.set(lerp(0.12, -0.03 + bk * 0.08, b), PI + lerp(0.62, 0.1, b), lerp(-0.12, 0.0, b), 'YXZ'); _m.makeRotationFromEuler(e1).setPosition(PP); this.shield.visible = true; this.shield.matrix.copy(_m); this.shield.matrixWorldNeedsUpdate = true;
    const E = new V(0.165, 0.085, -0.062).applyMatrix4(_m), W = new V(-0.113, 0.093, -0.062).applyMatrix4(_m), G = new V(-0.186, 0.098, -0.062).applyMatrix4(_m); _m.extractBasis(X, Y, Z); // 拳：指の付け根は前腕の先(-x)、親指は上(+y)
    const hyv = X.clone().negate(), hzv = Y.clone(), hxv = new V().crossVectors(hyv, hzv); this.L.fixed(E, W, G, hxv, hyv, hzv); }
  // ---------------- 弓：縦=+z（上の弭）、前=+y（矢の飛ぶ向き）、握り=原点 ----------------
  initBow(MAT, team) { const gb = new GB(makeCtx(team, null, true)); bowLimbs(gb, true); const g = this.bg = new THREE.Group(); this.g.add(g); const bm = new THREE.Mesh(gb.build(), MAT); g.add(bm); const str = new THREE.MeshStandardMaterial({ color: 0xe8dfc6, roughness: 0.85 }), sg = new THREE.CylinderGeometry(0.0016, 0.0016, 1, 6).translate(0, 0.5, 0); this.s1 = new THREE.Mesh(sg, str); this.s2 = new THREE.Mesh(sg, str); const sv = new THREE.Mesh(new THREE.CylinderGeometry(0.0026, 0.0026, 0.09, 8), new THREE.MeshStandardMaterial({ color: 0x7a1c1c, roughness: 0.9 })); sv.rotation.x = PI / 2; this.serv = sv; g.add(this.s1, this.s2, sv);
    { const pg = new GB(makeCtx(team, null, true)); pg.add(new THREE.CapsuleGeometry(0.0185, 0.05, 6, 14).rotateX(PI / 2), 'leatherD'); const th = new THREE.CapsuleGeometry(0.0115, 0.04, 6, 12).rotateX(PI / 2).rotateY(0.9).translate(0.004, 0.012, 0.046); pg.add(th, 'leatherD'); this.plug = this.mk(pg.build()); } // 弦を引く拳の中身（指を握り込んだ形）
    this.ar = new THREE.Group(); const am = new THREE.Mesh(buildArrow(true), MAT); am.rotation.x = -PI / 2; am.position.y = 0.395; this.ar.add(am); g.add(this.ar); this.bow = { pull: 0, vib: 0, zoom: 72 }; this.L.sh0.set(-0.17, -0.25, -0.02); this.L.reach = 1.22; this.R.reach = 1.15;
    const B = (p, a, up) => setPose(pose(), [p, up, a]); this.bi = B([-0.17, -0.3, -0.55], [0.16, 0.05, -0.98], [-0.62, 0.74, -0.25]); this.ba = B([0.02, -0.125, -0.8], [-0.2, 0.18, -0.96], [-0.3, 0.94, 0.16]); this.bc = pose(); this.bc.p.copy(this.bi.p); this.bc.q.copy(this.bi.q); }
  updateBow(dt, on, k) { const B = this.bow, K0 = 0.22, KF = 0.55, REL = 0.62, p = this.p; let a = 0, pull = 0, hold = 1; // hold=矢をつがえた手（1）／矢筒へ取りに行く（0）
    if (on) { if (k < K0) a = sst(k / K0); else if (k < REL) { a = 1; pull = clamp((k - K0) / (KF - K0), 0, 1); pull = 1 - (1 - pull) ** 1.8; } else { a = 1 - sst((k - 0.76) / 0.22); hold = k > 0.9 ? sst((k - 0.9) / 0.1) : 0; if (B.pull > 0.4) { B.vib = 1; B.rel = 0; } } }
    B.rel = (B.rel ?? 9) + dt; B.pull = pull; B.vib = Math.max(0, B.vib - dt * 4); const fov = 72 - 16 * pull * (p.drawing ? 1 : 0); B.zoom = lerp(B.zoom, fov, 1 - Math.exp(-dt * (fov < B.zoom ? 6 : 11))); const cam = this.camera; if (Math.abs(cam.fov - B.zoom) > 0.01) { cam.fov = B.zoom; cam.updateProjectionMatrix(); }
    const C = this.bc; C.p.copy(this.bi.p).lerp(this.ba.p, a); C.q.copy(this.bi.q).slerp(this.ba.q, a); const tr = pull > 0.85 ? Math.sin(this.t * 31) * 0.0009 : 0; C.p.x += tr; C.p.z -= B.vib * 0.015 * Math.cos((1 - B.vib) * 9); q1.setFromAxisAngle(X.set(1, 0, 0), -B.vib * 0.09 * Math.sin((1 - B.vib) * 7)); C.q.premultiply(q1); this.bg.position.copy(C.p); this.bg.quaternion.copy(C.q); this.bg.updateMatrix(); _m.copy(this.bg.matrix);
    const ny = -0.16 - pull * 0.36 + Math.sin(B.vib * 46) * B.vib * 0.012, n = X.set(0, ny, 0), sm = (m, z0) => { PP.set(0, -0.16, z0); Y.copy(n).sub(PP); const L = Y.length(); m.position.copy(PP); m.quaternion.setFromUnitVectors(Z.set(0, 1, 0), Y.divideScalar(L)); m.scale.set(1, L, 1); }; sm(this.s1, 0.9); sm(this.s2, -0.9); this.serv.position.set(0, ny, 0);
    const show = hold > 0.5 || (on && k < REL) || !on; this.ar.visible = show; this.ar.position.set(-0.016, ny + 0.0, 0.004);
    _m.extractBasis(X, Y, Z); const x = X.clone(), y = Y.clone(), z = Z.clone(); this.L.solve(C.p.clone(), x, y, z, dt, 0.5, 0.35, 0.5);
    const nock = new V(0.0, ny - 0.036, -0.006).applyMatrix4(_m); // 弦を引く手
    if (on && k >= REL) { const f = sst((k - REL) / 0.05), g = sst((k - 0.72) / 0.12) * (1 - hold), out = new V(0.2, -0.24, -0.27), q = new V(0.27, -0.55, -0.12); if (k < 0.9) { nock.copy(B.last || nock).lerp(out, f); nock.lerp(q, g); } else nock.lerpVectors(q, nock, hold); } else B.last = nock.clone();
    this.R.solve(nock, x, y, z, dt, 0.7, 0.35, 0.75); this.plug.visible = true; this.plug.matrix.copy(this.R.hd.matrix); this.plug.matrixWorldNeedsUpdate = true; this.roll = this.pit = 0; }
}
