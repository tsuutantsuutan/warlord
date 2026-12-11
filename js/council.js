// 作戦会議の天幕（ロビーの背景）：大きな台に戦場の地図、将軍たちが囲む。入口から入ってくる、武器置き、入口の衛兵
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildBody, buildWeapon, buildShield, armorMaterial, WEAPONS, WEAPON_IDS, ARMORS } from './models.js';
import { Rig, WEAPON_SWING, advanceWalk } from './rig.js';

const TEAM_CSS = ['#5a8cff', '#ff5a44', '#4cc35a', '#f0c030', '#b46ae6'], TEAM_NAME = ['青', '赤', '緑', '金', '紫'];
const TABLE = 1.0, MAPW = 2.7; // 台の高さ・地図の一辺（m）。地図は戦場 600m を MAPW に縮めたもの
// 台のまわりの立ち位置（0 があなた）。face は台の中心を向く
const SLOTS = [[0, 2.15], [-2.15, 0.15], [2.15, 0.15], [-1.0, -2.05], [1.0, -2.05]].map(([x, z]) => ({ x, z, face: Math.atan2(-x, -z) }));
const DOOR = { x: 0, z: -9.5 }, INSIDE = { x: 0, z: -5.2 };
// 台をよけて歩く道：まっすぐ行けなければ台の角の外側を回る
const TB = 2.0, CORN = [[-2.6, -2.6], [2.6, -2.6], [2.6, 2.6], [-2.6, 2.6]].map(([x, z]) => ({ x, z }));
const clear = (a, b) => { for (let i = 1; i < 24; i++) { const t = i / 24, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t; if (Math.abs(x) < TB && Math.abs(z) < TB) return false; } return true; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function route(a, b) {
  if (clear(a, b)) return [b];
  let best = null, bl = 1e9;
  for (const c of CORN) if (clear(a, c) && clear(c, b)) { const l = dist(a, c) + dist(c, b); if (l < bl) { bl = l; best = [c, b]; } }
  for (const c of CORN) for (const d of CORN) if (c !== d && clear(a, c) && clear(c, d) && clear(d, b)) { const l = dist(a, c) + dist(c, d) + dist(d, b); if (l < bl) { bl = l; best = [c, d, b]; } }
  return best || [b];
}
const RACK = { x: 4.55, z0: -2.2, z1: 1.2 }; // 武器置き（右の壁ぎわ、台の方を向く）
// カメラの位置と注視点
const VIEWS = {
  intro: { p: [0, 1.75, -15.5], t: [0, 1.55, -4] }, // 入口の外から
  mapTop: { p: [0, 4.55, 1.9], t: [0, 0.9, -0.15], fov: 44 }, // 台をほぼ真上から（地図を大きく）
  pieces: { p: [-2.2, 3.4, 3.2], t: [0.2, 0.9, -0.3], fov: 44 },
  table: { p: [0, 4.35, 5.8], t: [0, 0.6, -0.7], fov: 46 },
  general: { p: [0.85, 1.75, 5.2], t: [0, 1.2, 2.15] },
  rack: { p: [1.7, 2.0, 3.2], t: [4.5, 1.3, -0.7] },
  guards: { p: [0.6, 1.9, -1.4], t: [0, 1.2, -6.4] },
};

export function createCouncil(canvas, api) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true });
  r.setPixelRatio(Math.min(devicePixelRatio, 1.75)); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.95;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const sc = new THREE.Scene(); sc.background = new THREE.Color(0xbcd0e0); sc.fog = new THREE.Fog(0xbcd0e0, 14, 40);
  { const pm = new THREE.PMREMGenerator(r); sc.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; sc.environmentIntensity = 0.6; }
  const cam = new THREE.PerspectiveCamera(38, 1, 0.05, 80);
  const MAT = armorMaterial(); MAT.envMapIntensity = 0.5;
  const C = { r, sc, cam, mode: 'table', camP: new THREE.Vector3(...VIEWS.intro.p), camT: new THREE.Vector3(...VIEWS.intro.t), fl: 0, fr: 0, gens: new Map(), t: 0, run: false, panelW: 0, mapId: null, lo: null, me: null };

  // ---------- 天幕 ----------
  const stripe = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 64; const x = c.getContext('2d');
    for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? '#d6c7a3' : '#6a1d18'; x.fillRect(i * 32, 0, 32, 64); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(3, 1); return t; })();
  const cloth = new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.95, side: THREE.DoubleSide });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 3.8, 48, 1, true, Math.PI + 0.27, Math.PI * 2 - 0.54), cloth); wall.position.y = 1.9; wall.receiveShadow = true; sc.add(wall);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(7.3, 3.6, 48, 1, true), new THREE.MeshStandardMaterial({ color: 0xd8c9a8, roughness: 0.95, side: THREE.DoubleSide })); roof.position.y = 3.8 + 1.8; sc.add(roof);
  const wood = new THREE.MeshStandardMaterial({ color: 0x5b3b22, roughness: 0.75 }), woodD = new THREE.MeshStandardMaterial({ color: 0x3a2414, roughness: 0.8 });
    // 床：板張りに敷物
  const floor = new THREE.Mesh(new THREE.CircleGeometry(7, 48), new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.9 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sc.add(floor);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(3.4, 48), new THREE.MeshStandardMaterial({ color: 0x4e1a16, roughness: 0.95 })); rug.rotation.x = -Math.PI / 2; rug.position.y = 0.005; rug.receiveShadow = true; sc.add(rug);
  const rugB = new THREE.Mesh(new THREE.RingGeometry(3.15, 3.3, 48), new THREE.MeshStandardMaterial({ color: 0xc9a646, roughness: 0.8 })); rugB.rotation.x = -Math.PI / 2; rugB.position.y = 0.008; sc.add(rugB);
  // 外：入口の向こうの草地と光
  const out = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x6f8f4a, roughness: 1 })); out.rotation.x = -Math.PI / 2; out.position.y = -0.01; out.receiveShadow = true; sc.add(out);
  // 台
  const top = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.1, 3.3), wood); top.position.y = TABLE - 0.05; top.castShadow = top.receiveShadow = true; sc.add(top);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(3.42, 0.06, 3.42), woodD); rim.position.y = TABLE - 0.12; sc.add(rim);
  for (const [x, z] of [[-1.45, -1.45], [1.45, -1.45], [-1.45, 1.45], [1.45, 1.45]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.16, TABLE - 0.1, 0.16), woodD); l.position.set(x, (TABLE - 0.1) / 2, z); l.castShadow = true; sc.add(l); }
  const mapTex = new THREE.CanvasTexture(document.createElement('canvas')); mapTex.colorSpace = THREE.SRGBColorSpace;
  const mapMat = new THREE.MeshStandardMaterial({ map: mapTex, roughness: 0.85, color: 0xb8ae98 }); // 羊皮紙のように少し暗く
  const mapMesh = new THREE.Mesh(new THREE.PlaneGeometry(MAPW, MAPW), mapMat); mapMesh.rotation.x = -Math.PI / 2; mapMesh.position.y = TABLE + 0.002; mapMesh.receiveShadow = true; sc.add(mapMesh);
  const pieces = new THREE.Group(); sc.add(pieces);
  // 光：入口からの昼の光・天幕ごしの明るさ・台の上の吊りランプ・柱の灯り
  sc.add(new THREE.HemisphereLight(0xffe6c0, 0x3a2a1a, 0.55));
  const day = new THREE.DirectionalLight(0xfff1dc, 1.6); day.position.set(-3, 9, -14); day.target.position.set(0, 0, -2); sc.add(day, day.target);
  const lamp = new THREE.SpotLight(0xffc98a, 26, 9, 0.85, 0.5, 1.4); lamp.position.set(0, 4.3, 0.2); lamp.target.position.set(0, 0, 0.2); lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -0.0004; sc.add(lamp, lamp.target);
  const lampBody = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.32, 8), new THREE.MeshStandardMaterial({ color: 0x2b2118, emissive: 0xffa040, emissiveIntensity: 0.9 })); lampBody.position.set(0, 4.35, 0.2); sc.add(lampBody);
  for (const [x, z] of [[-4.6, 2.4], [-4.2, -3.6], [4.7, -2.6]]) { const pl = new THREE.PointLight(0xffa850, 7, 7, 1.6); pl.position.set(x, 2.3, z); sc.add(pl);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffc070 })); b.position.copy(pl.position); sc.add(b);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.3, 6), woodD); st.position.set(x, 1.15, z); sc.add(st); }
  const fill = new THREE.PointLight(0xffd8a8, 9, 9, 1.4); fill.position.set(0.6, 2.4, 4.6); sc.add(fill); // 手前のあなたの将を照らす

  // ---------- 武器置き ----------
  const rack = new THREE.Group(); sc.add(rack);
  for (const z of [RACK.z0 - 0.2, RACK.z1 + 0.2]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.0, 0.12), woodD); p.position.set(RACK.x + 0.1, 1.0, z); p.castShadow = true; rack.add(p); }
  for (const y of [0.12, 1.25]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, RACK.z1 - RACK.z0 + 0.5), wood); b.position.set(RACK.x + 0.1, y, (RACK.z0 + RACK.z1) / 2); b.castShadow = true; rack.add(b); }
  const rackW = new Map(), pickable = [];
  const glow = new THREE.PointLight(0xffd27a, 0, 1.8, 1.5); sc.add(glow);
  WEAPON_IDS.forEach((id, i) => { const g = new THREE.Group(), m = new THREE.Mesh(buildWeapon(id, 0, true), MAT); m.castShadow = true;
    m.rotation.set(-Math.PI / 2, 0, 0); g.add(m); g.rotation.y = -Math.PI / 2; // +z（刃先）を上へ、刃を部屋の中へ向ける
    if (WEAPONS[id].twin) { m.position.x = -0.07; const m2 = m.clone(); m2.position.x = 0.07; m2.userData.wpn = id; g.add(m2); pickable.push(m2); }
    const bb = new THREE.Box3().setFromObject(g); const z = RACK.z0 + (RACK.z1 - RACK.z0) * (i / Math.max(1, WEAPON_IDS.length - 1));
    g.position.set(RACK.x, 0.14 - bb.min.y, z); g.userData.top = bb.max.y - bb.min.y + 0.14; m.userData.wpn = id; pickable.push(m); rack.add(g); rackW.set(id, g); });

  // ---------- 名札 ----------
  function tag(text, color) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
    x.font = 'bold 30px "Noto Serif JP", serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 6; x.strokeStyle = 'rgba(0,0,0,.85)'; x.strokeText(text, 128, 32); x.fillStyle = color; x.fillText(text, 128, 32);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.scale.set(0.9, 0.225, 1); s.renderOrder = 10; return s;
  }

  // ---------- 将軍 ----------
  function makeRig(team, lo) {
    const W = WEAPONS[lo.wpn] || WEAPONS.glaive, parts = buildBody(team, ARMORS[lo.self] ? lo.self : 'gothic', true); parts.weapon = buildWeapon(WEAPONS[lo.wpn] ? lo.wpn : 'glaive', team, true);
    if (W.twin) parts.shield = buildWeapon(lo.wpn, team, true);
    if (W.shield) parts.shield = buildShield(team, (ARMORS[lo.self] || ARMORS.gothic).shield, true);
    return new Rig(sc, MAT, parts);
  }
  function addGen(key, team, lo, slot, me, walkIn) {
    const s = SLOTS[slot], start = walkIn ? DOOR : s;
    const e = { id: team + 1, x: start.x, y: 0, z: start.z, face: walkIn ? 0 : s.face, spd: 0, phase: 0, anim: 0, animDur: 1, wpn: lo.wpn, swing: WEAPON_SWING[lo.wpn] || 'diag', alive: true, shieldKind: (WEAPONS[lo.wpn] || {}).shield ? (ARMORS[lo.self] || ARMORS.gothic).shield : null, mounted: false, scale: 1.05, headP: 0 };
    const G = { key, team, lo: { ...lo }, slot, me, e, rig: makeRig(team, lo), path: walkIn ? [INSIDE, ...route(INSIDE, s)] : [], leaving: false, label: tag(`${TEAM_NAME[team]}軍${me ? '（あなた）' : ''}`, TEAM_CSS[team]) };
    sc.add(G.label); C.gens.set(key, G); return G;
  }
  function removeGen(G) { G.rig.dispose(); sc.remove(G.label); C.gens.delete(G.key); }
  function restyle(G, lo) { if (G.lo.self === lo.self && G.lo.wpn === lo.wpn) return; G.lo = { ...lo }; G.rig.dispose(); G.rig = makeRig(G.team, lo);
    G.e.wpn = lo.wpn; G.e.swing = WEAPON_SWING[lo.wpn] || 'diag'; G.e.shieldKind = (WEAPONS[lo.wpn] || {}).shield ? (ARMORS[lo.self] || ARMORS.gothic).shield : null; G.e.anim = G.e.animDur = 0.9; } // 持ち替えたら一振り
  // 入口の衛兵（自軍の兵の鎧）
  let guards = [], guardArmor = null;
  function setGuards(armor) {
    if (armor === guardArmor) return; guardArmor = armor; for (const g of guards) g.rig.dispose(); guards = [];
    for (const sx of [-1, 1]) { const parts = buildBody(0, armor, true); parts.weapon = buildWeapon('spear', 0, true);
      const e = { id: 9 + sx, x: sx * 1.25, y: 0, z: -6.4, face: 0, spd: 0, phase: 0, anim: 0, animDur: 1, wpn: 'spear', swing: 'thrust', alive: true, mounted: false, scale: 1 };
      guards.push({ rig: new Rig(sc, MAT, parts), e }); }
  }

  // ---------- 地図とコマ ----------
  C.setMap = id => { if (id === C.mapId) return; C.mapId = id; mapTex.image = api.mapImage(id); mapTex.needsUpdate = true; };
  // teams: [{x, z, team, mine}]（戦場の座標 m）
  C.setTeams = list => { const k = JSON.stringify(list); if (k === C.teamsK) return; C.teamsK = k; pieces.clear();
    const s = MAPW / 600;
    for (const q of list) { const g = new THREE.Group(), col = new THREE.Color(TEAM_CSS[q.team]);
      const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 }), base = new THREE.MeshStandardMaterial({ color: 0x2a1c10, roughness: 0.7 });
      const fwd = Math.atan2(-q.x, -q.z); // 中央を向く
      for (let i = -1; i <= 1; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.07), mat); b.position.set(i * 0.13, 0.025, 0); b.castShadow = true; g.add(b);
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.07), mat); b2.position.set(i * 0.13, 0.025, 0.12); b2.castShadow = true; g.add(b2); }
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.26, 5), base); st.position.set(0, 0.13, 0.24); g.add(st);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.08), new THREE.MeshStandardMaterial({ color: col, side: THREE.DoubleSide, roughness: 0.8 })); fl.position.set(0.06, 0.22, 0.24); g.add(fl);
      g.position.set(q.x * s, TABLE + 0.003, q.z * s); g.rotation.y = fwd + Math.PI; pieces.add(g); }
  };

  // ---------- 人の出入り ----------
  // players: [{key, team, lo, me}]。新しく来た人は入口から歩いて入り、いなくなった人は出ていく
  let first = true;
  C.setPlayers = players => {
    const keep = new Set();
    // 立ち位置：あなたが手前、他の人は順に左・右・奥
    let k = 1; for (const p of players) { const slot = p.me ? 0 : Math.min(k++, SLOTS.length - 1); keep.add(p.key);
      let G = C.gens.get(p.key);
      if (!G) G = addGen(p.key, p.team, p.lo, slot, p.me, !p.me || first);
      else { restyle(G, p.lo); if (G.team !== p.team) { G.team = p.team; sc.remove(G.label); G.label = tag(`${TEAM_NAME[p.team]}軍${p.me ? '（あなた）' : ''}`, TEAM_CSS[p.team]); sc.add(G.label); G.lo = {}; restyle(G, p.lo); }
        if (G.slot !== slot && !G.leaving) { G.slot = slot; G.path = route(G.e, SLOTS[slot]); } } }
    for (const G of C.gens.values()) if (!keep.has(G.key) && !G.leaving) { G.leaving = true; G.path = [...route(G.e, INSIDE), DOOR]; }
    first = false;
  };
  // 武器の強さのゲージ（威力・振りの速さ・一度に斬れる人数・間合い）。最大は武器置きの中で一番の物
  const MX = { dmg: 0, spd: 0, hit: 0, rng: 0 }; for (const id of WEAPON_IDS) { const W = WEAPONS[id]; MX.dmg = Math.max(MX.dmg, W.dmg); MX.spd = Math.max(MX.spd, 1 / W.cd); MX.hit = Math.max(MX.hit, W.maxHits); MX.rng = Math.max(MX.rng, W.range); }
  const statEl = api.statsEl; let statId = null;
  function statHTML(id) { const W = WEAPONS[id], bar = (lbl, v, max, txt, cls) => `<div class="ws"><span>${lbl}</span><b><i class="${cls || ''}" style="width:${Math.max(4, Math.min(100, v / max * 100)).toFixed(0)}%"></i></b><em>${txt}</em></div>`;
    return `<h4>${W.name}</h4>` + bar('威力', W.dmg, MX.dmg, W.dmg + (W.lance ? '<small>（突撃で最大 約' + Math.round(W.dmg * (1.2 + 18 / 3.2)) + '）</small>' : ''), 'd')
      + bar('振りの速さ', 1 / W.cd, MX.spd, W.cd + '秒', 's') + bar('同時に斬れる', W.maxHits, MX.hit, W.maxHits + '人', 'h') + bar('間合い', W.range, MX.rng, W.range + 'm', 'r')
      + `<p>${[W.pierce ? '鎧を貫く' : '', W.shield ? '盾つき' : '', W.bow ? '弓（引き絞って放つ）' : '', W.twoHand ? '両手持ち' : '', W.twin ? '二刀流' : '', W.back ? `背後から ×${W.back}` : '', W.spd ? '足が速くなる' : ''].filter(Boolean).join('・')}</p>`; }
  C.setLoadout = lo => { C.lo = { ...lo }; setGuards(ARMORS[lo.army] ? lo.army : 'milanese');
    for (const [id, g] of rackW) g.userData.on = id === lo.wpn; };
  C.focus = mode => { if (VIEWS[mode]) C.mode = mode; };
  C.setFrame = (l, rr) => { C.fl = l; C.fr = rr; resize(); }; // 札が画面の左右を隠す幅（px）

  // ---------- クリックで武器を取る ----------
  const ray = new THREE.Raycaster(), mv = new THREE.Vector2();
  canvas.addEventListener('pointerdown', ev => { const b = canvas.getBoundingClientRect(); mv.set((ev.clientX - b.left) / b.width * 2 - 1, -((ev.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(mv, cam); const h = ray.intersectObjects(pickable, false)[0]; if (h && api.onPickWeapon) api.onPickWeapon(h.object.userData.wpn); });
  canvas.addEventListener('pointermove', ev => { const b = canvas.getBoundingClientRect(); mv.set((ev.clientX - b.left) / b.width * 2 - 1, -((ev.clientY - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(mv, cam); canvas.style.cursor = ray.intersectObjects(pickable, false).length ? 'pointer' : 'default'; });

  // ---------- 動き ----------
  function walk(G, dt) {
    const e = G.e; if (!G.path.length) { e.spd = 0; const s = SLOTS[G.slot]; let f = s.face;
      if (G.me && C.mode === 'general') f = Math.atan2(VIEWS.general.p[0] - e.x, VIEWS.general.p[2] - e.z); // カメラの方へ振り向く
      else if (G.me && C.mode === 'rack') f = Math.atan2(RACK.x - e.x, (RACK.z0 + RACK.z1) / 2 - e.z);
      e.face += (((f - e.face + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 3); advanceWalk(e, dt); return; }
    const p = G.path[0], dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz), v = 1.7;
    if (d < 0.08) { G.path.shift(); if (!G.path.length && G.leaving) removeGen(G); return; }
    const st = Math.min(d, v * dt); e.x += dx / d * st; e.z += dz / d * st; e.spd = v;
    const f = Math.atan2(dx, dz); e.face += (((f - e.face + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 6); advanceWalk(e, dt);
  }
  const _v = new THREE.Vector3();
  function frame(dt) {
    C.t += dt;
    for (const G of [...C.gens.values()]) { walk(G, dt); if (!C.gens.has(G.key)) continue; const e = G.e; e.anim = Math.max(0, e.anim - dt);
      // ときどき地図を指すように身を乗り出す（腰を少し落とす）
      e.headP = G.path.length ? 0 : -0.25 + Math.sin(C.t * 0.5 + G.team) * 0.08;
      G.rig.update(e, null, { t: C.t }); G.label.position.set(e.x, 2.35, e.z); G.label.visible = !G.me; /* 自分の名札は出さない */ }
    for (const g of guards) { g.e.anim = 0; g.rig.update(g.e, null, { t: C.t }); }
    // 武器置き：選んだ武器を手前へ少し出して光らせる
    for (const [id, g] of rackW) { const on = g.userData.on; g.position.x += ((on ? RACK.x - 0.22 : RACK.x) - g.position.x) * Math.min(1, dt * 6); if (on) glow.position.set(g.position.x - 0.4, 1.4, g.position.z); }
    glow.intensity += ((C.mode === 'rack' ? 4 : 1.2) - glow.intensity) * Math.min(1, dt * 4);
    if (statEl) { const id = C.lo && C.lo.wpn, g = rackW.get(id), show = C.mode === 'rack' && g && C.t > 1;
      statEl.classList.toggle('on', !!show);
      if (show) { if (statId !== id) { statId = id; statEl.innerHTML = statHTML(id); statEl.classList.remove('pop'); void statEl.offsetWidth; statEl.classList.add('pop'); }
        _v.set(g.position.x, Math.min(g.userData.top, 2.5) * 0.62, g.position.z).project(cam); // 浮いた武器の横（画面の座標）
        const b = canvas.getBoundingClientRect(); statEl.style.left = ((_v.x + 1) / 2 * b.width + b.left - 24) + 'px'; statEl.style.top = ((1 - _v.y) / 2 * b.height + b.top) + 'px'; } }
    const V = VIEWS[C.mode], k = Math.min(1, dt * (C.t < 3.5 ? 0.9 : 2.6)); /* はじめはゆっくり天幕に入る */ C.camP.lerp(_v.set(...V.p), k); C.camT.lerp(_v.set(...V.t), k);
    const fv = V.fov || 38; if (Math.abs(cam.fov - fv) > 0.01) { cam.fov += (fv - cam.fov) * k; resize(); }
    cam.position.copy(C.camP); cam.lookAt(C.camT);
    r.render(sc, cam);
  }
  function resize() { const w = innerWidth, h = innerHeight; r.setSize(w, h, false); cam.aspect = w / h;
    // 右の設定パネルに隠れないよう、絵の中心を左へずらす
    const off = (C.fr - C.fl) / 2; if (off && w > 900) cam.setViewOffset(w, h, off, 0, w, h); else cam.clearViewOffset(); cam.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();
  let last = performance.now();
  function loop() { if (!C.run) return; requestAnimationFrame(loop); const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; frame(dt); }
  C.start = () => { if (C.run) return; C.run = true; last = performance.now(); loop(); };
  C.stop = () => { C.run = false; canvas.style.display = 'none'; if (statEl) statEl.style.display = 'none'; r.dispose(); };
  C.frame = frame;
  return C;
}
