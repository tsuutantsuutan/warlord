// WARLORD 伝令の戦場 — 本体
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ARMORS, ARMOR_IDS, WEAPONS, WEAPON_IDS, buildBody, buildProxy, buildLightHelm, buildWeapon, buildShield, buildHorse, buildArrow, armorMaterial, TEAM_CLOTH, TEAM_CLOTH2, CLOTH_TIME, envDressing } from './models.js';
import { SFX } from './sfx.js';
import { createCouncil } from './council.js';
import { Rig, computePose, poseHorse, newOut, newPose, WEAPON_SWING, SWINGS, advanceWalk, advanceHorse, SIDED, SINGLE } from './rig.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const TEST = params.has('test');
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const angDiff = (a, b) => ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
const lerpAngle = (a, b, t) => a + angDiff(a, b) * clamp(t, 0, 1);
let seed = 12345; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

// ===== 兵種 =====
const TYPES = {
  inf: { name: '歩兵', label: '歩', hp: 40, dmg: 8, range: 1.9, cd: 1.0, speed: 4.3, n: 24, sp: 1.4, rad: 0.38, wpn: 'arming', shield: 'set', d: '剣と盾。攻めも守りもそこそこ' },
  shield: { name: '盾兵', label: '盾', hp: 55, dmg: 5, range: 1.8, cd: 1.15, speed: 3.6, n: 24, sp: 1.3, rad: 0.4, armor: true, wpn: 'arming', shield: 'set', d: '厚い鎧と盾。正面からの攻撃に強い' },
  pavise: { name: '大楯兵', label: '楯', hp: 62, dmg: 4, range: 1.8, cd: 1.25, speed: 3.0, n: 20, sp: 1.3, rad: 0.44, armor: true, big: true, wpn: 'arming', shield: 'pavise', d: '身の丈の大楯。正面の矢をほぼ通さず、突撃も受け止める。遅い' },
  spear: { name: '槍兵', label: '槍', hp: 40, dmg: 7, range: 2.9, cd: 1.1, speed: 3.9, n: 24, sp: 1.3, vsCav: 2.6, rad: 0.38, wpn: 'spear', d: '長槍。騎兵にとても強い' },
  archer: { name: '弓兵', label: '弓', hp: 28, dmg: 3, range: 1.7, cd: 1.0, speed: 4.3, n: 20, sp: 1.7, shoot: 70, shootCd: 2.8, arrowDmg: 8, rad: 0.38, wpn: 'bow', light: true, d: '遠くから矢を射る。近づかれると弱い' },
  cav: { name: '騎兵', label: '騎', hp: 70, dmg: 12, range: 2.6, cd: 1.0, speed: 14, n: 12, sp: 2.8, mounted: true, charge: 2.6, rad: 0.85, wpn: 'lance', shield: 'set', d: 'ランスで突撃。速くて強いが数が少ない' },
  samurai: { name: '侍', label: '侍', hp: 78, dmg: 13, range: 2.4, cd: 0.75, speed: 4.9, n: 16, sp: 1.5, rad: 0.4, wpn: 'katana', armorId: 'samurai', cut: 1.4, bleed: 0.15, d: '侍の鎧と刀の精鋭。速い斬撃で鎧の薄い兵を斬り伏せ、ときどき出血させて大きな傷を負わせる。盾はなく、盾兵・大楯兵の厚い守りは少し苦手' },
  guard: { name: '親衛隊', label: '衛', hp: 70, dmg: 11, range: 2.2, cd: 0.9, speed: 5.2, n: 12, sp: 1.5, rad: 0.4, wpn: 'poleaxe', d: 'ポールアックスの精鋭。少数だが強い' },
  hero: { name: '将', label: '将', hp: 500, dmg: 30, range: 3.0, cd: 0.55, speed: 5.5, n: 0, rad: 0.45 },
};
// 全体の移動速度の倍率（兵・将・伝令・馬）
const SPEED_MUL = 1.3; for (const k in TYPES) TYPES[k].speed *= SPEED_MUL;
const COMP_TYPES = ['inf', 'shield', 'pavise', 'spear', 'archer', 'cav', 'samurai', 'guard'];
// 編成：1〜0番の部隊それぞれの兵種と、将についてくる護衛かどうか
const DEFAULT_COMP = [{ t: 'inf' }, { t: 'shield' }, { t: 'pavise' }, { t: 'spear' }, { t: 'spear' }, { t: 'archer' }, { t: 'archer' }, { t: 'cav' }, { t: 'cav' }, { t: 'guard', esc: 1 }];
const CPU_COMPS = [DEFAULT_COMP,
  [{ t: 'cav' }, { t: 'cav' }, { t: 'cav' }, { t: 'inf' }, { t: 'spear' }, { t: 'spear' }, { t: 'archer' }, { t: 'shield' }, { t: 'inf' }, { t: 'guard', esc: 1 }],
  [{ t: 'pavise' }, { t: 'pavise' }, { t: 'shield' }, { t: 'spear' }, { t: 'archer' }, { t: 'archer' }, { t: 'archer' }, { t: 'inf' }, { t: 'cav' }, { t: 'guard', esc: 1 }],
  [{ t: 'inf' }, { t: 'inf' }, { t: 'inf' }, { t: 'shield' }, { t: 'spear' }, { t: 'spear' }, { t: 'archer' }, { t: 'cav' }, { t: 'cav' }, { t: 'guard', esc: 1 }],
  [{ t: 'samurai' }, { t: 'samurai' }, { t: 'spear' }, { t: 'spear' }, { t: 'archer' }, { t: 'archer' }, { t: 'inf' }, { t: 'cav' }, { t: 'samurai' }, { t: 'guard', esc: 1 }]];
const MODES = ['hold', 'move', 'charge', 'follow', 'rout', 'flee', 'retreat'];
// 陣形（Q を押しながら 1〜7）。spd=移動速度の倍率
const FORMS = { line: { name: '横隊', spd: 1, d: '3列ほどの横長。基本の形' }, single: { name: '一列', spd: 0.95, d: '全員が横一列。正面がいちばん広い' },
  column: { name: '縦隊', spd: 1.15, d: '細長く深い。移動が速いが横から弱い' }, block: { name: '方陣', spd: 0.85, d: '正方形の密集。騎兵の突撃に強い' },
  wedge: { name: '楔形', spd: 1, d: '三角形。騎兵の突撃が強くなる' }, loose: { name: '散開', spd: 1.05, d: '間隔を広く。矢に強い' },
  shieldwall: { name: '盾壁', spd: 0.6, d: '盾を並べた密集。正面と矢にとても強いが遅い' } };
const FORM_IDS = Object.keys(FORMS);
function formSlots(form, type, n, sp) {
  const out = []; let cols, s = sp;
  if (form === 'wedge') { let i = 0; for (let r = 0; i < n; r++) { const cnt = Math.min(2 * r + 1, n - i); for (let j = 0; j < cnt; j++, i++) out.push([(j - (cnt - 1) / 2) * s * 1.05, -r * s * 1.05]); } return out; }
  if (form === 'single') { cols = n; s = sp * 1.1; } else if (form === 'column') cols = type === 'cav' ? 2 : 4; else if (form === 'block') { cols = Math.ceil(Math.sqrt(n)); s = sp * 0.88; }
  else if (form === 'loose') { cols = Math.max(2, Math.ceil(n / 3)); s = sp * 2.2; } else if (form === 'shieldwall') { cols = Math.ceil(n / 2); s = sp * 0.78; }
  else cols = type === 'cav' ? Math.ceil(n / 2) : Math.max(2, Math.ceil(Math.sqrt(n * 2.5)));
  for (let i = 0; i < n; i++) { const row = Math.floor(i / cols), col = i % cols, rowN = Math.min(cols, n - row * cols); out.push([(col - (rowN - 1) / 2) * s, -row * s]); }
  return out;
}
function formDims(form, type, n, sp) { let x0 = 1e9, x1 = -1e9, z0 = 0; for (const [x, z] of formSlots(form, type, n, sp)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); } return { w: x1 - x0 + sp, d: -z0 + sp }; }
const MODE_JP = { hold: '待機', move: '移動中', charge: '突撃', follow: '護衛', rout: '敗走', flee: '潰走', retreat: '撤退' };
const MSG_SPEED = 14 * 1.3, WALL = 265, REINF_T = 60, DEPLOY_T = 90;
const TEAM_NAME = ['青', '赤', '緑', '金', '紫'], TEAM_CSS = ['#5a8cff', '#ff5a44', '#4cc35a', '#f0c030', '#b46ae6'];
const TEAM_BG = ['rgba(25,45,110,.85)', 'rgba(125,25,22,.85)', 'rgba(25,90,35,.85)', 'rgba(130,95,12,.88)', 'rgba(80,30,110,.85)'];

// ===== 戦場 =====
const MAPS = {
  hill: { name: '丘取り', d: '中央の丘。押さえた軍は丘の上で傷が癒える', max: 5, zone: { x: 0, z: 0, r: 22 } },
  field: { name: '平原', d: 'なだらかな草原。正面からのぶつかり合い', max: 5 },
  river: { name: '渡河', d: '川を挟んだ戦い。深みでは足が鈍る。浅瀬と石橋を奪え', max: 5 },
  forest: { name: '森林', d: '深い森と空き地。森の中は見通しが利かず、伏兵ができる', max: 5 },
  mesa: { name: '荒野の台地', d: '切り立った台地が並ぶ乾いた荒野。高所を取れば有利', max: 5, zone: { x: 0, z: 0, r: 24 } },
  snow: { name: '雪原', d: '凍った湖を囲む冬の戦場。氷の上は遮るものがない', max: 5 },
  ruins: { name: '古城跡', d: '崩れた城壁と塔に囲まれた高台の廃城。壁は通れず、矢も防ぐ。8つの門を奪い合え', max: 5, zone: { x: 0, z: 0, r: 22 }, zn: '城の中庭' },
  marsh: { name: '霧の湿地', d: '沼が点々と広がる霧の湿地。沼に入ると足が鈍り、遠くは霧でかすむ', max: 5 },
  mountain: { name: '山岳（峠）', d: '細い谷あいの峠道。2軍のみ', max: 2 },
};
let MAP = 'hill', SIZE = 2, NT = 2, TEAM_A = [0, Math.PI];
// 陣営：SIDE[t] が同じ軍どうしは味方（乱戦では全部ちがう）。協力戦では人間側と敵側の2陣営
// 勝敗ルール RULE：'gen'=将が討たれるまで戦う／'loss'=兵の損害でも敗退。CMDGEN=将は指揮に専念（戦えない・足が遅い。馬には乗れる）
// ===== 昼と夜：試合の時間（gameT、オンラインではホストから届く）で自動で移り変わる =====
// 1日=300秒：昼140 → 夕暮れ30 → 夜100 → 夜明け30。試合は昼の途中から始まる
const DAY = { day: 140, dusk: 30, night: 100, dawn: 30, all: 300, start: 20 };
let NK = 0, NIGHT = false, TODP = 0; // NK=夜の深さ(0昼〜1夜)、TODP=1日の中の時刻(秒)、NIGHT=暗くて敵が見えない
let todOfs = 0, todPrev = '';
function setTod() {
  const p = TODP = (gameT + DAY.start + todOfs) % DAY.all, a = DAY.day, b = a + DAY.dusk, c = b + DAY.night;
  NK = p < a ? 0 : p < b ? smooth(a, b, p) : p < c ? 1 : 1 - smooth(c, DAY.all, p); NIGHT = NK > 0.5;
  const ph = p < a ? '昼' : p < b ? '夕' : p < c ? '夜' : '朝';
  if (todPrev && ph !== todPrev && running && phase === 'battle') log(...{ 夕: ['日が傾いてきた。もうすぐ夜になる', '#fb8'], 夜: ['夜になった。すぐ近くの敵しか見えず、矢も遠くへは狙えない。不意打ちに気をつけろ', '#9cf'], 朝: ['東の空が白んできた。もうすぐ夜が明ける', '#fda'], 昼: ['夜が明けた。また遠くまで見渡せる', '#fe9'] }[ph]);
  todPrev = ph;
}
const todLabel = () => { const p = TODP, b = DAY.day + DAY.dusk, c = b + DAY.night; return p < b ? `<span style="color:${p < DAY.day ? '#fe9' : '#fb8'}">${p < DAY.day ? '昼' : '夕暮れ'}</span>（夜まで ${Math.ceil(b - p)}秒）` : p < c ? `<span style="color:#9cf">夜</span>（夜明けまで ${Math.ceil(c - p)}秒）` : '<span style="color:#fda">夜明け</span>'; };
let RULE = 'gen', CMDGEN = false, startN = [];
const LOSS_K = 0.2; // 兵の残りが2割を切ったら敗退（8割の損害）
let SIDE = [0, 1, 2, 3, 4], COOP = false, ODDS = 1, TEAM_OFF = [], ZW = [];
const ally = (a, b) => SIDE[a] === SIDE[b];
// 総大将（協力戦）：陣営ごとに1人。総大将が討たれた陣営は全軍が総崩れ。GEN[陣営]=総大将の軍、STANCE[陣営]=全軍方針
let GEN = {}, STANCE = {};
const isGen = t => COOP && GEN[SIDE[t]] === t;
const STANCE_JP = { attack: '攻めよ', defend: '守りを固めよ', rally: '総大将のもとへ集え' };
function genNear(team, x, z, r = 60) { if (!COOP) return false; const g = heroes[GEN[SIDE[team]]]; return !!(g && g.alive && Math.abs(g.x - x) < r && Math.abs(g.z - z) < r && Math.hypot(g.x - x, g.z - z) < r); }
const valleyX = z => 40 * Math.sin(z * 0.011);
const riverZ = x => 22 * Math.sin(x * 0.011 + 0.6) + 9 * Math.sin(x * 0.029);
const FORDS = [-150, 150], BRIDGE_X = -10, WATER_Y = -0.7;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const MESAS = [[0, 0, 30, 13], ...[0, 1, 2, 3, 4, 5].map(k => { const a = Math.PI / 6 + k * Math.PI / 3; return [Math.sin(a) * 118, Math.cos(a) * 118, 17, 10]; })];
const poolAt = (x, z) => Math.sin(x * 0.029 + 1) * Math.cos(z * 0.033) + 0.6 * Math.sin((x + z) * 0.021 + 0.5);
// ===== 古城跡の壁と塔（通れない。矢も止まる） =====
let WALLS = [], WM = null;
function ruinWalls() {
  const L = [], seg = (x, z, a, hl, h, open) => { const tx = Math.cos(a), tz = -Math.sin(a); L.push({ x, z, a, tx, tz, nx: -tz, nz: tx, hl, ht: 0.9, h, open }); };
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, nx = Math.sin(a), nz = Math.cos(a), tx = Math.cos(a), tz = -Math.sin(a);
    for (const j of [-1, 1]) { if ((k * 2 + (j > 0 ? 1 : 0)) % 7 === 3) continue; seg(nx * 50 + tx * j * 12.5, nz * 50 + tz * j * 12.5, a, 5.5, 3.4 + (k * 37 + j * 11) % 5 * 0.45, -j); } // 各辺の真ん中が門
    const c = a + Math.PI / 8; if (k % 3 !== 2) L.push({ x: Math.sin(c) * 54.5, z: Math.cos(c) * 54.5, r: 3.2, h: 5.5 + k % 3 * 1.8 });
    if (k % 2) { const o = a + 0.15; seg(Math.sin(o) * 98, Math.cos(o) * 98, a + 0.3, 4, 2.4, 0); seg(Math.sin(o) * 98 + Math.cos(a) * 6, Math.cos(o) * 98 - Math.sin(a) * 6, a + 0.3 + Math.PI / 2, 2.6, 2, 0); } }
  return L;
}
function buildWalls() {
  WALLS = MAP === 'ruins' ? ruinWalls() : []; WM = null; if (!WALLS.length) return; const n = GW * 2 + 1; WM = new Uint8Array(n * n);
  WALLS.forEach((W, i) => { const R = Math.ceil((W.r || W.hl) + 3); for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) { const px = Math.round(W.x) + x, pz = Math.round(W.z) + z, dx = px - W.x, dz = pz - W.z;
    if (W.r ? Math.hypot(dx, dz) < W.r + 2.2 : Math.abs(dx * W.tx + dz * W.tz) < W.hl + 2.2 && Math.abs(dx * W.nx + dz * W.nz) < W.ht + 2.2) { const q = (px + GW) * n + pz + GW; if (!WM[q] || W.r) WM[q] = i + 1; } } });
}
function wallAt(x, z) { if (!WM) return null; const n = GW * 2 + 1, i = clamp(Math.round(x + GW), 0, n - 1), j = clamp(Math.round(z + GW), 0, n - 1), w = WM[i * n + j]; return w ? WALLS[w - 1] : null; }
const wallTop = (x, z) => { const W = wallAt(x, z); if (!W) return 0; const dx = x - W.x, dz = z - W.z; return (W.r ? Math.hypot(dx, dz) < W.r : Math.abs(dx * W.tx + dz * W.tz) < W.hl && Math.abs(dx * W.nx + dz * W.nz) < W.ht) ? W.h : 0; };
// 壁から押し出す。行き先が壁の向こうなら、壁に沿って門（開いている端）の方へ回り込む
function solid(e, rad, gx, gz, dt) {
  const W = wallAt(e.x, e.z); if (!W) return; const dx = e.x - W.x, dz = e.z - W.z;
  if (W.r) { const d = Math.hypot(dx, dz) || 0.01, R = W.r + rad; if (d < R) { e.x = W.x + dx / d * R; e.z = W.z + dz / d * R; if (gx !== undefined) { const cr = dx * (gz - e.z) - dz * (gx - e.x), k = (cr >= 0 ? 1 : -1) * 2.8 * dt / d; e.x -= dz * k; e.z += dx * k; } } return; }
  const s = dx * W.tx + dz * W.tz, n = dx * W.nx + dz * W.nz, ps = W.hl + rad - Math.abs(s), pn = W.ht + rad - Math.abs(n); if (ps <= 0 || pn <= 0) return;
  if (pn <= ps) { const sg = n >= 0 ? 1 : -1; e.x += W.nx * pn * sg; e.z += W.nz * pn * sg;
    if (gx !== undefined) { const gn = (gx - W.x) * W.nx + (gz - W.z) * W.nz, gs = (gx - W.x) * W.tx + (gz - W.z) * W.tz; if (gn * sg < 0) { const dir = W.open || (Math.abs(gs) > W.hl ? Math.sign(gs) : Math.abs(s) > 1 ? Math.sign(s) : e.id & 1 ? 1 : -1); e.x += W.tx * dir * 3.2 * dt; e.z += W.tz * dir * 3.2 * dt; } } }
  else { const sg = s >= 0 ? 1 : -1; e.x += W.tx * ps * sg; e.z += W.tz * ps * sg; }
}
function H(x, z) {
  let h = Math.sin(x * 0.013) * Math.cos(z * 0.011) * 3 + Math.sin(x * 0.031 + 1.3) * Math.sin(z * 0.027 + 0.7) * 1.2 + Math.sin(x * 0.07 + z * 0.05) * 0.4;
  if (MAP === 'hill') {
    h += 26 * Math.exp(-(x * x + z * z) / (2 * 50 * 50));
    h += 9 * Math.exp(-((x - 130) ** 2 + (z + 30) ** 2) / (2 * 30 * 30));
    h += 7 * Math.exp(-((x + 140) ** 2 + (z - 50) ** 2) / (2 * 28 * 28));
  } else if (MAP === 'mountain') {
    const cx = valleyX(z), d = Math.abs(x - cx), m = Math.max(0, d - 30);
    h += Math.min(75, m * 0.55) + Math.sin(x * 0.05) * Math.cos(z * 0.04) * Math.min(1, m / 30) * 9;
    h += 12 * Math.exp(-((x - cx) ** 2 + z * z) / (2 * 26 * 26));
  } else if (MAP === 'river') {
    h = 0.5 + Math.abs(h) * 0.6; const d = Math.abs(z - riverZ(x)); let bed = -2.5;
    for (const f of FORDS) bed = Math.max(bed, -2.5 + 1.35 * smooth(14, 6, Math.abs(x - f)));
    h += (bed - h) * smooth(16, 6, d);
    if (Math.abs(x - BRIDGE_X) < 3.6 && d < 19) h = Math.max(h, 0.75);
  } else if (MAP === 'ruins') { h = h * 0.5 + 5 * smooth(86, 60, Math.hypot(x, z));
  } else if (MAP === 'marsh') { h = 0.7 + Math.abs(h) * 0.4; h += (-1.75 - h) * smooth(0.5, 0.95, poolAt(x, z));
  } else if (MAP === 'forest') { h += 3 * Math.sin(x * 0.02) * Math.cos(z * 0.023);
  } else if (MAP === 'mesa') {
    h *= 0.6; for (const [mx, mz, r, mh] of MESAS) { const d = Math.hypot(x - mx, z - mz); h += mh * smooth(r + 7, r - 1, d) + (d < r ? Math.sin(x * 0.2 + mz) * Math.cos(z * 0.2) * 0.3 : 0); }
  } else if (MAP === 'snow') {
    const dl = Math.hypot(x, z); h += 7 * Math.exp(-((dl - 130) ** 2) / (2 * 35 * 35)) * (0.6 + 0.4 * Math.sin(Math.atan2(x, z) * 3));
    h += (-1.6 - h) * smooth(60, 44, dl);
  } else h += 4 * Math.exp(-((x - 90) ** 2 + (z - 20) ** 2) / (2 * 40 * 40));
  const e = Math.max(Math.abs(x), Math.abs(z)); if (e > WALL) h += (e - WALL) * 1.2;
  return h;
}
// 高さの表（1m おき）。兵の移動はこちらを使う（H を毎回計算すると1万人では重い）
let HQ = null;
function buildHQ() { const n = GW * 2 + 1; HQ = new Float32Array(n * n); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) HQ[i * n + j] = H(i - GW, j - GW); }
function Hq(x, z) { if (!HQ) return H(x, z); const n = GW * 2 + 1, fx = clamp(x + GW, 0, n - 1.001), fz = clamp(z + GW, 0, n - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, o = i * n + j;
  return (HQ[o] * (1 - v) + HQ[o + 1] * v) * (1 - u) + (HQ[o + n] * (1 - v) + HQ[o + n + 1] * v) * u; }
// 水の深さで足が鈍る（渡河）
const slowAt = (x, z) => { if (MAP !== 'river' && MAP !== 'marsh') return 1; const dep = WATER_Y - H(x, z); return dep > 0.9 ? 0.38 : dep > 0.1 ? 0.7 : 1; };
// 森の中か（森林マップ）。開戦地点の周りは切り開いてある
function forestAt(x, z) {
  if (MAP !== 'forest') return false;
  const f = Math.sin(x * 0.021 + 1.1) * Math.cos(z * 0.018 - 0.4) + 0.6 * Math.sin((x - z) * 0.013 + 2) + 0.35 * Math.sin(x * 0.05) * Math.sin(z * 0.047);
  if (f < 0.1) return false;
  for (let t = 0; t < NT; t++) { const F = teamFrame(t), cx = F.bx + F.b[0] * 30, cz = F.bz + F.b[1] * 30; if (Math.hypot(x - cx, z - cz) < 95) return false; }
  return true;
}
// ===== 陣地（軍ごとの開始位置。b=後ろ向き, l=横向き） =====
// 上から見た地形の絵（300×300、1px=2m）。戦場の地図と作戦会議の台に使う
function makeMapImage(mapId) {
  const M0 = MAP; MAP = mapId; const cv = document.createElement('canvas'); cv.width = cv.height = 300; const mctx = cv.getContext('2d'), id = mctx.createImageData(300, 300);
  for (let j = 0; j < 300; j++) for (let i = 0; i < 300; i++) { const x = i * 2 - 300, z = j * 2 - 300, h = H(x, z), hx = H(x + 2, z), hz = H(x, z + 2);
    const shade = clamp(1 + (h - hx) * 0.25 + (h - hz) * 0.25, 0.5, 1.4); const ct = Math.floor(h / 5) !== Math.floor(hx / 5) || Math.floor(h / 5) !== Math.floor(hz / 5);
    let r = 112 + h * 1.1, g = 122 + h * 0.85, b = 82 + h * 0.75;
    if (MAP === 'mesa') { r = 170 + h * 2; g = 128 + h * 1.4; b = 88 + h; } else if (MAP === 'snow') { r = 205 + h; g = 210 + h; b = 218 + h; if (h < -1) { r = 150; g = 185; b = 205; } }
    else if (MAP === 'marsh') { r = 92 + h * 4; g = 104 + h * 4; b = 76 + h * 3; }
    else if (MAP === 'forest' && forestAt(x, z)) { r *= 0.62; g *= 0.8; b *= 0.6; }
    if ((MAP === 'river' || MAP === 'marsh') && h < WATER_Y) { const dp = clamp((WATER_Y - h) / 1.8, 0, 1); r = 90 - dp * 40; g = 130 - dp * 40; b = 150 - dp * 20; }
    if (MAP === 'river' && Math.abs(x - BRIDGE_X) < 3.6 && Math.abs(z - riverZ(x)) < 19) { r = 150; g = 140; b = 125; }
    if (ct) { r *= 0.72; g *= 0.72; b *= 0.72; } const k = (j * 300 + i) * 4;
    id.data[k] = clamp(r * shade, 0, 255); id.data[k + 1] = clamp(g * shade, 0, 255); id.data[k + 2] = clamp(b * shade, 0, 255); id.data[k + 3] = 255; }
  mctx.putImageData(id, 0, 0);
  if (MAP === 'ruins') { mctx.fillStyle = '#4a443c'; for (const W of ruinWalls()) { mctx.save(); mctx.translate((W.x + 300) / 2, (W.z + 300) / 2); if (W.r) { mctx.beginPath(); mctx.arc(0, 0, W.r / 2 + 0.6, 0, 7); mctx.fill(); } else { mctx.rotate(-W.a); mctx.fillRect(-W.hl / 2, -0.9, W.hl, 1.8); } mctx.restore(); } }
  MAP = M0; return cv;
}
function teamFrame(t) {
  if (MAP === 'mountain') { const sgn = t === 0 ? 1 : -1, z = sgn * 160; return { bx: valleyX(z), bz: z, b: [0, sgn], l: [sgn, 0], face: t === 0 ? Math.PI : 0, a: t === 0 ? 0 : Math.PI }; }
  const a = TEAM_A[t], R = (NT <= 2 || COOP ? 185 : 172) - (BIG ? 40 : 0), off = TEAM_OFF[t] || 0; // 大軍は後ろの列が壁の外へ出ないよう本陣を内側へ
  return { bx: Math.sin(a) * R + Math.cos(a) * off, bz: Math.cos(a) * R - Math.sin(a) * off, b: [Math.sin(a), Math.cos(a)], l: [Math.cos(a), -Math.sin(a)], face: a + Math.PI, a };
}
function fw(t, lx, d) { const F = teamFrame(t); let x = F.bx + F.l[0] * lx + F.b[0] * d; const z = F.bz + F.l[1] * lx + F.b[1] * d; if (MAP === 'mountain') x += valleyX(z) - valleyX(F.bz); return [clamp(x, -WALL + 6, WALL - 6), clamp(z, -WALL + 6, WALL - 6)]; }
function toFrame(t, x, z) { const F = teamFrame(t); let dx = x - F.bx; const dz = z - F.bz; if (MAP === 'mountain') dx -= valleyX(z) - valleyX(F.bz); return [dx * F.l[0] + dz * F.l[1], dx * F.b[0] + dz * F.b[1]]; }
function zoneDims(t) { return MAP === 'mountain' ? { w: 26, d0: -6, d1: 85 } : { w: (t !== undefined && ZW[t]) || [0, 0, 125, 105, 88, 72][NT], d0: -8, d1: 72 }; }
// 布陣できる範囲：万軍などの大軍は広く（2軍・協力戦はマップの自陣側半分、3軍以上は1.5倍ほど）
function deployDims(t) {
  const Z = zoneDims(t); if (!BIG || MAP === 'mountain') return Z;
  const R = teamFrame(t), dist = R.bx * R.b[0] + R.bz * R.b[1], /* 中央線までの距離 */ back = Math.max(Z.d1, WALL - dist - 8);
  if (NT <= 2 || COOP) return { w: COOP && ZW[t] ? ZW[t] : WALL - 12, d0: -(dist - 6), d1: back };
  return { w: Z.w * 1.5, d0: -55, d1: back };
}
function clampDeploy(t, x, z) { const Z = deployDims(t), [lx, d] = toFrame(t, x, z); return fw(t, clamp(lx, -Z.w, Z.w), clamp(d, Z.d0, Z.d1)); }

// ===== 装備・編成（武具画面と編成画面で選ぶ） =====
const LO_KEY = 'warlord-lo';
const LO_DEF = { self: 'gothic', wpn: 'glaive', army: 'milanese', foe: 'auto', comp: DEFAULT_COMP, q: 'auto' };
// 画質：pr=描画解像度の倍率, post=光のにじみ等, sh=影の細かさ, grass=草の本数。自動は重いと解像度→にじみの順に下げる
// 細かい形で描く兵の上限（1軍あたり）と、遠くの兵を軽い人形にする距離（近くの兵の数に合わせて毎フレーム調整）
const FULL_CAP = 1400; let LODR = 60, PMAT = null, LOD_HIST = new Int32Array(256), BIG = false, HUGE = false, LOADK = 1, stepNo = 0; // BIG：兵が4000人を超える戦い（処理を間引く）
const QUAL = { high: { pr: 2, post: true, sh: 4096, soft: true, grass: 9000 }, mid: { pr: 1.25, post: true, sh: 2048, soft: true, grass: 6000 },
  low: { pr: 1, post: false, sh: 2048, soft: false, grass: 3500, lite: true },
  potato: { pr: 0.55, post: false, sh: 0, soft: false, grass: 0, lite: true, potato: true }, /* 最低：影・草・雲・土煙なし、解像度も下げる、遠くの兵は描かない */ auto: { pr: 1.5, post: true, sh: 2048, soft: true, grass: 6000 } };
let QS = QUAL.auto, usePost = true, curPR = 1, GRASS_N = 6000;
const PERF = { acc: 0, n: 0, t: 0, fps: 0 };
let LO = { ...LO_DEF };
try { Object.assign(LO, JSON.parse(localStorage.getItem(LO_KEY) || '{}')); } catch (e) {}
const validComp = c => Array.isArray(c) && c.length === 10 && c.some(q => q && TYPES[q.t]);
if (!validComp(LO.comp)) LO.comp = DEFAULT_COMP.map(q => ({ ...q }));
// 編成プリセット：自分の編成を3つまで保存して呼び出せる
if (!Array.isArray(LO.compSaves) || LO.compSaves.length !== 3) LO.compSaves = [0, 1, 2].map(k => ({ name: `編成${k + 1}`, comp: null }));
// 陣形プリセット：3つ。sq[番号] = [右へのずれ m, 将より前 m, 向き(左回り+), 陣形番号]。入っていない部隊は自動配置の位置
const PS_KEYS = ['8', '9', '0'];
if (!Array.isArray(LO.presets) || LO.presets.length !== 3) LO.presets = [{ name: '横陣', sq: {} }, { name: '鶴翼', sq: {} }, { name: '魚鱗', sq: {} }];
const saveLO = () => { try { localStorage.setItem(LO_KEY, JSON.stringify(LO)); } catch (e) {} };
const teamArmor = [], heroArmor = [], heroWpn = [];

// ===== 状態 =====
const ents = [], squads = [], arrows = [], msgs = [], heroes = [], guards = [], horses = [];
let ME = 0, player = null, scene, camera, renderer, composer, zone = null;
const aiNext = [];
let running = false, ended = false, mapOpen = false, gameT = 0, aiTimer = 3, frameNo = 0;
let phase = 'deploy', deployT = DEPLOY_T, spectate = false;
// CPUの強さ：think=作戦を考え直す間隔(秒)、atk=与えるダメージ、def=受けるダメージ、mor=士気の減りやすさ、smart=盾壁・相性・集中攻撃などの工夫
const DIFFS = { easy: { name: 'やさしい', think: 4.5, atk: 0.75, def: 1.15, mor: 1.3, smart: false }, normal: { name: 'ふつう', think: 1.8, atk: 1, def: 1, mor: 1, smart: true },
  hard: { name: 'むずかしい', think: 1.2, atk: 1.15, def: 0.9, mor: 0.8, smart: true }, oni: { name: '鬼', think: 0.9, atk: 1.3, def: 0.78, mor: 0.6, smart: true } };
let DIFF = 'normal', DFT = []; // DFT[軍] = その軍に効く強さ（人間の敵になるCPUだけ。人間と組む味方CPUは「ふつう」）
const aiTeams = new Set(), human = new Set(), elim = [], place = [], ready = new Set();
const selected = new Set();
let yaw = 0, pitch = -0.08, thirdPerson = false; const keys = {};

// ===== 空間グリッド（1万人でも速いよう、配列に並べ替えて持つ。粗い6m格子＝索敵、細かい2m格子＝押し合い・矢） =====
const GW = 300; // 盤の半分の広さ（壁の外 +15m まで入る）
class Grid {
  constructor(cs) { this.cs = cs; this.n = Math.ceil(GW * 2 / cs) + 1; this.cnt = new Int32Array(this.n * this.n + 1); this.start = new Int32Array(this.n * this.n + 1); this.items = []; this.cell = new Int32Array(0); }
  ci(x) { return clamp(Math.floor((x + GW) / this.cs), 0, this.n - 1); }
  build(list) {
    const N = list.length, n = this.n, cnt = this.cnt; cnt.fill(0); if (this.cell.length < N) this.cell = new Int32Array(N * 1.5 | 0);
    let m = 0; for (let k = 0; k < N; k++) { const e = list[k]; if (!e.alive) { this.cell[k] = -1; continue; } const c = this.ci(e.x) * n + this.ci(e.z); this.cell[k] = c; cnt[c]++; m++; }
    const st = this.start; let acc = 0; for (let c = 0; c < n * n; c++) { st[c] = acc; acc += cnt[c]; } st[n * n] = acc;
    const it = this.items; it.length = m; const fill = cnt; fill.fill(0); for (let k = 0; k < N; k++) { const c = this.cell[k]; if (c < 0) continue; it[st[c] + fill[c]++] = list[k]; }
  }
  each(x, z, r, fn) { const n = this.n, i0 = this.ci(x - r), i1 = this.ci(x + r), j0 = this.ci(z - r), j1 = this.ci(z + r), st = this.start, it = this.items;
    for (let i = i0; i <= i1; i++) { const b = i * n; for (let c = b + j0; c <= b + j1; c++) for (let k = st[c], e = st[c + 1]; k < e; k++) fn(it[k]); } }
}
const gridC = new Grid(6), gridF = new Grid(2);
function buildGrid() { gridC.build(ents); gridF.build(ents); }
function forNear(x, z, r, fn) { (r <= 2.6 ? gridF : gridC).each(x, z, r, fn); }
// 一番近い敵（押し合いと同じく配列を直接たどる）
function nearestEnemy(e, r) { let best = null, bd = r * r; const G = gridC, n = G.n, i0 = G.ci(e.x - r), i1 = G.ci(e.x + r), j0 = G.ci(e.z - r), j1 = G.ci(e.z + r), st = G.start, it = G.items, ex = e.x, ez = e.z, tm = e.team;
  for (let i = i0; i <= i1; i++) { const b = i * n; for (let c = b + j0; c <= b + j1; c++) for (let k = st[c], end = st[c + 1]; k < end; k++) { const o = it[k]; if (o.rout || ally(o.team, tm)) continue; const dx = o.x - ex, dz = o.z - ez, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = o; } } }
  return best; }
const radOf = e => e.mounted ? 0.9 : e.T.rad;

// ===== 兵士 =====
function makeEnt(team, type, x, z, squad) {
  const T = TYPES[type], arm = ARMORS[T.armorId || teamArmor[team]];
  const e = { id: ents.length, team, type, T, x, z, y: H(x, z), hp: T.hp, alive: true, face: 0, squad, cd: Math.random(), scd: Math.random() * 2, think: Math.random() * 0.3,
    anim: 0, animDur: 0.5, spd: 0, target: null, phase: Math.random() * 6, sx: x, sz: z, seen: false, kills: 0, lastHurt: -99, deadT: 0,
    def: arm.def, spdMul: arm.spd, wpn: T.wpn, swing: WEAPON_SWING[T.wpn] || 'diag', shieldKind: T.shield === 'set' ? arm.shield : T.shield || null, mounted: !!T.mounted, scale: 1,
    stat: { dmg: T.dmg, range: T.range, cd: T.cd } };
  if (e.mounted) e.h = { id: ents.length, x, y: e.y, z, face: e.face, spd: 0, cyc: Math.random(), alive: true, deadT: 0 };
  ents.push(e); return e;
}
function setHero(e, t) {
  const W = WEAPONS[heroWpn[t]], arm = ARMORS[heroArmor[t]];
  Object.assign(e, { W, wpn: heroWpn[t], swing: WEAPON_SWING[heroWpn[t]], shieldKind: W.shield ? arm.shield : null, def: arm.def, spdMul: arm.spd, scale: 1.05, hitAt: 0,
    stat: { dmg: W.dmg, range: W.range, cd: W.cd } });
  if (W.spd) e.spdMul *= W.spd; // 軽い武器は身軽
  if (W.cmd) e.spdMul *= 0.6; // 指揮に専念する将は鎧の重い年寄り：逃げ足は遅い
}
class Squad {
  constructor(team, type, x, z, face, num, n) {
    Object.assign(this, { idx: squads.length, team, type, T: TYPES[type], num, ax: x, az: z, tx: x, tz: z, face, mode: 'hold', form: 'line', tface: null, members: [], alive: [], pending: 0, cx: x, cz: z, moving: false, engaged: 0, full: n, home: { lx: 0, d: 0 }, escort: false, reinfT: 0, mor: 100, fleeT: 0, hidT: -99, ambT: -99 });
    squads.push(this);
    for (let i = 0; i < n; i++) this.members.push(makeEnt(team, type, x, z, this));
    this.alive = this.members.slice(); this.snap();
  }
  derive() { // cx,cz = 本隊（隊の位置の近くにいる兵）の中心。合流途中の援軍など離れた兵は入れない
    const al = this.alive = this.members.filter(m => m.alive); if (!al.length) return al; let cx = 0, cz = 0, bx = 0, bz = 0, nb = 0;
    let nr = 0; for (const m of al) { cx += m.x; cz += m.z; if (m.rj) { nr++; continue; } if (Math.abs(m.x - this.ax) + Math.abs(m.z - this.az) < 34) { bx += m.x; bz += m.z; nb++; } }
    if (nb && nb >= (al.length - nr) * 0.3) { this.cx = bx / nb; this.cz = bz / nb; } else { this.cx = cx / al.length; this.cz = cz / al.length; } this.bodyN = nb; return al; }
  // 布陣中：兵をその場の隊形の位置へ並べる
  snap() { this.derive(); this.layout(); for (const m of this.alive) { m.x = m.sx; m.z = m.sz; m.y = H(m.x, m.z); m.face = this.face; m.spd = 0; if (m.h) { m.h.x = m.x; m.h.z = m.z; m.h.y = m.y; m.h.face = m.face; } } this.cx = this.ax; this.cz = this.az; }
  followPoint() { // 護衛：将の後ろに並ぶ（護衛が複数なら左右に分かれる）
    const h = heroes[this.team], fl = squads.filter(s => s.team === this.team && s.mode === 'follow' && s.alive.length), k = Math.max(0, fl.indexOf(this)), n = fl.length;
    const off = k - (n - 1) / 2, lat = off * 15, back = 9 + Math.abs(off) * 3, f = h.face, fx = Math.sin(f), fz = Math.cos(f), rx = -Math.cos(f), rz = Math.sin(f);
    return [h.x - fx * back + rx * lat, h.z - fz * back + rz * lat];
  }
  update(dt) {
    const al = this.derive();
    // 援軍：兵が4分の1を切ると、しばらくして本陣から補充が来る（将が生きている限り）
    if (RULE !== 'loss' && !elim[this.team] && this.mode !== 'rout' && al.length < this.full * 0.25) { if (!this.reinfT) this.reinfT = gameT + REINF_T; else if (gameT >= this.reinfT) { reinforce(this); return; } } else this.reinfT = 0;
    if (!al.length || this.mode === 'rout') return;
    // 士気：落ち着いていれば回復、将のそばだと早く回復。低いと攻撃と足が鈍る（命令なしに逃げることはない）
    {
      const h = heroes[this.team], nearH = h && h.alive && Math.hypot(h.x - this.cx, h.z - this.cz) < 30;
      const aura = genNear(this.team, this.cx, this.cz) ? 2.5 : 0; // 総大将の旗が見える所では兵が落ち着く
      if (this.engaged < 0.05) this.mor = Math.min(100, this.mor + ((nearH ? 4.5 : 1.5) + aura) * dt); else if (nearH || aura) this.mor = Math.min(100, this.mor + (nearH ? 1.2 : 0.8) * dt);
      if (this.mor <= 0) { this.mor = 0; breakSquad(this); }
      else if (this.broke && this.mor >= 40) { this.broke = false; teamLog(this.team, `第${this.num}隊(${this.T.name})が士気を取り戻した`, '#9f9'); }
    }
    if (this.mode !== 'retreat') this.wd = null;
    if (this.mode === 'retreat' && this.wd) { this.tx = this.wd.x; this.tz = this.wd.z; this.tface = this.wd.face; } // 騎兵の離脱（CPU）：いったん走り抜けて間合いを取り、突撃し直す
    else if (this.mode === 'retreat') { const [hx, hz] = fw(this.team, this.home.lx * 0.6, zoneDims(this.team).d1 - 8); this.tx = hx; this.tz = hz; this.tface = teamFrame(this.team).face; } // 撤退：本陣へ（交戦中でも振り切って下がる）
    if (this.mode === 'follow') { const h = heroes[this.team]; if (h.alive && !h.squad) { const [nx, nz] = this.followPoint(); if (Math.hypot(nx - this.tx, nz - this.tz) > 3) { this.tx = nx; this.tz = nz; } this.tface = h.face; } }
    const dx = this.tx - this.ax, dz = this.tz - this.az, d = Math.hypot(dx, dz);
    this.moving = d > 1.5;
    let eng = 0; for (const m of al) if (m.target && !m.T.shoot && Math.abs(m.target.x - m.x) + Math.abs(m.target.z - m.z) < 7) eng++;
    this.engaged = eng / al.length;
    if (d > 0.5) {
      const lag = Math.hypot(this.cx - this.ax, this.cz - this.az);
      let sp = this.T.speed * 0.8 * morSpd(this) * (al[0].spdMul || 1) * (FORMS[this.form] || FORMS.line).spd * slowAt(this.ax, this.az);
      if (this.mode === 'follow') sp *= 1.35;
      const ah = H(this.ax + dx / d * 2, this.az + dz / d * 2), y0 = H(this.ax, this.az); sp *= clamp(1 - (ah - y0) / 2 * 1.1, 0.35, 1.2);
      if (this.mode === 'flee') sp *= 1.3;
      else if (this.mode === 'retreat') sp *= 1.5;
      else { this.wdraw = false;
        if (this.engaged > 0.25 && this.mode !== 'charge') { let ex = 0, ez = 0; for (const m of al) if (m.target && !m.T.shoot) { ex += m.target.x - m.x; ez += m.target.z - m.z; }
          if (ex * dx + ez * dz > 0) sp = 0; else { sp *= 0.75; this.wdraw = true; } } // 敵の方へ進む移動は斬り合いで止まる。敵から離れる移動なら、斬り合いを切り上げて下がる
        if (this.mode !== 'charge' && lag > 10 && !this.wdraw) sp *= 0.25; } // 敵の方へ進む移動は斬り合いで止まる。敵から離れる移動なら、戦いながら下がる
      const st = Math.min(d, sp * dt); this.ax += dx / d * st; this.az += dz / d * st;
      if (d > 3) this.face = lerpAngle(this.face, Math.atan2(dx, dz), dt * 2.5);
    } else if (this.mode === 'move' || this.mode === 'charge') this.mode = 'hold';
    else if (this.mode === 'retreat') { this.mode = 'hold'; if (!this.wd) teamLog(this.team, `第${this.num}隊(${this.T.name})が本陣まで撤退した`, '#9f9'); }
    if (!this.moving && this.tface !== null) this.face = lerpAngle(this.face, this.tface, dt * 1.6);
    this.layout();
  }
  layout() {
    const al = this.alive, n = al.length; if (!n) return;
    const sl = formSlots(this.form, this.type, n, this.T.sp);
    if (al[0].type === 'hero' && n > 2) { let mx = 0, mz = 0; for (const p of sl) { mx += p[0]; mz += p[1]; } mx /= n; mz /= n; let k = 0, bd = 1e9; sl.forEach((p, i) => { const d = Math.hypot(p[0] - mx, p[1] - mz); if (d < bd) { bd = d; k = i; } }); [sl[0], sl[k]] = [sl[k], sl[0]]; } // 将は護衛隊の真ん中（兵に囲まれる）
    const c = Math.cos(this.face), s = Math.sin(this.face);
    for (let i = 0; i < n; i++) { const [lx, lz] = sl[i]; al[i].sx = this.ax + c * lx + s * lz; al[i].sz = this.az - s * lx + c * lz; }
  }
}
// 士気を削る（将が率いる隊は崩れにくい）
function shake(s, v) { if (!s || s.mode === 'rout' || s.mode === 'flee') return; const h = s.members[0]; if (genNear(s.team, s.cx, s.cz)) v *= 0.65; if (s.mode === 'retreat') v *= 0.25; /* 命令での撤退は隊列を保って下がるので崩れにくい */ s.mor = Math.max(0, s.mor - v * (DFT[s.team] ? DFT[s.team].mor : 1) * (h && h.type === 'hero' && h.alive ? 0.4 : 1)); }
function breakSquad(s) { // 士気が尽きた：逃げはしないが、攻撃も足も大きく鈍る
  if (s.broke) return; s.broke = true;
  teamLog(s.team, `第${s.num}隊(${s.T.name})の士気が尽きた！ 攻撃も足も鈍っている（将が近くに行くか、下げて休ませよう）`, '#f86');
  for (let t = 0; t < NT; t++) if (!ally(t, s.team) && human.has(t) && s.alive.some(m => m.seen || t !== ME)) teamLog(t, `${TEAM_NAME[s.team]}軍の${s.T.name}の士気が尽きた！ 攻めどきだ`, '#fd8');
  for (const o of squads) if (o !== s && o.team === s.team && o.alive.length && Math.hypot(o.cx - s.cx, o.cz - s.cz) < 35) shake(o, 8); // 隣の動揺が広がる
}
// 士気による強さ：60以上なら全力、0で攻撃力 半分・足 0.65倍
const morAtk = s => !s || s.mor >= 60 ? 1 : 0.5 + 0.5 * Math.max(0, s.mor) / 60, morSpd = s => !s || s.mor >= 60 ? 1 : 0.65 + 0.35 * Math.max(0, s.mor) / 60;
// 1秒ごと：敵のどの陣営からも見えていない部隊を記録（そこから襲うと奇襲になる）
let morT = 0;
function moraleTick(dt) {
  morT -= dt; if (morT > 0) return; morT = 1;
  const sides = [...new Set(SIDE.slice(0, NT).filter((x, t) => !elim[t]))], sp = new Map(sides.map(x => [x, spotters(SIDE.indexOf(x))]));
  for (const s of squads) { if (!s.alive.length) continue; const pt = { x: s.cx, z: s.cz, y: H(s.cx, s.cz) }; let seen = false;
    for (const [x, list] of sp) if (x !== SIDE[s.team] && canSee(list, pt)) { seen = true; break; }
    if (!seen && !s.moving && forestAt(s.cx, s.cz)) s.hidT = gameT; } // 森でじっと潜んでいる間だけ（そこから飛び出すと奇襲）
}
function reinforce(s) {
  s.reinfT = 0; const [bx, bz] = fw(s.team, s.home.lx * 0.5, zoneDims(s.team).d1 - 10), F = teamFrame(s.team); let n = 0; const wiped = !s.alive.length;
  if (wiped) { // 全滅していた隊：本陣から、隊が最後にいた場所（命令の行き先）へ向かう。護衛なら将のもとへ
    const gx = s.mode === 'move' || s.mode === 'charge' ? s.tx : s.ax, gz = s.mode === 'move' || s.mode === 'charge' ? s.tz : s.az, back = s.mode === 'retreat' || Math.hypot(gx - bx, gz - bz) < 15;
    s.ax = bx; s.az = bz; s.face = F.face; s.tface = null; if (s.mode !== 'follow') { s.tx = back ? bx : gx; s.tz = back ? bz : gz; s.mode = back ? 'hold' : 'move'; } }
  for (const m of s.members) { if (m.alive || m.gone || m.type === 'hero') continue;
    Object.assign(m, { alive: true, hp: m.T.hp, x: bx + (Math.random() - 0.5) * 12, z: bz + (Math.random() - 0.5) * 12, deadT: 0, settled: false, target: null, anim: 0, face: F.face, mounted: !!m.T.mounted, hitAge: 9, rj: !wiped }); // rj=前線の隊へ合流中
    m.y = H(m.x, m.z); if (m.h) Object.assign(m.h, { alive: true, deadT: 0, x: m.x, z: m.z, y: m.y }); n++; }
  s.mor = Math.max(s.mor, 70); s.derive(); if (n) teamLog(s.team, `第${s.num}隊(${s.T.name})に援軍 ${n}人が本陣に到着 → ${wiped ? (s.mode === 'move' ? '前線へ向かう' : s.mode === 'follow' ? '将のもとへ向かう' : '本陣で待機') : '前線の隊へ合流しに行く'}`, '#9cf');
}
// 自動の初期配置（編成の順に、大楯・盾を中央、弓を後ろ、騎兵を両翼、護衛を将のそばへ）
function autoLayout(list, Z, mid) { // mid=CPUの軍：護衛（将）を軍の真ん中に置く
  const pos = new Array(list.length), W = Z.w, gap = 5, dim = q => formDims(q.form || 'line', q.type, q.n, TYPES[q.type].sp);
  const front = [], arch = [], cav = [], esc = []; const pri = { pavise: 0, shield: 1, spear: 2, inf: 3, guard: 4 };
  list.forEach((q, i) => { if (q.esc) esc.push(i); else if (q.type === 'archer') arch.push(i); else if (q.type === 'cav') cav.push(i); else front.push(i); });
  front.sort((a, b) => pri[list[a].type] - pri[list[b].type] || a - b);
  const rows = []; let cur = [], curW = 0;
  for (const i of front) { const w = dim(list[i]).w; if (cur.length && curW + gap + w > W * 2 - 24) { rows.push(cur); cur = []; curW = 0; } curW += (cur.length ? gap : 0) + w; cur.push(i); }
  if (cur.length) rows.push(cur);
  let d = 0, maxW = 0, ri = 0; const total = rows.length + (arch.length ? 1 : 0), cut = Math.max(1, Math.floor(total / 2)), zb = esc.length && mid;
  const placeEsc = () => { let dep = 0; esc.forEach((i, k) => { const D = dim(list[i]); pos[i] = [(k - (esc.length - 1) / 2) * (D.w + 6), d + 2]; dep = Math.max(dep, D.d); }); d += dep + 8; };
  for (const r of rows) { if (zb && ri++ === cut) placeEsc(); const ord = []; r.forEach((i, k) => k % 2 ? ord.push(i) : ord.unshift(i));
    const tw = ord.reduce((t, i) => t + dim(list[i]).w + gap, -gap); maxW = Math.max(maxW, tw); let x = -tw / 2, dep = 0;
    for (const i of ord) { const D = dim(list[i]); pos[i] = [x + D.w / 2, d]; x += D.w + gap; dep = Math.max(dep, D.d); } d += dep + 6; }
  if (zb && cut >= rows.length) placeEsc();
  if (arch.length) { const tw = arch.reduce((t, i) => t + dim(list[i]).w + gap * 2, -gap * 2); let x = -Math.min(tw, W * 2) / 2, dep = 0;
    for (const i of arch) { const D = dim(list[i]); pos[i] = [x + D.w / 2, d + 4]; x += D.w + gap * 2; dep = Math.max(dep, D.d); } d += dep + 10; }
  cav.forEach((i, k) => { const D = dim(list[i]), side = k % 2 ? 1 : -1, lvl = Math.floor(k / 2);
    pos[i] = W < 60 ? [side * W * 0.4, d + lvl * (D.d + 6)] : [side * (maxW / 2 + 10 + D.w / 2), 6 + lvl * (D.d + 8)]; });
  if (!zb) esc.forEach((i, k) => { const D = dim(list[i]); pos[i] = [(k - (esc.length - 1) / 2) * (D.w + 6), Z.d1 - 20]; });
  return pos.map((p, i) => { const D = dim(list[i]); return [clamp(p[0], -W + Math.min(W, D.w / 2), W - Math.min(W, D.w / 2)), clamp(p[1], Z.d0, Z.d1)]; });
}
function spawnArmy(t, lo, ai) {
  const comp = validComp(lo.comp) ? lo.comp : DEFAULT_COMP, Z = BIG ? { ...zoneDims(t), w: deployDims(t).w } : zoneDims(t), F = teamFrame(t), mul = armyMul(t); // 大軍は横に広く並べて始める
  const list = []; comp.forEach((c, i) => { if (c && TYPES[c.t] && c.t !== 'hero') list.push({ type: c.t, esc: !!c.esc, num: (i + 1) % 10, n: Math.max(4, Math.round(TYPES[c.t].n * mul)), form: c.t === 'cav' ? 'wedge' : 'line' }); });
  if (ai && !list.some(q => q.esc)) list.push({ type: 'guard', esc: true, num: '衛', n: Math.round(12 * Math.max(1, mul * 0.75)), form: 'line' });
  const pos = autoLayout(list, Z, ai), [hx, hz] = fw(t, 0, Z.d1 - 6);
  const hero = makeEnt(t, 'hero', hx, hz, null); hero.face = F.face; setHero(hero, t); heroes[t] = hero;
  list.forEach((q, k) => { const [x, z] = fw(t, pos[k][0], pos[k][1]); const s = new Squad(t, q.type, x, z, F.face, q.num, q.n); s.home = { lx: pos[k][0], d: pos[k][1] }; s.form = q.form; if (q.esc) { s.escort = true; s.mode = 'follow'; } s.snap(); });
  if (ai) { // CPUの将は軍の真ん中で護衛に囲まれる
    let g = squads.find(s => s.team === t && s.escort);
    if (!g) { const [x, z] = fw(t, 0, Z.d1 - 14); g = new Squad(t, 'guard', x, z, F.face, '衛', Math.round(12 * Math.max(1, mul * 0.75))); }
    hero.squad = g; g.members.unshift(hero); g.mode = 'hold'; g.escort = true; guards[t] = g; g.snap();
    if (COOP && isGen(t) && !ally(t, 0)) { horses[t] = { id: t, x: hero.x, z: hero.z, y: hero.y, face: hero.face, spd: 0, cyc: 0, alive: true, team: t }; hero.mounted = true; } // 敵の総大将は馬に乗る
  } else horses[t] = { id: t, x: hx + 1.5, z: hz, y: H(hx + 1.5, hz), face: F.face, spd: 0, cyc: 0, alive: true, team: t };
}
// 1軍の人数の倍率。協力戦は陣営ごとに分け合い、敵側は「敵の兵力」倍
// 全軍の合計が約1.1万人を超えないように縮める（万軍で協力戦×3倍などのとき）。倍率1 ≒ 1軍 約194人
const MUL_MAX = 120, capMul = sum => Math.min(1, MUL_MAX / sum);
function armyMul(t) {
  if (!COOP) { const m = SIZE * (NT <= 2 ? 1 : 2.3 / NT); return m * capMul(m * NT); }
  const A = SIDE.slice(0, NT).filter(x => x === SIDE[0]).length, mine = SIZE * (A <= 1 ? 1 : 1.3), k = capMul(mine * (1 + ODDS)); // 味方陣営の合計
  return (ally(t, 0) ? mine / A : mine * ODDS / (NT - A)) * k; // 敵陣営の合計＝味方の合計×倍率
}
// 人が操作していた軍をCPUに任せる（回線が切れたとき）
function cpuTakeover(t) {
  if (aiTeams.has(t)) return; aiTeams.add(t); human.delete(t); const h = heroes[t];
  if (h.alive && !h.squad) { let g = squads.filter(s => s.team === t && s.alive.length).sort((a, b) => Math.hypot(a.cx - h.x, a.cz - h.z) - Math.hypot(b.cx - h.x, b.cz - h.z))[0];
    if (g) { h.squad = g; g.members.unshift(h); guards[t] = g; g.mode = 'hold'; h.mounted = false; } }
}

// ===== ログ =====
const logs = [];
function log(t, c = '#eee') { logs.push({ t, c }); if (logs.length > 7) logs.shift(); $('log').innerHTML = logs.map(l => `<div style="color:${l.c}">${l.t}</div>`).join(''); }
function teamLog(t, text, c) { if (t === ME || t === -1) log(text, c); if (NET.mode === 'host' && (t === -1 || human.has(t))) pushEv(['log', text, c, t]); }

// ===== 効果音（WebAudio で合成） =====
// ===== 戦闘 =====
function dealDamage(a, b, base, ranged, pierce, raw) {
  if (!b.alive) return; const fx = Math.sin(b.face), fz = Math.cos(b.face), dx = a.x - b.x, dz = a.z - b.z, Ln = Math.hypot(dx, dz) || 1, front = (fx * dx + fz * dz) / Ln > 0.35;
  let parried = false, bled = false, d = base; const amb = !raw && !!(a.squad && b.squad && gameT - a.squad.hidT < 10 && a.squad.mode !== 'flee'); // 見えていなかった隊からの奇襲
  if (!raw) { d = base * (DFT[a.team] ? DFT[a.team].atk : 1) * (DFT[b.team] ? DFT[b.team].def : 1); if (a.squad && a.type !== 'hero') d *= morAtk(a.squad); // 士気が低いと攻撃が弱い
  if (amb && !ranged) d *= 1.3;
  if (!ranged) {
    if ((b.type === 'cav' || b.mounted) && a.T.vsCav) d *= a.T.vsCav;
    if (a.T.charge && a.spd > 6) { const bf = b.squad && b.squad.form; d *= (bf === 'block' || bf === 'shieldwall') ? 1.3 : a.T.charge * (a.squad && a.squad.form === 'wedge' ? 1.25 : 1); }
    if (b.squad && b.squad.form === 'column') d *= 1.15;
    if (a.y - b.y > 1.2) d *= 1.25;
    const cut = a.type === 'hero' ? a.W && a.W.cut : a.T.cut; // 刀：鎧の薄い相手は深く斬り、板金鎧には通りにくい
    if (cut) d *= b.T.armor ? 0.8 : b.T.light || (b.def || 1) >= 0.7 ? cut : 1;
  }
  const bform = b.squad && b.type !== 'hero' ? b.squad.form : null;
  if (ranged && bform === 'loose') d *= 0.5;
  if (front) {
    if (b.T.armor && !pierce) d *= ranged ? 0.15 : 0.45;
    if (b.T.big) { d *= ranged ? 0.4 : 0.75; if (a.T && a.T.charge) d *= 0.5; }
    if (bform === 'shieldwall') d *= ranged ? 0.3 : 0.6;
    if (!ranged && b.shieldKind && b.type !== 'hero' && Math.random() < (bform === 'shieldwall' ? 0.5 : b.T.big ? 0.45 : 0.3) * (a.type === 'hero' ? 0.5 : 1)) { d *= pierce ? 0.6 : 0.25; parried = true; b.blockAge = 0; }
    if (b.type === 'hero' && isGen(b.team)) d *= 0.7; // 総大将は鍛え方がちがう
    if (b.type === 'hero' && b.blocking) d *= b.W ? (ranged ? Math.min(0.3, b.W.block) : b.W.block) : 0.3;
  }
  const df = b.def || 1; d *= pierce ? 1 - (1 - df) * 0.35 : df;
  if (b.type === 'hero' && b.W && b.W.cmd) d *= 1.6; // 戦えない将は打たれ弱い
  const bc = ranged ? 0 : a.type === 'hero' ? a.W && a.W.bleed : a.T && a.T.bleed; // 刀：一定の確率で出血（その一太刀は大ダメージ＋しばらく血が流れる）
  if (bc && !parried && d > 2 && Math.random() < bc) { bled = true; d *= 1.8; addBleed(a, b, d * 0.5); }
  }
  b.hp -= d;
  const BS = b.squad; if (BS && b.type !== 'hero' && phase === 'battle') { // 士気：横や後ろから、突撃、将の斬り込み、奇襲、損害で下がる
    let m = ranged ? 0.12 : 0; if (!front && !ranged) m += d * 0.06; if (!ranged && a.T && a.T.charge && a.spd > 6) m += 1.2; if (a.type === 'hero' && !ranged) m += 0.6;
    if (b.hp <= 0) m += 100 / BS.full * (front ? 1 : 1.6);
    if (amb && gameT > BS.ambT) { BS.ambT = gameT + 25; m += 35; teamLog(b.team, `伏兵だ！ 第${BS.num}隊(${BS.T.name})が奇襲を受けた`, '#f86'); teamLog(a.team, `奇襲成功！ 敵の${BS.T.name}が浮き足立った`, '#fd8'); }
    if (m) shake(BS, m); }
  if (raw) { if (b.hp <= 0) { b.hp = 0; b.alive = false; b.target = null; b.deadT = 0; if (b.h) { b.h.alive = false; b.h.deadT = 0; b.mounted = false; } if (a.type === 'hero') a.kills++; if (b.type === 'hero') { b.killer = a.team ?? -1; b.mounted = false; } } if (b === player) hurtFx(d * 2); return; }
  if (!parried && d > 2) { b.hitAge = 0; b.hitSide = (fx * dz - fz * dx) > 0 ? 1 : -1; }
  if (b.type === 'hero') { b.lastHurt = gameT; if (b === player) { hurtFx(d); CAM.shake = Math.min(0.6, CAM.shake + d / 60); } }
  if (a === player && !ranged) { CAM.hitstop = Math.max(CAM.hitstop, bled ? 0.12 : d > 30 ? 0.085 : 0.05); CAM.kick = Math.min(1, CAM.kick + (bled ? 0.8 : 0.5)); if (bled) bleedMark(); }
  if (bled && Math.hypot(b.x - camera.position.x, b.z - camera.position.z) < 60) FX.spark(b.x - dx / Ln * 0.3, b.y + (b.mounted ? 2.1 : 1.25), b.z - dz / Ln * 0.3, 18, BLOOD);
  if (Math.hypot(b.x - camera.position.x, b.z - camera.position.z) < 60) { FX.spark(b.x - dx / Ln * 0.3, b.y + (b.mounted ? 2.1 : 1.25), b.z - dz / Ln * 0.3, ranged ? 3 : parried ? 12 : 7); SFX.hit(b.x, b.y, b.z, ranged ? (b.T.armor || (b.def || 1) < 0.8 ? 'ting' : 'arrow') : parried ? 'wood' : (b.T.armor || (b.def || 1) < 0.8 || b.type === 'hero') ? (Math.random() < 0.35 ? 'clang' : 'clank') : 'flesh', d > 25); if (false) SFX.thud(b.x, b.z, 0.5); }
  if (b.hp <= 0) { if (Math.random() < 0.4) SFX.grunt(b.x, b.y, b.z, b.type === 'archer'); b.hp = 0; b.alive = false; b.target = null; b.deadT = 0; if (b.h) { b.h.alive = false; b.h.deadT = 0; b.mounted = false; } if (a.type === 'hero') a.kills++;
    if (b.type === 'hero') { b.killer = a.team ?? -1; if (b.mounted) { b.mounted = false; } } }
}
// 出血：3秒かけて total のダメージを0.5秒ごとに与える。重ねがけは長いほう・多いほうに更新
const bleeds = [], BLOOD = [0.9, 0.06, 0.04];
function addBleed(a, b, total) { const o = bleeds.find(q => q.b === b); if (o) { o.left = Math.max(o.left, total); o.t = 3; o.a = a; return; } bleeds.push({ a, b, left: total, t: 3, tick: 0.5 }); }
function tickBleed(dt) { for (let i = bleeds.length - 1; i >= 0; i--) { const q = bleeds[i]; if (!q.b.alive) { bleeds.splice(i, 1); continue; } q.tick -= dt; q.t -= dt;
  if (q.tick <= 0) { q.tick += 0.5; const n = Math.max(1, Math.round(q.t / 0.5) + 1), d = q.left / n; q.left -= d; dealDamage(q.a, q.b, d, true, true, true); if (Math.hypot(q.b.x - camera.position.x, q.b.z - camera.position.z) < 50) FX.spark(q.b.x, q.b.y + (q.b.mounted ? 1.9 : 1.1), q.b.z, 4, BLOOD); }
  if (q.t <= 0 || q.left <= 0.05) bleeds.splice(i, 1); } }
function bleedMark() { const el = $('bleedm'); if (!el) return; el.style.transition = 'none'; el.style.opacity = 1; el.style.transform = 'translate(-50%,-50%) scale(1.25)'; requestAnimationFrame(() => { el.style.transition = 'opacity .5s .25s, transform .25s'; el.style.opacity = 0; el.style.transform = 'translate(-50%,-50%) scale(1)'; }); }
function hurtFx(d) { $('dmg').style.boxShadow = `inset 0 0 160px rgba(160,0,0,${clamp(d / 25, 0.25, 0.85)})`; }
function fireArrow(e, t) {
  const sy = e.y + 1.5, tx = t.x + (Math.random() - 0.5) * 3.5, tz = t.z + (Math.random() - 0.5) * 3.5, ty = H(tx, tz) + 1;
  const dx = tx - e.x, dz = tz - e.z, dist = Math.hypot(dx, dz), tt = Math.max(0.3, dist / 32);
  const a = { x: e.x, y: sy, z: e.z, vx: dx / tt, vz: dz / tt, vy: (ty - sy) / tt + 0.5 * 9.8 * tt, team: e.team, dmg: e.T.arrowDmg * morAtk(e.squad) * (forestAt(t.x, t.z) ? 0.5 : 1), stuck: 0 };
  arrows.push(a); if (NET.mode === 'host') NET.newArrows.push(a); SFX.bow(e.x, e.z);
}
// 将の弓：狙った向きに速い矢を放つ（鎧を貫く）
function fireHeroArrow(h, dir, pw = 1) {
  const fp = h === player && !thirdPerson, sx = fp ? camera.position.x + dir.x * 0.6 : h.x + dir.x * 0.5, sy = fp ? camera.position.y - 0.05 + dir.y * 0.6 : h.y + (h.mounted ? 2.5 : 1.55), sz = fp ? camera.position.z + dir.z * 0.6 : h.z + dir.z * 0.5, v = 36 + 46 * pw;
  const a = { x: sx, y: sy, z: sz, vx: dir.x * v, vy: dir.y * v + 1.2, vz: dir.z * v, team: h.team, dmg: h.W.dmg * (0.5 + 0.5 * pw), stuck: 0, src: h, pierce: true };
  arrows.push(a); if (NET.mode === 'host') NET.newArrows.push(a); SFX.bow(h.x, h.z);
}
// 弓：押している間引き絞り（タメ）、離すと放つ。引きが浅いと弱く近くに落ちる
const BOW_K0 = 0.22, BOW_KF = 0.55, BOW_REL = 0.62;
function bowDraw() { const p = player; if (p.cd > 0 || !p.alive || ended || p.drawing || p.anim > 0.05 || mapOpen) return; p.drawing = true; p.drawT = 0; p.animDur = 1; p.anim = 1; if (NET.mode === 'guest') pushEv(['a']); }
function bowTick(dt) { const p = player; if (!p.drawing) return; if (!p.alive || ended || mapOpen) { p.drawing = false; p.anim = 0; return; }
  p.drawT += dt; p.animDur = 1; p.anim = 1 - Math.min(BOW_KF, p.drawT * 0.85); }
function bowLoose() { const p = player; p.drawing = false; const k = 1 - p.anim, pw = clamp((k - BOW_K0) / (BOW_KF - BOW_K0), 0, 1);
  if (pw < 0.2) { p.anim = Math.min(p.anim, 0.15); return; } // ほとんど引いていない：つがえ直すだけ
  p.anim = 1 - BOW_REL; p.cd = 0.3; heroBowShot(p, pw); }
function heroBowShot(h, pw = 1) { // 放つ瞬間：自分はカメラの向き、ゲストはホストへ向きを送る
  const d = new THREE.Vector3(); camera.getWorldDirection(d);
  if (NET.mode === 'guest') pushEv(['s', Math.round(d.x * 1000), Math.round(d.y * 1000), Math.round(d.z * 1000), Math.round(pw * 100)]); else fireHeroArrow(h, d, pw);
  VM.shot = 1; CAM.kick = Math.min(1, CAM.kick + 0.25);
}
function updateArrows(dt, visualOnly) {
  for (let i = arrows.length - 1; i >= 0; i--) { const a = arrows[i];
    if (a.stuck > 0) { a.stuck -= dt; if (a.stuck <= 0) arrows.splice(i, 1); continue; }
    const ns = Math.max(1, Math.ceil(Math.hypot(a.vx, a.vz) * dt / 0.5)), sdt = dt / ns; let hit = null; // 速い矢はすり抜けないよう細かく進める
    for (let k = 0; k < ns && !hit; k++) { a.vy -= 9.8 * sdt; a.x += a.vx * sdt; a.y += a.vy * sdt; a.z += a.vz * sdt;
      if (!visualOnly) forNear(a.x, a.z, 1, o => { if (hit || ally(o.team, a.team) || !o.alive || o === a.src) return; if (Math.abs(o.x - a.x) < 0.6 && Math.abs(o.z - a.z) < 0.6 && a.y > o.y && a.y < o.y + (o.mounted ? 2.9 : 2.0)) hit = o; }); }
    if (hit) { const att = { x: a.x - a.vx, z: a.z - a.vz, y: a.y, T: {}, team: a.team, type: a.src ? 'hero' : undefined, kills: 0 };
      let head = false; if (a.src) { const v2 = a.vx * a.vx + a.vz * a.vz || 1, tc = ((hit.x - a.x) * a.vx + (hit.z - a.z) * a.vz) / v2, yc = a.y + a.vy * tc - hit.y - (hit.mounted ? 0.72 : 0), side = Math.abs((hit.x - a.x) * a.vz - (hit.z - a.z) * a.vx) / Math.sqrt(v2); head = side < 0.32 && yc > 1.5 && yc < 2.15; } // 将の矢が頭に当たれば一撃
      dealDamage(att, hit, head ? 1e6 : a.dmg, true, a.pierce); if (head) teamLog(a.team, 'ヘッドショット！', '#ff6a4a'); if (a.src && a.src === player && head) { const el = $('hitm'); el.style.color = '#ff4020'; setTimeout(() => { el.style.color = ''; }, 250); }
      if (a.src) { a.src.kills = (a.src.kills || 0) + att.kills; if (a.src === player) { const el = $('hitm'); el.style.opacity = 1; setTimeout(() => el.style.opacity = 0, 120); } }
      arrows.splice(i, 1); continue; }
    if (!a.wz && camera && Math.abs(a.x - camera.position.x) < 7 && Math.abs(a.z - camera.position.z) < 7 && Math.abs(a.y - camera.position.y) < 5) { a.wz = 1; SFX.whiz(a.x, a.y, a.z); }
    if (a.y < H(a.x, a.z) + (WM ? wallTop(a.x, a.z) : 0)) { a.stuck = 8; SFX.thunk(a.x, a.y, a.z); if (Math.random() < 0.35 && Math.abs(a.x - camera.position.x) < 60 && Math.abs(a.z - camera.position.z) < 60) FX.dust(a.x, a.y, a.z, 0.3); if (arrows.length > 700) arrows.splice(i, 1); }
  }
}
function moveEnt(e, gx, gz, maxS, dt, faceMove) {
  let dx = gx - e.x, dz = gz - e.z; const d = Math.hypot(dx, dz); let desired = 0;
  if (d > 0.25) { dx /= d; dz /= d; desired = Math.min(maxS, d * 2.5); const ah = Hq(e.x + dx * 1.5, e.z + dz * 1.5); desired *= clamp(1 - (ah - e.y) / 1.5 * 1.1, 0.35, 1.25) * (MAP === 'river' || MAP === 'marsh' ? slowAt(e.x, e.z) : 1); } else { dx = 0; dz = 0; }
  const acc = e.mounted ? 6 : 12;
  e.spd = Math.max(0, e.spd + clamp(desired - e.spd, -acc * 1.5 * dt, acc * dt));
  let vx = dx * e.spd, vz = dz * e.spd; const r0 = radOf(e);
  if (BIG && (stepNo + e.id) & 1 && e.pvx !== undefined) { vx += e.pvx; vz += e.pvz; } // 大軍：押し合いは1フレームおきに計算し、間は前の値を使う
  else { const vx0 = vx, vz0 = vz; const G = gridF, n = G.n, i0 = G.ci(e.x - 1.9), i1 = G.ci(e.x + 1.9), j0 = G.ci(e.z - 1.9), j1 = G.ci(e.z + 1.9), st = G.start, it = G.items, ex = e.x, ez = e.z;
    for (let i = i0; i <= i1; i++) { const b = i * n; for (let c = b + j0; c <= b + j1; c++) for (let k = st[c], end = st[c + 1]; k < end; k++) { const o = it[k]; if (o === e) continue;
      const sx = ex - o.x, sz = ez - o.z, sd = sx * sx + sz * sz; if (sd > 3.4) continue; const R = r0 + (o.mounted ? 0.9 : o.T.rad);
      if (sd < R * R && sd > 1e-6) { const s = Math.sqrt(sd), p = (R - s) / R * 5; vx += sx / s * p; vz += sz / s * p; } } }
    e.pvx = vx - vx0; e.pvz = vz - vz0; }
  e.x = clamp(e.x + vx * dt, -WALL - 15, WALL + 15); e.z = clamp(e.z + vz * dt, -WALL - 15, WALL + 15); if (WM) solid(e, r0, gx, gz, dt); e.y = Hq(e.x, e.z);
  advanceWalk(e, dt);
  if (faceMove) { if (desired > 0.5) e.face = lerpAngle(e.face, Math.atan2(dx, dz), dt * 6); else if (e.squad) e.face = lerpAngle(e.face, e.squad.face, dt * 3); }
  if (e.h) { const h = e.h; h.x = e.x; h.z = e.z; h.y = e.y; h.face = e.face; h.spd = e.spd; advanceHorse(h, dt); }
}
function soldierAI(e, dt) {
  const S = e.squad, T = e.T, st = e.stat;
  if (e.rout) { // 敗走：本陣の向こうへ逃げ、しばらくすると戦場から消える
    e.routT -= dt; e.ready = false; e.blocking = false; e.target = null;
    if (e.routT <= 0) { e.alive = false; e.gone = true; if (e.h) e.h.alive = false; return; }
    const F = teamFrame(e.team); moveEnt(e, e.x + F.b[0] * 30 + Math.sin(e.id) * 8, e.z + F.b[1] * 30 + Math.cos(e.id) * 8, T.speed * 1.2, dt, true); return; }
  e.cd -= dt; e.scd -= dt; e.think -= dt;
  if (S.mode === 'flee' || S.mode === 'retreat') { e.target = null; e.blocking = false; e.ready = false; moveEnt(e, e.sx, e.sz, T.speed * (e.spdMul || 1) * morSpd(S) * 1.3, dt, true); return; }
  if (e.rj) { const d = Math.hypot(e.x - e.sx, e.z - e.sz); if (d < 8 || S.mode === 'retreat') e.rj = false;
    else { if (e.think <= 0) { e.think = 0.4; e.target = nearestEnemy(e, 4); } e.ready = false; e.blocking = false; const t = e.target; if (t && t.alive) { const dd = Math.hypot(t.x - e.x, t.z - e.z); e.face = lerpAngle(e.face, Math.atan2(t.x - e.x, t.z - e.z), dt * 10); if (dd <= e.stat.range && e.cd <= 0) { e.cd = e.stat.cd; e.anim = e.animDur = Math.min(0.75, (SWINGS[e.swing] || SWINGS.diag).dur); dealDamage(e, t, e.stat.dmg * 0.6, false, e.W && e.W.pierce); } }
      moveEnt(e, e.sx, e.sz, T.speed * (e.spdMul || 1) * 1.15, dt, !t); return; } } // 援軍の合流：寄り道せず隊へ（すぐそばの敵にだけ応戦）
  if (e.target && !e.target.alive) e.target = null;
  if (e.think <= 0) {
    e.think = 0.25 + Math.random() * 0.2;
    let r = S.mode === 'charge' ? 30 : S.mode === 'move' ? (S.wdraw ? 2.2 : 3.5) : 12;
    if (T.shoot && !S.moving) r = T.shoot * (1 - 0.55 * NK); // 夜は遠くを狙えない
    e.target = (e.type === 'hero' && e.W && e.W.cmd) || (S.foeGap ?? 0) > r + 2 ? null : nearestEnemy(e, r); // 指揮に専念する将は斬り合わない
  }
  let gx = e.sx, gz = e.sz, faceMove = true; const t = e.target;
  e.blocking = (S.form === 'shieldwall' || T.big) && !!e.shieldKind && !(e.anim > 0);
  e.ready = !!t && !T.shoot && Math.abs(t.x - e.x) + Math.abs(t.z - e.z) < 9;
  if (t) {
    const dx = t.x - e.x, dz = t.z - e.z, d = Math.hypot(dx, dz);
    if (!T.shoot && Math.hypot(e.x - e.sx, e.z - e.sz) > (S.mode === 'charge' ? 70 : S.mode === 'move' ? (S.wdraw ? 3 : 9) : 28)) { e.target = null; e.think = 1.2; }
    else if (T.shoot && d > 6) {
      faceMove = false; e.face = lerpAngle(e.face, Math.atan2(dx, dz), dt * 8);
      if (e.scd <= 0) { e.scd = T.shootCd * (0.8 + Math.random() * 0.4); fireArrow(e, t); e.anim = e.animDur = 1.0; }
    } else {
      faceMove = false; e.face = lerpAngle(e.face, Math.atan2(dx, dz), dt * 10);
      const reach = st.range + (t.mounted ? 0.5 : 0);
      if (d > reach * 0.85) { gx = t.x; gz = t.z; } else { gx = e.x; gz = e.z; }
      if (d <= reach && e.cd <= 0) { e.cd = st.cd * (0.8 + Math.random() * 0.4); e.anim = e.animDur = Math.min(0.75, (SWINGS[e.swing] || SWINGS.diag).dur); dealDamage(e, t, st.dmg * 0.6 * (0.7 + Math.random() * 0.6), false, e.W && e.W.pierce); }
    }
  }
  moveEnt(e, gx, gz, T.speed * (e.spdMul || 1) * (e.type === 'hero' ? 1 : morSpd(S)), dt, faceMove);
}

// ===== 伝令 =====
function sendOrder(team, s, order) {
  const src = heroes[team]; if (!src.alive || !s.alive.length) return;
  if (order.mode === 'retreat') { // 撤退は角笛の合図：伝令を待たずにすぐ届く（潰走中の隊には届かない）
    if (s.mode === 'flee' || s.mode === 'rout') return; for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].squad === s) { msgs.splice(i, 1); s.pending--; }
    s.oseq = (s.oseq || 0) + 1; s.got = s.oseq; applyOrder(s, order); if (team === ME && (src.hornT || -9) < gameT - 1) { src.hornT = gameT; SFX.horn(); } teamLog(team, `角笛：第${s.num}隊(${s.T.name})に撤退の合図`, '#fd8'); return; }
  s.oseq = (s.oseq || 0) + 1; msgs.push({ team, squad: s, order, seq: s.oseq, x: src.x, z: src.z, y: src.y, face: 0, chk: 0, cyc: Math.random() }); s.pending++;
  const eta = Math.hypot(s.cx - src.x, s.cz - src.z) / MSG_SPEED;
  teamLog(team, `第${s.num}隊(${s.T.name})へ伝令 → ${order.form ? FORMS[order.form].name + 'に組め' : MODE_JP[order.mode]}　到着まで約${Math.ceil(eta)}秒`, '#cde');
}
function applyOrder(s, o) {
  if (TEST) (window._ap || (window._ap = [])).push({ s, o: { ...o }, t: gameT, ax: s.ax, az: s.az, mode0: s.mode });
  if (o.form && FORMS[o.form]) s.form = o.form;
  s.tface = typeof o.face === 'number' ? o.face : null;
  if (o.mode === 'hold') { s.tx = s.ax; s.tz = s.az; s.mode = 'hold'; }
  else if (o.mode === 'follow') s.mode = 'follow';
  else if (o.mode === 'retreat') { s.mode = 'retreat'; s.escort = false; }
  else { s.tx = o.x; s.tz = o.z; s.mode = o.mode; if (o.mode === 'charge' && s.alive.length) SFX.warcry(s.cx, s.cz, s.alive.length); }
}
function updateMsgs(dt) {
  for (let i = msgs.length - 1; i >= 0; i--) { const m = msgs[i], s = m.squad;
    if (!s.alive.length) { msgs.splice(i, 1); s.pending--; continue; }
    let tx = s.cx, tz = s.cz; if (!s.bodyN) { let bd = 1e9; for (const o of s.alive) { const q = (o.x - m.x) ** 2 + (o.z - m.z) ** 2; if (q < bd) { bd = q; tx = o.x; tz = o.z; } } } // 本隊がいなければ一番近い兵へ
    const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz); let touch = d < 3.5;
    if (!touch && d < 40) forNear(m.x, m.z, 3.5, o => { if (o.squad === s && o.alive && Math.hypot(o.x - m.x, o.z - m.z) < 3.5) touch = true; }); // 隊の兵の誰かに触れたら届く
    if (touch) { s.pending--; msgs.splice(i, 1);
      if (m.seq < (s.got || 0)) { teamLog(m.team, `第${s.num}隊：古い伝令が後から着いたので破棄（新しい命令を優先）`, '#99a'); continue; }
      s.got = m.seq; applyOrder(s, m.order); teamLog(m.team, `第${s.num}隊 命令受領：${m.order.form ? FORMS[m.order.form].name : MODE_JP[m.order.mode]}`, '#9f9'); continue; }
    const sl = clamp(1 - (H(m.x + dx / d * 2, m.z + dz / d * 2) - H(m.x, m.z)) / 2 * 0.8, 0.5, 1.2);
    const st = Math.min(d, MSG_SPEED * sl * dt); m.face = Math.atan2(dx, dz); m.x += dx / d * st; m.z += dz / d * st; m.y = H(m.x, m.z); m.cyc += 14 / 6.2 * dt;
    m.chk -= dt; if (m.chk <= 0) { m.chk = 0.2; let hit = false; forNear(m.x, m.z, 2.5, o => { if (!ally(o.team, m.team) && o.alive && !o.rout && Math.hypot(o.x - m.x, o.z - m.z) < 2.5) hit = true; });
      if (hit) { s.pending--; msgs.splice(i, 1); teamLog(m.team, `第${s.num}隊への伝令が討たれた！`, '#f86'); } }
  }
}

// ===== 索敵 =====
function spotters(team) {
  const sp = [], d = 1 - NK, mix = (day, night) => day * d + night * NK; // 夜が深いほど、隊のすぐ近くと将の近くだけが見える
  for (const s of squads) if (ally(s.team, team) && s.alive.length && s.mode !== 'rout') sp.push([s.cx, s.cz, H(s.cx, s.cz), mix(60, 17 + Math.min(30, Math.sqrt(s.alive.length) * s.T.sp * 0.8))]);
  for (let t = 0; t < NT; t++) { const h = heroes[t]; if (ally(t, team) && h && h.alive) sp.push([h.x, h.z, h.y + (h.mounted ? 1 : 0), mix(90, 26)]); }
  if (zone && zone.holder >= 0 && ally(zone.holder, team)) sp.push([zone.x, zone.z, H(zone.x, zone.z) + 6, mix(120, 40)]); // 丘を押さえると遠くまで見渡せる
  return sp;
}
function canSee(sp, e) { const ey = e.y ?? H(e.x, e.z), fk = forestAt(e.x, e.z) ? 0.45 + 0.25 * NK : MAP === 'marsh' ? 0.8 + 0.2 * NK : 1, up = 1 - NK; for (const [x, z, y, r] of sp) { const R = (r + clamp((y - ey) * 3, 0, 60) * up) * fk, dx = e.x - x, dz = e.z - z; if (dx * dx + dz * dz < R * R) return true; } return false; }

// ===== CPU指揮官 =====
// 見つけた敵は少しの間おぼえておく。隊どうしで狙いを合わせ、兵種の相性・向き・その場の兵力差を見て動く
const aiMem = [], AI_PW = { inf: 1, shield: 1.1, pavise: 1, spear: 1.05, archer: 0.6, cav: 2.4, samurai: 1.9, guard: 2.2, hero: 12 };
function aiThink(team) {
  if (elim[team] || !heroes[team].alive || phase !== 'battle') return;
  const sp = spotters(team), F = teamFrame(team), mem = aiMem[team] || (aiMem[team] = new Map());
  for (const s of squads) { if (ally(s.team, team)) continue; if (!s.alive.length || s.mode === 'rout') { mem.delete(s); continue; }
    const st = Math.max(1, Math.floor(s.alive.length / 24)); let x = 0, z = 0, c = 0, k = 0; for (let i = 0; i < s.alive.length; i += st) { k++; const m = s.alive[i]; if (canSee(sp, m)) { x += m.x; z += m.z; c++; } }
    if (c) mem.set(s, { x: x / c, z: z / c, type: s.type, n: Math.max(1, Math.round(s.alive.length * c / k)), s, t: gameT, face: s.face }); }
  for (let t = 0; t < NT; t++) { const foe = heroes[t]; if (ally(t, team)) continue; if (!foe.alive || elim[t]) mem.delete(foe); else if (canSee(sp, foe)) mem.set(foe, { x: foe.x, z: foe.z, type: 'hero', n: 1, t: gameT, face: foe.face, mounted: foe.mounted }); }
  for (const [k, g] of mem) if (gameT - g.t > (g.type === 'hero' ? 6 : 14)) mem.delete(k);
  const groups = [...mem.values()], val = g => g.n * (AI_PW[g.type] || 1) * (g.s ? 0.6 + g.s.mor / 250 : 1);
  const mine = squads.filter(s => s.team === team && s.alive.length && s !== guards[team] && s.mode !== 'rout'); for (const s of mine) s._v = s.alive.length * AI_PW[s.type] * (0.6 + s.mor / 250);
  const line = mine.filter(s => s.type !== 'cav'), core = line.length ? line : mine;
  let mx = F.bx, mz = F.bz; if (core.length) { mx = mz = 0; for (const s of core) { mx += s.cx; mz += s.cz; } mx /= core.length; mz /= core.length; }
  const myP = mine.reduce((a, s) => a + s._v, 0), foeP = groups.reduce((a, g) => a + val(g), 0), strong = myP > foeP * 1.35;
  // 目標：区域 → 見えている敵 → 近い敵の本陣
  let obj;
  if (zone) obj = { x: zone.x + F.b[0] * 8, z: zone.z + F.b[1] * 8 };
  else if (MAP === 'mountain') { const sg = SIDE[team] === SIDE[0] ? 1 : -1; obj = { x: valleyX(6 * sg), z: 6 * sg }; }
  else if (groups.length) { let best = null, bd = 1e9; for (const g of groups) { const d = Math.hypot(g.x - mx, g.z - mz); if (d < bd) { bd = d; best = g; } } const dx = mx - best.x, dz = mz - best.z, L = Math.hypot(dx, dz) || 1; obj = { x: best.x + dx / L * 20, z: best.z + dz / L * 20 }; }
  else { let best = null, bd = 1e9; for (let t = 0; t < NT; t++) { if (ally(t, team) || elim[t]) continue; const G = teamFrame(t), d = Math.hypot(G.bx - mx, G.bz - mz); if (d < bd) { bd = d; best = G; } } obj = best ? { x: best.bx, z: best.bz } : { x: 0, z: 0 };
    if (best && gameT < 90) { const dx = best.bx - F.bx, dz = best.bz - F.bz; obj = { x: F.bx + dx * 0.5, z: F.bz + dz * 0.5 }; } } // はじめは中ほどまで、敵が見つからなければ本陣まで探しに行く
  const st = COOP ? STANCE[SIDE[team]] || 'attack' : 'attack', G0 = COOP ? heroes[GEN[SIDE[team]]] : null;
  if (st === 'defend') obj = { x: F.bx - F.b[0] * 55, z: F.bz - F.b[1] * 55 };
  else if (st === 'rally' && G0 && G0.alive && G0.team !== team) obj = { x: G0.x + Math.sin(G0.face) * 18, z: G0.z + Math.cos(G0.face) * 18 };
  { const dx = obj.x - mx, dz = obj.z - mz, L = Math.hypot(dx, dz); if (L > 65) { obj.x = mx + dx / L * 65; obj.z = mz + dz / L * 65; } } // 一度に進むのは65mまで：足並みをそろえて前進する
  let fx = obj.x - mx, fz = obj.z - mz; { const near = groups.reduce((b, g) => { const d = Math.hypot(g.x - mx, g.z - mz); return d < b[0] ? [d, g] : b; }, [90, null])[1]; if (near) { fx = near.x - mx; fz = near.z - mz; }
    const L = Math.hypot(fx, fz); if (L < 12) { fx = -F.b[0]; fz = -F.b[1]; } else { fx /= L; fz /= L; } }
  const lx = -fz, lz = fx, bx = -fx, bz = -fz, flip = lx * F.l[0] + lz * F.l[1] < 0 ? -1 : 1; // 横と後ろ（敵に向いたとき）。左右は開戦時と入れ替えない
  const SM = (DFT[team] || DIFFS.normal).smart;
  const lim = v => clamp(v, -WALL + 4, WALL - 4), at = (l, d) => ({ x: lim(obj.x + lx * l * flip + bx * d), z: lim(obj.z + lz * l * flip + bz * d) });
  const sumNear = (x, z, r) => { let a = 0, b = 0; for (const s of mine) if (Math.hypot(s.cx - x, s.cz - z) < r) a += s._v; for (const g of groups) if (Math.hypot(g.x - x, g.z - z) < r) b += val(g); return [a, b]; };
  const h = heroes[team], g = guards[team], reach = st === 'attack' ? 1 : 0.6, used = new Map(); // used=その敵を狙っている隊の数
  for (const s of mine) if (s.aiT && mem.has(s.aiT) && s.mode === 'charge') used.set(s.aiT, (used.get(s.aiT) || 0) + 1);
  // 将に迫る敵へは、近い隊が引き返して守る
  const guardDuty = new Map(); if (h.alive && SM) { const th = groups.filter(q => q.type !== 'archer' && Math.hypot(q.x - h.x, q.z - h.z) < 34).sort((p, q) => Math.hypot(p.x - h.x, p.z - h.z) - Math.hypot(q.x - h.x, q.z - h.z)).slice(0, 2);
    for (const t of th) { const c = line.filter(s => s.type !== 'archer' && !guardDuty.has(s) && Math.hypot(s.cx - t.x, s.cz - t.z) < 75 && s.engaged < 0.4).sort((p, q) => Math.hypot(p.cx - t.x, p.cz - t.z) - Math.hypot(q.cx - t.x, q.cz - t.z)).slice(0, 2); for (const s of c) guardDuty.set(s, t); } }
  // 予備隊：歩兵が4隊以上あれば、一番後ろの1隊を将のそばに残し、崩れそうな味方へ向かわせる
  const foot = line.filter(s => s.type !== 'archer' && s.type !== 'pavise'), reserve = foot.length >= 4 && !strong && st === 'attack' && groups.length ? foot.reduce((a, s) => s.home.d > a.home.d ? s : a) : null;
  const keyOf = q => q.s || [...mem.keys()].find(k => mem.get(k) === q);
  for (const s of mine) {
    if (s.wd && s.mode === 'retreat') { const ld = Math.hypot(s.cx - s.wd.x, s.cz - s.wd.z); if (ld > 14 && gameT - s.wdT < 6) continue; s.mode = 'hold'; s.wd = null; s.ax = s.tx = s.cx; s.az = s.tz = s.cz; }
    if (s.pending) continue;
    // 騎兵：乱戦で足が止まったら走り抜け、敵の横や後ろへ回ってから突撃し直す
    if (SM && s.type === 'cav' && s.mode === 'charge' && s.engaged > 0.25) { if (!s.chT) s.chT = gameT; else if (gameT - s.chT > 2.2) { s.chT = 0; const q = groups.reduce((b, k) => { const d = Math.hypot(k.x - s.cx, k.z - s.cz); return d < b[0] ? [d, k] : b; }, [60, null])[1];
        if (q) { let best = null, bs = -1e9; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, px = lim(q.x + Math.sin(a) * 46), pz = lim(q.z + Math.cos(a) * 46); if (WM && wallAt(px, pz)) continue; let sc = -Math.cos(a - q.face) * 10 - Math.hypot(px - s.cx, pz - s.cz) * 0.25 + (-fx * Math.sin(a) - fz * Math.cos(a)) * 6; for (const k of groups) { const d = Math.hypot(k.x - px, k.z - pz); if (k !== q && d < 40) sc -= (40 - d) * (k.type === 'spear' ? 1.2 : 0.6); } if (sc > bs) { bs = sc; best = [px, pz]; } }
          if (best) { s.wd = { x: best[0], z: best[1], face: Math.atan2(q.x - best[0], q.z - best[1]) }; s.wdT = gameT; s.mode = 'retreat'; s.aiT = null; s.ax = s.cx; s.az = s.cz; continue; } } } }
    else s.chT = 0;
    let near = null, nd = 1e9, melee = null, md = 1e9, cavD = 1e9, cavG = null, arcD = 1e9;
    for (const q of groups) { const d = Math.hypot(q.x - s.cx, q.z - s.cz); if (d < nd) { nd = d; near = q; } if (q.type !== 'archer' && d < md) { md = d; melee = q; } if (q.type === 'cav' && d < cavD) { cavD = d; cavG = q; } if (q.type === 'archer' && d < arcD) arcD = d; }
    // 狙う敵を点数で選ぶ
    const pick1 = base => { let best = null, bs = 0; for (const q of groups) { const dx = s.cx - q.x, dz = s.cz - q.z, d = Math.hypot(dx, dz) || 1, f = (Math.sin(q.face) * dx + Math.cos(q.face) * dz) / d; let sc = base * reach - d + (f < -0.3 ? 22 : f < 0.35 ? 11 : 0); // 背中・横を向いている敵は狙い目
        const form = q.s && q.s.form;
        if (!SM) { if (sc > bs) { bs = sc; best = q; } continue; } // やさしい：近い敵へ向かうだけ
        if (s.type === 'cav') sc += q.type === 'archer' ? 45 : q.type === 'hero' ? 40 : q.type === 'spear' ? -60 : q.type === 'pavise' || form === 'shieldwall' || form === 'block' ? -35 : q.type === 'cav' ? 5 : 12;
        else if (s.type === 'spear') sc += q.type === 'cav' ? 35 : 0; else sc += q.type === 'archer' ? 15 : q.type === 'spear' ? 10 : q.type === 'hero' ? 25 : 0;
        if (q.s && q.s.mor < 35) sc += 16; sc += Math.min(2, used.get(keyOf(q)) || 0) * 10; // 弱った敵・味方が攻めている敵に集中する
        const [a, b] = sumNear(q.x, q.z, 45); if (b > a * 1.8 && !strong) sc -= 40; // 数で大きく負ける所へばらばらに突っ込まない
        if (sc > bs) { bs = sc; best = q; } } return best; };
    const hp = at(s.home.lx, s.home.d); let o, tgt = null;
    const charge = q => { tgt = keyOf(q); return { x: q.x, z: q.z, mode: 'charge', form: s.type === 'cav' ? 'wedge' : SM && TYPES[s.type].shield && nd < 30 ? 'shieldwall' : 'line' }; }; // 盾のある隊は、ぶつかる前に盾壁を組む
    if (guardDuty.has(s)) o = charge(guardDuty.get(s));
    else if (s.type === 'cav') {
      const q = pick1(125);
      if (q) o = charge(q);
      else if (near && nd < 24) o = charge(near);
      else o = { ...at(s.home.lx * 1.15, s.home.d + 12), mode: 'move' };
    } else if (s.type === 'archer') {
      const R = TYPES.archer.shoot * (1 - 0.55 * NK);
      if (near && nd < R * 0.92) o = { x: s.ax, z: s.az, mode: 'hold', face: Math.atan2(near.x - s.cx, near.z - s.cz), form: 'line' };
      else o = { ...hp, mode: 'move' };
    } else if (s === reserve) { const weak = line.find(q => q !== s && q.engaged > 0.2 && q.mor < 50 && Math.hypot(q.cx - s.cx, q.cz - s.cz) < 90), q = weak ? groups.reduce((b, k) => { const d = Math.hypot(k.x - weak.cx, k.z - weak.cz); return d < b[0] ? [d, k] : b; }, [40, null])[1] : null;
      o = q ? charge(q) : near && nd < 22 ? charge(near) : { x: lim(h.x + fx * 14), z: lim(h.z + fz * 14), mode: 'move', form: 'line' };
    } else {
      const q = pick1(strong ? 75 : 55);
      if (SM && s.type === 'spear' && cavG && cavD < 60 && cavD > 12 && !(melee && melee.type !== 'cav' && md < 22)) o = { x: s.ax, z: s.az, mode: 'hold', form: 'block', face: Math.atan2(cavG.x - s.cx, cavG.z - s.cz) }; // 騎兵が来たら槍ぶすま
      else if (q) o = charge(q); else if (near && nd < 20) o = charge(near);
      else { const shot = arcD < 85 && md > 45, wide = shot && (s.type === 'inf' || s.type === 'spear'); o = { ...hp, mode: 'move', form: wide ? 'loose' : shot && s.T.armor && Math.hypot(hp.x - s.ax, hp.z - s.az) < 14 ? 'shieldwall' : 'line' }; } // 矢の中を進むときは散開、構えるときは盾壁
    }
    if (tgt) { if (s.aiT !== tgt) used.set(tgt, (used.get(tgt) || 0) + 1); } s.aiT = tgt;
    if (o.form === s.form) delete o.form;
    if (o.mode === 'hold' && s.mode === 'hold' && !o.form && (o.face === undefined || Math.abs(angDiff(s.face, o.face)) < 0.5)) continue;
    if (s.type === 'cav' && o.mode === 'charge' && s.wdT && gameT - s.wdT < 9) { applyOrder(s, o); continue; } // 回り込んだ騎兵は隊長の判断ですぐ突撃
    if (o.form || o.mode !== s.mode || (o.mode !== 'hold' && Math.hypot(o.x - s.tx, o.z - s.tz) > 12)) sendOrder(team, s, o);
  }
  // 将：軍の真ん中にいる。傷が深いときや敵が迫ったときだけ少し下がる
  if (h.squad && g && mine.length) { const close = groups.some(q => q.type !== 'archer' && Math.hypot(q.x - h.x, q.z - h.z) < 16), back = h.hp < h.T.hp * 0.4 ? 45 : close ? 34 : groups.length ? 16 : 6; g.tx = lim(mx + bx * back); g.tz = lim(mz + bz * back); g.mode = 'move'; }
}

// ===== 勝敗：将が討たれた軍は総崩れ。最後に将が残った軍の勝ち =====
function objectives(dt) {
  if (zone) { const c = new Array(NT).fill(0); for (const e of ents) if (e.alive && !e.rout && Math.hypot(e.x - zone.x, e.z - zone.z) < zone.r) c[e.team]++; zone.c = c;
    let hold = -1, k = 0; for (let t = 0; t < NT; t++) if (c[t] && SIDE[t] !== hold) { hold = SIDE[t]; k++; } zone.holder = k === 1 ? hold : -1;
    if (zone.holder >= 0) for (const e of ents) if (e.alive && ally(e.team, zone.holder) && e.hp < e.T.hp && Math.hypot(e.x - zone.x, e.z - zone.z) < zone.r) e.hp = Math.min(e.T.hp, e.hp + (e.type === 'hero' ? 6 : 1.5) * dt); }
  if (RULE === 'loss' && phase === 'battle') { const lf = armyLeft(); for (let t = 0; t < NT; t++) if (!elim[t] && lf[t] < LOSS_K) eliminate(t, 'loss'); }
  for (let t = 0; t < NT; t++) if (!elim[t] && !heroes[t].alive) { eliminate(t);
    if (isGen(t)) { const by = heroes[t].killer; teamLog(-1, `${COOP && by >= 0 ? TEAM_NAME[by] + '軍が' : ''}総大将・${TEAM_NAME[t]}軍の将を討ち取った！ ${ally(t, ME) ? '味方' : '敵'}の全軍が総崩れ`, '#ffd040');
      for (let u = 0; u < NT; u++) if (u !== t && ally(u, t) && !elim[u]) { heroes[u].killer = by; eliminate(u); } } }
  const left = new Set(); for (let t = 0; t < NT; t++) if (!elim[t]) left.add(SIDE[t]);
  if (left.size <= 1) finish(left.size ? [...left][0] : -1, 'gen');
}
// 各軍の兵の残り（開戦時の人数に対する割合。将は数えない）
function armyLeft() {
  const n = new Array(NT).fill(0); for (const e of ents) if (e.alive && !e.rout && e.type !== 'hero') n[e.team]++;
  for (let t = 0; t < NT; t++) if (!startN[t]) startN[t] = n[t] || 1;
  return n.map((x, t) => x / startN[t]);
}
// 部隊ごとに「一番近い敵までのすき間」を出す。遠ければ兵ひとりずつの索敵を省く（1万人で効く）
function foeGaps() {
  const L = squads.filter(s => s.alive.length && s.mode !== 'rout');
  for (const s of L) { let r = 0; for (const m of s.alive) { const d = (m.x - s.cx) ** 2 + (m.z - s.cz) ** 2; if (d > r) r = d; } s.rad = Math.sqrt(r); s.foeGap = 1e9; }
  for (let a = 0; a < L.length; a++) { const A = L[a];
    for (let b = a + 1; b < L.length; b++) { const B = L[b]; if (ally(A.team, B.team)) continue; const g = Math.hypot(A.cx - B.cx, A.cz - B.cz) - A.rad - B.rad; if (g < A.foeGap) A.foeGap = g; if (g < B.foeGap) B.foeGap = g; }
    for (let t = 0; t < NT; t++) { const h = heroes[t]; if (!h || !h.alive || ally(t, A.team)) continue; const g = Math.hypot(A.cx - h.x, A.cz - h.z) - A.rad; if (g < A.foeGap) A.foeGap = g; } }
}
function eliminate(t, why) {
  if (elim[t]) return; elim[t] = true; const left = elim.filter(x => !x).length; place[t] = left + 1;
  for (const s of squads) if (s.team !== t && ally(s.team, t) && s.alive.length && Math.hypot(s.cx - heroes[t].x, s.cz - heroes[t].z) < 80) s.mor -= 25; // 味方の将が討たれると近くの兵は動揺
  for (const s of squads) if (!ally(s.team, t) && s.alive.length) s.mor = Math.min(100, s.mor + 20);
  for (const s of squads) if (s.team === t) { s.mode = 'rout'; s.pending = 0; s.reinfT = 0; for (const m of s.members) if (m.alive) { m.rout = true; m.routT = 5 + Math.random() * 7; } }
  for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].team === t) msgs.splice(i, 1);
  const by = heroes[t].killer, who = by >= 0 && !ally(by, t) ? `${TEAM_NAME[by]}軍が` : '';
  if (NET.mode === 'host') pushEv(['elim', t, place[t], by ?? -1, why === 'loss' ? 1 : 0]);
  onEliminated(t, place[t], by, why);
  if (why === 'loss') log(`${TEAM_NAME[t]}軍は兵の8割以上を失い、総崩れ`, TEAM_CSS[t]); else if (heroes[t].alive) log(`総大将を失い、${TEAM_NAME[t]}軍も総崩れ`, TEAM_CSS[t]); else log(`${who}${TEAM_NAME[t]}軍の将を討ち取った！ ${TEAM_NAME[t]}軍は総崩れ`, TEAM_CSS[t]);
}
// 自分の軍が負けたときの画面（観戦を続けられる）
function onEliminated(t, pl, by, why) {
  elim[t] = true; place[t] = pl;
  if (t === ME && !ended) { document.exitPointerLock?.();
    const fell = !player.alive && why !== 'loss'; $('endt').textContent = fell ? '討ち死に' : '総崩れ'; $('endt').style.color = '#e55';
    $('ends').innerHTML = `${why === 'loss' ? '兵の8割以上を失い、軍が崩れた…' : !fell ? '総大将が討たれ、軍が崩れた…' : (by >= 0 && !ally(by, t) ? TEAM_NAME[by] + '軍に' : '') + '討たれた…'} ${COOP && fell ? (SIDE.slice(0, NT).filter((x, u) => x === SIDE[ME] && !elim[u]).length ? '味方の将はまだ戦っている' : '') : NT > 2 ? `${NT}軍中 ${pl}位` : ''}<br>戦闘時間 ${fmtT(gameT)} ／ あなたの撃破数 ${player.kills}`;
    $('spec').style.display = 'inline-block'; $('end').style.display = 'flex'; }
}
const fmtT = t => `${Math.floor(t / 60)}分${Math.floor(t % 60)}秒`;
function finish(win, kind) { if (ended) return; if (NET.mode === 'host') pushEv(['end', win, kind]); end(win, kind); }
function end(winTeam, kind) {
  if (ended) return; ended = true; running = !!spectate; document.exitPointerLock?.();
  const win = winTeam >= 0 && ally(winTeam, ME);
  $('endt').textContent = kind === 'drop' ? '中断' : win ? '勝利' : '敗北'; $('endt').style.color = kind === 'drop' ? '#ccc' : win ? '#e8c77a' : '#e55';
  const lossTxt = RULE === 'loss' ? '（兵の損害か将の討死で敗退）' : '';
  const why = kind === 'drop' ? 'ホストとの接続が切れた' : win && RULE === 'loss' ? (COOP ? '敵の全軍を崩した！' : NT > 2 ? `最後まで踏みとどまった！ ${NT}軍の頂点` : '敵軍を崩した！') + lossTxt : win ? (COOP ? (ODDS > 1 ? `${ODDS}倍の敵に勝った！ 敵の総大将を討ち、敵全軍が崩れた` : '敵の総大将を討ち、敵全軍が崩れた！') : NT > 2 ? `最後まで生き残った！ ${NT}軍の頂点` : '敵将を討ち取った！') : COOP ? '味方の総大将が討たれ、全軍が崩れた…' : winTeam >= 0 ? `${TEAM_NAME[winTeam]}軍の勝利${elim[ME] && NT > 2 ? `（あなたは ${place[ME]}位）` : ''}` : '引き分け';
  $('ends').innerHTML = `${why}<br>戦闘時間 ${fmtT(gameT)} ／ あなたの撃破数 ${player.kills}`; $('spec').style.display = 'none'; $('end').style.display = 'flex';
}

// ===== 将の攻撃 =====
function startAttack(h) {
  if (h.W.twin) h.swing = h.swing === 'dual' ? 'dualL' : 'dual'; // 双剣は右・左と交互に斬る
  const sw = SWINGS[h.swing] || SWINGS.diag, W = h.W;
  h.animDur = Math.max(sw.dur, W.cd * 0.95); h.anim = h.animDur; h.cd = W.cd; h.hitAt = h.animDur * sw.hit;
  if (h === player) { VM.swing = 0; SFX.whoosh(W.cd > 0.8); }
}
function heroTargets(h) {
  const W = h.W, range = W.range + (h.mounted ? 0.7 : 0), fx = Math.sin(h.face), fz = Math.cos(h.face), hits = [];
  forNear(h.x, h.z, range + 0.5, o => { if (ally(o.team, h.team) || !o.alive) return; const dx = o.x - h.x, dz = o.z - h.z, d = Math.hypot(dx, dz);
    if (d > range + radOf(o) * 0.5 || (dx * fx + dz * fz) / (d || 1) < W.cone || Math.abs(o.y - h.y) > (h.mounted ? 3.4 : 2.5)) return; hits.push([d, o]); });
  hits.sort((a, b) => a[0] - b[0]); return hits.slice(0, W.maxHits);
}
function heroAttack(h, given) {
  const W = h.W, hs = h.mounted && horses[h.team] ? Math.abs(horses[h.team].spd) : 0;
  const hits = given || heroTargets(h);
  let mul = (1 + hs / 14); if (W.lance) mul = h.mounted ? 1.2 + hs / 2 + Math.max(0, hs - 12) * 0.6 : 1.0; // ランス：全速力（秒速18）なら将も一撃で落とせるほど。速いほど伸びる
  for (const [d, o] of hits) { const back = W.back && (Math.sin(o.face) * (o.x - h.x) + Math.cos(o.face) * (o.z - h.z)) / (d || 1) > 0.35 ? W.back : 1; // 短剣：背中を刺すと大きな傷
    dealDamage(h, o, W.dmg * mul * back * (0.85 + Math.random() * 0.3), false, W.pierce);
    if (o.type !== 'hero') { const k = (1.3 + hs * 0.08) / (d || 1); o.x += (o.x - h.x) * k * 0.6; o.z += (o.z - h.z) * k * 0.6; } }
  if (h === player && hits.length) { const el = $('hitm'); el.style.opacity = 1; setTimeout(() => el.style.opacity = 0, 120); }
  return hits.length;
}
function playerAttack() {
  const p = player; if (p.cd > 0 || !p.alive || ended || p.anim > 0.05) return;
  if (p.W.cmd) { if (!(p.cmdMsg > gameT - 4)) { p.cmdMsg = gameT; log('この戦いの将は指揮に専念していて戦えない。兵を動かして勝て', '#fa8'); } return; }
  startAttack(p);
  if (NET.mode === 'guest') pushEv(['a']);
}
// ゲスト：自分の画面で当たった相手をホストに伝える（遅れによる空振りを防ぐ）
function guestHit(p) {
  const hits = heroTargets(p); if (hits.length) { pushEv(['h', ...hits.map(([d, o]) => o.id)]); const el = $('hitm'); el.style.opacity = 1; setTimeout(() => el.style.opacity = 0, 120);
    CAM.hitstop = 0.05; CAM.kick = Math.min(1, CAM.kick + 0.5); for (const [d, o] of hits) { FX.spark(o.x, o.y + 1.25, o.z, 7); SFX.hit(o.x, o.y, o.z, 'clank', false); o.hitAge = 0; } }
}
function tryMount() {
  const p = player, h = horses[ME]; if (!p.alive || !h) return;
  if (p.mounted) { p.mounted = false; const lx = Math.cos(h.face), lz = -Math.sin(h.face); p.x = h.x + lx * 1.3; p.z = h.z + lz * 1.3; p.y = H(p.x, p.z); h.spd = 0; log('下馬した', '#ccb'); }
  else if (Math.hypot(p.x - h.x, p.z - h.z) < 3.5) { p.mounted = true; h.spd = 0; log('騎乗した（W/S 速度, A/D 向き, Shift 全速力）', '#ccb'); }
  else log('馬が遠い（Tab の地図で ♞ の位置を確認）', '#fa8');
}

// ===== プレイヤー =====
function updatePlayer(dt) {
  const p = player; if (!p.alive) { specCam(dt); return; }
  p.cd -= dt; const adt = CAM.hitstop > 0 ? dt * 0.15 : dt; p.anim = Math.max(0, p.anim - adt); bowTick(adt);
  if (p.hitAt > 0) { p.hitAt -= adt; if (p.hitAt <= 0) { if (p.W.bow) heroBowShot(p); else if (NET.mode === 'guest') guestHit(p); else heroAttack(p); } }
  p.headP = clamp(pitch * 0.55, -0.5, 0.4);
  const ctl = !mapOpen && !ended && !dragging, h = horses[ME];
  if (p.mounted && h) {
    let target = 0; if (ctl && keys.KeyW) target = ((keys.ShiftLeft || keys.ShiftRight) ? 15 : 8) * 1.2; if (ctl && keys.KeyS) target = -2.5;
    h.spd += clamp(target - h.spd, -9 * dt, (target > h.spd ? 4.5 : 9) * dt);
    let tr = 0; if (ctl && keys.KeyA) tr += 1; if (ctl && keys.KeyD) tr -= 1;
    h.face += tr * dt * (1.8 - Math.min(1, Math.abs(h.spd) / 15) * 0.6);
    if (ctl && keys.KeyW && !tr) h.face = lerpAngle(h.face, yaw + Math.PI, dt * 0.9 * clamp(Math.abs(angDiff(h.face, yaw + Math.PI)) < 1.6 ? 1 : 0, 0, 1));
    const fx = Math.sin(h.face), fz = Math.cos(h.face); let sp = h.spd;
    if (Math.abs(sp) > 0.1) { const ah = H(h.x + fx * 2 * Math.sign(sp), h.z + fz * 2 * Math.sign(sp)); sp *= clamp(1 - (ah - h.y) / 2 * 0.7, 0.45, 1.15) * slowAt(h.x, h.z); }
    let vx = fx * sp, vz = fz * sp;
    forNear(h.x, h.z, 2, o => { if (o === p) return; const sx = h.x - o.x, sz = h.z - o.z, sd = sx * sx + sz * sz, R = 0.95 + radOf(o); if (sd < R * R && sd > 1e-6) { const s = Math.sqrt(sd), k = (R - s) / R * (ally(o.team, p.team) ? 1 : 2.5); vx += sx / s * k; vz += sz / s * k;
      if (!p.W.cmd && !ally(o.team, p.team) && Math.abs(h.spd) > 7 && (o.trampleT || 0) < gameT && o.type !== 'hero') { o.trampleT = gameT + 0.8; dealDamage(p, o, 8 + Math.abs(h.spd) * 1.2, false); o.x -= sx / s * 1.4; o.z -= sz / s * 1.4; SFX.thud(o.x, o.z); } } });
    h.x = clamp(h.x + vx * dt, -WALL, WALL); h.z = clamp(h.z + vz * dt, -WALL, WALL); if (phase === 'deploy') [h.x, h.z] = clampDeploy(ME, h.x, h.z); if (WM) solid(h, 0.8); h.y = H(h.x, h.z);
    advanceHorse(h, dt);
    if (Math.abs(h.spd) > 8 && frameNo % 3 === 0) FX.dust(h.x - fx * 0.8, h.y + 0.2, h.z - fz * 0.8);
    { const beat = Math.floor(h.cyc * (h.gait === 3 ? 4 : 2)); if (beat !== h._beat) { h._beat = beat; if (Math.abs(h.spd) > 1) SFX.hoof(h.x, h.z, h.gait === 3 ? 0.9 : 0.55); } }
    p.x = h.x; p.z = h.z; p.y = h.y; p.spd = Math.abs(h.spd); p.face = yaw + Math.PI; p.look = clamp(angDiff(h.face, yaw + Math.PI), -1.3, 1.3);
  } else {
    p.look = 0;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    let mx = 0, mz = 0;
    if (ctl) { if (keys.KeyW) { mx += fx; mz += fz; } if (keys.KeyS) { mx -= fx; mz -= fz; } if (keys.KeyD) { mx += rx; mz += rz; } if (keys.KeyA) { mx -= rx; mz -= rz; } }
    const l = Math.hypot(mx, mz);
    let sp = (keys.ShiftLeft || keys.ShiftRight ? 7.6 : 4.8) * SPEED_MUL * (p.blocking ? 0.5 : 1) * (p.spdMul || 1);
    if (l > 0) { mx /= l; mz /= l; const ah = H(p.x + mx * 1.5, p.z + mz * 1.5), g = H(p.x, p.z); sp *= clamp(1 - (ah - g) / 1.5 * 0.6, 0.55, 1.2) * slowAt(p.x, p.z); }
    let vx = mx * sp, vz = mz * sp;
    forNear(p.x, p.z, 1.8, o => { if (o === p) return; const sx = p.x - o.x, sz = p.z - o.z, sd = sx * sx + sz * sz, R = p.T.rad + radOf(o); if (sd < R * R && sd > 1e-6) { const s = Math.sqrt(sd), k = (R - s) / R * 4; vx += sx / s * k; vz += sz / s * k; } });
    p.x = clamp(p.x + vx * dt, -WALL, WALL); p.z = clamp(p.z + vz * dt, -WALL, WALL); if (phase === 'deploy') [p.x, p.z] = clampDeploy(ME, p.x, p.z); if (WM) solid(p, 0.45); p.spd = l > 0 ? sp : 0; advanceWalk(p, dt);
    p.vy = (p.vy || 0) - 22 * dt; p.y += p.vy * dt; const gr = H(p.x, p.z); if (p.y <= gr) { p.y = gr; p.vy = 0; p.onGround = true; }
    if (ctl && keys.Space && p.onGround) { p.vy = 7; p.onGround = false; } p.air = !p.onGround;
    p.face = yaw + Math.PI;
    if (h) { h.spd *= Math.max(0, 1 - dt * 2); advanceHorse(h, dt); }
  }
}
function aimPoint() {
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir); const o = camera.position;
  for (let t = 2; t < 500; t += 1.5) { const x = o.x + dir.x * t, y = o.y + dir.y * t, z = o.z + dir.z * t; if (y < H(x, z)) return { x, z }; }
  return { x: o.x + dir.x * 300, z: o.z + dir.z * 300 };
}
// 観戦：討ち死にしたあとは WASD で空から戦場を見て回れる
const SPEC = { x: 0, y: 0, z: 0, on: false };
function specCam(dt) {
  if (!spectate) return; if (!SPEC.on) { SPEC.on = true; SPEC.x = player.x; SPEC.z = player.z; SPEC.y = player.y + 25; pitch = -0.5; }
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw), sp = (keys.ShiftLeft ? 80 : 35) * dt;
  if (keys.KeyW) { SPEC.x += fx * sp; SPEC.z += fz * sp; } if (keys.KeyS) { SPEC.x -= fx * sp; SPEC.z -= fz * sp; } if (keys.KeyD) { SPEC.x += rx * sp; SPEC.z += rz * sp; } if (keys.KeyA) { SPEC.x -= rx * sp; SPEC.z -= rz * sp; }
  if (keys.Space) SPEC.y += sp; if (keys.ControlLeft || keys.KeyC) SPEC.y -= sp;
  SPEC.x = clamp(SPEC.x, -WALL, WALL); SPEC.z = clamp(SPEC.z, -WALL, WALL); SPEC.y = clamp(SPEC.y, H(SPEC.x, SPEC.z) + 3, 160);
}
// 布陣中の命令はその場で反映（伝令なし）。陣地の外には置けない
function deployApply(s, o, quiet) {
  if (o.mode === 'follow') { s.mode = s.mode === 'follow' ? 'hold' : 'follow'; s.escort = s.mode === 'follow'; if (s.escort) { const [x, z] = s.followPoint(); [s.ax, s.az] = clampDeploy(s.team, x, z); s.face = heroes[s.team].face; } }
  else { if (o.x !== undefined) { [s.ax, s.az] = clampDeploy(s.team, o.x, o.z); if (s.mode === 'follow') { s.mode = 'hold'; s.escort = false; } } if (o.form && FORMS[o.form]) s.form = o.form; if (typeof o.face === 'number') s.face = o.face; }
  s.tx = s.ax; s.tz = s.az; s.tface = null; if (s.mode !== 'follow') s.mode = 'hold'; s.snap(); hudT = 0;
  if (NET.mode === 'guest' && !quiet) pushEv(['d', s.idx, +s.ax.toFixed(1), +s.az.toFixed(1), +s.face.toFixed(3), FORM_IDS.indexOf(s.form), s.mode === 'follow' ? 1 : 0]);
}
function issueOrder(s, o) {
  if (phase === 'deploy') return deployApply(s, o);
  if (NET.mode === 'guest') { pushEv(['o', s.idx, o.mode, +(o.x || 0).toFixed(1), +(o.z || 0).toFixed(1), o.form || '', typeof o.face === 'number' ? +o.face.toFixed(3) : null]); if (o.mode === 'retreat') { if ((player.hornT || -9) < gameT - 1) { player.hornT = gameT; SFX.horn(); } log(`角笛：第${s.num}隊に撤退の合図`, '#fd8'); } else log(`第${s.num}隊へ伝令を準備中…`, '#99a'); }
  else sendOrder(ME, s, o);
}
function orderSelected(mode, pt) {
  if (!player.alive || ended) return;
  const sel = [...selected].map(n => squads.find(s => s.team === ME && s.num === n)).filter(s => s && s.alive.length);
  if (!sel.length) { log('部隊が選択されていない（数字キーで選択）', '#fa8'); return; }
  if (mode === 'hold') { for (const s of sel) issueOrder(s, { mode: 'hold' }); return; }
  if (mode === 'retreat') { if (phase === 'deploy') return; for (const s of sel) issueOrder(s, { mode: 'retreat' }); return; }
  if (mode === 'rally') { for (const s of sel) { if (s.escort) { if (s.mode !== 'follow') issueOrder(s, { mode: 'follow' }); } else issueOrder(s, { mode: 'move', x: player.x + (Math.random() - 0.5) * 20, z: player.z + (Math.random() - 0.5) * 20 }); } return; }
  if (mode === 'escort') { // 護衛にする／外す
    for (const s of sel) { if (phase === 'deploy') deployApply(s, { mode: 'follow' }); else if (s.mode === 'follow') { s.escort = false; issueOrder(s, { mode: 'hold' }); } else { s.escort = true; issueOrder(s, { mode: 'follow' }); } }
    log(`${sel.map(s => s.num).join('・')}番隊：${sel[0].escort ? '将の護衛につく' : '護衛を外れる'}`, '#e8c77a'); return; }
  let gx = 0, gz = 0; for (const s of sel) { gx += s.ax; gz += s.az; } gx /= sel.length; gz /= sel.length;
  for (const s of sel) issueOrder(s, { mode, x: clamp(pt.x + (s.ax - gx), -WALL, WALL), z: clamp(pt.z + (s.az - gz), -WALL, WALL) });
}

// 陣形の命令：1部隊ならその場で組み直す。複数なら軍全体を並べ直す（横一列・縦一列・方陣・楔形）
function selectedSquads() { return [...selected].map(n => squads.find(s => s.team === ME && s.num === n)).filter(s => s && s.alive.length); }
function orderFormation(form) {
  if (!player.alive || ended) return;
  const sel = selectedSquads(); if (!sel.length) { log('部隊が選択されていない（数字キーで選択してから Q＋数字）', '#fa8'); return; }
  let F; if (mapOpen) { let sx = 0, sz = 0; for (const s of sel) { sx += Math.sin(s.face); sz += Math.cos(s.face); } F = Math.atan2(sx, sz); } else F = yaw + Math.PI;
  const fx = Math.sin(F), fz = Math.cos(F), rx = -Math.cos(F), rz = Math.sin(F); // rx,rz = キャラの右
  if (sel.length === 1) { issueOrder(sel[0], { mode: 'hold', form, face: F }); return; }
  let cx = 0, cz = 0; for (const s of sel) { cx += s.cx; cz += s.cz; } cx /= sel.length; cz /= sel.length;
  const dims = new Map(sel.map(s => [s, formDims(form, s.type, s.alive.length, s.T.sp)])), gap = 4, place = [];
  if (form === 'column') { // 前から順に一本の列へ
    sel.sort((a, b) => ((b.cx - cx) * fx + (b.cz - cz) * fz) - ((a.cx - cx) * fx + (a.cz - cz) * fz));
    const tot = sel.reduce((t, s) => t + dims.get(s).d + gap, -gap); let off = tot / 2;
    for (const s of sel) { const d = dims.get(s).d; place.push([s, 0, off]); off -= d + gap; }
  } else if (form === 'wedge') { // 先頭から V 字に
    sel.sort((a, b) => ((b.cx - cx) * fx + (b.cz - cz) * fz) - ((a.cx - cx) * fx + (a.cz - cz) * fz));
    sel.forEach((s, i) => { const k = Math.ceil(i / 2), sd = i % 2 ? 1 : -1, w = dims.get(s).w; place.push([s, i ? sd * k * (w * 0.75 + gap) : 0, -k * (dims.get(s).d + gap)]); });
  } else if (form === 'block') { // 2列の碁盤目
    sel.sort((a, b) => ((a.cx - cx) * rx + (a.cz - cz) * rz) - ((b.cx - cx) * rx + (b.cz - cz) * rz));
    const cols = Math.ceil(sel.length / 2), w = Math.max(...sel.map(s => dims.get(s).w)) + gap, d = Math.max(...sel.map(s => dims.get(s).d)) + gap;
    sel.forEach((s, i) => place.push([s, ((i % cols) - (cols - 1) / 2) * w, -Math.floor(i / cols) * d + d / 2]));
  } else { // 横一列に並べる
    sel.sort((a, b) => ((a.cx - cx) * rx + (a.cz - cz) * rz) - ((b.cx - cx) * rx + (b.cz - cz) * rz));
    const tot = sel.reduce((t, s) => t + dims.get(s).w + gap, -gap); let off = -tot / 2;
    for (const s of sel) { const w = dims.get(s).w; place.push([s, off + w / 2, 0]); off += w + gap; }
  }
  for (const [s, lx, lz] of place) issueOrder(s, { mode: 'move', x: clamp(cx + rx * lx + fx * lz, -WALL, WALL), z: clamp(cz + rz * lx + fz * lz, -WALL, WALL), form, face: F });
  log(`${sel.length}部隊に陣形「${FORMS[form].name}」を伝令`, '#e8c77a');
}
// 陣形プリセットの位置（将から見た右・前・向き）。足りない部隊は自動配置で埋める
function presetLayout(k, list) { // list: [{num, type, n, esc}]
  const P = LO.presets[k] || { sq: {} }, Z = { w: 125, d0: -8, d1: 72 }, auto = autoLayout(list.map(q => ({ type: q.type, n: q.n, esc: q.esc, form: q.type === 'cav' ? 'wedge' : 'line' })), Z);
  return list.map((q, i) => { const v = P.sq[q.num]; return v ? { px: v[0], pz: v[1], pf: v[2], form: FORM_IDS[v[3]] || 'line' } : { px: auto[i][0], pz: Z.d1 - 6 - auto[i][1], pf: 0, form: q.type === 'cav' ? 'wedge' : 'line' }; });
}
function applyPreset(k) {
  if (!player || !player.alive || ended) return; const P = LO.presets[k]; if (!P) return;
  const mine = squads.filter(s => s.team === ME && s.alive.length && typeof s.num === 'number' && s.mode !== 'follow' && !s.escort && s.mode !== 'flee');
  if (!mine.length) return;
  const lay = presetLayout(k, mine.map(s => ({ num: s.num, type: s.type, n: s.alive.length, esc: false })));
  let ax, az, F;
  const gen = P.gen || [0, 0]; let gx = 0, gz = 0; // 戦闘中は「将の位置」を自分に合わせる
  if (phase === 'deploy') { [ax, az] = fw(ME, 0, zoneDims(ME).d1 - 6); F = teamFrame(ME).face; }
  else { ax = player.x; az = player.z; gx = gen[0]; gz = gen[1]; if (mapOpen) { let sx = 0, sz = 0; for (const s of mine) { sx += Math.sin(s.face); sz += Math.cos(s.face); } F = Math.atan2(sx, sz); } else F = yaw + Math.PI; }
  const fx = Math.sin(F), fz = Math.cos(F), rx = -Math.cos(F), rz = Math.sin(F);
  for (const L of lay) { L.px -= gx; L.pz -= gz; }
  if (phase === 'deploy' && !player.mounted) { const [px, pz] = clampDeploy(ME, ax + rx * gen[0] + fx * gen[1], az + rz * gen[0] + fz * gen[1]); player.x = px; player.z = pz; player.y = H(px, pz); player.face = F; yaw = F - Math.PI; } // 布陣中は将もその位置へ
  mine.forEach((s, i) => { const L = lay[i]; issueOrder(s, { mode: 'move', x: clamp(ax + rx * L.px + fx * L.pz, -WALL, WALL), z: clamp(az + rz * L.px + fz * L.pz, -WALL, WALL), form: L.form, face: F + L.pf }); });
  log(`陣形プリセット「${P.name}」${phase === 'deploy' ? 'に並べた' : `を伝令（${mine.length}部隊）`}`, '#e8c77a'); showFormMenu(false);
}
function showFormMenu(v) { const m = $('formMenu'); if (m) m.style.display = v ? 'flex' : 'none'; }

// ===== HUD =====
let hudT = 0;
function updateHUD(dt) {
  hudT -= dt; if (hudT > 0) return; hudT = 0.2;
  $('hpfill').style.width = (player.hp / player.T.hp * 100) + '%';
  $('dmg').style.boxShadow = 'inset 0 0 160px rgba(160,0,0,0)';
  const mine = squads.filter(s => s.team === ME && typeof s.num === 'number').sort((a, b) => ((a.num + 9) % 10) - ((b.num + 9) % 10));
  $('squads').innerHTML = mine.map(s => {
    const n = s.alive.length; const etas = msgs.filter(m => m.squad === s).map(m => Math.hypot(s.cx - m.x, s.cz - m.z) / MSG_SPEED);
    const st = n ? (s.engaged > 0.2 ? '<span style="color:#f88">交戦中</span>' : MODE_JP[s.mode]) + (s.mor < 35 ? ' <span style="color:#f86">士気低下</span>' : '') + (s.alive.some(m => m.rj) ? ` <span style="color:#9cf">援軍${s.alive.filter(m => m.rj).length}人 合流中</span>` : '') : '全滅';
    const mo = n ? `<i class="mor" title="士気"><i style="width:${Math.round(s.mor)}%;background:${s.mor > 60 ? '#7c6' : s.mor > 30 ? '#db4' : '#e54'}"></i></i>` : '';
    const rf = s.reinfT ? ` <span style="color:#9cf">援軍${Math.max(0, Math.ceil(s.reinfT - gameT))}秒</span>` : '';
    return `<div class="sq ${selected.has(s.num) ? 'sel' : ''} ${n ? '' : 'dead'}"><b>${s.num}</b> ${s.T.name} <span class="cnt">${n}/${s.full}</span> ${mo}<span class="fm2">${FORMS[s.form].name}</span> ${st}${etas.length ? ` ✉${Math.ceil(Math.min(...etas))}秒` : ''}${rf}</div>`;
  }).join('');
  const lf = RULE === 'loss' && phase === 'battle' ? armyLeft() : null; // 兵の損害ルール：各軍の兵の残り
  const armies = [...Array(NT).keys()].map(t => `<span style="color:${TEAM_CSS[t]};${elim[t] ? 'opacity:.4;text-decoration:line-through' : ''}">${isGen(t) ? '★' : ''}${TEAM_NAME[t]}${t === ME ? '(あなた)' : COOP && ally(t, ME) ? '(味方)' : ''}${lf ? ` ${Math.round(lf[t] * 100)}%` : ''}</span>`).join(' ');
  let o;
  if (phase === 'deploy') o = `<b style="color:#e8c77a">布陣</b>　開戦まで ${Math.ceil(deployT)}秒　<span style="font-size:12px">Tab の地図で部隊をドラッグして配置 ／ ${NET.mode === 'solo' ? 'Enter で開戦' : 'Enter で準備完了'}</span>`;
  else if (zone) { const hd = zone.holder ?? -1; o = `${RULE === 'loss' ? '敵兵を削れ（残り2割で総崩れ）' : '敵将を討て'} ／ ${MAPS[MAP].zone ? (MAPS[MAP].zn || (MAP === 'mesa' ? '中央台地' : '丘')) : ''}：${hd >= 0 ? `<span style="color:${TEAM_CSS[hd]}">${COOP ? (ally(hd, ME) ? '味方' : '敵') : TEAM_NAME[hd] + '軍'}が確保</span>` : '争奪中'}`; }
  else o = COOP ? `協力戦　敵の総大将<span style="color:#ffd040">★</span>を討てば敵全軍が崩れる（味方の★が討たれたら負け）${ODDS > 1 ? `　敵は${ODDS}倍` : ''}${NET.mode !== 'guest' ? `　全軍方針：${STANCE_JP[STANCE[SIDE[ME]]] || '攻めよ'}` : ''}` : RULE === 'loss' ? `${NT > 2 ? '乱戦　' : ''}敵の兵を8割削るか敵将を討てば勝ち（軍名の横の％が兵の残り）` : NT > 2 ? '乱戦　最後まで将が生き残った軍の勝ち' : '敵将を討ち取れ（敵軍の真ん中にいる）';
  const al = ents.filter(e => ally(e.team, ME) && e.alive).length, seen = ents.filter(e => !ally(e.team, ME) && e.alive && e.seen).length;
  $('obj').innerHTML = `${o}<br>${armies}　｜　味方 ${al}　見えている敵 ${seen}　｜　${todLabel()}${spectate ? '　<span style="color:#9cf">観戦中（WASD・Space/C で移動）</span>' : ''}`;
  const h = horses[ME], near = h && !player.mounted && Math.hypot(player.x - h.x, player.z - h.z) < 3.5;
  $('hint').innerHTML = `<b>F</b> 照準へ移動 <b>C</b> 突撃 <b>H</b> 待機 <b>X</b> 撤退 <b>R</b> 集結 <b>G</b> 護衛 <b>T</b> 構え${isGen(ME) && NT > 2 ? ' <b>B</b> 全軍方針' : ''}<br><b>Tab</b> 地図 <b>1-0</b> 部隊 <b>@</b> 全部隊 <b>V</b> 視点 <b>E</b> ${player.mounted ? '下馬' : '乗馬'}<br><b>Q</b>＋数字 陣形（横隊・一列・縦隊・方陣・楔形・散開・盾壁）`;
  $('wpninfo').innerHTML = `${WEAPONS[player.wpn].name}　${ARMORS[heroArmor[ME]].name}${player.mounted ? `　<span style="color:#e8c77a">騎乗中 ${Math.round(Math.abs(h.spd) * 3.6)}km/h</span>` : near ? '　<span style="color:#e8c77a">E で乗馬</span>' : ''}`;
  $('lockmsg').style.display = (document.pointerLockElement || mapOpen || TEST || ended || $('end').style.display === 'flex') ? 'none' : 'block';
  $('netinfo').textContent = (PERF.fps ? `${PERF.fps}fps 画質${{ auto: '自動', high: '高', mid: '中', low: '低', potato: '最低' }[LO.q] || '自動'}${LO.q === 'auto' ? `(${Math.round(curPR * 100)}%${usePost ? '' : '・軽量'})` : ''}　` : '') + (NET.mode === 'solo' ? '' : `オンライン（${NET.mode === 'host' ? 'ホスト' : 'ゲスト'}・${NET.via}）部屋 ${NET.room}　${NET.ping ? `遅延 約${NET.ping}ms` : ''}`);
  const rb = $('readyBtn'); if (rb) { rb.style.display = phase === 'deploy' ? 'inline-block' : 'none'; rb.textContent = NET.mode === 'solo' ? `開戦（残り${Math.ceil(deployT)}秒）` : ready.has(ME) ? `準備完了（他の将を待っています ${Math.ceil(deployT)}秒）` : `準備完了（残り${Math.ceil(deployT)}秒）`; }
  const bl = [], cp = camera.position; let march = 0, far = 0; for (const s of squads) { const n = s.alive.length; if (!n) continue; if (s.engaged > 0.05) { bl.push({ x: s.cx, z: s.cz, n: s.engaged * n }); far += s.engaged * n; }
    if (s.moving && Math.hypot(s.cx - cp.x, s.cz - cp.z) < 70) march += n * (s.T.mounted ? 3 : 1) * (1 - Math.hypot(s.cx - cp.x, s.cz - cp.z) / 70); }
  SFX.setBattle(bl, march, far);
}

// =====================================================================
// 描画
// =====================================================================
const genFlags = [], FLAG_BACK = new THREE.Matrix4().makeTranslation(0, 0.08, -0.24);
let blobIM = null, MAT, crowds = [[], []], samCrowds = [], heroRigs = [null, null], msgCrowds = [null, null], IMarrow, flagIM = [], poleIM, bannerList = [], aimRing, mapImg, mapC, fogC, sun, skyObj, grassIM, grassCenter = null, windU = { value: 0 };
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _rotY = new THREE.Matrix4(), TREES = [], O = newOut(), P = newPose(), MW = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

// 兵士をまとめて描くクラス（体のパーツごとに1つの InstancedMesh）
// 兵の群れ：部位ごとの InstancedMesh。毎フレーム、映っている兵だけを先頭から詰めて書く（映らない兵は頂点処理もしない）
const SMALL = new Set(['couter', 'hand', 'poleyn', 'tasset']); // 遠くの兵では省く小さな部品
class Crowd {
  constructor(team, armorId, cap, kinds) {
    const b = buildBody(team, armorId, false), mk = (geo, n) => { const im = new THREE.InstancedMesh(geo, MAT, n); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; im.count = 0; scene.add(im); this.all.push(im); return im; };
    this.all = []; this.cap = cap; this.parts = {}; this.team = team; this.armorId = armorId; this.pcap = cap; this.prox = new Map(); this.mk = mk;
    cap = Math.min(cap, FULL_CAP); // 細かい形で描くのは近くの兵だけ（遠くは軽い人形）
    for (const k of SIDED) if (b[k]) this.parts[k] = mk(b[k], cap * 2);
    for (const k of SINGLE) if (b[k]) this.parts[k] = mk(b[k], cap);
    this.lhead = kinds.light ? mk(buildLightHelm(team, false), cap) : null;
    this.wpn = {}; for (const k of kinds.wpn) this.wpn[k] = mk(buildWeapon(k, team, false), cap);
    this.shd = {}; for (const k of kinds.shd) this.shd[k] = mk(buildShield(team, k, false), cap);
    if (kinds.horse) { const hp = buildHorse(team, kinds.horse, false, armorId); this.hb = mk(hp.body, cap); this.hn = mk(hp.neck, cap); this.hl = mk(hp.leg, cap * 4); this.hd = mk(hp.legL, cap * 4); }
  }
  begin() { for (const im of this.all) im.count = 0; }
  // 遠くの兵：軽い人形を1つ置く（脚の振りは aAnim = [歩きの位相, 振れ幅(騎乗はマイナス)]）
  proxy(e, dead, mounted, lo) {
    const key = `${e.wpn}|${e.shieldKind || ''}|${mounted ? 1 : 0}|${e.light ? 1 : 0}|${lo ? 1 : 0}`; let im = this.prox.get(key);
    if (!im) { const geo = buildProxy(this.team, this.armorId, { wpn: e.wpn, shield: e.shieldKind, mounted, light: e.light, lo });
      geo.setAttribute('aAnim', new THREE.InstancedBufferAttribute(new Float32Array(this.pcap * 2), 2).setUsage(THREE.DynamicDrawUsage));
      im = new THREE.InstancedMesh(geo, PMAT, this.pcap); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = !lo; im.receiveShadow = true; im.count = 0; scene.add(im); this.all.push(im); this.prox.set(key, im); } // とても遠い人形は影を落とさない（足もとの丸影だけ）
    const i = im.count; if (i >= this.pcap) return; im.count++;
    const m = im.instanceMatrix.array, o = i * 16, sc = e.scale || 1, y = e.y ?? H(e.x, e.z);
    if (!dead) { const c = Math.cos(e.face) * sc, sn = Math.sin(e.face) * sc;
      m[o] = c; m[o + 1] = 0; m[o + 2] = -sn; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = sc; m[o + 6] = 0; m[o + 7] = 0; m[o + 8] = sn; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0; m[o + 12] = e.x; m[o + 13] = y; m[o + 14] = e.z; m[o + 15] = 1; }
    else { MW.makeRotationZ(e.id & 1 ? 1.5 : -1.5).premultiply(_rotY.makeRotationY(e.face)); MW.elements[12] = e.x; MW.elements[13] = y + (mounted ? 0.4 : 0.2); MW.elements[14] = e.z; MW.toArray(m, o); }
    const a = im.geometry.attributes.aAnim.array; a[i * 2] = e.phase || 0; a[i * 2 + 1] = dead ? 0 : mounted ? -clamp((e.spd || 0) / 9, 0, 1) * 0.5 : clamp((e.spd || 0) / 3.5, 0, 1) * 0.5;
  }
  // 姿勢を書き、兵ごとに控え（e._mc）を残す。間引いたフレームは put(e) で控えをそのまま書く
  write(e, O, horse, far) {
    const P = this.parts, L = e._ml || (e._ml = []), c = e._mc || (e._mc = new Float32Array(40 * 16)); let j = 0; L.length = 0;
    const add = (im, m) => { m.toArray(c, j); j += 16; L.push(im); };
    for (const k of SIDED) { const im = P[k]; if (im && !(far && SMALL.has(k))) { add(im, O.p[k][0]); add(im, O.p[k][1]); } }
    for (const k of SINGLE) { const im = P[k]; if (!im) continue; if (k === 'head' && e.light && this.lhead) add(this.lhead, O.p.head[0]); else add(im, O.p[k][0]); }
    if (this.wpn[e.wpn]) add(this.wpn[e.wpn], O.wpn);
    if (e.shieldKind && this.shd[e.shieldKind]) add(this.shd[e.shieldKind], O.shd);
    if (horse && this.hb) { add(this.hb, O.hb); add(this.hn, O.hn); for (let k = 0; k < 4; k++) { add(this.hl, O.hl[k]); add(this.hd, O.hl[k + 4]); } }
    this.put(e);
  }
  put(e) { const c = e._mc, L = e._ml; if (!L) return; for (let n = 0; n < L.length; n++) { const im = L[n], a = im.instanceMatrix; if (im.count >= a.count) continue; a.array.set(c.subarray(n * 16, n * 16 + 16), im.count * 16); im.count++; } }
  flush() { for (const im of this.all) { if (!im.count && im._was === 0) continue; im._was = im.count; const a = im.instanceMatrix; if (a.clearUpdateRanges) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(16, im.count * 16)); } a.needsUpdate = true;
    const an = im.geometry.attributes.aAnim; if (an) { if (an.clearUpdateRanges) { an.clearUpdateRanges(); an.addUpdateRange(0, Math.max(2, im.count * 2)); } an.needsUpdate = true; } } }
}

// 粒子（土煙・火花）
const FX = {
  make(n, additive, cloud) {
    const g = new THREE.BufferGeometry(); const pos = new Float32Array(n * 3), sz = new Float32Array(n), al = new Float32Array(n), col = new Float32Array(n * 3), sd = new Float32Array(n);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(sz, 1)); g.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1)); g.setAttribute('aColor', new THREE.BufferAttribute(col, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false,
      uniforms: { scale: { value: innerHeight / 2 } },
      vertexShader: 'attribute float aSize; attribute float aAlpha; attribute vec3 aColor; attribute float aSeed; varying float vA; varying vec3 vC; varying float vS; uniform float scale; void main(){ vA=aAlpha; vC=aColor; vS=aSeed; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=min(900.0, aSize*scale/max(0.1,-mv.z)); vA *= smoothstep(0.3, 2.0, -mv.z); gl_Position=projectionMatrix*mv; }',
      fragmentShader: cloud ? // 土煙：もくもくした柔らかい塊（上が明るく下が影）。細かい点々にはしない
        'varying float vA; varying vec3 vC; varying float vS;' + GLSL_NOISE + ' void main(){ vec2 c=gl_PointCoord-0.5; float a=vS*6.283; vec2 r=vec2(cos(a)*c.x-sin(a)*c.y, sin(a)*c.x+cos(a)*c.y); float n=fbm(r*2.6+vS*37.0); float d=length(c)*2.0+(n-0.5)*0.7; if(d>1.0) discard; float al=vA*smoothstep(1.0,0.25,d)*(0.55+0.45*n); vec3 col=vC*(0.78+0.4*(0.5-c.y)+0.12*n); gl_FragColor=vec4(col, al); }'
        : 'varying float vA; varying vec3 vC; void main(){ vec2 c=gl_PointCoord-0.5; float d=dot(c,c)*4.0; if(d>1.0) discard; gl_FragColor=vec4(vC, vA*(1.0-d)*(1.0-d)); }' });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 2; scene.add(pts);
    return { g, pts, n, list: [], pos, sz, al, col, sd };
  },
  init() { this.d = this.make(1400, false, true); this.s = this.make(400, true); this.dc = { mesa: [0.72, 0.55, 0.4], snow: [0.93, 0.95, 0.98], forest: [0.5, 0.45, 0.35] }[MAP] || [0.62, 0.55, 0.42]; this.dc0 = this.dc; },
  // 土煙：k=強さ（0.3 足音〜1 馬〜1.5 倒れた人）。風下へ流れて広がり、ゆっくり消える
  dust(x, y, z, k = 1) { if (QS.potato) return; const L = this.d.list; if (L.length >= this.d.n) L.splice(0, 8); const c = this.dc, v = 0.9 + Math.random() * 0.2;
    L.push({ x: x + (Math.random() - 0.5) * 0.6, y: y + 0.1, z: z + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.5) * 1.4 * k + 0.35, vy: (0.25 + Math.random() * 0.5) * k, vz: (Math.random() - 0.5) * 1.4 * k + 0.15, drag: 1.4,
      life: 0, max: (2.2 + Math.random() * 2) * (0.6 + k * 0.4), size: 0.8 + k * 0.9, grow: 1.1 + k * 0.6, c: [c[0] * v, c[1] * v, c[2] * v], a: 0.3 + k * 0.2, seed: Math.random() }); },
  spark(x, y, z, n, c) { const L = this.s.list; for (let i = 0; i < n; i++) { if (L.length >= this.s.n) L.shift(); L.push({ x, y, z, vx: (Math.random() - 0.5) * 5, vy: Math.random() * 4, vz: (Math.random() - 0.5) * 5, life: 0, max: 0.2 + Math.random() * 0.25 + (c ? 0.2 : 0), size: c ? 0.11 : 0.09, c: c || [1, 0.75, 0.35], a: 1, grav: 9 }); } },
  update(dt) {
    for (const P of [this.d, this.s]) { const L = P.list; let j = 0;
      for (let i = 0; i < L.length; i++) { const p = L[i]; p.life += dt; if (p.life > p.max) continue; p.vy -= (p.grav || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; L[j++] = p;
        if (p.drag) { const f = Math.exp(-p.drag * dt); p.vx = p.vx * f + 0.35 * (1 - f); p.vy *= f; p.vz = p.vz * f + 0.15 * (1 - f); } // 風下へ流れる
        const k = 1 - p.life / p.max, idx = j - 1; P.pos[idx * 3] = p.x; P.pos[idx * 3 + 1] = p.y; P.pos[idx * 3 + 2] = p.z; P.sz[idx] = p.size * (p.grav ? 1 : 1 + p.life * (p.grow || 1.5)); P.al[idx] = p.a * (p.drag ? Math.min(1, p.life * 4) * Math.pow(k, 1.4) : k); if (P.sd) P.sd[idx] = p.seed || 0; P.col[idx * 3] = p.c[0]; P.col[idx * 3 + 1] = p.c[1]; P.col[idx * 3 + 2] = p.c[2]; }
      L.length = j; for (let i = j; i < P.n; i++) P.al[i] = 0; P.g.setDrawRange(0, Math.max(1, j));
      for (const k of ['position', 'aSize', 'aAlpha', 'aColor', 'aSeed']) P.g.attributes[k].needsUpdate = true; }
  },
};

// 地形の色むら用のなめらかなノイズテクスチャ（細かい点々は使わない）
function smoothNoiseTex(size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size; const ctx = c.getContext('2d'), img = ctx.createImageData(size, size);
  const g = (n) => { const a = []; for (let i = 0; i < n * n; i++) a.push(Math.random()); return a; };
  const layers = [[8, 0.5], [16, 0.3], [32, 0.2]].map(([n, w]) => ({ n, w, v: g(n) }));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let v = 0;
    for (const L of layers) { const fx = x / size * L.n, fy = y / size * L.n, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, s = t => t * t * (3 - 2 * t);
      const at = (i, j) => L.v[((j % L.n + L.n) % L.n) * L.n + ((i % L.n + L.n) % L.n)];
      v += L.w * ((at(x0, y0) * (1 - s(tx)) + at(x0 + 1, y0) * s(tx)) * (1 - s(ty)) + (at(x0, y0 + 1) * (1 - s(tx)) + at(x0 + 1, y0 + 1) * s(tx)) * s(ty)); }
    const k = (y * size + x) * 4, b = 200 + v * 55; img.data[k] = b; img.data[k + 1] = b; img.data[k + 2] = b; img.data[k + 3] = 255; }
  ctx.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(40, 40); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ===== 地面：遠目の色むら（乾いた所・濃い所）と、近くで見える細かな起伏。細かい点々は使わない =====
const GLSL_NOISE = `
float hsh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnz(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hsh(i), hsh(i + vec2(1, 0)), u.x), mix(hsh(i + vec2(0, 1)), hsh(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * vnz(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }`;
function terrainMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 });
  const dry = MAP === 'mesa' ? 'vec3(1.1, 0.95, 0.8)' : MAP === 'snow' ? 'vec3(1.0, 1.0, 1.03)' : 'vec3(1.16, 1.04, 0.72)';
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;' + GLSL_NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float big = fbm(vWP.xz * 0.018), mid = fbm(vWP.xz * 0.11 + 3.0), sm = fbm(vWP.xz * 0.9 + 9.0);
        diffuseColor.rgb *= mix(vec3(0.82, 0.9, 0.82), ${dry}, smoothstep(0.32, 0.72, big));
        diffuseColor.rgb *= 0.86 + mid * 0.24;
        diffuseColor.rgb *= 0.94 + sm * 0.1;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float e = 0.35, k = 0.55; vec2 q = vWP.xz * 0.55;
          float c0 = fbm(q), cx = fbm(q + vec2(e * 0.55, 0.0)), cz = fbm(q + vec2(0.0, e * 0.55));
          vec3 wn = vec3(-(cx - c0) / e * k, 1.0, -(cz - c0) / e * k);
          float fade = smoothstep(60.0, 8.0, length(vWP - cameraPosition));
          normal = normalize(mix(normal, normalize(normal + (viewMatrix * vec4(wn.x, 0.0, wn.z, 0.0)).xyz), fade)); }`);
  };
  return m;
}
// ===== 木：幹と枝＋葉の塊（頂点色で内側と下を暗く、上を明るく）。針葉樹は垂れた段を重ねる =====
function treeRand(seed) { let s = seed * 9301 + 49297; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }
function mergeColored(parts) { // [geometry, 色 [r,g,b](sRGB) か 関数(x,y,z,法線y), ふんわり法線の中心 [x,y,z]]
  const ps = [], ns = [], cs = []; const lin = v => Math.pow(Math.max(0, v), 2.2);
  for (const [g0, c, soft] of parts) { if (g0.index) g0.computeVertexNormals(); const g = g0.index ? g0.toNonIndexed() : g0; if (!g0.index && !soft) g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
      if (soft) { const dx = x - soft[0], dy = y - soft[1], dz = z - soft[2], L = Math.hypot(dx, dy, dz) || 1, ex = x - soft[3], ey = y - soft[4], ez = z - soft[5], M = Math.hypot(ex, ey, ez) || 1;
        nx = dx / L * 0.5 + ex / M * 0.5; ny = dy / L * 0.5 + ey / M * 0.5; nz = dz / L * 0.5 + ez / M * 0.5; const K = Math.hypot(nx, ny, nz) || 1; nx /= K; ny /= K; nz /= K; }
      ps.push(x, y, z); ns.push(nx, ny, nz); const cc = typeof c === 'function' ? c(x, y, z, ny) : c; cs.push(lin(cc[0]), lin(cc[1]), lin(cc[2])); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(ns, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3)); return g;
}
function lumpy(g, rand, amt) { const p = g.attributes.position; const m = new Map(); // 同じ頂点は同じだけ動かして割れないようにする
  for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; if (!m.has(k)) m.set(k, 1 + (rand() - 0.5) * amt); const f = m.get(k); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f); } return g; }
function branch(x0, y0, z0, x1, y1, z1, r0, r1) { const d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), L = d.length(); const g = new THREE.CylinderGeometry(r1, r0, L, 6, 1, true).translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); return g.translate(x0, y0, z0); }
function buildBroadleaf(v, map) {
  const R = treeRand(11 + v * 7), barkC = [0.36, 0.28, 0.21], parts = [];
  const lean = (R() - 0.5) * 0.4, top = 3.4 + R() * 0.8;
  parts.push([branch(0, -0.3, 0, lean * 0.5, top, 0, 0.36, 0.17), barkC]);
  const blobs = [[lean * 0.5, top + 1.2, 0, 2.1]];
  for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2 + R(), y = 2.6 + R() * 1.6, L = 1.4 + R() * 0.8, ex = Math.cos(a) * L, ez = Math.sin(a) * L;
    parts.push([branch(lean * 0.3, y - 0.6, 0, ex, y + 0.6, ez, 0.11, 0.05), barkC]); blobs.push([ex, y + 0.9 + R() * 0.4, ez, 1.25 + R() * 0.6]); }
  const base = map === 'mesa' ? [0.42, 0.42, 0.24] : [0.2, 0.33, 0.12], hi = map === 'mesa' ? [0.6, 0.57, 0.33] : [0.42, 0.58, 0.2], cy = top + 0.6;
  for (const [x, y, z, r] of blobs) { const g = lumpy(new THREE.IcosahedronGeometry(r, 1), R, 0.3).translate(x, y, z);
    parts.push([g, (px, py, pz, ny) => { const up = THREE.MathUtils.clamp((py - (cy - 2.2)) / 4.4, 0, 1), out = THREE.MathUtils.clamp(Math.hypot(px, pz) / 3, 0, 1), k = 0.68 + up * 0.3 + out * 0.15 + Math.max(0, ny) * 0.12;
      return [0, 1, 2].map(j => (base[j] + (hi[j] - base[j]) * up) * k); }, [x, y, z, lean * 0.5, cy, 0]]); } // 葉は塊と樹冠の中心から外向きの法線でふんわり
  return mergeColored(parts);
}
function buildConifer(v, snow) {
  const R = treeRand(31 + v * 5), parts = [], H0 = 7.5 + R() * 2.5, tiers = 6;
  parts.push([branch(0, -0.3, 0, 0, H0 * 0.9, 0, 0.3, 0.06), [0.33, 0.25, 0.18]]);
  for (let k = 0; k < tiers; k++) { const t = k / tiers, y = 1.6 + t * (H0 - 2.2), r = (1 - t) * 2.5 + 0.35, h = 1.6 + (1 - t) * 0.7;
    const g = new THREE.ConeGeometry(r, h, 9, 1, true); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), yy = p.getY(i), z = p.getZ(i), rr = Math.hypot(x, z); if (rr > 0.01) { const a = Math.atan2(z, x), j = 1 + Math.sin(a * 5 + k * 1.7) * 0.12 + Math.sin(a * 9 + k) * 0.05; p.setXYZ(i, x * j, yy - (rr / r) * 0.35, z * j); } } // 枝先が垂れてギザギザ
    g.translate(0, y + h * 0.5, 0);
    const dk = [0.1, 0.2, 0.13], lt = [0.22, 0.36, 0.22];
    parts.push([g, (px, py, pz, ny) => { const rel = THREE.MathUtils.clamp((py - y) / h, 0, 1), up = py / H0; let c = [0, 1, 2].map(j => (dk[j] + (lt[j] - dk[j]) * rel) * (0.8 + up * 0.35));
      if (snow && ny > 0.35 && rel > 0.25) { const s = THREE.MathUtils.clamp((ny - 0.35) * 2.5, 0, 1); c = c.map((q, j) => q + ([0.9, 0.92, 0.95][j] - q) * s); } return c; }]); }
  return mergeColored(parts);
}
function windMaterial(base, amp, upNormal, extra) {
  base.onBeforeCompile = sh => { sh.uniforms.uTime = windU; if (extra) extra(sh);
    if (upNormal) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);'); // 草は裏も表も地面と同じ向きで照らす
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
      #else
      vec2 ip = vec2(0.0);
      #endif
      float hw = max(0.0, position.y) * ${amp.toFixed(3)};
      transformed.x += sin(uTime*1.7 + ip.x*0.35 + ip.y*0.21) * hw;
      transformed.z += cos(uTime*1.3 + ip.x*0.27 - ip.y*0.31) * hw * 0.6;`); };
  return base;
}
function flagMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 });
  m.onBeforeCompile = sh => { sh.uniforms.uTime = windU;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      float ph = instanceMatrix[3][0]*0.13 + instanceMatrix[3][2]*0.07;
      transformed.z += sin(position.x*4.0 - uTime*5.0 + ph) * 0.13 * position.x;
      transformed.y += sin(position.x*3.0 - uTime*4.0 + ph) * 0.03 * position.x;`); };
  return m;
}

// 古城跡の見た目：崩れてぎざぎざになった石壁、胸壁の残る塔、散らばった石
function buildRuins() {
  const tex = smoothNoiseTex(64), mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, map: tex }), bx = [], cy = [], rb = [], rr = treeRand(77), C = new THREE.Color();
  const block = (x, z, a, w, h, d, y) => bx.push([x, y, z, a, w, h, d, 0.8 + rr() * 0.35]);
  for (const W of WALLS) { const g = H(W.x, W.z);
    if (W.r) { cy.push([W.x, g - 1.5, W.z, W.r, W.h + 1.5]); for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; if (rr() < 0.35) continue; block(W.x + Math.sin(a) * (W.r - 0.35), W.z + Math.cos(a) * (W.r - 0.35), a, 0.95, 0.9 + rr() * 0.9, 0.7, g + W.h + 0.3); } }
    else { const n = Math.round(W.hl * 2 / 1.1), w = W.hl * 2 / n; for (let i = 0; i < n; i++) { const s = -W.hl + (i + 0.5) * w, x = W.x + W.tx * s, z = W.z + W.tz * s, end = Math.abs(s) > W.hl - 1.6, h = W.h * (end ? 0.55 + rr() * 0.3 : 0.8 + rr() * 0.3) + (i % 2 ? 0.45 : 0), y0 = H(x, z) - 1; block(x, z, W.a, w + 0.02, h + 1, 1.7, y0 + (h + 1) / 2); } }
    for (let i = 0; i < 9; i++) { const a = rr() * 6.3, d = (W.r || W.hl) * (0.6 + rr() * 0.9); rb.push([W.x + Math.sin(a) * d, W.z + Math.cos(a) * d, 0.25 + rr() * 0.5]); } }
  const M = new THREE.Matrix4(), Qr = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), base = [0.5, 0.47, 0.42];
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, bx.length); bx.forEach(([x, y, z, a, w, h, d, t], i) => { M.compose(new THREE.Vector3(x, y, z), Qr.setFromAxisAngle(Y, a), new THREE.Vector3(w, h, d)); im.setMatrixAt(i, M); im.setColorAt(i, C.setRGB(base[0] * t, base[1] * t, base[2] * t)); });
  const ic = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1.06, 1, 20), mat, cy.length); cy.forEach(([x, y, z, r, h], i) => { M.compose(new THREE.Vector3(x, y + h / 2, z), Qr.identity(), new THREE.Vector3(r, h, r)); ic.setMatrixAt(i, M); ic.setColorAt(i, C.setRGB(...base)); });
  const ir = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), mat, rb.length); rb.forEach(([x, z, s], i) => { M.compose(new THREE.Vector3(x, H(x, z) + s * 0.2, z), Qr.setFromAxisAngle(Y, x), new THREE.Vector3(s * 1.2, s * 0.8, s)); ir.setMatrixAt(i, M); ir.setColorAt(i, C.setRGB(...base)); });
  for (const o of [im, ic, ir]) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; scene.add(o); }
}
// 時刻に合わせて、太陽と月・空・霧・光・映り込みを変える
const moonDir = new THREE.Vector3(0, 1, 0), todV = { leaf: { value: 0.38 }, lit: new THREE.Vector3(0, 1, 0), env: -1, frame: 0, fog: null, near: 120, far: 640, dome: null, hemi: null };
const TC = { sunLow: new THREE.Color(0xff7a38), sunHi: new THREE.Color(0xffe9c8), moon: new THREE.Color(0x8fa8e0), fogN: new THREE.Color(0x060a14), fogG: new THREE.Color(0xd08a5c), skyD: new THREE.Color(0xcfe0ff), skyN: new THREE.Color(0x5a78b8), gD: new THREE.Color(0x5a5236), gN: new THREE.Color(0x10141c) };
function applyTod() {
  const A = DAY.all, set = DAY.day + DAY.dusk / 2, rise = A - DAY.dawn / 2, len = A - rise + set, u = ((TODP - rise + A) % A) / len; // u: 0=日の出 1=日の入り
  const el = u <= 1 ? Math.sin(Math.PI * u) * 44 : -Math.sin(Math.PI * (u - 1) * len / (A - len)) * 40, rad = Math.PI / 180;
  sun.setFromSphericalCoords(1, (90 - el) * rad, (u <= 1 ? 100 + u * 100 : 200) * rad + (u > 1 && TODP > set + DAY.night * 0.6 ? -100 * rad : 0));
  skyObj.material.uniforms.sunPosition.value.copy(sun);
  const dayI = 2.55 * smooth(-1, 16, el), moonI = 0.32 * smooth(0.6, 1, NK), dl = window._dl, glow = smooth(22, 6, el) * (1 - NK * 0.8) * (el > -12 ? 1 : 0);
  if (dayI > moonI) { todV.lit.setFromSphericalCoords(1, (90 - Math.max(el, 9)) * rad, (100 + Math.min(1, Math.max(0, u)) * 100) * rad); if (u > 1 && TODP > set + DAY.night * 0.6) todV.lit.setFromSphericalCoords(1, 81 * rad, 100 * rad); dl.intensity = dayI; dl.color.copy(TC.sunLow).lerp(TC.sunHi, smooth(4, 24, el)); }
  else { todV.lit.copy(moonDir); dl.intensity = moonI; dl.color.copy(TC.moon); }
  todV.hemi.intensity = 0.6 - 0.18 * NK; todV.hemi.color.copy(TC.skyD).lerp(TC.skyN, NK); todV.hemi.groundColor.copy(TC.gD).lerp(TC.gN, NK);
  const f = scene.fog; f.color.copy(todV.fog).lerp(TC.fogG, glow * 0.45).lerp(TC.fogN, NK); f.near = todV.near + (6 - todV.near) * NK; f.far = todV.far + (105 - todV.far) * NK;
  renderer.toneMappingExposure = 0.62 + 0.08 * NK; todV.leaf.value = 0.38 - 0.36 * NK;
  todV.dome.visible = NK > 0; todV.dome.material.uniforms.uK.value = smooth(0.2, 0.95, NK); skyObj.visible = NK < 1;
  const cu = window._clouds.material.uniforms; cu.uK.value = NK; cu.uGlow.value = glow; window._clouds.visible = NK < 1;
  FX.dc = FX.dc0.map(v => v * (1 - 0.9 * NK));
  // 空の映り込みの強さ：移り変わる間だけこまめに、あとはときどき全材質へ反映
  const E = 0.035 + 0.965 * Math.pow(1 - NK, 1.7); if (E !== todV.env ? todV.frame++ % 4 === 0 || NK === 0 || NK === 1 : todV.frame++ % 90 === 0) { todV.env = E; scene.traverse(o => { const ms = o.material; if (!ms) return; for (const m of Array.isArray(ms) ? ms : [ms]) if (m.envMapIntensity !== undefined) { if (m.userData.eb === undefined) m.userData.eb = m.envMapIntensity; m.envMapIntensity = m.userData.eb * E; } }); }
}
function initRender() {
  QS = QUAL[LO.q] || QUAL.auto;
  renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: !QS.potato, preserveDrawingBuffer: TEST, powerPreference: 'high-performance' }); usePost = QS.post; GRASS_N = QS.grass; curPR = Math.min(devicePixelRatio, QS.pr); renderer.setPixelRatio(curPR); renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.62;
  renderer.shadowMap.enabled = QS.sh > 0; renderer.shadowMap.type = QS.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  scene = new THREE.Scene(); const fogC0 = new THREE.Color({ snow: 0xc9d2dc, mesa: 0xc8a888, forest: 0x9fb0b8 }[MAP] || 0xa9bcd0); scene.fog = new THREE.Fog(fogC0, MAP === 'forest' ? 80 : MAP === 'snow' ? 90 : 120, MAP === 'snow' ? 520 : MAP === 'marsh' ? 330 : 640); if (MAP === 'marsh') scene.fog.near = 45;
  todV.fog = fogC0.clone(); todV.near = scene.fog.near; todV.far = scene.fog.far; todV.env = -1;
  camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.06, 2000); scene.add(camera);
  // ポストプロセス（光のにじみ・周辺減光・軽い粒状感）
  if (!TEST && (QS.post || LO.q === 'auto')) {
    const rt = new THREE.WebGLRenderTarget(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio(), { type: THREE.HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.22, 0.6, 0.92));
    composer.addPass(new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); } void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 d = vUv - 0.5; float v = smoothstep(0.85, 0.25, length(d) * 1.15); c.rgb *= mix(0.7, 1.0, v); c.rgb += (h(vUv * 1000.0 + uTime) - 0.5) * 0.018; gl_FragColor = c; }'
    }));
    composer.addPass(new OutputPass());
    window._grain = composer.passes[2];
  }
  MAT = armorMaterial();
  PMAT = armorMaterial(); { const ob = PMAT.onBeforeCompile; PMAT.onBeforeCompile = sh => { ob(sh); // 遠くの人形：脚を位相に合わせて前後に振る（騎乗は馬の脚）
      sh.vertexShader = sh.vertexShader.replace('attribute vec3 aMR;', 'attribute vec3 aMR;\nattribute vec2 aAnim;').replace('vMR = aMR; vObj = position;', `vMR = aMR; vObj = position;
      { float amp = aAnim.y; vec3 p = position;
        if (amp > 0.0 && p.y < 0.92 && abs(p.x) < 0.17 && abs(p.z) < 0.2) { float a = sin(aAnim.x) * amp * sign(p.x); float dy = p.y - 0.92;
          transformed.y = 0.92 + dy * cos(a) - p.z * sin(a); transformed.z = dy * sin(a) + p.z * cos(a); }
        else if (amp < 0.0 && p.y < 1.0 && abs(p.x) > 0.1 && abs(p.x) < 0.3 && abs(abs(p.z) - 0.62) < 0.15) { float a = sin(aAnim.x + (p.z > 0.0 ? 0.0 : 1.6)) * amp * sign(p.x); float dy = p.y - 1.0; float z0 = p.z > 0.0 ? 0.62 : -0.62;
          transformed.y = 1.0 + dy * cos(a) - (p.z - z0) * sin(a); transformed.z = z0 + dy * sin(a) + (p.z - z0) * cos(a); }
        transformed.y += abs(sin(aAnim.x)) * abs(amp) * 0.06; }`); };
    PMAT.customProgramCacheKey = () => 'armorProxy1'; }
  // 空と太陽
  skyObj = new Sky(); skyObj.scale.setScalar(1500); const su = skyObj.material.uniforms;
  su.turbidity.value = MAP === 'mesa' ? 7 : MAP === 'snow' ? 9 : 3.5; su.rayleigh.value = MAP === 'snow' ? 1.2 : 2.2; su.mieCoefficient.value = 0.004; su.mieDirectionalG.value = 0.85;
  sun = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(58), THREE.MathUtils.degToRad(150)); su.sunPosition.value.copy(sun); scene.add(skyObj); moonDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(52), THREE.MathUtils.degToRad(200));
  { // 夜空：濃紺の空・星・月
    const nm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.BackSide, uniforms: { uSun: { value: moonDir }, uK: { value: 0 } }, vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }',
      fragmentShader: `uniform vec3 uSun; uniform float uK; varying vec3 vD; float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        void main(){ vec3 d = normalize(vD); vec3 c = mix(vec3(0.0035, 0.006, 0.013), vec3(0.006, 0.012, 0.034), smoothstep(0.0, 0.6, d.y)); vec3 q = d * 130.0, f = fract(q) - 0.5; float s = h(floor(q)); c += vec3(0.8, 0.88, 1.0) * step(0.992, s) * smoothstep(0.3, 0.0, length(f)) * smoothstep(0.02, 0.3, d.y) * (0.15 + 0.6 * fract(s * 913.0));
          float m = dot(d, normalize(uSun)); c += vec3(0.95, 0.97, 1.0) * smoothstep(0.9994, 0.9996, m) * 1.1 + vec3(0.10, 0.13, 0.2) * pow(max(m, 0.0), 300.0); gl_FragColor = vec4(c, uK); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }` });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 16), nm); dome.renderOrder = -2; dome.frustumCulled = false; scene.add(dome); todV.dome = dome; }
  // 雲：空のドームにゆっくり流れる雲（太陽側の縁が明るい）
  { const cm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.BackSide, uniforms: { uTime: windU, uSun: { value: sun }, uK: { value: 0 }, uGlow: { value: 0 }, uCov: { value: MAP === 'snow' ? 0.62 : MAP === 'mesa' ? 0.3 : 0.46 } },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.99999; }',
      fragmentShader: 'uniform float uTime; uniform vec3 uSun; uniform float uCov, uK, uGlow; varying vec3 vD;' + GLSL_NOISE + ` void main(){ if (vD.y < 0.0) discard;
        vec2 uv = vD.xz / (vD.y + 0.12) * 1.6 + vec2(uTime * 0.006, uTime * 0.002); float n = fbm(uv) * 0.65 + fbm(uv * 3.1 + 5.0) * 0.35;
        float c = smoothstep(uCov, uCov + 0.28, n); float th = smoothstep(uCov, uCov + 0.5, fbm(uv + normalize(uSun.xz) * 0.08));
        float sd = clamp(dot(vD, uSun), 0.0, 1.0); vec3 col = mix(vec3(0.62, 0.66, 0.72), vec3(1.0, 0.98, 0.94), 1.0 - th * 0.7) + pow(sd, 8.0) * 0.35;
        col = mix(col, col * vec3(1.0, 0.56, 0.36), uGlow) * mix(1.0, 0.05, uK); gl_FragColor = vec4(col, c * smoothstep(0.0, 0.18, vD.y) * 0.9 * (1.0 - uK * 0.75)); }` });
    const clouds = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 16), cm); clouds.renderOrder = -1; clouds.frustumCulled = false; if (!QS.potato) scene.add(clouds); window._clouds = clouds; }
  const envScene = new THREE.Scene(); const sky2 = new Sky(); sky2.scale.setScalar(50); Object.keys(su).forEach(k => sky2.material.uniforms[k].value = su[k].value); envScene.add(sky2); envDressing(envScene);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(envScene, 0.02).texture;
  todV.hemi = new THREE.HemisphereLight(0xcfe0ff, 0x5a5236, 0.6); scene.add(todV.hemi);
  const dl = new THREE.DirectionalLight(0xffe9c8, 2.55); { const tl = new THREE.PointLight(0xff9a48, 16, 20, 1.7); scene.add(tl); window._torch = tl; } // 夜：手もとのたいまつの灯り
  dl.position.copy(sun).multiplyScalar(150); dl.castShadow = QS.sh > 0; dl.shadow.mapSize.set(QS.sh || 512, QS.sh || 512);
  Object.assign(dl.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 10, far: 400 }); dl.shadow.bias = -0.0004; dl.shadow.normalBias = 0.03; scene.add(dl, dl.target); window._dl = dl;
  // 地形（マップごとの色）
  const tg = new THREE.PlaneGeometry(640, 640, QS.potato ? 112 : 256, QS.potato ? 112 : 256); tg.rotateX(-Math.PI / 2);
  const pos = tg.attributes.position, col = [];
  for (let i = 0; i < pos.count; i++) pos.setY(i, H(pos.getX(i), pos.getZ(i)));
  tg.computeVertexNormals(); const nor = tg.attributes.normal;
  const cRock = MAP === 'mesa' ? new THREE.Color(0.3, 0.13, 0.065) : new THREE.Color(0.42, 0.4, 0.37), cDry = new THREE.Color(0.52, 0.5, 0.3), cSnow = new THREE.Color(0.88, 0.89, 0.92), cMud = new THREE.Color(0.3, 0.27, 0.2), cRoad = new THREE.Color(0.45, 0.38, 0.27), cForest = new THREE.Color(0.17, 0.27, 0.11);
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i), ny = nor.getY(i);
    const n = Math.sin(x * 0.021) * Math.cos(z * 0.017) * 0.5 + Math.sin(x * 0.005 + z * 0.007) * 0.5;
    if (MAP === 'mesa') { _c.setRGB(0.42 + n * 0.04, 0.24 + n * 0.03, 0.11); _c.lerp(new THREE.Color(0.3, 0.25, 0.1), clamp(Math.sin(x * 0.03) * Math.cos(z * 0.025) * 0.5 + 0.2, 0, 0.6));
      const band = Math.sin(y * 1.6) * 0.5 + 0.5; if (ny < 0.8) _c.copy(cRock).lerp(new THREE.Color(0.5, 0.22, 0.1), band * 0.6); else if (y > 6) _c.lerp(new THREE.Color(0.36, 0.2, 0.09), 0.5); }
    else if (MAP === 'snow') { _c.copy(cSnow).multiplyScalar(0.95 + n * 0.04); if (ny < 0.9) _c.lerp(new THREE.Color(0.5, 0.52, 0.55), clamp((0.9 - ny) * 5, 0, 0.8)); if (Math.hypot(x, z) < 52) _c.lerp(new THREE.Color(0.62, 0.72, 0.8), smooth(52, 44, Math.hypot(x, z))); }
    else {
      _c.setRGB(0.27 + n * 0.03, 0.4 + n * 0.05, 0.16); _c.lerp(cDry, clamp(Math.sin(x * 0.011 + 2) * Math.cos(z * 0.013) * 0.6, 0, 0.45));
      const road = MAP === 'river' || MAP === 'marsh' ? 99 : Math.abs(x - (MAP === 'mountain' ? valleyX(z) : Math.sin(z * 0.012) * 18)); if (road < 5) _c.lerp(cRoad, (1 - road / 5) * 0.75);
      if (MAP === 'forest' && forestAt(x, z)) _c.lerp(cForest, 0.7);
      if (MAP === 'marsh') { _c.lerp(new THREE.Color(0.2, 0.25, 0.12), 0.6); _c.lerp(cMud, clamp((0.6 - y) * 0.9, 0, 0.9)); }
      if (MAP === 'ruins') { const dr = Math.hypot(x, z); _c.lerp(new THREE.Color(0.36, 0.33, 0.27), smooth(58, 44, dr) * (0.55 + n * 0.2)); }
      if (MAP === 'river') { const d = Math.abs(z - riverZ(x)); if (d < 20) _c.lerp(cMud, smooth(20, 11, d) * 0.85); }
      if (ny < 0.84) _c.lerp(cRock, clamp((0.84 - ny) * 4, 0, 1)); if (y > 55) _c.lerp(cSnow, clamp((y - 55) / 15, 0, 1)); }
    col.push(_c.r, _c.g, _c.b); }
  tg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const terrain = new THREE.Mesh(tg, terrainMaterial()); terrain.receiveShadow = true; scene.add(terrain);
  // 川の水面と石橋 ／ 凍った湖
  if (MAP === 'river') {
    const wg = new THREE.PlaneGeometry(640, 34, 160, 4); wg.rotateX(-Math.PI / 2); const wp = wg.attributes.position; for (let i = 0; i < wp.count; i++) wp.setZ(i, wp.getZ(i) + riverZ(wp.getX(i)));
    const water = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: 0x3d5a62, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.82, envMapIntensity: 1.2 })); water.position.y = WATER_Y; water.receiveShadow = true; scene.add(water);
    const stone = new THREE.MeshStandardMaterial({ color: 0x7d7468, roughness: 0.92, map: smoothNoiseTex(64) }), bz = riverZ(BRIDGE_X), bridge = new THREE.Group();
    bridge.add(new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.5, 36), stone)); for (const sx of [-3.5, 3.5]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.8, 36), stone); r.position.set(sx, 0.6, 0); bridge.add(r); }
    for (const zz of [-8, 0, 8]) { const pier = new THREE.Mesh(new THREE.BoxGeometry(6.6, 3.2, 2), stone); pier.position.set(0, -1.8, zz); bridge.add(pier); }
    bridge.position.set(BRIDGE_X, 0.55, bz); bridge.traverse(o => { o.castShadow = o.receiveShadow = true; }); scene.add(bridge);
  }
  if (MAP === 'marsh') { const wg = new THREE.PlaneGeometry(640, 640); wg.rotateX(-Math.PI / 2); const water = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: 0x37463a, roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.86, envMapIntensity: 0.9 })); water.position.y = WATER_Y; water.receiveShadow = true; scene.add(water); }
  if (MAP === 'ruins') buildRuins();
  if (MAP === 'snow') { const ice = new THREE.Mesh(new THREE.CircleGeometry(50, 64), new THREE.MeshStandardMaterial({ color: 0xc4dbe6, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.88, envMapIntensity: 1.3 })); ice.rotation.x = -Math.PI / 2; ice.position.y = -1.15; ice.receiveShadow = true; scene.add(ice); }
  // 草（カメラの近くだけ、風で揺れる）
  // 草の葉：根元から先へ反って細くなる3節の葉。法線は上向き（地面と同じ明るさになじむ）
  const gg = new THREE.BufferGeometry(); { const ps = [], cs = [], ns = [];
    const pal = MAP === 'mesa' ? [[0.36, 0.28, 0.11], [0.46, 0.37, 0.16]] : MAP === 'snow' ? [[0.52, 0.52, 0.42], [0.62, 0.6, 0.48]] : [[0.3, 0.42, 0.15], [0.38, 0.5, 0.19], [0.48, 0.5, 0.24], [0.27, 0.39, 0.14]];
    const base = MAP === 'mesa' ? [0.22, 0.16, 0.07] : MAP === 'snow' ? [0.42, 0.4, 0.32] : [0.19, 0.29, 0.09];
    for (let i = 0; i < 14; i++) { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.5, h = 0.16 + Math.random() * 0.26, w = 0.018 + Math.random() * 0.01;
      const bx = Math.cos(a) * r, bz = Math.sin(a) * r, d = Math.random() * Math.PI, cx = Math.cos(d), sz = Math.sin(d), bend = (0.25 + Math.random() * 0.5) * h, bd = Math.random() * Math.PI * 2, tc = pal[(Math.random() * pal.length) | 0];
      const pt = k => { const t = k / 2, o = bend * t * t; return [bx + Math.cos(bd) * o, h * t * (1 - 0.15 * t), bz + Math.sin(bd) * o, w * (1 - t)]; };
      const col = k => { const t = k / 2; return [0, 1, 2].map(j => base[j] + (tc[j] - base[j]) * Math.min(1, t * 1.4)); };
      for (let k = 0; k < 2; k++) { const A = pt(k), B = pt(k + 1), cA = col(k), cB = col(k + 1);
        const v = [[A[0] - cx * A[3], A[1], A[2] - sz * A[3]], [A[0] + cx * A[3], A[1], A[2] + sz * A[3]], [B[0] + cx * B[3], B[1], B[2] + sz * B[3]], [B[0] - cx * B[3], B[1], B[2] - sz * B[3]]], c = [cA, cA, cB, cB];
        for (const q of [0, 1, 2, 0, 2, 3]) { ps.push(...v[q]); cs.push(...c[q]); ns.push(0, 1, 0); } } }
    gg.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); gg.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3)); gg.setAttribute('normal', new THREE.Float32BufferAttribute(ns, 3)); }
  grassIM = new THREE.InstancedMesh(gg, windMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), 0.12, true), 9000); grassIM.frustumCulled = false; grassIM.receiveShadow = true; scene.add(grassIM);
  // 木と岩（シード固定なので全員で同じ配置）。陣地の中には生やさない
  seed = 12345; const trees = []; const nT = { mountain: 1100, hill: 450, forest: 2200, mesa: 70, snow: 650, river: 420 }[MAP] || 300;
  const inCamp = (x, z, m) => { for (let t = 0; t < NT; t++) { const [lx, d] = toFrame(t, x, z), Z = zoneDims(t); if (Math.abs(lx) < Z.w + m && d > Z.d0 - m - 40 && d < Z.d1 + m) return true; } return false; };
  for (let i = 0; i < nT * 4 && trees.length < nT; i++) { const x = (rnd() - 0.5) * 560, z = (rnd() - 0.5) * 560;
    if (inCamp(x, z, MAP === 'mountain' ? 4 : 10)) continue;
    if (zone && Math.hypot(x - zone.x, z - zone.z) < zone.r + 6) continue;
    if (MAP === 'forest') { if (!forestAt(x, z) && rnd() < 0.93) continue; }
    else if (MAP === 'river') { if (Math.abs(z - riverZ(x)) < 22) continue; if (rnd() < 0.5 && Math.abs(x) < 200) continue; }
    else if (MAP === 'mesa') { if (H(x, z) > 5) continue; }
    else if (MAP === 'ruins') { if (Math.hypot(x, z) < 82 || wallAt(x, z)) continue; }
    else if (MAP === 'marsh') { if (H(x, z) < 0.2) continue; }
    else if (MAP === 'snow') { if (Math.hypot(x, z) < 62) continue; }
    else if (MAP !== 'mountain' && rnd() < 0.5 && Math.abs(x) < 200) continue;
    trees.push([x, z, 0.8 + rnd() * 0.7, rnd() < ({ mountain: 0.75, forest: 0.6, snow: 0.95, mesa: 0 }[MAP] ?? 0.4)]); }
  TREES.length = 0; for (const [x, z, sc] of trees) TREES.push([x, z, H(x, z), sc]);
  const conif = trees.filter(t => t[3]), decid = trees.filter(t => !t[3]);
  const TV = 3; // 木の形は3通りを使い回す
  const mkIM = (geo, mat, list) => { if (!list.length) return null; const im = new THREE.InstancedMesh(geo, mat, list.length); list.forEach(([x, z, s], i) => { MW.compose(_p.set(x, H(x, z) - 0.2, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), x * 7.1), _s.set(s * (0.92 + ((x * 3.7) % 0.16 + 0.16) % 0.16), s * (0.9 + ((z * 5.3) % 0.25 + 0.25) % 0.25), s)); im.setMatrixAt(i, MW); }); im.castShadow = true; im.receiveShadow = true; scene.add(im); return im; };
  const treeMat = windMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }), 0.018, false, sh => { // 葉は光が透けるので下側も真っ黒にしない
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse += diffuseColor.rgb * uLeaf;').replace('void main() {', 'uniform float uLeaf;\nvoid main() {'); sh.uniforms.uLeaf = todV.leaf; });
  for (let v = 0; v < TV; v++) { const pick = l => l.filter((t, i) => i % TV === v);
    mkIM(buildConifer(v, MAP === 'snow'), treeMat, pick(conif));
    mkIM(buildBroadleaf(v, MAP), treeMat, MAP === 'mesa' ? pick(decid).map(t => [t[0], t[1], t[2] * 0.6]) : pick(decid)); }
  if (MAP !== 'field') { const rocks = []; const nR = MAP === 'mesa' ? 420 : 160; for (let i = 0; i < nR * 2 && rocks.length < nR; i++) { const x = (rnd() - 0.5) * 540, z = (rnd() - 0.5) * 540; const ny = H(x + 1, z) - H(x - 1, z); if (inCamp(x, z, 0)) continue; if (MAP === 'mountain' ? Math.abs(x - valleyX(z)) < 32 : MAP === 'mesa' ? false : Math.abs(ny) < 0.6) continue; rocks.push([x, z, 0.6 + rnd() * 1.6]); }
    mkIM(new THREE.DodecahedronGeometry(1.2, 0).scale(1.3, 0.7, 1), new THREE.MeshStandardMaterial({ color: MAP === 'mesa' ? 0x8a5a40 : MAP === 'snow' ? 0x8a8c90 : 0x77736c, roughness: 0.9, flatShading: true }), rocks); }
  // 目標地点
  if (zone) { const zy = H(zone.x, zone.z);
    const stakes = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 5).translate(0, 1.1, 0), new THREE.MeshStandardMaterial({ color: 0x6b4a2a }), 32);
    for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2, x = zone.x + Math.cos(a) * zone.r, z = zone.z + Math.sin(a) * zone.r; MW.makeTranslation(x, H(x, z) - 0.2, z); stakes.setMatrixAt(i, MW); }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 11, 8).translate(0, 5.5, 0), new THREE.MeshStandardMaterial({ color: 0x4a3a2a })); pole.position.set(zone.x, zy, zone.z); pole.castShadow = true;
    const fg = new THREE.PlaneGeometry(4, 2.6, 12, 4).translate(2, 0, 0); fg.setAttribute('color', new THREE.Float32BufferAttribute(new Array(fg.attributes.position.count * 3).fill(1), 3));
    zone.flagMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, side: THREE.DoubleSide, roughness: 0.85 }); zone.flag = new THREE.Mesh(fg, zone.flagMat); zone.flag.position.set(zone.x, zy + 9.4, zone.z);
    scene.add(stakes, pole, zone.flag); }
  // 兵士（軍ごと）
  for (let t = 0; t < NT; t++) {
    const n = ents.filter(e => e.team === t && e.type !== 'hero').length;
    crowds[t] = new Crowd(t, teamArmor[t], n, { light: true, wpn: ['arming', 'spear', 'bow', 'lance', 'poleaxe'], shd: [ARMORS[teamArmor[t]].shield, 'pavise'], horse: 'caparison' });
    let i = 0; for (const e of ents) if (e.team === t && e.type !== 'hero') e.ci = i++;
    const ns = ents.filter(e => e.team === t && e.type === 'samurai').length; samCrowds[t] = ns ? new Crowd(t, 'samurai', ns, { light: false, wpn: ['katana'], shd: [], horse: null }) : null; // 侍の隊は軍の鎧に関係なく侍の鎧
    msgCrowds[t] = new Crowd(t, 'brigandine', 60, { light: false, wpn: [], shd: [], horse: 'messenger' });
  }
  // 将（細かいモデル）と自分の馬
  for (let t = 0; t < NT; t++) {
    const h = heroes[t], parts = buildBody(t, heroArmor[t], true); parts.weapon = buildWeapon(h.wpn, t, true);
    if (h.shieldKind) parts.shield = buildShield(t, h.shieldKind, true); else if (h.W.twin) parts.shield = buildWeapon(h.wpn, t, true); /* 双剣の左手 */
    if (horses[t]) parts.horse = buildHorse(t, 'barded', true, heroArmor[t]);
    heroRigs[t] = new Rig(scene, MAT, parts);
  }
  IMarrow = new THREE.InstancedMesh(buildArrow(), MAT, 800); IMarrow.frustumCulled = false; for (let i = 0; i < 800; i++) IMarrow.setMatrixAt(i, ZERO); scene.add(IMarrow);
  // 部隊旗（旗手が掲げる）
  const fgeo = new THREE.PlaneGeometry(1.3, 0.85, 26, 17).translate(0.65, 0, 0); const fpos = fgeo.attributes.position;
  poleIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.025, 0.03, 4.4, 5).translate(0, 2.2, 0), new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: 0.8 }), squads.length); poleIM.frustumCulled = false; poleIM.castShadow = true; scene.add(poleIM);
  for (let t = 0; t < NT; t++) { const fc = []; const c1 = new THREE.Color(TEAM_CLOTH[t]), c2 = new THREE.Color(TEAM_CLOTH2[t]);
    for (let i = 0; i < fpos.count; i++) { const x = fpos.getX(i), y = fpos.getY(i), u = x - 0.65;
      const em = [Math.abs(y - Math.abs(u) * 0.9 + 0.12) < 0.07, Math.abs(x - 0.5) < 0.06 || Math.abs(y) < 0.06, Math.abs(y - u * 0.65) < 0.07 || Math.abs(y + u * 0.65) < 0.07, Math.abs(y - 0.12) < 0.09 || Math.abs(y + 0.2) < 0.04, Math.abs(u) < 0.09 || Math.abs(y + 0.15) < 0.05][t];
      const c = em ? c2 : c1; fc.push(c.r, c.g, c.b); }
    const g = fgeo.clone(); g.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
    const im = new THREE.InstancedMesh(g, flagMaterial(), squads.length); im.frustumCulled = false; im.castShadow = true; for (let i = 0; i < squads.length; i++) im.setMatrixAt(i, ZERO); scene.add(im); flagIM[t] = im; }
  for (const s of squads) { const cv = document.createElement('canvas'); cv.width = 160; cv.height = 48;
    const tex = new THREE.CanvasTexture(cv); const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, sizeAttenuation: false, transparent: true }));
    sp.scale.set(0.085, 0.0255, 1); sp.renderOrder = 10; scene.add(sp); bannerList.push({ s, sp, cv, tex, key: '' }); { const tg = window._tgTex || (window._tgTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,230,160,1)'); g.addColorStop(0.2, 'rgba(255,150,50,.7)'); g.addColorStop(1, 'rgba(255,90,10,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })()); const b = bannerList[bannerList.length - 1]; b.torch = new THREE.Sprite(new THREE.SpriteMaterial({ map: tg, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); b.torch.scale.setScalar(1.1); scene.add(b.torch); } }
  // 帥旗：総大将が背負う大旗（燕尾の旗に金と黒の縁、光条を背にした「帥」の印、黒漆の竿に金具と穂先、吹き流しと房）
  genFlags.length = 0;
  if (COOP) for (let t = 0; t < NT; t++) { if (!isGen(t)) continue;
    const hex = n => '#' + n.toString(16).padStart(6, '0'), col = new THREE.Color(TEAM_CLOTH[t]), c2 = hex(TEAM_CLOTH2[t]);
    const gold = t === 3 ? '#f3dc8e' : '#d9ae48', goldL = '#f6dc8a', dark = '#17110b';
    const W = 640, H = 460, NOTCH = 150;
    const drawFlag = mirrorText => { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
      const shape = () => { c.beginPath(); c.moveTo(0, 0); c.lineTo(W, 0); c.lineTo(W - NOTCH, H / 2); c.lineTo(W, H); c.lineTo(0, H); c.closePath(); };
      shape(); c.save(); c.clip();
      const lg = c.createLinearGradient(0, 0, 0, H); lg.addColorStop(0, '#' + col.clone().offsetHSL(0, 0, 0.08).getHexString()); lg.addColorStop(1, '#' + col.clone().offsetHSL(0, 0, -0.08).getHexString()); c.fillStyle = lg; c.fillRect(0, 0, W, H);
      const rg = c.createRadialGradient(W * 0.42, H / 2, 40, W * 0.42, H / 2, W * 0.7); rg.addColorStop(0, 'rgba(255,240,200,0.16)'); rg.addColorStop(1, 'rgba(0,0,0,0.35)'); c.fillStyle = rg; c.fillRect(0, 0, W, H);
      // 尾へ流れる2本の帯
      c.strokeStyle = c2; c.globalAlpha = 0.85; c.lineWidth = 16; for (const y of [H * 0.2, H * 0.8]) { c.beginPath(); c.moveTo(60, y); c.lineTo(W, y + (y < H / 2 ? 1 : -1) * 0); c.stroke(); } c.globalAlpha = 1;
      c.strokeStyle = dark; c.lineWidth = 5; for (const y of [H * 0.2 - 11, H * 0.2 + 11, H * 0.8 - 11, H * 0.8 + 11]) { c.beginPath(); c.moveTo(60, y); c.lineTo(W, y); c.stroke(); }
      // 縁（外から 別色・黒・金）
      shape(); c.lineJoin = 'miter'; c.strokeStyle = c2; c.lineWidth = 64; c.stroke(); c.strokeStyle = dark; c.lineWidth = 48; c.stroke(); c.strokeStyle = gold; c.lineWidth = 36; c.stroke(); c.strokeStyle = goldL; c.lineWidth = 8; c.stroke();
      // 竿を通す袖（黒地に金の帯）
      c.fillStyle = dark; c.fillRect(0, 0, 48, H); c.fillStyle = gold; for (let y = 30; y < H - 20; y += 70) c.fillRect(4, y, 40, 12);
      c.fillStyle = gold; c.fillRect(44, 0, 6, H);
      // 印：光条・黒い円・金の二重輪・帥
      const cx = W * 0.42, cy = H / 2, R = 128;
      c.fillStyle = gold; for (let k = 0; k < 24; k++) { const a0 = k / 24 * Math.PI * 2, L = k % 2 ? R + 34 : R + 70, w = 0.07; c.beginPath(); c.moveTo(cx + Math.cos(a0 - w) * (R - 6), cy + Math.sin(a0 - w) * (R - 6)); c.lineTo(cx + Math.cos(a0) * L, cy + Math.sin(a0) * L); c.lineTo(cx + Math.cos(a0 + w) * (R - 6), cy + Math.sin(a0 + w) * (R - 6)); c.fill(); }
      c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 18; c.fillStyle = dark; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill(); c.shadowBlur = 0;
      c.strokeStyle = gold; c.lineWidth = 12; c.beginPath(); c.arc(cx, cy, R - 10, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = c2; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, R - 24, 0, Math.PI * 2); c.stroke();
      c.save(); c.translate(cx, cy + 6); if (mirrorText) c.scale(-1, 1);
      c.font = 'bold 170px "Hiragino Mincho ProN","Yu Mincho","YuMincho",serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 10; c.strokeStyle = '#000'; c.strokeText('帥', 0, 0);
      const tg = c.createLinearGradient(0, -80, 0, 80); tg.addColorStop(0, '#fff1b8'); tg.addColorStop(0.5, goldL); tg.addColorStop(1, '#b8892c'); c.fillStyle = tg; c.fillText('帥', 0, 0); c.restore();
      c.restore();
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; return tex; };
    const wave = (m, amp, len) => { m.onBeforeCompile = sh => { sh.uniforms.uTime = windU; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      float fx = position.x / ${len.toFixed(2)};
      transformed.z += (sin(position.x * 2.4 - uTime * 3.4) * 0.8 + sin(position.x * 4.1 - uTime * 5.3 + position.y * 1.3) * 0.25) * ${amp.toFixed(3)} * fx;
      transformed.y += sin(position.x * 1.7 - uTime * 2.6) * 0.05 * position.x - 0.06 * fx * fx;`); }; return m; };
    const FW = 1.85, FH = 1.33;
    const fgeo = new THREE.PlaneGeometry(FW, FH, 22, 8).translate(FW / 2, 0, 0);
    const front = wave(new THREE.MeshStandardMaterial({ map: drawFlag(false), side: THREE.FrontSide, roughness: 0.75, alphaTest: 0.5 }), 0.24, FW);
    const back = wave(new THREE.MeshStandardMaterial({ map: drawFlag(true), side: THREE.BackSide, roughness: 0.75, alphaTest: 0.5 }), 0.24, FW);
    const g = new THREE.Group(), flag = new THREE.Group(); flag.add(new THREE.Mesh(fgeo, front), new THREE.Mesh(fgeo, back)); flag.children.forEach(m => m.castShadow = true);
    flag.position.y = 2.82; flag.rotation.y = Math.PI / 2 + 0.25;
    const lac = new THREE.MeshStandardMaterial({ color: 0x15100c, roughness: 0.3, metalness: 0.1 }), gm = new THREE.MeshStandardMaterial({ color: 0xd4a64c, metalness: 1, roughness: 0.28 }), st = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 1, roughness: 0.22 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 3.72, 10).translate(0, 1.74, 0), lac); pole.castShadow = true;
    const parts = [pole];
    for (const y of [0.55, 1.1, 1.65, 2.08]) parts.push(new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.05, 10).translate(0, y, 0), gm)); // 金の輪
    // 穂先：金の口金・玉・鍔・鋼の刃
    parts.push(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.12, 10).translate(0, 3.6, 0), gm), new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8).translate(0, 3.7, 0), gm));
    parts.push(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.025, 0.04).translate(0, 3.77, 0), gm));
    for (const sx of [-1, 1]) parts.push(new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.07, 6).rotateZ(-sx * Math.PI / 2).translate(sx * 0.13, 3.77, 0), gm)); // 鍔の先
    { const sh = new THREE.Shape(); sh.moveTo(-0.045, 0); sh.quadraticCurveTo(-0.075, 0.13, 0, 0.42); sh.quadraticCurveTo(0.075, 0.13, 0.045, 0); sh.closePath();
      const bl = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 1, curveSegments: 10 }).translate(0, 3.785, -0.006); parts.push(new THREE.Mesh(bl, st)); }
    // 吹き流し（2本、軍の色と別色）と金の房
    for (const [k, cc] of [[0, TEAM_CLOTH[t]], [1, TEAM_CLOTH2[t]]]) { const L = 1.5 - k * 0.2, rg = new THREE.PlaneGeometry(L, 0.09, 14, 1).translate(L / 2, 0, 0);
      const pa = rg.attributes.position; for (let i = 0; i < pa.count; i++) pa.setY(i, pa.getY(i) * (1 - pa.getX(i) / L * 0.7)); // 先細り
      const m = new THREE.Mesh(rg, wave(new THREE.MeshStandardMaterial({ color: cc, side: THREE.DoubleSide, roughness: 0.7 }), 0.32, L));
      m.position.y = 3.56 - k * 0.05; m.rotation.set(0, Math.PI / 2 + 0.25 + (k ? 0.55 : -0.5), -0.06); /* 旗の上を、旗の面から左右に離して流す */ parts.push(m); }
    for (const sx of [-1, 1]) { const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.5, 4).rotateZ(sx * 0.18).translate(sx * 0.045, 3.27, 0), gm);
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6).translate(sx * 0.09, 3.02, 0), gm), tas = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.2, 8).translate(sx * 0.09, 2.9, 0), gm); parts.push(cord, knot, tas); }
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.032, 0.16, 10).translate(0, 0.02, 0), gm); // 腰の受け
    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.07).translate(0, 0.52, 0.02), new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: 0.8 })); // 肩の高さの留め具
    g.add(flag, ...parts, cup, clip); g.matrixAutoUpdate = false; scene.add(g); genFlags.push({ t, g, flag }); }
  { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(0.55, 'rgba(0,0,0,0.3)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    const bg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); // 足もとの丸い影（影の届かない遠くの兵も地面に立って見えるように）
    blobIM = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), ents.length + 16); blobIM.frustumCulled = false; blobIM.count = 0; blobIM.renderOrder = 1; scene.add(blobIM); }
  aimRing = new THREE.Mesh(new THREE.RingGeometry(2.5, 3.2, 32), new THREE.MeshBasicMaterial({ color: 0xffe060, depthTest: false, transparent: true, opacity: 0.8 })); aimRing.rotation.x = -Math.PI / 2; aimRing.renderOrder = 11; scene.add(aimRing);
  FX.init(); initViewmodel();
  // 地図
  mapC = $('map'); fogC = document.createElement('canvas');
  mapImg = makeMapImage(MAP);
  addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); if (composer) composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); FX.d.pts.material.uniforms.scale.value = FX.s.pts.material.uniforms.scale.value = innerHeight / 2; });
}

// 一人称の手と武器 ／ カメラ（ヒットストップ・揺れ・三人称の追従）
const CAM = { shake: 0, kick: 0, hitstop: 0, dist: 3.6, pos: null, bob: 0 };
const VM = { g: null, holder: null, shield: null, mdx: 0, mdy: 0, sx: 0, sy: 0, sb: 0, land: 0 };
function initViewmodel() {
  const t = ME, parts = buildBody(t, heroArmor[t], true), W = WEAPONS[player.wpn];
  VM.g = new THREE.Group(); camera.add(VM.g); VM.holder = new THREE.Group(); VM.g.add(VM.holder);
  const inner = new THREE.Group(); inner.rotation.y = Math.PI; VM.holder.add(inner);
  const mk = g => { if (!g) return null; const m = new THREE.Mesh(g, MAT); m.matrixAutoUpdate = false; VM.g.add(m); return m; };
  VM.armR = mkArm(parts, 1, mk); VM.armL = mkArm(parts, -1, mk); // 腕は肩→肘→手首を毎フレーム解く（両手とも）
  if (W.bow) { initBowVM(parts, inner); VM.g.traverse(o => { o.frustumCulled = false; }); bindVMInput(); return; }
  VM.fp = FP[player.wpn] || FP.arming; // 武器は右手の握り（原点）に合わせ、カメラ座標で組み立てる
  VM.wpn = mk(buildWeapon(player.wpn, t, true)); VM.wpn2 = W.twin ? mk(buildWeapon(player.wpn, t, true)) : null;
  if (player.shieldKind) { VM.shield = new THREE.Group(); const sm = new THREE.Mesh(buildShield(t, player.shieldKind, true), MAT); sm.rotation.y = Math.PI; VM.shield.add(sm); VM.g.add(VM.shield); }
  VM.g.traverse(o => { o.frustumCulled = false; }); bindVMInput();
}
function bindVMInput() {
  addEventListener('mousemove', e => { if (document.pointerLockElement) { VM.mdx += e.movementX; VM.mdy += e.movementY; } });
  addEventListener('wheel', e => { if (thirdPerson) CAM.dist = clamp(CAM.dist + Math.sign(e.deltaY) * 0.5, 2.2, 9); }, { passive: true });
}
// ---- 一人称の武器と腕 ----
// 姿勢 = 右手の握りの位置 p ＋ 刃の向き d ＋ 刃（拳の指関節）の向き u。座標はカメラ基準（x 右・y 上・-z 前）
// 振りは「振りの面」の上で刃の角度を回す：刃の向きの接線がそのまま刃の向き（刃筋が立つ）
const _vz = new THREE.Vector3(), _vy = new THREE.Vector3(), _vx = new THREE.Vector3(), _vm = new THREE.Matrix4();
function K(p, d, u) { _vz.set(-d[0], -d[1], -d[2]).normalize(); if (!u) u = [d[2], 0, -d[0]]; // 弓用（inner が y 回りに半回転しているので刃の向きを反転）
  _vy.set(u[0], u[1], u[2]); _vy.addScaledVector(_vz, -_vy.dot(_vz)).normalize(); _vx.crossVectors(_vy, _vz);
  return { p, q: new THREE.Quaternion().setFromRotationMatrix(_vm.makeBasis(_vx, _vy, _vz)) }; }
function KP(p, d, u) { _vz.set(d[0], d[1], d[2]).normalize(); _vy.set(u[0], u[1], u[2]); _vy.addScaledVector(_vz, -_vy.dot(_vz)).normalize(); _vx.crossVectors(_vy, _vz);
  return { p, d, u, q: new THREE.Quaternion().setFromRotationMatrix(_vm.makeBasis(_vx, _vy, _vz)) }; }
const mirP = o => KP([-o.p[0], o.p[1], o.p[2]], [-o.d[0], o.d[1], o.d[2]], [-o.u[0], o.u[1], o.u[2]]); // 左手用（左右の鏡写し）
// 刃の向き u を省いたキーは「切っ先の動く向き」から決める（刃が進む向きを向く＝刃筋が立つ）
const FPS = {
  arming: { idle: [[0.22, -0.3, -0.42], [-0.2, 0.75, -0.6], [-0.3, -0.4, -1]], // 片手剣：右肩の上から左下へ（左手は盾）
    keys: [[0.28, [0.3, -0.02, -0.3], [0.45, 0.55, 0.7], [-0.3, 0.5, -0.8]], [0.4, [0.26, -0.08, -0.48], [0.55, 0.65, -0.5], 0, 'i'], [0.47, [0.08, -0.26, -0.52], [-0.9, 0.08, -0.45], 0, 'l'], [0.58, [-0.1, -0.36, -0.44], [-0.65, -0.65, -0.2], 0, 's']] },
  longsword: { rear: -0.17, idle: [[0.14, -0.3, -0.42], [-0.28, 0.5, -0.82], [-0.4, -0.6, -0.6]], // 両手剣：右肩に担いで斜めに斬り下ろす
    keys: [[0.28, [0.27, 0.0, -0.28], [0.5, 0.55, 0.65], [-0.2, 0.5, -0.8]], [0.4, [0.24, -0.08, -0.46], [0.6, 0.55, -0.55], 0, 'i'], [0.47, [0.04, -0.2, -0.52], [-0.9, 0.0, -0.45], 0, 'l'], [0.58, [-0.16, -0.33, -0.44], [-0.7, -0.6, -0.1], 0, 's']],
    block: [[-0.02, -0.15, -0.44], [1, 0.35, -0.2], [0, 1, 0.1]] },
  katana: { rear: -0.16, idle: [[0.08, -0.3, -0.44], [-0.1, 0.42, -1], [-0.65, -1, -0.1]], // 刀：中段（刃は下）→ 頭上（刃は上）→ 右上から左下へ袈裟斬り
    keys: [[0.12, [0.12, -0.2, -0.42], [0.05, 0.85, -0.5], [0, -0.5, -1]], [0.3, [0.2, 0.08, -0.3], [0.3, 0.65, 0.7], [-0.3, 0.6, -0.7]], [0.4, [0.2, -0.02, -0.46], [0.4, 0.8, -0.45], 0, 'i'],
      [0.47, [0.04, -0.2, -0.5], [-0.85, 0.12, -0.5], 0, 'l'], [0.58, [-0.16, -0.36, -0.44], [-0.55, -0.8, -0.1], 0, 's']],
    block: [[-0.02, -0.14, -0.44], [1, 0.3, -0.2], [0, 1, 0.1]] },
  dual: { twin: true, idle: [[0.21, -0.3, -0.42], [-0.1, 0.75, -0.65], [-0.3, -0.4, -1]], // 双剣：右・左と交互に。振らない手は構えたまま
    keys: [[0.26, [0.28, -0.03, -0.3], [0.45, 0.55, 0.7], [-0.3, 0.5, -0.8]], [0.38, [0.24, -0.08, -0.48], [0.55, 0.65, -0.5], 0, 'i'], [0.47, [0.08, -0.26, -0.52], [-0.9, 0.08, -0.45], 0, 'l'], [0.58, [-0.08, -0.36, -0.44], [-0.65, -0.65, -0.2], 0, 's']],
    block: [[0.1, -0.24, -0.42], [-0.6, 0.75, -0.3], [-0.4, -0.3, -1]] },
  glaive: { rear: -0.55, idle: [[0.06, -0.3, -0.5], [-0.2, 0.42, -0.9], [-0.7, -0.3, -0.6]], // 偃月矛：右後ろへ引いて右から左へ薙ぎ払う
    keys: [[0.36, [0.34, -0.32, -0.3], [0.85, 0.05, 0.4], [-0.4, 0.1, -1]], [0.46, [0.24, -0.28, -0.5], [0.6, 0.12, -0.8], 0, 'i'], [0.53, [0.0, -0.28, -0.56], [-0.3, 0.05, -0.95], 0, 'l'], [0.65, [-0.24, -0.3, -0.42], [-0.9, -0.05, -0.4], 0, 's']],
    block: [[-0.02, -0.2, -0.46], [1, 0.22, -0.15], [0, 1, 0.1]] },
  poleaxe: { rear: -0.48, idle: [[0.08, -0.32, -0.46], [-0.12, 0.45, -0.9], [-1, 0, 0]], // ポールアックス：頭上から叩き割る
    keys: [[0.38, [0.24, -0.06, -0.44], [0.18, 0.8, 0.55], [0, 0.6, -0.6]], [0.5, [0.14, -0.12, -0.52], [0.0, 0.9, -0.45], 0, 'i'], [0.57, [0.05, -0.4, -0.58], [-0.05, -0.15, -1], 0, 'l'], [0.68, [0.04, -0.52, -0.52], [-0.05, -0.4, -0.92], 0, 's']],
    block: [[-0.02, -0.2, -0.46], [1, 0.22, -0.15], [0, 1, 0.1]] },
  mace: { idle: [[0.22, -0.3, -0.42], [-0.12, 0.85, -0.5], [-0.1, -0.3, -1]], // メイス：右上から振り下ろす（左手は盾）
    keys: [[0.38, [0.3, 0.0, -0.34], [0.2, 0.6, 0.75], [0, 0.6, -0.6]], [0.5, [0.22, -0.06, -0.46], [0.0, 0.9, -0.4], 0, 'i'], [0.57, [0.1, -0.3, -0.58], [-0.1, -0.1, -1], 0, 'l'], [0.68, [0.07, -0.4, -0.46], [-0.1, -0.6, -0.8], 0, 's']] },
  dagger: { idle: [[0.2, -0.3, -0.4], [-0.15, 0.3, -1], [0, 1, 0.25]], // 短剣：引いてから真っすぐ突く
    keys: [[0.28, [0.26, -0.33, -0.27], [-0.12, 0.34, -1], [0, 1, 0.25]], [0.5, [0.05, -0.22, -0.68], [-0.04, 0.1, -1], [0, 1, 0.1], 's'], [0.7, [0.08, -0.24, -0.6], [-0.06, 0.14, -1], [0, 1, 0.15]]],
    block: [[0.08, -0.2, -0.38], [-0.6, 0.75, -0.25], [-0.3, -0.3, -1]] },
  lance: { idle: [[0.25, -0.46, -0.42], [-0.12, 0.07, -1], [0, 1, 0]], // ランス：右脇に抱えて前へ押し出す（左手は盾）
    keys: [[0.3, [0.26, -0.45, -0.32], [-0.11, 0.08, -1], [0, 1, 0]], [0.44, [0.2, -0.42, -0.66], [-0.08, 0.05, -1], [0, 1, 0], 's'], [0.7, [0.22, -0.44, -0.58], [-0.09, 0.06, -1], [0, 1, 0]]] },
  baton: { idle: [[0.22, -0.32, -0.42], [-0.25, 0.6, -0.75], [0, -0.5, -1]], // 指揮杖
    keys: [[0.3, [0.28, -0.08, -0.3], [0.4, 0.6, 0.6], [-0.3, 0.5, -0.8]], [0.48, [0.04, -0.24, -0.52], [-0.85, 0.1, -0.5], 0, 's']] },
};
const FP = {};
for (const [id, S] of Object.entries(FPS)) { const P = (p, d, u) => KP(p, d, u), tip = (p, d) => { const n = Math.hypot(...d); return p.map((v, j) => v + d[j] / n * 0.7); };
  const ks = [[0, ...S.idle], ...S.keys, [1, ...S.idle]], tr = ks.map((k, i) => { let u = k[3]; if (!u) { const a = tip(ks[i - 1][1], ks[i - 1][2]), b = i + 1 < ks.length - 1 ? tip(ks[i + 1][1], ks[i + 1][2]) : tip(k[1], k[2]); u = b.map((v, j) => v - a[j]); }
    return [k[0], P(k[1], k[2], u), k[4]]; });
  const F = FP[id] = { rear: S.rear, twin: S.twin, idle: tr[0][1], block: S.block && P(...S.block), tr };
  if (F.twin) { F.idleL = mirP(F.idle); F.trL = tr.map(([t, p, e]) => [t, mirP(p), e]); F.blockL = mirP(F.block); } }
const SHD_IDLE = { p: [-0.46, -0.5, -0.58], r: [0.1, 0.75, 0.08] }, SHD_BLOCK = { p: [-0.14, -0.3, -0.5], r: [0.05, 0.1, 0] };
function qBlend(A, B, t) { return blendP(A, B, easeK(undefined, clamp(t, 0, 1))); }
function easeK(e, s) { return e === 'l' ? s : e === 'i' ? s * s : e === 's' ? 1 - (1 - s) ** 3 : s * s * (3 - 2 * s); }
function blendP(A, B, e) { return { p: [0, 1, 2].map(j => A.p[j] + (B.p[j] - A.p[j]) * e), q: A.q.clone().slerp(B.q, e) }; }
function evalTrack(tr, k) { let i = 1; while (i < tr.length - 1 && k > tr[i][0]) i++; const a = tr[i - 1], b = tr[i];
  return blendP(a[1], b[1], easeK(b[2], clamp((k - a[0]) / Math.max(1e-4, b[0] - a[0]), 0, 1))); }
// 腕：肩→肘→手首を2関節で解く（IK）。肘は下・外へ。手を上げると肩も上がり、届かなければ肩を前へ出す
const MIRR = new THREE.Matrix4().makeScale(-1, 1, 1), _hx = new THREE.Vector3(), _hy = new THREE.Vector3(), _hz = new THREE.Vector3(), _hp = new THREE.Vector3();
const _ax = new THREE.Vector3(), _ay = new THREE.Vector3(), _az = new THREE.Vector3(), _aw = new THREE.Vector3(), _ad = new THREE.Vector3(), _ae = new THREE.Vector3(), _ap = new THREE.Vector3(), _ar = new THREE.Vector3();
function mkArm(parts, side, mk) { return { side, ua: mk(parts.uarm), co: mk(parts.couter), fa: mk(parts.farm), hd: mk(parts.hand), sh0: new THREE.Vector3(0.2 * side, -0.4, 0.06), sh: new THREE.Vector3() }; }
function putM(m, x, y, z, p, mir) { if (!m) return; m.visible = true; m.matrix.makeBasis(x, y, z).setPosition(p); if (mir) m.matrix.multiply(MIRR); m.matrixWorldNeedsUpdate = true; }
function bone(m, o, to, ref, ref2, mir) { if (!m) return; _ay.subVectors(o, to).normalize(); _ax.crossVectors(_ay, ref);
  if (_ax.lengthSq() < 1e-4) _ax.crossVectors(_ay, ref2); _ax.normalize(); _az.crossVectors(_ax, _ay); putM(m, _ax, _ay, _az, o, mir); }
function armShow(A, v) { for (const k of ['ua', 'co', 'fa', 'hd']) if (A[k]) A[k].visible = v; }
function armTo(A, palm, hx, hy, hz) {
  const mir = A.side > 0; let Ls = 0.3, Lf = 0.28; const W = _aw.copy(palm).addScaledVector(hy, -0.075), S = A.sh.copy(A.sh0);
  S.y += clamp(W.y + 0.22, 0, 0.4) * 0.3;
  _ad.subVectors(W, S); let L = _ad.length(); _ad.divideScalar(L || 1); let mx = Ls + Lf - 0.006;
  const st = A.stretch ? clamp(L / mx, 1, A.stretch) : 1; Ls *= st; Lf *= st; mx *= st; // 弓手だけ少し伸ばせる
  if (L > mx) { S.addScaledVector(_ad, L - mx); L = mx; } L = Math.max(L, 0.1);
  const ca = clamp((Ls * Ls + L * L - Lf * Lf) / (2 * Ls * L), -1, 1), sa = Math.sqrt(1 - ca * ca);
  _ap.set(0.75 * A.side, -1, 0.35); _ap.addScaledVector(_ad, -_ap.dot(_ad)).normalize();
  const E = _ae.copy(S).addScaledVector(_ad, Ls * ca).addScaledVector(_ap, Ls * sa);
  _ar.copy(_ap).negate(); bone(A.ua, S, E, _ar, _ad, mir); if (st > 1 && A.ua) A.ua.matrix.scale(_ap.set(1, st, 1));
  bone(A.fa, E, W, hz, hy, mir); if (st > 1 && A.fa) A.fa.matrix.scale(_ap.set(1, st, 1));
  if (A.co && A.fa) { A.co.visible = true; A.co.matrix.copy(A.fa.matrix); A.co.matrixWorldNeedsUpdate = true; }
  putM(A.hd, hx, hy, hz, palm, mir);
}
const _qe = new THREE.Quaternion(), _ee = new THREE.Euler(), _mq = new THREE.Matrix4(); let VM_Z = 1.25; // 奥行きを伸ばして腕と武器を小さめに見せる（一人称用の画角）
function handOf(P) { _mq.makeRotationFromQuaternion(P.q); _mq.extractBasis(_hx, _hy, _hz); _hp.set(P.p[0], P.p[1], P.p[2]); }
function updateFP(dt) {
  const F = VM.fp, on = player.anim > 0, k = on ? 1 - player.anim / player.animDur : 0, L2 = F.twin && player.swing === 'dualL';
  let R = on && !L2 ? evalTrack(F.tr, k) : F.idle, Lp = F.twin ? (on && L2 ? evalTrack(F.trL, k) : F.idleL) : null;
  VM.qb = (VM.qb || 0) + ((player.blocking && !on ? 1 : 0) - (VM.qb || 0)) * Math.min(1, dt * 12);
  if (VM.qb > 0.01 && F.block) { R = blendP(R, F.block, VM.qb); if (Lp) Lp = blendP(Lp, F.blockL, VM.qb); }
  const [bx, by] = vmSway(dt); // 揺れは腕ごと
  VM.g.position.set(bx + VM.sx + VM.sp * 0.06, by + VM.sy - VM.sp * 0.07 - VM.land * 0.03, 0);
  VM.g.rotation.set(-VM.sp * 0.22 - CAM.kick * 0.05, VM.sx * 1.5, VM.sp * 0.18, 'YXZ'); VM.g.scale.z = VM_Z;
  handOf(R); putM(VM.wpn, _hx, _hy, _hz, _hp, false); armTo(VM.armR, _hp, _hx, _hy, _hz);
  if (Lp) { handOf(Lp); putM(VM.wpn2, _hx, _hy, _hz, _hp, false); armTo(VM.armL, _hp, _hx, _hy, _hz); }
  else if (F.rear !== undefined) { _hp.addScaledVector(_hz, F.rear); armTo(VM.armL, _hp, _hx, _hy, _hz); } // 両手持ち：左手は柄の後ろ
  else if (VM.shield) { const b = VM.sb = (VM.sb || 0) + ((player.blocking ? 1 : 0) - (VM.sb || 0)) * Math.min(1, dt * 12), A = SHD_IDLE, B = SHD_BLOCK, l = j => A.p[j] + (B.p[j] - A.p[j]) * b, r = j => A.r[j] + (B.r[j] - A.r[j]) * b;
    VM.shield.position.set(l(0), l(1), l(2)); VM.shield.rotation.set(r(0), r(1), r(2), 'YXZ'); VM.shield.updateMatrix();
    VM.shield.matrix.extractBasis(_ax, _ay, _az); _hz.copy(_ay); _hy.copy(_az).negate(); _hx.crossVectors(_hy, _hz); _hp.copy(VM.shield.position); // 持ち手を握る：指は盾の表側、手首は手前
    armTo(VM.armL, _hp, _hx, _hy, _hz); }
  else armShow(VM.armL, false);
}
function updateViewmodel(dt) {
  const fp = !thirdPerson && player.alive && !ended; VM.g.visible = fp; if (VM.shield) VM.shield.visible = fp;
  CAM.hitstop = Math.max(0, CAM.hitstop - dt); CAM.kick = Math.max(0, CAM.kick - dt * 5); CAM.shake = Math.max(0, CAM.shake - dt * 2.2);
  if (!fp) { if (camera.fov !== 72) { camera.fov = 72; camera.updateProjectionMatrix(); if (VM.bow) VM.bow.zoom = 72; } return; }
  if (VM.bow) return updateBowVM(dt);
  updateFP(dt);
}
function vmSway(dt) {
  const h = horses[ME], amt = clamp(player.spd / 5, 0, 1), sprint = !player.mounted && player.spd > 7 ? 1 : 0;
  let bx = 0, by = Math.sin(windU.value * 1.6) * 0.004;
  if (player.mounted && h) { const u = (h.cyc || 0) % 1, g = h.gait || 0; by += g === 3 ? Math.sin(u * Math.PI * 2 - 0.6) * 0.03 : g ? Math.abs(Math.sin(u * Math.PI * 4)) * (g === 2 ? 0.025 : 0.01) : 0; }
  else { bx = Math.sin(player.phase) * 0.018 * amt; by += -Math.abs(Math.cos(player.phase)) * 0.022 * amt; }
  VM.sx += (-VM.mdx * 0.0009 - VM.sx) * Math.min(1, dt * 10); VM.sy += (VM.mdy * 0.0009 - VM.sy) * Math.min(1, dt * 10); VM.mdx *= 0.5; VM.mdy *= 0.5;
  VM.sp = (VM.sp || 0) + (sprint - (VM.sp || 0)) * Math.min(1, dt * 6); VM.land = Math.max(0, VM.land - dt * 4); if (player.air) VM.land = 0.6;
  return [bx, by];
}
// 一人称の弓：左手で弓を握り、右手で弦を引く。弓の座標は 縦=+z（上の弭）、前=+y（矢の飛ぶ向き）、握り=原点
function initBowVM(parts, inner) {
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a2e, roughness: 0.55 }), str = new THREE.MeshStandardMaterial({ color: 0xe8e0c8, roughness: 0.9 });
  const lim = d => new THREE.CatmullRomCurve3([[0, -0.16, -0.9], [0, -0.05, -0.45], [0, 0, 0], [0, -0.05, 0.45], [0, -0.16, 0.9]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const bowM = new THREE.Mesh(new THREE.TubeGeometry(lim(), 40, 0.016, 8), wood); inner.add(bowM);
  for (const z of [-0.9, 0.9]) { const n = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), new THREE.MeshStandardMaterial({ color: 0xd8c8a0, roughness: 0.6 })); n.position.set(0, -0.16, z); inner.add(n); } // 角の弭
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0x4a2e1a, roughness: 0.9 })); grip.rotation.x = Math.PI / 2; inner.add(grip);
  const sg = new THREE.CylinderGeometry(0.0022, 0.0022, 1, 4).translate(0, 0.5, 0), s1 = new THREE.Mesh(sg, str), s2 = new THREE.Mesh(sg, str); inner.add(s1, s2);
  const ar = new THREE.Group(); { const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.8, 6).translate(0, 0.4, 0), new THREE.MeshStandardMaterial({ color: 0xb08a5a, roughness: 0.7 }));
    const hd = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.06, 4).translate(0, 0.83, 0), new THREE.MeshStandardMaterial({ color: 0x555a60, metalness: 1, roughness: 0.35 }));
    ar.add(sh, hd); for (let k = 0; k < 3; k++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.1, 0.022).translate(0, 0.07, 0.013), new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 1 })); f.rotation.y = k * Math.PI * 2 / 3; ar.add(f); } }
  const arW = ar; inner.add(arW); // 矢は弓の +y 向き（つがえた所が原点）
  VM.armL.sh0.set(-0.17, -0.27, -0.02); VM.armL.stretch = 1.3; // 弓手は前へ伸ばす（腕を少し長く見せる）
  VM.bow = { s1, s2, ar: arW, pull: 0, vib: 0,
    idle: K([-0.24, -0.36, -0.66], [-0.4, 0.85, -0.35], [0.2, 0.2, -1]), aim: K([-0.075, -0.05, -0.78], [-0.32, 1, 0], [0.0025, 0.0018, -1]) };
}
const _bA = new THREE.Vector3(), _bB = new THREE.Vector3(), _bU = new THREE.Vector3(0, 1, 0), _bD = new THREE.Vector3(0, -1, 0), _bT = new THREE.Vector3(0, -0.16, 0.9), _bL = new THREE.Vector3(0, -0.16, -0.9);
function bowString(m, a, b) { _bB.copy(b).sub(a); const L = _bB.length(); m.position.copy(a); m.quaternion.setFromUnitVectors(_bU, _bB.divideScalar(L)); m.scale.set(1, L, 1); }
function updateBowVM(dt) {
  const B = VM.bow; let pose = B.idle, pull = 0, arrow = true;
  if (player.anim > 0) { const k = 1 - player.anim / player.animDur, rel = (SWINGS.draw || {}).hit || 0.62;
    if (k < BOW_K0) pose = qBlend(B.idle, B.aim, k / BOW_K0);
    else if (k < rel) { pose = B.aim; pull = clamp((k - BOW_K0) / (BOW_KF - BOW_K0), 0, 1); pull = 1 - (1 - pull) ** 2; }
    else { pose = k < 0.78 ? B.aim : qBlend(B.aim, B.idle, (k - 0.78) / 0.22); arrow = k > 0.9; if (B.pull > 0.5) B.vib = 1; } }
  B.pull = pull; B.vib = Math.max(0, B.vib - dt * 5);
  const fov = 72 - 16 * pull * (player.drawing ? 1 : 0); B.zoom = (B.zoom ?? 72) + (fov - (B.zoom ?? 72)) * Math.min(1, dt * (fov < (B.zoom ?? 72) ? 6 : 10)); // 引き絞るとすこしズーム
  if (Math.abs(camera.fov - B.zoom) > 0.01) { camera.fov = B.zoom; camera.updateProjectionMatrix(); }
  const [bx, by] = vmSway(dt), kick = B.vib * 0.02;
  VM.holder.position.set(pose.p[0] + bx + VM.sx, pose.p[1] + by + VM.sy - VM.land * 0.03, pose.p[2] + kick);
  VM.holder.quaternion.copy(pose.q).premultiply(_qe.setFromEuler(_ee.set(-VM.sp * 0.25 - CAM.kick * 0.04 + B.vib * 0.03, VM.sx * 2, VM.sp * 0.2, 'YXZ')));
  // 弦：上下の弭から引き手（つがえた所）へ。離した直後は小さく震える
  const ny = -0.16 - pull * 0.42 + Math.sin(B.vib * 40) * B.vib * 0.012, nock = _bA.set(0, ny, 0);
  bowString(B.s1, _bT, nock); bowString(B.s2, _bL, nock);
  B.ar.visible = arrow; B.ar.position.set(0.012, ny, 0);
  // 腕：左手は握り、右手は弦をつまむ（指は前、手首は手前）。inner の座標からカメラ座標へ直して腕を解く
  VM.holder.updateMatrix(); _mq.copy(VM.holder.matrix).multiply(_bR);
  _hx.set(1, 0, 0).transformDirection(_mq); _hy.set(0, 1, 0).transformDirection(_mq); _hz.set(0, 0, 1).transformDirection(_mq);
  _hp.set(0, 0, 0).applyMatrix4(_mq); armTo(VM.armL, _hp, _hx, _hy, _hz);
  _hp.set(0.004, ny - 0.032, 0).applyMatrix4(_mq); armTo(VM.armR, _hp, _hx, _hy, _hz);
  const kb = player.anim > 0 ? 1 - player.anim / player.animDur : 0; armShow(VM.armR, kb < BOW_K0 * 0.4 || kb > 0.9); // 引き手は顔の横で画面の外（構えた後は見せない）
}
const _bR = new THREE.Matrix4().makeRotationY(Math.PI);
function updateCamera(dt) {
  const p = player, h = horses[ME];
  if (!p.alive && spectate && SPEC.on) { camera.position.set(SPEC.x, SPEC.y, SPEC.z); camera.rotation.set(pitch, yaw, 0, 'YXZ'); return; }
  const headY = p.mounted && h ? h.y + 2.42 + (h._bob || 0) * 0.85 : p.y + 1.66 + (p.alive ? -Math.abs(Math.cos(p.phase)) * 0.03 * clamp(p.spd / 5, 0, 1) : -1.2);
  const sh = CAM.shake * CAM.shake, sx = (Math.random() - 0.5) * sh * 0.05, sy = (Math.random() - 0.5) * sh * 0.05;
  if (!thirdPerson) {
    const fx = p.mounted ? -Math.sin(h.face) * 0.28 : -Math.sin(yaw) * 0.12, fz = p.mounted ? -Math.cos(h.face) * 0.28 : -Math.cos(yaw) * 0.12;
    camera.position.set(p.x + fx, headY + (p.mounted ? 0.12 : 0), p.z + fz); CAM.pos = null;
  } else {
    const dist = CAM.dist * (p.mounted ? 1.4 : 1), dx = Math.sin(yaw) * Math.cos(pitch), dy = -Math.sin(pitch), dz = Math.cos(yaw) * Math.cos(pitch);
    const rx = Math.cos(yaw) * 0.55, rz = -Math.sin(yaw) * 0.55, ty = headY + 0.3;
    let d = dist; for (let k = 0.5; k <= dist; k += 0.5) { const x = p.x + dx * k + rx, z = p.z + dz * k + rz, y = ty + dy * k; // 地面や木に埋まらない
      let hit = y < H(x, z) + 0.35; if (!hit) for (const t of TREES) { if (Math.abs(t[0] - x) < 3 && Math.abs(t[1] - z) < 3 && Math.hypot(t[0] - x, t[1] - z) < 2.6 * t[3] && y > t[2] + 1.8 && y < t[2] + 8 * t[3]) { hit = true; break; } }
      if (hit) { d = Math.max(0.8, k - 0.5); break; } }
    const want = new THREE.Vector3(p.x + dx * d + rx, ty + dy * d, p.z + dz * d + rz);
    if (!CAM.pos) CAM.pos = want.clone(); else CAM.pos.lerp(want, Math.min(1, (dt || 0.016) * 12));
    camera.position.copy(CAM.pos);
  }
  camera.rotation.set(pitch + sy - CAM.kick * 0.012, yaw + sx, (Math.random() - 0.5) * sh * 0.02, 'YXZ');
}

function render(dt) {
  const _t0 = performance.now(); frameNo++; windU.value += dt; CLOTH_TIME.value = windU.value;
  updateViewmodel(dt); updateCamera(dt); FX.update(dt); SFX.update(dt, camera, player);
  if (phase === 'deploy' && running) { window._drT = (window._drT || 0) - dt; if (window._drT <= 0) { window._drT = 1.6; SFX.drum(); setTimeout(() => SFX.drum(), 400); } }
  const spMe = spotters(ME), cp = camera.position, cdir = new THREE.Vector3(); camera.getWorldDirection(cdir);
  const all = spectate || elim[ME]; for (const e of ents) if (e.team !== ME) { if (BIG && e.type !== 'hero' && e.seen !== undefined && (frameNo + e.id) & 3) { if (!e.alive) e.seen = false; continue; } e.seen = e.alive && (all || ally(e.team, ME) || canSee(spMe, e)); } // 大軍は見えるかどうかを4フレームに1回
  // 兵士
  for (let t = 0; t < NT; t++) { crowds[t].begin(); if (samCrowds[t]) samCrowds[t].begin(); } let nFull = 0, LOD2 = 95;
  { // 細かく描く距離：近い順に数えて目安の人数に届く距離（毎フレーム、カメラが飛んでもすぐ合う）
    const tgt = (QS === QUAL.high ? 700 : QS.potato ? 110 : QS === QUAL.low ? 260 : 450) * (BIG ? 1 : 2), hist = LOD_HIST; hist.fill(0);
    for (const e of ents) { if (e.type === 'hero' || e.gone) continue; const d = Math.hypot(e.x - cp.x, e.z - cp.z); hist[d < 255 ? d | 0 : 255]++; }
    let acc = 0, r = 255, r2 = 255, t2 = tgt + (HUGE ? 1500 : 2500); for (let b = 0; b < 256; b++) { acc += hist[b]; if (acc > tgt && r === 255) r = b; if (acc > t2) { r2 = b; break; } } LODR = Math.max(12, r); LOD2 = Math.max(LODR + 8, r2); }
  // LOD2：影を落とす人形はここまで（近い順に数えて約2500人、2万人のときは1500人）
  for (const e of ents) {
    if (e.type === 'hero') continue; const C = (e.type === 'samurai' && samCrowds[e.team]) || crowds[e.team], dead = !e.alive;
    if (dead) { if (e.deadT < 0.55 && e.deadT + dt >= 0.55 && e.shown !== false && Math.hypot(e.x - cp.x, e.z - cp.z) < 70) FX.dust(e.x, e.y, e.z, e.mounted || e.h ? 1.5 : 1.1); e.deadT += dt; }
    e.hitAge = (e.hitAge ?? 9) + dt; e.blockAge = (e.blockAge ?? 9) + dt;
    const vis = !e.gone && (e.team === ME || e.seen || (dead && Math.hypot(e.x - cp.x, e.z - cp.z) < 80));
    if (!vis || (dead && QS.lite && e.deadT > 3)) { e.shown = false; continue; } // 画質「低」「最低」：倒れた兵は3秒で消す
    const dx = e.x - cp.x, dz = e.z - cp.z, d2 = dx * dx + dz * dz;
    if (QS.potato && d2 > 210 * 210) { e.shown = false; continue; } /* 最低：遠くの兵は描かない */
    if (!dead && (e.spd || 0) > 2.5 && d2 < 90 * 90 && MAP !== 'snow' && Math.random() < (e.spd - 2) * dt * (e.mounted ? 0.9 : 0.12)) FX.dust(e.x, e.y, e.z, e.mounted ? 1 : 0.45); // 走る兵の足もとから土煙（見えている兵だけ）
    if (d2 > 35 * 35 && (dx * cdir.x + dz * cdir.z) < -0.45 * Math.sqrt(d2)) { e.shown = false; continue; } // 背後の遠い兵は描かない
    if (d2 > LODR * LODR || nFull >= FULL_CAP * 0.95) { if (e.h) { e.h.x = e.x; e.h.z = e.z; e.h.y = e.y; e.h.face = e.face; if (dead) e.h.alive = false; } C.proxy(e, dead, !!e.h && (e.mounted || dead), d2 > LOD2 * LOD2); e.shown = true; e.lodP = true; continue; } // 遠くは軽い人形
    nFull++;
    if (e.shown === true && !e.lodP && ((dead && e.deadT > 1.2 && e.settled) || (d2 > 150 * 150 && (frameNo + e.id) % 4) || (d2 > 85 * 85 && (frameNo + e.id) % 3) || (d2 > 40 * 40 && !dead && (frameNo + e.id) % 2)
      || (d2 > 30 * 30 && (dx * cdir.x + dz * cdir.z) < -0.3 * Math.sqrt(d2) && (frameNo + e.id) % 4))) { C.put(e); continue; }
    if (e.h) { e.h.x = e.x; e.h.z = e.z; e.h.y = e.y; e.h.face = e.face; if (dead) { e.h.alive = false; e.h.deadT = e.deadT; } }
    const riding = e.mounted && e.alive;
    computePose(e, P, O, e.h && riding ? e.h : null, windU.value);
    if (e.h && !riding) poseHorse(e.h, O);
    C.write(e, O, e.h, d2 > 75 * 75); e.shown = true; e.lodP = false; if (dead && e.deadT > 1.2) e.settled = true;
  }
  for (let t = 0; t < NT; t++) { crowds[t].flush(); if (samCrowds[t]) samCrowds[t].flush(); } const _t1 = performance.now();
  { let bi = 0; const m = MW.elements; for (const e of ents) { if (!e.shown || (!e.alive && e.deadT > 1)) continue; const dx = e.x - cp.x, dz = e.z - cp.z; if (dx * dx + dz * dz > 160 * 160) continue;
      const r = e.mounted ? 2.6 : 0.95; MW.makeScale(r, 1, r * (e.mounted ? 1.4 : 1)); MW.premultiply(_rotY.makeRotationY(e.face)); m[12] = e.x; m[13] = (e.y ?? H(e.x, e.z)) + 0.04; m[14] = e.z; blobIM.setMatrixAt(bi++, MW); if (bi >= blobIM.instanceMatrix.count) break; }
    blobIM.count = bi; blobIM.instanceMatrix.needsUpdate = true; }
  // 将
  for (let t = 0; t < NT; t++) {
    const e = heroes[t], R = heroRigs[t], hz = horses[t];
    const vis = t === ME || e.seen || (!e.alive && Math.hypot(e.x - cp.x, e.z - cp.z) < 80) || (hz && t !== ME && (all || canSee(spMe, hz)));
    if (!vis) { R.setVisible(false); continue; }
    if (!e.alive) e.deadT += dt; e.hitAge = (e.hitAge ?? 9) + dt; e.blockAge = (e.blockAge ?? 9) + dt;
    if (hz) hz.t = (hz.t || 0) + dt;
    R.update(e, hz, { hideBody: t === ME && !thirdPerson && e.alive, t: windU.value });
  }
  // 矢
  let ai = 0; for (const a of arrows) { if (ai >= 800) break; _p.set(a.x, a.y, a.z); MW.lookAt(_s.set(a.x + a.vx, a.y + a.vy, a.z + a.vz), _p, camera.up); MW.setPosition(_p); IMarrow.setMatrixAt(ai++, MW); }
  for (let i = ai; i < 800; i++) IMarrow.setMatrixAt(i, ZERO); IMarrow.instanceMatrix.needsUpdate = true;
  // 伝令（騎馬）
  const mi = new Array(NT).fill(0); for (let t = 0; t < NT; t++) msgCrowds[t].begin();
  for (const m of msgs) { const t = m.team; if (mi[t] >= 60) continue; if (!ally(t, ME) && !all && !canSee(spMe, m)) continue;
    const fe = { id: mi[t], x: m.x, y: m.y ?? H(m.x, m.z), z: m.z, face: m.face || 0, spd: 13, phase: 0, anim: 0, alive: true, mounted: true, swing: 'couch', wpn: 'none', light: false };
    const fh = { x: fe.x, y: fe.y, z: fe.z, face: fe.face, spd: 13, cyc: m.cyc || 0, gait: 3, alive: true };
    fe._mc = m._mc || (m._mc = new Float32Array(40 * 16)); fe._ml = m._ml || (m._ml = []); computePose(fe, P, O, fh, windU.value); msgCrowds[t].write(fe, O, fh, false); mi[t]++; }
  for (let t = 0; t < NT; t++) msgCrowds[t].flush();
  // 旗と番号札
  for (const bn of bannerList) { const s = bn.s, n = s.alive.length, im = flagIM[s.team];
    const bearer = s.alive.find(m => m.type !== 'hero');
    const show = n && bearer && (s.team === ME || bearer.seen); bn.sp.visible = !!show && (!NIGHT || ally(s.team, ME)); // 夜は敵の部隊札を出さない
    if (bn.torch) bn.torch.visible = NK > 0.3 && !!show && ally(s.team, ME);
    if (!show) { im.setMatrixAt(s.idx, ZERO); poleIM.setMatrixAt(s.idx, ZERO); continue; }
    const by = bearer.y + (bearer.mounted ? 1.0 : 0), side = 0.3; const bx = bearer.x + Math.cos(bearer.face) * -side, bz = bearer.z - Math.sin(bearer.face) * -side;
    MW.makeTranslation(bx, by, bz); poleIM.setMatrixAt(s.idx, MW);
    const wind = 0.6; MW.makeRotationY(wind); MW.setPosition(bx, by + 3.8, bz); im.setMatrixAt(s.idx, MW);
    bn.sp.position.set(bx, by + 5.1, bz); if (bn.torch) bn.torch.position.set(bx, by + 4.5 + Math.sin(windU.value * 9 + s.idx) * 0.04, bz);
    const mine = s.team === ME, sel = mine && selected.has(s.num), key = `${n}|${sel}|${s.pending}`;
    if (key !== bn.key) { bn.key = key; const ctx = bn.cv.getContext('2d'); ctx.clearRect(0, 0, 160, 48);
      ctx.fillStyle = sel ? 'rgba(230,180,40,.92)' : TEAM_BG[s.team]; ctx.beginPath(); ctx.roundRect(2, 2, 156, 44, 8); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 25px sans-serif'; ctx.textBaseline = 'middle';
      ctx.fillText(mine ? `${s.num} ${s.T.label} ${n}${s.pending ? ' ✉' : ''}` : `${s.T.label} ${n}`, 12, 25); bn.tex.needsUpdate = true; } }
  for (let t = 0; t < NT; t++) flagIM[t].instanceMatrix.needsUpdate = true; poleIM.instanceMatrix.needsUpdate = true;
  for (const F of genFlags) { const h = heroes[F.t], R = heroRigs[F.t]; // 帥旗は総大将の背中（一人称の自分は見えないようにする）
    const show = h.alive && (ally(F.t, ME) || h.seen || all) && !(F.t === ME && !thirdPerson) && R.meshes.torso[0].visible; F.g.visible = show; if (!show) continue;
    F.g.matrix.copy(R.O.p.torso[0]).multiply(FLAG_BACK); F.g.matrixWorldNeedsUpdate = true; }
  // 草をカメラの周りに敷き直す
  if (!grassCenter || Math.hypot(cp.x - grassCenter.x, cp.z - grassCenter.z) > 10) {
    grassCenter = { x: cp.x, z: cp.z }; let k = 0; const R = 48, q = new THREE.Quaternion();
    for (let i = 0; i < GRASS_N; i++) { const a = (i * 2.399963) % (Math.PI * 2), r = Math.sqrt((i + 0.5) / GRASS_N) * R;
      const x = Math.round(cp.x / 2) * 2 + Math.cos(a) * r, z = Math.round(cp.z / 2) * 2 + Math.sin(a) * r, y = H(x, z), ny = Math.abs(H(x + 1, z) - H(x - 1, z)) + Math.abs(H(x, z + 1) - H(x, z - 1));
      if (ny > 1.1 || y > 50 || (zone && Math.hypot(x - zone.x, z - zone.z) < 3) || (MAP === 'river' && Math.abs(z - riverZ(x)) < 15) || (MAP === 'marsh' && y < WATER_Y + 0.1) || (WM && wallTop(x, z)) || (MAP === 'snow' && (Math.hypot(x, z) < 50 || i % 5))) continue;
      q.setFromAxisAngle(_s.set(0, 1, 0), x * 3.7 + z * 1.3); MW.compose(_p.set(x, y - 0.03, z), q, _s.setScalar(0.8 + ((x * 13.1 + z * 7.7) % 1 + 1) % 1 * 0.6)); grassIM.setMatrixAt(k++, MW); }
    grassIM.count = k; grassIM.instanceMatrix.needsUpdate = true; }
  if (window._torch) { const p = player.alive ? player : { x: cp.x, y: cp.y - 2, z: cp.z }; window._torch.position.set(p.x + Math.sin(player.face) * 0.8, p.y + (player.mounted ? 3.1 : 2.2), p.z + Math.cos(player.face) * 0.8); window._torch.intensity = NK <= 0 ? 0 : smooth(0.2, 0.8, NK) * (15 + Math.sin(windU.value * 11) * 1.2 + Math.sin(windU.value * 17.3) * 0.8); }
  // 影はプレイヤーの周りだけ
  const dl = window._dl; if (player.alive) dl.target.position.set(player.x, player.y, player.z); else dl.target.position.set(cp.x, H(cp.x, cp.z), cp.z); setTod(); applyTod(); dl.position.copy(todV.lit).multiplyScalar(150).add(dl.target.position);
  aimRing.visible = selected.size > 0 && !mapOpen && player.alive && !thirdPerson;
  if (aimRing.visible) { const a = aimPoint(); aimRing.position.set(a.x, H(a.x, a.z) + 0.4, a.z); }
  if (zone) { zone.flagMat.color.set(zone.holder >= 0 ? TEAM_CLOTH[zone.holder] : 0xdddddd); zone.flag.rotation.y = Math.sin(gameT * 0.3) * 0.4 + 0.6; }
  const _t2 = performance.now(); if (composer && usePost) { window._grain.uniforms.uTime.value = performance.now() * 0.001 % 100; composer.render(); } else renderer.render(scene, camera);
  if (TEST) { const P = window._prof || (window._prof = { sol: 0, mid: 0, gl: 0, n: 0 }), t3 = performance.now(); P.sol += _t1 - _t0; P.mid += _t2 - _t1; P.gl += t3 - _t2; P.n++; }
}

// ===== 戦場地図（自分の本陣が下に来るよう回して表示） =====
let mapS = 600, dragging = null;
const MA = () => teamFrame(ME).a;
function toMap(x, z) { const a = MA(), c = Math.cos(a), s = Math.sin(a); return [(x * c - z * s + 300) * mapS / 600, (x * s + z * c + 300) * mapS / 600]; }
function fromMap(u, v) { const a = MA(), c = Math.cos(a), s = Math.sin(a), X = u / mapS * 600 - 300, Z = v / mapS * 600 - 300; return [X * c + Z * s, -X * s + Z * c]; }
function openMap(o) { mapOpen = o; $('mapwrap').style.display = o ? 'flex' : 'none'; if (o) { document.exitPointerLock?.(); mapS = Math.floor(Math.min(innerWidth, innerHeight) * 0.9); mapC.width = mapC.height = fogC.width = fogC.height = mapS; } else dragging = null; }
function drawMap() {
  const ctx = mapC.getContext('2d'), S = mapS, all = spectate || elim[ME];
  ctx.save(); ctx.translate(S / 2, S / 2); ctx.rotate(MA()); ctx.drawImage(mapImg, -S / 2, -S / 2, S, S); ctx.restore();
  const f = fogC.getContext('2d'); f.globalCompositeOperation = 'source-over'; f.clearRect(0, 0, S, S); f.fillStyle = all ? 'rgba(10,12,25,0)' : 'rgba(10,12,25,.55)'; f.fillRect(0, 0, S, S);
  f.globalCompositeOperation = 'destination-out'; const spMe = spotters(ME);
  for (const [x, z, y, r] of spMe) { const [u, v] = toMap(x, z); f.beginPath(); f.arc(u, v, (r + 15) * S / 600, 0, 7); f.fill(); }
  ctx.drawImage(fogC, 0, 0);
  const poly = (pts, stroke, fill, dash) => { ctx.beginPath(); pts.forEach(([x, z], i) => { const [u, v] = toMap(x, z); i ? ctx.lineTo(u, v) : ctx.moveTo(u, v); }); ctx.closePath(); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.setLineDash(dash || []); ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]); } };
  // 各軍の陣地（布陣中は自分の陣地を明るく）
  for (let t = 0; t < NT; t++) { const Z = deployDims(t), pts = [[-Z.w, Z.d0], [Z.w, Z.d0], [Z.w, Z.d1], [-Z.w, Z.d1]].map(([l, d]) => fw(t, l, d));
    if (t === ME && phase === 'deploy') poly(pts, '#ffe080', 'rgba(255,224,128,.12)', [6, 4]); else poly(pts, elim[t] ? 'rgba(120,120,120,.4)' : TEAM_CSS[t] + '88', null, [3, 5]);
    const [u, v] = toMap(...fw(t, 0, Z.d1 * 0.5)); ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = elim[t] ? '#888' : TEAM_CSS[t]; ctx.fillText(`${TEAM_NAME[t]}軍${t === ME ? '（自陣）' : COOP && ally(t, ME) ? '（味方）' : ''}`, u, v); }
  if (zone) { const [u, v] = toMap(zone.x, zone.z); ctx.strokeStyle = zone.holder >= 0 ? TEAM_CSS[zone.holder] : '#ffe080'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(u, v, zone.r * S / 600, 0, 7); ctx.stroke(); }
  for (const e of ents) { if (!e.alive || e.gone) continue; if (e.team !== ME && !e.seen) continue; const [u, v] = toMap(e.x, e.z); ctx.fillStyle = e.type === 'hero' ? (e.team === ME ? '#fff' : ally(e.team, ME) ? '#9ef' : '#ffd040') : TEAM_CSS[e.team]; ctx.fillRect(u - 1.2, v - 1.2, 2.4, 2.4); }
  ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const s of squads) { if (!s.alive.length) continue;
    if (s.team === ME) { const sel = selected.has(s.num), [cu, cv] = toMap(s.cx, s.cz);
      if (s.mode !== 'hold' && s.mode !== 'follow' && phase !== 'deploy') { const [tu, tv] = toMap(s.tx, s.tz); ctx.setLineDash([4, 4]); ctx.strokeStyle = s.mode === 'charge' ? '#f66' : '#cde'; ctx.beginPath(); ctx.moveTo(cu, cv); ctx.lineTo(tu, tv); ctx.stroke(); ctx.setLineDash([]); }
      const [fu, fv] = toMap(s.cx + Math.sin(s.face) * 12, s.cz + Math.cos(s.face) * 12); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cu, cv); ctx.lineTo(fu, fv); ctx.stroke(); ctx.lineWidth = 1;
      ctx.fillStyle = sel ? '#f0c030' : s.mode === 'flee' ? 'rgba(200,60,40,.9)' : TEAM_BG[ME]; ctx.fillRect(cu - 17, cv - 20, 34, 15); ctx.fillStyle = '#fff'; ctx.fillText(`${s.num}${s.T.label}${s.mode === 'follow' ? '護' : ''}`, cu, cv - 12);
    } else { const v = s.alive.filter(m => m.seen); if (!v.length) continue; let x = 0, z = 0; for (const m of v) { x += m.x; z += m.z; } const [u, w] = toMap(x / v.length, z / v.length);
      ctx.fillStyle = TEAM_BG[s.team]; ctx.fillRect(u - 10, w - 20, 20, 15); ctx.fillStyle = '#fff'; ctx.fillText(s.T.label, u, w - 12); } }
  for (const m of msgs) { if (!ally(m.team, ME) && !all && !canSee(spMe, m)) continue; const [u, v] = toMap(m.x, m.z);
    if (m.team === ME) { const [su, sv] = toMap(m.squad.cx, m.squad.cz); ctx.strokeStyle = 'rgba(255,230,80,.5)'; ctx.beginPath(); ctx.moveTo(u, v); ctx.lineTo(su, sv); ctx.stroke(); }
    ctx.fillStyle = m.team === ME ? '#ffe050' : '#ff9030'; ctx.beginPath(); ctx.arc(u, v, 3.5, 0, 7); ctx.fill(); }
  if (COOP) for (let t = 0; t < NT; t++) { const g = heroes[t]; if (!isGen(t) || !g.alive || !(ally(t, ME) || g.seen || all)) continue; const [u, v] = toMap(g.x, g.z); ctx.font = 'bold 20px serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText('★', u, v - 10); ctx.fillStyle = ally(t, ME) ? '#9ef' : '#ffd040'; ctx.fillText('★', u, v - 10); ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left'; ctx.lineWidth = 1; }
  const hz = horses[ME]; if (hz && !player.mounted) { const [u, v] = toMap(hz.x, hz.z); ctx.fillStyle = '#ffe9a0'; ctx.font = 'bold 16px serif'; ctx.fillText('♞', u, v); }
  const [px, pz] = toMap(player.x, player.z), f2 = player.face, A = MA(), dir = (ang, r) => { const x = Math.sin(ang) * r, z = Math.cos(ang) * r; return [x * Math.cos(A) - z * Math.sin(A), x * Math.sin(A) + z * Math.cos(A)]; };
  ctx.fillStyle = '#fff'; ctx.beginPath(); let d = dir(f2, 9); ctx.moveTo(px + d[0], pz + d[1]); d = dir(f2 + 2.5, 6); ctx.lineTo(px + d[0], pz + d[1]); d = dir(f2 - 2.5, 6); ctx.lineTo(px + d[0], pz + d[1]); ctx.fill();
  ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.font = '12px sans-serif';
  ctx.fillText(phase === 'deploy' ? '布陣：部隊をドラッグで移動 ／ 右クリックでその方向を向く ／ 上のボタンで陣形・護衛 ／ 黄色の枠の中に置ける' : '自分の色:味方　他の色:視界内の敵　黄:伝令　白▲:あなた　♞:あなたの馬　暗い所は見えない', 8, 12);
}
function mapPt(ev) { const r = mapC.getBoundingClientRect(); return fromMap((ev.clientX - r.left) * mapS / r.width, (ev.clientY - r.top) * mapS / r.height); }
function pickSquad(x, z) { let best = null, bd = 18; for (const s of squads) { if (s.team !== ME || !s.alive.length) continue; const d = Math.hypot(s.cx - x, s.cz - z); if (d < bd) { bd = d; best = s; } } return best; }
function mapEvent(ev) {
  const [x, z] = mapPt(ev);
  if (ev.button === 0) { const best = pickSquad(x, z);
    if (!ev.shiftKey && !(best && selected.has(best.num) && phase === 'deploy')) selected.clear();
    if (best) { if (selected.has(best.num) && ev.shiftKey) selected.delete(best.num); else selected.add(best.num); if (phase === 'deploy') dragging = { s: best, x, z }; } }
  else if (ev.button === 2) { if (phase === 'deploy') { for (const s of selectedSquads()) deployApply(s, { face: Math.atan2(x - s.ax, z - s.az) }); } else orderSelected(ev.shiftKey ? 'charge' : 'move', { x, z }); }
  hudT = 0;
}
function mapMove(ev) { // 布陣中：選んだ部隊をまとめてドラッグ
  if (!dragging || phase !== 'deploy') return; const [x, z] = mapPt(ev), dx = x - dragging.x, dz = z - dragging.z; if (Math.hypot(dx, dz) < 0.5) return;
  dragging.x = x; dragging.z = z; for (const s of selectedSquads()) deployApply(s, { x: s.ax + dx, z: s.az + dz }, true);
}

// ===== 入力 =====
// 総大将の号令：味方CPUの軍の動き方を切り替える（攻めよ → 守りを固めよ → 総大将のもとへ集え）
function setStance() {
  if (!COOP || !running || phase !== 'battle') return;
  if (!isGen(ME)) { log('全軍への号令は総大将（★）だけが出せる', '#fa8'); return; }
  if (NET.mode === 'guest') return; const k = ['attack', 'defend', 'rally'], sd = SIDE[ME];
  STANCE[sd] = k[(k.indexOf(STANCE[sd] || 'attack') + 1) % 3]; aiTimer = Math.min(aiTimer, 0.3); hudT = 0; SFX.horn();
  teamLog(-1, `総大将の号令：全軍、${STANCE_JP[STANCE[sd]]}！`, '#ffd040');
}
function selectKey(n, add) { if (!add) selected.clear(); if (selected.has(n) && add) selected.delete(n); else selected.add(n); hudT = 0; }
function initInput() {
  addEventListener('keydown', e => {
    if (!running) return; keys[e.code] = true;
    if (e.code === 'Tab') { e.preventDefault(); openMap(!mapOpen); return; }
    if (e.code === 'KeyQ') { showFormMenu(true); return; }
    const dm = e.code.match(/^Digit(\d)$/); if (dm) { if (keys.KeyQ) { const pk = PS_KEYS.indexOf(dm[1]); if (pk >= 0) applyPreset(pk); else { const f = FORM_IDS[+dm[1] - 1]; if (f) orderFormation(f); } } else selectKey(+dm[1], e.shiftKey); return; }
    if (e.code === 'Backquote' || e.code === 'BracketLeft' || e.key === '@') { selected.clear(); for (const s of squads) if (s.team === ME && s.alive.length && s.mode !== 'follow') selected.add(s.num); hudT = 0; return; }
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && phase === 'deploy') { pressReady(); return; }
    if (e.code === 'KeyG') orderSelected('escort');
    if (e.code === 'KeyB' && !e.repeat) setStance();
    if (e.code === 'KeyT' && player.alive && !mapOpen) player.blocking = true; // T を押している間は盾（武器）で構える
    if (e.code === 'KeyF' && !mapOpen) orderSelected('move', aimPoint());
    if (e.code === 'KeyC' && !mapOpen && player.alive) orderSelected('charge', aimPoint());
    if (e.code === 'KeyH') orderSelected('hold');
    if (e.code === 'KeyX' && !e.repeat) orderSelected('retreat');
    if (e.code === 'KeyR') orderSelected('rally');
    if (e.code === 'KeyE' && !e.repeat) tryMount();
    if (e.code === 'KeyV' && !e.repeat) { thirdPerson = !thirdPerson; hudT = 0; }
  });
  addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'KeyT' && player) player.blocking = false; if (e.code === 'KeyQ') showFormMenu(false); });
  $('formMenu').innerHTML = FORM_IDS.map((f, i) => `<div class="fm" data-f="${f}"><b>${i + 1}</b>${FORMS[f].name}<small>${FORMS[f].d}</small></div>`).join('')
    + LO.presets.map((P, k) => `<div class="fm ps" data-ps="${k}"><b>${PS_KEYS[k]}</b>${P.name}<small>軍全体のプリセット（あなたの位置と向きが基準）</small></div>`).join('');
  $('formBar').innerHTML = '陣形：' + FORM_IDS.map((f, i) => `<button data-f="${f}">${i + 1} ${FORMS[f].name}</button>`).join('') + '｜' + LO.presets.map((P, k) => `<button data-ps="${k}" class="psb">${PS_KEYS[k]} ${P.name}</button>`).join('') + '<button data-esc="1" title="G キー">護衛にする/外す</button><button id="readyBtn" class="rdy">開戦</button>';
  for (const el of [$('formMenu'), $('formBar')]) el.addEventListener('mousedown', e => { const b = e.target.closest('[data-f]'); if (b) { e.stopPropagation(); orderFormation(b.dataset.f); }
    const pb = e.target.closest('[data-ps]'); if (pb) { e.stopPropagation(); applyPreset(+pb.dataset.ps); }
    if (e.target.closest('[data-esc]')) { e.stopPropagation(); orderSelected('escort'); } if (e.target.closest('#readyBtn')) { e.stopPropagation(); pressReady(); } });
  $('gl').addEventListener('click', () => { if (running && !mapOpen) { try { $('gl').requestPointerLock()?.catch?.(() => {}); } catch (e) {} } });
  addEventListener('mousemove', e => { if (document.pointerLockElement !== $('gl')) return; yaw -= e.movementX * 0.0022; pitch = clamp(pitch - e.movementY * 0.0022, -1.4, 1.4); });
  addEventListener('mousedown', e => { if (document.pointerLockElement !== $('gl') || !player.alive) return; if (e.button === 0 && phase !== 'deploy') { if (player.W.bow) bowDraw(); else playerAttack(); } if (e.button === 2) player.blocking = true; });
  addEventListener('mouseup', e => { if (e.button === 0 && player && player.drawing) bowLoose(); if (e.button === 2 && player && !keys.KeyT) player.blocking = false; });
  addEventListener('contextmenu', e => e.preventDefault());
  mapC.addEventListener('mousedown', mapEvent); addEventListener('mousemove', mapMove);
  addEventListener('mouseup', () => { if (dragging) { if (NET.mode === 'guest') for (const s of selectedSquads()) deployApply(s, {}); dragging = null; } });
  $('spec').onclick = () => { spectate = true; running = true; $('end').style.display = 'none'; hudT = 0; };
}

// =====================================================================
// オンライン（ホストが全軍を計算、ゲストは結果を表示）。公開MQTTリレー、0.125秒ごと
// =====================================================================
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
const MAX_P = 5;
const NET = { mode: 'solo', via: '', room: '', myId: 'w' + Math.random().toString(36).slice(2, 10), peers: new Map(), tr: null, isHost: false, hostId: null,
  outEv: [], evSeq: 0, ackIn: 0, lastIn: 0, newArrows: [], snapT: 0, pres: {}, ping: 0, lobbyIv: null, tickIv: null, lastSnapSeq: 0, inSeq: 0, sentAt: [],
  players: [], teamOf: new Map(), gin: [] }; // gin[t] = ゲストごとの受信状態 { ack, echo, lastIn }
const SNAP_MS = 125;
const txt = p => typeof p === 'string' ? p : new TextDecoder().decode(p);
function pushEv(arr) { NET.outEv.push([++NET.evSeq, ...arr]); if (NET.outEv.length > 80) NET.outEv.splice(0, NET.outEv.length - 80); }
function status(t) { $('lobbyStatus').innerHTML = t; }
async function connectTransport(room) {
  const base = `warlord-nhs/v2/${room}/`;
  if (params.get('net') === 'mock') { const bc = new BroadcastChannel('warlord-' + room), hs = []; bc.onmessage = e => hs.forEach(f => f(e.data.t, e.data.d));
    return { pub: (t, d) => bc.postMessage({ t, d }), on: f => hs.push(f), name: 'mock', probe() {}, rtts: () => ({ mock: 1 }), use() {} }; }
  if (!window.mqtt) { status('通信ライブラリを読み込めなかった'); return null; }
  status('リレーサーバーに接続中…'); const conns = [];
  await Promise.all(BROKERS.map(url => new Promise(res => {
    const host = url.split('/')[2].split(':')[0]; let c; try { c = mqtt.connect(url, { clientId: 'wl_' + Math.random().toString(36).slice(2, 12), keepalive: 30, clean: true, reconnectPeriod: 2000, connectTimeout: 6000 }); } catch (e) { res(); return; }
    const to = setTimeout(() => { try { c.end(true); } catch (e) {} res(); }, 7000); c.on('error', () => {});
    c.once('connect', () => { clearTimeout(to); c.subscribe(base + '#', { qos: 0 }); conns.push({ name: host, cl: c, rtt: [] }); res(); });
  })));
  if (!conns.length) return null;
  const hs = []; let use = null;
  for (const c of conns) c.cl.on('message', (topic, p) => {
    if (!topic.startsWith(base)) return; const t = topic.slice(base.length);
    if (t === 'k/' + NET.myId) { c.rtt.push(performance.now() - +txt(p)); if (c.rtt.length > 6) c.rtt.shift(); return; }
    if (t.startsWith('k/') || (use && c !== use)) return; hs.forEach(f => f(t, p));
  });
  return {
    pub: (t, d) => { for (const c of (use ? [use] : conns)) if (c.cl.connected) try { c.cl.publish(base + t, d, { qos: 0 }); } catch (e) {} },
    on: f => hs.push(f), get name() { return use ? use.name : conns.map(c => c.name).join('/'); },
    probe() { for (const c of conns) if (c.cl.connected) try { c.cl.publish(base + 'k/' + NET.myId, String(performance.now()), { qos: 0 }); } catch (e) {} },
    rtts() { const o = {}; for (const c of conns) if (c.rtt.length) { const a = [...c.rtt].sort((x, y) => x - y); o[c.name] = Math.round(a[a.length >> 1]); } return o; },
    use(name) { const c = conns.find(c => c.name === name); if (!c) return; use = c; for (const o of conns) if (o !== c) setTimeout(() => { try { o.cl.end(true); } catch (e) {} }, 3000); },
  };
}
// 全員の回線で一番遅い人が一番速くなるリレーを選ぶ
function pickBroker(list) { let best = null, bv = 1e9; const keys = Object.keys(list[0] || {}); for (const k of keys) { let v = 0; for (const r of list) { if (!r || r[k] === undefined) { v = 1e9; break; } v = Math.max(v, r[k]); } if (v < bv) { bv = v; best = k; } } return best || keys[0] || null; }
async function joinRoom() {
  if (NET.tr) return;
  const room = ($('room').value.trim().toUpperCase() || Math.random().toString(36).slice(2, 6).toUpperCase()).replace(/[^A-Z0-9]/g, '').slice(0, 8);
  $('room').value = room; NET.room = room; $('join').disabled = true;
  const tr = await connectTransport(room);
  if (!tr) { status('接続できなかった…時間をおいてもう一度試してね'); $('join').disabled = false; return; }
  NET.tr = tr; NET.via = tr.name; tr.on(onNet);
  $('invite').textContent = '招待URL: ' + location.origin + location.pathname + '?room=' + room;
  try { history.replaceState(null, '', location.pathname + '?room=' + room + (params.get('net') ? '&net=' + params.get('net') : '') + (TEST ? '&test=1' : '')); } catch (e) {}
  NET.lobbyIv = setInterval(lobbyTick, 1000); lobbyTick();
}
function lobbyTick() {
  NET.pres.lo = LO; NET.pres.name = TEAM_NAME[0]; if (!running) { NET.tr.probe(); NET.pres.rtt = NET.tr.rtts(); } NET.tr.pub('p/' + NET.myId, JSON.stringify(NET.pres));
  const now = Date.now(); for (const [id, o] of NET.peers) if (now - o.t > 5000) NET.peers.delete(id);
  if (!running) updateLobby();
}
function lobbyIds() { return [NET.myId, ...NET.peers.keys()].sort(); }
function updateLobby() {
  const ids = lobbyIds().slice(0, MAX_P), my = ids.indexOf(NET.myId), go = $('go');
  const list = ids.map((id, i) => `<span style="color:${TEAM_CSS[i]}">■${TEAM_NAME[i]}軍${id === NET.myId ? '(あなた)' : ''}</span>`).join(' ');
  if (my < 0) { status(`この部屋は満員（${MAX_P}人まで）。別の部屋コードにしてね`); go.disabled = true; return; }
  NET.isHost = my === 0; NET.hostId = ids[0]; NET.lobbyN = ids.length;
  syncTeamOpts();
  if (ids.length < 2) { status(`部屋「${NET.room}」で仲間を待っています…（招待URLを送ってね。最大${MAX_P}人）<br>${list}`); go.disabled = true; go.textContent = '相手を待っています'; return; }
  const rt = NET.tr.rtts(), rs = Object.entries(rt).map(([k, v]) => `${k.split('.')[1] || k} ${v}ms`).join(' / ');
  if (NET.isHost) { status(`${ids.length}人そろった。あなたがホスト。戦場・軍の数・規模を選んで「開戦」（足りない軍はCPU）<br>${list}　<small>回線: ${rs}</small>`); go.disabled = false; go.textContent = '開戦'; $('cfgnote').textContent = ''; }
  else { status(`${ids.length}人そろった。ホストの開戦を待っています<br>${list}`); go.disabled = true; go.textContent = 'ホストの開戦待ち'; $('cfgnote').textContent = '（設定はホストが決める）'; }
  if (TEST && params.has('autogo') && NET.isHost && !running && ids.length >= +(params.get('autogo') || 2)) setTimeout(() => { if (!running) $('go').click(); }, 300);
}
function onNet(t, p) {
  if (t.startsWith('p/')) {
    const id = t.slice(2); if (id === NET.myId) return; const s = txt(p);
    if (!s) { NET.peers.delete(id); return; }
    let o; try { o = JSON.parse(s); } catch (e) { return; }
    NET.peers.set(id, { t: Date.now(), p: o });
    if (!running && !ended) { updateLobby(); if (o.go && o.go.players && o.go.players[0] === id && o.go.players.includes(NET.myId)) {
      if (o.go.broker) { NET.tr.use(o.go.broker); NET.via = o.go.broker; } startGame({ ...o.go, mode: 'guest' }); } }
  } else if (t === 's') { if (NET.mode === 'guest') recvSnap(p); }
  else if (t.startsWith('i/')) { if (NET.mode === 'host') recvInput(txt(p), t.slice(2)); }
}
const Q = 50, PHASES = ['deploy', 'battle'];
function packSnap() {
  const evB = new TextEncoder().encode(JSON.stringify(NET.outEv.slice(-40)));
  const n = ents.length, ns = squads.length, nm = Math.min(msgs.length, 255), na = Math.min(NET.newArrows.length, 1000);
  const buf = new ArrayBuffer(40 + NT * 30 + n * 7 + (n >> 3) + 1 + ns * 15 + nm * 6 + na * 12 + evB.length), dv = new DataView(buf); let o = 0;
  const u8 = v => dv.setUint8(o++, v), u16 = v => { dv.setUint16(o, clamp(v, 0, 65535)); o += 2; }, i16 = v => { dv.setInt16(o, clamp(Math.round(v), -32767, 32767)); o += 2; }, f32 = v => { dv.setFloat32(o, v); o += 4; }, u32 = v => { dv.setUint32(o, v); o += 4; };
  u8(87); u8(6); u32(++NET.lastSnapSeq); f32(gameT); u8(PHASES.indexOf(phase)); f32(deployT); u8(NT); u8(zone ? (zone.holder ?? -1) + 1 : 0);
  for (let t = 0; t < NT; t++) { const h = horses[t] || { x: 0, z: 0, face: 0, spd: 0 }, g = NET.gin[t] || {};
    u16(Math.ceil(heroes[t].hp)); u16(heroes[t].kills); u8((elim[t] ? 1 : 0) | (ready.has(t) ? 2 : 0)); u8(place[t] || 0);
    i16(h.x * Q); i16(h.z * Q); i16(h.face % (Math.PI * 2) * 5000); i16(h.spd * 100); u32(g.ack || 0); u32(g.echo || 0); }
  // 兵：変わった者だけ送る（どの兵を送ったかは先頭のビット列。全員を約3秒に1回は送り直す）。1万人でも動いていない兵・倒れた兵の分が減る
  u16(n); const mo = o; o += (n + 7) >> 3; const seq = NET.lastSnapSeq;
  for (let i = 0; i < n; i++) { const e = ents[i], fb = Math.round(((e.face % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) / (Math.PI * 2) * 250) - 125;
    const fl = (e.alive ? 1 : 0) | (e.anim > 0.05 ? 2 : 0) | (e.blocking ? 8 : 0) | (e.mounted ? 16 : 0) | (e.gone ? 32 : 0) | (e.rout ? 64 : 0), hb = Math.round(clamp(e.hp / e.T.hp, 0, 1) * 255);
    const moved = Math.abs(e.x - e._sx) > 0.03 || Math.abs(e.z - e._sz) > 0.03;
    let inc = (seq + i) % 24 === 0 || e.type === 'hero' || e._sfl !== fl || e._shp !== hb || (e._sfb !== fb && !moved);
    if (!inc && moved) inc = !BIG || (seq + i) % (HUGE ? 3 : 2) === 0; // 大軍：動いている兵は2回に1回（ゲストは速度で先読みする）
    if (!inc && !moved && e._smov) inc = true; // 止まった直後は一度送る
    if (!inc) continue; e._smov = moved;
    dv.setUint8(mo + (i >> 3), dv.getUint8(mo + (i >> 3)) | (1 << (i & 7)));
    i16(e.x * Q); i16(e.z * Q); dv.setInt8(o++, fb); u8(fl); u8(hb); e._sx = e.x; e._sz = e.z; e._sfb = fb; e._sfl = fl; e._shp = hb; }
  u8(ns); for (const s of squads) { i16(s.ax * Q); i16(s.az * Q); i16(s.tx * Q); i16(s.tz * Q); i16(s.face * 5000); u8(MODES.indexOf(s.mode)); u8(Math.max(0, s.pending)); u8(Math.round(clamp(s.engaged, 0, 1) * 255)); u8(FORM_IDS.indexOf(s.form)); u8(s.reinfT ? clamp(Math.ceil(s.reinfT - gameT), 1, 255) : 0); u8(Math.round(clamp(s.mor, 0, 100))); }
  u8(nm); for (let i = 0; i < nm; i++) { const m = msgs[i]; u8(m.team); u8(m.squad.idx); i16(m.x * Q); i16(m.z * Q); }
  u16(na); for (let i = 0; i < na; i++) { const a = NET.newArrows[i]; i16(a.x * Q); i16(a.y * Q); i16(a.z * Q); i16(a.vx * 100); i16(a.vy * 100); i16(a.vz * 100); }
  u16(evB.length); new Uint8Array(buf, o, evB.length).set(evB);
  NET.newArrows.length = 0; return new Uint8Array(buf, 0, o + evB.length);
}
function recvSnap(p) {
  const dv = new DataView(p.buffer, p.byteOffset, p.byteLength); let o = 0;
  const u8 = () => dv.getUint8(o++), u16 = () => { const v = dv.getUint16(o); o += 2; return v; }, i16 = () => { const v = dv.getInt16(o); o += 2; return v; }, f32 = () => { const v = dv.getFloat32(o); o += 4; return v; }, u32 = () => { const v = dv.getUint32(o); o += 4; return v; };
  if (u8() !== 87 || u8() !== 6) return;
  const seq = u32(); if (seq <= NET.lastSnapSeq) return; NET.lastSnapSeq = seq;
  gameT = f32(); const ph = PHASES[u8()] || 'battle'; deployT = f32(); const nt = u8(); const zh = u8() - 1; if (zone) zone.holder = zh;
  if (ph !== phase) { phase = ph; if (ph === 'battle') beginBattleLocal(); }
  const deploying = phase === 'deploy';
  for (let t = 0; t < nt; t++) { const hp = u16(), kl = u16(), fl = u8(), pl = u8(), x = i16() / Q, z = i16() / Q, f = i16() / 5000, s = i16() / 100, ack = u32(), echo = u32();
    if (heroes[t]) { heroes[t].hp = hp; heroes[t].kills = kl; } if (fl & 2) ready.add(t); else ready.delete(t);
    const h = horses[t]; if (h && t !== ME) { h.nx = x; h.nz = z; h.nf = f; h.spd = s; }
    if (t === ME) { if (echo && NET.sentAt[echo % 64] && NET.sentAt[echo % 64][0] === echo) { const rtt = performance.now() - NET.sentAt[echo % 64][1]; NET.ping = Math.round(NET.ping ? NET.ping * 0.8 + rtt * 0.2 : rtt); }
      NET.outEv = NET.outEv.filter(e => e[0] > ack); } }
  const n = u16(); if (n !== ents.length) { console.warn('ents mismatch', n, ents.length); return; }
  const now = performance.now();
  const mo = o; o += (n + 7) >> 3;
  for (let i = 0; i < n; i++) { const e = ents[i]; if (!(dv.getUint8(mo + (i >> 3)) & (1 << (i & 7)))) { if (!(deploying && e.team === ME) && e !== player && (!BIG || seq - (e.nseq || 0) >= (HUGE ? 3 : 2))) { e.vx = e.vz = 0; } continue; } // 送られてこない兵は止まっている（大軍は2回に1回なので1回分は先読みを続ける）
    const x = i16() / Q, z = i16() / Q, f = dv.getInt8(o++) / 250 * Math.PI * 2, fl = u8(), hpb = u8();
    if (e === player) { e.alive = !!(fl & 1); continue; }
    if (deploying && e.team === ME) continue; // 布陣中の自軍は手元の配置を使う
    if (!e.alive && (fl & 1)) { e.x = x; e.z = z; e.nx = undefined; e.deadT = 0; e.settled = false; e.shown = undefined; e.mounted = !!e.T.mounted; if (e.h) { e.h.alive = true; e.h.deadT = 0; } } // 援軍で復活
    const sdt = Math.max(1, Math.min(4, seq - (e.nseq || seq - 1))) * SNAP_MS / 1000; e.nseq = seq;
    if (e.nx !== undefined && Math.hypot(x - e.nx, z - e.nz) < 6) { e.vx = (x - e.nx) / sdt; e.vz = (z - e.nz) / sdt; } else { e.vx = e.vz = 0; if (e.nx === undefined || Math.hypot(x - e.x, z - e.z) > 6) { e.x = x; e.z = z; } }
    e.nx = x; e.nz = z; e.nf = f;
    if (e.alive && !(fl & 1)) { if (!(fl & 32) && !e.rout) { SFX.hit(x, e.y, z, e.T.armor ? 'clank' : 'flesh', false); if (Math.random() < 0.4) SFX.grunt(x, e.y, z); } e.x = x; e.z = z; e.px = x; e.pz = z; e.deadT = 0; if (e.h) { e.h.alive = false; e.mounted = false; } }
    e.alive = !!(fl & 1); e.gone = !!(fl & 32); e.rout = !!(fl & 64);
    if (fl & 2 && e.anim <= 0) { e.anim = e.animDur = e.type === 'hero' && e.W ? Math.max((SWINGS[e.swing] || SWINGS.diag).dur, e.W.cd * 0.95) : (e.T.shoot ? 1.0 : 0.6); }
    e.blocking = !!(fl & 8); if (e.type === 'hero') e.mounted = !!(fl & 16);
    e.hp = hpb / 255 * e.T.hp; }
  const myHp = heroes[ME].hp; if (myHp < (NET.lastHp ?? myHp)) hurtFx(NET.lastHp - myHp); NET.lastHp = myHp;
  NET.snapT = now;
  const ns = u8(); for (let i = 0; i < ns; i++) { const s = squads[i]; const ax = i16() / Q, az = i16() / Q, tx = i16() / Q, tz = i16() / Q, face = i16() / 5000, mode = MODES[u8()] || 'hold', pend = u8(), eng = u8() / 255, form = FORM_IDS[u8()] || 'line', rf = u8(), mor = u8();
    s.reinfT = rf ? gameT + rf : 0; s.pending = pend; s.engaged = eng; s.mor = mor; if (deploying && s.team === ME) continue;
    if (mode === 'charge' && s.mode !== 'charge' && s.alive.length) SFX.warcry(ax, az, s.alive.length);
    Object.assign(s, { ax, az, tx, tz, face, mode, form }); }
  const nm = u8(); msgs.length = 0; for (let i = 0; i < nm; i++) { const team = u8(), si = u8(), x = i16() / Q, z = i16() / Q; const s = squads[si]; msgs.push({ team, squad: s, x, z, y: H(x, z), face: Math.atan2(s.cx - x, s.cz - z), cyc: now / 440 }); }
  const na = u16(); for (let i = 0; i < na; i++) arrows.push({ x: i16() / Q, y: i16() / Q, z: i16() / Q, vx: i16() / 100, vy: i16() / 100, vz: i16() / 100, stuck: 0 });
  const evLen = u16(); let evs = []; try { evs = JSON.parse(new TextDecoder().decode(new Uint8Array(p.buffer, p.byteOffset + o, evLen))); } catch (e) {}
  for (const ev of evs) { if (ev[0] <= NET.ackIn) continue; NET.ackIn = ev[0];
    if (ev[1] === 'log') { if (ev[4] === -1 || ev[4] === ME) log(ev[2], ev[3]); }
    else if (ev[1] === 'elim') { if (!elim[ev[2]]) { onEliminated(ev[2], ev[3], ev[4], ev[5] ? 'loss' : ''); if (ev[5]) log(`${TEAM_NAME[ev[2]]}軍は兵の8割以上を失い、総崩れ`, TEAM_CSS[ev[2]]); else log(`${ev[4] >= 0 && ev[4] !== ev[2] ? TEAM_NAME[ev[4]] + '軍が' : ''}${TEAM_NAME[ev[2]]}軍の将を討ち取った！ ${TEAM_NAME[ev[2]]}軍は総崩れ`, TEAM_CSS[ev[2]]); } }
    else if (ev[1] === 'end') end(ev[2], ev[3]); }
  NET.lastIn = Date.now();
}
function sendInput() {
  const p = player, h = horses[ME], id = ++NET.inSeq; NET.sentAt[id % 64] = [id, performance.now()];
  NET.tr.pub('i/' + NET.myId, JSON.stringify({ q: id, x: +p.x.toFixed(2), z: +p.z.toFixed(2), y: +p.y.toFixed(2), f: +p.face.toFixed(3), b: p.blocking ? 1 : 0, m: p.mounted ? 1 : 0,
    hx: +h.x.toFixed(2), hz: +h.z.toFixed(2), hf: +h.face.toFixed(3), hs: +h.spd.toFixed(2), ak: NET.ackIn, ev: NET.outEv }));
}
function recvInput(s, id) {
  const t = NET.teamOf.get(id); if (t === undefined || !human.has(t)) return;
  let o; try { o = JSON.parse(s); } catch (e) { return; }
  const G = NET.gin[t] || (NET.gin[t] = { ack: 0, echo: 0, lastIn: 0, hostAck: 0 });
  if (!G.lastIn) teamLog(-1, `${TEAM_NAME[t]}軍の将が戦場に着いた`, TEAM_CSS[t]);
  G.lastIn = Date.now(); G.echo = o.q | 0; G.hostAck = o.ak | 0;
  const e = heroes[t], h = horses[t];
  if (e.alive) { let x = clamp(+o.x || 0, -WALL, WALL), z = clamp(+o.z || 0, -WALL, WALL); if (phase === 'deploy') [x, z] = clampDeploy(t, x, z);
    e.x = x; e.z = z; e.y = H(e.x, e.z); e.face = +o.f || 0; e.blocking = !!o.b; e.mounted = !!o.m;
    e.spd = e.px !== undefined ? Math.hypot(e.x - e.px, e.z - e.pz) / (SNAP_MS / 1000) : 0; e.px = e.x; e.pz = e.z; }
  if (h) { h.x = +o.hx || h.x; h.z = +o.hz || h.z; h.y = H(h.x, h.z); h.face = +o.hf || 0; h.spd = +o.hs || 0; }
  if (e.mounted && h) e.look = clamp(angDiff(h.face, e.face), -1.3, 1.3); else e.look = 0;
  // ホストの出来事は全員が受け取ったところまで消す
  let minAck = Infinity; for (const u of human) if (u !== ME && NET.gin[u] && NET.gin[u].lastIn) minAck = Math.min(minAck, NET.gin[u].hostAck); if (minAck < Infinity) NET.outEv = NET.outEv.filter(ev => ev[0] > minAck);
  for (const ev of (Array.isArray(o.ev) ? o.ev : [])) {
    if (!Array.isArray(ev) || ev[0] <= G.ack) continue; G.ack = ev[0];
    if (ev[1] === 'a' && e.alive && !e.W.cmd && running && phase === 'battle') { startAttack(e); e.hitAt = 0; }
    else if (ev[1] === 'h' && e.alive && running && phase === 'battle') { // ゲストの画面で当たった相手（距離だけ確かめる）
      const hits = []; for (const id2 of ev.slice(2)) { const v = ents[id2 | 0]; if (v && v.alive && !ally(v.team, t) && Math.hypot(v.x - e.x, v.z - e.z) < e.W.range + 4.5) hits.push([Math.hypot(v.x - e.x, v.z - e.z), v]); }
      heroAttack(e, hits.slice(0, e.W.maxHits)); }
    else if (ev[1] === 'o' && running && phase === 'battle') { const sq = squads[ev[2] | 0]; if (sq && sq.team === t && MODES.includes(ev[3])) sendOrder(t, sq, { mode: ev[3], x: clamp(+ev[4] || 0, -WALL, WALL), z: clamp(+ev[5] || 0, -WALL, WALL), form: FORMS[ev[6]] ? ev[6] : undefined, face: typeof ev[7] === 'number' ? ev[7] : undefined }); }
    else if (ev[1] === 'd' && phase === 'deploy') { const sq = squads[ev[2] | 0]; if (sq && sq.team === t) { [sq.ax, sq.az] = clampDeploy(t, +ev[3] || 0, +ev[4] || 0); sq.face = +ev[5] || 0; sq.form = FORM_IDS[ev[6] | 0] || 'line'; sq.mode = ev[7] ? 'follow' : 'hold'; sq.escort = !!ev[7]; sq.tx = sq.ax; sq.tz = sq.az; sq.snap(); } }
    else if (ev[1] === 's' && e.alive && e.W && e.W.bow && running && phase === 'battle') { const d = new THREE.Vector3(+ev[2] || 0, +ev[3] || 0, +ev[4] || 0); if (d.lengthSq() > 0.01) fireHeroArrow(e, d.normalize(), clamp((+ev[5] || 100) / 100, 0.2, 1)); } // ゲストの弓
    else if (ev[1] === 'r') ready.add(t);
  }
}
function netTick() {
  if (!NET.tr) return;
  if (NET.mode === 'host') {
    NET.tr.pub('s', packSnap());
    if (!ended) for (const t of [...human]) { if (t === ME) continue; const G = NET.gin[t];
      const quiet = G && G.lastIn ? Date.now() - G.lastIn : Date.now() - NET.startAt;
      if (phase === 'battle' && quiet > (G && G.lastIn ? 8000 : 25000)) { cpuTakeover(t); teamLog(-1, `${TEAM_NAME[t]}軍の将と連絡が取れない。CPUが指揮を引き継ぐ`, '#fa8'); } }
  } else if (NET.mode === 'guest') { sendInput(); if (!ended && Date.now() - NET.lastIn > 8000) end(-1, 'drop'); }
}
function guestTick(dt) {
  // 届いた位置＋速度×(経過時間＋片道の遅れ) で「今いるはずの位置」を推定し、そこへなめらかに寄せる
  const age = (performance.now() - NET.snapT) / 1000, lead = clamp(age + (NET.ping || 200) / 2000, 0, 0.45), k = Math.min(1, dt * 12);
  for (const e of ents) {
    if (e === player || e.nx === undefined) continue; if (phase === 'deploy' && e.team === ME) continue; const ox = e.x, oz = e.z;
    const tx = e.alive ? e.nx + (e.vx || 0) * lead : e.nx, tz = e.alive ? e.nz + (e.vz || 0) * lead : e.nz;
    e.x += (tx - e.x) * k; e.z += (tz - e.z) * k; e.face = lerpAngle(e.face, e.nf, k); e.y = H(e.x, e.z);
    if (e.alive) { const v = Math.hypot(e.x - ox, e.z - oz) / Math.max(dt, 0.001); e.spd = e.spd * 0.85 + v * 0.15; advanceWalk(e, dt); if (e.h) { e.h.spd = e.spd; advanceHorse(e.h, dt); }
      e.ready = !!(e.squad && e.squad.engaged > 0.15 && !e.T.shoot); }
    e.anim = Math.max(0, e.anim - dt);
  }
  for (let t = 0; t < NT; t++) { const oh = horses[t]; if (t === ME || !oh || oh.nx === undefined) continue; const tx = oh.nx + Math.sin(oh.nf) * oh.spd * lead, tz = oh.nz + Math.cos(oh.nf) * oh.spd * lead;
    oh.x += (tx - oh.x) * k; oh.z += (tz - oh.z) * k; oh.face = lerpAngle(oh.face, oh.nf, k); oh.y = H(oh.x, oh.z); advanceHorse(oh, dt);
    const oe = heroes[t]; if (oe.mounted) oe.look = clamp(angDiff(oh.face, oe.face), -1.3, 1.3); }
  if (phase === 'deploy') deployTick(dt, true);
  for (const s of squads) { s.derive(); s.moving = Math.hypot(s.tx - s.ax, s.tz - s.az) > 1.5; }
  buildGrid(); updatePlayer(dt); updateArrows(dt, true);
}

// ===== 布陣 → 開戦 =====
function deployTick(dt, local) {
  if (!local) deployT -= dt;
  for (const s of squads) if (s.team === ME || !local) { if (s.mode === 'follow' && s.alive.length) { const [x, z] = s.followPoint(); [s.ax, s.az] = clampDeploy(s.team, x, z); s.tx = s.ax; s.tz = s.az; s.face = heroes[s.team].face; } s.snap(); }
  if (!local && (deployT <= 0 || [...human].every(t => ready.has(t)))) startBattle();
}
function pressReady() {
  if (phase !== 'deploy') return; ready.add(ME); hudT = 0;
  if (NET.mode === 'solo') startBattle();
  else if (NET.mode === 'guest') { pushEv(['r']); log('準備完了。ほかの将を待っています…', '#e8c77a'); }
  else if (NET.mode === 'host') log('準備完了。ほかの将を待っています…', '#e8c77a');
}
function startBattle() { if (phase !== 'deploy') return; phase = 'battle'; beginBattleLocal(); if (NET.mode === 'host') NET.battleAt = Date.now(); }
function beginBattleLocal() {
  phase = 'battle'; SFX.horn(); openMap(false); hudT = 0; startN = [];
  for (const s of squads) { s.tx = s.ax; s.tz = s.az; s.tface = null; }
  log('開戦！ 伝令で部隊を動かせ', '#e8c77a');
}

// ===== メインループ =====
function step(dt) {
  if (phase === 'deploy') { deployTick(dt, false); buildGrid(); updatePlayer(dt); for (let t = 0; t < NT; t++) { const h = heroes[t]; if (h !== player && !h.squad) { advanceWalk(h, dt); if (horses[t]) advanceHorse(horses[t], dt); } } return; }
  gameT += dt; setTod(); stepNo++; const _p0 = performance.now(); buildGrid(); const _p1 = performance.now();
  for (const s of squads) s.update(dt); foeGaps(); tickBleed(dt); const _p2 = performance.now();
  for (const e of ents) { if (!e.alive) continue; if (e.type === 'hero' && !e.squad) { if (e !== player) { e.anim = Math.max(0, e.anim - dt); e.cd -= dt; if (e.hitAt > 0) { e.hitAt -= dt; if (e.hitAt <= 0 && !e.W.bow) heroAttack(e); } advanceWalk(e, dt); const hh = horses[e.team]; if (hh) advanceHorse(hh, dt); } continue; }
    let edt = dt; // 大軍：敵から遠く、カメラからも遠い部隊の兵は数フレームに1回まとめて動かす
    if (LOADK > 1 && e.squad && !e.target && e.squad.mode !== 'flee' && (e.x - camera.position.x) ** 2 + (e.z - camera.position.z) ** 2 > 3600) { if ((stepNo + e.id) % LOADK) continue; edt = dt * LOADK; }
    e.anim = Math.max(0, e.anim - edt); soldierAI(e, edt);
    if (e.type === 'hero' && e.mounted && horses[e.team]) { const hh = horses[e.team]; hh.x = e.x; hh.z = e.z; hh.y = e.y; hh.face = e.face; hh.spd = e.spd; advanceHorse(hh, edt); } // 馬に乗ったCPUの将：馬を将に合わせる
    if (e.mounted && e.spd > 8 && frameNo % 6 === e.id % 6 && Math.hypot(e.x - camera.position.x, e.z - camera.position.z) < 100) FX.dust(e.x, e.y + 0.2, e.z); }
  const _p3 = performance.now(); updatePlayer(dt);
  for (const h of heroes) if (h.alive && !h.squad && gameT - h.lastHurt > 5 && h.hp < h.T.hp) h.hp = Math.min(h.T.hp, h.hp + 10 * dt);
  updateArrows(dt); updateMsgs(dt);
  aiTimer -= dt; if (aiTimer <= 0) { aiTimer = 0.3; for (const t of aiTeams) { const D = DFT[t] || DIFFS.normal; if (!(gameT < (aiNext[t] || 0))) { aiNext[t] = gameT + D.think; aiThink(t); } } }
  moraleTick(dt); objectives(dt);
  if (TEST) { const S = window._sprof || (window._sprof = { grid: 0, sq: 0, ents: 0, rest: 0, n: 0 }), _p4 = performance.now(); S.grid += _p1 - _p0; S.sq += _p2 - _p1; S.ents += _p3 - _p2; S.rest += _p4 - _p3; S.n++; }
}
function frame(dt) {
  if (running) { if (NET.mode === 'guest') guestTick(dt); else step(dt); }
  if (player) { render(dt); if (mapOpen) drawMap(); updateHUD(dt); }
}
const clock = new THREE.Clock();
function setPR(pr) { curPR = pr; renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight); if (composer) { composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight); } }
// 自動画質：2秒ごとの平均で、重ければ解像度を下げ（最後はにじみも切る）、余裕があれば戻す
function autoQuality(raw) {
  if (raw > 0.25) return; PERF.acc += raw; PERF.n++; PERF.t += raw; if (PERF.t < 2) return;
  const ms = PERF.acc / PERF.n * 1000; PERF.fps = Math.round(1000 / ms); PERF.acc = PERF.n = PERF.t = 0;
  if (LO.q !== 'auto' || !running) return; const top = Math.min(devicePixelRatio, QS.pr);
  if (ms > 22) { if (curPR > 0.8) setPR(Math.max(0.75, +(curPR - 0.2).toFixed(2))); else if (usePost && composer) usePost = false; }
  else if (ms < 13.5) { if (!usePost && composer && ms < 9) usePost = true; else if (usePost || !composer) if (curPR < top) setPR(Math.min(top, +(curPR + 0.1).toFixed(2))); }
}
function loop() { requestAnimationFrame(loop); const raw = clock.getDelta(); autoQuality(raw); frame(Math.min(raw, 0.05)); }

const pick = a => a[Math.floor(Math.random() * a.length)];
function pickFoe(self) { return pick(ARMOR_IDS.filter(a => a !== self)); }
// CPUの軍の装備と編成（ホストが決めて全員に配る）
function cpuLoadout() { return { self: pickFoe(''), wpn: pick(WEAPON_IDS.filter(w => w !== 'lance' && w !== 'bow' && w !== 'dagger')), army: LO.foe !== 'auto' ? LO.foe : pickFoe(LO.army), comp: pick(CPU_COMPS), cpu: 1 }; }
function startGame(cfg) {
  if (running || player) return;
  if (COUNCIL) { COUNCIL.stop(); COUNCIL = null; } if ($('fadeIn')) $('fadeIn').style.display = 'none';
  MAP = MAPS[cfg.map] ? cfg.map : 'hill'; SIZE = cfg.size; NET.mode = cfg.mode; NT = clamp(cfg.nt | 0 || 2, 2, MAP === 'mountain' ? 2 : 5);
  const players = cfg.players || [NET.myId]; ME = cfg.mode === 'guest' ? players.indexOf(NET.myId) : 0;
  NET.players = players; players.forEach((id, t) => NET.teamOf.set(id, t));
  TEAM_A = [...Array(NT).keys()].map(t => t * Math.PI * 2 / NT); SIDE = [...Array(NT).keys()]; TEAM_OFF = []; ZW = [];
  COOP = !!cfg.coop; ODDS = COOP ? clamp(+cfg.odds || 1, 1, 3) : 1;
  RULE = cfg.rule === 'loss' ? 'loss' : 'gen'; CMDGEN = !!cfg.cmd; startN = []; DIFF = DIFFS[cfg.diff] ? cfg.diff : 'normal'; aiNext.length = 0; todOfs = cfg.tod || 0; todPrev = ''; gameT = 0; setTod(); aiMem.length = 0;
  if (COOP) { // 協力戦：味方の軍を北側に横並び、敵の軍を南側に横並び
    const A = clamp(cfg.allies | 0 || 1, 1, NT - 1);
    for (let t = 0; t < NT; t++) { const mine = t < A, k = mine ? A : NT - A, i = mine ? t : t - A, w = k === 1 ? 125 : (250 - 14 * (k - 1)) / k / 2;
      SIDE[t] = mine ? 0 : A; TEAM_A[t] = mine ? 0 : Math.PI; TEAM_OFF[t] = (i - (k - 1) / 2) * (2 * w + 14) * (mine ? 1 : -1); ZW[t] = w; }
    GEN = { 0: 0, [A]: A }; STANCE = { 0: 'attack', [A]: 'attack' }; }
  const los = cfg.los || [];
  for (let t = 0; t < NT; t++) { const lo = los[t] || (t === 0 ? LO : cpuLoadout()); los[t] = lo; teamArmor[t] = lo.army; heroArmor[t] = lo.self; heroWpn[t] = CMDGEN ? 'baton' : WEAPONS[lo.wpn] ? lo.wpn : 'glaive'; elim[t] = false; }
  zone = MAPS[MAP].zone ? { ...MAPS[MAP].zone, holder: -1 } : null; buildHQ(); buildWalls();
  if (MAP === 'mountain' && SIZE > 6) { SIZE = 6; log('山岳の谷は狭いので、規模は総力戦までにした', '#fa8'); }
  { const est = [...Array(NT).keys()].reduce((a, t) => a + armyMul(t), 0) * 190; BIG = est > 4000; HUGE = est > 14000; LOADK = HUGE ? 3 : BIG ? 2 : 1; } // 兵が4000人／1.4万人を超える戦い
  for (let t = 0; t < NT; t++) { const isHuman = t < players.length && !(los[t] && los[t].cpu); if (isHuman) human.add(t); else aiTeams.add(t); spawnArmy(t, los[t], !isHuman); }
  DFT = []; for (let t = 0; t < NT; t++) if (aiTeams.has(t) && ![...human].some(u => ally(u, t))) DFT[t] = DIFFS[DIFF];
  if (TEST && params.get('d0')) { DFT[0] = DIFFS[params.get('d0')]; DFT[1] = DIFFS.normal; } // 確認用：青軍に指定の強さ、赤軍は「ふつう」
  // 大軍：壁の外へはみ出した部隊は内側へ寄せる
  if (BIG) for (const s of squads) { let ox = 0, oz = 0; for (const m of s.members) { const ex = Math.abs(m.x) - (WALL - 4), ez = Math.abs(m.z) - (WALL - 4); if (ex > Math.abs(ox)) ox = ex * Math.sign(m.x); if (ez > Math.abs(oz)) oz = ez * Math.sign(m.z); }
    if (ox || oz) { s.ax -= ox + Math.sign(ox) * 2; s.az -= oz + Math.sign(oz) * 2; s.tx = s.ax; s.tz = s.az; s.snap(); } }
  player = heroes[ME]; yaw = teamFrame(ME).a;
  phase = 'deploy'; deployT = DEPLOY_T;
  initRender(); initInput();
  $('start').style.display = 'none'; $('hud').style.display = 'block'; running = true; SFX.init();
  if (cfg.mode !== 'solo') {
    if (NET.lobbyIv) clearInterval(NET.lobbyIv); NET.lobbyIv = setInterval(lobbyTick, 2500);
    NET.lastIn = Date.now(); NET.inSeq = 0; NET.sentAt = []; NET.startAt = Date.now();
    NET.tickIv = setInterval(netTick, SNAP_MS);
  }
  log(`あなたは${TEAM_NAME[ME]}軍の将。いまは布陣の時間：Tab の地図で部隊をドラッグして配置、陣形と護衛を決めて ${cfg.mode === 'solo' ? 'Enter で開戦' : 'Enter で準備完了'}`, '#e8c77a');
  if (COOP) log(`総大将：味方は${TEAM_NAME[GEN[0]]}軍の将${GEN[0] === ME ? '（あなた）' : ''}、敵は${TEAM_NAME[GEN[SIDE[NT - 1]]]}軍の将（地図の★）。総大将が討たれた陣営は全軍が崩れる${GEN[0] === ME && NT > 2 ? '。B で味方CPUへの号令' : ''}`, '#ffd040');
  if (RULE === 'loss') log('勝敗：兵の8割以上を失った軍は総崩れで敗退（将が討たれても敗退）。援軍は来ない。上の軍名の横の％が兵の残り', '#fd8');
  if (CMDGEN) log('将は指揮に専念：武器を持たず戦えない・打たれ弱い・歩くと足が遅い（馬には乗れる）。兵の動かし方で勝負', '#fd8');
  if (COOP) log(`協力戦：${SIDE.slice(0, NT).filter(x => x === 0).length}軍 対 ${SIDE.slice(0, NT).filter(x => x !== 0).length}軍${ODDS > 1 ? `　敵の兵力は${ODDS}倍。正面からでは勝てない。森の伏兵・側面や背後への突撃・敵将の首で崩せ` : ''}`, '#fd8');
  if (DFT.some(Boolean)) log(`CPUの強さ：${DIFFS[DIFF].name}`, DIFF === 'oni' ? '#f86' : DIFF === 'hard' ? '#fb8' : '#cde');
  for (let t = 0; t < NT; t++) if (t !== ME) log(`${TEAM_NAME[t]}軍${COOP ? (ally(t, ME) ? '【味方】' : '【敵】') : ''}${aiTeams.has(t) ? '（CPU）' : ''}：${ARMORS[teamArmor[t]].name}　将：${ARMORS[heroArmor[t]].name}・${WEAPONS[heroWpn[t]].name}`, TEAM_CSS[t]);
  if (TEST && params.has('fight')) startBattle(); else openMap(true);
  if (!TEST && !mapOpen) { try { $('gl').requestPointerLock()?.catch?.(() => {}); } catch (e) {} }
  clock.getDelta(); if (!TEST || !params.has('manual')) setTimeout(loop, 0);
  window.G = { FX, bowDraw, bowLoose, ents, squads, msgs, arrows, step, frame, heroes, horses, NET, sendOrder, openMap, selected, orderSelected, orderFormation, issueOrder, playerAttack, tryMount, keys, FORMS, dealDamage, elim, startBattle, pressReady, deployApply, teamFrame, fw, zoneDims, aiTeams, human,
    get player() { return player }, get gameT() { return gameT }, get ME() { return ME }, get ended() { return ended }, get phase() { return phase }, get deployT() { return deployT }, ready, frameNo: () => frameNo, get NT() { return NT }, get zone() { return zone },
    set spectate(v) { spectate = v; }, get GEN() { return GEN }, get VM() { return VM }, fpWpn(w) { camera.remove(VM.g); for (const k of ['shield', 'bow', 'fp', 'wpn', 'wpn2']) VM[k] = null; const W = WEAPONS[w]; Object.assign(player, { wpn: w, W, swing: WEAPON_SWING[w], shieldKind: W.shield ? ARMORS[heroArmor[ME]].shield : null }); initViewmodel(); }, get STANCE() { return STANCE }, setStance, genFlags, camera: () => camera, scene: () => scene, renderer: () => renderer, packSnap, crowds, get LODR() { return LODR }, set LODR(v) { LODR = v; }, applyPreset, LO, get SIDE() { return SIDE }, get COOP() { return COOP }, breakSquad, moraleTick, view(o) { if (o.yaw !== undefined) yaw = o.yaw; if (o.pitch !== undefined) pitch = o.pitch; if (o.tp !== undefined) thirdPerson = o.tp; },
    async shot(name) { frame(0.016); if (mapOpen) drawMap(); const url = (mapOpen && params.has('mapshot') ? mapC : renderer.domElement).toDataURL('image/png'); return (await fetch('/shot?name=' + name, { method: 'POST', body: url })).text(); } };
}

// =====================================================================
// スタート画面・武具画面
// =====================================================================
let PV = null;
function initPreview() {
  const cv = $('pv'); if (!cv || PV) return;
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: false, preserveDrawingBuffer: TEST }); r.setPixelRatio(Math.min(devicePixelRatio, 2));
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.8; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const sc = new THREE.Scene(); sc.background = new THREE.Color(0x1b1610);
  const sky = new Sky(); sky.scale.setScalar(50); const su = sky.material.uniforms; su.turbidity.value = 6; su.rayleigh.value = 1.3; su.sunPosition.value.setFromSphericalCoords(1, 1.0, 2.6);
  const es = new THREE.Scene(); es.add(sky); envDressing(es);
  sc.environment = new THREE.PMREMGenerator(r).fromScene(es, 0.02).texture;
  sc.add(new THREE.HemisphereLight(0xffe8c8, 0x302618, 0.6));
  const key = new THREE.DirectionalLight(0xffe2b8, 2.6); key.position.set(3, 6, 4); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 }); sc.add(key);
  const rim = new THREE.DirectionalLight(0x9fb8ff, 1.2); rim.position.set(-4, 3, -4); sc.add(rim);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4.5, 48), new THREE.MeshStandardMaterial({ color: 0x3a2f22, roughness: 0.9 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sc.add(floor);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
  PV = { r, sc, cam, mat: armorMaterial(), rigs: [], rot: 0.6, drag: null, t: 0, mode: 'hero', mounted: false };
  cv.addEventListener('pointerdown', e => { PV.drag = e.clientX; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (PV.drag !== null) { PV.rot += (e.clientX - PV.drag) * 0.01; PV.drag = e.clientX; } });
  cv.addEventListener('pointerup', () => PV.drag = null);
  rebuildPreview(); pvLoop();
}
function rebuildPreview() {
  if (!PV) return; for (const x of PV.rigs) x.r.dispose(); PV.rigs = [];
  const W = WEAPONS[LO.wpn], heroShield = W.shield ? ARMORS[LO.self].shield : null;
  const mk = (armor, wpn, shieldKind, detail, horse, x, z) => { const parts = buildBody(0, armor, true); parts.weapon = buildWeapon(wpn, 0, true); if (shieldKind) parts.shield = buildShield(0, shieldKind, true); else if (WEAPONS[wpn] && WEAPONS[wpn].twin) parts.shield = buildWeapon(wpn, 0, true); if (horse) parts.horse = buildHorse(0, 'barded', true, armor);
    const r = new Rig(PV.sc, PV.mat, parts); const e = { id: 1, x, y: 0, z, face: 0, spd: 0, phase: 0, anim: 0, animDur: 1, swing: WEAPON_SWING[wpn], wpn, alive: true, shieldKind, mounted: !!horse, scale: 1 };
    const h = horse ? { x, y: 0, z, face: 0, spd: 0, phase: 0, alive: true } : null; PV.rigs.push({ r, e, h }); };
  if (PV.mode === 'hero') mk(LO.self, LO.wpn, heroShield, true, PV.mounted, 0, 0);
  else { mk(LO.army, 'arming', ARMORS[LO.army].shield, true, false, -0.75, 0.2); mk(LO.army, 'spear', null, true, false, 0.0, -0.3); mk(LO.army, 'poleaxe', null, true, false, 0.75, 0.2); }
  const cv = $('pv'); const w = cv.clientWidth, h = cv.clientHeight; PV.r.setSize(w, h, false); PV.cam.aspect = w / h; PV.cam.updateProjectionMatrix();
}
function pvLoop() {
  if (!PV || running) return; requestAnimationFrame(pvLoop); pvFrame();
}
function pvFrame() {
  PV.t += 0.016; if (PV.drag === null) PV.rot += 0.004;
  const mounted = PV.mode === 'hero' && PV.mounted, longW = ['glaive', 'lance', 'poleaxe'].includes(LO.wpn), dist = mounted ? 7.4 : PV.mode === 'army' ? 6.2 : longW ? 4.8 : 3.9, ty = mounted ? 1.6 : longW && PV.mode === 'hero' ? 1.25 : 1.0;
  PV.cam.position.set(Math.sin(PV.rot) * dist, ty + 0.55, Math.cos(PV.rot) * dist); PV.cam.lookAt(0, ty, 0);
  const cycle = PV.t % 4;
  for (const x of PV.rigs) { x.e.anim = cycle > 2.6 && cycle < 2.6 + x.e.animDur ? x.e.animDur - (cycle - 2.6) : 0; x.r.update(x.e, x.h); }
  PV.r.render(PV.sc, PV.cam);
}
function renderArmory() {
  if ($('compList')) setTimeout(renderComp, 0); // 下の帯のまとめ（自分の鎧・武器）も新しくする
  const card = (kind, id, o, on) => `<div class="card ${on ? 'on' : ''}" data-k="${kind}" data-id="${id}"><b>${o.name}</b><span>${kind === 'wpn' ? `威力${o.dmg}・${o.cd}秒・${o.maxHits}人` : o.era || ''}</span></div>`; // 武器は威力・振りの速さ・一度に斬れる人数
  $('selfList').innerHTML = ARMOR_IDS.map(id => card('self', id, ARMORS[id], LO.self === id)).join('');
  $('wpnList').innerHTML = WEAPON_IDS.map(id => card('wpn', id, WEAPONS[id], LO.wpn === id)).join('');
  $('armyList').innerHTML = ARMOR_IDS.map(id => card('army', id, ARMORS[id], LO.army === id)).join('');
  $('foeList').innerHTML = card('foe', 'auto', { name: 'おまかせ', era: '毎回ちがう' }, LO.foe === 'auto') + ARMOR_IDS.map(id => card('foe', id, ARMORS[id], LO.foe === id)).join('');
  const A = ARMORS[PV && PV.mode === 'army' ? LO.army : LO.self], W = WEAPONS[LO.wpn];
  $('desc').innerHTML = PV && PV.mode === 'army'
    ? `<h3>自軍：${A.name}<small>${A.era}</small></h3><p>${A.desc}</p><p class="stat">被ダメージ ×${A.def}　移動 ×${A.spd}</p>`
    : `<h3>${A.name}<small>${A.era}</small></h3><p>${A.desc}</p><p class="stat">被ダメージ ×${A.def}　移動 ×${A.spd}</p><h3>${W.name}</h3><p>${W.desc}</p><p class="stat">威力 ${W.dmg}　間合い ${W.range}m　振り ${W.cd}秒　最大 ${W.maxHits}人${W.shield ? '　盾あり' : ''}${W.twin ? '　二刀流' : ''}${W.back ? `　背後から ×${W.back}` : ''}${W.bleed ? `　出血 ${Math.round(W.bleed * 100)}%` : ''}${W.spd ? `　足の速さ ×${W.spd}` : ''}</p>`;
}
function renderComp() {
  const mul = menuMul(true); let tot = 0;
  $('compList').innerHTML = LO.comp.map((q, i) => { const T = q && TYPES[q.t], n = T ? Math.max(4, Math.round(T.n * mul)) : 0; tot += n;
    return `<div class="crow"><b>${(i + 1) % 10}</b><select data-i="${i}"><option value="">― なし ―</option>${COMP_TYPES.map(k => `<option value="${k}" ${q && q.t === k ? 'selected' : ''}>${TYPES[k].name}</option>`).join('')}</select>
      <label><input type="checkbox" data-e="${i}" ${q && q.esc ? 'checked' : ''} ${T ? '' : 'disabled'}> 護衛</label><span class="cn">${T ? n + '人' : ''}</span></div>`; }).join('');
  const esc = LO.comp.filter(q => q && TYPES[q.t] && q.esc).length;
  $('compInfo').textContent = `合計 ${tot}人（いまの「軍の規模」と「軍の数」での人数）　護衛 ${esc}部隊`;
  $('typeHelp').innerHTML = COMP_TYPES.map(k => `<b style="color:#d8c8a0">${TYPES[k].name}</b>（${TYPES[k].n}人隊）${TYPES[k].d}`).join('<br>');
  $('compSaves').innerHTML = LO.compSaves.map((P, k) => { const ok = validComp(P.comp);
    return `<div class="cs"><input data-csn="${k}" maxlength="8" value="${(P.name || '').replace(/"/g, '')}"><span class="csl">${ok ? P.comp.map((q, i) => q && TYPES[q.t] ? `<i>${(i + 1) % 10}</i>${TYPES[q.t].label}${q.esc ? '<sup>護</sup>' : ''}` : '').join(' ') : '<em>まだ空</em>'}</span>
      <button class="btn" data-cl="${k}" ${ok ? '' : 'disabled'}>呼び出す</button><button class="btn" data-cs="${k}">今の編成を保存</button></div>`; }).join('');
  $('loSummary').textContent = `自分：${ARMORS[LO.self].name}・${WEAPONS[LO.wpn].name}　自軍：${ARMORS[LO.army].name}　編成：${LO.comp.filter(q => q && TYPES[q.t]).map(q => TYPES[q.t].label).join('')}`;
}
const SIZE_SEL = () => +(document.querySelector('#sizes .on')?.dataset.size || 2), NT_SEL = () => +(document.querySelector('#teams .on')?.dataset.nt || 2);
const SELV = (id, k, d) => +(document.querySelector(`#${id} .on`)?.dataset[k] || d), COOP_SEL = () => document.querySelector('#kinds .on')?.dataset.k === 'coop';
// メニューで選んでいる設定での1軍の人数の倍率（mine=自分の軍、false=敵の軍）
function menuMul(mine) {
  if (!COOP_SEL()) { const m = SIZE_SEL() * (NT_SEL() <= 2 ? 1 : 2.3 / NT_SEL()); return m * capMul(m * NT_SEL()); }
  const A = SELV('allies', 'n', 1), tot = SIZE_SEL() * (A <= 1 ? 1 : 1.3), k = capMul(tot * (1 + SELV('odds', 'x', 1))); return (mine ? tot / A : tot * SELV('odds', 'x', 1) / SELV('foes', 'n', 1)) * k;
}
// 軍の数と戦場の組み合わせ（山岳は2軍だけ、オンラインは人数以上）
function syncTeamOpts() {
  const map = document.querySelector('#maps .on')?.dataset.map || 'hill', max = MAPS[map].max, min = NET.tr && document.querySelector('#modes .on')?.dataset.mode === 'online' ? Math.max(2, NET.lobbyN || 2) : 2;
  let cur = NT_SEL(); $('teams').querySelectorAll('.opt').forEach(o => o.classList.toggle('dis', +o.dataset.nt > max || +o.dataset.nt < min));
  if (cur > max || cur < min) { cur = clamp(cur, min, max); $('teams').querySelectorAll('.opt').forEach(o => o.classList.toggle('on', +o.dataset.nt === cur)); }
  const coop = COOP_SEL(); $('coopBox').style.display = coop ? 'block' : 'none'; $('teams').style.display = $('teamsLbl').style.display = coop ? 'none' : '';
  if (coop) { // 味方は人数以上、味方＋敵は戦場の上限まで
    const setRow = (id, lo, hi) => { let v = SELV(id, 'n', 1); const opts = $(id).querySelectorAll('.opt'); opts.forEach(o => o.classList.toggle('dis', +o.dataset.n < lo || +o.dataset.n > hi));
      if (v < lo || v > hi) { v = clamp(v, lo, Math.max(lo, hi)); opts.forEach(o => o.classList.toggle('on', +o.dataset.n === v)); } return v; };
    const online = NET.tr && document.querySelector('#modes .on')?.dataset.mode === 'online', a = setRow('allies', online ? Math.min(4, NET.lobbyN || 1) : 1, Math.min(4, max - 1));
    setRow('foes', 1, max - a); }
  $('mapDesc').textContent = MAPS[map].d + (max < 5 ? `（${max}軍まで）` : '');
  const per = m => Math.round(LO.comp.reduce((t, q) => t + (q && TYPES[q.t] ? Math.max(4, Math.round(TYPES[q.t].n * m)) : 0), 0));
  councilSync();
  $('sizeNote').textContent = coop ? `味方 約${per(menuMul(true))}人 × ${SELV('allies', 'n', 1)}軍　対　敵 約${per(menuMul(false))}人 × ${SELV('foes', 'n', 1)}軍` : `1軍 約${per(menuMul(true))}人 × ${cur}軍`;
}
// ===== 作戦会議の天幕（ロビーの背景） =====
let COUNCIL = null;
function councilSync() {
  if (!COUNCIL || running) return;
  const map = document.querySelector('#maps .on')?.dataset.map || 'hill'; COUNCIL.setMap(map);
  // 台の上のコマ：各軍の本陣の位置（戦場の座標）
  const coop = COOP_SEL(), list = [];
  if (map === 'mountain') { list.push({ x: valleyX(160), z: 160, team: 0 }, { x: valleyX(-160), z: -160, team: 1 }); }
  else if (coop) { const A = SELV('allies', 'n', 1), F = SELV('foes', 'n', 1), n = A + F;
    for (let t = 0; t < n; t++) { const mine = t < A, k = mine ? A : F, i = mine ? t : t - A, w = k === 1 ? 125 : (250 - 14 * (k - 1)) / k / 2, off = (i - (k - 1) / 2) * (2 * w + 14) * (mine ? 1 : -1), a = mine ? 0 : Math.PI;
      list.push({ x: Math.sin(a) * 185 + Math.cos(a) * off, z: Math.cos(a) * 185 - Math.sin(a) * off, team: t }); } }
  else { const n = NT_SEL(), R0 = n <= 2 ? 185 : 172; for (let t = 0; t < n; t++) { const a = t * Math.PI * 2 / n; list.push({ x: Math.sin(a) * R0, z: Math.cos(a) * R0, team: t }); } }
  COUNCIL.setTeams(list);
  COUNCIL.setLoadout(LO);
  // 将軍たち：ソロはあなただけ、オンラインは部屋の全員（入ってきた順に入口から）
  const online = NET.tr && document.querySelector('#modes .on')?.dataset.mode === 'online';
  if (online) { const ids = lobbyIds().slice(0, MAX_P); COUNCIL.setPlayers(ids.map((id, i) => ({ key: id, team: i, me: id === NET.myId, lo: id === NET.myId ? LO : ((NET.peers.get(id) || {}).p?.lo || LO_DEF) }))); }
  else COUNCIL.setPlayers([{ key: 'me', team: 0, me: true, lo: LO }]);
}
function councilFocus(mode) { if (COUNCIL) COUNCIL.focus(mode); }
// タブ：札をめくり直し、天幕のカメラをその場面へ（戦場＝台を真上から、武具＝あなたの将 など）
const TAB_VIEW = { map: 'mapTop', rules: 'table', army: 'pieces', preset: 'table', armory: 'general', help: 'table' };
function showTab(p) {
  const st = $('start'); if (!st) return; $('tabs').querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x.dataset.p === p));
  st.classList.add('flip'); st.dataset.tab = p; void st.offsetWidth; st.classList.remove('flip');
  if (p === 'preset') PSE.open(); if (p === 'armory') renderArmory();
  councilFocus(TAB_VIEW[p] || 'table'); councilFrame(); renderComp(); syncTeamOpts();
}
// 札が左にあるときは、天幕の絵を右へずらして札に隠れないように
function councilFrame() { if (!COUNCIL) return; const st = $('start'), b = st.querySelector('.box'), center = st.dataset.tab === 'preset' || st.dataset.tab === 'help';
  COUNCIL.setFrame(center ? 0 : parseFloat(getComputedStyle(b).width) + 26, 0); }
function initCouncil() {
  if (COUNCIL) return;
  try { COUNCIL = createCouncil($('council'), { statsEl: $('wpnStats'), mapImage: makeMapImage, onPickWeapon: id => { LO.wpn = id; saveLO(); renderArmory(); councilSync(); councilFocus('rack'); } }); }
  catch (e) { console.warn('council', e); COUNCIL = null; return; }
  councilFrame(); councilSync(); COUNCIL.start();
  // 始まり：暗転から明けて、入口の外から天幕の中へ入っていく。そのあと旗・札・出陣が出てくる
  requestAnimationFrame(() => { const f = $('fadeIn'); if (f) f.style.opacity = 0; });
  setTimeout(() => $('start').classList.add('ready'), TEST ? 0 : 2300);
  addEventListener('resize', councilFrame);
}
function setupMenu() {
  $('maps').innerHTML = Object.entries(MAPS).map(([k, m], i) => `<div class="opt ${i === 0 ? 'on' : ''}" data-map="${k}">${m.name}</div>`).join('');
  $('qual').querySelectorAll('.opt').forEach(o => o.classList.toggle('on', o.dataset.q === (LO.q || 'auto')));
  { const show = () => { const v = LO.vol ?? 80; document.querySelectorAll('.vol').forEach(el => { if (+el.value !== v) el.value = v; }); document.querySelectorAll('.volv').forEach(el => el.textContent = v === 0 ? '消音' : v); }; // 音量：メニューと一時停止中の両方のつまみ
    SFX.setVol((LO.vol ?? 80) / 100); show();
    document.querySelectorAll('.vol').forEach(el => { el.addEventListener('input', () => { LO.vol = +el.value; SFX.setVol(LO.vol / 100); show(); }); el.addEventListener('change', saveLO); el.addEventListener('click', e => e.stopPropagation()); }); }
  $('qual').addEventListener('click', e => { const o = e.target.closest('.opt'); if (!o) return; LO.q = o.dataset.q; saveLO(); $('qual').querySelectorAll('.opt').forEach(x => x.classList.toggle('on', x === o)); });
  for (const g of ['maps', 'sizes', 'teams', 'kinds', 'allies', 'foes', 'odds', 'rules', 'roles', 'diffs']) $(g).addEventListener('click', e => { const o = e.target.closest('.opt'); if (!o || o.classList.contains('dis')) return; $(g).querySelectorAll('.opt').forEach(x => x.classList.remove('on')); o.classList.add('on'); syncTeamOpts(); renderComp(); });
  $('modes').addEventListener('click', e => { const o = e.target.closest('.opt'); if (o) setMode(o.dataset.mode); });
  $('tabs').addEventListener('click', e => { const o = e.target.closest('.tab'); if (o) showTab(o.dataset.p); });
  // 武具：選ぶ欄にカーソルを合わせると、天幕の中のその場所が映る（鎧＝あなたの将、武器＝武器置き、自軍の兵＝入口の衛兵）
  for (const [id, m] of [['selfList', 'general'], ['wpnList', 'rack'], ['armyList', 'guards'], ['foeList', 'table']]) $(id).addEventListener('mouseenter', () => councilFocus(m));
  $('pageArmy').addEventListener('change', e => { const i = e.target.dataset.i, j = e.target.dataset.e;
    if (i !== undefined) LO.comp[+i] = e.target.value ? { t: e.target.value, esc: LO.comp[+i]?.esc ? 1 : 0 } : null;
    if (j !== undefined && LO.comp[+j]) LO.comp[+j].esc = e.target.checked ? 1 : 0;
    if (!validComp(LO.comp)) LO.comp[0] = { t: 'inf' }; saveLO(); renderComp(); syncTeamOpts(); });
  $('pageArmy').addEventListener('input', e => { const k = e.target.dataset.csn; if (k !== undefined) { LO.compSaves[+k].name = e.target.value.slice(0, 8) || `編成${+k + 1}`; saveLO(); } });
  $('pageArmy').addEventListener('click', e => { const b = e.target.closest('[data-cs],[data-cl]'); if (b) { const k = +(b.dataset.cs ?? b.dataset.cl);
    if (b.dataset.cs !== undefined) { const P = LO.compSaves[k]; if (validComp(P.comp) && !confirm(`「${P.name}」を今の編成で上書きする？`)) return; P.comp = LO.comp.map(q => q ? { ...q } : null); }
    else if (validComp(LO.compSaves[k].comp)) LO.comp = LO.compSaves[k].comp.map(q => q ? { ...q } : null);
    saveLO(); renderComp(); syncTeamOpts(); return; } });
  $('pageArmy').addEventListener('click', e => { const p = e.target.closest('[data-preset]'); if (e.target.closest('#compReset') || p) { LO.comp = (p ? CPU_COMPS[+p.dataset.preset] : DEFAULT_COMP).map(q => ({ ...q })); saveLO(); renderComp(); syncTeamOpts(); } });
  $('pageArmory').addEventListener('click', e => { const c = e.target.closest('.card'); if (c) { LO[c.dataset.k] = c.dataset.id; saveLO(); councilFocus({ self: 'general', wpn: 'rack', army: 'guards', foe: 'table' }[c.dataset.k]); councilSync();
      if (PV) { if (c.dataset.k === 'army' || c.dataset.k === 'foe') PV.mode = 'army'; else PV.mode = 'hero'; $('pvMode').querySelectorAll('.opt').forEach(x => x.classList.toggle('on', x.dataset.m === PV.mode)); rebuildPreview(); } renderArmory(); }
    const m = e.target.closest('#pvMode .opt'); if (m && PV) { PV.mode = m.dataset.m; $('pvMode').querySelectorAll('.opt').forEach(x => x.classList.toggle('on', x === m)); rebuildPreview(); renderArmory(); }
    if (e.target.closest('#pvHorse') && PV) { PV.mounted = !PV.mounted; $('pvHorse').classList.toggle('on', PV.mounted); PV.mode = 'hero'; rebuildPreview(); renderArmory(); } });
  $('go').onclick = onGo; $('join').onclick = joinRoom;
  $('room').addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom(); });
  $('again').onclick = () => { if (NET.mode === 'solo') location.reload(); else location.href = location.pathname + '?room=' + NET.room + (params.get('net') ? '&net=' + params.get('net') : ''); };
  addEventListener('beforeunload', () => { try { NET.tr && NET.tr.pub('p/' + NET.myId, ''); } catch (e) {} });
  renderComp(); initCouncil(); syncTeamOpts();
}
// =====================================================================
// 陣形プリセットの編集（ロビー）：布陣の地図と同じく上から見て、部隊をドラッグで並べる
// =====================================================================
const PSE = {
  k: 0, sel: new Set(), sc: 2.2, cx: 0, cz: 35, drag: null, box: null, inited: false,
  list() { const mul = menuMul(true); return LO.comp.map((q, i) => q && TYPES[q.t] ? { num: (i + 1) % 10, type: q.t, n: Math.max(4, Math.round(TYPES[q.t].n * mul)), esc: !!q.esc } : null).filter(Boolean); },
  items() { const L = this.list(), lay = presetLayout(this.k, L); return L.map((q, i) => ({ ...q, ...lay[i] })); },
  save() { saveLO(); },
  put(it) { LO.presets[this.k].sq[it.num] = [+it.px.toFixed(1), +it.pz.toFixed(1), +it.pf.toFixed(3), FORM_IDS.indexOf(it.form)]; },
  open() {
    const c = $('pcv'); if (!this.inited) { this.inited = true; this.bind(c); }
    $('psSlots').innerHTML = LO.presets.map((P, k) => `<div class="opt ${k === this.k ? 'on' : ''}" data-k="${k}">Q＋${PS_KEYS[k]}<input data-name="${k}" maxlength="8" value="${P.name.replace(/"/g, '')}"></div>`).join('');
    $('psTools').innerHTML = '選んだ部隊の陣形：' + FORM_IDS.map((f, i) => `<button data-f="${f}">${FORMS[f].name}</button>`).join('')
      + ' ｜ 向き：<button data-a="l15">左回り15°</button><button data-a="r15">右回り15°</button><button data-a="gl">並びごと左回り</button><button data-a="gr">並びごと右回り</button><button data-a="front">前に向ける</button> ｜ <button data-a="all">全部選ぶ</button><button data-a="mirror">左右反転</button><button data-a="reset">自動配置に戻す</button>';
    this.side(); this.draw();
  },
  side() { $('psSide').innerHTML = this.items().map(it => `<div class="${this.sel.has(it.num) ? 'on' : ''}" data-n="${it.num}"><b>${it.num}</b> ${TYPES[it.type].name} ${it.n}人 ${it.esc ? '（護衛）' : FORMS[it.form].name}</div>`).join(''); },
  w2s(px, pz) { const c = $('pcv'); return [c.width / 2 + (px - this.cx) * this.sc, c.height / 2 - (pz - this.cz) * this.sc]; },
  s2w(u, v) { const c = $('pcv'); return [(u - c.width / 2) / this.sc + this.cx, -(v - c.height / 2) / this.sc + this.cz]; },
  corners(it) { const D = formDims(it.form, it.type, it.n, TYPES[it.type].sp), dx = -Math.sin(it.pf), dz = Math.cos(it.pf), rx = dz, rz = -dx; // 前=(dx,dz) 右=(rx,rz)
    return [[-D.w / 2, 0], [D.w / 2, 0], [D.w / 2, -D.d], [-D.w / 2, -D.d]].map(([l, f]) => [it.px + rx * l + dx * f, it.pz + rz * l + dz * f]); },
  gen() { const P = LO.presets[this.k]; return P.gen || [0, 0]; },
  // 選んだ部隊の向きの矢印の先（ここをドラッグすると向きが変わる）
  tip(it) { const L = 10 / this.sc + Math.max(6, formDims(it.form, it.type, it.n, TYPES[it.type].sp).d * 0.3); return [it.px - Math.sin(it.pf) * L, it.pz + Math.cos(it.pf) * L]; },
  rot(deg, group) { const its = this.items().filter(it => this.sel.has(it.num) && !it.esc); if (!its.length) return; const a = deg * Math.PI / 180;
    let cx = 0, cz = 0; for (const it of its) { cx += it.px; cz += it.pz; } cx /= its.length; cz /= its.length;
    for (const it of its) { it.pf += a; if (group) { const dx = it.px - cx, dz = it.pz - cz; it.px = cx + dx * Math.cos(a) - dz * Math.sin(a); it.pz = cz + dx * Math.sin(a) + dz * Math.cos(a); } this.put(it); } this.save(); this.side(); this.draw(); },
  hit(px, pz) { const its = this.items().filter(it => !it.esc); for (const it of its.reverse()) { const C = this.corners(it); let inside = false;
      for (let i = 0, j = 3; i < 4; j = i++) { const [xi, zi] = C[i], [xj, zj] = C[j]; if ((zi > pz) !== (zj > pz) && px < (xj - xi) * (pz - zi) / (zj - zi) + xi) inside = !inside; }
      if (inside || Math.hypot(it.px - px, it.pz - pz) < 5) return it; } return null; },
  draw() {
    const c = $('pcv'), r = c.getBoundingClientRect(); if (!r.width) return; if (c.width !== Math.round(r.width) || c.height !== Math.round(r.height)) { c.width = Math.round(r.width); c.height = Math.round(r.height); }
    const x = c.getContext('2d'), W = c.width, Hh = c.height; const g = x.createLinearGradient(0, 0, 0, Hh); g.addColorStop(0, '#5f6e45'); g.addColorStop(1, '#4a5a36'); x.fillStyle = g; x.fillRect(0, 0, W, Hh);
    x.strokeStyle = 'rgba(255,255,255,.07)'; x.lineWidth = 1; // 10m ごとの目安線
    const [w0, z1] = this.s2w(0, 0), [w1, z0] = this.s2w(W, Hh);
    for (let gx = Math.ceil(w0 / 10) * 10; gx <= w1; gx += 10) { const [u] = this.w2s(gx, 0); x.beginPath(); x.moveTo(u, 0); x.lineTo(u, Hh); x.stroke(); }
    for (let gz = Math.ceil(z0 / 10) * 10; gz <= z1; gz += 10) { const [, v] = this.w2s(0, gz); x.beginPath(); x.moveTo(0, v); x.lineTo(W, v); x.stroke(); }
    { const [u, v] = this.w2s(0, 0); x.strokeStyle = 'rgba(255,224,128,.35)'; x.setLineDash([6, 4]); x.strokeRect(u - 125 * this.sc, v - 78 * this.sc, 250 * this.sc, 80 * this.sc); x.setLineDash([]); } // 布陣できる広さの目安
    x.fillStyle = 'rgba(255,255,255,.55)'; x.font = 'bold 13px sans-serif'; x.textAlign = 'center'; x.fillText('▲ 敵の方向', W / 2, 18);
    x.font = 'bold 12px sans-serif'; x.textBaseline = 'middle';
    for (const it of this.items()) { if (it.esc) continue; const C = this.corners(it).map(([a, b]) => this.w2s(a, b)), sel = this.sel.has(it.num);
      x.beginPath(); C.forEach(([u, v], i) => i ? x.lineTo(u, v) : x.moveTo(u, v)); x.closePath(); x.fillStyle = sel ? 'rgba(240,192,48,.55)' : 'rgba(40,70,150,.55)'; x.fill(); x.strokeStyle = sel ? '#ffe080' : '#9cb4ff'; x.lineWidth = sel ? 2 : 1; x.stroke();
      const [u, v] = this.w2s(it.px, it.pz), [fu, fv] = this.w2s(it.px - Math.sin(it.pf) * 8, it.pz + Math.cos(it.pf) * 8); x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(u, v); x.lineTo(fu, fv); x.stroke();
      const lab = `${it.num}${TYPES[it.type].label}`, [lu, lv] = C.reduce((a, b) => [a[0] + b[0] / 4, a[1] + b[1] / 4], [0, 0]); x.fillStyle = sel ? '#f0c030' : TEAM_BG[0]; x.fillRect(lu - 15, lv - 8, 30, 15); x.fillStyle = '#fff'; x.fillText(lab, lu, lv); }
    for (const it of this.items()) if (!it.esc) { const [u, v] = this.w2s(it.px, it.pz), [tu, tv] = this.w2s(...this.tip(it)), sel = this.sel.has(it.num); // 向きのつまみ（全部隊。ドラッグで回す）
      x.strokeStyle = sel ? '#ffe080' : 'rgba(255,224,128,.7)'; x.lineWidth = 2; x.beginPath(); x.moveTo(u, v); x.lineTo(tu, tv); x.stroke();
      x.fillStyle = sel ? '#ffd030' : '#e8c060'; x.beginPath(); x.arc(tu, tv, sel ? 8 : 6, 0, 7); x.fill(); x.strokeStyle = '#000'; x.lineWidth = 1.5; x.stroke(); }
    { const [gx, gz] = this.gen(), [u, v] = this.w2s(gx, gz), on = this.drag && this.drag.gen; x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.arc(u, v, 16, 0, 7); x.fill(); x.strokeStyle = on ? '#ffe080' : 'rgba(255,255,255,.8)'; x.lineWidth = 2; x.stroke();
      x.fillStyle = on ? '#ffe080' : '#fff'; x.strokeStyle = '#000'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(u, v - 11); x.lineTo(u - 9, v + 7); x.lineTo(u + 9, v + 7); x.closePath(); x.fill(); x.stroke(); x.fillStyle = '#fff'; x.fillText('将（ドラッグで移動）', u, v + 26);
      const esc = this.items().filter(it => it.esc); if (esc.length) { x.fillStyle = 'rgba(255,255,255,.7)'; x.fillText(`護衛：${esc.map(e => e.num + TYPES[e.type].label).join(' ')}`, u, v + 41); } }
    if (this.box) { const [a, b] = this.w2s(this.box[0], this.box[1]), [cc, d] = this.w2s(this.box[2], this.box[3]); x.strokeStyle = '#ffe080'; x.setLineDash([4, 3]); x.strokeRect(Math.min(a, cc), Math.min(b, d), Math.abs(cc - a), Math.abs(d - b)); x.setLineDash([]); }
    x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.fillStyle = 'rgba(255,255,255,.6)'; x.font = '11px sans-serif'; x.fillText(`線の間隔 10m ／ 点線の枠＝布陣できる広さの目安（2軍のとき）`, 8, Hh - 8);
  },
  pt(e) { const c = $('pcv'), r = c.getBoundingClientRect(); return this.s2w((e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height); },
  bind(c) {
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('mousedown', e => { const [px, pz] = this.pt(e);
      if (e.button === 2) { const its = this.items().filter(it => this.sel.has(it.num) && !it.esc); for (const it of its) { const dx = px - it.px, dz = pz - it.pz; if (Math.hypot(dx, dz) > 1) { it.pf = Math.atan2(-dx, dz); this.put(it); } } this.save(); this.draw(); return; }
      { const [gx, gz] = this.gen(); if (Math.hypot(gx - px, gz - pz) < 16 / this.sc) { this.drag = { gen: true, px, pz, g0: [gx, gz] }; this.draw(); return; } } // 将をつかむ
      for (const it of this.items()) if (!it.esc) { const [tx, tz] = this.tip(it); if (Math.hypot(tx - px, tz - pz) < 11 / this.sc) { // 向きのつまみ
        if (!this.sel.has(it.num)) { if (!e.shiftKey) this.sel.clear(); this.sel.add(it.num); }
        this.drag = { rot: true, start: new Map(this.items().filter(o => this.sel.has(o.num) && !o.esc).map(o => [o.num, o.pf])), num: it.num, a0: it.pf }; this.side(); this.draw(); return; } }
      const h = this.hit(px, pz);
      if (h) { if (e.shiftKey) { this.sel.has(h.num) ? this.sel.delete(h.num) : this.sel.add(h.num); } else if (!this.sel.has(h.num)) { this.sel.clear(); this.sel.add(h.num); }
        this.drag = { px, pz, start: new Map(this.items().filter(it => this.sel.has(it.num)).map(it => [it.num, [it.px, it.pz]])) }; }
      else { if (!e.shiftKey) this.sel.clear(); this.box = [px, pz, px, pz]; }
      this.side(); this.draw(); });
    c.addEventListener('mousemove', e => { if (this.drag || this.box) return; const [px, pz] = this.pt(e), [gx, gz] = this.gen();
      const onKnob = this.items().some(it => !it.esc && Math.hypot(this.tip(it)[0] - px, this.tip(it)[1] - pz) < 11 / this.sc);
      c.style.cursor = Math.hypot(gx - px, gz - pz) < 16 / this.sc ? 'move' : onKnob ? 'grab' : this.hit(px, pz) ? 'pointer' : 'crosshair'; });
    addEventListener('mousemove', e => { if (!this.drag && !this.box) return; const [px, pz] = this.pt(e);
      if (this.drag && this.drag.gen) { LO.presets[this.k].gen = [+clamp(this.drag.g0[0] + px - this.drag.px, -200, 200).toFixed(1), +clamp(this.drag.g0[1] + pz - this.drag.pz, -80, 200).toFixed(1)]; }
      else if (this.drag && this.drag.rot) { const its = this.items(), me = its.find(o => o.num === this.drag.num), d = Math.atan2(-(px - me.px), pz - me.pz) - this.drag.a0; // つまんだ部隊が向いた分だけ、選んだ部隊をみんな回す
        for (const it of its) { const a = this.drag.start.get(it.num); if (a === undefined) continue; it.pf = a + d; this.put(it); } }
      else if (this.drag) { const its = this.items(); for (const it of its) { const st = this.drag.start.get(it.num); if (!st) continue; it.px = clamp(st[0] + px - this.drag.px, -200, 200); it.pz = clamp(st[1] + pz - this.drag.pz, -80, 200); this.put(it); } }
      else { this.box[2] = px; this.box[3] = pz; } this.draw(); });
    addEventListener('mouseup', () => { if (this.box) { const [a, b, cc, d] = this.box; for (const it of this.items()) if (!it.esc && it.px >= Math.min(a, cc) && it.px <= Math.max(a, cc) && it.pz >= Math.min(b, d) && it.pz <= Math.max(b, d)) this.sel.add(it.num); this.box = null; this.side(); this.draw(); }
      if (this.drag) { this.drag = null; this.save(); } });
    c.addEventListener('wheel', e => { e.preventDefault(); const [px, pz] = this.pt(e); this.sc = clamp(this.sc * (e.deltaY > 0 ? 0.88 : 1.14), 0.8, 8); const [qx, qz] = this.pt(e); this.cx += px - qx; this.cz += pz - qz; this.draw(); }, { passive: false });
    $('psSlots').addEventListener('click', e => { if (e.target.closest('input')) return; const o = e.target.closest('[data-k]'); if (o) { this.k = +o.dataset.k; this.sel.clear(); this.open(); } });
    $('psSlots').addEventListener('input', e => { const k = e.target.dataset.name; if (k !== undefined) { LO.presets[+k].name = e.target.value.slice(0, 8) || `陣形${PS_KEYS[+k]}`; this.save(); } });
    $('psSide').addEventListener('click', e => { const o = e.target.closest('[data-n]'); if (!o) return; const n = +o.dataset.n; if (e.shiftKey) { this.sel.has(n) ? this.sel.delete(n) : this.sel.add(n); } else { this.sel.clear(); this.sel.add(n); } this.side(); this.draw(); });
    $('psTools').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const its = this.items();
      if (b.dataset.f) for (const it of its) if (this.sel.has(it.num) && !it.esc) { it.form = b.dataset.f; this.put(it); }
      const a = b.dataset.a;
      if (a === 'all') { this.sel = new Set(its.filter(it => !it.esc).map(it => it.num)); }
      if (a === 'front') for (const it of its) if (this.sel.has(it.num)) { it.pf = 0; this.put(it); }
      if (a === 'mirror') { for (const it of its) if (!it.esc) { it.px = -it.px; it.pf = -it.pf; this.put(it); } const g = this.gen(); LO.presets[this.k].gen = [-g[0], g[1]]; }
      if (a === 'reset') { LO.presets[this.k].sq = {}; LO.presets[this.k].gen = [0, 0]; }
      if (a === 'l15' || a === 'r15' || a === 'gl' || a === 'gr') { this.rot(a === 'l15' || a === 'gl' ? 15 : -15, a[0] === 'g'); return; }
      this.save(); this.side(); this.draw(); });
    addEventListener('resize', () => { if ($('pagePreset').style.display !== 'none') this.draw(); });
  },
};
function onGo() {
  const map = document.querySelector('#maps .on').dataset.map, size = SIZE_SEL(), coop = COOP_SEL(), allies = SELV('allies', 'n', 1), odds = SELV('odds', 'x', 1);
  const nt = coop ? allies + SELV('foes', 'n', 1) : NT_SEL(), cc = { ...(coop ? { coop: 1, allies, odds } : {}), rule: document.querySelector('#rules .on')?.dataset.r || 'gen', cmd: SELV('roles', 'c', 0), diff: document.querySelector('#diffs .on')?.dataset.d || 'normal' };
  const mode = document.querySelector('#modes .on').dataset.mode;
  if (mode === 'solo') return startGame({ map, size, nt, mode: 'solo', ...cc });
  if (!NET.isHost) return;
  const players = lobbyIds().slice(0, MAX_P), n = Math.max(nt, players.length);
  if (coop && players.length > allies) { status('協力戦：味方の軍の数を人数以上にしてね'); return; }
  const los = []; for (let t = 0; t < n; t++) los.push(t === 0 ? LO : t < players.length ? ((NET.peers.get(players[t]) || {}).p?.lo || LO_DEF) : cpuLoadout());
  const broker = pickBroker([NET.tr.rtts(), ...players.slice(1).map(id => (NET.peers.get(id) || {}).p?.rtt)]);
  const go = { map, size, nt: n, t: Date.now(), players, los, broker, ...cc };
  NET.pres = { go, lo: LO }; NET.tr.pub('p/' + NET.myId, JSON.stringify(NET.pres));
  setTimeout(() => { NET.tr.pub('p/' + NET.myId, JSON.stringify(NET.pres)); if (broker) { NET.tr.use(broker); NET.via = broker; } }, 1200);
  startGame({ ...go, mode: 'host' });
}
function setMode(m) {
  $('modes').querySelectorAll('.opt').forEach(x => x.classList.toggle('on', x.dataset.mode === m));
  $('onlineBox').style.display = m === 'online' ? 'block' : 'none';
  const go = $('go');
  if (m === 'solo') { go.disabled = false; go.textContent = '出陣'; $('cfgnote').textContent = ''; }
  else { if (NET.tr) updateLobby(); else { go.disabled = true; go.textContent = 'まず部屋に入ってね'; } }
  syncTeamOpts();
}
setupMenu();
if (TEST && params.get('kind')) document.querySelector(`#kinds [data-k=${params.get('kind')}]`)?.click();
if (params.get('room')) { setMode('online'); $('room').value = params.get('room'); joinRoom(); }
else if (TEST && params.get('map')) { if (params.get('lo')) Object.assign(LO, JSON.parse(params.get('lo'))); startGame({ map: params.get('map'), size: +(params.get('size') || 2), nt: +(params.get('nt') || 2), mode: 'solo', rule: params.get('rule') || 'gen', diff: params.get('diff') || 'normal', cmd: +(params.get('cmd') || 0), tod: params.get('night') ? 150 : +(params.get('tod') || 0), coop: params.has('coop'), allies: +params.get('coop') || 1, odds: +(params.get('odds') || 1) }); }
else if (TEST && params.get('armory')) showTab('armory');
else if (TEST && params.get('tab')) showTab(params.get('tab'));
window.WARLORD = { PSE, get PV() { return PV; }, get COUNCIL() { return COUNCIL; }, renderArmory, rebuildPreview, pvFrame, LO };
