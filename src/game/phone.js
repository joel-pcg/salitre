import { game } from '../core/game.js';
import { $, PI, abs, clamp, cos, sign, sin } from '../core/util.js';
import { popup } from './session.js';

/* ---------- Teléfono ---------- */
/*
 * Se juega acostado y se maneja inclinando, como un volante. Acelera solo; en la pantalla quedan el freno y el
 * nitro. Si el teléfono no da permiso para leer el movimiento, o no tiene sensor, salen las flechas.
 */
export const isPhone = matchMedia('(pointer:coarse)').matches;
const DEAD = 2, // grados en los que todavía va derecho
  FULL = 38, // grados para doblar a fondo; con 26 un gesto chico ya doblaba demasiado
  isApple = /iPhone|iPad|iPod/.test(navigator.userAgent),
  root = document.documentElement,
  canTurn = !!(root.requestFullscreen && screen.orientation?.lock);
let sensor = '', // '' sin pedir, 'si' escuchando, 'no' sin permiso o sin sensor
  live = false, // ya llegó una lectura de verdad
  roll = 0,
  center = 0,
  upright = false, // prefirió jugar de pie
  asking = false,
  awake = null;

/** Cuánto está girado el teléfono en el plano de la pantalla, en grados: positivo, hacia la derecha. */
export function rollOf(beta, gamma, screenAngle) {
  /* hacia dónde queda «arriba», visto desde el teléfono; no usa la brújula, que se vuelve loca adentro del carro */
  const b = (beta * PI) / 180,
    x = -cos(b) * sin((gamma * PI) / 180),
    y = sin(b),
    a = (screenAngle * PI) / 180;
  return (Math.asin(clamp(y * sin(a) - x * cos(a), -1, 1)) * 180) / PI;
}
function read(e) {
  if (e.beta == null || e.gamma == null) return;
  const now = rollOf(e.beta, e.gamma, self.orientation ?? screen.orientation?.angle ?? 0);
  if (!live) {
    live = true;
    roll = center = now;
    showControls();
  }
  roll += (now - roll) * 0.5;
  /* mientras no se corre, el centro sigue a la mano: queda como tengas el teléfono al arrancar */
  if (game.state != 'run' || game.paused || game.hold) center += (clamp(roll, -45, 45) - center) * 0.12;
}
/** Volante según la inclinación, de -1 a 1; `null` si el teléfono no la da. */
export function tilt() {
  if (!live) return null;
  const d = roll - center;
  return sign(d) * clamp((abs(d) - DEAD) / (FULL - DEAD), 0, 1) ** 1.3;
}
/** Con inclinación bastan freno y nitro; sin ella, vuelven las flechas. */
export function showControls() {
  $('touch').hidden = !isPhone;
  $('touch').classList.toggle('flechas', !live);
}
/** Al arrancar explica cómo se maneja. */
export function teach() {
  if (isPhone && !game.mission && !game.autopilot)
    popup(live ? 'Inclina para doblar. Frena doblando para derrapar' : 'Frena doblando para derrapar', 5);
}

/* el iPhone solo deja pedir el permiso al tocar un botón; mientras contesta, la carrera espera */
async function askMotion() {
  if (sensor) return;
  const E = self.DeviceOrientationEvent;
  sensor = E ? 'si' : 'no';
  if (!E) return;
  if (E.requestPermission) {
    asking = true;
    check();
    try {
      if ((await E.requestPermission()) != 'granted') sensor = 'no';
    } catch {
      sensor = ''; // no contó como toque: se vuelve a pedir en el próximo
    }
    asking = false;
    check();
  }
  if (sensor == 'si') addEventListener('deviceorientation', read);
}
/* Android deja llenar la pantalla y acostarla desde aquí; en el iPhone hay que girarlo a mano */
async function layDown() {
  if (!canTurn) return;
  try {
    if (!document.fullscreenElement) await root.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation.lock('landscape');
  } catch {}
}
/** Sin toques, el teléfono apagaría la pantalla en plena carrera. */
export async function keepAwake(on) {
  if (!isPhone) return;
  try {
    if (!on) await awake?.release();
    else if (!awake || awake.released) awake = await navigator.wakeLock?.request('screen');
  } catch {}
}
/* de pie: tapa el juego con el aviso y detiene la carrera */
function check() {
  const standing = isPhone && innerHeight > innerWidth && !upright;
  $('gira').hidden = !standing;
  game.hold = asking || standing;
}
if (isPhone) {
  $('girar').hidden = !canTurn;
  $('inicio').hidden = !isApple || !!navigator.standalone;
  $('girar').onclick = layDown;
  $('depie').onclick = () => {
    upright = true;
    check();
  };
  addEventListener('resize', check);
  document.addEventListener(
    'click',
    (e) => {
      if (!e.target.closest?.('#go,#see,#p1,#cine,#story button,#girar,#depie')) return;
      askMotion();
      if (!upright && !e.target.closest('#girar,#depie')) layDown();
    },
    true,
  );
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && game.state != 'menu') keepAwake(true);
  });
  check();
}
