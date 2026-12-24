import { game } from '../core/game.js';
import { PI, abs, max } from '../core/util.js';
import { cam, gl, scene, sunDir } from './renderer.js';
import {
  H,
  W,
  aoA,
  aoB,
  aoBlurPass,
  aoPass,
  bloomA,
  bloomB,
  blurPass,
  brightPass,
  mainTarget,
  outputPass,
  quadCamera,
  quadMesh,
  quadScene,
  raysPass,
  raysTarget,
  ssrA,
  ssrB,
  ssrBlurPass,
  ssrPass,
  sunScreen,
} from './post.js';
import { roadFrame } from '../world/shortcut.js';
import { puddleUniform } from '../world/ground.js';
import { player } from '../game/state.js';

const quad = (m, t) => {
  quadMesh.material = m;
  gl.setRenderTarget(t);
  gl.render(quadScene, quadCamera);
};
export function draw() {
  gl.setRenderTarget(mainTarget);
  gl.render(scene, cam);
  const o = outputPass.uniforms;
  o.aoK.value = game.highQuality ? 1 : 0;
  if (game.highQuality) {
    const f = Math.tan((cam.fov * PI) / 360);
    aoPass.uniforms.k.value.set(f * cam.aspect, f);
    quad(aoPass, aoA);
    quad(aoBlurPass, aoB);
  }
  o.sr.value = ssrB.texture;
  o.srK.value = 0;
  if (game.highQuality && puddleUniform.value > 0.1) {
    const f = Math.tan((cam.fov * PI) / 360);
    ssrPass.uniforms.k.value.set(f * cam.aspect, f);
    cam.updateMatrixWorld();
    const f0 = roadFrame(player.cut, player.i, player.ci),
      sl = player.sl && !player.air ? f0.slope : 0;
    ssrPass.uniforms.up.value
      .set(-sl * f0.tx, 1, -sl * f0.tz)
      .normalize()
      .transformDirection(cam.matrixWorldInverse);
    quad(ssrPass, ssrA);
    quad(ssrBlurPass, ssrB);
    o.srK.value = 1.15;
  }
  sunScreen.copy(sunDir).multiplyScalar(1000).add(cam.position);
  cam.updateMatrixWorld();
  const inFront = sunScreen.clone().applyMatrix4(cam.matrixWorldInverse).z < 0;
  sunScreen.project(cam);
  const gk =
    game.highQuality && inFront
      ? game.godRays * max(0, 1 - max(abs(sunScreen.x), abs(sunScreen.y)) / 1.7)
      : 0;
  o.gs.value = gk;
  if (gk > 0.01) {
    raysPass.uniforms.s.value.set(sunScreen.x * 0.5 + 0.5, sunScreen.y * 0.5 + 0.5);
    quad(raysPass, raysTarget);
  }
  quad(brightPass, bloomA);
  blurPass.uniforms.t.value = bloomA.texture;
  blurPass.uniforms.d.value.set(4 / W / game.pixelRatio, 0);
  quad(blurPass, bloomB);
  blurPass.uniforms.t.value = bloomB.texture;
  blurPass.uniforms.d.value.set(0, 4 / H / game.pixelRatio);
  quad(blurPass, bloomA);
  quad(outputPass, null);
}
game.godRays = 0;
