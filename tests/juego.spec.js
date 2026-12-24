import { test, expect } from '@playwright/test';

// Las pruebas manejan la simulación por window.SALITRE (src/dev/api.js): avanzan el reloj
// a mano, sin dibujar, así que una carrera completa toma segundos.

let errors;

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // el bucle normal se apaga antes de cargar; aquí el tiempo lo mueven las pruebas
  await page.addInitScript(() => {
    window.requestAnimationFrame = () => 0;
  });
  await page.goto('/');
  await page.waitForFunction(() => window.SALITRE);
  await page.evaluate(() => {
    const S = window.SALITRE;
    /** Arranca un modo y deja pasar la cuenta regresiva. */
    window.begin = ({ mode, car = 0, dif = 1, bot = false }) => {
      S.setMis(-1);
      Object.assign(S.sel, { mode, car, dif });
      S.auto = bot;
      S.start();
      if (S.state === 'intro') S.introEnd();
      for (let i = 0; i < 500 && S.state !== 'run'; i++) S.tick(0.0125);
    };
    /** Coloca al jugador en un punto de la pista, mirando hacia adelante. */
    window.put = (s, speed) => {
      const P = S.P,
        q = S.at(s, 0, {});
      Object.assign(P, { x: q.x, y: q.y, z: q.z, i: q.i, s, d: 0, h: q.h, wr: 0, hy: 0, air: false });
      Object.assign(P, { vx: Math.sin(q.h) * speed, vz: Math.cos(q.h) * speed, vf: speed });
    };
  });
});

test.afterEach(() => expect(errors).toEqual([]));

test('abre en el menú, listo para jugar', async ({ page }) => {
  await expect(page.locator('h1')).toHaveText('Salitre');
  await expect(page.locator('#go')).toBeEnabled();
});

test('al soltar el acelerador el carro no se va para atrás en las subidas', async ({ page }) => {
  const worst = await page.evaluate(() => {
    const S = window.SALITRE;
    window.begin({ mode: 'time' });
    S.agents.length = 0;
    let worst = 0;
    for (let s = 0; s < S.L; s += 60) {
      window.put(s, 4);
      for (let i = 0; i < 1300; i++) S.step(0.0125);
      worst = Math.min(worst, S.P.vf);
    }
    return worst;
  });
  expect(worst).toBeGreaterThan(-0.2);
});

test('los choques seguidos no dan nitro; sacar a un rival sí', async ({ page }) => {
  const [first, second, takedown, afterClean] = await page.evaluate(() => {
    const S = window.SALITRE;
    window.begin({ mode: 'time' });
    S.agents.length = 0;
    const earn = (wait, ...args) => {
      for (let i = 0; i < wait * 80; i++) S.step(0.0125);
      S.P.nitro = 20;
      S.charge(...args);
      return Math.round(S.P.nitro - 20);
    };
    return [
      earn(6, 12, 'Choque'),
      earn(1, 12, 'Choque'),
      earn(1, 45, 'Lo sacaste', true),
      earn(5.2, 12, 'Choque'),
    ];
  });
  expect(first).toBeGreaterThan(0);
  expect(second).toBe(0);
  expect(takedown).toBeGreaterThanOrEqual(45);
  expect(afterClean).toBe(first);
});

test('en plena carrera los carros no se meten uno dentro de otro', async ({ page }) => {
  const deepFrames = await page.evaluate(() => {
    const S = window.SALITRE;
    window.begin({ mode: 'race', dif: 2, bot: true });
    let deep = 0;
    for (let i = 0; i < 90 * 60 && S.state === 'run'; i++) {
      S.tick(1 / 60);
      for (const a of S.agents) {
        if (a.w || a.inv > 0 || Math.abs(S.near(a.s - S.P.s)) > 9) continue;
        if (S.touch(S.bodyP(S.BA), S.bodyA(S.BB, a)) && S.CT.dp > 0.6) deep++;
      }
    }
    return deep;
  });
  // se tolera algún cuadro suelto: un rival que reaparece justo encima
  expect(deepFrames).toBeLessThan(6);
});

test('un carro volcado no atraviesa los edificios', async ({ page }) => {
  const { shots, inside } = await page.evaluate(() => {
    const S = window.SALITRE;
    window.begin({ mode: 'time' });
    const buildings = [...new Set([...S.CG.values()].flat().filter((o) => o.k === 'edif'))];
    let shots = 0,
      inside = 0;
    for (const o of buildings) {
      let best = 1e9,
        s = 0;
      for (let t = 0; t < S.L; t += 8) {
        const q = S.at(t, 0, {}),
          d = Math.hypot(q.x - o.x, q.z - o.z);
        if (d < best) ((best = d), (s = t));
      }
      if (best > 26 || shots >= 12) continue;
      shots++;
      window.put(s, 0);
      S.agents.length = 0;
      const q = S.at(s, 0, {}),
        dx = (o.x - q.x) / best,
        dz = (o.z - q.z) / best,
        a = S.newAgent('car', 'sedan', '#fff', s, 0, 20);
      S.wreck(a, dx * 26, dz * 26, 22, false);
      a.w.p.set(q.x + dx * 9.6, q.y + 2.1, q.z + dz * 9.6);
      a.w.v.set(dx * 26, 3, dz * 26);
      for (let i = 0; i < 200 && a.w; i++) {
        S.step(0.0125);
        if (!a.w) break;
        const ex = a.w.p.x - o.x,
          ez = a.w.p.z - o.z;
        if (Math.abs(ex * o.c - ez * o.s) < o.hw && Math.abs(ex * o.s + ez * o.c) < o.hd && a.w.p.y < o.y1) {
          inside++;
          break;
        }
      }
    }
    return { shots, inside };
  });
  expect(shots).toBeGreaterThan(5);
  expect(inside).toBe(0);
});

test('el primer capítulo se puede ganar', async ({ page }) => {
  const won = await page.evaluate(() => {
    const S = window.SALITRE;
    for (let k = 0; k < 3; k++) {
      S.chapter(0);
      S.skipCine();
      S.auto = true;
      for (let i = 0; i < 30000 && S.state !== 'end'; i++) S.tick(0.0125);
      if (document.getElementById('msg').textContent === '¡Lo lograste!') return true;
    }
    return false;
  });
  expect(won).toBe(true);
});
