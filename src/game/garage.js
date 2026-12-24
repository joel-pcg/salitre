import * as THREE from 'three';
import { game } from '../core/game.js';
import { $, PI, store } from '../core/util.js';
import { CARS } from '../config/data.js';
import { scene } from '../render/renderer.js';
import { glowT } from '../world/scenery.js';
import { CAR_SHAPES, makeCar } from '../cars/model.js';
import { audioCtx, beep } from '../audio/audio.js';
import { beamGeo, beamMat, flames, player, settings } from './state.js';
import { bot } from '../ai/autopilot.js';
import { renderMenu } from '../ui/menu.js';

/* ---------- Garaje ---------- */
const PARTS = [
  ['mot', 'Motor', 'Más velocidad final y arranque', [1800, 3600, 6500, 11000]],
  ['gom', 'Gomas', 'Más agarre en las curvas', [1400, 2800, 5000, 8500]],
  ['nit', 'Nitro', 'Dura más y recarga más rápido', [1600, 3200, 5600, 9500]],
  ['cha', 'Chasis', 'Aguantas los golpes y pegas más duro', [1500, 3000, 5400, 9000]],
];
const PAINTS = [
  '#ff4b38',
  '#12b5a6',
  '#f6f1e4',
  '#1d3fb8',
  '#f2b705',
  '#1b1f24',
  '#7d1f2b',
  '#ff7a1f',
  '#6d8f3a',
  '#5b2a86',
  '#8fa3ad',
  '#e77aa8',
];
const STYLES = [
  ['fin', 'Acabado', 900, ['Brillante', 'Metalizado', 'Perlado', 'Mate', 'Cromado']],
  ['vin', 'Vinilo', 800, ['Ninguno', 'Franjas', 'Costado', 'Mitad', 'Marea']],
  ['rim', 'Rines', 1200, ['De serie', 'Cinco brazos', 'Diez brazos', 'Turbina', 'Malla']],
  ['ale', 'Alerón', 1500, ['De serie', 'Ninguno', 'Labio', 'Cola', 'Ala']],
  ['luz', 'Luz baja', 1400, ['Apagada', 'Turquesa', 'Coral', 'Mango', 'Violeta', 'Blanca']],
];
const RIM_COLORS = ['#9ea3a8', '#1c1e20', '#c9a14a', '#f1eee6', '#c63a2c'],
  NEON_COLORS = ['', '#2fd6c3', '#ff4a35', '#ffb02e', '#8a4bff', '#e8f4ff'],
  SPOILERS = [undefined, '', 'lip', 'duck', 'wing'];
const newCar = (c) => ({
  mot: 0,
  gom: 0,
  nit: 0,
  cha: 0,
  col: c,
  fin: 0,
  vin: 0,
  vc: 2,
  rim: 0,
  rc: 0,
  ale: 0,
  luz: 0,
  own: {},
});
export let garageData = store.get('garaje', null);
if (!garageData) garageData = { m: 6500, c: {} };
export const currentBuild = () =>
    (garageData.c[CARS[settings.car].shape] ??= newCar(
      settings.car == 2 ? 5 : PAINTS[settings.col] ? settings.col : 0,
    )),
  saveGarage = () => store.set('garaje', garageData),
  money = (n) => '$' + Math.round(n).toLocaleString('es-DO');
export function earnMoney(n, why) {
  if (bot.used || n <= 0) return 0;
  n = Math.round(n / 10) * 10;
  garageData.m += n;
  saveGarage();
  return n;
}
/* aplica apariencia; `v` permite probar algo sin haberlo comprado */
function applyStyle(car, g) {
  const U = car.paint.U;
  car.paint.color.set(PAINTS[g.col]);
  U.uFin.value = g.fin;
  U.uVin.value = g.vin;
  U.uAcc.value.set(PAINTS[g.vc]);
  U.uRim.value.set(RIM_COLORS[g.rc]);
  U.uStripe.value = 0;
  if (car.neon) {
    car.neon.visible = g.luz > 0;
    if (g.luz) car.neon.material.color.set(NEON_COLORS[g.luz]);
  }
}
game.garageTab = 'pot';
game.garageTry = null;
export let garageOpen = false;
export let garageAngle = 0.72;
function buildCar(g) {
  const c = CARS[settings.car];
  if (player.car) scene.remove(player.car.g);
  player.car = makeCar(c.shape, PAINTS[g.col], 0, { rim: g.rim, sp: SPOILERS[g.ale] });
  const S = CAR_SHAPES[c.shape];
  flames.forEach((f, i) => {
    f.position.set(i ? 0.46 : -0.46, S.sill + 0.12, S.zr - 0.12);
    player.car.b.add(f);
  });
  const n = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 6.2).rotateX(-PI / 2),
    new THREE.MeshBasicMaterial({
      map: glowT,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    }),
  );
  n.position.y = 0.07;
  player.car.g.add(n);
  player.car.neon = n;
  const bm = new THREE.Mesh(beamGeo, beamMat);
  bm.position.set(0, 0.62, S.zf - 0.1);
  bm.visible = false;
  player.car.g.add(bm);
  player.car.beam = bm;
  applyStyle(player.car, g);
}
export function applyBuild() {
  const c = CARS[settings.car],
    g = currentBuild();
  player.gear = g;
  player.spec = {
    ...c,
    vmax: c.vmax * (1 + 0.012 * g.mot),
    acc: c.acc * (1 + 0.035 * g.mot),
    grip: c.grip * (1 + 0.028 * g.gom),
  };
  buildCar(g);
}
export const closeGarage = () => {
  garageOpen = false;
  $('gar').hidden = true;
  $('pick').hidden = $('keys').hidden = false;
};
export function toggleGarage(on) {
  garageOpen = on;
  $('gar').hidden = !on;
  $('pick').hidden = on;
  $('keys').hidden = on;
  game.garageTry = null;
  if (!on) {
    applyBuild();
    renderMenu();
    return;
  }
  renderGarage();
}
export function renderGarage() {
  const g = currentBuild(),
    v = { ...g, ...(game.garageTry || {}) };
  $('gmon').textContent = money(garageData.m);
  const box = $('gbox');
  box.replaceChildren();
  const el = (t, c, x) => {
    const e = document.createElement(t);
    if (c) e.className = c;
    if (x != null) e.textContent = x;
    return e;
  };
  for (const b of $('gtabs').children) b.setAttribute('aria-pressed', b.dataset.t == game.garageTab);
  if (game.garageTab == 'pot') {
    garageAngle = 0.72;
    for (const [k, n, d, pr] of PARTS) {
      const r = el('div', 'pz'),
        pp = el('div', 'pp'),
        l = g[k];
      for (let i = 0; i < 4; i++) pp.append(el('i', i < l ? 'on' : ''));
      const b = el('button', '', l >= 4 ? 'Al máximo' : money(pr[l]));
      b.disabled = l >= 4 || garageData.m < pr[l];
      b.setAttribute('aria-label', 'Mejorar ' + n);
      b.onclick = () => {
        garageData.m -= pr[l];
        g[k]++;
        saveGarage();
        beep(520, 0.12);
        beep(780, 0.2, 0.2, audioCtx ? audioCtx.currentTime + 0.1 : 0);
        applyBuild();
        renderGarage();
      };
      r.append(el('b', '', n), el('small', '', d), pp, b);
      box.append(r);
    }
    $('gbuy').hidden = true;
    return;
  }
  const own = (k, i) => i == 0 || g.own[k + i],
    sws = (t, arr, k) => {
      const d = el('div', 'es'),
        c = el('div', 'ch0');
      d.append(el('b', '', t));
      arr.forEach((h, i) => {
        const b = el('button', 'sw');
        b.style.background = h;
        b.setAttribute('aria-label', t + ' ' + (i + 1));
        b.setAttribute('aria-pressed', v[k] == i);
        b.onclick = () => {
          g[k] = i;
          saveGarage();
          applyStyle(player.car, { ...v, [k]: i });
          renderGarage();
        };
        c.append(b);
      });
      d.append(c);
      return d;
    };
  box.append(sws('Color', PAINTS, 'col'));
  for (const [k, n, pr, op] of STYLES) {
    const d = el('div', 'es'),
      c = el('div', 'ch0');
    d.append(el('b', '', n));
    op.forEach((o, i) => {
      const b = el('button', '', o);
      if (!own(k, i)) b.append(' ', el('small', '', money(pr)));
      b.setAttribute('aria-pressed', v[k] == i);
      b.onclick = () => {
        garageAngle = k == 'ale' ? 2.7 : k == 'rim' ? 1.35 : k == 'luz' ? 1.9 : 0.72;
        if (own(k, i)) {
          g[k] = i;
          saveGarage();
          if (game.garageTry) delete game.garageTry[k];
          if (game.garageTry && !Object.keys(game.garageTry).length) game.garageTry = null;
        } else game.garageTry = { [k]: i };
        buildCar({ ...g, ...(game.garageTry || {}) });
        renderGarage();
      };
      c.append(b);
    });
    d.append(c);
    box.append(d);
    if (k == 'vin' && v.vin) box.append(sws('Color del vinilo', PAINTS, 'vc'));
    if (k == 'rim') box.append(sws('Color de los rines', RIM_COLORS, 'rc'));
  }
  const t = game.garageTry && Object.entries(game.garageTry)[0],
    B = $('gbuy');
  B.hidden = !t;
  if (t) {
    const s = STYLES.find((x) => x[0] == t[0]);
    B.textContent =
      garageData.m < s[2]
        ? 'Te faltan ' + money(s[2] - garageData.m)
        : 'Comprar ' + s[3][t[1]].toLowerCase() + ' por ' + money(s[2]);
    B.disabled = garageData.m < s[2];
    B.onclick = () => {
      garageData.m -= s[2];
      g.own[t[0] + t[1]] = 1;
      g[t[0]] = t[1];
      game.garageTry = null;
      saveGarage();
      beep(520, 0.12);
      beep(780, 0.2, 0.2, audioCtx ? audioCtx.currentTime + 0.1 : 0);
      applyBuild();
      renderGarage();
    };
  }
}
