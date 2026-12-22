// 空・海・島・雲：世界の見た目と地形の高さ
import * as THREE from 'three';

export const TILE = 24000;               // この間隔で世界が繰り返す
export const SUN = new THREE.Vector3(-0.52, 0.30, -0.80).normalize();
const V3 = THREE.Vector3;

/* ---------- 乱数とノイズ ---------- */
export function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const R = rng(77), perm = new Uint8Array(512);
{ const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = R() * (i + 1) | 0;[p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) perm[i] = p[i & 255]; }
const G = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]];
function perlin(x, y, per = 256) {
  const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, m = v => ((v % per) + per) % per;
  const g = (i, j, a, b) => { const q = G[perm[perm[m(i)] + m(j)] & 7]; return q[0] * a + q[1] * b; };
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = g(X, Y, fx, fy), b = g(X + 1, Y, fx - 1, fy), c = g(X, Y + 1, fx, fy - 1), d = g(X + 1, Y + 1, fx - 1, fy - 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, o, per = 256) { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * perlin(x, y, per); x *= 2; y *= 2; per = Math.min(256, per * 2); a *= .5; } return s; }
function ridge(x, y, o) { let s = 0, a = .5, w = 1; for (let i = 0; i < o; i++) { let n = 1 - Math.abs(perlin(x, y)) * 1.5; n = Math.max(0, n * n) * w; w = Math.min(1, n * 1.6); s += n * a; x = x * 2.03 + 7; y = y * 2.03 + 3; a *= .5; } return s; }

function noiseTexture() {   // R:ふわふわ G:細かい BA:傾き
  const n = 256, h = new Float32Array(n * n), k = new Float32Array(n * n), d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { h[y * n + x] = fbm(x / 32, y / 32, 5, 8); k[y * n + x] = fbm(x / 16 + 50, y / 16 + 16, 4, 16); }
  const c = v => Math.max(0, Math.min(255, v));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, r = y * n + (x + 1) % n, u = ((y + 1) % n) * n + x;
    d[i * 4] = c((h[i] * 1.1 + .5) * 255); d[i * 4 + 1] = c((k[i] * 1.1 + .5) * 255);
    d[i * 4 + 2] = c(((h[r] - h[i]) * 4.5 + .5) * 255); d[i * 4 + 3] = c(((h[u] - h[i]) * 4.5 + .5) * 255);
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

/* ---------- 共通シェーダー ---------- */
// 画面へ直接描くとき（軽量モード）だけ働く色の仕上げ
export const OUT = `\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n`;
export const U = { uSun: { value: SUN }, uT: { value: 0 }, tN: { value: null }, tH: { value: null } };
export const SKY = `
uniform vec3 uSun; uniform float uT; uniform sampler2D tN;
vec3 skyCol(vec3 d){
  float y=max(d.y,0.), s=max(dot(d,uSun),0.);
  float w=pow(clamp(dot(normalize(d.xz+1e-5),normalize(uSun.xz))*.5+.5,0.,1.),3.);
  vec3 c=mix(vec3(.20,.42,.74),vec3(.035,.13,.40),smoothstep(.05,.8,y));
  vec3 h=mix(vec3(.50,.58,.76),vec3(1.35,.80,.46),w);
  c=mix(c,h,exp(-y*6.5)*.96);
  return c+vec3(1.3,.72,.34)*pow(s,7.)*.32+vec3(1.8,1.2,.7)*pow(s,90.)*.7;
}
vec3 haze(vec3 c,vec3 rel){
  float d=length(rel); vec3 v=rel/d; v.y=max(v.y,0.);
  float f=d*.00016; return mix(c,skyCol(normalize(v+vec3(0,.004,0))),1.-exp(-f*f));
}`;

/* ---------- 地形 ---------- */
const isles = [];
{ const r = rng(12);
  const put = (rad, hgt, gap) => { for (let k = 0; k < 400; k++) { const x = (r() - .5) * TILE * .86, z = (r() - .5) * TILE * .86; if (Math.hypot(x, z) < rad + 900) continue; if (isles.every(i => Math.hypot(i.x - x, i.z - z) > (i.r + rad) * gap)) { isles.push({ x, z, r: rad, h: hgt, s: r() * 200 }); return; } } };
  isles.push({ x: -1900, z: -3900, r: 1500, h: 820, s: 31 });
  for (let i = 0; i < 6; i++) put(1500 + r() * 900, 700 + r() * 480, 1.3);
  for (let i = 0; i < 8; i++) put(650 + r() * 500, 300 + r() * 350, 1.25);
  for (let i = 0; i < 9; i++) put(150 + r() * 130, 200 + r() * 260, 1.2); }

function isleH(i, dx, dz) {
  const q = 1 / i.r, nx = dx * q, nz = dz * q;
  const d = Math.hypot(nx, nz) + fbm(nx * 1.7 + i.s, nz * 1.7 + i.s, 4) * .75, m = 1 - d;
  if (m <= 0) return m * 150;
  const f = 1 / Math.max(500, i.r * .55), rr = ridge(dx * f + i.s, dz * f - i.s, 6);
  return Math.pow(m, i.r < 300 ? .55 : 1.25) * i.h * (.22 + 1.45 * rr) + Math.min(m * 90, 7);
}
const HN = 1024, hmap = new Float32Array(HN * HN).fill(-60);
export function heightAt(x, z) {
  let u = (x / TILE + .5) * HN - .5, v = (z / TILE + .5) * HN - .5; const X = Math.floor(u), Y = Math.floor(v); u -= X; v -= Y; const M = HN - 1;
  const a = hmap[(Y & M) * HN + (X & M)], b = hmap[(Y & M) * HN + (X + 1 & M)], c = hmap[(Y + 1 & M) * HN + (X & M)], d = hmap[(Y + 1 & M) * HN + (X + 1 & M)];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const wrap = (base, p) => base + TILE * Math.round((p - base) / TILE);

// q: 0=軽量 1=標準 2=高品質
export function createWorld(scene, q0) {
  const lite = q0 === 0;
  U.tN.value = noiseTexture();
  const cell = TILE / HN;
  for (const i of isles) {
    const e = i.r * 1.4, a = Math.floor((i.x - e) / cell + HN / 2), b = Math.ceil((i.x + e) / cell + HN / 2), c = Math.floor((i.z - e) / cell + HN / 2), d = Math.ceil((i.z + e) / cell + HN / 2);
    for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) { const k = (y & HN - 1) * HN + (x & HN - 1); hmap[k] = Math.max(hmap[k], isleH(i, (x + .5) * cell - TILE / 2 - i.x, (y + .5) * cell - TILE / 2 - i.z)); }
  }
  { const d = new Uint8Array(HN * HN); for (let i = 0; i < d.length; i++) d[i] = Math.max(0, Math.min(255, (hmap[i] + 60) / 120 * 255));
    const t = new THREE.DataTexture(d, HN, HN, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.tH.value = t; }

  /* 空 */
  const domeMat = env => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { ...U, uEnv: { value: env } },
    vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=vec4(p.xy,p.w*.999999,p.w); }`,
    fragmentShader: SKY + `varying vec3 vD; uniform float uEnv;
    void main(){ vec3 d=normalize(vD); vec3 c=skyCol(d);
      if(uEnv>.5){ if(d.y<0.) c=mix(c,vec3(.05,.13,.2),smoothstep(0.,-.35,d.y)); }
      else { float y=max(d.y,.0); vec2 p=d.xz/(y+.12); 
        float n=texture2D(tN,p*vec2(.10,.045)+uT*.0006).r*.6;
        #ifdef LITE
        n*=1.6667;
        #else
        n+=texture2D(tN,p*vec2(.31,.12)+.3).r*.4;
        #endif

        float ci=smoothstep(.50,.78,n)*smoothstep(.03,.3,y)*.55; float s=max(dot(d,uSun),0.);
        c=mix(c,vec3(.95,.82,.78)+vec3(1.,.6,.3)*pow(s,6.),ci);
        c+=vec3(1.,.82,.55)*smoothstep(.99955,.9998,s)*34.; }
      gl_FragColor=vec4(c,1.);${OUT} }` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), domeMat(0)); dome.frustumCulled = false; dome.renderOrder = 3; scene.add(dome);
  const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(dome.geometry, domeMat(1)));

  /* 海 */
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(44000, 44000, 40, 40).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: U, vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: SKY + `varying vec3 vW; uniform sampler2D tH;
    vec2 g(vec2 p){ return texture2D(tN,p).ba-.5; }
    void main(){ vec3 rel=vW-cameraPosition; float d=length(rel); vec3 V=-rel/d; vec2 p=vW.xz;
      #ifdef LITE
      vec2 a=g(p.yx*.0032-uT*.009)*1.5+g(p*.019+vec2(uT*.03,-uT*.02))*1.1*exp(-d*.0006);
      #else
      vec2 a=g(p*.0011+uT*.004)*1.1+g(p.yx*.0047-uT*.011)*1.+g(p*.019+vec2(uT*.03,-uT*.02))*.9*exp(-d*.0006)+g(p.yx*.075+uT*.06)*.6*exp(-d*.004);
      #endif
      vec3 N=normalize(vec3(a.x*.55,1.,a.y*.55));
      float h=texture2D(tH,p/${TILE.toFixed(1)}+.5).r*120.-60.;
      float fr=.02+.98*pow(1.-max(dot(N,V),0.),5.); fr*=mix(1.,.72,smoothstep(300.,5000.,d));
      vec3 rf=reflect(-V,N); rf.y=abs(rf.y)+.015; vec3 r=skyCol(normalize(rf));
      #ifdef LITE
      float cs=.85; vec3 body=vec3(.009,.068,.112);
      #else
      float cs=smoothstep(.42,.62,texture2D(tN,p*.00016+uT*.0004).r);
      vec3 body=mix(vec3(.006,.050,.095),vec3(.012,.085,.13),texture2D(tN,p*.0005).r);
      #endif
      float sh=smoothstep(-52.,-3.,h); body=mix(body,vec3(.03,.36,.38),sh*.8); body=mix(body,vec3(.42,.52,.40),smoothstep(-9.,-1.,h)*.75);
      body*=mix(.62,1.,cs);
      vec3 c=mix(body,r,fr);
      float e=mix(260.,60.,smoothstep(200.,6000.,d)), sp=max(dot(normalize(rf),uSun),0.);
      c+=vec3(1.9,1.15,.58)*(pow(sp,e)*5.+pow(sp,14.)*.13)*mix(.4,1.,cs);
      float n=texture2D(tN,p*.021+uT*.012).g, fo=smoothstep(-7.,-.5,h+sin(uT*.7+n*9.+h*.9)*1.8)*smoothstep(.36,.6,n+.12*sh);
      #ifdef LITE
      float cap=0.;
      #else
      float cap=smoothstep(.66,.86,texture2D(tN,p*.0045+uT*.003).g*.72+texture2D(tN,p*.016-uT*.006).g*.36)*exp(-d*.0009)*smoothstep(60.,500.,d)*.28;
      #endif
      c=mix(c,vec3(.95,.90,.88),clamp(fo+cap,0.,1.)*.85);
      gl_FragColor=vec4(haze(c,rel),1.);${OUT} }` }));
  sea.frustumCulled = false; sea.renderOrder = 2; scene.add(sea); // 島や機体の後に描いて無駄を減らす

  /* 島 */
  const landMat = new THREE.ShaderMaterial({
    uniforms: U, vertexShader: `attribute vec2 aL; varying vec3 vW,vN,vP; varying vec2 vL; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vP=position; vN=normal; vL=aL; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: SKY + `varying vec3 vW,vN,vP; varying vec2 vL;
    void main(){ vec3 rel=vW-cameraPosition; float d=length(rel); vec3 N=normalize(vN); vec2 p=vP.xz; float steep=1.-N.y;
      vec4 t1=texture2D(tN,p*.0021), t2=texture2D(tN,p*.013), w1=texture2D(tN,vec2(p.x+p.y,vP.y*2.2)*.006);
      #ifdef LITE
      vec4 t3=t2, w2=w1;
      #else
      vec4 t3=texture2D(tN,p*.06), w2=texture2D(tN,vec2(p.x-p.y,vP.y*1.6)*.022);
      #endif
      float near=exp(-d*.0009), rk=smoothstep(.20,.36,steep+(t2.r-.5)*.22);
      vec2 b=(t2.ba-.5)*.7+(t3.ba-.5)*.7*near; vec2 bw=(w1.ba-.5)*1.5+(w2.ba-.5)*1.1; b=mix(b,bw,rk);
      N=normalize(N+vec3(b.x,0.,b.y));
      vec3 grass=mix(vec3(.085,.17,.035),vec3(.22,.26,.07),smoothstep(.35,.7,t1.r+(t2.g-.5)*.4));
      float fr=smoothstep(.47,.56,t2.r*.5+t1.g*.5+(t3.g-.5)*.25); grass=mix(grass,vec3(.022,.075,.024)*(.6+t3.g*.9),fr*.9);
      vec3 rock=mix(vec3(.17,.14,.13),vec3(.40,.32,.26),w1.r*.6+w2.g*.45); rock*=.86+.26*smoothstep(.2,.8,sin((vP.y*.018+w1.g*1.3)*6.28)*.5+.5);
      vec3 c=mix(grass,rock,max(rk,smoothstep(380.,620.,vP.y+(t1.r-.5)*260.)*.8));
      c=mix(vec3(.72,.60,.42),c,smoothstep(4.,13.,vP.y+(t2.r-.5)*9.));
      float sn=smoothstep(590.,760.,vP.y+(t2.r-.5)*200.)*smoothstep(.52,.28,steep); c=mix(c,vec3(.88,.90,.95),sn);
      c*=mix(.45,1.,smoothstep(-1.,4.,vP.y));
      float l=max(dot(N,uSun),0.)*vL.x;
      vec3 li=vec3(3.6,2.35,1.4)*l+mix(vec3(.20,.24,.30),vec3(.42,.56,.86),N.y*.5+.5)*vL.y*.85+vec3(.5,.3,.2)*max(dot(N,-uSun),0.)*.2;
      gl_FragColor=vec4(haze(c*li,rel),1.);${OUT} }` });
  const cone = new THREE.ConeGeometry(4.2, 15, 5).translate(0, 8, 0), treeMat = new THREE.MeshStandardMaterial({ color: 0x24431c, roughness: 1, envMapIntensity: .5, flatShading: true });
  const groups = [], r = rng(5), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), n3 = new V3();
  for (const i of isles) {
    const big = i.r > 300, seg = lite ? (big ? 90 : 36) : q0 === 1 ? (big ? 124 : 48) : (big ? 176 : 56), S = i.r * 2.8, geo = new THREE.PlaneGeometry(S, S, seg, seg).rotateX(-Math.PI / 2), P = geo.attributes.position;
    for (let k = 0; k < P.count; k++) P.setY(k, isleH(i, P.getX(k), P.getZ(k)));
    geo.computeVertexNormals(); const L = new Float32Array(P.count * 2), Nn = geo.attributes.normal;
    for (let k = 0; k < P.count; k++) {
      const x = P.getX(k), y = P.getY(k), z = P.getZ(k); let s = 1;
      if (y > -2) for (let t = 35, st = 35; t < 2600 && s > 0; t += st, st *= 1.1) { const hy = y + SUN.y * t + 7; if (hy > 1300) break; s = Math.min(s, .5 + (hy - heightAt(i.x + x + SUN.x * t, i.z + z + SUN.z * t)) / (t * .10)); }
      let o = 0; if (y > -2) for (let a = 0; a < 6; a++) { const c = Math.cos(a * 1.047) * 80, e = Math.sin(a * 1.047) * 80; o += Math.max(0, heightAt(i.x + x + c, i.z + z + e) - y) / 80; }
      L[k * 2] = Math.max(0, Math.min(1, s)); L[k * 2 + 1] = 1 / (1 + o * .22);
    }
    geo.setAttribute('aL', new THREE.BufferAttribute(L, 2)); geo.computeBoundingSphere();
    const g = new THREE.Group(); g.add(new THREE.Mesh(geo, landMat)); g.userData = i;
    if (big) { const N = [200, 420, 750][q0], im = new THREE.InstancedMesh(cone, treeMat, N); let c = 0;
      for (let k = 0; k < 9000 && c < N; k++) { const v = r() * P.count | 0, y = P.getY(v); if (y < 10 || y > 330 || Nn.getY(v) < .84) continue; const x = P.getX(v), z = P.getZ(v); if (fbm(x * .004 + 9, z * .004, 2) < -.02) continue;
        const j = () => (r() - .5) * S / seg, jx = x + j(), jz = z + j(), s = .7 + r() * .9; m4.compose(n3.set(jx, isleH(i, jx, jz) - 1, jz), q, new V3(s, s * (0.8 + r() * .5), s)); im.setMatrixAt(c++, m4); }
      im.count = c; im.computeBoundingSphere(); g.add(im); g.userData.trees = im; }
    scene.add(g); groups.push(g);
  }

  /* 雲：小さなふくらみを重ねて描く */
  const puffs = [], rc = rng(9), NC = [42, 70, 95][q0];
  for (let c = 0; c < NC; c++) {
    const cx = (rc() - .5) * TILE, cz = (rc() - .5) * TILE, cy = 850 + rc() * 650, w = 350 + rc() * 900, h = 130 + w * .22 * (0.5 + rc()), n = (lite ? 9 : 14) + w / 60 | 0;
    for (let k = 0; k < n; k++) { const a = rc() * 6.28, d = Math.sqrt(rc()), ox = Math.cos(a) * d * w, oz = Math.sin(a) * d * w * .65, t = 1 - d * d, oy = rc() * t * h, s = (120 + 210 * t) * (.75 + rc() * .5);
      puffs.push({ skip: c % 2 || k % 3 === 2, cx, cz, cy, ox, oy: oy + s * .25, oz, s, rot: rc() * 6.28, seed: rc(), sh: Math.max(0, Math.min(1, .30 + oy / h * .55 + (ox * SUN.x + oz * SUN.z) / w * .38)) }); }
  }
  const N = puffs.length, cg = new THREE.InstancedBufferGeometry(); { const b = new THREE.PlaneGeometry(2, 2); cg.index = b.index; cg.setAttribute('position', b.attributes.position); }
  const aP = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4), aD = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); cg.setAttribute('aP', aP); cg.setAttribute('aD', aD); cg.instanceCount = N;
  const clouds = new THREE.Mesh(cg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: U,
    vertexShader: `attribute vec4 aP; attribute vec3 aD; varying vec2 vU; varying vec3 vW,vR,vUp,vF; varying vec3 vD;
    void main(){ vU=position.xy; vD=aD; vec3 F=normalize(cameraPosition-aP.xyz); vec3 Ri=normalize(cross(vec3(0,1,0),F)), Up=cross(F,Ri);
      vR=Ri; vUp=Up; vF=F; vec3 w=aP.xyz+(Ri*position.x*1.25+Up*position.y*.95)*aP.w; vW=w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
      if(distance(cameraPosition,aP.xyz)<aP.w*.35) gl_Position=vec4(2,2,2,1); }`,
    fragmentShader: SKY + `varying vec2 vU; varying vec3 vW,vR,vUp,vF; varying vec3 vD;
    void main(){ float r=length(vU); if(r>1.) discard; vec2 q=mat2(cos(vD.y),-sin(vD.y),sin(vD.y),cos(vD.y))*vU;
      vec4 t=texture2D(tN,q*.17+vD.z+uT*.0009);
      #ifdef LITE
      vec4 u=t;
      #else
      vec4 u=texture2D(tN,q*.46+vD.z*3.);
      #endif

      float n=t.r*.68+u.g*.32; float a=smoothstep(.0,.42,(1.-r)*1.05-(1.-n)*.62+.10);
      vec3 rel=vW-cameraPosition; float d=length(rel); vec3 V=rel/d;
      a*=smoothstep(60.,420.,d)*(1.-smoothstep(9500.,11500.,d))*.86; if(a<.004) discard;
      vec3 nn=normalize(vR*(vU.x+(t.b-.5)*2.2)+vUp*(vU.y+(t.a-.5)*2.2)+vF*(sqrt(max(0.,1.-r*r))+.15));
      float l=clamp(dot(nn,uSun)*.5+.5,0.,1.)*.65+vD.x*.55; l=smoothstep(.22,1.,l);
      float s=max(dot(V,uSun),0.);
      vec3 c=mix(vec3(.36,.42,.60),vec3(1.62,1.24,.98),l); c+=vec3(1.5,.85,.42)*pow(s,10.)*(1.-a*.7)*.9;
      gl_FragColor=vec4(haze(c,rel*.8),a);${OUT} }` }));
  clouds.frustumCulled = false; clouds.renderOrder = 5; scene.add(clouds);
  const key = new Float32Array(N), order = Array.from({ length: N }, (_, i) => i); let last = -1, light = false;
  const sort = c => { for (let i = 0; i < N; i++) { const p = puffs[i], x = wrap(p.cx, c.x) + p.ox - c.x, y = p.cy + p.oy - c.y, z = wrap(p.cz, c.z) + p.oz - c.z; key[i] = x * x + y * y + z * z; }
    order.sort((a, b) => key[b] - key[a]); const A = aP.array, D = aD.array; let j = 0;
    for (const i of order) { const p = puffs[i]; if (key[i] > 1.45e8 || light && p.skip) continue; A[j * 4] = wrap(p.cx, c.x) + p.ox; A[j * 4 + 1] = p.cy + p.oy; A[j * 4 + 2] = wrap(p.cz, c.z) + p.oz; A[j * 4 + 3] = p.s; D[j * 3] = p.sh; D[j * 3 + 1] = p.rot; D[j * 3 + 2] = p.seed; j++; }
    cg.instanceCount = j; aP.needsUpdate = aD.needsUpdate = true; };
  return {
    envScene,
    setLite(b) { light = b; last = -1; for (const m of [dome.material, sea.material, landMat, clouds.material]) { m.defines = b ? { LITE: 1 } : {}; m.needsUpdate = true; } },
    update(cam, t) { U.uT.value = t; sea.position.set(Math.round(cam.x / 200) * 200, 0, Math.round(cam.z / 200) * 200);
      for (const g of groups) { const i = g.userData; g.position.set(wrap(i.x, cam.x), 0, wrap(i.z, cam.z)); const d = Math.hypot(g.position.x - cam.x, g.position.z - cam.z) - i.r; g.visible = d < 13500; if (i.trees) i.trees.visible = d < (light ? 2200 : 4200); }
      if (t - last > (light ? .3 : .12) || t < last) { last = t; sort(cam); } }
  };
}
