import * as THREE from 'three';
import { game } from './core/game.js';
import { $ } from './core/util.js';
import { size } from './render/post.js';
import { setAmbience } from './game/ambience.js';
import { openMenu } from './game/session.js';
import { frame } from './game/loop.js';

/* ---------- Arranque ---------- */
size();
setAmbience();
openMenu();
$('go').disabled = false;
THREE.DefaultLoadingManager.onLoad = () => setAmbience();
requestAnimationFrame((t) => {
  game.lastFrame = t;
  frame(t);
});
