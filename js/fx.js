// 爆発・煙・弾・飛行機雲・仕上げの画面効果
import * as THREE from 'three';
import { U, OUT } from './world.js';
const quad = () => { const g = new THREE.InstancedBufferGeometry(), b = new THREE.PlaneGeometry(2, 2); g.index = b.index; g.setAttribute('position', b.attributes.position); return g; };

export class Particles {
  constructor(scene, n = 3200) {
    this.n = n; this.L = Array.from({ length: n }, () => ({ life: 0 })); this.k = 0; const g = quad();
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.c = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.d = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    g.setAttribute('aP', this.a); g.setAttribute('aC', this.c); g.setAttribute('aD', this.d); this.g = g;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: U,
      vertexShader: `attribute vec4 aP,aC; attribute vec3 aD; varying vec2 vU; varying vec4 vC; varying vec3 vD; void main(){ vU=position.xy; vC=aC; vD=aD; vec4 m=viewMatrix*vec4(aP.xyz,1.); float c=cos(aD.x),s=sin(aD.x); m.xy+=mat2(c,s,-s,c)*position.xy*aP.w; gl_Position=projectionMatrix*m; vC.a*=smoothstep(3.,14.+aP.w*1.6,-m.z); }`,
      // aD.y: 光る度合い  aD.z: 0=煙 1=点 2=輪
      fragmentShader: `uniform sampler2D tN; varying vec2 vU; varying vec4 vC; varying vec3 vD; void main(){ float r=length(vU); if(r>1.) discard; float a;
        if(vD.z<.5){ float n=texture2D(tN,vU*.2+vD.x*.37).r*.65+texture2D(tN,vU*.55+vD.x).g*.35; a=smoothstep(0.,.45,(1.-r)*1.05-(1.-n)*.6+.08); }
        else if(vD.z<1.5) a=pow(1.-r,2.2); else a=smoothstep(.70,.93,r)*smoothstep(1.,.95,r);
        a*=vC.a; vec3 c=vC.rgb; if(vD.y<.5&&vD.z<.5) c*=.75+.4*vU.y; gl_FragColor=vec4(c,1.);${OUT} gl_FragColor=vec4(gl_FragColor.rgb*a,a*(1.-vD.y)); }` }));
    m.frustumCulled = false; m.renderOrder = 8; scene.add(m);
  }
  emit(p, v, o) { const q = this.L[this.k = (this.k + 1) % this.n]; q.x = p.x; q.y = p.y; q.z = p.z; q.vx = v.x; q.vy = v.y; q.vz = v.z; q.life = q.max = o.life; q.s0 = o.s0; q.s1 = o.s1; q.c = o.c; q.c1 = o.c1 || o.c; q.a = o.a ?? 1; q.add = o.add ?? 0; q.kind = o.kind ?? 0; q.drag = o.drag ?? 0; q.g = o.g ?? 0; q.rot = Math.random() * 6.28; q.rv = (Math.random() - .5) * 1.2; }
  update(dt) {
    let j = 0; const A = this.a.array, C = this.c.array, D = this.d.array;
    for (const q of this.L) { if (q.life <= 0) continue; q.life -= dt; if (q.life <= 0) continue; const k = Math.exp(-q.drag * dt); q.vx *= k; q.vy = q.vy * k - q.g * dt; q.vz *= k; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rot += q.rv * dt;
      const t = 1 - q.life / q.max, e = 1 - (1 - t) * (1 - t); A[j * 4] = q.x; A[j * 4 + 1] = q.y; A[j * 4 + 2] = q.z; A[j * 4 + 3] = q.s0 + (q.s1 - q.s0) * e;
      for (let i = 0; i < 3; i++) C[j * 4 + i] = q.c[i] + (q.c1[i] - q.c[i]) * t; C[j * 4 + 3] = q.a * (1 - t) * Math.min(1, t * 12 + .3); D[j * 3] = q.rot; D[j * 3 + 1] = q.add; D[j * 3 + 2] = q.kind; j++; }
    this.g.instanceCount = j; this.a.needsUpdate = this.c.needsUpdate = this.d.needsUpdate = true;
  }
}

/* 曳光弾 */
export class Bullets {
  constructor(scene, color, n, len, w) {
    this.L = []; this.n = n; this.m = new THREE.InstancedMesh(new THREE.CylinderGeometry(w, w * .3, len, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(...color), fog: false, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }), n);
    this.m.frustumCulled = false; this.m.count = 0; scene.add(this.m); this.o = new THREE.Object3D();
  }
  fire(p, v, life, dmg) { if (this.L.length >= this.n) this.L.shift(); this.L.push({ p: p.clone(), q: p.clone(), v: v.clone(), life, dmg }); }
  update(dt, hit) {
    let j = 0; const o = this.o;
    for (const b of this.L) { b.life -= dt; if (b.life <= 0) continue; b.q.copy(b.p); b.p.addScaledVector(b.v, dt); if (hit(b)) continue; this.L[j] = b; o.position.copy(b.p); o.lookAt(b.p.x + b.v.x, b.p.y + b.v.y, b.p.z + b.v.z); o.updateMatrix(); this.m.setMatrixAt(j++, o.matrix); }
    this.L.length = j; this.m.count = j; this.m.instanceMatrix.needsUpdate = true;
  }
}

/* 飛行機雲 */
export class Ribbon {
  constructor(scene, n, step, w0, w1, col, add) {
    this.n = n; this.step = step; this.P = new Float32Array(n * 6); this.T = new Float32Array(n * 6); const S = new Float32Array(n * 4), I = [];
    for (let i = 0; i < n; i++) { const k = i / (n - 1), a = Math.pow(1 - k, 1.4) * Math.min(1, i * .4), w = w0 + (w1 - w0) * k; S.set([w, a, -w, a], i * 4); if (i < n - 1) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.P, 3)); g.setAttribute('aT', new THREE.BufferAttribute(this.T, 3)); g.setAttribute('aS', new THREE.BufferAttribute(S, 2)); g.setIndex(I);
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { c: { value: new THREE.Color(...col) }, k: { value: 1 } },
      vertexShader: `attribute vec3 aT; attribute vec2 aS; varying float vA,vS; void main(){ vec4 m=modelViewMatrix*vec4(position,1.); vec3 t=(modelViewMatrix*vec4(aT,0.)).xyz; vec3 o=cross(t,m.xyz); float l=length(o); m.xyz+=o/max(l,1e-4)*aS.x; vA=aS.y*smoothstep(3.,20.,-m.z); vS=sign(aS.x); gl_Position=projectionMatrix*m; }`,
      fragmentShader: `varying float vA,vS; uniform vec3 c; uniform float k; void main(){ gl_FragColor=vec4(c,vA*k*(1.-vS*vS));${OUT} }` })); this.m.frustumCulled = false; this.m.renderOrder = 7; this.scene = scene; scene.add(this.m); this.d = null;
  }
  push(p) {
    const P = this.P, T = this.T, n = this.n; if (!this.d) { for (let i = 0; i < n * 2; i++) P.set([p.x, p.y, p.z], i * 3); this.d = p.clone(); }
    if (this.d.distanceTo(p) > this.step) { P.copyWithin(6, 0, (n - 1) * 6); this.d.copy(p); } P.set([p.x, p.y, p.z, p.x, p.y, p.z], 0);
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1) * 6, b = Math.min(n - 1, i + 1) * 6; for (let k = 0; k < 3; k++) T[i * 6 + k] = T[i * 6 + 3 + k] = P[a + k] - P[b + k]; }
    this.g.attributes.position.needsUpdate = this.g.attributes.aT.needsUpdate = true;
  }
  get k() { return this.m.material.uniforms.k.value; } set k(v) { this.m.material.uniforms.k.value = v; this.m.visible = v > .01; }
  dispose() { this.scene.remove(this.m); this.g.dispose(); this.m.material.dispose(); }
}

/* 仕上げ：階調・逆光フレア・周辺減光・加速ブラー */
export const FINAL = {
  uniforms: { tDiffuse: { value: null }, uB: { value: 0 }, uHurt: { value: 0 }, uS: { value: new THREE.Vector3() }, uAs: { value: 1 }, uTm: { value: 0 } },
  vertexShader: `varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }`,
  fragmentShader: `varying vec2 v; uniform sampler2D tDiffuse; uniform float uB,uHurt,uAs,uTm; uniform vec3 uS;
  vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
  float ring(vec2 p,vec2 c,float r,float s){ return smoothstep(r,r-s,length((p-c)*vec2(uAs,1.))); }
  void main(){ vec2 c=v-.5; float r=dot(c,c); vec3 k;
    if(uB>.02){ k=vec3(0.); for(int i=0;i<7;i++) k+=texture2D(tDiffuse,.5+c*(1.-float(i)*.011*uB*smoothstep(.02,.32,r))).rgb; k/=7.; }
    else k=texture2D(tDiffuse,v).rgb;
    float ab=.0016+.004*uB; k.r=mix(k.r,texture2D(tDiffuse,v+c*r*ab*3.).r,.7); k.b=mix(k.b,texture2D(tDiffuse,v-c*r*ab*3.).b,.7);
    if(uS.z>.01){ vec2 s=uS.xy, a=.5-s; float d=length((v-s)*vec2(uAs,1.)); vec3 f=vec3(1.,.62,.32)*(.10*exp(-d*3.)+.10*exp(-abs(v.y-s.y)*130.)*exp(-abs(v.x-s.x)*2.6));
      f+=vec3(.3,.8,1.)*ring(v,s+a*1.35,.045,.012)*.030+vec3(1.,.5,.25)*ring(v,s+a*1.7,.10,.02)*.022+vec3(.5,1.,.6)*ring(v,s+a*.6,.025,.01)*.035+vec3(.8,.5,1.)*ring(v,s+a*2.25,.17,.03)*.016; k+=f*uS.z*1.6; }
    k*=1.-r*.85; k=aces(k*.80); float l=dot(k,vec3(.3,.59,.11)); k=mix(vec3(l),k,1.14); k=mix(k,k*vec3(.93,1.,1.07),(1.-l)*.5);
    k=mix(k,vec3(.75,.04,.02),uHurt*smoothstep(.08,.45,r)*.8);
    k=pow(max(k,0.),vec3(1./2.2)); k+=(fract(sin(dot(gl_FragCoord.xy+uTm*60.,vec2(12.9898,78.233)))*43758.5453)-.5)*.014; gl_FragColor=vec4(k,1.); }`
};
