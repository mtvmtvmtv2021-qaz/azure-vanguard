// 機体とコックピットの形
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, OUT } from './world.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function panelTex() {   // 外板の継ぎ目・リベット・汚れ
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), r = rng(3);
  x.fillStyle = '#d4d4d4'; x.fillRect(0, 0, S, S);
  const cut = (X, Y, W, H, n) => { if (n && (W > 90 || H > 90)) { const k = .35 + r() * .3; if (W > H) { cut(X, Y, W * k, H, n - 1); cut(X + W * k, Y, W * (1 - k), H, n - 1); } else { cut(X, Y, W, H * k, n - 1); cut(X, Y + H * k, W, H * (1 - k), n - 1); } return; }
    const g = 214 + r() * 18 | 0; x.fillStyle = `rgb(${g},${g},${g})`; x.fillRect(X, Y, W, H); x.strokeStyle = 'rgba(60,66,78,.42)'; x.lineWidth = 1.4; x.strokeRect(X, Y, W, H);
    x.fillStyle = 'rgba(50,55,65,.5)'; for (let i = 8; i < W - 4; i += 13) { x.fillRect(X + i, Y + 5, 2, 2); x.fillRect(X + i, Y + H - 7, 2, 2); } };
  cut(0, 0, S, S, 7);
  for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(60,55,50,${r() * .07})`; x.fillRect(r() * S, r() * S, 2 + r() * 5, 30 + r() * 170); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t;
}
const tex = panelTex(), std = o => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, map: tex, bumpMap: tex, bumpScale: .3, metalness: .3, roughness: .56, ...o });
const glow = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), fog: false });
export const M = {
  hull: std({ color: 0xc3cdd8 }), under: std({ color: 0x8794a3 }), accent: std({ color: 0xf0482a, metalness: .2 }), navy: std({ color: 0x1f4c86 }),
  dark: std({ color: 0x23272d, metalness: .85, roughness: .38 }), missile: std({ color: 0xf4f4f4, metalness: .1 }),
  glass: new THREE.MeshStandardMaterial({ color: 0xd89a45, metalness: 1, roughness: .06, envMapIntensity: 1.5 }),
  foe: std({ color: 0x4a4650, metalness: .65 }), foe2: std({ color: 0x9c1f2c, metalness: .35 }), fort: std({ color: 0x5d6069, metalness: .6, roughness: .5 }),
  red: glow(5, .5, .25), amber: glow(3.2, 1.3, .3), green: glow(.3, 3, .7), white: glow(2.2, 2.2, 2.6), foeGlass: new THREE.MeshStandardMaterial({ color: 0x7a0d18, metalness: 1, roughness: .08 })
};

/* 部品を材質ごとにまとめて描画を軽くする */
class Kit {
  constructor() { this.b = {}; }
  add(g, mat, uvs = .07) {
    if (g.index) g = g.toNonIndexed(); const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { const side = Math.abs(n.getX(i)) > .75; uv[i * 2] = (side ? p.getY(i) : p.getX(i)) * uvs + .37; uv[i * 2 + 1] = p.getZ(i) * uvs; }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', p); o.setAttribute('normal', n); o.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); (this.b[mat] ||= []).push(o); return this;
  }
  // 断面 [z, 半幅, 上, 下, y, 角ばり]
  loft(S, mat, x = 0, n = 28, uvs) {
    const P = [], I = [];
    S.forEach(([z, w, t, b, y = 0, e = 2.2]) => { for (let i = 0; i < n; i++) { const a = i / n * 6.2832, c = Math.cos(a), s = Math.sin(a), f = v => Math.sign(v) * Math.pow(Math.abs(v), 2 / e); P.push(x + f(c) * w, y + f(s) * (s > 0 ? t : b), z); } });
    for (let k = 0; k < S.length - 1; k++) for (let i = 0; i < n; i++) { const a = k * n + i, b = k * n + (i + 1) % n; I.push(a, b, a + n, b, b + n, a + n); }
    for (const k of [0, S.length - 1]) for (let i = 1; i < n - 1; i++) k ? I.push(k * n, k * n + i, k * n + i + 1) : I.push(0, i + 1, i);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return this.add(g, mat, uvs);
  }
  // 翼：根元と先端 [x, y, 前縁z, 後縁z, 厚み]。s0,s1 で一部分だけ作れる
  wing(a, b, mat, s0 = 0, s1 = 1, fat = 1, uvs) {
    for (const m of [1, -1]) {
      const L = (k, s) => a[k] + (b[k] - a[k]) * s, nrm = V((b[0] - a[0]) * m, b[1] - a[1], 0).cross(V(0, 0, 1)).normalize(), pr = [[0, 0], [.1, .55], [.35, 1], [.75, .55], [1, .04]], ring = s => { const o = []; for (const [c, h] of pr) o.push([c, h]); for (let i = 3; i > 0; i--) o.push([pr[i][0], -pr[i][1]]); return o.map(([c, h]) => V(L(0, s) * m, L(1, s), L(2, s) + (L(3, s) - L(2, s)) * c).addScaledVector(nrm, h * L(4, s) * .5 * fat)); };
      const A = ring(s0), B = ring(s1), P = [], t = (...v) => v.forEach(p => P.push(p.x, p.y, p.z)), n = A.length;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; t(A[i], A[j], B[i]); t(A[j], B[j], B[i]); if (i && i < n - 1) { t(B[0], B[i], B[i + 1]); t(A[0], A[i + 1], A[i]); } }
      if (m < 0) for (let i = 0; i < P.length; i += 9) for (let k = 0; k < 3; k++) [P[i + 3 + k], P[i + 6 + k]] = [P[i + 6 + k], P[i + 3 + k]];
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); this.add(g, mat, uvs);
    } return this;
  }
  prim(g, mat, x, y, z, rx = 0, ry = 0, rz = 0) { g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1))); return this.add(g, mat); }
  both(f) { f(1); f(-1); return this; }
  done(shadow) { const g = new THREE.Group(); for (const k in this.b) { const m = new THREE.Mesh(mergeGeometries(this.b[k]), M[k]); m.castShadow = m.receiveShadow = !!shadow; g.add(m); } return g; }
}
const cyl = (a, b, h, n = 20, open) => new THREE.CylinderGeometry(a, b, h, n, 1, open), ball = r => new THREE.SphereGeometry(r, 10, 8), box = (a, b, c) => new THREE.BoxGeometry(a, b, c), PX = Math.PI / 2;

const flameMat = (c1, c2) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { p: { value: .5 }, t: { value: 0 }, a: { value: new THREE.Color(...c1) }, b: { value: new THREE.Color(...c2) } },
  vertexShader: `varying vec2 vU; varying float vR; uniform float p; void main(){ vU=uv; vec3 q=position; q.z*=.35+p*1.1; vec4 m=modelViewMatrix*vec4(q,1.); vR=abs(dot(normalize(normalMatrix*normal),normalize(-m.xyz))); gl_Position=projectionMatrix*m; }`,
  fragmentShader: `varying vec2 vU; varying float vR; uniform float p,t; uniform vec3 a,b; void main(){ float k=1.-vU.y; float d=.65+.35*sin(k*34.-t*50.); float f=pow(1.-k,1.7)*pow(vR,1.4)*d*(.8+.2*sin(t*91.)); gl_FragColor=vec4(mix(a,b,smoothstep(0.,.55,k))*f*(1.2+p*2.4),1.);${OUT} }`
});
function flame(r, len, mat) { const g = new THREE.CylinderGeometry(r, r * .12, len, 18, 12, true); g.rotateX(-PX).translate(0, 0, len / 2); return new THREE.Mesh(g, mat); }

export function missileModel() {
  const k = new Kit(); k.prim(cyl(.16, .16, 2.5, 12), 'missile', 0, 0, 0, PX).prim(new THREE.ConeGeometry(.16, .6, 12), 'dark', 0, 0, -1.55, -PX);
  k.wing([.1, 0, .6, 1.2, .04], [.5, 0, .95, 1.25, .02], 'accent').wing([.1, 0, -.6, -.2, .04], [.35, 0, -.35, -.15, .02], 'dark'); return k.done();
}
export function playerJet() {
  const k = new Kit();
  k.loft([[-11, .02, .02, .02, -.12], [-10.2, .26, .2, .18, -.1], [-9, .55, .42, .36, -.05], [-7.4, .85, .7, .54, 0], [-5.6, 1.08, .95, .68, .05, 2.5], [-3.6, 1.4, 1.05, .8, .1, 2.7], [-1.5, 1.95, 1.05, .86, .1, 2.9], [1.5, 2.2, 1, .86, .1, 3], [4.5, 2.1, .85, .78, .1, 3], [7, 1.75, .62, .62, .08, 3], [8.4, 1.5, .4, .42, .06, 3]], 'hull');
  k.loft([[-7.6, .08, .06, .1, .55], [-6.9, .42, .5, .2, .6], [-5.7, .6, .82, .3, .68], [-4.3, .6, .84, .3, .74], [-2.8, .46, .55, .3, .8], [-1.2, .14, .1, .2, .95]], 'glass');
  k.loft([[-1.8, .2, .25, .2, .95], [0, .5, .42, .3, .9], [4, .42, .32, .3, .8], [8, .12, .1, .2, .55]], 'navy');
  k.both(s => { k.loft([[-4.3, .5, .55, .55, -.05, 5], [-2, .66, .68, .7, -.08, 5], [2, .7, .7, .7, -.05, 4], [6, .4, .4, .5, 0, 3]], 'under', s * 1.75); k.loft([[-4.36, .42, .46, .46, -.05, 5], [-4.3, .42, .46, .46, -.05, 5]], 'dark', s * 1.75);
    k.prim(cyl(.86, .7, 2, 24, true), 'dark', s * .95, .08, 8.9, -PX).prim(cyl(.9, .9, .3, 24, true), 'hull', s * .95, .08, 8, PX);
    for (const x of [3.3, 4.7]) { k.prim(box(.12, .35, 1.8), 'under', s * x, -.2, 3.2).prim(cyl(.15, .15, 3, 12), 'missile', s * x, -.48, 3, PX).prim(new THREE.ConeGeometry(.15, .6, 12), 'accent', s * x, -.48, 1.2, -PX); }
    k.prim(ball(.11), s > 0 ? 'green' : 'red', s * 7.42, .12, 5.1).prim(ball(.1), 'white', s * 2.7, 3.75, 9.6); });
  const W = [[1.6, .1, -2.2, 6.4, .36], [7.4, .12, 4.4, 6.5, .08]], T = [[1.6, .5, 4.8, 8.8, .26], [2.75, 3.7, 8, 9.7, .07]], H = [[1.5, .05, 6.9, 9.8, .2], [4.5, 0, 9.2, 10.8, .06]];
  k.wing([.7, .2, -7.2, -2, .2], [2, .12, -1.9, -1.2, .16], 'hull').wing(...W, 'hull').wing(...W, 'navy', .62, .72, 1.12).wing(...W, 'accent', .86, 1.005, 1.12).wing(...T, 'hull').wing(...T, 'accent', .72, 1.005, 1.15).wing(...T, 'navy', .5, .66, 1.12).wing(...H, 'hull').wing(...H, 'navy', .8, 1.005, 1.15);
  const g = k.done(true), fm = flameMat([1.2, 2.2, 6], [5, 1.6, .5]); g.userData.flame = fm;
  for (const s of [1, -1]) { const f = flame(.68, 8, fm); f.position.set(s * .95, .08, 9.2); g.add(f); const d = new THREE.Mesh(new THREE.CircleGeometry(.66, 20), M.amber); d.position.set(s * .95, .08, 9.1); g.add(d); } return g;
}
const foeFlame = flameMat([6, 1.2, 2], [4, .4, .3]); foeFlame.uniforms.p.value = .7;
export const foeFlameMat = foeFlame;
const protos = {};
export function foe(type) { return (protos[type] ||= build[type]()).clone(); }
const fl = (g, r, l, ...p) => { const f = flame(r, l, foeFlame); f.position.set(...p); g.add(f); };
const build = {
  drone() { const k = new Kit(); k.loft([[-4.6, .05, .05, .05], [-3, .8, .4, .3], [-.5, 1.5, .75, .5, 0, 2.6], [2, 1.3, .6, .45, 0, 2.8], [3.6, .7, .35, .3]], 'foe'); const W = [[1, 0, -2.4, 3, .4], [7.2, .5, 3.2, 4.6, .08]]; k.wing(...W, 'foe').wing(...W, 'foe2', .7, 1.005, 1.15).wing([6.9, .4, 3, 4.6, .1], [7.6, 1.9, 4.2, 5, .04], 'foe2').prim(ball(.42), 'red', 0, .28, -2.7).both(s => k.prim(box(1.6, .1, .12), 'red', s * 3.2, .3, .2, 0, -s * .7)); const g = k.done(); fl(g, .5, 5, 0, 0, 3.5); return g; },
  fighter() { const k = new Kit(); k.loft([[-10, .03, .03, .03, -.2], [-8, .6, .5, .4, -.1], [-5, 1, 1, .7], [-1, 1.8, 1.05, .85, 0, 2.8], [4, 2, .9, .8, 0, 3], [8, 1.4, .5, .5]], 'foe').loft([[-7, .1, .1, .1, .4], [-5.6, .5, .75, .2, .55], [-3.6, .5, .75, .2, .7], [-1.5, .15, .1, .2, .85]], 'foeGlass');
    const W = [[1.5, 0, .6, 6.6, .38], [7.6, .2, -2.6, .1, .08]], T = [[1.4, .5, 5, 8.4, .24], [3, 3.6, 7.8, 9.4, .06]]; k.wing(...W, 'foe').wing(...W, 'foe2', .78, 1.005, 1.15).wing(...T, 'foe2').wing([1, .1, -5.4, -3.4, .16], [3.6, .3, -4, -3.1, .05], 'foe2').wing([1.4, 0, 6.6, 9, .18], [4, 0, 8.6, 9.8, .05], 'foe').both(s => k.prim(cyl(.78, .62, 1.6, 20, true), 'dark', s * .85, 0, 8.6, -PX).prim(ball(.16), 'red', s * 7.7, .2, -1.4)); const g = k.done(); fl(g, .6, 7, .85, 0, 9); fl(g, .6, 7, -.85, 0, 9); return g; },
  bomber() { const k = new Kit(); k.loft([[-24, .4, .3, .4, -.6], [-22, 2, 1.5, 1.6, -.3], [-16, 3.1, 2.9, 2.6, 0, 2.6], [6, 3.2, 3, 2.7, 0, 2.6], [18, 1.9, 2, 1.6, .6], [26, .5, .6, .5, 1.4]], 'foe', 0, 32, .06).loft([[-22.4, .8, .3, .2, .9], [-20.6, 1.5, 1, .2, 1.1], [-17.5, 1.3, .9, .3, 2]], 'foeGlass');
    const W = [[2.6, .4, -10, 5, 1.5], [29, 1.6, 7, 11.5, .3]]; k.wing(...W, 'foe', 0, 1, 1, .06).wing(...W, 'foe2', .84, 1.005, 1.1).wing([.6, 2, 15, 24, .7], [.8, 11, 22, 26.5, .2], 'foe2').wing([1, 1.4, 18, 24, .5], [10.5, 2, 23, 26, .15], 'foe')
      .both(s => { for (const [x, z] of [[9, -5], [17.5, 0]]) k.loft([[z - 2.4, 1.2, 1.2, 1.2, -.9], [z, 1.5, 1.5, 1.5, -.9], [z + 5, 1.1, 1.1, 1.1, -.7]], 'dark', s * x).prim(cyl(1, 1, .1), 'red', s * x, -.8, z + 5.05, PX); k.prim(ball(.4), 'red', s * 29, 1.6, 9); }).prim(ball(1.1), 'foe2', 0, 3, -8).prim(cyl(.14, .14, 4, 8), 'dark', 0, 3.4, -10.4, PX).prim(ball(1), 'foe2', 0, -2.7, 0); const g = k.done(); for (const [x, z] of [[9, 0], [17.5, 5]]) for (const s of [1, -1]) fl(g, 1, 9, s * x, -.8, z); return g; },
  fort() { const k = new Kit(), u = .025; k.loft([[-95, 1, 1, 1, -2], [-88, 9, 5, 6, -1, 3], [-60, 17, 11, 13, 0, 4], [30, 21, 13, 15, 0, 4], [70, 14, 10, 10, 2, 4], [92, 6, 5, 4, 4, 3]], 'fort', 0, 32, u);
    const W = [[14, 0, -48, 46, 10], [130, 8, 28, 58, 2]]; k.wing(...W, 'fort', 0, 1, 1, u).wing(...W, 'foe2', .88, 1.003, 1.1).wing(...W, 'dark', .3, .34, 1.06).wing(...W, 'dark', .6, .63, 1.06).wing([9, 9, 48, 84, 4], [22, 46, 76, 95, 1], 'foe2', 0, 1, 1, u);
    k.loft([[-42, 6, 4, 2, 12, 4], [-34, 8, 13, 2, 12, 4], [-12, 7, 13, 2, 12, 4], [-4, 5, 6, 2, 12, 4]], 'dark').prim(box(17, 1.2, 14), 'amber', 0, 21, -26).prim(box(10, 5, 10), 'fort', 0, 27, -22).prim(cyl(.4, .4, 16, 8), 'dark', 0, 36, -20);
    k.both(s => { for (const [x, z] of [[44, -22], [84, 4]]) k.loft([[z - 14, 8, 8, 8, -7], [z, 10, 10, 10, -7], [z + 26, 7, 7, 7, -5]], 'dark', s * x, 24, .05).prim(new THREE.TorusGeometry(8, .7, 8, 28), 'red', s * x, -7, z - 14).prim(cyl(6.3, 6.3, .3, 24), 'red', s * x, -5, z + 26.2, PX);
      for (let z = -70; z < 60; z += 13) k.prim(box(.4, 1, 6), 'amber', s * (z < -55 ? 16.6 : 19.6), 2, z);
      for (const z of [-60, 10]) k.prim(ball(4), 'foe2', s * 10, 12, z).prim(cyl(.5, .5, 13, 8), 'dark', s * 10 - 1, 14, z - 7, PX).prim(cyl(.5, .5, 13, 8), 'dark', s * 10 + 1, 14, z - 7, PX); k.prim(ball(1.2), 'red', s * 130, 8, 42); });
    const g = k.done(), core = new THREE.Mesh(new THREE.IcosahedronGeometry(9, 2), glow(1.2, .3, .3)); core.position.set(0, -17, 0); core.name = 'core'; g.add(core); const ring = new THREE.Mesh(new THREE.TorusGeometry(12, 1.6, 10, 36), M.dark); ring.position.y = -14; ring.rotation.x = PX; g.add(ring);
    for (const [x, z] of [[44, 4], [84, 30]]) for (const s of [1, -1]) fl(g, 6, 45, s * x, -5, z); return g; }
};

/* 1人称のコックピット（目の位置が原点、近くが欠けないよう3倍サイズ） */
export function cockpit() {
  const g = new THREE.Group(), k = new Kit(), dk = new THREE.MeshStandardMaterial({ color: 0x1b1f25, roughness: .72, metalness: .3, side: THREE.DoubleSide }), tr = new THREE.MeshStandardMaterial({ color: 0x3a414c, roughness: .45, metalness: .7, side: THREE.DoubleSide });
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
  k.loft([[-4.3, 1.4, .3, .8, -1.25, 3], [-3.4, 1.95, .5, 1.2, -1.32, 3], [-2.65, 2.15, .46, 1.3, -1.4, 3.4]], 'dark'); const dash = k.done(); dash.children[0].material = dk; g.add(dash);
  const c = document.createElement('canvas'); c.width = 768; c.height = 256; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const sm = new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.5, 1.5, 1.5), fog: false });
  for (let i = 0; i < 3; i++) { const p = new THREE.PlaneGeometry(.72, .72), uv = p.attributes.uv; for (let j = 0; j < 4; j++) uv.setX(j, (uv.getX(j) + i) / 3); const x = (i - 1) * .9, ry = (1 - i) * .2, z = -2.55 + Math.abs(i - 1) * .1; add(p, sm, x, -1.27, z + .035, -.3, ry); add(box(.8, .8, .06), tr, x, -1.27, z, -.3, ry); }
  // キャノピー枠
  const arc = (r, z, sy, th) => { const o = add(new THREE.TorusGeometry(r, th, 8, 40, Math.PI), tr, 0, -1.15, z); o.scale.y = sy; return o; }; arc(2.15, -2.9, 1.22, .055); 
  const rail = s => { const c = new THREE.CatmullRomCurve3([V(s * 2.15, -1.15, -2.9), V(s * 2.3, -1.12, -1), V(s * 2.2, -1.1, 2)]); add(new THREE.TubeGeometry(c, 20, .09, 8), tr, 0, 0, 0); const n = new THREE.CatmullRomCurve3([V(s * 2.15, -1.2, -2.9), V(s * 1.4, -1.12, -4.2), V(0, -1.08, -5)]); add(new THREE.TubeGeometry(n, 20, .05, 8), tr, 0, 0, 0); add(box(.75, .3, 3.2), dk, s * 2, -1.95, -1.4); for (let i = 0; i < 9; i++) add(box(.09, .05, .09), i % 4 ? tr : (i % 8 ? M.amber : M.green), s * (1.78 + (i % 3) * .17), -1.78, -2.6 + (i / 3 | 0) * .3); }; rail(1); rail(-1);
  // HUDガラス
  const gl = new THREE.MeshStandardMaterial({ color: 0x9fe8ff, transparent: true, opacity: .05, metalness: 1, roughness: .05, side: THREE.DoubleSide, depthWrite: false }); add(new THREE.PlaneGeometry(1.35, 1.25), gl, 0, -.32, -3, -.22); for (const s of [1, -1]) add(box(.035, 1.3, .05), tr, s * .69, -.32, -3, -.22); add(box(1.2, .16, .5), dk, 0, -.98, -3);
  const st = new THREE.Group(); st.position.set(0, -2.6, -1.7); { const a = new THREE.Mesh(cyl(.06, .08, .9, 12), tr); a.position.y = .4; const b = new THREE.Mesh(cyl(.13, .1, .42, 12), dk); b.position.y = .95; const d = new THREE.Mesh(ball(.05), M.accent); d.position.set(0, 1.18, .05); st.add(a, b, d); } g.add(st);
  g.userData = { ctx: c.getContext('2d'), tex: t, stick: st }; return g;
}
