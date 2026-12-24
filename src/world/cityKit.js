import * as THREE from 'three';
import { PI, abs, cos, floor, hypot, max, min, sin } from '../core/util.js';
import { track } from '../config/tracks.js';
import { scene } from '../render/renderer.js';
import { canvasTexture } from './textures.js';
import { facadeMats, roofMat, shopMat } from './city.js';
import { haloUniforms } from './scenery.js';
import { clump, canopy, leafMat, limb, windUniform } from './vegetation.js';
import { matrix4, merge, vertexColorMat } from './geometry.js';
import { solidBox } from './solids.js';
import { cutDistance } from './shortcut.js';
import { ground } from './track.js';

const { round } = Math;

/* ---------- Herramientas para armar ciudades ---------- */
/*
 * Las usan las zonas de Los Ángeles (`la*.js`). Aquí solo hay funciones: nada se dibuja ni gasta azar
 * al cargar, para que las demás pistas no cambien.
 */
export const rgb = (h, k = 1) => new THREE.Color(h).multiplyScalar(k);
/* una sola vez, y solo si alguien lo pide */
const once = (f) => {
  let v;
  return () => (v ??= f());
};
/** Material con luz propia que sube y baja con el ambiente, igual que las ventanas de las fachadas. */
export const nightLit = (m) => {
  facadeMats.push(m);
  return m;
};

/* ---------- Mallas por sectores ---------- */
/* junta muchas piezas distintas en una malla por sector, para que lo que no se ve no se dibuje */
export class Batch {
  constructor(mat, { cell = 330, shadow = true, extra = {} } = {}) {
    Object.assign(this, { mat, cell, shadow, extra, sectors: new Map() });
  }
  at(x, z) {
    const k = floor(x / this.cell) + '_' + floor(z / this.cell);
    if (!this.sectors.has(k))
      this.sectors.set(k, {
        position: [],
        normal: [],
        uv: [],
        color: [],
        ...Object.fromEntries(Object.keys(this.extra).map((e) => [e, []])),
      });
    this.now = this.sectors.get(k);
    return this;
  }
  /** Cuadro de cuatro esquinas. `u` son sus coordenadas de textura en el mismo orden y `more`, atributos propios. */
  quad(a, b, c, d, n, u, k, more, low = k) {
    const o = this.now;
    for (const [v, i] of [
      [a, 0],
      [b, 1],
      [c, 2],
      [a, 0],
      [c, 2],
      [d, 3],
    ]) {
      const q = i < 2 ? low : k;
      o.position.push(v[0], v[1], v[2]);
      o.normal.push(n[0], n[1], n[2]);
      o.uv.push(u[i * 2], u[i * 2 + 1]);
      o.color.push(q.r, q.g, q.b);
      for (const e in more) o[e].push(...more[e]);
    }
  }
  tri(a, b, c, n, k, more) {
    const o = this.now;
    for (const v of [a, b, c]) {
      o.position.push(v[0], v[1], v[2]);
      o.normal.push(n[0], n[1], n[2]);
      o.uv.push(0, 0);
      o.color.push(k.r, k.g, k.b);
      for (const e in more) o[e].push(...more[e]);
    }
  }
  done() {
    for (const o of this.sectors.values()) {
      const g = new THREE.BufferGeometry();
      for (const k in o)
        g.setAttribute(k, new THREE.Float32BufferAttribute(o[k], this.extra[k] || (k == 'uv' ? 2 : 3)));
      const m = new THREE.Mesh(g, this.mat);
      m.castShadow = this.shadow;
      m.receiveShadow = true;
      scene.add(m);
    }
    this.sectors.clear();
  }
}
const NO_UV = [0, 0, 0, 0, 0, 0, 0, 0],
  FULL_UV = [0, 0, 1, 0, 1, 1, 0, 1];
/** Lugar de una pieza en el mundo: `q` pasa un punto local a mundo y `n`, una dirección. */
export const place = (x, y, z, a) => {
  const c = cos(a),
    s = sin(a);
  return {
    x,
    y,
    z,
    a,
    q: (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c],
    n: (lx, lz, ly = 0) => [lx * c + lz * s, ly, -lx * s + lz * c],
  };
};
/** Caja en coordenadas locales. */
export function putBox(B, o, x0, x1, y0, y1, z0, z1, k) {
  const A = o.q(x0, y0, z1),
    b = o.q(x1, y0, z1),
    c = o.q(x1, y1, z1),
    d = o.q(x0, y1, z1),
    e = o.q(x0, y0, z0),
    f = o.q(x1, y0, z0),
    g = o.q(x1, y1, z0),
    h = o.q(x0, y1, z0);
  B.quad(A, b, c, d, o.n(0, 1), NO_UV, k);
  B.quad(f, e, h, g, o.n(0, -1), NO_UV, k);
  B.quad(b, f, g, c, o.n(1, 0), NO_UV, k);
  B.quad(e, A, d, h, o.n(-1, 0), NO_UV, k);
  B.quad(d, c, g, h, [0, 1, 0], NO_UV, k);
  B.quad(e, f, b, A, [0, -1, 0], NO_UV, k);
}

/* ---------- Vidrio de torre ---------- */
/*
 * La retícula de la fachada se calcula en el shader: `uv` va en ventanas y pisos, así que cualquier forma
 * de torre sirve. `glass` es el color del vidrio y `grid`, [ancho del marco, alto del antepecho, semilla,
 * proporción de oficinas encendidas]. De lejos la retícula se funde en su promedio, sin parpadeo.
 */
const towerMat = once(() => {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 1,
    roughness: 1,
    emissive: '#fff',
    envMapIntensity: 1.25,
  });
  m.onBeforeCompile = (h) => {
    h.vertexShader = h.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 glass;attribute vec4 grid;varying vec3 vGl;varying vec4 vGr;varying vec2 vT;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGl=glass;vGr=grid;vT=uv;');
    h.fragmentShader = h.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vGl;varying vec4 vGr;varying vec2 vT;
float hT(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec2 tw=fwidth(vT)+1e-4,tc=floor(vT),tf=fract(vT);float far=smoothstep(.35,1.,max(tw.x,tw.y));
float fx=mix(1.-smoothstep(vGr.x-tw.x,vGr.x+tw.x,min(tf.x,1.-tf.x)),vGr.x*2.,smoothstep(.3,.8,tw.x));
float fy=mix(1.-smoothstep(vGr.y-tw.y,vGr.y+tw.y,tf.y),vGr.y,smoothstep(.3,.8,tw.y));
float gls=(1.-fx)*(1.-fy);float pn=hT(tc+vGr.z);
vec3 frame=diffuseColor.rgb;diffuseColor.rgb=mix(frame,vGl*mix(.93+.14*pn,1.,far),gls);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.62,.07+.05*pn*(1.-far),gls);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mix(.05,.94,gls);')
      .replace(
        '#include <normal_fragment_maps>',
        /* cada paño queda un pelo torcido: así el reflejo se quiebra como en un edificio de verdad */
        `normal=normalize(normal+(vec3(pn,hT(tc+vGr.z+4.),hT(tc+vGr.z+8.))-.5)*.016*gls*(1.-far));`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `float flo=hT(vec2(tc.y,vGr.z*3.)),rat=vGr.w*(.15+1.25*flo*flo),on=mix(step(hT(tc*1.7+vGr.z+2.),rat),rat,far);
totalEmissiveRadiance*=emissive.r*.36*on*gls*mix(vec3(1.,.74,.44),vec3(.8,.93,1.),step(.62,hT(vec2(tc.y,vGr.z+6.))))*(.18+.82*pn*pn)*mix(.35+.8*smoothstep(.1,.95,tf.y),.85,far);`,
      );
  };
  m.customProgramCacheKey = () => 'torre';
  return nightLit(m);
});
/** Vidrios que usan las torres. */
export const GLASS = {
  azul: '#6f9fc2',
  humo: '#59646e',
  bronce: '#a27a55',
  verde: '#6f9f97',
  plata: '#b4c0c8',
  noche: '#39434f',
};
/* contornos en planta, en metros */
export const shapes = {
  rect: (w, d) => [
    [-w, -d],
    [w, -d],
    [w, d],
    [-w, d],
  ],
  chaflan: (w, d, c = 4) => [
    [-w + c, -d],
    [w - c, -d],
    [w, -d + c],
    [w, d - c],
    [w - c, d],
    [-w + c, d],
    [-w, d - c],
    [-w, -d + c],
  ],
  redondo: (w, d, n = 22) =>
    [...Array(n).keys()].map((i) => [cos((i / n) * 2 * PI) * w, sin((i / n) * 2 * PI) * d]),
  lente: (w, d, n = 9) => {
    const p = [];
    for (const s of [-1, 1])
      for (let i = 0; i < n; i++) {
        const t = (i / n) * 2 - 1;
        p.push([-s * t * -w, s * d * (0.35 + 0.65 * (1 - t * t))]);
      }
    return p;
  },
  cruz: (w, d, c = 5) => [
    [-w + c, -d],
    [w - c, -d],
    [w - c, -d + c],
    [w, -d + c],
    [w, d - c],
    [w - c, d - c],
    [w - c, d],
    [-w + c, d],
    [-w + c, d - c],
    [-w, d - c],
    [-w, -d + c],
    [-w + c, -d + c],
  ],
};
/** Todas las mallas que arman una ciudad. Se crean juntas y se cierran con `done()`. */
export function cityBatches() {
  const B = {
    tower: new Batch(towerMat(), { extra: { glass: 3, grid: 4 } }),
    walls: facadeMats.slice(0, 4).map((m) => new Batch(m)),
    shop: new Batch(shopMat),
    solid: new Batch(roofMat),
    glow: new Batch(glowMat(), { shadow: false }),
    ads: new Batch(adsMat(), { shadow: false }),
    murals: new Batch(muralMat(), { shadow: false }),
  };
  B.done = () => {
    for (const k of ['tower', 'shop', 'solid', 'glow', 'ads', 'murals']) B[k].done();
    B.walls.forEach((b) => b.done());
  };
  return B;
}
/** Un cuerpo de torre: `shape` en planta, de `y0` a `y1`, que puede angostarse (`s1`) y girar (`twist`). */
export function putTower(
  B,
  o,
  shape,
  y0,
  y1,
  { frame, glass, grid, s0 = 1, s1 = 1, twist = 0, bay = 1.6, slant = 0 },
) {
  const T = B.tower.at(o.x, o.z),
    gl = rgb(glass),
    fr = rgb(frame),
    more = { glass: [gl.r, gl.g, gl.b], grid },
    rows = twist ? 12 : 1,
    cap = [];
  let area = 0;
  shape.forEach(([x, z], i) => {
    const [X, Z] = shape[(i + 1) % shape.length];
    area += x * Z - X * z;
  });
  const pts = area > 0 ? shape : [...shape].reverse(),
    n = pts.length,
    top = Math.max(...pts.map((p) => abs(p[0])));
  const at = (i, t) => {
    const [x, z] = pts[(i + n) % n],
      k = s0 + (s1 - s0) * t,
      w = twist * t,
      X = (x * cos(w) - z * sin(w)) * k,
      Z = (x * sin(w) + z * cos(w)) * k;
    return [X, y0 + (y1 - y0) * t + (t == 1 ? (slant * x) / top : 0), Z];
  };
  let u = 0;
  for (let i = 0; i < n; i++) {
    const [x, z] = pts[i],
      [X, Z] = pts[(i + 1) % n],
      l = hypot(X - x, Z - z),
      bays = max(1, round(l / bay));
    for (let r = 0; r < rows; r++) {
      const t0 = r / rows,
        t1 = (r + 1) / rows,
        a = at(i, t0),
        b = at(i + 1, t0),
        c = at(i + 1, t1),
        d = at(i, t1),
        ex = b[0] - a[0],
        ez = b[2] - a[2],
        el = hypot(ex, ez);
      T.quad(
        o.q(...b),
        o.q(...a),
        o.q(...d),
        o.q(...c),
        o.n(ez / el, -ex / el),
        [u + bays, a[1] / 3.8, u, a[1] / 3.8, u, d[1] / 3.8, u + bays, c[1] / 3.8],
        fr,
        more,
      );
    }
    u += bays;
    cap.push(at(i, 1));
  }
  /* techo: un abanico desde el centro */
  const cy = cap.reduce((s, p) => s + p[1], 0) / n,
    S = B.solid.at(o.x, o.z),
    k = rgb('#8d8a84');
  for (let i = 0; i < n; i++) S.tri(o.q(0, cy, 0), o.q(...cap[(i + 1) % n]), o.q(...cap[i]), [0, 1, 0], k);
  return cap.map((p) => [p[0], p[2]]);
}
/** Franja encendida que rodea un contorno a la altura `y`. */
export function putHalo(B, o, shape, y, h, color, k = 1.01) {
  const G = B.glow.at(o.x, o.z),
    c = rgb(color);
  shape.forEach(([x, z], i) => {
    const [X, Z] = shape[(i + 1) % shape.length],
      l = hypot(X - x, Z - z) || 1;
    G.quad(
      o.q(x * k, y, z * k),
      o.q(X * k, y, Z * k),
      o.q(X * k, y + h, Z * k),
      o.q(x * k, y + h, z * k),
      o.n((Z - z) / l, -(X - x) / l),
      NO_UV,
      c,
    );
  });
}

/* ---------- Neón y bombillos ---------- */
/** Luz pura por color de vértice: apagada de día, brilla con lluvia y de noche. */
export const glowMat = once(() => {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: 2 });
  m.onBeforeCompile = (h) => {
    h.uniforms.gV = haloUniforms.v;
    h.fragmentShader = h.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float gV;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=mix(.62,3.1,gV);');
  };
  m.customProgramCacheKey = () => 'neon';
  return m;
});

/* ---------- Carteles y murales ---------- */
const FONT = '"Barlow Condensed",Arial Narrow,sans-serif';
export const write = (g, t, x, y, size, color, w, style = 'italic 800', align = 'left') => {
  g.font = `${style} ${size}px ${FONT}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.fillText(t, x, y, w);
};
/* ocho anuncios inventados en un atlas de 2 x 4 */
const ADS = [
  (g, w, h) => {
    sunset(g, w, h, ['#3b1f52', '#c2416b', '#ff9a4d'], '#ffe08a', w * 0.78, h * 0.62, 105);
    write(g, 'RADIO ESMOG', 40, 150, 136, '#fff6ea', 640);
    write(g, '101.7', 44, 232, 84, '#6fe3d6', 400);
  },
  (g, w, h) => {
    fill(g, '#e4553f', 0, 0, w, h);
    g.fillStyle = '#f2b705';
    g.beginPath();
    g.arc(820, 150, 118, PI, 0);
    g.fill();
    g.fillStyle = '#5f9e3a';
    for (let i = 0; i < 9; i++) g.fillRect(710 + i * 25, 132 - (i % 2) * 14, 18, 26);
    write(g, 'TACOS', 40, 128, 128, '#fff6ea', 560);
    write(g, 'Don Chuy, hasta las 4 a. m.', 42, 212, 68, '#ffe3b0', 610, '700');
  },
  (g, w, h) => {
    fill(g, '#0b1a26', 0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `rgba(200,240,74,${0.25 + 0.6 * ((i * 7) % 10) * 0.1})`;
      g.beginPath();
      g.arc((i * 397) % w, (i * 151) % h, 4 + (i % 4) * 3, 0, 7);
      g.fill();
    }
    write(g, 'COCUYO', w / 2, 150, 158, '#c8f04a', 900, 'italic 900', 'center');
    write(g, 'La película. Este verano', w / 2, 218, 58, '#eafff2', 800, '600', 'center');
  },
  (g, w, h) => {
    fill(g, '#12a596', 0, 0, w, h);
    fill(g, '#0d8176', 0, h * 0.72, w, h);
    g.fillStyle = '#fff6ea';
    g.beginPath();
    g.roundRect(805, 56, 92, 176, 26);
    g.fill();
    fill(g, '#1d4f8f', 805, 112, 92, 56);
    fill(g, '#fff6ea', 832, 30, 38, 34);
    write(g, 'Agua Marea', 42, 138, 132, '#fff6ea', 690);
    write(g, 'Fría de verdad', 46, 214, 70, '#d7fff5', 600, '600');
  },
  (g, w, h) => {
    fill(g, '#f2b705', 0, 0, w, h);
    write(g, '¿TE CHOCARON?', 40, 128, 128, '#17191b', 940, '900');
    write(g, 'Llama a la abogada Tormenta', 42, 212, 74, '#7d2bd0', 920, '700');
  },
  (g, w, h) => {
    fill(g, '#f6efe2', 0, 0, w, h);
    g.strokeStyle = '#17191b';
    g.lineWidth = 34;
    g.beginPath();
    g.arc(840, 128, 84, 0, 7);
    g.stroke();
    g.lineWidth = 9;
    g.beginPath();
    g.arc(840, 128, 48, 0, 7);
    g.stroke();
    write(g, 'GOMAS EL PRIMO', 40, 138, 122, '#e4553f', 670);
    write(g, 'Nuevas, usadas y peladas', 42, 212, 66, '#17191b', 650, '600');
  },
  (g, w, h) => {
    sunset(g, w, h, ['#0e3a5c', '#2a8fa0', '#ffd08a'], '#fff3dc', w * 0.2, h * 0.7, 80);
    write(g, 'VUELA A LA ISLA', w - 40, 140, 120, '#fff6ea', 660, 'italic 800', 'right');
    write(g, 'Dos salidas por día', w - 42, 214, 66, '#ffe3b0', 600, '600', 'right');
  },
  (g, w, h) => {
    fill(g, '#1b1f22', 0, 0, w, h);
    g.fillStyle = '#f2b705';
    g.beginPath();
    for (const [x, y] of [
      [880, 18],
      [790, 140],
      [846, 140],
      [810, 240],
      [930, 104],
      [868, 104],
    ])
      g.lineTo(x, y);
    g.fill();
    write(g, 'CHISPA', 40, 168, 178, '#f2b705', 680, 'italic 900');
    write(g, 'Prende rápido', 46, 230, 56, '#f6efe2', 560, '600');
  },
];
const fill = (g, c, x, y, w, h) => {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
};
function sunset(g, w, h, cs, sun, x, y, r) {
  const q = g.createLinearGradient(0, 0, 0, h);
  cs.forEach((c, i) => q.addColorStop(i / (cs.length - 1), c));
  g.fillStyle = q;
  g.fillRect(0, 0, w, h);
  g.fillStyle = sun;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
}
export const ADS_N = ADS.length;
const adsMat = once(() => {
  const t = canvasTexture(
    2048,
    1024,
    (g) =>
      ADS.forEach((draw, i) => {
        g.save();
        g.translate((i % 2) * 1024, floor(i / 2) * 256);
        g.beginPath();
        g.rect(0, 0, 1024, 256);
        g.clip();
        draw(g, 1024, 256);
        g.restore();
      }),
    false,
  );
  return nightLit(
    new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#fff', roughness: 0.6 }),
  );
});
/** Cartel de `w` metros (su alto es la cuarta parte), centrado en el punto local y mirando hacia +z. */
export function putAd(B, o, id, w, y, z = 0, both = false) {
  const h = w / 4,
    u = (id % 2) / 2,
    v = 1 - (floor(id / 2) + 1) / 4,
    uv = [u, v, u + 0.5, v, u + 0.5, v + 0.25, u, v + 0.25],
    A = B.ads.at(o.x, o.z),
    k = rgb('#ffffff'),
    dark = rgb('#30383c');
  A.quad(
    o.q(-w / 2, y, z + 0.16),
    o.q(w / 2, y, z + 0.16),
    o.q(w / 2, y + h, z + 0.16),
    o.q(-w / 2, y + h, z + 0.16),
    o.n(0, 1),
    uv,
    k,
  );
  if (both)
    A.quad(
      o.q(w / 2, y, z - 0.16),
      o.q(-w / 2, y, z - 0.16),
      o.q(-w / 2, y + h, z - 0.16),
      o.q(w / 2, y + h, z - 0.16),
      o.n(0, -1),
      uv,
      k,
    );
  putBox(
    B.solid.at(o.x, o.z),
    o,
    -w / 2 - 0.25,
    w / 2 + 0.25,
    y - 0.25,
    y + h + 0.25,
    z - 0.14,
    z + 0.14,
    dark,
  );
}
/* cuatro murales cuadrados: para las paredes ciegas que dan a la calle */
const MURALS = [
  (g, S) => {
    sunset(g, S, S, ['#2a1b52', '#a83a78', '#ff8a4d', '#ffd27a'], '#fff0c0', S * 0.5, S * 0.62, S * 0.2);
    for (let i = 0; i < 7; i++) fill(g, '#d9536a', S * 0.28, S * (0.6 + i * 0.035), S * 0.44, 3 + i * 2);
    g.fillStyle = '#1a1030';
    for (const [x, h] of [
      [0.16, 0.66],
      [0.3, 0.5],
      [0.8, 0.72],
    ]) {
      g.fillRect(S * x - 5, S * (1 - h), 10, S * h);
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * 2 * PI;
        g.beginPath();
        g.ellipse(S * x + cos(a) * 34, S * (1 - h) + sin(a) * 22, 40, 8, a, 0, 7);
        g.fill();
      }
    }
  },
  (g, S) => {
    fill(g, '#12a596', 0, 0, S, S);
    const c = ['#f2b705', '#e4553f', '#fff6ea', '#1d3fb8', '#e58fb0'];
    for (let i = 0; i < 9; i++) {
      g.strokeStyle = c[i % 5];
      g.lineWidth = S * 0.05;
      g.beginPath();
      g.arc(S * 0.1, S * 1.02, S * (0.18 + i * 0.105), PI, 2 * PI);
      g.stroke();
    }
    write(g, 'SOL', S * 0.94, S * 0.3, S * 0.3, '#fff6ea', S * 0.5, 'italic 900', 'right');
  },
  (g, S) => {
    /* un colibrí hecho de planos de color */
    fill(g, '#f3d9b8', 0, 0, S, S);
    const poly = (c, ...p) => {
      g.fillStyle = c;
      g.beginPath();
      for (let i = 0; i < p.length; i += 2) g.lineTo(p[i] * S, p[i + 1] * S);
      g.fill();
    };
    poly('#1d8f86', 0.34, 0.42, 0.56, 0.36, 0.66, 0.6, 0.5, 0.78);
    poly('#e4553f', 0.34, 0.42, 0.5, 0.78, 0.38, 0.66);
    poly('#1d3fb8', 0.48, 0.42, 0.92, 0.06, 0.66, 0.56);
    poly('#6fe3d6', 0.52, 0.4, 0.62, 0.04, 0.92, 0.06);
    poly('#7d2bd0', 0.5, 0.78, 0.66, 0.6, 0.82, 0.94, 0.7, 0.84, 0.64, 0.98);
    poly('#14523f', 0.24, 0.36, 0.42, 0.32, 0.46, 0.44, 0.34, 0.5);
    poly('#17191b', 0.02, 0.4, 0.26, 0.385, 0.27, 0.41);
    g.fillStyle = '#fff6ea';
    g.beginPath();
    g.arc(S * 0.33, S * 0.4, S * 0.016, 0, 7);
    g.fill();
  },
  (g, S) => {
    fill(g, '#1b2a4a', 0, 0, S, S);
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 6; j++) {
        g.fillStyle = ['#f2b705', '#e4553f', '#12a596', '#f6efe2'][(i * 5 + j * 3) % 4];
        g.beginPath();
        const x = (i * S) / 6,
          y = (j * S) / 6,
          s = S / 6;
        if ((i + j) % 3 == 0) g.arc(x + s / 2, y + s / 2, s * 0.42, 0, 7);
        else if ((i + j) % 3 == 1) {
          g.moveTo(x, y);
          g.lineTo(x + s, y);
          g.lineTo(x, y + s);
        } else (g.arc(x, y, s, 0, PI / 2), g.lineTo(x, y));
        g.fill();
      }
  },
];
const muralMat = once(
  () =>
    new THREE.MeshStandardMaterial({
      roughness: 0.92,
      map: canvasTexture(
        1024,
        1024,
        (g) =>
          MURALS.forEach((draw, i) => {
            g.save();
            g.translate((i % 2) * 512, (i >> 1) * 512);
            g.beginPath();
            g.rect(0, 0, 512, 512);
            g.clip();
            draw(g, 512);
            /* pintura gastada */
            g.globalAlpha = 0.1;
            for (let k = 0; k < 90; k++)
              fill(
                g,
                k % 2 ? '#fff' : '#3a3026',
                (k * 137) % 512,
                (k * 71) % 512,
                3 + (k % 9),
                20 + (k % 60),
              );
            g.restore();
          }),
        false,
      ),
    }),
);

/* ---------- Bloques bajos ---------- */
export const STUCCO = [
  '#e9d9bd',
  '#d9a98a',
  '#f0e9dc',
  '#c9b79a',
  '#b8c4b4',
  '#d8c9b2',
  '#c98f72',
  '#e6cdb8',
  '#b7bcc0',
  '#e2d3a8',
];
/**
 * Edificio de una a ocho plantas con techo plano. `front` es el lado de la tienda: 1 da a +x y -1 a -x.
 * `mural`, si viene, pinta la pared ciega que ve el que llega: `[número, lado]`.
 */
export function putBlock(B, x, z, w, d, h, y, a, R, { front = 0, mural, color, style, solid = true } = {}) {
  const o = place(x, y, z, a),
    W = w / 2,
    D = d / 2,
    y0 = front ? 4 : 0,
    fl = max(front ? 0 : 1, round((h - y0) / 3.4)),
    H = y0 + fl * 3.4,
    k = rgb(color || STUCCO[floor(R(0, STUCCO.length))], R(0.86, 1)),
    dirty = k.clone().multiplyScalar(0.62),
    trim = rgb(R() < 0.6 ? '#f2ece0' : '#6b5a4c'),
    F = B.walls[style ?? (h > 20 ? 2 : R() < 0.5 ? 0 : 3)].at(x, z),
    S = B.solid.at(x, z),
    oy = floor(R(0, 8)),
    ox = floor(R(0, 8));
  if (solid) solidBox('edif', x, z, a, W, D, y - 3, y + H + 1.2);
  for (const [ax, L, s] of [
    [1, D, 1],
    [1, D, -1],
    [0, W, 1],
    [0, W, -1],
  ]) {
    const p = ax ? (l, v) => o.q(s * W, v, -s * l) : (l, v) => o.q(s * l, v, s * D),
      n = ax ? o.n(s, 0) : o.n(0, s),
      bays = max(2, round((L * 2) / 3.7)),
      blank = mural && !ax && s == mural[1],
      u = ox / 8;
    if (blank) {
      S.quad(p(-L, -6), p(L, -6), p(L, H), p(-L, H), n, NO_UV, k);
      const side = min(L * 2 - 0.8, H - 1),
        m = (l, v) => {
          const q = p(l, v);
          return [q[0] + n[0] * 0.05, q[1], q[2] + n[2] * 0.05];
        },
        mu = (mural[0] % 2) / 2,
        mv = 1 - ((mural[0] >> 1) + 1) / 2;
      B.murals
        .at(x, z)
        .quad(
          m(-L + 0.4, 0.5),
          m(L - 0.4, 0.5),
          m(L - 0.4, 0.5 + side),
          m(-L + 0.4, 0.5 + side),
          n,
          [mu, mv, mu + 0.5, mv, mu + 0.5, mv + 0.5, mu, mv + 0.5],
          rgb('#fff'),
        );
      continue;
    }
    if (fl)
      F.quad(
        p(-L, y0),
        p(L, y0),
        p(L, H),
        p(-L, H),
        n,
        [u, oy / 8, u + bays / 8, oy / 8, u + bays / 8, (oy + fl) / 8, u, (oy + fl) / 8],
        k,
        undefined,
        front ? k : dirty,
      );
    S.quad(p(-L, -8), p(L, -8), p(L, front ? 0 : 0.02), p(-L, front ? 0 : 0.02), n, NO_UV, dirty);
    if (!front) continue;
    if (ax && s == front) {
      const m = max(1, round((L * 2) / 9));
      for (let i = 0; i < m; i++) {
        const c = floor(R(0, 12)),
          cu = (c % 4) / 4,
          cv = 1 - (floor(c / 4) + 1) / 3,
          l0 = -L + (i * 2 * L) / m,
          l1 = l0 + (2 * L) / m;
        B.shop
          .at(x, z)
          .quad(
            p(l0, -0.6),
            p(l1, -0.6),
            p(l1, y0),
            p(l0, y0),
            n,
            [cu, cv, cu + 0.25, cv, cu + 0.25, cv + 1 / 3, cu, cv + 1 / 3],
            rgb('#efe6d6'),
          );
      }
    } else S.quad(p(-L, 0), p(L, 0), p(L, y0), p(-L, y0), n, NO_UV, k);
  }
  /* techo plano con pretil, máquinas de aire y tragaluces */
  putBox(S, o, -W, W, H, H + 0.05, -D, D, rgb('#a9a298'));
  for (const s of [-1, 1]) {
    putBox(S, o, -W - 0.15, W + 0.15, H - 0.1, H + 0.95, s * D - 0.18, s * D + 0.18, trim);
    putBox(S, o, s * W - 0.18, s * W + 0.18, H - 0.1, H + 0.95, -D, D, trim);
  }
  for (let i = 0; i < 1 + floor(R(0, 3)); i++) {
    const X = R(-W + 2, W - 2),
      Z = R(-D + 2, D - 2);
    putBox(S, o, X - 0.9, X + 0.9, H, H + R(1, 1.7), Z - 1.1, Z + 1.1, rgb('#b9bdbb'));
  }
  return { o, H, W, D };
}

/* ---------- Plantas de clima seco ---------- */
/* el mismo vaivén de las hojas, para que el tronco y la copa se muevan juntos */
const swayMat = () => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  m.onBeforeCompile = (h) => {
    h.uniforms.wT = windUniform;
    h.vertexShader = h.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float wT;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
 #ifdef USE_INSTANCING
 float ph=instanceMatrix[3].x*.13+instanceMatrix[3].z*.17;transformed.xz+=vec2(sin(wT*1.7+ph+position.y*.6),cos(wT*1.3+ph))*.022*position.y*smoothstep(.2,3.,position.y+.6);
 #endif`,
      );
  };
  m.customProgramCacheKey = () => 'vaiven';
  return m;
};
/** Palma alta y delgada, de copa pequeña y falda de hojas secas. Mide 10 m: la escala la da cada instancia. */
export const tallPalm = once(() => {
  const TOP = 10,
    trunk = [],
    P = (t) => [sin(t * 1.4) * 0.16, t * TOP - 0.4, 0];
  for (let i = 0; i < 7; i++)
    trunk.push(
      limb(P(i / 7), P((i + 1) / 7), 0.13 - i * 0.007, 0.123 - i * 0.007, i % 2 ? '#8d7a63' : '#7c6a55', 7),
    );
  const [cx, cy] = P(1);
  /* falda seca pegada al tronco */
  trunk.push(
    { g: new THREE.ConeGeometry(0.42, 1.25, 9, 1, true), m: matrix4(cx, cy - 0.45, 0), c: '#8a6f45' },
    { g: new THREE.ConeGeometry(0.3, 0.8, 8, 1, true), m: matrix4(cx, cy - 1.0, 0), c: '#75603d' },
  );
  const fan = canvasTexture(
    256,
    256,
    (g) => {
      g.lineCap = 'round';
      for (let i = 0; i < 34; i++) {
        const a = -PI / 2 + ((i - 16.5) / 16.5) * 1.75,
          l = 150 + 40 * cos((i - 16.5) * 0.12) + ((i * 37) % 17),
          ex = 128 + cos(a) * l * 0.72,
          ey = 168 + sin(a) * l * 0.92;
        g.strokeStyle = ['#3f5f2c', '#4f7536', '#648b40', '#7c9c4a'][(i * 7) % 4];
        g.lineWidth = 9;
        g.beginPath();
        g.moveTo(128, 172);
        g.lineTo((128 + ex) / 2, (172 + ey) / 2);
        g.stroke();
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo((128 + ex) / 2, (172 + ey) / 2);
        g.lineTo(ex, ey);
        g.stroke();
      }
      g.strokeStyle = '#8f9a55';
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(128, 256);
      g.lineTo(128, 168);
      g.stroke();
    },
    false,
  );
  const p = [],
    n = [],
    u = [],
    c = [];
  for (let i = 0; i < 30; i++) {
    const a = i * 2.39996,
      e = 1.35 - (i / 30) * 2.1, // de parada a colgando
      L = 1.15 + (i % 3) * 0.13,
      w = 0.62,
      ca = cos(a),
      sa = sin(a),
      at = (r, s, drop) => [
        cx + (cos(e) * r * ca - s * sa) * L,
        cy + (sin(e) * r - drop) * L,
        (cos(e) * r * sa + s * ca) * L,
      ],
      k = i < 20 ? 1 : 0.72;
    for (const [r0, r1, d0, d1] of [
      [0, 0.6, 0, 0.03],
      [0.6, 1.15, 0.03, 0.24],
    ])
      for (const [r, s, dr] of [
        [r0, -w, d0],
        [r0, w, d0],
        [r1, w, d1],
        [r0, -w, d0],
        [r1, w, d1],
        [r1, -w, d1],
      ]) {
        p.push(...at(r, s, dr));
        n.push(ca * 0.5, 0.86, sa * 0.5);
        u.push(s / w / 2 + 0.5, r / 1.15);
        c.push(k, k, k);
      }
  }
  const head = new THREE.BufferGeometry();
  for (const [k, a, z] of [
    ['position', p, 3],
    ['normal', n, 3],
    ['uv', u, 2],
    ['color', c, 3],
  ])
    head.setAttribute(k, new THREE.Float32BufferAttribute(a, z));
  return [
    [merge(trunk), swayMat()],
    [head, leafMat(fan, { vertexColors: true })],
  ];
});
const dryLeaf = once(() =>
  leafMat(clump(['#6d7444', '#8b8e54', '#a9a364', '#c4b675', '#dccb8a'], 4, 44, 0.36), {
    vertexColors: true,
  }),
);
const darkLeaf = once(() =>
  leafMat(clump(['#2c4a2c', '#3b5f35', '#4d7540', '#638a4c'], 5, 40, 0.3), { vertexColors: true }),
);
/** Ciprés: columna oscura y puntiaguda. */
export const cypress = once(() => [
  [
    merge([
      limb([0, -0.8, 0], [0, 1.4, 0], 0.24, 0.17, '#5b4a3a', 6),
      /* por dentro es macizo: las ramas solo le dan el borde */
      { g: new THREE.ConeGeometry(0.5, 7, 7), m: matrix4(0, 4.3, 0), c: '#2f4a2a' },
      { g: new THREE.ConeGeometry(0.48, 0.8, 7, 1, true), m: matrix4(0, 0.6, 0, PI), c: '#2f4a2a' },
    ]),
    vertexColorMat,
  ],
  [
    canopy(
      [
        [0, 1.3, 0, 0.62, 1.1, 0.62],
        [0, 2.7, 0, 0.72, 1.3, 0.72],
        [0, 4.3, 0, 0.64, 1.4, 0.64],
        [0, 5.9, 0, 0.5, 1.3, 0.5],
        [0, 7.3, 0, 0.28, 1.1, 0.28],
      ],
      11,
      0.56,
      3.8,
    ),
    darkLeaf(),
  ],
]);
/** Encino bajo de copa ancha. */
export const oak = once(() => [
  [
    merge([
      limb([0, -0.8, 0], [0.1, 1.5, 0], 0.3, 0.2, '#5f5040', 7),
      limb([0.1, 1.4, 0], [1.2, 2.9, 0.3], 0.15, 0.07, '#5f5040', 5),
      limb([0.1, 1.4, 0], [-1, 3, -0.4], 0.15, 0.07, '#5f5040', 5),
    ]),
    vertexColorMat,
  ],
  [
    canopy(
      [
        [1.1, 3.1, 0.4, 1.3, 0.95, 1.3],
        [-1.1, 3.2, -0.4, 1.4, 1, 1.3],
        [0, 3.8, 0.2, 1.5, 1, 1.5],
        [0.2, 3, -1.2, 1.2, 0.8, 1.1],
      ],
      9,
      0.95,
      2.8,
    ),
    darkLeaf(),
  ],
]);
/** Matorral seco. */
export const scrub = once(() => [
  [
    canopy(
      [
        [0, 0.4, 0, 0.95, 0.55, 0.95],
        [0.6, 0.3, 0.3, 0.6, 0.4, 0.6],
      ],
      7,
      0.5,
      0.1,
    ),
    dryLeaf(),
  ],
]);

/* ---------- Casas y piezas repetidas ---------- */
/** Como el material de color por vértice, pero cada instancia puede teñirse. */
export const paintedMat = once(() => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: 2 });
  m.tint = true;
  return m;
});
/** Vidrio de casa: refleja de día; de noche unas están encendidas y otras no. */
export const paneMat = once(() => {
  const m = new THREE.MeshStandardMaterial({
    color: '#22303a',
    metalness: 0.75,
    roughness: 0.14,
    emissive: '#ffc58a',
  });
  m.onBeforeCompile = (h) => {
    h.vertexShader = h.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vOn;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
 vOn=1.;
 #ifdef USE_INSTANCING
 vOn=step(.3,fract(sin(instanceMatrix[3].x*12.9+instanceMatrix[3].z*78.2+floor(position.x*.31)*3.7)*43758.5));
 #endif`,
      );
    h.fragmentShader = h.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vOn;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance*=vOn*.8;');
  };
  m.customProgramCacheKey = () => 'vidrio-casa';
  return nightLit(m);
});

/* ---------- Dónde se puede construir ---------- */
/**
 * ¿Cabe algo de radio `r` en ese punto? Lejos de la vía `gap` metros, fuera del canal y de la franja que
 * hay entre el canal y la autopista. Devuelve el terreno, o `null`.
 */
export function freeLot(x, z, r, gap) {
  const q = ground(x, z);
  if (q.n.r < gap + r || q.y < 2.6 || cutDistance(x, z) < 27 + r) return null;
  /* entre la autopista y el canal: la franja del vuelo y de las bocas */
  if (q.n.d < 0 && q.n.r < 78 + r && x > 620 && z > -360 && z < 440) return null;
  return q;
}
const [BX, BZ] = (track.city.block || '64.,46.').split(',').map(Number);
/** Las manzanas de la ciudad, con su cercanía al centro: `c` es 1 en el corazón y 0 en las afueras. */
export function cityBlocks() {
  const { x, z, core } = track.city,
    l = [];
  for (let i = Math.ceil(x[0] / BX); (i + 1) * BX <= x[1]; i++)
    for (let j = Math.ceil(z[0] / BZ); (j + 1) * BZ <= z[1]; j++) {
      const cx = (i + 0.5) * BX,
        cz = (j + 0.5) * BZ;
      l.push({
        x: cx,
        z: cz,
        w: BX - 14,
        d: BZ - 14,
        c: Math.exp(-(((cx - core[0]) / core[1]) ** 2) - ((cz - core[2]) / core[3]) ** 2),
      });
    }
  return l;
}
