import { test, expect } from '@playwright/test';

// El modo teléfono: acostado, manejando con la inclinación. El movimiento se simula con los mismos eventos que
// manda un teléfono de verdad.

test.use({ viewport: { width: 667, height: 330 }, hasTouch: true, isMobile: true });

let errors;
const open = async (page) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.requestAnimationFrame = () => 0;
    // el permiso, contestado: 'granted', 'denied' o como diga la prueba
    if (window.DeviceOrientationEvent)
      window.DeviceOrientationEvent.requestPermission = async () => window.permiso || 'granted';
    /** Sostiene el teléfono de frente, girado `deg` grados: positivo, hacia la derecha. */
    window.tiltTo = (deg) => {
      const a = ((window.orientation ?? 0) * Math.PI) / 180,
        r = (deg * Math.PI) / 180,
        x = Math.cos(r) * Math.sin(a) - Math.sin(r) * Math.cos(a),
        y = Math.sin(r) * Math.sin(a) + Math.cos(r) * Math.cos(a),
        beta = Math.asin(Math.max(-1, Math.min(1, y))),
        gamma = Math.asin(Math.max(-1, Math.min(1, -x / (Math.cos(beta) || 1e-6))));
      for (let i = 0; i < 60; i++)
        dispatchEvent(
          new DeviceOrientationEvent('deviceorientation', {
            alpha: 0,
            beta: (beta * 180) / Math.PI,
            gamma: (gamma * 180) / Math.PI,
          }),
        );
    };
    /** Medio segundo largo de manejo a 45 m/s en una recta, con el teléfono a `deg` y el freno o no. */
    window.drive = (deg, brake) => {
      const S = window.SALITRE,
        P = S.P,
        q = S.at(300, 0, {}),
        b = document.querySelector('#touch [data-k=B]');
      S.agents.length = 0;
      S.props.length = 0;
      Object.assign(P, {
        x: q.x,
        y: q.y,
        z: q.z,
        i: q.i,
        s: 300,
        d: 0,
        h: q.h,
        st: 0,
        slip: 0,
        drift: false,
      });
      Object.assign(P, { vx: Math.sin(q.h) * 45, vz: Math.cos(q.h) * 45, vf: 45, wr: 0, cut: false });
      window.tiltTo(deg);
      if (brake) b.dispatchEvent(new PointerEvent('pointerdown'));
      let drift = 0;
      for (let i = 0; i < 50; i++) {
        S.step(0.0125);
        drift += P.drift ? 1 : 0;
      }
      b.dispatchEvent(new PointerEvent('pointerup'));
      return { turn: q.h - P.h, v: Math.hypot(P.vx, P.vz), drift };
    };
  });
  await page.goto('/');
  await page.waitForFunction(() => window.SALITRE, null, { polling: 100 });
};
const start = async (page, hold = 0) => {
  await page.getByRole('button', { name: 'Contrarreloj' }).tap();
  await page.locator('#go').tap();
  await page.waitForTimeout(150);
  await page.evaluate((hold) => {
    const S = window.SALITRE;
    window.tiltTo(hold);
    for (let i = 0; i < 500 && S.state !== 'run'; i++) S.tick(0.0125);
  }, hold);
};
test.afterEach(() => expect(errors).toEqual([]));

test('en el teléfono se dobla inclinando, y el centro es como estaba al arrancar', async ({ page }) => {
  await open(page);
  await start(page, 12); // lo sostiene torcido
  const [straight, right, left, soft] = await page.evaluate(() => [
    window.drive(12),
    window.drive(34),
    window.drive(-10),
    window.drive(20),
  ]);
  expect(Math.abs(straight.turn)).toBeLessThan(0.02);
  expect(right.turn).toBeGreaterThan(0.1);
  expect(left.turn).toBeLessThan(-0.1);
  expect(soft.turn).toBeGreaterThan(0.01);
  expect(soft.turn).toBeLessThan(right.turn * 0.6);
  expect(straight.v).toBeGreaterThan(45); // acelera solo
});

test('en el teléfono una inclinación chica dobla poco, y frenar en una curva suave no derrapa', async ({
  page,
}) => {
  await open(page);
  await start(page);
  const [small, half, full, brake] = await page.evaluate(() => [
    window.drive(10),
    window.drive(20),
    window.drive(40),
    window.drive(15, true),
  ]);
  expect(small.turn).toBeGreaterThan(0.01);
  expect(small.turn).toBeLessThan(full.turn * 0.22);
  expect(half.turn).toBeLessThan(full.turn * 0.55);
  expect(brake.drift).toBe(0);
});

test('en el teléfono el freno frena derecho y derrapa doblando', async ({ page }) => {
  await open(page);
  await start(page);
  const [stop, slide, turn] = await page.evaluate(() => [
    window.drive(0, true),
    window.drive(22, true),
    window.drive(22),
  ]);
  expect(stop.v).toBeLessThan(32);
  expect(stop.drift).toBe(0);
  expect(slide.drift).toBeGreaterThan(40);
  expect(slide.turn).toBeGreaterThan(turn.turn * 1.2);
  expect(slide.v).toBeLessThan(turn.v - 4);
});

test('con inclinación solo quedan freno y nitro; sin permiso vuelven las flechas', async ({ page }) => {
  await open(page);
  await start(page);
  const shown = () =>
    page.locator('#touch button').evaluateAll((l) => l.filter((b) => b.offsetWidth).map((b) => b.dataset.k));
  expect(await shown()).toEqual(['B', 'N']);
  await page.reload();
  await page.waitForFunction(() => window.SALITRE, null, { polling: 100 });
  await page.evaluate(() => (window.permiso = 'denied'));
  await start(page);
  expect(await shown()).toEqual(['L', 'R', 'B', 'N']);
});

test('de pie pide girar el teléfono, y también se puede jugar así', async ({ page }) => {
  await open(page);
  await expect(page.locator('#gira')).toBeHidden();
  await page.setViewportSize({ width: 390, height: 780 });
  await expect(page.locator('#gira')).toBeVisible();
  await page.locator('#depie').tap();
  await expect(page.locator('#gira')).toBeHidden();
});

test('en un teléfono acostado el menú cabe completo y nada se pisa al correr', async ({ page }) => {
  await open(page);
  for (const mode of ['Historia', 'Carrera']) {
    await page.getByRole('button', { name: mode, exact: true }).tap();
    const hidden = await page.evaluate(() => {
      const p = document.getElementById('pick');
      return Math.max(p.scrollHeight - p.clientHeight, p.scrollWidth - p.clientWidth);
    });
    expect(hidden).toBeLessThanOrEqual(1);
  }
  await start(page);
  const crossed = await page.evaluate(() => {
    const l = [...document.querySelectorAll('#touch button, #gauge, #map, #time, #pbtn')].filter(
        (b) => b.offsetWidth || b.getBoundingClientRect().width,
      ),
      out = [];
    for (const a of l)
      for (const b of l) {
        if (a === b || a.contains(b) || b.contains(a)) continue;
        const p = a.getBoundingClientRect(),
          q = b.getBoundingClientRect();
        if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1)
          out.push((a.id || a.dataset.k) + '+' + (b.id || b.dataset.k));
      }
    return out;
  });
  expect(crossed).toEqual([]);
});
