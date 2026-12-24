import { test, expect } from '@playwright/test';

// Las pruebas manejan la simulación por window.SALITRE (src/dev/api.js): avanzan el reloj
// a mano, sin dibujar, así que una carrera completa toma segundos.

let errors;

/** Ayudantes que viven en la página: hay que ponerlos de nuevo cada vez que se navega. */
const installHelpers = async (page) => {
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
};

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // el bucle normal se apaga antes de cargar; aquí el tiempo lo mueven las pruebas
  await page.addInitScript(() => {
    window.requestAnimationFrame = () => 0;
  });
  await page.goto('/');
  await page.waitForFunction(() => window.SALITRE);
  await installHelpers(page);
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

// ---------- Atajo de La Cañada ----------

/** Recorre el tramo del atajo con el piloto automático, por la vía o por la tierra. */
const runSection = (page, route, amb = 'tarde') =>
  page.evaluate(
    ([route, amb]) => {
      const S = window.SALITRE;
      S.sel.amb = amb;
      window.begin({ mode: 'time', bot: true });
      S.agents.length = 0;
      S.bot.route = route;
      window.put(S.cut.s0 - 150, 55);
      S.P.nitro = 0;
      const start = S.P.prog,
        length = S.cut.s1 - S.cut.s0 + 260;
      let used = false,
        jump = 0,
        outside = 0,
        t = 0;
      while (S.P.prog - start < length && t < 60) {
        const before = S.P.prog;
        S.P.nitro = 0;
        S.step(0.0125);
        t += 0.0125;
        jump = Math.max(jump, Math.abs(S.P.prog - before));
        used ||= S.P.cut;
        outside = Math.max(outside, S.outsideRoad());
      }
      return { t, used, jump, outside, back: !S.P.cut };
    },
    [route, amb],
  );

test('el atajo sale de la vía, vuelve a ella y no regala vuelta', async ({ page }) => {
  const r = await runSection(page, 'cut');
  expect(r.used).toBe(true);
  expect(r.back).toBe(true);
  expect(r.t).toBeLessThan(30);
  // el avance es continuo: ni al entrar ni al salir se salta un pedazo de vuelta
  expect(r.jump).toBeLessThan(2.5);
  expect(r.outside).toBeLessThan(0.6);
});

test('el atajo bien manejado gana poco tiempo; la vía sigue siendo competitiva', async ({ page }) => {
  const road = await runSection(page, 'road');
  const cut = await runSection(page, 'cut');
  expect(road.used).toBe(false);
  expect(road.t - cut.t).toBeGreaterThan(0.4);
  expect(road.t - cut.t).toBeLessThan(2.5);
});

test('fuera de las bocas del atajo el muro de la vía sigue cerrado', async ({ page }) => {
  const worst = await page.evaluate(() => {
    const S = window.SALITRE;
    window.begin({ mode: 'time' });
    S.agents.length = 0;
    let worst = 0;
    for (const s of [S.cut.s0 - 60, (S.cut.s0 + S.cut.s1) / 2, S.cut.s1 + 60]) {
      window.put(s, 30);
      S.P.h += 0.6; // apunta hacia el lado del atajo
      S.P.vx = Math.sin(S.P.h) * 30;
      S.P.vz = Math.cos(S.P.h) * 30;
      for (let i = 0; i < 100; i++) {
        S.step(0.0125);
        worst = Math.min(worst, S.P.d);
      }
      if (S.P.cut) return -99;
    }
    return worst;
  });
  expect(worst).toBeGreaterThan(-9.2);
});

test('un rival puede tomar el atajo y vuelve a la vía sin saltos', async ({ page }) => {
  const r = await page.evaluate(() => {
    const S = window.SALITRE;
    window.begin({ mode: 'race' });
    const a = S.agents.find((q) => q.type === 'rival');
    S.agents.length = 0;
    S.agents.push(a);
    window.put(S.cut.s0 - 600, 0);
    Object.assign(a, { s: S.cut.s0 - 80, d: 0, v: 50, prog: S.cut.s0 - 80, takesCut: true });
    const start = a.prog;
    let used = false,
      jump = 0,
      step = 0;
    for (let i = 0; i < 80 * 25 && a.prog - start < S.cut.s1 - S.cut.s0 + 200; i++) {
      const { x, z } = S.placeOf(a),
        prog = a.prog;
      a.takesCut = a.takesCut || a.s < S.cut.s0;
      S.step(0.0125);
      const q = S.placeOf(a);
      step = Math.max(step, Math.hypot(q.x - x, q.z - z));
      jump = Math.max(jump, Math.abs(a.prog - prog));
      used ||= a.cut;
    }
    return { used, back: !a.cut, jump, step, gained: a.prog - start };
  });
  expect(r.used).toBe(true);
  expect(r.back).toBe(true);
  expect(r.gained).toBeGreaterThan(500);
  expect(r.jump).toBeLessThan(2.5);
  expect(r.step).toBeLessThan(1.6); // a 70 m/s son 0.9 m por paso
});

test('una patrulla que va por la vía no puede trancarte dentro del atajo', async ({ page }) => {
  const busted = await page.evaluate(() => {
    const S = window.SALITRE;
    window.begin({ mode: 'chase' });
    const cop = S.agents.find((a) => a.type === 'cop');
    S.agents.length = 0;
    S.agents.push(cop);
    const s = (S.cut.s0 + S.cut.s1) / 2;
    S.putInCut(s);
    for (let i = 0; i < 160; i++) {
      Object.assign(cop, { s, d: 0, v: 0 });
      S.step(0.0125);
    }
    return S.busted;
  });
  expect(busted).toBe(0);
});

test('manejando a lo loco por las bocas nadie se sale ni salta de un camino a otro', async ({ page }) => {
  const r = await page.evaluate(() => {
    const S = window.SALITRE,
      P = S.P,
      worst = { outside: 0, jump: 0, height: 0, cut: 0 };
    let seed = 99;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
      key = (code, on) =>
        window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, bubbles: true }));
    for (let run = 0; run < 40; run++) {
      window.begin({ mode: 'time' });
      S.agents.length = 0;
      const s = S.cut.s0 + rand() * (S.cut.s1 - S.cut.s0),
        speed = 20 + rand() * 50;
      window.put(s, speed);
      if (run % 2) S.putInCut(s);
      if (run % 5 === 4) P.h += Math.PI;
      P.vx = Math.sin(P.h) * speed;
      P.vz = Math.cos(P.h) * speed;
      for (let i = 0; i < 80 * 8; i++) {
        if (i % 20 === 0) {
          const turn = rand();
          key('KeyW', rand() < 0.85);
          key('KeyS', rand() < 0.12);
          key('KeyA', turn < 0.36);
          key('KeyD', turn > 0.64);
          key('Space', rand() < 0.12);
        }
        const { y, prog } = P;
        S.step(0.0125);
        worst.outside = Math.max(worst.outside, S.outsideRoad());
        worst.jump = Math.max(worst.jump, Math.abs(P.prog - prog));
        worst.height = Math.max(worst.height, Math.abs(P.y - y));
        worst.cut += P.cut ? 1 : 0;
      }
    }
    return worst;
  });
  expect(r.cut).toBeGreaterThan(5000);
  expect(r.outside).toBeLessThan(0.3);
  expect(r.jump).toBeLessThan(2.5);
  expect(r.height).toBeLessThan(0.3);
});

// ---------- Lodo: el atajo con lluvia ----------

/** Volantazo a 45 m/s y cuánto se va el carro de lado, por la tierra o por el asfalto. */
const swerve = (page, amb, onCut) =>
  page.evaluate(
    ([amb, onCut]) => {
      const S = window.SALITRE,
        P = S.P;
      S.sel.amb = amb;
      window.begin({ mode: 'time' });
      S.agents.length = 0;
      const s = onCut ? 1610 : 300;
      if (onCut) S.putInCut(s);
      else window.put(s, 45);
      Object.assign(P, { vx: Math.sin(P.h) * 45, vz: Math.cos(P.h) * 45, vf: 45 });
      const key = (code, on) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code }));
      let slip = 0;
      key('KeyW', true);
      key('KeyD', true);
      for (let i = 0; i < 40; i++) {
        S.step(0.0125);
        slip = Math.max(slip, Math.abs(P.slip));
      }
      key('KeyD', false);
      key('KeyW', false);
      return slip;
    },
    [amb, onCut],
  );

test('con lluvia el atajo es lodo y el carro patina; el asfalto se maneja igual', async ({ page }) => {
  const dry = await swerve(page, 'tarde', true),
    mud = await swerve(page, 'lluvia', true);
  expect(mud).toBeGreaterThan(dry * 1.5);
  expect(await swerve(page, 'lluvia', false)).toBeCloseTo(await swerve(page, 'tarde', false), 6);
});

test('un charco de lodo frena y hace patinar más que el resto del camino', async ({ page }) => {
  const r = await page.evaluate(() => {
    const S = window.SALITRE,
      P = S.P;
    S.props.length = 0; // aquí se mide el lodo; las piedras tienen su prueba
    const cross = (amb, d) => {
      S.sel.amb = amb;
      window.begin({ mode: 'time' });
      S.agents.length = 0;
      const pool = S.mudPools[1];
      S.putInCut(pool.s - 10, d ?? pool.d);
      Object.assign(P, { vx: Math.sin(P.h) * 40, vz: Math.cos(P.h) * 40, vf: 40 });
      for (let i = 0; i < 40; i++) S.step(0.0125);
      return P.vf;
    };
    const pool = S.mudPools[1];
    return { pool: cross('lluvia'), beside: cross('lluvia', -Math.sign(pool.d) * 3), dry: cross('tarde') };
  });
  expect(r.pool).toBeLessThan(r.beside - 1);
  expect(r.dry).toBeGreaterThan(r.beside - 0.5);
});

test('con lodo el atajo se puede cruzar, pero ya no regala tiempo', async ({ page }) => {
  const road = await runSection(page, 'road', 'lluvia'),
    dry = await runSection(page, 'cut'),
    mud = await runSection(page, 'cut', 'lluvia');
  expect(mud.used && mud.back).toBe(true);
  expect(mud.outside).toBeLessThan(0.3);
  expect(mud.t).toBeGreaterThan(dry.t + 0.4);
  // sigue siendo una apuesta: cerca de la vía, ni regalo ni castigo
  expect(Math.abs(mud.t - road.t)).toBeLessThan(1.2);
});

// ---------- Objetos del atajo: todo lo que se puede tocar, choca ----------

/** Lanza el carro contra un punto del atajo y cuenta qué pasó. */
const ram = (page, pick, speed) =>
  page.evaluate(
    ([pick, speed]) => {
      const S = window.SALITRE,
        P = S.P;
      S.sel.amb = 'tarde';
      window.begin({ mode: 'time' });
      S.agents.length = 0;
      const all = [...new Set([...S.CG.values()].flat())],
        target =
          pick === 'tronco'
            ? S.props.find((p) => p.k === 'tronco')
            : pick === 'piedra'
              ? S.props.find((p) => p.k === 'piedra')
              : all.find((o) => o.k === pick);
      if (!target) return null;
      let { x, z } = target;
      if (pick === 'tronco') {
        // la punta del tronco, no el medio
        x += Math.cos(target.a) * 1.8;
        z -= Math.sin(target.a) * 1.8;
      }
      const c = S.nearCut(x, z),
        d = pick === 'tronco' ? c.d : Math.sign(c.d) * Math.min(3.4, Math.abs(c.d)),
        from = S.placeOf({ cut: true, s: c.s - 11, d });
      S.putInCut(c.s - 11, d);
      P.h = Math.atan2(x - from.x, z - from.z);
      Object.assign(P, { vx: Math.sin(P.h) * speed, vz: Math.cos(P.h) * speed, vf: speed });
      let closest = 99,
        slowest = 99;
      for (let i = 0; i < 80; i++) {
        S.step(0.0125);
        closest = Math.min(closest, Math.hypot(P.x - x, P.z - z));
        slowest = Math.min(slowest, Math.hypot(P.vx, P.vz));
      }
      return { closest, slowest, off: !!target.off, moved: !!target.b };
    },
    [pick, speed],
  );

test('las piedras grandes del atajo frenan el carro y no se atraviesan', async ({ page }) => {
  const r = await ram(page, 'roca', 25);
  expect(r).not.toBeNull();
  expect(r.slowest).toBeLessThan(18);
  expect(r.closest).toBeGreaterThan(1.2);
});

test('piedras sueltas, troncos por la punta y letreros salen volando o se caen', async ({ page }) => {
  expect((await ram(page, 'piedra', 25)).moved).toBe(true);
  expect((await ram(page, 'tronco', 25)).moved).toBe(true);
  const board = await page.evaluate(() => {
    const S = window.SALITRE,
      P = S.P;
    window.begin({ mode: 'time' });
    S.agents.length = 0;
    const o = [...new Set([...S.CG.values()].flat())].find((q) => q.k === 'letrero');
    if (!o) return null;
    S.hitSolids(o, 30);
    for (let i = 0; i < 160; i++) S.step(0.0125);
    return { off: o.off, angle: o.e.b.ang };
  });
  expect(board.off).toBe(true);
  expect(board.angle).toBeGreaterThan(1.4);
});

test('nada sólido asoma en el camino del atajo sin poder chocarse', async ({ page }) => {
  const ghosts = await page.evaluate(() => window.SALITRE.ghosts());
  expect(ghosts).toEqual([]);
});

// ---------- Varias pistas ----------

// El reloj de animación está apagado en las pruebas, y `waitForFunction` lo usa por defecto:
// por eso aquí se revisa por tiempo.
const trackReady = (page, id) =>
  page.waitForFunction((id) => window.SALITRE?.track.id === id, id, { polling: 100, timeout: 20_000 });
const openTrack = async (page, id) => {
  await page.goto('/?pista=' + id);
  await trackReady(page, id);
  await installHelpers(page);
};

test('Los Ángeles se corre completa sin salirse de la vía', async ({ page }) => {
  await openTrack(page, 'la');
  const r = await page.evaluate(() => {
    const S = window.SALITRE;
    Object.assign(S.sel, { mode: 'time', car: 0, dif: 1 });
    S.auto = true;
    S.start();
    let t = 0,
      outside = 0,
      jump = 0;
    while (!S.laps.length && t < 130) {
      const prog = S.P.prog;
      S.tick(1 / 60);
      t += 1 / 60;
      outside = Math.max(outside, S.outsideRoad());
      jump = Math.max(jump, Math.abs(S.P.prog - prog));
    }
    return { lap: S.laps[0], outside, jump, length: S.L };
  });
  expect(r.length).toBeGreaterThan(4500);
  expect(r.lap).toBeGreaterThan(55);
  expect(r.lap).toBeLessThan(95);
  expect(r.outside).toBeLessThan(0.3);
  expect(r.jump).toBeLessThan(4);
});

test('se cambia de pista en el menú, y cada una guarda su récord', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('salitre-lap', '70'));
  await page.reload();
  await page.getByRole('button', { name: 'Contrarreloj' }).click();
  await expect(page.locator('#hint')).toContainText('1:10.00');
  await page.getByRole('button', { name: 'Los Ángeles' }).click();
  await trackReady(page, 'la');
  await expect(page.locator('#pistas [aria-pressed=true]')).toHaveText('Los Ángeles');
  await expect(page.locator('#hint')).not.toContainText('Récord');
  await page.reload();
  await trackReady(page, 'la');
});

test('la historia pedida desde Los Ángeles se abre en la isla', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('salitre-pista', '"la"'));
  await page.reload();
  await trackReady(page, 'la');
  await page.getByRole('button', { name: 'Historia', exact: true }).click();
  await expect(page.locator('#pistas')).toBeHidden();
  await page.locator('#go').click();
  await trackReady(page, 'isla');
  await expect(page.locator('#story')).toBeVisible();
});

test('el menú cabe completo en una pantalla de laptop y en un teléfono', async ({ page }) => {
  await page.getByRole('button', { name: 'Carrera', exact: true }).click();
  for (const size of [
    { width: 1200, height: 750 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    const hidden = await page.evaluate(() => {
      const p = document.getElementById('pick');
      return p.scrollHeight - p.clientHeight;
    });
    expect(hidden).toBeLessThanOrEqual(1);
  }
});

// ---------- El canal de Los Ángeles ----------

const canalRun = (page, route, amb = 'tarde') =>
  page.evaluate(
    ([route, amb]) => {
      const S = window.SALITRE;
      S.sel.amb = amb;
      window.begin({ mode: 'time', bot: true });
      S.agents.length = 0;
      S.bot.route = route;
      S.bot.pick = undefined;
      S.bot.ramp = -1; // aquí se mide el canal completo
      S.bot.jump = undefined;
      window.put(S.cut.s0 - 150, 60);
      const start = S.P.prog,
        length = S.cut.s1 - S.cut.s0 + 260;
      let t = 0,
        used = false,
        air = 0,
        jump = 0,
        outside = 0;
      while (S.P.prog - start < length && t < 60) {
        const prog = S.P.prog;
        S.P.nitro = 0;
        S.step(0.0125);
        t += 0.0125;
        used ||= S.P.cut;
        if (S.P.cut && S.P.air) air += 0.0125;
        jump = Math.max(jump, Math.abs(S.P.prog - prog));
        outside = Math.max(outside, S.outsideRoad());
      }
      return { t, used, air, jump, outside, back: !S.P.cut, hit: !!S.P.cutHit };
    },
    [route, amb],
  );

test('al canal se entra volando, se cruza limpio y gana poco tiempo', async ({ page }) => {
  await openTrack(page, 'la');
  const road = await canalRun(page, 'road'),
    canal = await canalRun(page, 'cut');
  expect(road.used).toBe(false);
  expect(canal.used && canal.back).toBe(true);
  expect(canal.hit).toBe(false);
  expect(canal.air).toBeGreaterThan(0.6);
  expect(canal.jump).toBeLessThan(2.5);
  expect(canal.outside).toBeLessThan(0.3);
  expect(road.t - canal.t).toBeGreaterThan(0.3);
  expect(road.t - canal.t).toBeLessThan(2);
});

test('los pilares del canal son sólidos para ti y para los rivales', async ({ page }) => {
  await openTrack(page, 'la');
  const r = await page.evaluate(() => {
    const S = window.SALITRE,
      P = S.P;
    S.sel.amb = 'tarde';
    window.begin({ mode: 'race' });
    const rival = S.agents.find((a) => a.type === 'rival'),
      piers = [...new Set([...S.CG.values()].flat())].filter((o) => o.k === 'pilar' && o.canal);
    S.agents.length = 0;
    let through = 0,
      fastest = 0;
    for (const o of piers) {
      const c = S.nearCut(o.x, o.z);
      S.putInCut(c.s - 26, c.d);
      Object.assign(P, { vx: Math.sin(P.h) * 45, vz: Math.cos(P.h) * 45, vf: 45 });
      let closest = 99;
      for (let i = 0; i < 80; i++) {
        S.step(0.0125);
        closest = Math.min(closest, Math.hypot(P.x - o.x, P.z - o.z));
      }
      if (closest < 1.3) through++;
      fastest = Math.max(fastest, Math.hypot(P.vx, P.vz));
    }
    // y un rival mandado derecho contra el primero
    const o = piers[0],
      c = S.nearCut(o.x, o.z);
    S.agents.push(rival);
    Object.assign(rival, { cut: true, takesCut: true, s: c.s - 30, d: c.d, v: 45, prog: c.s - 30 });
    let near = 99;
    for (let i = 0; i < 120; i++) {
      S.step(0.0125);
      const q = S.placeOf(rival);
      near = Math.min(near, Math.hypot(q.x - o.x, q.z - o.z));
    }
    return { piers: piers.length, through, fastest, near };
  });
  expect(r.piers).toBeGreaterThanOrEqual(4);
  expect(r.through).toBe(0);
  expect(r.fastest).toBeLessThan(40);
  expect(r.near).toBeGreaterThan(1.2);
});

test('con lluvia el agua va por el centro: frena y hace flotar; por el talud vas seco', async ({ page }) => {
  await openTrack(page, 'la');
  const r = await page.evaluate(() => {
    const S = window.SALITRE,
      P = S.P,
      go = (amb, d) => {
        S.sel.amb = amb;
        window.begin({ mode: 'time' });
        S.agents.length = 0;
        S.props.length = 0;
        S.putInCut(1500, d);
        Object.assign(P, { vx: Math.sin(P.h) * 55, vz: Math.cos(P.h) * 55, vf: 55 });
        for (let i = 0; i < 40; i++) S.step(0.0125);
        return P.vf;
      };
    return { dry: go('tarde', 0), water: go('lluvia', 0), side: go('lluvia', 7) };
  });
  expect(r.water).toBeLessThan(r.dry - 1);
  expect(r.side).toBeGreaterThan(r.water + 1);
});

// ---------- Cámara lenta ----------

test('en cámara lenta ningún carro ni pilar atraviesa la cámara', async ({ page }) => {
  await openTrack(page, 'la');
  const r = await page.evaluate(() => {
    const S = window.SALITRE,
      P = S.P,
      out = { frames: 0, inside: 0, far: 0 };
    const solids = [...new Set([...S.CG.values()].flat())];
    // qué tan metida está la cámara en una caja de carro, calculado aparte del juego
    const inside = (car) => {
      const g = car.g.position,
        h = car.g.rotation.y,
        dx = S.cam.position.x - g.x,
        dz = S.cam.position.z - g.z;
      return (
        Math.abs(dx * Math.cos(h) - dz * Math.sin(h)) < 1.1 &&
        Math.abs(dx * Math.sin(h) + dz * Math.cos(h)) < 2.4 &&
        S.cam.position.y < g.y + 1.5
      );
    };
    const film = () => {
      for (let i = 0; i < 260; i++) {
        S.tick(1 / 60);
        if (!S.shot.k) {
          if (i > 60) break;
          continue;
        }
        out.frames++;
        const c = S.cam.position;
        if (S.agents.some((a) => !a.w && inside(a.car)) || inside(P.car)) out.inside++;
        for (const o of solids) {
          const d = Math.hypot(c.x - o.x, c.z - o.z);
          if (d < (o.r ?? Math.min(o.hw, o.hd)) && c.y > o.y0 && c.y < o.y1) out.inside++;
        }
        if (c.distanceTo(P.car.g.position) > 60) out.far++;
      }
    };
    const crash = (s, d, cut) => {
      window.begin({ mode: 'race', bot: true });
      const rivals = S.agents.filter((a) => a.type === 'rival'),
        cars = S.agents.filter((a) => a.type === 'car');
      S.agents.length = 0;
      const put = (a, at, lane, v) => {
        Object.assign(a, { s: at, prog: at, d: lane, td: lane, v, v0: v, cut, takesCut: cut, lane });
        S.agents.push(a);
      };
      if (cut) S.putInCut(s, d);
      else window.put(s, 58);
      P.d = d;
      const q = S.placeOf({ cut, s, d });
      Object.assign(P, { x: q.x, z: q.z, vx: Math.sin(P.h) * 58, vz: Math.cos(P.h) * 58, vf: 58 });
      put(rivals[0], s + 9, d, 24);
      if (!cut)
        cars.slice(0, 5).forEach((a, i) => put(a, s + 20 + i * 11, [-6.6, 6.6, -2.3, 2.3, 6.6][i], 19));
      rivals.slice(1, 4).forEach((a, i) => put(a, s - 9 - i * 7, cut ? 0 : -d, 60));
      film();
    };
    for (const s of [160, 420, 1568, 2196, 2700, 3900]) for (const d of [-6, 2]) crash(s, d, false);
    for (const s of [1060, 1340, 1600]) crash(s, 0, true);
    // y el salto del canal
    window.begin({ mode: 'time', bot: true });
    S.agents.length = 0;
    S.bot.route = 'cut';
    window.put(S.cut.s0 - 20, 64);
    film();
    return out;
  });
  expect(r.frames).toBeGreaterThan(400);
  expect(r.inside).toBe(0);
  expect(r.far).toBe(0);
});

// ---------- Subir la pared del canal ----------

/**
 * Cruza el canal hacia una pared con cierta velocidad de lado (positiva: hacia la autopista). Dura dos
 * segundos escasos, subir y bajar: más adelante, sin nadie al volante, puede dar con una rampa y volar.
 */
const climb = (page, side, s = 1240) =>
  page.evaluate(
    ([side, s]) => {
      const S = window.SALITRE,
        P = S.P;
      S.sel.amb = 'tarde';
      window.begin({ mode: 'time' });
      S.agents.length = 0;
      S.props.length = 0;
      S.putInCut(s, 0);
      const base = P.y,
        turn = Math.atan2(side, 58);
      P.h -= turn; // hacia la derecha es +d
      Object.assign(P, { vx: Math.sin(P.h) * 58, vz: Math.cos(P.h) * 58, vf: 58 });
      const r = { top: 0, reach: 0, flew: false, jump: 0, step: 0, landed: null, damage: 0 };
      for (let i = 0; i < 150; i++) {
        const { x, z, prog } = P;
        S.step(0.0125);
        r.step = Math.max(r.step, Math.hypot(P.x - x, P.z - z));
        r.jump = Math.max(r.jump, Math.abs(P.prog - prog));
        r.flew ||= !!P.leap;
        if (i < 90) r.hit = !!P.cutHit; // después ya nadie maneja, y hay pilares
        if (P.cut) {
          r.top = Math.max(r.top, P.y - base);
          r.reach = Math.max(r.reach, Math.abs(P.d));
        }
        if (r.flew && !P.leap) {
          r.landed = { d: P.d, cut: !!P.cut, speed: P.vf, y: P.y };
          break;
        }
      }
      r.cut = !!P.cut;
      r.out = S.outsideRoad();
      return r;
    },
    [side, s],
  );

test('la pared del canal se sube, y con poco impulso el carro vuelve a bajar', async ({ page }) => {
  await openTrack(page, 'la');
  for (const side of [12, -14]) {
    const r = await climb(page, side, 1480);
    expect(r.top).toBeGreaterThan(1.8);
    expect(r.reach).toBeGreaterThan(9.7);
    expect(r.flew).toBe(false);
    expect(r.cut).toBe(true);
    expect(r.out).toBeLessThan(0.3);
  }
});

test('la pared responde igual en todo el canal: se sube y se baja, sin chocar ni salir volando', async ({
  page,
}) => {
  await openTrack(page, 'la');
  for (const s of [890, 1036, 1240, 1530])
    for (const side of [16, -18]) {
      const r = await climb(page, side, s);
      expect(r.flew).toBe(false);
      expect(r.cut).toBe(true);
      expect(r.hit).toBe(false);
    }
});

// ---------- Rampas del canal ----------

/** Toma la rampa `n` a cierta velocidad, con el volante hacia `steer` durante el vuelo. */
const ramp = (page, n, speed, steer = 0) =>
  page.evaluate(
    ([n, speed, steer]) => {
      const S = window.SALITRE,
        P = S.P,
        K = S.kickers[n],
        key = (code, on) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code }));
      S.sel.amb = 'tarde';
      window.begin({ mode: 'time' });
      S.agents.length = 0;
      S.props.length = 0;
      S.putInCut(K.s - 30, K.d);
      Object.assign(P, { vx: Math.sin(P.h) * speed, vz: Math.cos(P.h) * speed, vf: speed });
      const r = { flew: false, top: 0, step: 0, jump: 0, from: 0, hits: 0, bounce: 0, squash: 0 };
      let landed = -1;
      const shake0 = () => S.shake;
      for (let i = 0; i < 80 * 7; i++) {
        const { x, z, prog } = P,
          flying = !!P.leap;
        S.step(0.0125);
        r.step = Math.max(r.step, Math.hypot(P.x - x, P.z - z));
        r.jump = Math.max(r.jump, Math.abs(P.prog - prog));
        if (P.leap && !flying) {
          r.flew = true;
          r.from = P.s;
          if (steer) key(steer > 0 ? 'KeyD' : 'KeyA', true);
        }
        if (P.leap) r.top = Math.max(r.top, P.hy);
        if (flying && !P.leap) {
          key('KeyD', false);
          key('KeyA', false);
          Object.assign(r, { cut: !!P.cut, d: P.d, reach: P.s - r.from, speed: P.vf, shake: shake0() });
          landed = i;
        }
        if (landed >= 0) {
          r.bounce = Math.max(r.bounce, P.hy || 0);
          r.squash = Math.max(r.squash, Math.abs(P.squash || 0));
          if (i > landed + 60) break;
        }
      }
      key('KeyD', false);
      key('KeyA', false);
      r.stillCut = !!P.cut;
      r.out = S.outsideRoad();
      r.knocked = [...new Set([...S.CG.values()].flat())].filter((o) => o.off).length;
      return r;
    },
    [n, speed, steer],
  );

test('las rampas del canal te sacan a la autopista, y más rápido es más lejos', async ({ page }) => {
  await openTrack(page, 'la');
  for (const n of [0, 1]) {
    const slow = await ramp(page, n, 42),
      fast = await ramp(page, n, 66);
    for (const r of [slow, fast]) {
      expect(r.flew).toBe(true);
      expect(r.cut).toBe(false);
      expect(Math.abs(r.d)).toBeLessThan(8);
      expect(r.step).toBeLessThan(1.6);
      expect(r.jump).toBeLessThan(2.5);
      // el pasillo de vuelo está despejado: no se tumba nada
      expect(r.knocked).toBe(0);
    }
    expect(fast.reach).toBeGreaterThan(slow.reach + 30);
  }
});

test('en el aire se elige carril', async ({ page }) => {
  await openTrack(page, 'la');
  const left = await ramp(page, 0, 60, -1),
    right = await ramp(page, 0, 60, 1);
  expect(right.d).toBeGreaterThan(left.d + 5);
  expect(Math.abs(left.d)).toBeLessThan(8);
  expect(Math.abs(right.d)).toBeLessThan(8);
});

test('la rampa muy lenta no alcanza: se cae de vuelta en el canal', async ({ page }) => {
  await openTrack(page, 'la');
  const r = await ramp(page, 0, 22);
  expect(r.flew).toBe(false);
  expect(r.stillCut).toBe(true);
  expect(r.out).toBeLessThan(0.3);
});

test('la caída pega: rebota, comprime la suspensión y sacude', async ({ page }) => {
  await openTrack(page, 'la');
  const r = await ramp(page, 0, 62);
  expect(r.shake).toBeGreaterThan(1);
  expect(r.bounce).toBeGreaterThan(0.1);
  expect(r.squash).toBeGreaterThan(0.08);
});

test('en pleno vuelo no se atraviesan faroles ni palmas: se caen', async ({ page }) => {
  await openTrack(page, 'la');
  const r = await page.evaluate(() => {
    const S = window.SALITRE,
      P = S.P;
    window.begin({ mode: 'time' });
    S.agents.length = 0;
    S.props.length = 0;
    const K = S.kickers[0];
    S.putInCut(K.s - 30, K.d);
    Object.assign(P, { vx: Math.sin(P.h) * 58, vz: Math.cos(P.h) * 58, vf: 58 });
    for (let i = 0; i < 400 && !(P.leap && P.leap.t > 0.8); i++) S.step(0.0125);
    // se planta un farol justo en el camino del vuelo
    const pole = [...new Set([...S.CG.values()].flat())].find((o) => o.k === 'farol' && !o.off),
      x = P.x + P.vx * 0.2,
      z = P.z + P.vz * 0.2;
    Object.assign(pole, { x, z, y0: P.y - 20, y1: P.y + 20, body: null });
    S.moveSolid(pole);
    for (let i = 0; i < 40; i++) S.step(0.0125);
    return { off: pole.off, flying: !!P.leap };
  });
  expect(r.off).toBe(true);
  expect(r.flying).toBe(true);
});

test('el carro no se hunde en las paredes ni en las rampas del canal', async ({ page }) => {
  await openTrack(page, 'la');
  const worst = await page.evaluate(() => {
    const S = window.SALITRE,
      P = S.P;
    // puntos de abajo de la carrocería contra la altura del concreto justo ahí
    const sunk = () => {
      const g = P.car.g;
      g.updateMatrixWorld(true);
      const e = g.matrixWorld.elements;
      let m = 0;
      for (const x of [-0.9, 0, 0.9])
        for (const z of [-2.1, -1.3, 0, 1.3, 2.1]) {
          const y = 0.2,
            f = S.cutFloor(e[0] * x + e[4] * y + e[8] * z + e[12], e[2] * x + e[6] * y + e[10] * z + e[14]);
          if (f != null) m = Math.max(m, f - (e[1] * x + e[5] * y + e[9] * z + e[13]));
        }
      return m;
    };
    let worst = 0;
    for (const s of [900, 1240, 1530])
      for (const [side, v] of [
        [4, 50],
        [14, 58],
        [25, 35],
        [-12, 55],
        [-20, 40],
      ]) {
        window.begin({ mode: 'time' });
        S.agents.length = 0;
        S.props.length = 0;
        S.putInCut(s, 0);
        P.h -= Math.atan2(side, v);
        Object.assign(P, { vx: Math.sin(P.h) * v, vz: Math.cos(P.h) * v, vf: v });
        for (let i = 0; i < 150; i++) {
          S.step(0.0125);
          S.visuals(0.0125);
          if (P.cut && !P.air) worst = Math.max(worst, sunk());
        }
      }
    return worst;
  });
  expect(worst).toBeLessThan(0.08);
});

test('en el salto la sombra va debajo del carro: arriba no se ve y al bajar aparece', async ({ page }) => {
  await openTrack(page, 'la');
  const seen = await page.evaluate(() => {
    const S = window.SALITRE,
      P = S.P,
      K = S.kickers[1],
      r = { off: 0, high: 0, top: 9, last: 0, drop: 0, n: 0, gap: 9 };
    window.begin({ mode: 'time' });
    S.agents.length = 0;
    S.props.length = 0;
    S.putInCut(K.s - 30, K.d);
    Object.assign(P, { vx: Math.sin(P.h) * 60, vz: Math.cos(P.h) * 60, vf: 60 });
    for (let i = 0; i < 80 * 6; i++) {
      S.step(0.0125);
      S.visuals(0.0125);
      const l = P.leap;
      if (!l) {
        if (r.n) break;
        continue;
      }
      const w = S.shadow;
      if (w.dark) r.off = Math.max(r.off, Math.hypot(w.x - P.x, w.z - P.z));
      if (P.hy > r.high) Object.assign(r, { high: P.hy, top: w.dark });
      if (l.t > l.up) {
        r.drop = Math.max(r.drop, r.last - w.dark);
        r.last = w.dark;
        r.gap = P.y - w.y;
      }
      r.n++;
    }
    return r;
  });
  expect(seen.n).toBeGreaterThan(100);
  expect(seen.off).toBeLessThan(0.01);
  expect(seen.high).toBeGreaterThan(6);
  expect(seen.top).toBeLessThan(0.1);
  expect(seen.drop).toBeLessThan(0.02);
  expect(seen.last).toBeGreaterThan(0.8);
  expect(seen.gap).toBeLessThan(0.6);
});
