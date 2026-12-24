// Punto de entrada. El orden importa: cada módulo arma su parte de la escena al cargarse,
// y puede usar lo que ya montaron los de arriba.

// Base
import './core/util.js';
import './config/data.js';

// Motor de render
import './render/renderer.js';
import './render/post.js';

// Mundo
import './world/track.js';
import './world/shortcut.js';
import './world/textures.js';
import './world/ground.js';
import './world/geometry.js';
import './world/solids.js';
import './world/instances.js';
import './world/city.js';
import './world/vegetation.js';
import './world/scenery.js';
import './world/furniture.js';

// Carros, efectos y sonido
import './cars/model.js';
import './world/streetlife.js';
import './fx/particles.js';
import './audio/audio.js';

// Rampas, vuelcos y estado del jugador
import './world/ramps.js';
import './world/shortcutScene.js';
import './world/canalScene.js';
import './world/laDowntown.js';
import './world/laFreeway.js';
import './world/laHills.js';
import './world/laCoast.js';
import './physics/wrecks.js';
import './game/state.js';

// Partida
import './render/draw.js';
import './game/garage.js';
import './game/ambience.js';
import './game/session.js';
import './game/input.js';

// Rivales, choques y física
import './ai/rivals.js';
import './game/intro.js';
import './game/replay.js';
import './physics/collisions.js';
import './physics/world.js';
import './physics/player.js';
import './physics/agents.js';

// Reglas, historia e interfaz
import './game/rules.js';
import './story/story.js';
import './ai/autopilot.js';
import './render/camera.js';
import './ui/hud.js';
import './game/loop.js';
import './ui/menu.js';
import './ui/bindings.js';

// Arranque
import './dev/api.js';
import './boot.js';
