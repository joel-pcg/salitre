import * as THREE from 'three';
import { game } from './core/game.js';
import { $, store } from './core/util.js';
import { storyMenu } from './story/story.js';
import { size } from './render/post.js';
import { setAmbience } from './game/ambience.js';
import { openMenu } from './game/session.js';
import { frame } from './game/loop.js';

/* ---------- Arranque ---------- */
size();
setAmbience();
openMenu();
$('go').disabled = false;
/* recado de la pista anterior: seguir la historia que se pidió allá */
if (store.get('recado', null) == 'historia') {
  store.set('recado', null);
  $('menu').hidden = true;
  storyMenu();
}
THREE.DefaultLoadingManager.onLoad = () => setAmbience();
requestAnimationFrame((t) => {
  game.lastFrame = t;
  frame(t);
});
