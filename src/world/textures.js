import * as THREE from 'three';
import { cos, hypot, randRange, sin } from '../core/util.js';

export function canvasTexture(w, h, f, rep = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  f(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/* ---------- Texturas generadas ---------- */
/* ---------- Texturas fotográficas (dominio público: ambientCG y Poly Haven) ---------- */
const textureLoader = new THREE.TextureLoader();
const loadPhoto = (n, data) => {
  const t = textureLoader.load('tex/' + n + '.webp', undefined, undefined, () => {
    const c = document.createElement('canvas');
    c.width = c.height = 2;
    const g = c.getContext('2d');
    g.fillStyle = data ? '#8080ff' : '#8a8a86';
    g.fillRect(0, 0, 2, 2);
    t.image = c;
    t.needsUpdate = true;
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (!data) t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
export const wetnessUniform = { value: 0 };
export const photos = {
  asf: loadPhoto('asfalto'),
  asfN: loadPhoto('asfalto_n', 1),
  con: loadPhoto('concreto'),
  pan: loadPhoto('panete'),
  panN: loadPhoto('panete_n', 1),
  pas: loadPhoto('pasto'),
  pasN: loadPhoto('pasto_n', 1),
  roc: loadPhoto('roca'),
  rocN: loadPhoto('roca_n', 1),
  tie: loadPhoto('tierra'),
  are: loadPhoto('arena'),
};
/* proyecta una foto y su relieve sobre cualquier superficie, en metros del mundo */
const TRI = `uniform float wetA;varying vec3 vW,vWN;uniform sampler2D phC,phN;uniform vec4 phK;
vec3 triC(sampler2D t,vec3 p,vec3 w){return texture2D(t,p.zy).rgb*w.x+texture2D(t,p.xz).rgb*w.y+texture2D(t,p.xy).rgb*w.z;}
vec3 triN(sampler2D t,vec3 p,vec3 w){vec2 a=texture2D(t,p.zy).xy*2.-1.,b=texture2D(t,p.xz).xy*2.-1.,c=texture2D(t,p.xy).xy*2.-1.;return vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(c.x,c.y,0.)*w.z;}
vec3 triW(vec3 n){vec3 w=pow(abs(n),vec3(4.));return w/(w.x+w.y+w.z);}`;
const VW = `#include <begin_vertex>
#ifdef USE_INSTANCING
vW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;vWN=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*objectNormal);
#else
vW=(modelMatrix*vec4(transformed,1.)).xyz;vWN=normalize(mat3(modelMatrix)*objectNormal);
#endif`;
export function photoMaterial(m, c, n, sc, mul, nk, avg = 1.7, extra) {
  m.onBeforeCompile = (h) => {
    Object.assign(
      h.uniforms,
      {
        phC: { value: c },
        phN: { value: n },
        phK: { value: new THREE.Vector4(sc, mul, nk, avg) },
        wetA: wetnessUniform,
      },
      extra?.u || {},
    );
    h.vertexShader = h.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW,vWN;')
      .replace('#include <begin_vertex>', VW);
    h.fragmentShader = h.fragmentShader
      .replace('#include <common>', '#include <common>\n' + TRI + (extra?.head || ''))
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nvec3 tw=triW(vWN);diffuseColor.rgb*=mix(vec3(1.),triC(phC,vW*phK.x,tw)*phK.w,phK.y);float wup=wetA*(.35+.65*max(vWN.y,0.));diffuseColor.rgb*=1.-.4*wup;',
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.22,wup*.8);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal=normalize(normal+(viewMatrix*vec4(triN(phN,vW*phK.x,tw)*phK.z,0.)).xyz);',
      );
    if (extra?.f) h.fragmentShader = extra.f(h.fragmentShader);
  };
  m.customProgramCacheKey = () => 'real' + (extra?.key || '');
  return m;
}

export const speckle = (g, w, h, n, a, b, al, s = 2) => {
  for (let i = 0; i < n; i++) {
    const v = randRange(a, b) | 0;
    g.fillStyle = `rgba(${v},${v},${v},${al})`;
    g.fillRect(randRange(0, w), randRange(0, h), randRange(1, s), randRange(1, s));
  }
};
/* mapa de normales a partir de una altura en mosaico */
function normT(n, k, f) {
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true });
  f(g, n);
  const a = g.getImageData(0, 0, n, n).data,
    o = g.createImageData(n, n),
    H = (x, y) => a[(((y + n) % n) * n + ((x + n) % n)) * 4];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dx = ((H(x - 1, y) - H(x + 1, y)) * k) / 255,
        dy = ((H(x, y + 1) - H(x, y - 1)) * k) / 255,
        l = hypot(dx, dy, 1),
        i = (y * n + x) * 4;
      o.data.set(
        [((dx / l) * 0.5 + 0.5) * 255, ((dy / l) * 0.5 + 0.5) * 255, ((1 / l) * 0.5 + 0.5) * 255, 255],
        i,
      );
    }
  g.putImageData(o, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
export const crack = (g, x, y, n, w, c) => {
  g.strokeStyle = c;
  g.lineWidth = w;
  g.beginPath();
  g.moveTo(x, y);
  let a = randRange(0, 6);
  for (let i = 0; i < n; i++) {
    a += randRange(-0.7, 0.7);
    x += cos(a) * randRange(8, 24);
    y += sin(a) * randRange(8, 24);
    g.lineTo(x, y);
  }
  g.stroke();
};
