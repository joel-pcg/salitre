/**
 * Estado compartido de la partida.
 *
 * Todo lo que más de un módulo necesita modificar vive aquí. Los módulos ES solo dejan
 * escribir una variable desde el archivo que la declara, así que este objeto es el punto
 * de encuentro. Cada campo lo inicializa el módulo indicado.
 *
 * @typedef {'menu'|'cine'|'intro'|'count'|'run'|'end'|'replay'} GameState
 */
export const game = {
  // Partida (game/state.js, config/data.js)
  /** @type {GameState} */
  state: 'menu',
  mode: 'race', // 'race' | 'chase' | 'time' | 'follow'
  paused: false,
  hold: false, // el teléfono está de pie o contestando un permiso (game/phone.js)
  autopilot: false,
  time: 0, // reloj del mundo, en segundos
  raceTime: 0,
  countdown: 0,
  lapCount: 3,
  lapTime: 0,
  laps: [],
  score: 0,
  driftTotal: 0,
  finalRank: null, // posición congelada al cruzar la meta
  /** Todos los demás carros: rivales, tráfico, patrullas, bloqueos y volcados. */
  agents: [],

  // Persecución
  heat: 1, // nivel de alerta, de 1 a 5
  busted: 0, // de 0 a 1: cuánto falta para que te tranquen
  wreckCount: 0, // patrullas volcadas
  nextRoadblock: 0,
  nextCopAt: 0,

  // Golpes y nitro (ai/rivals.js)
  crashChain: 0, // mientras sea > 0, los choques no dan nitro
  takedowns: 0,
  immunity: 0,

  // Cámara y ritmo (physics/wrecks.js, render/camera.js)
  timeScale: 1,
  cameraMode: 0,
  cameraReset: true,
  crashCamOn: true,
  shake: 0,

  // Historia (story/story.js)
  mission: null,
  missionIndex: 0,

  // Repetición (game/replay.js)
  replay: null,
  replayFrames: [],

  // Calidad gráfica (render/post.js, game/loop.js)
  pixelRatio: 1,
  highQuality: true,
  godRays: 0,
};
