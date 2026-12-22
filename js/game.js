// ゲーム本体：操作・敵の動き・武器・カメラ・画面表示
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { createWorld, heightAt, SUN } from './world.js';
import { playerJet, foe, missileModel, cockpit, foeFlameMat, M as MAT } from './models.js';
import { Particles, Bullets, Ribbon, FINAL } from './fx.js';
import { MISSIONS, DIFF } from './missions.js';
import * as Au from './audio.js';

const $ = id => document.getElementById(id), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rnd = (a = 1, b) => b === undefined ? (Math.random() - .5) * 2 * a : a + Math.random() * (b - a), damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const rv = s => V(rnd(s), rnd(s), rnd(s)), UP = V(0, 1, 0), ZERO = V();
const TOUCH = matchMedia('(pointer:coarse)').matches, CALM = matchMedia('(prefers-reduced-motion:reduce)').matches;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('av_' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('av_' + k, JSON.stringify(v)); } catch { } } };
await new Promise(r => setTimeout(r, 50));

/* ---------- 描画の準備 ---------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance' });
// 軽量モードは後処理なしで画面へ直接描くため、同じ色調をここでも使えるようにする
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\( vec3 color \) \{[^}]*\}/, `vec3 CustomToneMapping( vec3 color ) { vec3 x=color*.76; x=clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); float l=dot(x,vec3(.3,.59,.11)); x=max(mix(vec3(l),x,1.14),0.); return mix(x,x*vec3(.93,1.,1.07),(1.-l)*.5); }`);
renderer.toneMapping = THREE.CustomToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, 1, 30000); scene.fog = new THREE.FogExp2(new THREE.Color(.62, .60, .66), .00016);
// GPUの性能から画質を選ぶ
const GPU = (() => { const g = renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : ''; })();
const CROS = /CrOS/.test(navigator.userAgent), WEAK = TOUCH || CROS || navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 2 || /SwiftShader|llvmpipe|Mali|Adreno|PowerVR/i.test(GPU);
let quality = store.get('quality', 'auto'), lite = quality === 'lite' || quality === 'auto' && WEAK;
const Q = lite ? 0 : /Intel|SwiftShader|llvmpipe|Mali|Adreno/i.test(GPU) ? 1 : 2;
const world = createWorld(scene, Q);
{ const p = new THREE.PMREMGenerator(renderer); scene.environment = p.fromScene(world.envScene, .02).texture; scene.environmentIntensity = 1.05; }
const sun = new THREE.DirectionalLight(new THREE.Color(1, .74, .50), 3.7); sun.castShadow = true; sun.shadow.mapSize.setScalar(Q === 2 ? 2048 : 1024); Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 10, far: 120 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; scene.add(sun, sun.target);
const flash = new THREE.PointLight(0xffa050, 0, 600, 1.6); scene.add(flash);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: Q === 2 ? 4 : 2 }));
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .42, .65, 1.35), fin = new ShaderPass(FINAL); bloom.setSize = (w, h) => UnrealBloomPass.prototype.setSize.call(bloom, w / 2, h / 2); composer.addPass(new RenderPass(scene, cam)); composer.addPass(bloom); composer.addPass(fin);
const hud = $('hud'), h = hud.getContext('2d'); let W, H, pr = Math.min(devicePixelRatio, [.9, 1, 1.75][Q]), hd;
function resize() { W = innerWidth; H = innerHeight; hd = Math.min(devicePixelRatio, lite ? 1 : Q === 2 ? 2 : 1.5); hud.width = W * hd; hud.height = H * hd; renderer.setPixelRatio(pr); renderer.setSize(W, H, false); if (!lite) { composer.setPixelRatio(pr); composer.setSize(W, H); } cam.aspect = W / H; cam.updateProjectionMatrix(); fin.uniforms.uAs.value = W / H; }
addEventListener('resize', resize); resize();

let warm = performance.now() + 5000;  // 切り替え直後のもたつきは計測しない
function setLite(b) { lite = b; world.setLite(b); sun.castShadow = !b; renderer.shadowMap.enabled = !b; pr = Math.min(devicePixelRatio, b ? .9 : [1, 1, 1.75][Q]); for (const m of Object.values(MAT)) if (m.map) { m.bumpMap = b ? null : m.map; m.needsUpdate = true; } if (b) composer.setSize(4, 4); resize(); warm = performance.now() + 4000; }
const draw = () => lite ? renderer.render(scene, cam) : composer.render();
const jet = playerJet(), pit = cockpit(), mProto = missileModel(); scene.add(jet, pit);
const fx = new Particles(scene, lite ? 1100 : 3400), shots = new Bullets(scene, [7, 4.2, 1.6], 260, 15, .2), foeShots = new Bullets(scene, [8, .9, 1.4], 320, 11, .32);
const tips = [1, -1].map(() => new Ribbon(scene, 70, 5, .12, 1.3, [.95, .92, .95]));

/* ---------- 状態 ---------- */
const P = { pos: V(0, 520, 0), yaw: 0, pitch: 0, roll: 0, yr: 0, pr: 0, sp: 190, f: V(0, 0, -1), q: new THREE.Quaternion(), vel: V(), hp: 100, boost: 1, msl: 8, reload: 0, gunT: 0, rollT: 0, rollD: 1, slide: 0, crash: 0, gun: 1, boosting: false };
const S = { mode: 'title', t: 0, score: 0, combo: 1, comboT: 0, wave: 0, next: 0, kills: 0, tgt: null, lock: 0, first: store.get('first', false), mix: 0, hurt: 0, shake: 0, over: 0, bossMax: 0, inv: store.get('inv', false), mute: store.get('mute', false), best: store.get('best', 0), easy: store.get('easy', true), mis: store.get('mis', 0), diff: store.get('diff', 'easy'), stars: store.get('stars', {}), done: null, idle: 0 };
if (!MISSIONS[S.mis]) S.mis = 0; if (!DIFF[S.diff]) S.diff = 'easy';
let D = DIFF[S.diff], M = MISSIONS[S.mis], run = { kill: {}, t: 0, ring: 0, missed: 0 }, rings = [];
let foes = [], msls = [], ribs = [], pops = [], later = [], fort = null;
const K = {}, ptr = { x: 0, y: 0, on: false }, stick = { x: 0, y: 0, on: false }; let camF = V(0, 0, -1), frameN = 0;
const basis = (o, q) => o.clone().applyQuaternion(q);

/* ---------- 演出 ---------- */
const FIRE = { c: [6, 3, .9], c1: [1.6, .3, .05], add: .85 }, vol = p => clamp(1.25 - p.distanceTo(P.pos) / 2200, .05, 1);
function boom(p, s = 1, v = ZERO) {
  const n = lite ? .4 : 1;
  fx.emit(p, v, { c: [9, 6, 3], life: .22, s0: 14 * s, s1: 34 * s, kind: 1, add: 1 }); fx.emit(p, v, { c: [2.2, 1.3, .7], life: .55, s0: 4 * s, s1: 62 * s, kind: 2, add: 1, a: s > 2 ? .22 : .5 });
  for (let i = 0; i < 16 * n; i++) fx.emit(p.clone().add(rv(4 * s)), rv(34 * s).addScaledVector(v, .5), { ...FIRE, life: rnd(.45, 1), s0: 4 * s, s1: rnd(10, 19) * s, drag: 2.2 });
  for (let i = 0; i < 14 * n; i++) fx.emit(p.clone().add(rv(6 * s)), rv(20 * s).addScaledVector(v, .35), { c: [.16, .13, .13], c1: [.42, .38, .42], life: rnd(1.6, 3.4), s0: 5 * s, s1: rnd(18, 32) * s, drag: 1.4, a: .75, g: -3 });
  for (let i = 0; i < 26 * n; i++) fx.emit(p, rv(150 * s).addScaledVector(v, .6), { c: [9, 5, 1.6], c1: [4, .8, .1], life: rnd(.5, 1.5), s0: .9 * s, s1: .2, kind: 1, add: 1, drag: .8, g: 45 });
  flash.position.copy(p); flash.intensity = 9e4 * s; const d = p.distanceTo(P.pos); S.shake = Math.max(S.shake, clamp(1.2 * s - d / 500, 0, 1.5)); Au.sfx(s > 2 ? 'big' : 'boom', vol(p));
}
const spark = p => { for (let i = 0; i < 4; i++) fx.emit(p, rv(60), { c: [8, 5, 2], life: rnd(.15, .4), s0: 1.1, s1: .1, kind: 1, add: 1 }); };
let msgT = 0; const say = (a, b = '', t = 2.6) => { const m = $('msg'); m.textContent = a; if (b) { const s = document.createElement('small'); s.textContent = b; m.append(s); } m.classList.add('on'); msgT = t; };

/* ---------- 敵 ---------- */
const SPEC = { drone: { hp: 32, r: 9, sp: 150, turn: .85, bank: 1.1, sc: 100, range: 900 }, fighter: { hp: 85, r: 11, sp: 178, turn: 1.05, bank: 1.3, sc: 300, range: 1300 }, bomber: { hp: 420, r: 23, sp: 112, turn: .22, bank: .4, sc: 800, range: 1500 } };
const NAME = { drone: 'ドローン', fighter: '戦闘機', bomber: '爆撃機', engine: 'エンジン', core: '動力炉' };
const loop = () => Math.max(0, Math.floor((S.wave - 1) / 5));
function spawn(type, off) {
  const s = SPEC[type], o = foe(type), f = P.f.clone().setY(0).normalize(), side = V(-f.z, 0, f.x), p = P.pos.clone().addScaledVector(f, off.z).addScaledVector(side, off.x); p.y = clamp(P.pos.y + off.y, 260, 1500); p.y = Math.max(p.y, heightAt(p.x, p.z) + 220);
  const e = { type, obj: o, pos: p, f: type === 'bomber' ? side.clone() : f.clone().negate(), vel: V(), hp: s.hp * D.hp * (1 + loop() * .35), r: s.r, s, bank: 0, tm: rnd(0, 3), state: 0, cd: rnd(1, 4), mcd: rnd(6, 14), ph: rnd(0, 6), rib: [] };
  e.max = e.hp; const w = type === 'bomber' ? 29 : 7.4; e.tip = w; for (const _ of [1, 2]) e.rib.push(new Ribbon(scene, 46, 9, .15, type === 'bomber' ? 4 : 1.8, [.95, .86, .86])); scene.add(o); foes.push(e); return e;
}
function spawnFort() {
  const o = foe('fort'); o.traverse(m => { if (m.name === 'core') { m.material = m.material.clone();  } }); const f = P.f.clone().setY(0).normalize(); fort = { obj: o, pos: P.pos.clone().addScaledVector(f, 2300), a: 0, f: V(-f.z, 0, f.x), bank: 0, cd: 3, mcd: 6, core: o.getObjectByName('core') }; fort.pos.y = 720; scene.add(o); S.bossMax = 0;
  const k = D.hp * (1 + loop() * .35), part = (type, off, hp, r, sc) => { foes.push({ type, part: true, off, pos: V(), vel: V(), f: V(), hp: hp * k, max: hp * k, r, s: { sc }, rib: [] }); S.bossMax += hp * k; };
  for (const [x, z] of [[44, -5], [84, 18]]) for (const s of [1, -1]) part('engine', V(s * x, -7, z), 480, 20, 1000); part('core', V(0, -17, 0), 1500, 22, 5000); foes.at(-1).lock = true;
}
const WAVES = [['敵ドローン接近', () => form('drone', 5)], ['護衛戦闘機を確認', () => { form('drone', 5); form('fighter', 2, 300); }], ['制空戦闘', () => form('fighter', 5)], ['爆撃機を止めろ', () => { form('bomber', 2, 200, 260); form('drone', 4, -200); form('fighter', 2, 500); }], ['空中要塞 襲来', () => { spawnFort(); form('drone', 4, -300); }]];
const form = (t, n, dz = 0, gap = 90) => { for (let i = 0; i < n; i++) spawn(t, { x: (i - (n - 1) / 2) * gap + rnd(12), y: 60 + rnd(50), z: 1900 + dz + Math.abs(i - (n - 1) / 2) * 60 }); };
function nextWave() { S.wave++; const [n, f] = WAVES[(S.wave - 1) % 5]; f(); say(n, `ウェーブ ${S.wave}`); Au.sfx('wave'); }
const drop = e => { e.obj && scene.remove(e.obj); e.rib.forEach(r => ribs.push(r)); e.rib = []; e.dead = true; };
function hurtFoe(e, d, p) {
  if (e.dead) return; if (e.lock) { spark(p); return; } e.hp -= d; spark(p); Au.sfx('hit'); S.hitT = .1; if (e.hp > 0) return;
  const pts = e.s.sc * S.combo; S.score += pts; S.kills++; run.kill[e.type] = (run.kill[e.type] || 0) + 1; S.combo = Math.min(8, S.combo + 1); S.comboT = 7; pops.push({ p: e.pos.clone(), t: 1.4, s: '+' + pts }); drop(e); if (S.tgt === e) S.tgt = null;
  if (e.part) { boom(e.pos, 3, ZERO); if (e.type === 'engine' && !foes.some(o => o.type === 'engine' && !o.dead)) { const c = foes.find(o => o.type === 'core'); c.lock = false; fort.core.material.color.setRGB(9, 3, 1); say('動力炉が露出した', '機体下の赤い核を狙え'); } if (e.type === 'engine') fort.smoke = [...(fort.smoke || []), e.off]; if (e.type === 'core') killFort(); }
  else { boom(e.pos, e.type === 'bomber' ? 2.6 : 1.15, e.vel); if (e.type === 'bomber') for (let i = 1; i < 5; i++) later.push({ t: i * .22, f: () => boom(e.pos.clone().add(rv(18)).addScaledVector(e.vel, i * .15), 1.5, e.vel) }); }
}
function killFort() { const b = fort; b.dying = 3.4; say('空中要塞 撃沈', '全機体力を回復', 4); P.hp = 100; for (let i = 0; i < 16; i++) later.push({ t: i * .2, f: () => boom(V(rnd(95), rnd(10), rnd(80)).applyQuaternion(b.obj.quaternion).add(b.pos), rnd(1.8, 3.4)) }); later.push({ t: 3.4, f: () => { boom(b.pos, 8); scene.remove(b.obj); if (fort === b) fort = null; } }); }

const eul = new THREE.Euler(0, 0, 0, 'YXZ');
function face(o, f, bank) { eul.set(Math.asin(clamp(f.y, -1, 1)), Math.atan2(-f.x, -f.z), bank); o.quaternion.setFromEuler(eul); }
function steer(e, d, rate, dt) { const a = e.f.angleTo(d), y0 = Math.atan2(-e.f.x, -e.f.z); if (a > 2.9) d = d.clone().add(V(-e.f.z, 0, e.f.x)).normalize(); if (a > 1e-3) e.f.lerp(d, Math.min(1, rate * dt / a)).normalize(); let y = Math.atan2(-e.f.x, -e.f.z) - y0; y = Math.atan2(Math.sin(y), Math.cos(y)); return y / Math.max(dt, 1e-3); }
function shoot(p, sp, spread) { const t = p.distanceTo(P.pos) / sp, d = P.pos.clone().addScaledVector(P.vel, t).sub(p).normalize().add(rv(spread * D.spread)).normalize(); foeShots.fire(p, d.multiplyScalar(sp), 3.2, 4 + loop()); }
function updFoes(dt) {
  let attackers = 0; const lim = D.atk + Math.min(3, loop());
  for (const e of foes) {
    if (e.dead) continue; if (e.part) { e.pos.copy(e.off).applyQuaternion(fort.obj.quaternion).add(fort.pos); e.vel.copy(fort.f).multiplyScalar(85); continue; }
    const to = P.pos.clone().sub(e.pos), d = to.length(); to.divideScalar(d); e.tm -= dt; e.cd -= dt; e.mcd -= dt; let want, sp = e.s.sp * D.foe;
    if (e.type === 'bomber') { want = V(Math.sin(S.t * .05 + e.ph), 0, Math.cos(S.t * .05 + e.ph)); if (d > 2600) want.copy(to).setY(0).normalize(); if (e.cd < 0 && d < e.s.range) { shoot(e.pos.clone().add(V(0, 4, 0)), 480, .03); e.cd = e.burst-- > 0 ? .12 : (e.burst = 7, 1.6); } }
    else {
      if (e.tm < 0) { if (e.state === 1) { e.state = 0; e.tm = rnd(4, 8); e.way = null; } else if (attackers < lim && d > 500) { e.state = 1; e.tm = 9; } else { e.tm = rnd(3, 6); e.way = null; } }
      if (e.state === 1) { attackers++; const t = d / 620; want = P.pos.clone().addScaledVector(P.vel, t).sub(e.pos).normalize(); if (d < 260) { e.state = 0; e.tm = rnd(4, 7); e.way = null; }
        const al = e.f.dot(want); if (al > .985 && d < e.s.range && e.cd < 0) { for (const s of [1, -1]) shoot(e.pos.clone().addScaledVector(e.f, 9).add(V(s * 1.5, 0, 0)), 620, .014); e.cd = e.burst-- > 0 ? .13 : (e.burst = 4 + loop(), rnd(1.3, 2.4)); }
        if (e.type === 'fighter' && al > .93 && d > 500 && d < 2000 && e.mcd < 0 && !msls.some(m => m.foe)) { launch(e.pos, e.f, P, true); e.mcd = rnd(10, 18) * D.msl; } }
      if (!want) { // プレイヤーの前方へ回り込み、狙うチャンスを作る
        e.way ||= V(rnd(520), rnd(170), rnd(-1300, -600)); want = e.way.clone().applyAxisAngle(UP, P.yaw).add(P.pos).sub(e.pos).normalize(); want.x += Math.sin(S.t * 1.3 + e.ph) * .22; want.y += Math.cos(S.t * 1.1 + e.ph) * .16; want.normalize(); if (d > 1500) sp *= 1.35; }
    }
    if (d < 330 && e.f.dot(to) > .3 && e.type !== 'bomber') { want = e.f.clone().addScaledVector(to, -1.1).add(V(0, .35, 0)).normalize(); e.sp *= 1 + dt; }  // 正面衝突を避ける
    const g = Math.max(0, heightAt(e.pos.x + e.f.x * 320, e.pos.z + e.f.z * 320), heightAt(e.pos.x, e.pos.z)) + (e.type === 'bomber' ? 260 : 110); if (e.pos.y < g) { want.y = Math.max(want.y, .65); want.normalize(); } if (e.pos.y > 2300) want.y = -.3;
    const yr = steer(e, want, e.s.turn, dt); e.bank = damp(e.bank, clamp(yr * 1.5, -1, 1) * e.s.bank, 3, dt); e.sp = damp(e.sp || sp, sp, 1, dt); e.vel.copy(e.f).multiplyScalar(e.sp); e.pos.addScaledVector(e.vel, dt); const mn = Math.max(0, heightAt(e.pos.x, e.pos.z)) + 25; if (e.pos.y < mn) e.pos.y = mn;
    e.obj.position.copy(e.pos); face(e.obj, e.f, e.bank); [1, -1].forEach((s, i) => { e.rib[i].push(V(s * e.tip, .2, e.type === 'fighter' ? -.5 : 5).applyQuaternion(e.obj.quaternion).add(e.pos)); e.rib[i].k = clamp(.25 + Math.abs(e.bank) * .4, 0, .6); });
    if (e.hp < e.max * .5 && frameN % 3 === 0) fx.emit(e.pos, e.vel.clone().multiplyScalar(.4), { c: [.1, .09, .1], c1: [.35, .33, .36], life: 1.6, s0: 2.5, s1: 13, a: .6 });
    if (d < e.r * .55 + 4 && !P.rollT) { damage(18); hurtFoe(e, 90, e.pos); }
  }
  if (fort) { const b = fort, d = b.pos.distanceTo(P.pos); let w = V(-b.f.z, 0, b.f.x).multiplyScalar(.5).add(b.f); if (d > 1500) w = P.pos.clone().sub(b.pos); w.y = 0; w.normalize(); const e = { f: b.f }; const y = steer(e, w, .07, dt); b.bank = damp(b.bank, y * 1.2, 1, dt); const need = Math.max(620, heightAt(b.pos.x, b.pos.z) + 300, heightAt(b.pos.x + b.f.x * 900, b.pos.z + b.f.z * 900) + 300); b.pos.y += b.dying ? (b.fall = (b.fall || 0) - 26 * dt) * dt : clamp(need - b.pos.y, -20, 45) * dt; b.pos.addScaledVector(b.f, 85 * dt); b.obj.position.copy(b.pos); face(b.obj, b.f, b.bank + (b.fall || 0) * .006); b.core.rotation.y += dt * 2; b.core.scale.setScalar(1 + Math.sin(S.t * 6) * .06);
    for (const o of b.smoke || []) if (frameN % 2 === 0) { const p = o.clone().add(V(rnd(4), rnd(4), 20)).applyQuaternion(b.obj.quaternion).add(b.pos); fx.emit(p, V(0, 8, 0), { c: [.09, .08, .09], c1: [.38, .35, .38], life: 3.4, s0: 9, s1: 46, a: .7 }); fx.emit(p, V(), { ...FIRE, life: .5, s0: 8, s1: 3 }); }
    if (!b.dying) { b.cd -= dt; b.mcd -= dt; if (b.cd < 0 && d < 1700) { const o = V(rnd() > 0 ? 10 : -10, 16, rnd() > 0 ? -66 : 4).applyQuaternion(b.obj.quaternion).add(b.pos); shoot(o, 520, .035); spark(o); b.cd = b.burst-- > 0 ? .1 : (b.burst = 12, 1.3); } if (b.mcd < 0 && d < 2600) { const n = b.smoke ? Math.min(3, b.smoke.length) : 1; for (let i = 0; i < n; i++) later.push({ t: i * .5, f: () => b === fort && !b.dying && launch(b.pos.clone().add(V(rnd(20), 24, 0)), V(rnd(.5), 1, rnd(.5)).normalize(), P, true) }); b.mcd = 9 * D.msl; }
      const rel = P.pos.clone().sub(b.pos).applyQuaternion(b.obj.quaternion.clone().invert()); if (Math.abs(rel.y) < 15 && Math.abs(rel.z) < 90 && Math.abs(rel.x) < 20 && P.crash <= 0) crash(b.pos); } }
  foes = foes.filter(e => !e.dead); S.att = attackers;
}

/* ---------- ミサイル ---------- */
function launch(p, f, tgt, isFoe) { const o = mProto.clone(); if (isFoe) o.scale.setScalar(1.6); scene.add(o); msls.push({ obj: o, pos: p.clone(), f: f.clone(), sp: isFoe ? 190 : P.sp + 60, tgt, foe: isFoe, life: isFoe ? 9 : 6, t: 0, rib: new Ribbon(scene, 60, 8, .5, 3.6, [.95, .9, .9]) }); Au.sfx('missile', vol(p)); }
function updMsl(dt) {
  for (const m of msls) {
    m.t += dt; m.life -= dt; m.sp = Math.min(m.foe ? 330 + loop() * 15 : 640, m.sp + (m.foe ? 90 : 420) * dt); const tg = m.tgt && !m.tgt.dead ? m.tgt : null, tr = tg || m.rib;
    if (tg && !(m.foe && m.lost)) { const d = tg.pos.distanceTo(m.pos), w = tg.pos.clone().addScaledVector(tg.vel, clamp(d / m.sp, 0, 2)).sub(m.pos).normalize(); steer(m, w, m.foe ? .95 : 3.6, dt); if (m.foe && P.rollT && d < 650) m.lost = true; if (m.foe && m.t > 2 && m.f.dot(w) < 0) m.lost = true;
      if (d < tg.r + m.sp * dt + (m.foe ? 6 : 4)) { m.life = -1; if (m.foe) damage(20); else hurtFoe(tg, 110, m.pos); } }
    m.pos.addScaledVector(m.f, m.sp * dt); m.obj.position.copy(m.pos); face(m.obj, m.f, m.t * 5); m.rib.push(m.pos.clone().addScaledVector(m.f, -1.5)); const back = m.pos.clone().addScaledVector(m.f, -2.4); fx.emit(back, m.f.clone().multiplyScalar(m.sp * .8), { c: [9, 5, 2], life: .07, s0: 2.2, s1: .6, kind: 1, add: 1 }); if (frameN % 2) fx.emit(back, rv(3), { c: [.85, .78, .76], life: 1.3, s0: 1, s1: 6, a: .4 });
    if (m.pos.y < Math.max(0, heightAt(m.pos.x, m.pos.z))) m.life = -1; if (m.life <= 0) { boom(m.pos, .7); scene.remove(m.obj); ribs.push(m.rib); m.dead = true; }
  } msls = msls.filter(m => !m.dead);
}

/* ---------- プレイヤー ---------- */
P.r = 5;
function damage(d) { if (S.mode !== 'play' || S.over || S.done) return; d *= D.dmg; P.hp -= d; S.hurt = Math.min(1, S.hurt + .25 + d * .03); S.shake = Math.max(S.shake, d * .05); Au.sfx('hurt'); if (P.hp <= 0) { P.hp = 0; S.over = .01; boom(P.pos, 2.2, P.vel); jet.visible = pit.visible = false; finish(false, '撃墜された'); } }
function crash(from) { P.crash = 1.1; damage(28); P.pitch = Math.max(P.pitch, .5); P.pr = .5; for (let i = 0; i < 12; i++) spark(P.pos); if (from) { P.yaw += Math.PI * .5; P.pos.y += 25; } }
function roll(d) { if (P.rollT || S.mode !== 'play') return; P.rollT = .001; P.rollD = d; Au.sfx('roll'); }
function fireMsl() { if (S.mode !== 'play' || S.over) return; if (S.easy && S.lock < 1 && !S.auto) { say('敵を正面にとらえよう', 'ロックするとミサイルを撃てる', 1); return; } if (P.msl < 1) { say('再装填中', '', .6); return; } P.msl--; const s = P.gun = -P.gun; launch(V(s * 4, -.8, 2).applyQuaternion(P.q).add(P.pos), P.f, S.lock >= 1 ? S.tgt : null, false); }
function control(dt) {
  let x = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0), y = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0);
  if (stick.on) { x = stick.x; y = stick.y; } else if (!x && !y && ptr.on && !TOUCH) { const c = v => { const a = Math.abs(v); return a < .06 ? 0 : Math.sign(v) * Math.min(1, (a - .06) / .72) ** 1.35; }; x = c(ptr.x); y = c(ptr.y); }
  if (S.inv) y = -y; if (S.auto) { x = S.auto.x; y = S.auto.y; }
  if (S.easy) { // かんたん操作：敵やリングへ機首を寄せ、地面を避ける
    S.idle = x || y ? 0 : S.idle + dt; const g = rings.length ? rings[run.ring + run.missed]?.pos : S.tgt ? lead(S.tgt) : S.idle > 1.5 ? nearest() : null;
    if (g && !S.auto) { const w = g.clone().sub(P.pos), l = w.length(); let a = Math.atan2(-w.x, -w.z) - P.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); const b = Math.asin(clamp(w.y / l, -1, 1)) - P.pitch, k = S.idle > 1.5 ? .45 : Math.hypot(a, b) < .5 ? .5 : 0; x = clamp(x + clamp(-a * 2.4, -1, 1) * k * (1 - Math.abs(x) * .6), -1, 1); y = clamp(y + clamp(b * 2.4, -1, 1) * k * (1 - Math.abs(y) * .6), -1, 1); }
    let up = 0; for (const t of [.6, 1.4, 2.4, 3.4]) { const d = P.sp * t, gap = P.pos.y + P.f.y * d - Math.max(0, heightAt(P.pos.x + P.f.x * d, P.pos.z + P.f.z * d)); if (gap < 55) up = Math.max(up, clamp((55 - gap) / 50, .35, 1)); } if (up) y = Math.max(y, up);
  }
  P.yr = damp(P.yr, -x * 1.02, 4.5, dt); P.pr = damp(P.pr, y * .88, 4.5, dt); P.yaw += P.yr * dt; P.pitch = clamp(P.pitch + P.pr * dt, -1.2, 1.2); if (!y) P.pitch *= Math.exp(-.35 * dt);
  const want = (K.ShiftLeft || K.ShiftRight || K.boost) && P.boost > (P.boosting ? 0 : .12); P.boosting = !!want; P.boost = clamp(P.boost + (want ? -.22 : .13) * dt, 0, 1); P.sp = damp(P.sp, want ? D.sp + 140 : K.KeyX ? 110 : D.sp, want ? 2.4 : 1.3, dt); P.roll = damp(P.roll, P.yr * 1.15, 5, dt);
  let br = 0; if (P.rollT) { P.rollT += dt / .62; if (P.rollT >= 1) P.rollT = 0; else { const e = P.rollT * P.rollT * (3 - 2 * P.rollT); br = -P.rollD * e * Math.PI * 2; } } P.slide = damp(P.slide, P.rollT ? P.rollD * 95 : 0, 6, dt);
  P.f.set(-Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), -Math.cos(P.yaw) * Math.cos(P.pitch)); P.vel.copy(P.f).multiplyScalar(P.sp).add(V(Math.cos(P.yaw), 0, -Math.sin(P.yaw)).multiplyScalar(P.slide)); P.pos.addScaledVector(P.vel, dt); if (P.pos.y > 2600) { P.pos.y = 2600; P.pitch = Math.min(P.pitch, 0); }
  eul.set(P.pitch + P.pr * .10, P.yaw + P.yr * .06, P.roll + br); P.q.setFromEuler(eul); P.crash -= dt;
  const g = Math.max(0, heightAt(P.pos.x, P.pos.z)); if (P.pos.y < g + 6) { P.pos.y = g + 6; if (P.crash <= 0) crash(); P.pitch = Math.max(P.pitch, .35); }
  if (g < 1 && P.pos.y < 45) for (const s of [1, -1]) if (Math.random() < .8) fx.emit(V(P.pos.x + rnd(3), .8, P.pos.z + rnd(3)).add(V(s * 4, 0, 6).applyAxisAngle(UP, P.yaw)), V(rnd(7), rnd(6, 16) * (1 - P.pos.y / 60), rnd(7)).addScaledVector(P.f, 25), { c: [1.1, 1, .98], life: 1.1, s0: 1.5, s1: 10, a: .5, g: 9 });
}
function weapons(dt) {
  // ロックオン：正面の円錐内でいちばん中心に近い敵
  let best = null, ba = .34; for (const e of foes) { if (e.lock) continue; const d = e.pos.clone().sub(P.pos), l = d.length(); if (l > 2800) continue; const a = Math.acos(clamp(d.dot(P.f) / l, -1, 1)) - Math.min(.08, e.r / l) - (e === S.tgt ? .05 : 0); if (a < ba) { ba = a; best = e; } }
  if (best !== S.tgt) { S.tgt = best; S.lock = 0; } if (best) { const p = S.lock; S.lock = Math.min(1, S.lock + dt / .65); if (p < 1 && S.lock >= 1) Au.sfx('lock'); }
  const trig = K.Space || K.mouse; if (S.easy && trig && S.lock >= 1 && P.msl > 0 && (S.mslT = (S.mslT || 0) - dt) <= 0) { S.mslT = .5; fireMsl(); }
  const auto = S.easy && best && best.pos.distanceTo(P.pos) < 1700 && lead(best).sub(P.pos).angleTo(P.f) < D.aim * 1.15; P.firing = K.gun || auto || (!S.easy && trig);
  P.gunT -= dt; if (P.firing && P.gunT <= 0) { P.gunT = .06; P.gun = -P.gun; const o = V(P.gun * 1.7, -.5, -6).applyQuaternion(P.q).add(P.pos); let d = P.pos.clone().addScaledVector(P.f, 900).sub(o).normalize(); let ma = Math.max(D.aim, TOUCH ? .1 : 0); for (const e of foes) { if (e.lock) continue; const w = lead(e).sub(o), l = w.length(); if (l > 1900) continue; w.divideScalar(l); const a = w.angleTo(d); if (a < ma) { ma = a; S.aim = w; } } if (S.aim) { d = S.aim; S.aim = null; } d.add(rv(.0025)).normalize(); shots.fire(o, d.multiplyScalar(1500), 1.3, 9); fx.emit(o, P.vel, { c: [8, 5, 2], life: .05, s0: 1.6, s1: .5, kind: 1, add: 1 }); Au.sfx('gun', .8); }
  if (P.msl < 8) { P.reload += dt; if (P.reload > 2.6) { P.reload = 0; P.msl++; } }
}
const nearest = () => { let b = null, m = 1e9; for (const e of foes) { if (e.lock) continue; const d = e.pos.distanceToSquared(P.pos); if (d < m) { m = d; b = e; } } return b && lead(b); };
const lead = e => e.pos.clone().addScaledVector(e.vel, e.pos.distanceTo(P.pos) / 1500), seg = new THREE.Line3(), cl = V();
const hitSeg = (b, c, r) => { seg.set(b.q, b.p); seg.closestPointToPoint(c, true, cl); return cl.distanceToSquared(c) < r * r; };
const ground = b => { if (b.p.y > 1200) return false; const g = Math.max(0, heightAt(b.p.x, b.p.z)); if (b.p.y > g) return false; b.p.y = g + 1; fx.emit(b.p, V(0, 18, 0), { c: g ? [.5, .42, .34] : [1.2, 1.15, 1.1], life: .7, s0: 1.5, s1: 8, a: .6, g: 20 }); return true; };
function updShots(dt) { shots.update(dt, b => { for (const e of foes) if (!e.dead && hitSeg(b, e.pos, e.r)) { hurtFoe(e, b.dmg, cl.clone()); return true; } return ground(b); }); foeShots.update(dt, b => { if (!S.over && hitSeg(b, P.pos, 5.5)) { if (!P.rollT) damage(b.dmg); return true; } return ground(b); }); }

/* ---------- カメラ ---------- */
const m4 = new THREE.Matrix4(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), tp = V(), fp = V();
function look(q, from, to, tilt) { m4.lookAt(from, to, UP); q.setFromRotationMatrix(m4); if (tilt) q.multiply(qb.setFromAxisAngle(V(0, 0, 1), tilt)); return q; }
function camera(dt) {
  const b = clamp((P.sp - 200) / 145, 0, 1); let fov = 62 + b * 13, show1 = false;
  if (S.mode === 'title') { const a = S.t * .09 + .75; tp.set(Math.cos(a) * 31, 4.5 + Math.sin(S.t * .2) * 3, Math.sin(a) * 31).add(P.pos); const c = P.pos.clone().add(V(W > 800 ? -7 : 0, W > 800 ? 0 : -5, 0).applyQuaternion(look(qa, tp, P.pos))); cam.position.copy(tp); cam.quaternion.copy(look(qa, tp, c)); fov = 50; jet.visible = true; pit.visible = false; }
  else if (S.over) { tp.copy(cam.position).addScaledVector(P.vel, dt * .25); tp.y = Math.max(tp.y, Math.max(0, heightAt(tp.x, tp.z)) + 12); cam.position.copy(tp); cam.quaternion.slerp(look(qa, tp, P.pos), dt * 2); }
  else {
    S.mix = clamp(S.mix + (S.first ? 1 : -1) * dt * 3.2, 0, 1); const k = S.mix * S.mix * (3 - 2 * S.mix), rear = K.KeyC; camF.lerp(P.f, 1 - Math.exp(-5.2 * dt)).normalize();
    if (rear) { tp.copy(P.pos).addScaledVector(P.f, 21).y += 4; look(qa, tp, P.pos.clone().addScaledVector(P.f, -60)); cam.position.copy(tp); cam.quaternion.copy(qa); }
    else { tp.copy(P.pos).addScaledVector(camF, -(22 + b * 6)).y += 5.4; const g = Math.max(0, heightAt(tp.x, tp.z)) + 3; if (tp.y < g) tp.y = g; look(qa, tp, P.pos.clone().addScaledVector(P.f, 90).add(V(0, 5, 0)), P.roll * .32); cam.position.copy(tp); cam.quaternion.copy(qa);
      if (k > 0) { fp.set(0, 1.35, -5.2).applyQuaternion(P.q).add(P.pos); eul.set(P.pitch, P.yaw, P.roll * .85 + (P.rollT ? eulRoll() : 0)); qa.setFromEuler(eul); cam.position.lerp(fp, k); cam.quaternion.slerp(qa, k); fov += 6 * k; } show1 = k > .8; }
    jet.visible = !show1; pit.visible = show1; if (show1) { pit.position.copy(cam.position); pit.quaternion.copy(cam.quaternion).multiply(qb.setFromEuler(new THREE.Euler(P.pr * .035, P.yr * .05, -P.yr * .03))); const st = pit.userData.stick; st.rotation.set(-P.pr * .3, 0, P.yr * .3); }
    const s = CALM ? 0 : S.shake + b * .07 + (P.firing ? .05 : 0); if (s > .01) { const d = V(rnd(s), rnd(s), 0).multiplyScalar(show1 ? .12 : .5).applyQuaternion(cam.quaternion); cam.position.add(d); if (show1) pit.position.addScaledVector(d, .4); cam.quaternion.multiply(qb.setFromEuler(new THREE.Euler(rnd(s) * .006, rnd(s) * .006, 0))); }
  }
  S.shake = Math.max(0, S.shake - dt * 2.2); if (Math.abs(cam.fov - fov) > .05) { cam.fov = damp(cam.fov, fov, 5, dt); cam.updateProjectionMatrix(); } fin.uniforms.uB.value = CALM ? 0 : (S.mode === 'title' || S.over ? 0 : b);
  cam.updateMatrixWorld(); const sp = cam.position.clone().addScaledVector(SUN, 1000), fr = basis(V(0, 0, -1), cam.quaternion).dot(SUN); let vis = 0; if (fr > .2) { sp.project(cam); if (Math.abs(sp.x) < 1.15 && Math.abs(sp.y) < 1.15) { vis = 1; for (let t = 100; t < 4000; t += 130) if (heightAt(cam.position.x + SUN.x * t, cam.position.z + SUN.z * t) > cam.position.y + SUN.y * t) { vis = 0; break; } fin.uniforms.uS.value.x = sp.x * .5 + .5; fin.uniforms.uS.value.y = sp.y * .5 + .5; } } fin.uniforms.uS.value.z = damp(fin.uniforms.uS.value.z, vis * (show1 ? .7 : 1), 8, dt);
}
const eulRoll = () => { const t = P.rollT, e = t * t * (3 - 2 * t); return -P.rollD * e * Math.PI * 2; };

/* ---------- 画面表示 ---------- */
const sv = V(); function proj(p) { sv.copy(p).applyMatrix4(cam.matrixWorldInverse); const back = sv.z > -1; sv.applyMatrix4(cam.projectionMatrix); return { x: (sv.x * .5 + .5) * W, y: (-sv.y * .5 + .5) * H, back }; }
const ICE = '#d9f8ff', HOT = '#ff5636';
function drawHud(dt) {
  h.setTransform(hd, 0, 0, hd, 0, 0); h.clearRect(0, 0, W, H); if (S.mode !== 'play' || S.over) return; h.lineJoin = 'round'; h.shadowColor = 'rgba(5,20,45,.7)'; h.shadowBlur = Q === 2 ? 4 : 0; const F = (s, w = 700) => h.font = `${w} ${s}px Oxanium,"Zen Kaku Gothic New",sans-serif`; h.textAlign = 'center';
  const rt = proj(P.pos.clone().addScaledVector(P.f, 900)), rear = K.KeyC;
  if (!rear) { h.strokeStyle = h.fillStyle = ICE; h.lineWidth = 2; const r = 19; h.beginPath(); h.arc(rt.x, rt.y, r, 0, 7); for (let i = 0; i < 4; i++) { const c = Math.cos(i * PXX), s = Math.sin(i * PXX); h.moveTo(rt.x + c * r, rt.y + s * r); h.lineTo(rt.x + c * (r + 9), rt.y + s * (r + 9)); } h.stroke(); h.fillRect(rt.x - 1.5, rt.y - 1.5, 3, 3); if ((S.hitT = (S.hitT || 0) - dt) > 0) { h.strokeStyle = '#fff'; h.lineWidth = 3; h.beginPath(); for (const a of [.785, 2.356, 3.927, 5.498]) { h.moveTo(rt.x + Math.cos(a) * 9, rt.y + Math.sin(a) * 9); h.lineTo(rt.x + Math.cos(a) * 17, rt.y + Math.sin(a) * 17); } h.stroke(); } }
  if (S.first && !rear) { // ピッチ目盛り
    h.save(); h.beginPath(); h.rect(W * .5 - 190, H * .5 - 190, 380, 380); h.clip(); h.strokeStyle = h.fillStyle = 'rgba(150,255,190,.8)'; h.lineWidth = 1.6; F(13); const px = H / (cam.fov * Math.PI / 180); h.translate(W / 2, H / 2); h.rotate(P.roll * .85); for (let a = -60; a <= 60; a += 10) { const y = (P.pitch - a * Math.PI / 180) * px; h.beginPath(); h.setLineDash(a < 0 ? [6, 5] : []); h.moveTo(-105, y); h.lineTo(-48, y); h.moveTo(48, y); h.lineTo(105, y); h.stroke(); h.fillText(a, 124, y + 4); h.fillText(a, -124, y + 4); } h.restore(); h.setLineDash([]); }
  F(17); h.fillStyle = ICE; const sx = Math.min(W * .32, 290), cy = H / 2; h.textAlign = 'right'; h.fillText((P.sp * 5.4 | 0) + ' km/h', W / 2 - sx + 30, cy + 6); h.textAlign = 'left'; h.fillText((P.pos.y | 0) + ' m', W / 2 + sx - 30, cy + 6); h.textAlign = 'center';
  for (const e of foes) {
    const p = proj(e.pos), d = e.pos.distanceTo(P.pos), T = e === S.tgt, on = !p.back && p.x > 24 && p.x < W - 24 && p.y > 24 && p.y < H - 24; h.strokeStyle = h.fillStyle = T ? HOT : e.lock ? 'rgba(255,255,255,.4)' : '#ffd2a8'; h.lineWidth = T ? 2.6 : 1.5;
    if (on) { const s = clamp(e.r * 1.15 * H / (d * 1.2), 12, 120), c = s * .42; h.beginPath(); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { h.moveTo(p.x + a * s, p.y + b * (s - c)); h.lineTo(p.x + a * s, p.y + b * s); h.lineTo(p.x + a * (s - c), p.y + b * s); } h.stroke();
      if (T || e.part) { h.fillStyle = 'rgba(5,20,45,.6)'; h.fillRect(p.x - 30, p.y - s - 11, 60, 4); h.fillStyle = HOT; h.fillRect(p.x - 30, p.y - s - 11, 60 * e.hp / e.max, 4); }
      if (T) { F(13); h.fillStyle = '#fff'; h.fillText(`${NAME[e.type]} ${d | 0} m`, p.x, p.y + s + 17); const k = S.lock; h.strokeStyle = HOT; h.lineWidth = 2.5; h.beginPath(); h.arc(p.x, p.y, s + 26 - k * 18, -1.57, -1.57 + 6.283 * k); h.stroke(); if (k >= 1) { h.fillStyle = HOT; h.fillText('ロック完了', p.x, p.y - s - 18); } const l = proj(lead(e)); if (!l.back && d < 1900) { h.strokeStyle = '#fff'; h.lineWidth = 2; h.beginPath(); h.arc(l.x, l.y, 7, 0, 7); h.moveTo(p.x, p.y); h.lineTo(l.x, l.y); h.stroke(); } } }
    else { let x = p.x - W / 2, y = p.y - H / 2; if (p.back) { x = -x; y = -y; } const a = Math.atan2(y, x), R = Math.min(W, H) * .36; h.save(); h.translate(W / 2 + Math.cos(a) * R, H / 2 + Math.sin(a) * R); h.rotate(a); h.globalAlpha = clamp(1.2 - d / 3000, .3, 1); h.beginPath(); h.moveTo(13, 0); h.lineTo(-5, -7); h.lineTo(-5, 7); h.fill(); h.restore(); }
  }
  { const r = rings[run.ring + run.missed]; if (r) { const p = proj(r.pos), d = r.pos.distanceTo(P.pos); h.fillStyle = '#fff'; F(16); if (!p.back && p.x > 20 && p.x < W - 20 && p.y > 20 && p.y < H - 20) h.fillText((d | 0) + ' m', p.x, p.y - clamp(D.ring * H / (d * 1.2), 14, H * .3) - 8); else { let x = p.x - W / 2, y = p.y - H / 2; if (p.back) { x = -x; y = -y; } const a = Math.atan2(y, x), R = Math.min(W, H) * .3; h.save(); h.translate(W / 2 + Math.cos(a) * R, H / 2 + Math.sin(a) * R); h.rotate(a); h.beginPath(); h.moveTo(20, 0); h.lineTo(-9, -12); h.lineTo(-9, 12); h.fill(); h.restore(); } } }
  for (const m of msls) if (m.foe && !m.lost) { const p = proj(m.pos); if (!p.back) { h.strokeStyle = HOT; h.lineWidth = 3; h.beginPath(); h.moveTo(p.x, p.y - 13); h.lineTo(p.x + 13, p.y); h.lineTo(p.x, p.y + 13); h.lineTo(p.x - 13, p.y); h.closePath(); h.stroke(); } }
  F(20, 800); for (const o of pops) { o.t -= dt; const p = proj(o.p); if (p.back) continue; h.globalAlpha = clamp(o.t, 0, 1); h.fillStyle = '#fff'; h.fillText(o.s, p.x, p.y - (1.4 - o.t) * 34); } h.globalAlpha = 1; pops = pops.filter(o => o.t > 0);
  if (!TOUCH) { if (ptr.on) { const x = W / 2 + ptr.x * H * .5, y = H / 2 - ptr.y * H * .5; h.strokeStyle = 'rgba(255,255,255,.75)'; h.lineWidth = 1.5; h.beginPath(); h.arc(x, y, 5, 0, 7); h.stroke(); } if (!S.first) radar(h, 100, H - 104, 78); } else radar(h, 66, 150, 46);
}
const PXX = Math.PI / 2;
function radar(c, x, y, r) { c.save(); c.shadowBlur = 0; c.translate(x, y); c.fillStyle = 'rgba(9,26,48,.5)'; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.strokeStyle = 'rgba(217,248,255,.45)'; c.lineWidth = 1.2; for (const k of [1, .5]) { c.beginPath(); c.arc(0, 0, r * k, 0, 7); c.stroke(); } c.beginPath(); c.moveTo(0, 0); c.lineTo(-r * .5, -r * .85); c.moveTo(0, 0); c.lineTo(r * .5, -r * .85); c.stroke();
  const cs = Math.cos(P.yaw), sn = Math.sin(P.yaw), dot = (p, col, s) => { let a = p.x - P.pos.x, b = p.z - P.pos.z, u = (a * cs - b * sn) / 2600, v = (a * sn + b * cs) / 2600; const l = Math.hypot(u, v); if (l > .96) { u *= .96 / l; v *= .96 / l; } c.fillStyle = col; c.beginPath(); c.arc(u * r, v * r, s, 0, 7); c.fill(); };
  for (const e of foes) dot(e.pos, e === S.tgt ? HOT : '#ffd2a8', e.type === 'bomber' || e.part ? 5 : 3.4); for (const m of msls) dot(m.pos, m.foe ? '#ff2f2f' : '#fff', 2); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -7); c.lineTo(5, 5); c.lineTo(-5, 5); c.fill(); c.restore(); }
function drawPit() { const { ctx: c, tex } = pit.userData; c.fillStyle = '#04121c'; c.fillRect(0, 0, 768, 256); c.textAlign = 'center'; c.font = '700 22px Oxanium,sans-serif';
  c.fillStyle = '#8dffc0'; c.fillText('ARMAMENT', 128, 34); c.font = '800 74px Oxanium,sans-serif'; c.fillStyle = P.msl ? '#fff' : HOT; c.fillText(P.msl, 128, 122); for (let i = 0; i < 8; i++) { c.fillStyle = i < P.msl ? '#8dffc0' : '#17333a'; c.fillRect(30 + i * 25, 145, 18, 34); } c.fillStyle = S.lock >= 1 && S.tgt ? HOT : '#33606a'; c.fillRect(30, 198, 196, 34); c.fillStyle = '#fff'; c.font = '700 22px Oxanium,sans-serif'; c.fillText(S.lock >= 1 && S.tgt ? 'LOCK' : 'SEARCH', 128, 222);
  radar(c, 384, 128, 112); c.save(); c.beginPath(); c.rect(524, 12, 232, 232); c.clip(); c.translate(640, 128); c.rotate(P.roll); const y = P.pitch * 150; c.fillStyle = '#2f7fc4'; c.fillRect(-250, -400 + y, 500, 400); c.fillStyle = '#7c5233'; c.fillRect(-250, y, 500, 400); c.fillStyle = '#fff'; c.fillRect(-250, y - 1.5, 500, 3); for (let i = -4; i < 5; i++) if (i) c.fillRect(-26, y + i * 26, 52, 2); c.restore(); c.fillStyle = '#ffd34d'; c.fillRect(580, 125, 36, 6); c.fillRect(664, 125, 36, 6); c.fillRect(637, 125, 6, 6); tex.needsUpdate = true; }
const cache = {}; const put = (id, v) => { if (cache[id] !== v) { cache[id] = v; $(id).textContent = v; } }, bar = (id, v) => { $(id).firstElementChild.style.transform = `scaleX(${clamp(v, 0, 1)})`; };
$('pips').innerHTML = '<b></b>'.repeat(8);
function drawUi(dt) { put('score', S.score.toLocaleString()); put('combo', S.combo > 1 ? `×${S.combo} コンボ` : ''); const n = foes.filter(e => !e.part).length; put('wave', M.endless ? (S.wave ? `ウェーブ ${S.wave}　残り ${n + (fort && !fort.dying ? 1 : 0)}` : '') : `${M.goal}　${M.left(run, ctx)}`); const tl = M.time && !S.done ? Math.max(0, M.time * D.time - run.t) : -1; put('time', tl < 0 ? '' : `残り ${tl / 60 | 0}:${String(tl % 60 | 0).padStart(2, '0')}`); $('time').classList.toggle('hot', tl >= 0 && tl < 20); $('hurt').style.opacity = lite ? fin.uniforms.uHurt.value : 0; put('hpn', Math.ceil(P.hp) + ''); bar('hp', P.hp / 100); $('hp').classList.toggle('low', P.hp < 35); bar('bst', P.boost);[...$('pips').children].forEach((b, i) => b.classList.toggle('e', i >= P.msl)); const b = !!fort && !fort.dying; $('boss').hidden = !b; if (b) $('boss').querySelector('i').style.transform = `scaleX(${foes.filter(e => e.part).reduce((a, e) => a + e.hp, 0) / S.bossMax})`; const w = msls.some(m => m.foe && !m.lost); $('warn').hidden = !w; if (w && S.t - (S.wt || 0) > .32) { S.wt = S.t; Au.sfx('warn'); } if (msgT > 0 && (msgT -= dt) <= 0) $('msg').classList.remove('on'); }

/* ---------- 進行 ---------- */
function clearAll() { foes.forEach(drop); foes = []; msls.forEach(m => { scene.remove(m.obj); m.rib.dispose(); }); msls = []; ribs.forEach(r => r.dispose()); ribs = []; later = []; pops = []; if (fort) scene.remove(fort.obj); fort = null; rings.forEach(r => scene.remove(r.m)); rings = []; shots.L.length = foeShots.L.length = 0; for (const q of fx.L) q.life = 0; }
/* ---------- ミッション ---------- */
const ctx = { get D() { return D; }, dt: 0, form, spawnFort, count: t => foes.filter(e => !e.dead && (t ? e.type === t : !e.part)).length, makeRings, fail: r => { finish(false, r); return false; } };
const ringGeo = new THREE.TorusGeometry(1, .045, 8, 40), ringMat = [new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 1.5, .35), fog: false }), new THREE.MeshBasicMaterial({ color: new THREE.Color(.5, .95, 1.3) })];
function makeRings(n) { let a = P.yaw, p = P.pos.clone(), last = p.clone(); for (let i = 0; i < n; i++) { a += i ? rnd(.55) : 0; const L = i ? 720 : 1000, q = V(p.x - Math.sin(a) * L, 0, p.z - Math.cos(a) * L); let top = 0; for (let t = .3; t <= 1.35; t += .15) top = Math.max(top, heightAt(p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t)); if (top > 520 && i < 90) { a += .7; const r = V(p.x - Math.sin(a) * L, 0, p.z - Math.cos(a) * L); q.copy(r); top = 0; for (let t = .3; t <= 1.35; t += .15) top = Math.max(top, heightAt(p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t)); }
    q.y = clamp(Math.max(top + 120, last.y + rnd(130)), Math.max(130, last.y - 260), last.y + 330); q.y = Math.max(q.y, top + 95); const m = new THREE.Mesh(ringGeo, ringMat[1]); m.position.copy(q); m.scale.setScalar(D.ring); m.lookAt(last); scene.add(m); rings.push({ pos: q, m, n: q.clone().sub(last).normalize() }); last = q; p = q; } }
function updRings() { const i = run.ring + run.missed, r = rings[i]; rings.forEach((o, k) => { o.m.visible = k >= i && k < i + 4; o.m.material = ringMat[k === i ? 0 : 1]; }); if (!r) return; r.m.rotation.z += .01; const d = P.pos.clone().sub(r.pos), s = d.dot(r.n), rad = Math.sqrt(Math.max(0, d.lengthSq() - s * s)); if (s > 0 && r.s <= 0) { if (rad < D.ring * 1.12) { run.ring++; S.score += 200; Au.sfx('lock'); pops.push({ p: r.pos.clone().addScaledVector(P.f, 200), t: 1.2, s: '+200' }); fx.emit(r.pos, ZERO, { c: [4, 1.6, .5], life: .5, s0: D.ring, s1: D.ring * 2, kind: 2, add: 1, a: .8 }); } else if (rad < 600) { run.missed++; say('ミス', '次のリングへ', .9); } r.s = 1; if (run.ring + run.missed >= rings.length) makeRings(12 - run.ring); } else r.s = s; }
function finish(win, why) { if (S.done) return; S.done = { win, why, t: win ? 2.8 : 2.2 }; if (win) { say('ミッション成功', '', 3); Au.sfx('wave'); } else if (!S.over) say(why, '', 2.4); }
const starOf = () => P.hp >= 70 ? 3 : P.hp >= 35 ? 2 : 1, STAR = n => '★'.repeat(n) + '☆'.repeat(3 - n), sKey = (m = M) => m.id + '_' + S.diff;
function updMission(dt) { ctx.dt = dt; run.t += dt; if (S.done) { if ((S.done.t -= dt) <= 0) mode('over'); return; } if (rings.length) updRings();
  if (M.endless) { if (!foes.length && !fort) { if (S.next <= 0) { S.next = 3.2; if (S.wave) { P.hp = Math.min(100, P.hp + 30); if (S.wave % 5) say('空域制圧', '機体を30回復', 2); } } else if ((S.next -= dt) <= 0) nextWave(); } return; }
  if (S.next > 0) { if ((S.next -= dt) <= 0) M.init(ctx, run); return; } if (M.tick(ctx, run)) finish(true); else if (M.time && run.t > M.time * D.time) finish(false, '時間切れ'); }

function start() { D = DIFF[S.diff]; M = MISSIONS[S.mis]; run = { kill: {}, t: 0, ring: 0, missed: 0 }; Au.initAudio(); Au.setMute(S.mute); Au.suspend(false); Au.sfx('ui'); clearAll(); Object.assign(P, { yaw: .35, pitch: 0, roll: 0, yr: 0, pr: 0, sp: D.sp, hp: 100, boost: 1, msl: 8, reload: 0, rollT: 0, slide: 0, crash: 0 }); P.pos.set(0, 480, 0); Object.assign(S, { score: 0, combo: 1, comboT: 0, wave: 0, next: 1.6, kills: 0, done: null, idle: 0, tgt: null, lock: 0, hurt: 0, shake: 0, over: 0, mix: S.first ? 1 : 0 }); camF.set(-Math.sin(.35), 0, -Math.cos(.35)); tips.forEach(r => r.d = null); ptr.on = false; for (const k in K) K[k] = 0; mode('play'); say(M.name, M.tip, 2.6); }
function mode(m) { S.mode = m; warm = Math.max(warm, performance.now() + 1500); $('title').hidden = m !== 'title' || S.sel; $('sel').hidden = m !== 'title' || !S.sel; $('panel').hidden = m !== 'pause' && m !== 'over'; $('ui').hidden = m === 'title'; $('touch').hidden = !TOUCH || m !== 'play'; document.body.style.cursor = m === 'play' && !TOUCH ? 'none' : ''; Au.intense.v = m === 'play' ? 1 : 0;
  if (m === 'title') { clearAll(); $('best').textContent = S.best ? `最高得点 ${S.best.toLocaleString()}` : ''; P.hp = 100; S.over = 0; P.sp = 200; P.pitch = 0; P.yaw = .35; P.roll = 0; P.pos.set(0, 420, 0); tips.forEach(r => r.d = null); }
  if (m === 'pause') { $('pt').textContent = '一時停止'; $('pp').textContent = `スコア ${S.score.toLocaleString()}　撃墜 ${S.kills}`; $('again').textContent = '続ける'; $('retry').hidden = false; $('star').textContent = ''; Au.suspend(true); }
  if (m === 'over') { $('msg').classList.remove('on'); const w = S.done?.win, nb = M.endless && S.score > S.best; if (nb) { S.best = S.score; store.set('best', S.best); } $('pt').textContent = w ? 'ミッション成功' : S.done?.why || '撃墜された'; let s = '';
    if (w) { const n = starOf(); s = STAR(n); if (n > (S.stars[sKey()] || 0)) { S.stars[sKey()] = n; store.set('stars', S.stars); } } $('star').textContent = s; const nx = w && MISSIONS[S.mis + 1];
    $('pp').textContent = `${M.name}（${D.name}）　スコア ${S.score.toLocaleString()}　撃墜 ${S.kills}${M.endless ? `　ウェーブ ${S.wave}` : ''}${nb ? '　最高得点を更新' : ''}${w ? `　残り体力 ${Math.ceil(P.hp)}` : ''}`; $('again').textContent = nx ? '次のミッションへ' : 'もう一度'; $('again').dataset.next = nx ? 1 : ''; $('retry').hidden = !nx; } }
const cards = () => { $('cards').innerHTML = MISSIONS.map((m, i) => `<button class="card" data-i="${i}" aria-pressed="${i === S.mis}"><b>${m.name}</b><span>${m.goal}</span><em class="n">${m.endless ? (S.best ? '最高 ' + S.best.toLocaleString() : '記録なし') : STAR(S.stars[sKey(m)] || 0)}</em></button>`).join(''); $('diffs').innerHTML = Object.entries(DIFF).map(([k, d]) => `<button data-d="${k}" aria-pressed="${k === S.diff}">${d.name}</button>`).join(''); $('dnote').textContent = DIFF[S.diff].note; };
const sel = b => { S.sel = b; cards(); if (S.mode === 'title') { $('title').hidden = b; $('sel').hidden = !b; } else mode('title'); };
$('cards').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.mis = +b.dataset.i; store.set('mis', S.mis); Au.sfx('ui'); cards(); $('cards').children[S.mis].focus(); }; $('cards').ondblclick = () => start();
$('diffs').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.diff = b.dataset.d; store.set('diff', S.diff); Au.sfx('ui'); cards(); };
const QN = { auto: '自動', lite: '軽い', high: 'きれい' };
function opts() { $('tEasy').textContent = '操作：' + (S.easy ? 'かんたん' : '手動'); $('tQ').textContent = '画質：' + QN[quality] + (quality === 'auto' ? (lite ? '（軽い）' : '（きれい）') : ''); $('pad').querySelector('.f').hidden = S.easy;
  $('keys').innerHTML = (TOUCH ? [['左側をドラッグ', '旋回・上昇・下降'], ...(S.easy ? [['機関砲', '自動で撃つ']] : []), ['右側のボタン', 'ミサイル・加速・ロール回避']] : S.easy ? [['マウス / 矢印キー', '機体を動かす'], ['Space / クリック', 'ミサイル（赤い枠でロック）'], ['機関砲', '敵に向くと自動で撃つ'], ['Shift', '加速'], ['Q / E', 'ロールで回避'], ['V', '1人称と3人称の切り替え'], ['P', '一時停止']] : [['マウス / WASD', '旋回・上昇・下降'], ['左クリック / Space', '機関砲'], ['右クリック / F', '誘導ミサイル'], ['Shift / X', '加速 / 減速'], ['Q / E', 'ロールで回避'], ['V', '1人称と3人称の切り替え'], ['C 長押し', '後ろを見る'], ['P・M・I', '一時停止・消音・上下反転']]).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join(''); }
$('tEasy').onclick = () => { S.easy = !S.easy; store.set('easy', S.easy); Au.sfx('ui'); opts(); };
$('tQ').onclick = () => { quality = { auto: 'lite', lite: 'high', high: 'auto' }[quality]; store.set('quality', quality); const b = quality === 'lite' || quality === 'auto' && WEAK; if (b !== lite) setLite(b); slow = cnt = acc = 0; stuck = false; gain = []; opts(); };
$('toSel').onclick = () => { Au.initAudio(); Au.sfx('ui'); sel(true); }; $('back').onclick = () => sel(false); $('retry').onclick = () => start();
const pause = () => { if (S.mode === 'play' && !S.over) mode('pause'); else if (S.mode === 'pause') { Au.suspend(false); for (const k in K) K[k] = 0; mode('play'); } };
const viewTxt = () => { const n = S.first ? '1人称' : '3人称'; $('bView').textContent = n; $('tView').textContent = '視点：' + n; }, view = () => { S.first = !S.first; store.set('first', S.first); viewTxt(); Au.sfx('ui'); }; viewTxt();
$('start').onclick = start; $('tView').onclick = view; $('bView').onclick = e => { view(); e.currentTarget.blur(); }; $('bPause').onclick = e => { pause(); e.currentTarget.blur(); }; $('again').onclick = () => { if (S.mode === 'pause') return pause(); if ($('again').dataset.next) { S.mis++; store.set('mis', S.mis); } start(); }; $('quit').onclick = () => { Au.suspend(false); sel(true); };
addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey) return; const c = e.code; if (S.mode === 'play' && /^(Space|Arrow|Shift|Tab)/.test(c)) e.preventDefault(); if (e.repeat) return; K[c] = 1; if (/^(Arrow|Key[WASD]$)/.test(c)) ptr.on = false; if (c === 'KeyV' && S.mode !== 'over') view(); if (c === 'KeyP' || c === 'Escape') pause(); if (c === 'KeyM') { S.mute = !S.mute; store.set('mute', S.mute); Au.setMute(S.mute); if (S.mode === 'play') say(S.mute ? '消音' : '音を再生', '', .8); } if (c === 'KeyI') { S.inv = !S.inv; store.set('inv', S.inv); if (S.mode === 'play') say(S.inv ? '上下反転：入' : '上下反転：切', '', .8); } if (S.mode === 'play') { if (c === 'KeyF') fireMsl(); if (c === 'KeyQ') roll(-1); if (c === 'KeyE') roll(1); } });
addEventListener('keyup', e => K[e.code] = 0); addEventListener('blur', () => { for (const k in K) K[k] = 0; if (S.mode === 'play' && !S.test) pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && S.mode === 'play' && !S.test) pause(); }); addEventListener('contextmenu', e => e.preventDefault());
addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || Math.abs(e.movementX) + Math.abs(e.movementY) < 2) return; ptr.on = true; ptr.x = clamp((e.clientX - W / 2) / (H * .5), -1, 1); ptr.y = clamp((H / 2 - e.clientY) / (H * .5), -1, 1); });
addEventListener('mousedown', e => { if (S.mode !== 'play' || TOUCH || e.target.closest('button')) return; if (e.button === 0) K.mouse = 1; if (e.button === 2) fireMsl(); }); addEventListener('mouseup', e => { if (e.button === 0) K.mouse = 0; });
{ const s = $('stick'), kn = $('knob'); let id = null, ox, oy; s.onpointerdown = e => { id = e.pointerId; s.setPointerCapture(id); ox = e.clientX; oy = e.clientY; stick.on = true; stick.x = stick.y = 0; kn.hidden = false; kn.style.left = ox + 'px'; kn.style.top = oy + 'px'; kn.firstChild.style.transform = ''; }; s.onpointermove = e => { if (e.pointerId !== id) return; let x = (e.clientX - ox) / 56, y = (e.clientY - oy) / 56; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = -y; kn.firstChild.style.transform = `translate(${x * 46}px,${y * 46}px)`; }; s.onpointerup = s.onpointercancel = () => { id = null; stick.on = false; stick.x = stick.y = 0; kn.hidden = true; };
  for (const b of $('pad').children) { const k = b.dataset.k; b.onpointerdown = e => { b.setPointerCapture(e.pointerId); if (k === 'msl') fireMsl(); else if (k === 'roll') roll(stick.x < 0 ? -1 : 1); else K[k] = 1; }; b.onpointerup = b.onpointercancel = () => K[k] = 0; } }

function step(dt) {
  S.t += dt; frameN++; const play = S.mode === 'play';
  if (S.mode === 'title') { P.roll = Math.sin(S.t * .5) * .22; P.f.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); P.vel.copy(P.f).multiplyScalar(110); P.pos.addScaledVector(P.vel, dt); P.pos.y = damp(P.pos.y, Math.max(420, heightAt(P.pos.x - 200, P.pos.z - 500) + 190, heightAt(P.pos.x, P.pos.z) + 190), .8, dt); eul.set(.02, P.yaw, P.roll); P.q.setFromEuler(eul); }
  if (play && !S.over) { control(dt); weapons(dt); S.comboT -= dt; if (S.comboT < 0) S.combo = 1; }
  if (play) { updFoes(dt); updMsl(dt); updShots(dt);
    for (const l of later) if ((l.t -= dt) <= 0) { l.done = true; l.f(); } later = later.filter(l => !l.done);
    if (S.over) { S.over += dt; P.vel.y -= 30 * dt; P.pos.addScaledVector(P.vel, dt * .5); } updMission(dt); }
  for (const r of ribs) r.k -= dt * .3; ribs = ribs.filter(r => r.k > .01 || (r.dispose(), false));
  jet.position.copy(P.pos); jet.quaternion.copy(P.q); const fl = jet.userData.flame.uniforms; fl.p.value = clamp((P.sp - 100) / 200, .15, 1.25); fl.t.value = foeFlameMat.uniforms.t.value = S.t;
  tips.forEach((r, i) => { r.push(V((i ? -1 : 1) * 7.4, .12, 6).applyQuaternion(P.q).add(P.pos)); r.k = S.over ? r.k * .97 : damp(r.k, clamp(Math.abs(P.yr) * .6 + Math.abs(P.pr) * .5 + (P.boosting || P.rollT ? .45 : .06), 0, .7), 4, dt); });
  fx.update(dt); flash.intensity *= Math.exp(-7 * dt); S.hurt = Math.max(0, S.hurt - dt * 1.4); fin.uniforms.uHurt.value = Math.max(S.hurt, P.hp < 35 && play ? .22 + .1 * Math.sin(S.t * 5) : 0); fin.uniforms.uTm.value = S.t % 10;
  camera(dt); world.update(cam.position, S.t); sun.position.copy(P.pos).addScaledVector(SUN, 60); sun.target.position.copy(P.pos); Au.engine(play && !S.over, P.sp, P.boosting ? 1 : 0);
}
let stuck = false, gain = [], pitOn = false,  // stuck: 解像度を下げても速くならない環境
   prev = performance.now(), slow = 0, cnt = 0, acc = 0;
function frame(now) {
  requestAnimationFrame(frame); const raw = (now - prev) / 1000, dt = Math.min(.05, raw); prev = now; const live = S.mode === 'title' || S.mode === 'play'; if (live) step(dt);
  if (!live && S.mode === 'over') { S.t += dt; fx.update(dt); world.update(cam.position, S.t); }
  if (pit.visible && (frameN % (lite ? 8 : 5) === 0 || !pitOn)) drawPit(); pitOn = pit.visible; draw(); drawHud(dt); if (S.mode === 'play') drawUi(dt);
  if (raw < .2 && now > warm) { acc += raw; if (++cnt === 60) { const f = 60 / acc; S.fps = f; if (f < (lite ? 40 : 44)) slow++; else slow = 0; if (slow >= 2) { slow = 0; if (!lite && quality === 'auto') { setLite(true); opts(); } else if (!stuck && pr > (lite ? .5 : .7)) { gain.push(f); if (gain.length > 2 && f < gain[0] * 1.12) { stuck = true; pr = Math.min(devicePixelRatio, lite ? .9 : [1, 1, 1.75][Q]); } else pr = Math.max(lite ? .5 : .7, pr * .84); resize(); } } cnt = acc = 0; } }
}
addEventListener('beforeunload', () => renderer.dispose()); if (location.hostname === '127.0.0.1' || location.hostname === 'localhost') window.__g = { draw, setLite, lite: () => lite, rings: () => rings, run: () => run, lead, fireMsl, S, P, K, step, foes: () => foes, fort: () => fort, start, nextWave, hurtFoe, view, renderer, cam, pr: () => pr, scene };
if (lite) setLite(true); opts(); mode('title'); step(.016); draw(); $('load').hidden = true; requestAnimationFrame(frame);
