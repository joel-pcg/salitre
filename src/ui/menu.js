import { $, fmt, min, store } from '../core/util.js';
import { AMBIENCES, CARS, MODES } from '../config/data.js';
import { TRACKS, recordKey, switchTrack, track } from '../config/tracks.js';
import { settings } from '../game/state.js';
import { currentBuild, garageData, money, toggleGarage } from '../game/garage.js';
import { setAmbience } from '../game/ambience.js';
import { bestLap } from '../game/rules.js';
import { storyProgress } from '../story/story.js';

/* ---------- Menú ---------- */
const segmented = (id, it, k) => {
  $(id).replaceChildren(
    ...it.map(([v, n]) => {
      const b = document.createElement('button');
      b.textContent = n;
      b.setAttribute('aria-pressed', settings[k] == v);
      b.onclick = () => {
        settings[k] = v;
        if (k == 'amb') setAmbience();
        renderMenu();
      };
      return b;
    }),
  );
};
export function renderMenu() {
  const c = CARS[settings.car],
    g = currentBuild();
  $('carname').textContent = c.name;
  const st = [c.st[0] + g.mot * 3.5, c.st[1] + g.mot * 4, c.st[2] + g.gom * 5];
  $('stats').innerHTML = ['Velocidad', 'Arranque', 'Agarre']
    .map((n, i) => `<span>${n}</span><i><b style="width:${min(100, st[i])}%"></b></i>`)
    .join('');
  {
    const b = document.createElement('button'),
      m = document.createElement('span');
    b.textContent = 'Garaje';
    b.id = 'gopen';
    b.onclick = () => toggleGarage(true);
    m.textContent = money(garageData.m);
    $('cols').replaceChildren(b, m);
  }
  segmented(
    'difs',
    [
      [0, 'Suaves'],
      [1, 'Picados'],
      [2, 'Salvajes'],
    ],
    'dif',
  );
  $('difs').hidden = settings.mode != 'race';
  segmented('modes', MODES, 'mode');
  $('tagline').textContent = track.tagline;
  $('pistas').replaceChildren(
    ...TRACKS.map((t) => {
      const b = document.createElement('button');
      b.textContent = t.name;
      b.setAttribute('aria-pressed', t === track);
      b.onclick = () => {
        if (t === track) return;
        store.set('sel', settings);
        $('go').disabled = true;
        $('go').textContent = 'Cargando ' + t.name + '…';
        switchTrack(t.id);
      };
      return b;
    }),
  );
  /* la historia se corre en la isla */
  $('pistas').hidden = settings.mode == 'story';
  segmented(
    'ambs',
    Object.entries(AMBIENCES).map(([k, a]) => [k, a.n]),
    'amb',
  );
  $('ambs').hidden = settings.mode == 'story';
  $('go').textContent =
    settings.mode == 'story' ? (storyProgress ? 'Seguir la historia' : 'Empezar la historia') : 'Arrancar';
  const r =
    settings.mode == 'story' ? 0 : settings.mode == 'chase' ? store.get(recordKey('chase'), 0) : bestLap;
  $('hint').textContent =
    MODES.find((m) => m[0] == settings.mode)[2] +
    (r ? ' Récord: ' + (settings.mode == 'chase' ? r + ' puntos.' : fmt(r) + '.') : '');
}
