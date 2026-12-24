import * as THREE from 'three';
import { PI, floor, lerp, max } from '../core/util.js';
import { ROAD_HALF } from '../config/data.js';
import { track } from '../config/tracks.js';
import { NOISE, scene } from '../render/renderer.js';
import { STEP, ground, strip, trackAt } from './track.js';
import {
  CUT_STEP,
  bridges,
  cutAt,
  cutIndex,
  cutLift,
  KICK,
  cutPath,
  kickers,
  mouths,
  noses,
  rimHeight,
  shortcut,
  surface,
  wallRun,
} from './shortcut.js';
import { canvasTexture, photoMaterial, photos } from './textures.js';
import { box, cyl, matrix4, merge, vertexColorMat } from './geometry.js';
import { solidBox, solidPost } from './solids.js';
import { instancedChunks } from './instances.js';
import { rainTimeUniform } from './ground.js';
import { addProp, fromRoad, makeRand, ribbon, sign } from './shortcutKit.js';

/* ---------- El canal: concreto, puentes con pilares y agua cuando llueve ---------- */
function buildCanal() {
  const rand = makeRand(7331),
    P = cutPath,
    FLOW = track.shortcut.flow,
    TILE = 20, // metros que cubre la textura
    lipIndex = Math.round(track.shortcut.jump / CUT_STEP),
    rim = rimHeight,
    flare = wallRun;

  /* losas con juntas, manchas de humedad y parches */
  const slab = canvasTexture(1024, 1024, (g, w, h) => {
    g.fillStyle = '#d9d2c4';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 130; i++) {
      const x = rand(0, w),
        y = rand(0, h),
        r = rand(30, 150),
        dark = rand() < 0.6;
      for (const oy of [-h, 0, h]) {
        const q = g.createRadialGradient(x, y + oy, 0, x, y + oy, r);
        q.addColorStop(0, dark ? 'rgba(96,88,76,.2)' : 'rgba(240,234,220,.2)');
        q.addColorStop(1, 'rgba(150,140,125,0)');
        g.fillStyle = q;
        g.fillRect(x - r, y + oy - r, r * 2, r * 2);
      }
    }
    g.fillStyle = 'rgba(52,46,38,.55)';
    for (let i = 0; i < 4; i++) g.fillRect(0, i * 256, w, 4);
    for (let i = 0; i <= 4; i++) g.fillRect(i * 256 - 2, 0, 4, h);
    /* huellas de goma de los que ya pasaron */
    for (const [x, a] of [
      [390, 0.2],
      [450, 0.16],
      [585, 0.2],
      [650, 0.15],
      [735, 0.12],
    ]) {
      const r = g.createLinearGradient(x - 20, 0, x + 20, 0);
      r.addColorStop(0, 'rgba(28,26,26,0)');
      r.addColorStop(0.5, `rgba(28,26,26,${a})`);
      r.addColorStop(1, 'rgba(28,26,26,0)');
      g.fillStyle = r;
      g.fillRect(x - 20, 0, 40, h);
    }
  });
  const concrete = photoMaterial(
    new THREE.MeshStandardMaterial({ map: slab, roughness: 0.93, side: 2 }),
    photos.con,
    photos.panN,
    0.36,
    0.5,
    0.7,
    3.1,
    {
      key: 'canal',
      u: { tR: rainTimeUniform },
      head:
        NOISE +
        /* la misma franja que usa la física: `flowDepth` en shortcut.js */
        `\nuniform float tR;float flowAt(float d,vec2 p){return smoothstep(${(FLOW * 1.25).toFixed(2)},${(FLOW * 0.8).toFixed(2)},abs(d)+(ns(p*.6)-.5)*.7);}`,
      f: (t) =>
        t
          .replace(
            'diffuseColor.rgb*=1.-.4*wup;',
            `diffuseColor.rgb*=1.-.28*wup;float cd=vMapUv.x*${TILE}.-${TILE / 2}.,run=wetA*flowAt(cd,vW.xz);
            float damp=smoothstep(1.5,.2,abs(cd)+(fbm(vW.xz*.35)-.5)*2.4);diffuseColor.rgb*=1.-.42*damp*(1.-run);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.072,.075),run*.9);
            float al=vMapUv.y*${TILE}.;float foam=run*smoothstep(.66,.86,fbm(vec2(cd*1.6,al*.22-tR*3.2)));diffuseColor.rgb+=foam*.3;`,
          )
          .replace(
            'roughnessFactor=mix(roughnessFactor,.22,wup*.8);',
            'roughnessFactor=mix(mix(roughnessFactor,.34,wup*.7),.05,run*(1.-foam));',
          )
          .replace('triN(phN,vW*phK.x,tw)*phK.z', 'triN(phN,vW*phK.x,tw)*phK.z*(1.-.95*run)')
          .replace(
            '#include <opaque_fragment>',
            `#include <opaque_fragment>
            {float fr=pow(1.-max(dot(normalize(vViewPosition),normal),0.),2.);float rp=ns(vec2(cd*3.,al*.9-tR*7.))*.5+ns(vec2(cd*6.,al*2.-tR*10.))*.3;
            gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor*(.75+.5*rp),run*(1.-foam*.6)*(.12+.6*fr));}gl_FragColor.a=1.-clamp(run*.55+wetA*.12,0.,1.);`,
          ),
    },
  );
  /* piso, taludes, paredes y borde en una sola pieza. `k`: lado, `t`: qué columna */
  const cols = [];
  for (const k of [-1, 1])
    for (const t of k < 0
      ? ['tierra', 'acera', 'borde', 'pared', 'talud']
      : ['talud', 'pared', 'borde', 'acera', 'tierra'])
      cols.push([k, t]);
  cols.splice(5, 0, [0, -0.5], [0, 0], [0, 0.5]);
  const trough = ribbon(cols, concrete, TILE, (i, j, [k, t]) => {
    const h = P.half[i],
      put = (d, y) => {
        const x = P.x[i] - P.tz[i] * d,
          z = P.z[i] + P.tx[i] * d;
        return [d, y, fromRoad(x, z), x, z];
      };
    if (!k) {
      const [d, y, r] = put(t * (h - 3.4), 0);
      /* en las bocas se mete un poco bajo el asfalto para no pelear con él */
      return [d, y - (r < ROAD_HALF + 0.4 ? 0.09 : 0), r > ROAD_HALF - 2.4];
    }
    const at = {
      talud: [h - 3.2, 0],
      pared: [h, cutLift(i, h)],
      borde: [h + flare(i), rim(i)],
      acera: [h + flare(i) + 3.2, rim(i) + 0.05],
      tierra: [h + flare(i) + 6.5, 0],
    }[t];
    let d = at[0],
      q = put(d * k, at[1]);
    /* cerca de la vía se angosta en vez de cortarse */
    while (d > h && q[2] < ROAD_HALF + 1.1) q = put((d -= 0.25) * k, at[1]);
    if (t == 'tierra') return [q[0], ground(q[3], q[4]).y - 0.5 - P.y[i], q[2] > ROAD_HALF + 0.6];
    if (t == 'talud' || t == 'pared')
      return [q[0], q[1] - (q[2] < ROAD_HALF + 0.4 ? 0.09 : 0), q[2] > ROAD_HALF - 2.4];
    return [q[0], q[1], q[2] > ROAD_HALF + 0.6];
  });
  trough.castShadow = true;
  {
    /* la textura va en metros reales, no en columnas */
    const g = trough.geometry,
      a = g.attributes.position,
      u = g.attributes.uv,
      m = cols.length;
    for (let i = 0; i < P.n; i++)
      for (let j = 0; j < m; j++) {
        const n = i * m + j,
          d = (a.getX(n) - P.x[i]) * -P.tz[i] + (a.getZ(n) - P.z[i]) * P.tx[i];
        u.setX(n, (d + TILE / 2) / TILE);
      }
  }

  /* ---------- Pintura: flechas de entrada y raya del salto ---------- */
  const paint = (map, extra = {}) =>
    new THREE.MeshStandardMaterial({
      map,
      transparent: true,
      depthWrite: false,
      roughness: 0.9,
      side: 2,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      ...extra,
    });
  const arrows = canvasTexture(256, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(111,227,214,.86)';
    g.beginPath();
    for (const [x, y] of [
      [0.5, 0.12],
      [0.86, 0.46],
      [0.86, 0.7],
      [0.5, 0.36],
      [0.14, 0.7],
      [0.14, 0.46],
    ])
      g.lineTo(x * w, y * h);
    g.fill();
  });
  ribbon(
    [-1.5, 0, 1.5].map((d) => [d, 0]),
    paint(arrows),
    7,
    (i, j, [d]) => [d, 0.035, i > 2 && i < lipIndex - 3],
  );
  const hazard = canvasTexture(256, 64, (g, w, h) => {
    g.fillStyle = '#f2b705';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#1b1f22';
    for (let i = -1; i < 9; i++) {
      g.beginPath();
      for (const [x, y] of [
        [i * 32, h],
        [i * 32 + 16, h],
        [i * 32 + 48, 0],
        [i * 32 + 32, 0],
      ])
        g.lineTo(x, y);
      g.fill();
    }
  });
  hazard.repeat.set(3, 1);
  ribbon(
    [-1, 1].map((k) => [k, 0]),
    paint(hazard, { transparent: false }),
    3,
    (i, j, [k]) => [k * (P.half[i] - 0.1), 0.03, i >= lipIndex - 1 && i <= lipIndex],
  );

  /* ---------- Puentes ---------- */
  /* pilar pintado de amarillo y negro donde se choca, y sobre el tablero, una flecha en el lado bueno */
  const deckMat = photoMaterial(
    new THREE.MeshStandardMaterial({ color: '#c9c1b2', roughness: 0.9, side: 2 }),
    photos.con,
    photos.panN,
    0.4,
    0.6,
    0.6,
    2.9,
  );
  /* cuña de concreto entre el asfalto y el canal, por debajo de los dos: que no asome el terreno */
  for (const [a, b] of mouths)
    strip(
      [
        [-ROAD_HALF + 0.4, -0.06],
        [-ROAD_HALF - 0.9, -0.13],
        [-ROAD_HALF - 4.5, -0.16],
      ],
      a - 9,
      b + 1,
      6,
      deckMat,
    );
  const mark = (good) =>
    new THREE.MeshBasicMaterial({
      side: 2,
      map: canvasTexture(
        128,
        128,
        (g) => {
          g.fillStyle = '#12181b';
          g.fillRect(0, 0, 128, 128);
          g.strokeStyle = good ? '#4ff0a8' : '#ff4a38';
          g.lineWidth = 17;
          g.lineCap = 'round';
          g.beginPath();
          if (good) {
            g.moveTo(64, 24);
            g.lineTo(64, 100);
            g.moveTo(30, 66);
            g.lineTo(64, 102);
            g.lineTo(98, 66);
          } else {
            g.moveTo(32, 32);
            g.lineTo(96, 96);
            g.moveTo(96, 32);
            g.lineTo(32, 96);
          }
          g.stroke();
        },
        false,
      ),
    });
  const yes = mark(true),
    no = mark(false);
  for (const b of bridges) {
    const o = cutAt(b.s, 0, {}),
      i = o.ci,
      deck = rim(i) + 1.1,
      span = 2 * (P.half[i] + flare(i) + 5),
      g = new THREE.Group(),
      add = (geo, mat, x, y, z) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.castShadow = m.receiveShadow = true;
        g.add(m);
        return m;
      };
    /* en el grupo, +x es la izquierda del que maneja */
    add(new THREE.BoxGeometry(span, 1.1, 9), deckMat, 0, deck + 0.55, 0);
    /* el tablero también es sólido: para los que salen volando y para la cámara */
    solidBox('tablero', o.x, o.z, o.h, span / 2, 4.5, o.y + deck, o.y + deck + 2);
    for (const z of [-4.4, 4.4]) add(new THREE.BoxGeometry(span, 0.95, 0.28), deckMat, 0, deck + 1.55, z);
    const face = new THREE.PlaneGeometry(1.7, 1.7);
    const board = (d, mat) => {
      const m = add(face, mat, -d, deck + 0.75, -4.62);
      m.castShadow = false;
      m.rotation.y = PI;
    };
    board(b.lane, yes);
    for (const d of b.piers) {
      board(d, no);
      const q = cutAt(b.s, d, {}),
        base = q.y - o.y;
      add(new THREE.BoxGeometry(1.5, deck - base + 1, 2.4), deckMat, -d, (deck + base - 1) / 2, 0);
      add(
        merge(
          [0, 1, 2, 3].map((n) =>
            box(1.56, 0.42, 2.46, -d, base + 0.25 + n * 0.42, 0, n % 2 ? '#1b1f22' : '#f2b705'),
          ),
        ),
        vertexColorMat,
        0,
        0,
        0,
      );
      solidBox('pilar', q.x, q.z, q.h, 0.78, 1.23, q.y - 1, o.y + deck).canal = true;
    }
    g.position.set(o.x, o.y, o.z);
    g.rotation.y = o.h;
    scene.add(g);
  }

  /* ---------- Rampas a la autopista ---------- */
  /* se tienen que ver desde lejos: tabla turquesa con flechas, bordes encendidos y costados amarillo y negro */
  {
    const deckMap = canvasTexture(256, 1024, (g, w, h) => {
        g.fillStyle = '#0f7f78';
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 2600; i++) {
          g.fillStyle = `rgba(${rand() < 0.5 ? '8,40,40' : '170,240,232'},${rand(0.04, 0.16)})`;
          g.fillRect(rand(0, w), rand(0, h), rand(1, 5), rand(4, 30));
        }
        g.fillStyle = '#fff3dc';
        for (let i = 0; i < 4; i++) {
          const y = 40 + i * 250;
          g.beginPath();
          for (const [x, b] of [
            [0.5, 0],
            [0.86, 90],
            [0.86, 165],
            [0.5, 75],
            [0.14, 165],
            [0.14, 90],
          ])
            g.lineTo(x * w, y + b);
          g.fill();
        }
      }),
      top = new THREE.MeshStandardMaterial({ map: deckMap, roughness: 0.7, side: 2 }),
      flank = new THREE.MeshStandardMaterial({ map: hazard, roughness: 0.6, side: 2 }),
      glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 2.4, 2.1) }),
      steps = 14,
      rise = (a) => KICK.high * (a / KICK.len) ** 1.7;
    for (const k of kickers) {
      /* en el grupo, +z es hacia donde se salta y +x, la izquierda */
      const group = new THREE.Group(),
        part = (p, u, mat) => {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
          g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
          g.computeVertexNormals();
          const m = new THREE.Mesh(g, mat);
          m.castShadow = m.receiveShadow = true;
          group.add(m);
        },
        quad = (p, u, A, B, C, D, ua, ub, uc, ud) => {
          p.push(...A, ...B, ...C, ...A, ...C, ...D);
          u.push(...ua, ...ub, ...uc, ...ua, ...uc, ...ud);
        },
        W = KICK.half,
        P0 = [],
        U0 = [],
        P1 = [],
        U1 = [];
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * KICK.len,
          b = ((i + 1) / steps) * KICK.len,
          ya = rise(a) + 0.03,
          yb = rise(b) + 0.03,
          va = i / steps,
          vb = (i + 1) / steps;
        quad(P0, U0, [W, ya, a], [-W, ya, a], [-W, yb, b], [W, yb, b], [0, va], [1, va], [1, vb], [0, vb]);
        for (const x of [W, -W])
          quad(
            P1,
            U1,
            [x, -0.4, a],
            [x, -0.4, b],
            [x, yb, b],
            [x, ya, a],
            [a / 9, 0],
            [b / 9, 0],
            [b / 9, 1],
            [a / 9, 1],
          );
        for (const x of [W, -W]) {
          const l = new THREE.Mesh(
            new THREE.BoxGeometry(0.14, 0.14, Math.hypot(b - a, yb - ya) + 0.02),
            glow,
          );
          l.position.set(x, (ya + yb) / 2 + 0.05, (a + b) / 2);
          l.rotation.x = -Math.atan2(yb - ya, b - a);
          group.add(l);
        }
      }
      const yb = rise(KICK.len),
        L = KICK.len;
      quad(P1, U1, [W, -0.4, L], [-W, -0.4, L], [-W, yb, L], [W, yb, L], [0, 0], [0.7, 0], [0.7, 1], [0, 1]);
      part(P0, U0, top);
      part(P1, U1, flank);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(W * 2 + 0.14, 0.14, 0.14), glow);
      tip.position.set(0, yb + 0.06, L);
      group.add(tip);
      group.position.set(k.x, k.y, k.z);
      group.rotation.y = k.h;
      scene.add(group);
      /* flechas en el piso que llevan hasta ella */
      const first = Math.round(cutIndex(k.s - 62)),
        last = Math.round(cutIndex(k.s - 3));
      ribbon(
        [-1.4, 0, 1.4].map((d) => [d, 0]),
        paint(arrows),
        9,
        (i, j, [d]) => [k.d + d, 0.035, i >= first && i <= last],
      );
    }
  }

  /* ---------- Murales en las paredes ---------- */
  const mural = (word, s, len, side, [bg, fill, edge]) => {
    const a = floor(cutIndex(s)),
      b = a + Math.round(len / CUT_STEP),
      t = canvasTexture(
        1024,
        192,
        (g, w, h) => {
          g.clearRect(0, 0, w, h);
          g.fillStyle = bg;
          for (let i = 0; i < 26; i++) {
            g.globalAlpha = rand(0.25, 0.7);
            g.beginPath();
            g.ellipse(rand(60, w - 60), rand(40, h - 40), rand(40, 130), rand(24, 70), rand(0, 3), 0, 7);
            g.fill();
          }
          g.globalAlpha = 1;
          g.font = 'italic 900 168px "Barlow Condensed",Arial Narrow,sans-serif';
          g.textAlign = 'center';
          g.lineJoin = 'round';
          for (const [c, lw, dy] of [
            ['#14181c', 34, 6],
            [edge, 18, 0],
          ]) {
            g.strokeStyle = c;
            g.lineWidth = lw;
            g.strokeText(word, w / 2, 152 + dy, w - 80);
          }
          g.fillStyle = fill;
          g.fillText(word, w / 2, 152, w - 80);
          /* chorreras */
          for (let i = 0; i < 16; i++) {
            g.globalAlpha = 0.7;
            g.fillRect(rand(120, w - 120), rand(120, 150), rand(3, 6), rand(14, 42));
          }
          g.globalAlpha = 1;
        },
        false,
      );
    const m = ribbon([[0], [1]], paint(t), 1, (i, j) => {
        const h = P.half[i],
          y0 = cutLift(i, h),
          k = 0.12 + j * 0.76;
        return [side * (h + flare(i) * k - 0.05), lerp(y0, rim(i), k) + 0.05, i >= a && i <= b];
      }),
      u = m.geometry.attributes.uv;
    for (let i = a; i <= b; i++)
      for (let j = 0; j < 2; j++) {
        const f = (i - a) / (b - a);
        u.setXY(i * 2 + j, side < 0 ? f : 1 - f, j);
      }
  };
  mural('SALITRE', 985, 34, -1, ['#e4553f', '#fff3dc', '#6fe3d6']);
  mural('COCUYO', 1165, 30, 1, ['#3b1f52', '#c8f04a', '#1d3fb8']);
  mural('DOÑA TORMENTA', 1245, 44, -1, ['#7d2bd0', '#ffd08a', '#ff5b45']);
  mural('LA ISLA PRESENTE', 1455, 46, 1, ['#12a596', '#fff3dc', '#e4553f']);
  mural('CHISPA', 1545, 28, -1, ['#1b1f22', '#f2b705', '#ffffff']);

  /* ---------- Cosas tiradas: todas se pueden llevar por delante ---------- */
  {
    const wire = '#aab2b4',
      cart = merge([
        ...[-0.27, 0.27].map((x) => box(0.03, 0.42, 0.86, x, 0.72, 0, wire)),
        box(0.56, 0.42, 0.03, 0, 0.72, 0.43, wire),
        box(0.56, 0.42, 0.03, 0, 0.72, -0.43, wire),
        box(0.56, 0.03, 0.86, 0, 0.52, 0, wire),
        box(0.6, 0.05, 0.05, 0, 0.98, -0.52, '#e4553f'),
        ...[-0.24, 0.24].flatMap((x) => [
          box(0.03, 0.42, 0.03, x, 0.3, -0.36, wire),
          box(0.03, 0.42, 0.03, x, 0.3, 0.34, wire),
          cyl(0.07, 0.07, 0.05, x, 0.07, -0.36, '#1b1f22', 0, PI / 2, 10),
          cyl(0.07, 0.07, 0.05, x, 0.07, 0.34, '#1b1f22', 0, PI / 2, 10),
        ]),
      ]),
      tire = merge(
        [0, 1].map((n) => ({
          g: new THREE.TorusGeometry(0.27, 0.115, 8, 18),
          m: matrix4(n * 0.05, 0.12 + n * 0.23, 0, PI / 2, 0, 0),
          c: n ? '#26292b' : '#1b1d1f',
        })),
      ),
      drum = merge([
        cyl(0.29, 0.31, 1, 0, 0.5, 0, '#ff6a1f', 0, 0, 22),
        cyl(0.302, 0.306, 0.15, 0, 0.62, 0, '#f8f4ea', 0, 0, 22),
        cyl(0.308, 0.312, 0.15, 0, 0.3, 0, '#f8f4ea', 0, 0, 22),
        cyl(0.31, 0.31, 0.05, 0, 1, 0, '#1f2427', 0, 0, 22),
      ]),
      KIND = {
        carrito: { geo: cart, list: [], h: 0.45, r: 0.42, h2: 1, slow: 0.07, up: 0.1 },
        gomas: { geo: tire, list: [], h: 0.22, r: 0.4, h2: 0.5, slow: 0.05, up: 0.12 },
        tanque: { geo: drum, list: [], h: 0.5, r: 0.32, h2: 1.05, slow: 0.022, up: 0.09 },
      },
      put = (k, s, d, o = cutAt(s, d, {})) =>
        addProp(k, KIND[k].list, o, d, s, { turn: rand(-1.4, 1.4), ...KIND[k] });
    for (const [s, d] of [
      [948, -7.2],
      [1176, 6.6],
      [1252, -6.9],
      [1448, -7.2],
      [1528, -6.8],
      [1716, 5.8],
      [1786, -4.9],
    ])
      put('carrito', s, d);
    for (const [s, d] of [
      [1078, 7],
      [1080, 7.6],
      [1292, 4.4],
      [1544, 5.2],
      [1562, 6.9],
      [1752, -6.8],
    ])
      put('gomas', s, d);
    /* la punta donde se separan los caminos, con sus tanques por delante */
    noses.forEach((n, i) => {
      solidPost('punta', n.x, n.z, n.r, n.y - 1, n.y + 3);
      for (const [a, d] of [
        [1.6, -ROAD_HALF - 0.75],
        [2.3, -ROAD_HALF - 1.6],
        [2.5, -ROAD_HALF - 0.5],
      ]) {
        const s = n.i * STEP + (i ? 1 : -1) * a;
        put('tanque', s, d, trackAt(s, d, {}));
      }
    });
    for (const k in KIND) instancedChunks([[KIND[k].geo, vertexColorMat]], KIND[k].list, 280, true);
  }

  /* ---------- Letreros de autopista ---------- */
  const green = (g, w, h) => {
      g.fillStyle = '#0b6b43';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#eafff2';
      g.lineWidth = 9;
      g.strokeRect(12, 12, w - 24, h - 24);
    },
    text = (g, t, x, y, size, c, w) => {
      g.font = `italic 800 ${size}px "Barlow Condensed",Arial Narrow,sans-serif`;
      g.fillStyle = c;
      g.textAlign = 'left';
      g.fillText(t, x, y, w);
    },
    arrow = (g, x, y, k) => {
      g.fillStyle = '#ffd23f';
      g.beginPath();
      for (const [a, b] of [
        [0, 82],
        [82, 0],
        [82, 52],
        [160, 52],
        [160, 112],
        [82, 112],
        [82, 164],
      ])
        g.lineTo(x + a * k, y + b * k);
      g.fill();
    },
    steel = { frame: '#5b6468', post: '#7d8689' };
  sign(
    { s: shortcut.s0 - 86, d: -ROAD_HALF - 5, w: 6.4, h: 3, y: 5, turn: -0.22, px: [820, 384], ...steel },
    (g, w, h) => {
      green(g, w, h);
      arrow(g, 40, 104, 1.05);
      text(g, 'EL CANAL', 236, 196, 168, '#eafff2', 540);
      text(g, 'Atajo con salto', 240, 312, 92, '#ffd23f', 530);
    },
  );
  sign(
    { s: mouths[0][1] * STEP + 16, d: -ROAD_HALF - 4.6, w: 5, h: 2.4, y: 3.6, px: [768, 368], ...steel },
    (g, w, h) => {
      g.fillStyle = '#ffd23f';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#1b1f22';
      g.lineWidth = 12;
      g.strokeRect(12, 12, w - 24, h - 24);
      text(g, 'CUIDADO', 60, 178, 150, '#1b1f22', 650);
      text(g, 'Pilares: sigue la flecha', 62, 296, 90, '#1b1f22', 650);
    },
  );
}
if (surface == 'canal') buildCanal();
