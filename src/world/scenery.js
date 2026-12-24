import * as THREE from 'three';
import { PI, abs, atan2, color3, cos, randRange, rnd, sin, smooth, vec3 } from '../core/util.js';
import { ROAD_HALF } from '../config/data.js';
import { track } from '../config/tracks.js';
import { NOISE, scene, skyUniforms } from '../render/renderer.js';
import { STEP, TRACK_N, atA, atB, fbm2, ground, slopes, strip, trackAt, trackPoints } from './track.js';
import { canvasTexture, photoMaterial, photos, speckle } from './textures.js';
import { blocksCut, inFlight } from './shortcut.js';
import { urbanEnd, urbanStart } from './ground.js';
import { box, cyl, instanced, matrix4, merge, vertexColorMat } from './geometry.js';
import { solidBox, solidPosts } from './solids.js';
import { instancedChunks } from './instances.js';
import { windUniform } from './vegetation.js';

/* faroles */
export const glowT = canvasTexture(
  128,
  128,
  (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.25, 'rgba(255,255,255,.4)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  },
  false,
);
export const lightPoolMat = new THREE.MeshBasicMaterial({
    map: glowT,
    color: '#ffd2a0',
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  }),
  bulbMat = new THREE.MeshBasicMaterial({ color: '#ffd9a0' });
/* ---------- Detalle por ambiente ---------- */
/* cordillera al fondo: tres filos que se pierden en la bruma */
export const farUniforms = {
  mid: skyUniforms.mid,
  hor: skyUniforms.hor,
  k: { value: 1 },
  sc: skyUniforms.sc,
  sd: skyUniforms.sd,
};
{
  const p = [],
    u = [];
  for (let l = 0; l < 3; l++) {
    const r = 1500 + l * 620,
      h = [190, 330, 520][l],
      n = 420;
    const H = (i) => {
      const a = (i / n) * PI * 1.35;
      const X = cos(a),
        Z = sin(a),
        rg = (k, o) => 1 - abs(fbm2(X * k + o + l * 7, Z * k + o) * 2 - 1);
      return (
        h *
        (0.05 + 0.62 * rg(3.1, 20) ** 1.6 + 0.34 * rg(8.3, 5) ** 1.4 + 0.16 * rg(21, 9) + 0.06 * rg(55, 3)) *
        smooth(0, 0.09, i / n) *
        smooth(1, 0.91, i / n)
      );
    };
    for (let i = 0; i < n; i++) {
      const P2 = (j, y) => {
          const a = PI * 1.0 - 0.55 + (j / n) * PI * 1.35;
          return [cos(a) * r + 40, y, sin(a) * r * (a > PI && a < 2 * PI ? 1 : 1) - 120];
        },
        A = P2(i, -60),
        B = P2(i + 1, -60),
        D = P2(i + 1, H(i + 1)),
        F = P2(i, H(i));
      for (const [v, y] of [
        [A, 0],
        [B, 0],
        [D, 1],
        [A, 0],
        [D, 1],
        [F, 1],
      ]) {
        p.push(...v);
        u.push(l, y);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      side: 2,
      uniforms: farUniforms,
      vertexShader:
        'varying vec2 u;varying vec3 w;void main(){u=uv;w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        NOISE +
        'varying vec2 u;varying vec3 w;uniform vec3 mid,hor,sc,sd;uniform float k;void main(){float a=atan(w.z,w.x)*46.;float r=fbm(vec2(a,w.y*.018+a*.2+u.x*9.));vec3 bg=mix(hor,mid,.3);float sl=clamp(.5+(fbm(vec2(a*1.3+w.y*.03,w.y*.011))-.5)*2.4,0.,1.);vec3 c=mix(bg*vec3(.3,.4,.44),bg*vec3(.55,.62,.56),mix(r,sl,.6));c+=sc*.035*smoothstep(.45,.8,r)*k;c=mix(c,bg,.16+.17*u.x);c=mix(c,hor,.55*exp(-max(w.y,0.)*.012));gl_FragColor=vec4(c,1.);}',
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = -4;
  scene.add(m);
}
/* gaviotas */
export const birdUniforms = { t: windUniform, v: { value: 1 } };
{
  const n = 26,
    p = [],
    o = [];
  for (let i = 0; i < n; i++) {
    const c = [randRange(...track.birds.x), randRange(26, 60), randRange(...track.birds.z), randRange(0, 99)],
      r = randRange(14, 60);
    for (const s of [-1, 1])
      for (const [a, b, z] of [
        [0, 0, -0.32],
        [s * 0.75, 0.5, -0.1],
        [0, 0, 0.32],
        [s * 0.75, 0.5, -0.1],
        [s * 1.55, 1, 0.24],
        [0, 0, 0.32],
      ]) {
        p.push(a, b, z);
        o.push(...c, r);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  const q = new THREE.InterleavedBuffer(new Float32Array(o), 5);
  g.setAttribute('c', new THREE.InterleavedBufferAttribute(q, 4, 0));
  g.setAttribute('r', new THREE.InterleavedBufferAttribute(q, 1, 4));
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      side: 2,
      uniforms: birdUniforms,
      vertexShader:
        'attribute vec4 c;attribute float r;uniform float t,v;varying float k;void main(){float a=t*(5./r)+c.w,f=t*6.5+c.w*9.,gl=smoothstep(-.2,.5,sin(t*.5+c.w));float w=sin(f-position.y*.9)*.55*gl+.12;vec3 q=vec3(position.x,position.y*w*abs(position.x),position.z);float h=-a;q=vec3(q.x*cos(h)+q.z*sin(h),q.y,-q.x*sin(h)+q.z*cos(h));k=.75+.25*position.y;gl_Position=v>.5?projectionMatrix*viewMatrix*vec4(c.xyz+vec3(cos(a)*r,sin(a*1.7)*3.,sin(a)*r)+q*1.15,1.):vec4(2.,2.,2.,1.);}',
      fragmentShader: 'varying float k;void main(){gl_FragColor=vec4(vec3(.82,.84,.86)*k,1.);}',
    }),
  );
  m.frustumCulled = false;
  scene.add(m);
}
/* halos y conos de luz de los faroles; cocuyos en la loma */
export const haloUniforms = { v: { value: 0 }, t: windUniform, m: { value: null }, px: { value: 600 } };
function halos(L) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(L.flat(), 3));
  haloUniforms.m.value = glowT;
  const m = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: haloUniforms,
      vertexShader:
        'uniform float v,px;varying float f;void main(){vec4 p=modelViewMatrix*vec4(position,1.);f=v*smoothstep(900.,60.,-p.z);gl_PointSize=v>.01?px*3.4/-p.z:0.;gl_Position=projectionMatrix*p;}',
      fragmentShader:
        'uniform sampler2D m;varying float f;void main(){float a=texture2D(m,gl_PointCoord).a;gl_FragColor=vec4(vec3(1.,.76,.46)*a*a*f,1.);}',
    }),
  );
  m.frustumCulled = false;
  scene.add(m);
}
export const lightConeMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: 2,
  blending: THREE.AdditiveBlending,
  uniforms: haloUniforms,
  vertexShader:
    'varying float y;varying vec3 n,e;void main(){y=uv.y;vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);n=normalize(normalMatrix*mat3(instanceMatrix)*normal);e=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
  fragmentShader:
    'uniform float v;varying float y;varying vec3 n,e;void main(){float a=pow(y,2.2)*pow(abs(dot(n,e)),1.6);gl_FragColor=vec4(vec3(1.,.78,.5)*a*v*.16,1.);}',
});
{
  const p = [];
  for (let i = 0; i < 520; i++) {
    const k = (urbanEnd + rnd() * (urbanStart - urbanEnd)) | 0,
      o = trackAt(k * STEP, (rnd() < 0.5 ? -1 : 1) * randRange(11, 38), atA),
      y = ground(o.x, o.z).y;
    p.push(o.x, y + randRange(0.5, 3.4), o.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  const m = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: haloUniforms,
      vertexShader:
        'uniform float v,t,px;varying float f;void main(){float h=position.x*3.1+position.z*1.7;vec3 q=position+vec3(sin(t*.7+h),sin(t*1.1+h*2.)*.5,cos(t*.6+h*1.3))*1.1;vec4 p=viewMatrix*vec4(q,1.);f=step(.9,v)*pow(max(0.,sin(t*1.6+h)),6.)*smoothstep(110.,20.,-p.z);gl_PointSize=f>.01?px*.28/-p.z:0.;gl_Position=projectionMatrix*p;}',
      fragmentShader:
        'uniform sampler2D m;varying float f;void main(){float a=texture2D(m,gl_PointCoord).a;gl_FragColor=vec4(vec3(.75,1.,.25)*a*f*2.2,1.);}',
    }),
  );
  m.frustumCulled = false;
  scene.add(m);
}
/* salpicaduras de lluvia en el piso */
export const splashUniforms = {
  t: { value: 0 },
  c: { value: vec3(0, 0, 0) },
  y: { value: 0 },
  sl: { value: vec3(0, 0, 0) },
  px: haloUniforms.px,
};
export const splash = (() => {
  const n = 900,
    p = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) p[i] = Math.random();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: splashUniforms,
      vertexShader:
        'uniform float t,y,px;uniform vec3 c,sl;varying float l;void main(){float k=t*3.2+position.y*17.,id=floor(k);l=fract(k);vec2 r=fract(position.xz+vec2(id*.618,id*.377)*(.4+position.y));vec2 q=mod(r*36.-c.xz,36.)-18.+c.xz;vec3 w=vec3(q.x,y+dot(q-c.xz,sl.xz)+.05,q.y);vec4 p=viewMatrix*vec4(w,1.);gl_PointSize=min(26.,px*.17*(.4+l)/-p.z);gl_Position=projectionMatrix*p;}',
      fragmentShader:
        'varying float l;void main(){vec2 p=gl_PointCoord*2.-1.;p.y=p.y*1.9+.5;float d=length(p),r=.25+.7*l;float a=smoothstep(.2,.0,abs(d-r))*(1.-l)+smoothstep(.16,.0,length(p-vec2(0.,-.55*sin(l*3.14))))*.8*(1.-l);if(a<.03)discard;gl_FragColor=vec4(.8,.86,.9,a*.24);}',
    }),
  );
  m.frustumCulled = false;
  m.visible = false;
  scene.add(m);
  return m;
})();
{
  const a = [],
    p = [];
  for (let i = 0; i < TRACK_N; i += 17) {
    if (track.lampless?.(trackPoints[i])) continue;
    const s = (i / 17) % 2 ? 1 : -1,
      o = trackAt(i * STEP, s * (ROAD_HALF + 1.4), atA);
    if (blocksCut(o.x, o.z, 2) || (s < 0 && inFlight(o.x, o.z))) continue;
    a.push(matrix4(o.x, o.y, o.z, 0, o.h + (s > 0 ? 0 : PI)));
    const q = trackAt(i * STEP, s * 5, atB);
    p.push(
      matrix4(q.x, q.y + 0.05, q.z, 0, q.h).multiply(
        new THREE.Matrix4().makeRotationX(-Math.atan(slopes[i])),
      ),
    );
  }
  const la = instanced(
    merge([
      cyl(0.07, 0.13, 8.5, 0, 4.2, 0, '#30505a', 0, 0, 14),
      cyl(0.2, 0.24, 0.5, 0, 0.2, 0, '#27434c', 0, 0, 14),
      cyl(0.15, 0.17, 0.12, 0, 1.2, 0, '#27434c', 0, 0, 14),
      cyl(0.045, 0.06, 3.3, 1.55, 8.42, 0, '#30505a', 0, PI / 2, 10),
      cyl(0.035, 0.035, 1.5, 0.55, 7.9, 0, '#30505a', 0, -0.85, 8),
      box(1.25, 0.13, 0.36, 3.1, 8.34, 0, '#30505a'),
      box(1.0, 0.07, 0.26, 3.1, 8.42, 0, '#27434c'),
    ]),
    vertexColorMat,
    a,
    true,
  );
  const lb = instanced(new THREE.BoxGeometry(1, 0.06, 0.28).translate(3.1, 8.24, 0), bulbMat, a),
    lp = instanced(new THREE.PlaneGeometry(17, 21).rotateX(-PI / 2), lightPoolMat, p),
    lc = instanced(new THREE.ConeGeometry(3.6, 7.9, 28, 1, true).translate(3.1, 4.25, 0), lightConeMat, a);
  const hd = a.map((m) => vec3(3.1, 8.16, 0).applyMatrix4(m).toArray());
  halos(hd);
  solidPosts(
    a.map((m, i) => ({
      m,
      ref: [
        { o: la, i },
        { o: lb, i },
        { o: lc, i },
      ],
      pool: { o: lp, i, m: p[i] },
    })),
    'farol',
    0.13,
    8.3,
  );
}
/* galería de la loma */
const tunnelIndexes = [];
for (let i = 0; i < TRACK_N; i++) if (track.tunnel?.(trackPoints[i])) tunnelIndexes.push(i);
/* sin túnel los dos quedan fuera de la vía, y ningún tramo cae adentro */
export const tunnelStart = tunnelIndexes[0] ?? -999,
  tunnelEnd = tunnelIndexes.at(-1) ?? -999;
if (track.tunnel) {
  const tun = (w, h, f, lit) => {
    const t = canvasTexture(w, h, f);
    return photoMaterial(
      new THREE.MeshStandardMaterial({ map: t, roughness: 0.82, side: 2, flatShading: true }),
      photos.con,
      photos.panN,
      0.4,
      0.38,
      0.55,
      2.6,
      {
        key: 'tun' + lit,
        f: (F) =>
          F.replace(
            '#include <emissivemap_fragment>',
            '#include <emissivemap_fragment>\n{float al=abs(fract(vMapUv.y*.6032)-.5)*2.;totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.8,.52)*' +
              lit +
              '*(.45+.55*al);}',
          ),
      },
    );
  };
  /* pared por paneles: juntas, huecos del encofrado, franja de seguridad y mugre que chorrea */
  const wallT2 = (g, w, h) => {
    const Y = (m) => (w * (m + 1)) / 9;
    g.fillStyle = '#b9b1a2';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      const v = randRange(-10, 12);
      g.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 250 : 0},${v > 0 ? 235 : 0},${abs(v) / 110})`;
      g.fillRect(0, (i * h) / 4, w, h / 4);
    }
    g.fillStyle = '#efe9dc';
    g.fillRect(Y(0), 0, Y(3.1) - Y(0), h);
    g.fillStyle = '#f2b21c';
    g.fillRect(Y(1.02), 0, Y(1.32) - Y(1.02), h);
    g.fillStyle = '#17323a';
    g.fillRect(Y(1.32), 0, Y(1.42) - Y(1.32), h);
    g.fillStyle = '#2b3a40';
    g.fillRect(Y(-1), 0, Y(0.45) - Y(-1), h);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = 'rgba(20,20,20,.75)';
      g.fillRect(0, (i * h) / 4 - 2, w, 5);
      g.fillStyle = 'rgba(255,250,235,.25)';
      g.fillRect(0, (i * h) / 4 + 3, w, 2);
    }
    for (const m of [3.1, 5.6]) {
      g.fillStyle = 'rgba(20,20,20,.6)';
      g.fillRect(Y(m), 0, 4, h);
    }
    for (let i = 0; i < 4; i++)
      for (const m of [3.8, 4.9, 6.3, 7.3])
        for (const k of [0.25, 0.75]) {
          g.fillStyle = 'rgba(40,36,30,.7)';
          g.beginPath();
          g.arc(Y(m), ((i + k) * h) / 4, 4, 0, 7);
          g.fill();
        }
    for (let i = 0; i < 150; i++) {
      const x0 = Y(randRange(2.6, 8)),
        l = randRange(40, 260),
        y = randRange(0, h),
        q = g.createLinearGradient(x0, 0, x0 - l, 0);
      q.addColorStop(0, 'rgba(58,48,36,' + randRange(0.08, 0.3) + ')');
      q.addColorStop(1, 'rgba(58,48,36,0)');
      g.fillStyle = q;
      g.fillRect(x0 - l, y, l, randRange(2, 13));
    }
    const q = g.createLinearGradient(Y(0), 0, Y(1.6), 0);
    q.addColorStop(0, 'rgba(30,26,20,.7)');
    q.addColorStop(1, 'rgba(30,26,20,0)');
    g.fillStyle = q;
    g.fillRect(Y(0), 0, Y(1.6) - Y(0), h);
    speckle(g, w, h, 5000, 60, 230, 0.06, 3);
  };
  const ceilT = (g, w, h) => {
    g.fillStyle = '#8f887b';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = 'rgba(0,0,0,.34)';
      g.fillRect(0, (i * h) / 4, w, h / 16);
      g.fillStyle = 'rgba(255,245,225,.16)';
      g.fillRect(0, (i * h) / 4 + h / 16, w, 4);
    }
    for (let i = 0; i < 60; i++) {
      g.fillStyle = 'rgba(40,34,26,' + randRange(0.05, 0.2) + ')';
      g.beginPath();
      g.ellipse(randRange(0, w), randRange(0, h), randRange(10, 70), randRange(8, 40), 0, 0, 7);
      g.fill();
    }
    speckle(g, w, h, 4000, 40, 220, 0.07, 3);
  };
  const m = tun(1024, 1024, wallT2, '.62'),
    mC = tun(1024, 1024, ceilT, '.34'),
    mP = photoMaterial(
      new THREE.MeshStandardMaterial({ color: '#d8cdbb', roughness: 0.9 }),
      photos.con,
      photos.panN,
      0.4,
      0.6,
      0.6,
      2.6,
    );
  strip(
    [
      [10.4, -1],
      [10.4, 8],
    ],
    tunnelStart,
    tunnelEnd,
    10,
    m,
    true,
  );
  strip(
    [
      [-11.6, 7.2],
      [-11.6, 9],
      [11.6, 9],
      [11.6, -1],
    ],
    tunnelStart,
    tunnelEnd,
    10,
    mP,
    true,
  );
  strip(
    [
      [-11.6, 7.2],
      [-10, 8],
      [10.4, 8],
    ],
    tunnelStart,
    tunnelEnd,
    10,
    mC,
  );
  const a = [],
    l = [];
  for (let i = tunnelStart; i <= tunnelEnd; i += 5) {
    const o = trackAt(i * STEP, -10.9, atA);
    a.push(matrix4(o.x, o.y + 3.4, o.z, 0, o.h));
    const q = trackAt(i * STEP, 0, atB);
    l.push(matrix4(q.x, q.y + 7.9, q.z, 0, q.h));
  }
  instanced(new THREE.BoxGeometry(1.1, 9, 1.3), mP, a, true);
  for (const q of a) {
    const e = q.elements;
    solidBox('pilar', e[12], e[14], atan2(e[8], e[10]), 0.55, 0.65, e[13] - 6, e[13] + 5);
  }
  instanced(
    new THREE.BoxGeometry(5.3, 0.16, 0.5).translate(0, 0.08, 0),
    new THREE.MeshStandardMaterial({ color: '#5b6468', roughness: 0.6 }),
    l,
  );
  instanced(
    new THREE.BoxGeometry(5, 0.1, 0.35),
    new THREE.MeshBasicMaterial({ color: color3('#ffd9a0').multiplyScalar(2.2) }),
    l,
  );
}
export const roofed = (i) => i >= tunnelStart - 1 && i <= tunnelEnd + 1;
/* ---------- Túnel: tubería, extractores, señales y reflectores ---------- */
if (track.tunnel) {
  const pipe = (d, y, r, c) =>
    strip(
      [...Array(9).keys()].map((i) => [d + cos((i / 8) * 2 * PI) * r, y + sin((i / 8) * 2 * PI) * r]),
      tunnelStart,
      tunnelEnd,
      6,
      new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.5, side: 2 }),
      true,
    );
  pipe(10.18, 5.2, 0.11, '#8b9396');
  pipe(10.18, 4.88, 0.08, '#a8472f');
  pipe(10.2, 5.55, 0.06, '#3b4245');
  const cl = [],
    fan = [],
    ref = [],
    ex = [];
  for (let i = tunnelStart + 2; i <= tunnelEnd - 2; i++) {
    const o = trackAt(i * STEP, 10.2, atA);
    if (i % 2 == 0) cl.push({ m: matrix4(o.x, o.y + 5.2, o.z, 0, o.h) });
    if (i % 4 == 0) ref.push({ m: matrix4(trackAt(i * STEP, 10.33, atB).x, atB.y + 0.95, atB.z, 0, atB.h) });
  }
  for (let i = tunnelStart + 12; i < tunnelEnd - 8; i += 24)
    for (const d of [-3.2, 3.2]) {
      const o = trackAt(i * STEP, d, atA);
      fan.push({ m: matrix4(o.x, o.y + 7.05, o.z, 0, o.h) });
    }
  for (let i = tunnelStart + 8; i < tunnelEnd - 4; i += 22) {
    const o = trackAt(i * STEP, 10.28, atA);
    ex.push({ m: matrix4(o.x, o.y + 2.5, o.z, 0, o.h - PI / 2) });
  }
  instancedChunks([[merge([box(0.34, 0.9, 0.06, 0, 0, 0, '#5a6063')]), vertexColorMat]], cl, 260, false);
  instancedChunks(
    [
      [
        merge([
          cyl(0.55, 0.55, 2.6, 0, 0, 0, '#7d868a', PI / 2, 0, 22),
          cyl(0.62, 0.55, 0.22, 0, 0, 1.35, '#5a6367', PI / 2, 0, 22),
          cyl(0.55, 0.62, 0.22, 0, 0, -1.35, '#5a6367', PI / 2, 0, 22),
          cyl(0.44, 0.44, 2.64, 0, 0, 0, '#15181a', PI / 2, 0, 18),
          box(0.12, 0.5, 0.12, 0, 0.65, 0.8, '#4b5255'),
          box(0.12, 0.5, 0.12, 0, 0.65, -0.8, '#4b5255'),
        ]),
        vertexColorMat,
      ],
    ],
    fan,
    320,
    true,
  );
  instancedChunks(
    [
      [
        new THREE.BoxGeometry(0.05, 0.12, 0.3),
        new THREE.MeshBasicMaterial({ color: color3('#ffb347').multiplyScalar(1.5) }),
      ],
    ],
    ref,
    300,
    false,
  );
  instancedChunks(
    [
      [
        new THREE.PlaneGeometry(1.7, 0.62),
        new THREE.MeshBasicMaterial({
          map: canvasTexture(
            256,
            96,
            (g) => {
              g.fillStyle = '#0c7a4c';
              g.fillRect(0, 0, 256, 96);
              g.strokeStyle = '#eafff2';
              g.lineWidth = 5;
              g.strokeRect(5, 5, 246, 86);
              g.fillStyle = '#eafff2';
              g.font = '800 50px "Barlow Condensed",Arial Narrow,sans-serif';
              g.textAlign = 'center';
              g.fillText('SALIDA  →', 128, 65);
            },
            false,
          ),
          color: '#cfcfcf',
          side: 2,
        }),
      ],
    ],
    ex,
    300,
    false,
  );
}
