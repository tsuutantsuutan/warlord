// WARLORD — 武器と盾の形。原点=右手の握り、+z=切っ先、+y=刃（拳の指関節の側）、x=厚み
// お手本（ref/SOURCES.md）：ポールアックス MET 14.25.340／メイス IMG_3823／双剣 カッツバルゲル／ロングソード 15世紀 XVIIIa 型／片手剣 XII 型＋円盤柄頭
//   刀 打刀（鎬造・互の目の刃文・菱巻）／短剣 ロンデル・ダガー／長弓 メアリー・ローズ号／大楯 MET 25.3988
import * as THREE from 'three';
import { GB, makeCtx, X, sweep, gridGeo, sph, box, tor, cyl, cone, lathe, tube, ext } from './models.js';
const PI = Math.PI, TAU = PI * 2, lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => v < a ? a : v > b ? b : v, sst = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const UZVNY = new THREE.Matrix4().set(0, 0, 1, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1);
const LEN_Z = new THREE.Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);
function addAlongZ(gb, geo, z, mat) { gb.add(X(geo, [0, 0, z], [PI / 2, 0, 0]), mat); }
// 軸 z に沿った回転体・楕円柱：[z, rx, ry, n]
const zs = (secs, seg, o = {}) => sweep(secs.map(q => ({ p: [0, q[4] || 0, q[0]], a: q[1], b: q[2] ?? q[1], n: q[3] || 2, off: o.off && (th => o.off(th, q[0])) })), seg, { axis: [0, 0, 1], ...o });
const dense = (z0, z1, n, r) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, z = lerp(z0, z1, t), q = r(t); return [z, ...(Array.isArray(q) ? q : [q])]; });
// ---- 刃：断面の点の並び prof(t)→[[x,y],...]（+刃→-刃）を長さ方向につなぐ。groups=[開始, 終了, 材質]（組の中はなめらか、組の境は稜線）
function blade(gb, z0, L, n, prof, groups, o = {}) {
  const T = Array.from({ length: n + 1 }, (_, i) => o.tk ? (i / n < 0.62 ? i / n / 0.62 * o.tk : o.tk + (1 - o.tk) * (i / n - 0.62) / 0.38) : i / n), P = T.map(prof);
  for (const sx of [1, -1]) for (const [a, b, mat] of groups) { const g = gridGeo(n, b - a, (u, v) => { const i = Math.round(u * n), q = P[i][a + Math.round(v * (b - a))]; return [q[0] * sx, q[1], z0 + T[i] * L + (q[2] || 0)]; }); if (sx < 0) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k]; ix[k] = ix[k + 1]; ix[k + 1] = t; } g.computeVertexNormals(); } gb.add(g, mat); }
}
// 両刃：樋(fuller)つき。w,th=幅と厚み(tの関数)、fe=樋の終わり、fw=樋の半幅
function doubleEdge(gb, d, z0, L, w, th, o = {}) {
  const fe = o.fe || 0, fw0 = o.fw || 0.007, dep = o.dep ?? 0.72;
  if (!d) return blade(gb, z0, L, 6, t => { const W = w(t) / 2, H = th(t) / 2; return [[0, W], [H, 0], [0, -W]]; }, [[0, 1, 'blade'], [1, 2, 'blade']], { tk: o.tk });
  blade(gb, z0, L, 34, t => { const W = w(t) / 2, H = th(t) / 2, eb = Math.min(0.0045, W * 0.3), fw = Math.min(fw0, W * 0.5), f = fe ? 1 - sst((t - fe + 0.1) / 0.1) : 0, dia = y => H * (1 - 0.86 * Math.abs(y) / Math.max(W, 1e-5));
    const e = dia(W - eb), side = lerp(dia(fw), H * 0.96, f), c = [1, 0.7, 0.35, 0].map(k => lerp(dia(fw * k), H * (1 - dep * (1 - k * k * k)) * (k === 1 ? 0.96 : 1), f));
    const half = [[0, W], [e, W - eb], [side, fw], [c[1], fw * 0.7], [c[2], fw * 0.35]]; return [...half, [c[3], 0], ...half.slice().reverse().map(([x, y]) => [x, -y])]; },
    [[0, 1, 'bladeE'], [1, 2, 'blade'], [2, fe ? 8 : 5, 'blade'], ...(fe ? [] : [[5, 8, 'blade']]), [8, 9, 'blade'], [9, 10, 'bladeE']], { tk: o.tk });
}
const taper = (w0, w1, tk, pow = 0.62) => t => t < tk ? lerp(w0, w1, t / tk) : w1 * Math.pow(Math.max(0, 1 - (t - tk) / (1 - tk)), pow) + 1e-5;
// 巻き革・巻き紐の柄
function wrapGrip(gb, d, z0, z1, r, mat = 'leather', pitch = 0.0065, amp = 0.045) { const n = d ? Math.round(Math.abs(z1 - z0) / pitch * 5) : 3; gb.add(zs(dense(z0, z1, n, r), d ? 18 : 7, d ? { off: (th, z) => amp * Math.pow(Math.abs(Math.cos(z / pitch * PI + th / 2)), 0.6) - amp } : {}), mat); }
function rondel(gb, d, z, r, t, mat = 'brass', edge = 'steelD') { const s = d ? 36 : 9; gb.add(zs([[z - t, r * 0.55], [z - t * 0.7, r * 0.62], [z - t * 0.62, r * 0.9], [z - t * 0.3, r], [z + t * 0.3, r], [z + t * 0.62, r * 0.9], [z + t * 0.7, r * 0.62], [z + t, r * 0.55]], s, { flat: false }), mat); if (d) { for (const q of [-1, 1]) for (let k = 0; k < 14; k++) { const a = k / 14 * TAU; gb.add(X(sph(r * 0.062, 6, 4), [Math.cos(a) * r * 0.76, Math.sin(a) * r * 0.76, z + q * t * 0.66]), edge); } } }

// 偃月矛の輪郭（いただいた参考画像から拾った点）
// 偃月矛の刃の輪郭 (u=柄の先へ, v=刃側がマイナス, m)。参考画像の写真から点を拾ってなめらかにつないだもの
const OKI_BODY = [0.101,-0.076,-0.004,-0.059,0.026,0.050,0.036,0.051,0.045,0.051,0.054,0.051,0.063,0.052,0.074,0.053,0.087,0.056,0.102,0.060,0.119,0.066,0.137,0.072,0.156,0.079,0.175,0.086,0.193,0.093,0.211,0.099,0.229,0.106,0.247,0.112,0.265,0.118,0.283,0.125,0.301,0.131,0.322,0.116,0.342,0.100,0.363,0.085,0.382,0.075,0.400,0.069,0.418,0.067,0.435,0.068,0.451,0.070,0.466,0.074,0.480,0.081,0.493,0.089,0.504,0.098,0.514,0.109,0.522,0.121,0.529,0.133,0.535,0.145,0.541,0.155,0.545,0.165,0.550,0.174,0.554,0.184,0.566,0.178,0.578,0.171,0.590,0.164,0.603,0.159,0.618,0.155,0.635,0.153,0.654,0.151,0.673,0.151,0.693,0.153,0.712,0.157,0.731,0.163,0.749,0.172,0.768,0.182,0.785,0.194,0.802,0.207,0.817,0.222,0.832,0.238,0.846,0.256,0.859,0.275,0.871,0.295,0.882,0.315,0.892,0.337,0.901,0.359,0.911,0.382,0.920,0.404,0.909,0.388,0.901,0.372,0.892,0.354,0.883,0.331,0.872,0.303,0.861,0.270,0.848,0.237,0.834,0.206,0.818,0.175,0.800,0.145,0.781,0.116,0.762,0.089,0.742,0.066,0.722,0.045,0.702,0.028,0.680,0.012,0.655,-0.001,0.628,-0.013,0.598,-0.023,0.566,-0.032,0.532,-0.040,0.495,-0.045,0.456,-0.050,0.417,-0.054,0.378,-0.056,0.337,-0.057,0.297,-0.058,0.262,-0.058,0.235,-0.059,0.215,-0.059,0.198,-0.059,0.180,-0.059];
const OKI_BAND = [0.186,-0.127,0.204,-0.125,0.221,-0.124,0.241,-0.122,0.266,-0.120,0.300,-0.118,0.340,-0.116,0.383,-0.113,0.424,-0.109,0.464,-0.103,0.504,-0.097,0.543,-0.089,0.580,-0.079,0.614,-0.067,0.646,-0.054,0.676,-0.039,0.704,-0.022,0.729,-0.002,0.751,0.020,0.771,0.044,0.790,0.070,0.809,0.099,0.827,0.131,0.843,0.163,0.858,0.196,0.870,0.230,0.881,0.265,0.890,0.298,0.898,0.327,0.905,0.350,0.910,0.369,0.915,0.386,0.920,0.404,0.909,0.388,0.901,0.372,0.892,0.354,0.883,0.331,0.872,0.303,0.861,0.270,0.848,0.237,0.834,0.206,0.818,0.175,0.800,0.145,0.781,0.116,0.762,0.089,0.742,0.066,0.722,0.045,0.702,0.028,0.680,0.012,0.655,-0.001,0.628,-0.013,0.598,-0.023,0.566,-0.032,0.532,-0.040,0.495,-0.045,0.456,-0.050,0.417,-0.054,0.378,-0.056,0.337,-0.057,0.297,-0.058,0.262,-0.058,0.235,-0.059,0.215,-0.059,0.198,-0.059,0.180,-0.059];
const WPN = {
  longsword(gb, d) { // 15世紀・XVIIIa 型：先へ細くなる菱形断面、短い樋、香水瓶形の柄頭、腰のある二段の革巻き
    doubleEdge(gb, d, 0.098, 0.985, taper(0.052, 0.021, 0.9, 0.8), t => lerp(0.0078, 0.0044, t), { fe: 0.36, fw: 0.0055, dep: 0.6, tk: 0.9 });
    const sg = d ? 16 : 6;
    gb.add(sweep([[-0.138, 0.0095, 0.009, 0.004], [-0.13, 0.0085, 0.0085, 0.0035], [-0.115, 0.0058, 0.006, 0.0015], [-0.05, 0.0068, 0.0078, 0], [-0.02, 0.0105, 0.0105, 0], [0.02, 0.0105, 0.0105, 0], [0.05, 0.0068, 0.0078, 0], [0.115, 0.0058, 0.006, 0.0015], [0.13, 0.0085, 0.0085, 0.0035], [0.138, 0.0095, 0.009, 0.004]].map(([y, a, b, z]) => ({ p: [0, y, 0.088 + z], a, b, n: 4 })), d ? 16 : 5, { sub: d ? 3 : 1 }), 'steel'); // 十字鍔：中央が太く、先は細くなって平たく開く
    gb.add(zs([[0.099, 0.0085, 0.021, 3], [0.112, 0.0078, 0.02, 3], [0.128, 0.0058, 0.011, 3]], sg), 'leatherD'); // 鍔元の革（チャッペ）
    wrapGrip(gb, d, 0.078, -0.055, t => [lerp(0.0125, 0.0142, Math.sin(t * PI)), lerp(0.0152, 0.0168, Math.sin(t * PI))], 'leather');
    gb.add(zs([[-0.054, 0.0145, 0.017], [-0.058, 0.0168, 0.0192], [-0.066, 0.0168, 0.0192], [-0.07, 0.0145, 0.017]], sg), 'steel'); // 中ほどの輪
    wrapGrip(gb, d, -0.07, -0.192, t => [lerp(0.0135, 0.0098, t), lerp(0.0162, 0.0118, t)], 'leather');
    gb.add(zs([[-0.19, 0.0105, 0.0122], [-0.196, 0.0135, 0.0155], [-0.2, 0.0118, 0.0135], [-0.214, 0.0165, 0.0185], [-0.236, 0.0215, 0.0245], [-0.25, 0.0215, 0.0245], [-0.259, 0.0165, 0.019], [-0.263, 0.0085, 0.009], [-0.268, 0.0075, 0.0075], [-0.271, 0.004, 0.004]], 8, { flat: true }), 'steel'); // 八角の香水瓶形
  },
  arming(gb, d) { // 騎士の片手剣 XII 型：幅広で長い樋、わずかに反った鍔、真鍮の十字を象嵌した円盤柄頭
    doubleEdge(gb, d, 0.085, 0.79, taper(0.055, 0.031, 0.86, 0.66), t => lerp(0.0066, 0.0038, t), { fe: 0.72, fw: 0.0085, tk: 0.86 });
    gb.add(sweep([[-0.102, 0.0072, 0.0105, 0.016], [-0.095, 0.0066, 0.0095, 0.013], [-0.07, 0.0056, 0.0072, 0.006], [-0.025, 0.0085, 0.009, 0], [0.025, 0.0085, 0.009, 0], [0.07, 0.0056, 0.0072, 0.006], [0.095, 0.0066, 0.0095, 0.013], [0.102, 0.0072, 0.0105, 0.016]].map(([y, a, b, z]) => ({ p: [0, y, 0.075 + z], a, b, n: 4 })), d ? 14 : 5, { sub: d ? 4 : 1 }), 'steel');
    wrapGrip(gb, d, 0.067, -0.064, t => [lerp(0.0122, 0.0105, t) + 0.0012 * Math.sin(t * PI), lerp(0.0152, 0.0128, t) + 0.0016 * Math.sin(t * PI)], 'leather');
    if (d) for (const z of [0.062, 0.0, -0.06]) gb.add(zs([[z - 0.003, 0.0122, 0.0152], [z, 0.0142, 0.0172], [z + 0.003, 0.0122, 0.0152]], 16), 'leatherD');
    const L = lathe([[0.0001, -0.0135], [0.0135, -0.0135], [0.0165, -0.0105], [0.026, -0.0085], [0.0292, -0.005], [0.0292, 0.005], [0.026, 0.0085], [0.0165, 0.0105], [0.0135, 0.0135], [0.0001, 0.0135]], d ? 32 : 10); X(L, [0, 0, -0.092], [0, 0, PI / 2]); gb.add(L, 'steel');
    if (d) for (const sx of [1, -1]) { gb.add(X(cyl(0.0105, 0.0105, 0.001, 24), [sx * 0.0138, 0, -0.092], [0, 0, PI / 2]), 'brass'); gb.add(X(box(0.0012, 0.0036, 0.017), [sx * 0.0146, 0, -0.092]), 'steelD'); gb.add(X(box(0.0012, 0.017, 0.0036), [sx * 0.0146, 0, -0.092]), 'steelD'); }
    gb.add(zs([[-0.12, 0.005], [-0.124, 0.0052], [-0.1265, 0.003]], d ? 10 : 5), 'steelD');
  },
  dual(gb, d) { // カッツバルゲル：幅広い身に三本の樋、ねじった8の字の鍔、扇形に開く真鍮の柄頭
    const w = taper(0.047, 0.041, 0.88, 0.5), th = t => lerp(0.0062, 0.0036, t);
    if (d) blade(gb, 0.082, 0.66, 36, t => { const W = w(t) / 2, H = th(t) / 2, f = 1 - sst((t - 0.42) / 0.05), k = W / 0.0235, g = i => H * (0.96 - 0.62 * f * (Math.abs(i) < 1 ? 1 : 0)), eb = Math.min(0.0045, W * 0.3);
      const ys = [0.0128, 0.0105, 0.0083, 0.0060, 0.0035, 0.0012]; const xs = [H * 0.96, lerp(H * 0.96, H * 0.42, f), lerp(H * 0.96, H * 0.42, f), H * 0.98, lerp(H, H * 0.36, f), lerp(H, H * 0.3, f)];
      const half = [[0, W], [H * 0.42, W - eb], ...ys.map((y, i) => [xs[i], y * k])]; return [...half, ...half.slice().reverse().map(([x, y]) => [x, -y])]; }, [[0, 1, 'bladeE'], [1, 2, 'blade'], [2, 13, 'blade'], [13, 14, 'blade'], [14, 15, 'bladeE']], { tk: 0.88 });
    else doubleEdge(gb, d, 0.082, 0.66, w, th, { tk: 0.88 });
    const loop = [[0.0, 0.0], [-0.006, 0.03], [-0.004, 0.062], [0.012, 0.088], [0.034, 0.088], [0.047, 0.066], [0.046, 0.04], [0.034, 0.022]]; // 8の字の片側（もう片側は半回転）
    for (const s of [1, -1]) { const pts = loop.map(([x, y]) => new THREE.Vector3(x * s, y * s, 0.074)), cv = new THREE.CatmullRomCurve3(pts), n = d ? 54 : 9; const secs = Array.from({ length: n + 1 }, (_, i) => { const q = cv.getPointAt(i / n); return { p: [q.x, q.y, q.z], a: 0.0062 - 0.001 * i / n, b: 0.0062 - 0.001 * i / n, n: 2, off: d ? ((a, k) => 0.2 * Math.cos(2 * a + k * 60) * Math.min(1, k * 8)) : null }; });
      gb.add(sweep(secs, d ? 12 : 4, { ref: [0, 0, 1] }), 'steelD'); gb.add(X(sph(0.0105, d ? 14 : 5, d ? 10 : 4), [0.03 * s, 0.018 * s, 0.074]), 'steelD'); }
    gb.add(zs([[0.066, 0.0125, 0.026, 5], [0.084, 0.0095, 0.0255, 5]], d ? 20 : 6), 'steelD');
    gb.add(zs([[0.066, 0.0142, 0.0165], [0.058, 0.0158, 0.0182], [0.05, 0.0142, 0.0165]], d ? 20 : 6), 'steel');
    wrapGrip(gb, d, 0.05, -0.035, t => [0.0132, 0.0155], 'leatherD', 0.005);
    gb.add(zs([[-0.032, 0.0145, 0.0168], [-0.038, 0.016, 0.0185], [-0.044, 0.0142, 0.017]], d ? 20 : 6), 'steel');
    const sc = d ? { off: (a, z) => z < -0.1 ? 0.045 * Math.cos(a * 14) * clamp((-0.1 - z) / 0.03, 0, 1) : 0 } : {}; // 扇の縁は貝殻の溝
    gb.add(zs([[-0.043, 0.0132, 0.0155], [-0.06, 0.0125, 0.0165], [-0.08, 0.0122, 0.021], [-0.1, 0.0125, 0.033], [-0.114, 0.0138, 0.0445], [-0.123, 0.0142, 0.0495], [-0.128, 0.0125, 0.0475], [-0.13, 0.008, 0.036]], d ? 72 : 8, { ...sc, sub: d ? 3 : 1 }), 'brass');
    if (d) gb.add(X(sph(0.007, 10, 6), [0, 0, -0.131], [0, 0, 0], [1, 1, 0.5]), 'brass');
  },
  katana(gb, d) { // 打刀：鎬造り。鎬筋・互の目の刃文・横手と切っ先。丸い鉄鍔に透かし、白鮫に黒の菱巻
    const L = 0.735, z0 = 0.058, sori = 0.03, tk = 0.945, cen = t => -sori * t * t, wid = t => lerp(0.0315, 0.0235, t), thk = t => lerp(0.0072, 0.0052, t);
    const prof = t => { const W = wid(Math.min(t, tk)), H = thk(t) / 2, c = cen(t), mu = c - W / 2; // mu=棟
      const q = t > tk ? (t - tk) / (1 - tk) : 0, ed = c + W / 2 - (W * 0.97) * Math.pow(q, 1.75), sh = mu + W * 0.33 * (1 - q * 0.97), h2 = H * (1 - q * 0.9); // ed=刃先 sh=鎬
      const hb = Math.min(ed - (ed - sh) * 0.06, ed - (ed - sh) * (0.36 + 0.13 * Math.sin(t * 46) + 0.07 * Math.sin(t * 109 + 1) - q * 0.12)), hx = h2 * clamp((ed - hb) / Math.max(1e-5, ed - sh), 0, 1);
      return [[0, ed], [hx, hb], [h2, sh], [h2 * 0.72, mu + 0.0012 * (1 - q)], [0, mu]]; };
    if (d) blade(gb, z0, L, 110, prof, [[0, 1, 'hamon'], [1, 2, 'blade'], [2, 3, 'bladeD'], [3, 4, 'blade']], { tk });
    else blade(gb, z0, L, 7, t => { const a = prof(t); return [a[0], a[2], a[4]]; }, [[0, 1, 'bladeE'], [1, 2, 'blade']], { tk });
    gb.add(zs([[0.036, 0.0052, 0.0168, 5, 0], [0.064, 0.0048, 0.0166, 5, 0]], d ? 20 : 6), 'gold'); // はばき
    const n = d ? 60 : 12, T = (r0, z, t) => zs([[z - t, r0 * 0.985], [z - t * 0.6, r0], [z + t * 0.6, r0], [z + t, r0 * 0.985]], n, { off: a => 0.02 * Math.cos(a * 4) }); // 木瓜形の鍔
    gb.add(T(0.0395, 0.033, 0.0026), 'black'); if (d) { gb.add(X(tor(0.0385, 0.0021, 6, 60), [0, 0, 0.033]), 'gold'); for (const sx of [1, -1]) gb.add(X(tor(0.0095, 0.0014, 5, 24), [sx * 0.021, 0, 0.0358]), 'gold'); for (const sx of [1, -1]) gb.add(X(sph(0.0088, 14, 6), [sx * 0.021, 0, 0.0352], [0, 0, 0], [1, 1, 0.12]), 'slit'); }
    for (const [z, k] of [[0.0365, 1], [0.0295, 1]]) gb.add(zs([[z - 0.0008, 0.0118 * k, 0.0185 * k], [z + 0.0008, 0.0118 * k, 0.0185 * k]], d ? 24 : 7), 'gold'); // 切羽
    const rh = t => [lerp(0.0118, 0.0112, t) - 0.0008 * Math.sin(t * PI), lerp(0.0168, 0.0158, t) - 0.0013 * Math.sin(t * PI)];
    gb.add(zs([[0.029, 0.0122, 0.0176], [0.017, 0.0124, 0.0178]], d ? 24 : 7), 'black'); // 縁
    gb.add(zs(dense(0.018, -0.226, d ? 14 : 2, rh), d ? 24 : 7), d ? 'white' : 'black'); // 鮫皮
    if (d) { const N = 9, zA = 0.016, zB = -0.222; // 菱巻：平たい紐が左右から交差し、菱の目から鮫皮がのぞく
      for (const s of [1, -1]) for (const ph of [0, PI]) { const m = N * 24; gb.add(gridGeo(m, 2, (u, v) => { const z = lerp(zA, zB, u), a = ph + s * u * N * PI + PI / 2, [rx, ry] = rh(u), up = 0.0011 + 0.0011 * (0.5 + 0.5 * Math.cos(2 * a + (s > 0 ? 0 : PI))) + (v === 0.5 ? 0.0006 : 0); return [Math.cos(a) * (rx + up), Math.sin(a) * (ry + up), z + (v - 0.5) * 0.0118]; }), 'felt'); }
      for (const [sx, z] of [[1, -0.075], [-1, -0.125]]) { gb.add(X(sph(1, 14, 8), [sx * 0.0122, 0, z], [0, 0, 0], [0.0022, 0.0042, 0.018]), 'gold'); gb.add(X(sph(1, 10, 8), [sx * 0.0128, 0.0015, z + 0.012], [0, 0, 0], [0.0022, 0.0036, 0.006]), 'gold'); } } // 目貫
    gb.add(zs([[-0.222, 0.0118, 0.0168], [-0.232, 0.0122, 0.0172], [-0.24, 0.0112, 0.016], [-0.244, 0.0075, 0.011]], d ? 24 : 7, { sub: d ? 2 : 1 }), 'black'); // 頭
  },
  dagger(gb, d) { // ロンデル・ダガー：二枚の円盤、ねじり彫りの木の柄、鎧通しの細く厚い刃
    doubleEdge(gb, d, 0.058, 0.36, taper(0.026, 0.0165, 0.72, 0.9), t => lerp(0.0092, 0.005, t), { tk: 0.72 });
    rondel(gb, d, 0.052, 0.036, 0.0062); rondel(gb, d, -0.077, 0.034, 0.0066);
    gb.add(zs(dense(0.046, -0.071, d ? 60 : 3, t => lerp(0.0148, 0.0162, Math.sin(t * PI))), d ? 28 : 7, d ? { off: (a, z) => -0.13 * Math.pow(Math.abs(Math.cos(a * 1.5 + z * 85)), 9) } : {}), 'woodD');
    if (d) for (let s = 0; s < 3; s++) { const p = []; for (let i = 0; i <= 40; i++) { const z = lerp(0.044, -0.069, i / 40), a = (PI / 2 + s * PI - z * 85) / 1.5, r = 0.0142 + 0.0013 * Math.sin(i / 40 * PI); p.push([Math.cos(a) * r, Math.sin(a) * r, z]); } gb.add(tube(p, 0.0008, 60, 4), 'brass'); }
    gb.add(zs([[-0.083, 0.012], [-0.088, 0.0095], [-0.091, 0.004]], d ? 14 : 5), 'brass');
  },
  mace(gb, d) { // ゴシックのフランジメイス：先のとがった七枚の刃、鋼の柄、真鍮の節二つ、尻に吊り輪
    const sg = d ? 20 : 6;
    gb.add(zs([[-0.165, 0.0125], [0.09, 0.0122], [0.1, 0.0115], [0.4, 0.0118]], sg), 'steelD');
    wrapGrip(gb, d, 0.07, -0.13, t => 0.0142 + 0.0012 * Math.sin(t * PI), 'leatherD', 0.007);
    const knot = (z, r) => { gb.add(zs([[z - 0.02, 0.013], [z - 0.017, r * 0.78], [z - 0.012, r * 0.72], [z - 0.008, r * 0.95], [z, r], [z + 0.008, r * 0.95], [z + 0.012, r * 0.72], [z + 0.017, r * 0.78], [z + 0.02, 0.013]], d ? 48 : 7, d ? { off: (a, zz) => Math.abs(zz - z) < 0.0105 ? 0.07 * Math.cos(a * 7 + (zz - z) * 160) : 0, sub: 2 } : {}), 'brass'); };
    knot(0.095, 0.0215); knot(-0.155, 0.0225); gb.add(zs([[-0.172, 0.014], [-0.182, 0.0115], [-0.188, 0.005]], sg), 'steelD'); if (d) gb.add(X(tor(0.0085, 0.0016, 6, 18), [0, 0, -0.196], [0, PI / 2, 0]), 'steel');
    knot(0.395, 0.0185);
    const f = new THREE.Shape(); f.moveTo(0.008, 0.408); f.quadraticCurveTo(0.03, 0.428, 0.042, 0.468); f.quadraticCurveTo(0.052, 0.494, 0.071, 0.507); f.quadraticCurveTo(0.055, 0.522, 0.047, 0.556); f.quadraticCurveTo(0.043, 0.572, 0.03, 0.582); f.lineTo(0.008, 0.582); f.closePath(); // 羽根：弓なりに広がって中ほどでとがる
    for (let k = 0; k < 7; k++) { const g = ext(f, 0.0046, d ? 0.0022 : 0, d ? 10 : 2); X(g, [0, 0, -0.0023]); g.applyMatrix4(LEN_Z); X(g, [0, 0, 0], [0, 0, k * TAU / 7]); gb.add(g, 'steel'); }
    gb.add(zs([[0.405, 0.0145], [0.585, 0.0165], [0.59, 0.021], [0.598, 0.021], [0.604, 0.0125], [0.614, 0.0145], [0.624, 0.011], [0.632, 0.003]], sg), 'steel');
  },
  poleaxe(gb, d) { // MET 14.25.340：三日月の斧刃、歯を刻んだ槌、四角い穂先、八角の箱に留めねじ、鋲留めの柄金
    const sg = d ? 16 : 5;
    gb.add(zs([[-0.6, 0.0155, 0.0185, 7], [1.2, 0.0165, 0.0195, 7]], d ? 20 : 6), 'woodD');
    for (const sx of [1, -1]) { gb.add(X(box(0.0035, 0.0165, 0.72), [sx * 0.0175, 0, 0.86]), 'steel'); if (d) for (let i = 0; i < 6; i++) { gb.add(X(sph(0.0068, 10, 6), [sx * 0.0195, 0, 0.56 + i * 0.118], [0, 0, 0], [0.55, 1, 1]), 'brass'); } } // 柄金と真鍮の鋲
    if (d) for (const sy of [1, -1]) { gb.add(X(box(0.026, 0.0024, 1.55), [0, sy * 0.0197, 0.4]), 'velvet'); } // 側面のビロード
    gb.add(sweep([[1.185, 0.021, 0.024], [1.2, 0.0235, 0.0265], [1.3, 0.0235, 0.0265], [1.335, 0.018, 0.02], [1.35, 0.0125, 0.013]].map(([z, a, b]) => ({ p: [0, 0, z], a, b, n: 4 })), 8, { axis: [0, 0, 1], flat: true }), 'steel'); // 箱
    for (const sx of [1, -1]) gb.add(X(cyl(0.0095, 0.0115, 0.008, 4), [sx * 0.0265, 0, 1.25], [0, 0, -sx * PI / 2]), 'steelD');
    { const C = 1.25, bez = (a, b, c, t) => (1 - t) * (1 - t) * a + 2 * t * (1 - t) * b + t * t * c, In = a => { const s = Math.sign(a), q = Math.abs(a); if (q < 0.26) return [0.022, a / 0.26 * 0.027]; const k = (q - 0.26) / 0.74; return [bez(0.034, 0.092, 0.118, k) , s * bez(0.027, 0.03, 0.166, k)]; }, Ou = a => [0.186 - 0.066 * a * a, a * 0.172], na = d ? 40 : 8;
      const pt = (a, s, sx) => { const i = In(a), o = Ou(a), th = lerp(0.0072, 0.0009, Math.pow(s, 0.8)); return [sx * th * (1 - 0.75 * Math.pow(Math.abs(a), 4)), lerp(i[0], o[0], s), C + lerp(i[1], o[1], s)]; };
      for (const sx of [1, -1]) { gb.add(gridGeo(na, d ? 5 : 1, (u, v) => pt((u * 2 - 1) * (sx), v * 0.76, sx)), 'steel'); gb.add(gridGeo(na, 1, (u, v) => pt((u * 2 - 1) * (sx), 0.76 + v * 0.24, sx)), 'bladeE'); }
      gb.add(gridGeo(na, 1, (u, v) => { const q = pt(u * 2 - 1, 0, 1); return [q[0] * (v * 2 - 1), q[1], q[2]]; }), 'steelD'); } // 三日月：峰は厚く刃先は薄い
    gb.add(sweep([[-0.018, 0.017, 0.02], [-0.04, 0.0125, 0.014], [-0.062, 0.0125, 0.015], [-0.078, 0.0185, 0.036], [-0.084, 0.0195, 0.04], [-0.094, 0.0195, 0.04]].map(([y, a, b]) => ({ p: [0, y, 1.25], a, b, n: 7 })), d ? 20 : 6, { sub: d ? 2 : 1 }), 'steel'); // 槌
    if (d) for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) gb.add(X(cone(0.0085, 0.012, 4), [(i - 1) * 0.012, -0.1, 1.25 + (j - 2.5) * 0.0128], [PI, PI / 4, 0]), 'steel');
    gb.add(zs([[1.34, 0.0135, 0.0135, 4], [1.352, 0.0155, 0.0155, 4], [1.36, 0.0115, 0.0115, 4]], sg), 'steel');
    { const n = d ? 6 : 2; gb.add(sweep([[1.355, 0.0095, 0.0105], [1.385, 0.0165, 0.0235], [1.42, 0.0145, 0.0215], [1.7, 0.0006, 0.0006]].map(([z, a, b]) => ({ p: [0, 0, z], a, b })), 4, { axis: [0, 0, 1], flat: true }), 'blade'); } // 四角い穂先
    gb.add(zs([[-0.58, 0.0185, 0.0215, 7], [-0.62, 0.0185, 0.0215, 7], [-0.63, 0.012, 0.014, 4], [-0.72, 0.001, 0.001]], d ? 16 : 5), 'steelD');
  },
  spear(gb, d) { // 歩兵の槍：とねりこの柄、筒形の口金に柄金、菱形断面の葉形の穂、石突き
    gb.add(zs([[-0.74, 0.0155], [0.6, 0.0172], [1.86, 0.0142]], d ? 16 : 5), 'wood');
    gb.add(zs([[1.76, 0.0165], [1.77, 0.0175], [1.9, 0.0135], [1.955, 0.0095], [1.985, 0.0085, 0.0095]], d ? 16 : 5), 'steelD');
    for (const sx of [1, -1]) gb.add(X(box(0.003, 0.011, 0.26), [sx * 0.0163, 0, 1.65]), 'steelD'); if (d) for (const z of [1.55, 1.64, 1.73]) for (const sx of [1, -1]) gb.add(X(sph(0.0042, 8, 5), [sx * 0.0183, 0, z], [0, 0, 0], [0.6, 1, 1]), 'steel');
    doubleEdge(gb, d, 1.965, 0.31, t => t < 0.2 ? lerp(0.017, 0.054, sst(t / 0.2)) : 0.054 * Math.pow(Math.max(0, 1 - (t - 0.2) / 0.8), 0.72) + 1e-5, t => lerp(0.0165, 0.004, Math.pow(t, 0.7)), {});
    gb.add(zs([[-0.7, 0.0175], [-0.75, 0.0175], [-0.8, 0.003]], d ? 12 : 5), 'steelD');
  },
  bow(gb, d) { bowLimbs(gb, d); gb.add(X(cyl(0.0016, 0.0016, 1.8, 4), [0, -0.16, 0], [PI / 2, 0, 0]), 'string'); if (d) for (const [z, n] of [[0, 0.07]]) gb.add(zs(dense(z - n, z + n, 30, () => 0.0023), 8), 'string').list.at(-1).translate(0, -0.16, 0); },
  glaive(gb, d) { // 偃月矛：全長約3.2m（柄1.97m・口金0.33m・刃0.92m）。参考画像から輪郭を写し取った比率
    const sg = d ? 20 : 8, Z0 = 1.28; // Z0 = 刃の付け根（口金の上端）
    addAlongZ(gb, cyl(0.034, 0.035, 1.97, sg), -0.025, 'lacquerR'); // 赤漆の柄
    addAlongZ(gb, cyl(0.039, 0.039, 0.035, sg), -1.01, 'black'); addAlongZ(gb, cyl(0.031, 0.039, 0.03, sg), -1.04, 'black'); // 石突きの黒い金具
    addAlongZ(gb, cyl(0.042, 0.042, 0.02, sg), 0.96, 'bronzeE'); // 口金の下の輪
    { const L = lathe([[0.039, 0], [0.052, 0.02], [0.066, 0.1], [0.079, 0.2], [0.088, 0.29], [0.094, 0.312], [0.09, 0.33], [0.065, 0.345], [0.035, 0.352]], sg); X(L, [0, 0, 0.95], [Math.PI / 2, 0, 0]); gb.add(L, 'bronzeE'); } // 渦巻き彫りの口金
    if (d) for (const z of [0.98, 1.24]) gb.add(X(tor(z > 1.1 ? 0.092 : 0.055, 0.004, 4, sg), [0, 0, z]), 'gold');
    const poly = a => { const sh = new THREE.Shape(); sh.moveTo(a[0], a[1]); for (let i = 2; i < a.length; i += 2) sh.lineTo(a[i], a[i + 1]); sh.closePath(); return sh; };
    const bt = d ? 0.008 : 0.014, bb = ext(poly(OKI_BODY), bt, d ? 0.0045 : 0, 1); bb.applyMatrix4(UZVNY); X(bb, [-bt / 2, 0, Z0]); gb.add(bb, 'blade'); // 磨いた刃の本体
    const et = 0.006, eb = ext(poly(OKI_BAND), et, d ? 0.003 : 0, 1); eb.applyMatrix4(UZVNY); X(eb, [-et / 2, 0, Z0]); gb.add(eb, 'bladeB'); // 刃先の暗い研ぎ帯（薄い）
    gb.add(X(box(0.03, 0.12, 0.05), [0, 0, Z0 + 0.012]), 'bronzeE'); // 刃の茎を押さえる座金
  },
  baton(gb, d) { // 指揮杖：黒漆の短い杖に金の石突きと頭飾り（握りが原点）
    const sg = d ? 12 : 6;
    addAlongZ(gb, cyl(0.016, 0.018, 0.62, sg), 0.16, 'black');
    addAlongZ(gb, cyl(0.022, 0.022, 0.05, sg), 0.46, 'gold'); addAlongZ(gb, cyl(0.02, 0.02, 0.03, sg), -0.15, 'gold');
    gb.add(X(sph(0.034, sg, 8), [0, 0, 0.5]), 'gold');
    if (d) for (const z of [0.0, 0.3]) gb.add(X(tor(0.018, 0.003, 4, sg), [0, 0, z]), 'gold');
  },
  lance(gb, d) { // 騎士の戦ランス：細くなる柄にらせんの塗り、溝を彫った大きなヴァンプレート、細い鋼の穂先、燕尾の小旗
    const sg = d ? 14 : 6, L0 = 0.36, L1 = 2.95, r0 = 0.058, r1 = 0.019, rad = z => r0 + (r1 - r0) * (z - L0) / (L1 - L0);
    addAlongZ(gb, cyl(r1, r0, L1 - L0, sg), (L0 + L1) / 2, 'cloth'); // 柄（先へ細く）
    if (d) for (const ph of [0, Math.PI]) { const pts = []; for (let i = 0; i <= 90; i++) { const z = L0 + (L1 - 0.15 - L0) * i / 90, a = ph + z * 7.5, r = rad(z) + 0.002; pts.push([Math.cos(a) * r, Math.sin(a) * r, z]); }
      gb.add(tube(pts, 0.012, 200, 5), 'cloth2'); } // らせんの塗り分け（太い帯）
    else for (let i = 0; i < 6; i++) { const z = 0.6 + i * 0.38, r = rad(z) + 0.002; addAlongZ(gb, cyl(r, r, 0.12, sg), z, 'cloth2'); }
    // ヴァンプレート：手を守る漏斗形の鍔（溝と金の縁）
    const vp = lathe([[0.034, 0], [0.06, 0.05], [0.12, 0.17], [0.2, 0.27], [0.212, 0.29], [0.2, 0.3]], d ? 28 : 10); X(vp, [0, 0, 0.36], [-Math.PI / 2, 0, 0]); gb.add(vp, 'steel');
    if (d) { for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a); gb.add(tube([[c * 0.064, sn * 0.064, 0.305], [c * 0.13, sn * 0.13, 0.18], [c * 0.203, sn * 0.203, 0.085]], 0.0055, 8, 4), 'steelD'); } // 溝（放射状の稜線）
      gb.add(X(tor(0.207, 0.009, 6, 32), [0, 0, 0.075]), 'gold'); gb.add(X(tor(0.045, 0.006, 5, 16), [0, 0, 0.36]), 'gold'); }
    // 握りと石突き
    wrapGrip(gb, d, 0.14, -0.16, t => lerp(0.0215, 0.0185, Math.sin(t * PI)), 'leatherD', 0.012); // 握りはくびれている
    gb.add(zs([[0.36, 0.034], [0.2, 0.034], [0.14, 0.0225]], sg, { sub: d ? 3 : 1 }), 'cloth'); gb.add(zs([[-0.155, 0.0195], [-0.2, 0.034], [-0.38, 0.037], [-0.41, 0.03]], sg, { sub: d ? 3 : 1 }), 'cloth');
    if (d) for (const z of [0.142, -0.158]) gb.add(X(tor(0.0225, 0.0045, 6, 20), [0, 0, z]), 'gold');
    gb.add(zs([[-0.375, 0.0385], [-0.42, 0.036], [-0.432, 0.02]], sg), 'steelD');
    // 穂先：口金・金の輪・菱形断面の鋼
    gb.add(zs([[L1 - 0.08, 0.0225], [L1 + 0.02, 0.0215], [L1 + 0.11, 0.0125]], sg), 'steelD'); gb.add(X(tor(0.0225, 0.004, 4, 14), [0, 0, L1 - 0.05]), 'gold');
    doubleEdge(gb, d, L1 + 0.1, 0.34, t => t < 0.18 ? lerp(0.02, 0.046, sst(t / 0.18)) : 0.046 * Math.pow(Math.max(0, 1 - (t - 0.18) / 0.82), 0.8) + 1e-5, t => lerp(0.021, 0.004, t), {});
    // 燕尾の長旗：上下2枚の尾、縁に別色の帯、金の菱形の紋、なびき＋垂れ（両面）
    { const Lh = L1 - 0.07, FL = 1.0, H = 0.36, N = 0.42, nu = d ? 22 : 7, nv = d ? 4 : 1;
      const wave = u => Math.sin(u * 7.5 - 0.6) * 0.045 * Math.pow(u, 1.15), droop = u => 0.04 * u * u;
      const top = u => H - 0.05 * u, bot = u => 0.05 * u, mid = u => (top(u) + bot(u)) / 2, gap = u => u > FL - N ? (u - FL + N) / N * 0.11 : 0;
      const P3 = (u, v, xo) => [wave(u) + xo, 0.05 + v - droop(u), Lh - u]; /* 柄より少し上に浮かせて柄と重ならない */
      const sheet = (u0, u1, lo, hi, xo, mat, n = nu, m = nv) => { const pos = [], idx = []; for (let i = 0; i <= n; i++) { const u = u0 + (u1 - u0) * i / n, a = lo(u), b = hi(u); for (let j = 0; j <= m; j++) pos.push(...P3(u, a + (b - a) * j / m, xo)); }
        for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const q = i * (m + 1) + j, r = q + m + 1; idx.push(q, r, q + 1, q + 1, r, r + 1); }
        for (const sd of [1, -1]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos.map((v, k) => k % 3 === 0 ? v + sd * 0.0015 : v), 3));
          const ix = sd > 0 ? idx : idx.slice(); if (sd < 0) for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } g.setIndex(ix); g.computeVertexNormals(); gb.add(g, mat); } };
      sheet(0, FL, u => mid(u) + gap(u), top, 0, 'cloth'); sheet(0, FL, bot, u => mid(u) - gap(u), 0, 'cloth'); // 上と下の尾
      const bw = 0.045; sheet(0, FL, u => top(u) - bw, top, 0.0012, 'cloth2', nu, 1); sheet(0, FL, bot, u => bot(u) + bw, 0.0012, 'cloth2', nu, 1); // 上下の縁の帯
      sheet(0, 0.06, bot, top, 0.0012, 'cloth2', 2, nv); // 竿側の帯
      // 菱形の紋（別色・両面）
      { const cu = 0.24, cv = H / 2, rr = 0.085; sheet(cu - rr * 0.8, cu, u => cv - (u - cu + rr * 0.8) / (rr * 0.8) * rr, u => cv + (u - cu + rr * 0.8) / (rr * 0.8) * rr, 0.0024, 'cloth2', 4, 1);
        sheet(cu, cu + rr * 0.8, u => cv - (cu + rr * 0.8 - u) / (rr * 0.8) * rr, u => cv + (cu + rr * 0.8 - u) / (rr * 0.8) * rr, 0.0024, 'cloth2', 4, 1); }
      if (d) { const edge = f => { const pts = []; for (let i = 0; i <= 16; i++) { const u = FL * i / 16; pts.push(P3(u, f(u), 0)); } return pts; };
        gb.add(tube(edge(top), 0.005, 24, 4), 'gold'); gb.add(tube(edge(bot), 0.005, 24, 4), 'gold'); } // 金の縁取り
      gb.add(X(tor(r1 + 0.008, 0.007, 4, 12), [0, 0, Lh]), 'gold'); // 竿に結ぶ金の輪
      gb.add(X(cyl(0.007, 0.007, H + 0.06, 5), [0, 0.02 + (H + 0.06) / 2, Lh]), 'leatherD'); gb.add(X(sph(0.014, 6, 4), [0, 0.05 + H + 0.03, Lh]), 'gold'); // 旗の芯と金の玉
    }
  },
};
// 長弓：断面は D 形（腹=赤みの芯材、背=白い辺材）、両端は角の弭
export function bowLimbs(gb, d) {
  const cv = new THREE.CatmullRomCurve3([[-0.16, -0.9], [-0.05, -0.45], [0, 0], [-0.05, 0.45], [-0.16, 0.9]].map(([y, z]) => new THREE.Vector3(0, y, z))), n = d ? 44 : 10;
  const S = Array.from({ length: n + 1 }, (_, i) => { const t = i / n, q = cv.getPoint(t), k = Math.abs(t * 2 - 1), r = lerp(0.0168, 0.0072, Math.pow(k, 1.5)); return { p: [0, q.y, q.z], a: r, b: r * 1.12, n: 2.3 }; });
  gb.add(sweep(S, d ? 12 : 3, { t0: 0.35, t1: PI - 0.35 }), 'yewL'); gb.add(sweep(S, d ? 16 : 4, { t0: PI - 0.35, t1: TAU + 0.35 }), 'yew'); // 背（+y）は白太
  for (const s of [1, -1]) { gb.add(sweep([[0.872, -0.149, 0.0082], [0.9, -0.16, 0.0078], [0.905, -0.162, 0.0098], [0.917, -0.169, 0.0078], [0.94, -0.176, 0.0052], [0.956, -0.174, 0.0022]].map(([z, y, r]) => ({ p: [0, y, z * s], a: r, b: r })), d ? 12 : 4, { sub: d ? 2 : 1 }), 'horn'); }
  if (d) gb.add(zs(dense(-0.058, 0.058, 90, () => [0.0192, 0.0215]), 16, { off: (a, z) => 0.03 * Math.cos(z * 1180) }), 'leatherD'); // 握りの細い革紐
}
export function buildWeaponNew(kind, team, detail) { const gb = new GB(makeCtx(team, null, detail)); WPN[kind](gb, detail); return gb.build(); }
export function buildArrowNew(detail) {
  const gb = new GB(makeCtx(0, null, !!detail));
  gb.add(X(cyl(0.0046, 0.0046, 0.8, detail ? 10 : 4), [0, 0, 0], [PI / 2, 0, 0]), 'yewL');
  if (detail) { gb.add(sweep([[0.38, 0.0058], [0.405, 0.0062], [0.42, 0.0042], [0.435, 0.0062], [0.5, 0.0003]].map(([z, r]) => ({ p: [0, 0, z], a: r })), 4, { axis: [0, 0, 1], flat: true }), 'steelD');
    for (let k = 0; k < 3; k++) for (const s of [1, -1]) { const g = gridGeo(10, 2, (u, v) => { const z = lerp(-0.37, -0.2, u), h = 0.018 * Math.pow(1 - u, 0.55) * (u < 0.05 ? 0.7 : 1); return [0.0006 * s, 0.004 + h * v, z - 0.008 * v]; }); gb.add(X(g, [0, 0, 0], [0, 0, k * TAU / 3]), 'white'); }
    gb.add(zs(dense(-0.38, -0.365, 6, () => 0.0052), 8), 'red'); gb.add(zs([[-0.405, 0.005], [-0.385, 0.0052]], 8), 'horn'); }
  else { gb.add(X(cone(0.011, 0.055, 4), [0, 0, 0.42], [PI / 2, 0, 0]), 'steelD'); for (let k = 0; k < 3; k++) gb.add(X(box(0.002, 0.03, 0.12), [0, 0, -0.31], [0, 0, k * TAU / 3]), 'white'); }
  return gb.build();
}
// ============================================================ 盾（原点=持ち手。+z が表）
const inv = (x, w, p) => 1 - Math.sqrt(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(x) / w), p)));
const SH = {
  heater: { w: 0.275, hi: x => 0.262 - 0.012 * Math.cos(x / 0.275 * PI / 2), lo: x => -0.46 + inv(x, 0.275, 1.62) * 0.5, z: x => -0.55 * x * x, em: 0.03, k: 1 },
  kite: { w: 0.25, hi: x => 0.29 + 0.21 * Math.sqrt(Math.max(0, 1 - (x / 0.25) ** 2)), lo: x => -0.56 + inv(x, 0.25, 1.22) * 0.85, z: x => -0.62 * x * x, em: 0.12, k: 1 },
  pavise: { w: 0.37, hi: x => 0.5 + 0.17 * Math.pow(Math.max(0, 1 - Math.abs(x / 0.37) ** 2.6), 0.5), lo: x => -0.73, z: (x, y) => { const r = lerp(0.105, 0.075, clamp((y + 0.73) / 1.4, 0, 1)); return -0.3 * x * x + 0.05 * (1 - sst((Math.abs(x) - r * 0.55) / (r * 0.7))); }, em: 0.1, k: 1.5 },
};
export function buildShieldNew(team, kind, detail) {
  const ctx = makeCtx(team, null, detail), gb = new GB(ctx), K = SH[kind] || SH.heater, pv = kind === 'pavise', nx = detail ? 44 : pv ? 8 : 8, ny = detail ? 10 : 1, W = K.w;
  const xs = u => { const s = u * 2 - 1; return W * Math.sin(s * PI / 2 * 0.985) / Math.sin(PI / 2 * 0.985); }, face = (off, inset, m0 = 0, m1 = 1) => (u, v) => { const x = xs(u) * (1 - inset / W), y = lerp(K.lo(x) + inset, K.hi(x) - inset, v); return [x, y, K.z(x, y) + off]; };
  gb.add(gridGeo(nx, ny, face(0, 0)), 'paint');                                              // 表：布張りに塗り
  { const g = gridGeo(nx, ny, face(-0.012, 0)); const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k]; ix[k] = ix[k + 1]; ix[k + 1] = t; } g.computeVertexNormals(); gb.add(g, 'wood'); } // 裏：板
  { const N = detail ? 60 : 8, P = []; for (let i = 0; i <= N; i++) { const x = xs(i / N); P.push([x, K.hi(x)]); } for (let i = N; i >= 0; i--) { const x = xs(i / N); P.push([x, K.lo(x)]); } P.push(P[0]); // 縁の覆い（革または鉄）
    gb.add(sweep(P.map(([x, y]) => ({ p: [x, y, K.z(x, y) - 0.006], a: 0.0105, b: 0.0058, n: 4 })), detail ? 8 : 4, { ref: [0, 0, 1], cap: false }), kind === 'kite' ? 'leather' : 'steelD');
    if (detail) { let acc = 0; for (let i = 1; i < P.length; i++) { acc += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (acc > 0.055) { acc = 0; const c = [0, -0.05], l = Math.hypot(P[i][0] - c[0], P[i][1] - c[1]), k = (l - 0.004) / l, x = c[0] + (P[i][0] - c[0]) * k, y = c[1] + (P[i][1] - c[1]) * k; gb.add(X(sph(0.0042, 6, 4), [x, y, K.z(x, y) + 0.0045], [0, 0, 0], [1, 1, 0.6]), 'brass'); } } } }
  // 紋章：横位置ごとに上端と下端を決めて帯を描く（盾の形に沿って切れる）
  const band = (x0, x1, y0, y1, mat = 'paint2', off = 0.0022) => { const n = detail ? 40 : 8, m = 0.013; gb.add(gridGeo(n, pv || detail ? 4 : 1, (u, v) => { const x = clamp(lerp(x0, x1, u), -W + m, W - m), lo = K.lo(x) + m, hi = K.hi(x) - m, a = clamp(y0(x), lo, hi), b = clamp(y1(x), lo, hi), y = lerp(a, b, v); return [x, y, K.z(x, y) + off]; }), mat); };
  const c = K.em, k = K.k, h = 0.043 * k, t = team % 5, big = 9;
  if (t === 0) { band(-W, W, x => c + 0.075 * k - Math.abs(x) * 0.95 - h, x => c + 0.075 * k - Math.abs(x) * 0.95 + h); if (detail) { band(-W, W, x => c + 0.075 * k - Math.abs(x) * 0.95 - h * 1.62, x => c + 0.075 * k - Math.abs(x) * 0.95 - h * 1.36); band(-W, W, x => c + 0.075 * k - Math.abs(x) * 0.95 + h * 1.36, x => c + 0.075 * k - Math.abs(x) * 0.95 + h * 1.62); } } // 青：山形
  else if (t === 1) { band(-0.036 * k, 0.036 * k, () => -big, () => big); band(-W, W, () => c + 0.05 * k - 0.036 * k, () => c + 0.05 * k + 0.036 * k, 'paint2', 0.0021); } // 赤：十字
  else if (t === 2) { for (const s of [1, -1]) band(-W, W, x => c + s * x * 1.25 - h * 1.05, x => c + s * x * 1.25 + h * 1.05, 'paint2', 0.0022 + s * 0.0002); } // 緑：斜め十字
  else if (t === 3) { for (const q of [0.12, -0.02, -0.16]) band(-W, W, () => c + (q - 0.032) * k, () => c + (q + 0.032) * k); } // 金：横帯3本
  else { band(-0.045 * k, 0.045 * k, () => -big, () => big); band(-W, W, () => c + 0.1 * k, () => c + 0.17 * k, 'paint2', 0.0021); } // 紫：縦帯と上の横帯
  if (kind === 'kite') { const L = lathe([[0.066, 0], [0.066, 0.004], [0.046, 0.006], [0.04, 0.018], [0.026, 0.03], [0.008, 0.035], [0.0001, 0.036]], detail ? 28 : 7); X(L, [0, 0.12, 0.002], [PI / 2, 0, 0]); gb.add(L, 'steel'); if (detail) for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; gb.add(X(sph(0.0048, 6, 4), [Math.cos(a) * 0.056, 0.12 + Math.sin(a) * 0.056, 0.007]), 'steelD'); } }
  // 裏：前腕を通す革帯（エナーム）、当て物、首かけの帯
  const zb = (x, y) => K.z(x, y) - 0.014;
  for (const x of [-0.105, 0.105]) { const st = [[-0.005, -0.002], [0.02, -0.03], [0.06, -0.075], [0.1, -0.075], [0.14, -0.03], [0.165, -0.002]].map(([y, z]) => ({ p: [x, y, zb(x, y) + z], a: 0.015, b: 0.0026, n: 5 })); gb.add(sweep(st, detail ? 10 : 4, { sub: detail ? 4 : 1 }), 'leather'); if (detail) for (const y of [-0.008, 0.168]) gb.add(X(sph(0.006, 8, 5), [x, y, zb(x, y) - 0.003], [0, 0, 0], [1, 1, 0.6]), 'brass'); }
  if (detail) { gb.add(gridGeo(12, 6, (u, v) => { const x = lerp(-0.085, 0.085, u), y = lerp(0.0, 0.16, v); return [x, y, zb(x, y) - 0.012 * Math.pow(Math.sin(u * PI) * Math.sin(v * PI), 0.35)]; }), 'leatherL'); gb.add(tube([[-0.17, 0.2, zb(0.17, 0.2)], [-0.09, 0.14, -0.05], [0.02, 0.17, -0.055], [0.12, 0.17, -0.05], [0.17, 0.2, zb(0.17, 0.2)]], 0.006, 30, 6), 'leatherD'); }
  return gb.build();
}
