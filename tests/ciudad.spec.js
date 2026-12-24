import { test, expect } from '@playwright/test';

// La ciudad de Los Ángeles: que se vea lo que tiene que verse y que nada estorbe donde se maneja.

let errors;

const open = async (page, track) => {
  await page.goto('/?pista=' + track);
  await page.waitForFunction(() => window.SALITRE);
};

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.requestAnimationFrame = () => 0;
  });
});

test.afterEach(() => expect(errors).toEqual([]));

test('la isla conserva todos sus objetos en su lugar', async ({ page }) => {
  await open(page, 'isla');
  const [count, sum] = await page.evaluate(() => {
    let count = 0,
      sum = 0;
    for (const { o } of window.SALITRE.chunks) {
      const a = o.instanceMatrix.array;
      for (let i = 0; i < o.count; i++) {
        count++;
        /* en centímetros, para no depender del último decimal */
        for (const k of [12, 13, 14]) sum = (sum * 31 + Math.round(a[i * 16 + k] * 100)) % 1000000007;
      }
    }
    return [count, sum];
  });
  expect(count).toBe(28718);
  expect(sum).toBe(-578761045);
});

test('nada sólido de la ciudad queda en la vía ni en el canal', async ({ page }) => {
  await open(page, 'la');
  const found = await page.evaluate(() => {
    const S = window.SALITRE,
      solids = [...new Set([...S.CG.values()].flat())],
      out = [],
      q = {},
      inside = (o, x, z) => {
        const dx = x - o.x,
          dz = z - o.z;
        if (o.r != null) return Math.hypot(dx, dz) < o.r;
        return Math.abs(dx * o.c - dz * o.s) < o.hw && Math.abs(dx * o.s + dz * o.c) < o.hd;
      };
    for (let s = 0; s < S.L; s += 2)
      for (let d = -9; d <= 9; d += 1.5) {
        S.at(s, d, q);
        for (const o of solids)
          if (Math.abs(o.x - q.x) < 100 && inside(o, q.x, q.z) && o.y0 < q.y + 5 && o.y1 > q.y)
            out.push(['vía', o.k, s, d]);
      }
    /* en el canal solo están los pilares de sus propios puentes */
    for (const o of solids) {
      const y = S.cutFloor(o.x, o.z);
      if (y != null && o.y0 < y + 4 && !o.canal && !['punta', 'letrero'].includes(o.k))
        out.push(['canal', o.k, o.x | 0, o.z | 0]);
    }
    return out;
  });
  expect(found).toEqual([]);
});

test('el vuelo de las rampas del canal sigue despejado', async ({ page }) => {
  await open(page, 'la');
  const found = await page.evaluate(() => {
    const S = window.SALITRE,
      solids = [...new Set([...S.CG.values()].flat())],
      out = [],
      q = {};
    for (const k of S.kickers)
      for (let s = k.s + 22; s < k.s + 245; s += 3)
        for (let d = -56; d < 4; d += 2) {
          S.at(s, d, q);
          for (const o of solids) {
            const dx = q.x - o.x,
              dz = q.z - o.z;
            if (dx * dx + dz * dz > 9000 || o.y1 < q.y + 2.5 || o.canal) continue;
            /* los tableros bajos del canal ya estaban, y se vuela por encima */
            if (o.k == 'tablero' && o.y1 < q.y + 4.5) continue;
            const hit =
              o.r != null
                ? Math.hypot(dx, dz) < o.r
                : Math.abs(dx * o.c - dz * o.s) < o.hw && Math.abs(dx * o.s + dz * o.c) < o.hd;
            if (hit) out.push([o.k, s, d]);
          }
        }
    return out;
  });
  expect(found).toEqual([]);
});

test('pórticos, pasos elevados y palmas de la orilla tienen cuerpo', async ({ page }) => {
  await open(page, 'la');
  const missing = await page.evaluate(() => {
    const S = window.SALITRE,
      solids = [...new Set([...S.CG.values()].flat())],
      { gantries, overpasses, soundWall } = S.track.zones,
      near = (s, d, k, r, y) => {
        const q = S.at(s, d, {});
        return solids.some((o) => {
          const dx = q.x - o.x,
            dz = q.z - o.z;
          if (o.k != k || o.y1 < q.y + y) return false;
          if (o.r != null) return Math.hypot(dx, dz) < o.r + r;
          return Math.abs(dx * o.c - dz * o.s) < o.hw + r && Math.abs(dx * o.s + dz * o.c) < o.hd + r;
        });
      },
      out = [];
    for (const { s } of gantries)
      for (const d of [-10.9, 10.9]) if (!near(s, d, 'pilar', 0.5, 6)) out.push(['pórtico', s, d]);
    for (const { s } of overpasses) {
      if (!near(s, 0, 'tablero', 0, 7)) out.push(['tablero', s]);
      for (const d of [-13.2, 12.4])
        for (const z of [-2.9, 2.9]) if (!near(s + z, d, 'pilar', 0.7, 6)) out.push(['pilar', s, d]);
    }
    for (let s = soundWall.from + 4; s < soundWall.to - 8; s += 10)
      if (!near(s, 14.57, 'edif', 0.5, 4)) out.push(['muro', s]);
    /* cada tronco que nace pegado a la vía, con su poste sólido */
    for (const { o } of S.chunks) {
      const a = o.instanceMatrix.array;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      if (o.geometry.boundingBox.max.y < 7 || o.geometry.boundingBox.max.x > 2.2) continue;
      for (let i = 0; i < o.count; i++) {
        const x = a[i * 16 + 12],
          z = a[i * 16 + 14];
        let r = 1e9;
        for (let s = 0; s < S.L; s += 4) {
          const q = S.at(s, 0, {});
          r = Math.min(r, Math.hypot(q.x - x, q.z - z));
        }
        if (r < 13.5 && !solids.some((q) => Math.hypot(q.x - x, q.z - z) < 0.1))
          out.push(['tronco', x | 0, z | 0]);
      }
    }
    return out;
  });
  expect(missing).toEqual([]);
});

test('las letras de la loma dicen SALITRE y se ven desde la vía', async ({ page }) => {
  await open(page, 'la');
  const [text, count, clear] = await page.evaluate(() => {
    const S = window.SALITRE,
      letters = S.scene.children.filter((o) => o.name == 'letra'),
      ground = S.scene.children.find((o) => o.geometry?.attributes.position?.count == 231 * 196),
      land = ground.geometry.attributes.position,
      /* altura del terreno dibujado: el mismo plano de 230 x 195 cuadros */
      high = (x, z) => {
        const i = Math.round(((x + 1250) / 2500) * 230),
          j = Math.round(((z + 1050) / 2100) * 195);
        return land.getY(j * 231 + i);
      },
      q = S.at(2250, 0, {});
    let clear = 0;
    for (const { position: p } of letters) {
      let ok = true;
      for (let t = 0.04; t < 0.94 && ok; t += 0.02)
        if (high(q.x + (p.x - q.x) * t, q.z + (p.z - q.z) * t) > q.y + 2 + (p.y + 8 - q.y - 2) * t)
          ok = false;
      if (ok) clear++;
    }
    return [S.track.zones.letters.text, letters.length, clear];
  });
  expect(text).toBe('SALITRE');
  expect(count).toBe(7);
  expect(clear).toBe(7);
});

test('una vuelta del piloto por la ciudad, sin salirse ni meterse en nada', async ({ page }) => {
  await open(page, 'la');
  const [laps, worst, inside] = await page.evaluate(() => {
    const S = window.SALITRE,
      P = S.P,
      inside = [];
    S.setMis(-1);
    Object.assign(S.sel, { mode: 'time', car: 0, dif: 1 });
    S.auto = true;
    S.start();
    for (let i = 0; i < 500 && S.state !== 'run'; i++) S.tick(0.0125);
    let worst = 0;
    for (let i = 0; i < 80 * 110 && P.prog < S.L * 1.02; i++) {
      S.step(0.0125);
      worst = Math.max(worst, S.outsideRoad());
      for (const o of S.CG.get((Math.floor(P.x / 14) + 500) * 1000 + Math.floor(P.z / 14) + 500) || []) {
        if (o.off || o.y0 > P.y + 1.4 || o.y1 < P.y) continue;
        const dx = P.x - o.x,
          dz = P.z - o.z;
        if (
          o.r != null
            ? Math.hypot(dx, dz) < o.r
            : Math.abs(dx * o.c - dz * o.s) < o.hw && Math.abs(dx * o.s + dz * o.c) < o.hd
        )
          inside.push([o.k, P.s | 0]);
      }
    }
    return [P.prog / S.L, worst, inside];
  });
  expect(laps).toBeGreaterThan(1);
  expect(worst).toBeLessThan(0.6);
  expect(inside).toEqual([]);
});
