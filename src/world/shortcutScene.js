import * as THREE from 'three';
import { PI, abs, cos, floor, max, sin, smooth } from '../core/util.js';
import { ROAD_HALF } from '../config/data.js';
import { NOISE, scene } from '../render/renderer.js';
import { STEP, ground, slopes, tanX, tanZ, trackAt, trackPoints } from './track.js';
import {
  CUT_HALF,
  CUT_STEP,
  cutAt,
  cutGates,
  cutPath,
  hasCut,
  mudPools,
  noses,
  shortcut,
} from './shortcut.js';
import { canvasTexture, photoMaterial, photos } from './textures.js';
import { box, cyl, matrix4, merge, vertexColorMat } from './geometry.js';
import { solidPost } from './solids.js';
import { instancedChunks } from './instances.js';
import { props } from './ramps.js';

/* ---------- La Cañada: camino de tierra, taludes, troncos y letrero ---------- */
function buildCanada() {
  /* azar propio, para que sumar cosas aquí no mueva el resto de la isla */
  let seed = 4127;
  const rand = (a = 0, b = 1) => {
    seed = (seed * 16807) % 2147483647;
    return a + (seed / 2147483647) * (b - a);
  };
  const P = cutPath,
    /* lado `r` y altura `y` de la vía más cercana, con el mismo cálculo que usa la física */
    nearRoad = (x, z) => {
      let b = 1e12,
        k = 0;
      for (let i = 455; i < 645; i++) {
        const d = (trackPoints[i].x - x) ** 2 + (trackPoints[i].z - z) ** 2;
        if (d < b) {
          b = d;
          k = i;
        }
      }
      const q = trackPoints[k];
      return {
        r: abs((x - q.x) * -tanZ[k] + (z - q.z) * tanX[k]),
        y: q.y + slopes[k] * ((x - q.x) * tanX[k] + (z - q.z) * tanZ[k]),
      };
    },
    fromRoad = (x, z) => nearRoad(x, z).r;
  /** Extruye columnas `[d, altura]` a lo largo del atajo; `shape(i, j)` puede moverlas o quitarlas. */
  function ribbon(cols, mat, vScale, shape, from = 0) {
    const m = cols.length,
      p = [],
      u = [],
      keep = [],
      ix = [];
    for (let i = 0; i < P.n; i++)
      for (let j = 0; j < m; j++) {
        const q = shape(i, j, cols[j]);
        p.push(P.x[i] - P.tz[i] * q[0], P.y[i] + q[1], P.z[i] + P.tx[i] * q[0]);
        u.push(j / (m - 1), ((i - from) * CUT_STEP) / vScale);
        keep.push(q[2] !== false);
      }
    for (let i = 0; i < P.n - 1; i++)
      for (let j = 0; j < m - 1; j++) {
        const q = i * m + j;
        if (!keep[q] || !keep[q + 1] || !keep[q + m] || !keep[q + m + 1]) continue;
        ix.push(q, q + 1, q + m, q + 1, q + m + 1, q + m);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    g.setIndex(ix);
    g.computeVertexNormals();
    const o = new THREE.Mesh(g, mat);
    o.receiveShadow = true;
    scene.add(o);
    return o;
  }
  /* tierra con dos huellas de goma, piedritas y yerba en el lomo */
  const dirtMap = canvasTexture(1024, 1024, (g, w, h) => {
    g.fillStyle = '#bb8c62';
    g.fillRect(0, 0, w, h);
    /* manchas grandes de barro más claro y más oscuro */
    for (let i = 0; i < 90; i++) {
      const x = rand(0, w),
        y = rand(0, h),
        r = rand(40, 170);
      for (const oy of [-h, 0, h]) {
        const q = g.createRadialGradient(x, y + oy, 0, x, y + oy, r);
        q.addColorStop(0, rand() < 0.5 ? 'rgba(214,166,116,.22)' : 'rgba(120,76,46,.2)');
        q.addColorStop(1, 'rgba(160,110,70,0)');
        g.fillStyle = q;
        g.fillRect(x - r, y + oy - r, r * 2, r * 2);
      }
    }
    for (const x of [0.33, 0.67]) {
      const r = g.createLinearGradient((x - 0.1) * w, 0, (x + 0.1) * w, 0);
      r.addColorStop(0, 'rgba(84,52,32,0)');
      r.addColorStop(0.35, 'rgba(84,52,32,.5)');
      r.addColorStop(0.65, 'rgba(84,52,32,.5)');
      r.addColorStop(1, 'rgba(84,52,32,0)');
      g.fillStyle = r;
      g.fillRect((x - 0.1) * w, 0, 0.2 * w, h);
    }
    /* yerba fina en el lomo y en las orillas */
    g.lineCap = 'round';
    for (let i = 0; i < 5200; i++) {
      const mid = rand() < 0.5,
        x = mid
          ? w * (0.5 + (rand() - rand()) * 0.075)
          : rand() < 0.5
            ? w * rand() ** 2 * 0.1
            : w - w * rand() ** 2 * 0.1,
        y = rand(0, h);
      g.strokeStyle = ['rgba(104,106,52,.4)', 'rgba(140,130,70,.4)', 'rgba(80,84,42,.38)'][floor(rand(0, 3))];
      g.lineWidth = rand(0.8, 1.8);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + rand(-7, 7), y + rand(-11, 11));
      g.stroke();
    }
    for (let i = 0; i < 5200; i++) {
      const v = floor(rand(105, 225));
      g.fillStyle = `rgba(${v},${floor(v * 0.82)},${floor(v * 0.63)},.42)`;
      const r = rand(0.6, 2.6);
      g.beginPath();
      g.ellipse(rand(0, w), rand(0, h), r, r * rand(0.6, 1), rand(0, 3), 0, 7);
      g.fill();
    }
  });
  const dirtMat = photoMaterial(
    new THREE.MeshStandardMaterial({
      map: dirtMap,
      roughness: 1,
      side: 2,
      polygonOffset: true,
      polygonOffsetFactor: 1,
    }),
    photos.are,
    photos.pasN,
    0.27,
    0.55,
    1,
    2.4,
    {
      /* con lluvia: tierra oscura, huellas llenas de agua y charcos de lodo que reflejan */
      key: 'lodo',
      u: { pools: { value: mudPools.map((p) => new THREE.Vector3(p.x, p.z, p.r)) } },
      head:
        NOISE +
        `\nuniform vec3 pools[${mudPools.length}];float poolAt(vec2 p){float k=0.,e=(fbm(p*1.1)-.5)*.55;for(int i=0;i<${mudPools.length};i++)k=max(k,smoothstep(1.1,.82,length(p-pools[i].xy)/pools[i].z+e));return k;}`,
      f: (t) =>
        t
          .replace(
            'diffuseColor.rgb*=1.-.4*wup;',
            `diffuseColor.rgb*=1.-.4*wup;float pool=wetA*poolAt(vW.xz),sheen=wetA*smoothstep(.5,.68,fbm(vW.xz*.35+4.))*.45;
          diffuseColor.rgb*=mix(vec3(1.),vec3(1.05,.9,.8),wetA);diffuseColor.rgb*=1.-.3*sheen;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075,.046,.028),pool*.92);`,
          )
          .replace(
            'roughnessFactor=mix(roughnessFactor,.22,wup*.8);',
            'roughnessFactor=mix(mix(roughnessFactor,.5,wetA),.07,max(pool,sheen*.8));',
          )
          .replace('triN(phN,vW*phK.x,tw)*phK.z', 'triN(phN,vW*phK.x,tw)*phK.z*(1.-.93*max(pool,sheen*.7))')
          .replace(
            '#include <opaque_fragment>',
            '#include <opaque_fragment>\n{float fr=pow(1.-max(dot(normalize(vViewPosition),normal),0.),2.);gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor*1.05,pool*(.16+.62*fr));}gl_FragColor.a=1.-clamp(pool*.6+sheen*.3,0.,1.);',
          ),
    },
  );
  ribbon(
    [-CUT_HALF - 0.7, -3.4, -1.85, -0.9, 0, 0.9, 1.85, 3.4, CUT_HALF + 0.7].map((d) => [d, 0]),
    dirtMat,
    11,
    (i, j, [d]) => {
      const x = P.x[i] - P.tz[i] * d,
        z = P.z[i] + P.tx[i] * d,
        road = nearRoad(x, z),
        /* 1 sobre el asfalto, 0 lejos: ahí la tierra copia la altura de la vía, un poco por debajo */
        k = smooth(ROAD_HALF + 4, ROAD_HALF + 0.6, road.r),
        rut = abs(abs(d) - 1.85) < 0.1 ? 0.035 : 0,
        under = 0.03 + 0.09 * smooth(ROAD_HALF + 0.2, ROAD_HALF - 0.8, road.r);
      return [d, (road.y - under - P.y[i]) * k - rut * (1 - k), road.r > ROAD_HALF - 2.6];
    },
  );
  /* tierra que las gomas sacan al asfalto: de lejos dice por dónde se entra */
  {
    const t = canvasTexture(
      256,
      1024,
      (g, w, h) => {
        for (let i = 0; i < 5200; i++) {
          const v = rand(),
            x = w * (0.5 + (rand() - rand()) * 0.5),
            k = rand(0.03, 0.2) * Math.sin(v * PI) * (1 - abs(x / w - 0.5) * 1.7);
          g.fillStyle = `rgba(${floor(rand(150, 196))},${floor(rand(104, 138))},${floor(rand(66, 92))},${k})`;
          g.beginPath();
          g.ellipse(x, v * h, rand(1, 9), rand(6, 40), rand(-0.12, 0.12), 0, 7);
          g.fill();
        }
      },
      false,
    );
    const m = new THREE.MeshStandardMaterial({
      map: t,
      transparent: true,
      depthWrite: false,
      roughness: 1,
      side: 2,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    for (const [a, b] of [
      [0, 26],
      [P.n - 27, P.n - 1],
    ])
      ribbon(
        [...Array(13).keys()].map((k) => [(k / 6 - 1) * CUT_HALF, 0]),
        m,
        (b - a) * CUT_STEP,
        (i, j, [d]) => {
          const x = P.x[i] - P.tz[i] * d,
            z = P.z[i] + P.tx[i] * d;
          const road = nearRoad(x, z);
          return [d, road.y + 0.022 - P.y[i], i >= a && i <= b && road.r < ROAD_HALF + 0.1];
        },
        a,
      );
  }
  /* taludes: arrancan en el borde, donde se choca, y se funden con la loma */
  const bankMat = photoMaterial(
    new THREE.MeshStandardMaterial({ color: '#c9a77e', roughness: 1, side: 2, flatShading: true }),
    photos.roc,
    photos.rocN,
    0.17,
    0.9,
    1.1,
    2.3,
  );
  for (const s of [-1, 1]) {
    const bump = [...Array(P.n)].map(() => [
      rand(-0.25, 0.25),
      rand(-0.35, 0.5),
      rand(-0.6, 0.9),
      rand(-0.6, 0.6),
    ]);
    ribbon(
      [
        [CUT_HALF, -0.25],
        [CUT_HALF + 0.35, 0.75],
        [CUT_HALF + 1.2, 1.7],
        [CUT_HALF + 3.4, 2.9],
        [CUT_HALF + 7.5, 3.1],
        [CUT_HALF + 12, -1.5],
      ],
      bankMat,
      8,
      (i, j, [d, y]) => {
        const b = bump[i],
          spot = (q) => [P.x[i] - P.tz[i] * q * s, P.z[i] + P.tx[i] * q * s];
        let dd = d + (j > 1 && j < 5 ? b[0] + b[3] * 0.5 : 0);
        /* cerca de la vía el talud se angosta en vez de cortarse */
        while (dd > CUT_HALF && fromRoad(...spot(dd)) < ROAD_HALF + 1 + j * 0.12) dd -= 0.25;
        dd = max(dd, CUT_HALF);
        const [x, z] = spot(dd),
          r = fromRoad(x, z),
          k = smooth(ROAD_HALF + 0.9, ROAD_HALF + 6, r);
        /* la última fila se entierra en el terreno, esté donde esté */
        if (j == 5) return [dd * s, ground(x, z).y - 0.5 - P.y[i], r > ROAD_HALF + 0.6];
        return [dd * s, y * k + (j > 1 ? b[1] * k : 0) - (1 - k) * 0.15, r > ROAD_HALF + 0.6];
      },
    ).castShadow = true;
  }
  /** Objeto suelto: choca, frena según `slow` y sale volando según `up`. `len` es medio largo si está acostado. */
  function addProp(k, list, o, d, s, q) {
    const a = o.h + q.turn,
      e = { m: q.m || matrix4(o.x, o.y + 0.01, o.z, 0, a), h: q.h, onCut: true },
      p = {
        k,
        e,
        s,
        d,
        a,
        x: o.x,
        y: o.y,
        z: o.z,
        r: q.r,
        len: q.len,
        h2: q.h2,
        m: q.slow,
        up: q.up,
        b: null,
      };
    e.prop = p;
    list.push(e);
    props.push(p);
  }
  /* piedras sueltas al pie de los taludes */
  {
    const list = [],
      loose = [];
    const looseStone = (at, d, q) => {
      const o = cutAt(at, d, {});
      addProp('piedra', loose, { x: o.x, y: o.y, z: o.z, h: 0 }, d, at, {
        m: matrix4(o.x, o.y + q * 0.45, o.z, rand(0, 3), rand(0, 6), rand(0, 3), q, q * rand(0.7, 0.95), q),
        turn: 0,
        h: q * 0.5,
        r: q,
        h2: q * 1.4,
        slow: 0.05 + 0.16 * q,
        up: 0.07,
      });
    };
    for (let i = 0; i < 210; i++) {
      const k = floor(rand(20, P.n - 18)),
        s = rand() < 0.5 ? -1 : 1,
        d = s * (CUT_HALF + rand(0.35, 4.5)),
        x = P.x[k] - P.tz[k] * d,
        z = P.z[k] + P.tx[k] * d,
        q = rand() ** 2.2 * 1.25 + 0.22;
      if (fromRoad(x, z) < ROAD_HALF + 3) continue;
      const up = smooth(CUT_HALF, CUT_HALF + 3.4, abs(d)) * 2.6;
      const m = matrix4(
        x,
        P.y[k] + up + q * 0.2,
        z,
        rand(0, 3),
        rand(0, 6),
        rand(0, 3),
        q,
        q * rand(0.6, 0.9),
        q,
      );
      /* la que asoma al camino tiene cuerpo: la chica sale rodando, la grande es una pared */
      if (abs(d) - q * 1.14 > CUT_HALF) list.push({ m, onCut: true });
      else if (q < 0.62) looseStone(P.s[k], s * rand(3.5, 4.2), q);
      else {
        const e = { m, onCut: true };
        e.col = solidPost('roca', x, z, q * 0.98, P.y[k] - 1, P.y[k] + up + q);
        list.push(e);
      }
    }
    /* y otras regadas por la orilla: del mismo lado que los charcos, para que siempre haya salida limpia */
    for (const [at, d] of [
      [1628, -3.7],
      [1664, -3.9],
      [1731, 3.8],
      [1758, 3.5],
      [1829, -3.7],
      [1921, 3.8],
      [1953, -3.5],
    ])
      looseStone(at, d, rand(0.26, 0.48));
    const g = new THREE.IcosahedronGeometry(1, 1),
      a = g.attributes.position,
      seen = new Map();
    for (let i = 0; i < a.count; i++) {
      const k = [a.getX(i), a.getY(i), a.getZ(i)].map((v) => v.toFixed(3)).join();
      if (!seen.has(k)) seen.set(k, rand(0.74, 1.14));
      const f = seen.get(k);
      a.setXYZ(i, a.getX(i) * f, a.getY(i) * f, a.getZ(i) * f);
    }
    g.computeVertexNormals();
    instancedChunks([[g, bankMat]], list, 260, true);
    instancedChunks([[g, bankMat]], loose, 260, true);
  }

  /* ---------- Obstáculos: obligan a buscar la línea ---------- */
  {
    const log = merge([
        cyl(0.36, 0.4, 3.9, 0, 0.36, 0, '#6b4a30', 0, PI / 2, 14),
        cyl(0.31, 0.31, 3.94, 0, 0.36, 0, '#c79a63', 0, PI / 2, 14),
        cyl(0.09, 0.12, 0.7, 0.9, 0.78, 0.1, '#5c3f29', 0.5, 0.2, 8),
        cyl(0.08, 0.1, 0.5, -1.1, 0.7, -0.15, '#5c3f29', -0.6, 0.1, 8),
      ]),
      drum = merge([
        cyl(0.29, 0.31, 1, 0, 0.5, 0, '#ff6a1f', 0, 0, 22),
        cyl(0.302, 0.306, 0.15, 0, 0.62, 0, '#f8f4ea', 0, 0, 22),
        cyl(0.308, 0.312, 0.15, 0, 0.3, 0, '#f8f4ea', 0, 0, 22),
        cyl(0.31, 0.31, 0.05, 0, 1.0, 0, '#1f2427', 0, 0, 22),
      ]),
      logs = [],
      drums = [];
    for (const g of cutGates) {
      const side = -Math.sign(g.lane);
      /* el tronco tapa la mitad contraria */
      addProp('tronco', logs, cutAt(g.s, side * 2.55, {}), side * 2.55, g.s, {
        turn: rand(-0.12, 0.12),
        h: 0.38,
        r: 0.4,
        len: 1.7,
        h2: 0.8,
        slow: 0.3,
        up: 0.05,
      });
    }
    /* la punta entre los dos caminos es un poste gordo: contra eso se choca de frente */
    for (const n of noses) solidPost('punta', n.x, n.z, n.r, n.y - 1, n.y + 3);
    /* tanques que amortiguan la punta donde se separan los caminos */
    for (const [n, [q, dir]] of noses.map((n, i) => [n, [n.i * STEP, i ? 1 : -1]]))
      for (const [a, d] of [
        [1.6, -ROAD_HALF - 0.75],
        [2.3, -ROAD_HALF - 1.6],
        [2.5, -ROAD_HALF - 0.5],
      ]) {
        const s = q + dir * a;
        addProp('tanque', drums, trackAt(s, d, {}), d, s, {
          turn: n.r,
          h: 0.5,
          r: 0.32,
          h2: 1.05,
          slow: 0.022,
          up: 0.09,
        });
      }
    instancedChunks([[log, vertexColorMat]], logs, 300, true);
    instancedChunks([[drum, vertexColorMat]], drums, 260, true);
  }

  /* ---------- Letreros de madera ---------- */
  {
    const planks = (g, w, h) => {
      const n = Math.round(h / 80);
      for (let i = 0; i < n; i++) {
        g.fillStyle = ['#9a6b3e', '#8d6036', '#a37345', '#91643a'][i % 4];
        g.fillRect(0, i * 80, w, 77);
        g.strokeStyle = 'rgba(50,30,14,.28)';
        g.lineWidth = 2;
        for (let j = 0; j < 7; j++) {
          const y = i * 80 + rand(6, 72);
          g.beginPath();
          g.moveTo(0, y);
          g.bezierCurveTo(w * 0.3, y + rand(-9, 9), w * 0.6, y + rand(-9, 9), w, y + rand(-5, 5));
          g.stroke();
        }
      }
    };
    const arrow = (g, x0, y0, k) => {
      g.fillStyle = '#ff5b45';
      g.beginPath();
      for (const [x, y] of [
        [0, 82],
        [82, 0],
        [82, 52],
        [160, 52],
        [160, 112],
        [82, 112],
        [82, 164],
      ])
        g.lineTo(x0 + x * k, y0 + y * k);
      g.fill();
    };
    const sign = (s, d, w, h, y, turn, px, draw) => {
      const o = trackAt(s, d, {}),
        g = new THREE.Group(),
        f = new THREE.Mesh(
          new THREE.PlaneGeometry(w, h),
          new THREE.MeshStandardMaterial({
            roughness: 0.85,
            map: canvasTexture(
              px[0],
              px[1],
              (c, a, b) => {
                planks(c, a, b);
                draw(c);
              },
              false,
            ),
          }),
        ),
        q = w * 0.38,
        b = new THREE.Mesh(
          merge([
            box(w + 0.2, h + 0.2, 0.14, 0, y, -0.1, '#5f3f24'),
            cyl(0.14, 0.17, y + h / 2 + 1.4, -q, (y + h / 2) / 2 - 0.6, -0.24, '#6e4b2e'),
            cyl(0.14, 0.17, y + h / 2 + 1.4, q, (y + h / 2) / 2 - 0.6, -0.24, '#6e4b2e'),
          ]),
          vertexColorMat,
        );
      f.position.y = y;
      g.add(f, b);
      g.position.set(o.x, o.y, o.z);
      g.rotation.y = o.h + PI + turn;
      g.traverse((m) => (m.castShadow = true));
      scene.add(g);
      g.updateMatrix();
      /* los dos postes son un solo letrero: si le das a uno, se cae completo */
      const e = {
        m: g.matrix.clone(),
        ref: [
          {
            i: 0,
            o: {
              setMatrixAt: (_, m) => {
                g.matrixAutoUpdate = false;
                g.matrix.copy(m);
                g.matrixWorldNeedsUpdate = true;
              },
              instanceMatrix: {},
            },
          },
        ],
      };
      for (const x of [-q, q])
        e.col = solidPost(
          'letrero',
          o.x + cos(g.rotation.y) * x,
          o.z - sin(g.rotation.y) * x,
          0.18,
          o.y - 1,
          o.y + y + h / 2,
          e,
        );
    };
    /* aviso con tiempo de decidir, y el nombre en la misma punta */
    sign(shortcut.s0 - 78, -ROAD_HALF - 4, 5, 2.5, 3.5, -0.3, [640, 320], (g) => {
      g.textAlign = 'left';
      g.fillStyle = '#fff3dc';
      g.font = 'italic 900 170px "Barlow Condensed",Arial Narrow,sans-serif';
      g.fillText('ATAJO', 216, 178, 400);
      g.font = '700 74px "Barlow Condensed",Arial Narrow,sans-serif';
      g.fillStyle = '#ffd08a';
      g.fillText('a la izquierda', 218, 264, 396);
      arrow(g, 28, 80, 1.02);
    });
    sign(noses[0].i * STEP + 21, -ROAD_HALF - 3.7, 6.2, 3.1, 4, 0.1, [768, 320], (g) => {
      g.textAlign = 'left';
      g.fillStyle = '#fff3dc';
      g.font = 'italic 900 150px "Barlow Condensed",Arial Narrow,sans-serif';
      g.fillText('La Cañada', 206, 170, 530);
      g.font = '700 76px "Barlow Condensed",Arial Narrow,sans-serif';
      g.fillStyle = '#ffd08a';
      g.fillText('Cuidado: troncos', 210, 262, 520);
      arrow(g, 26, 78, 0.98);
    });
  }
}
if (hasCut) buildCanada();
