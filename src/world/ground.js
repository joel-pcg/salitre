import * as THREE from 'three';
import { PI, abs, randRange, rnd, smooth } from '../core/util.js';
import { ROAD_HALF } from '../config/data.js';
import { track } from '../config/tracks.js';
import { NOISE, scene } from '../render/renderer.js';
import { STEP, TRACK_N, curvature, ground, strip, trackAt, trackPoints, wrapIndex } from './track.js';
import { blocksCut, mouths, surface } from './shortcut.js';
import { canvasTexture, crack, photoMaterial, photos, speckle, wetnessUniform } from './textures.js';

const roadT = canvasTexture(1024, 2048, (g, w, h) => {
  for (const x of [0.13, 0.24, 0.38, 0.49, 0.51, 0.62, 0.76, 0.87]) {
    const r = g.createLinearGradient(x * w - 34, 0, x * w + 34, 0);
    r.addColorStop(0, 'rgba(18,19,22,0)');
    r.addColorStop(0.5, 'rgba(18,19,22,.3)');
    r.addColorStop(1, 'rgba(18,19,22,0)');
    g.fillStyle = r;
    g.fillRect(x * w - 34, 0, 68, h);
  }
  for (const [x, y, a, b] of [
    [120, 300, 190, 260],
    [640, 1250, 170, 420],
    [380, 1700, 210, 150],
  ]) {
    g.fillStyle = 'rgba(24,25,27,.42)';
    g.fillRect(x, y, a, b);
    g.strokeStyle = 'rgba(18,18,20,.45)';
    g.lineWidth = 3;
    g.strokeRect(x, y, a, b);
  }
  for (let i = 0; i < 16; i++)
    crack(
      g,
      randRange(40, w - 40),
      randRange(80, h - 80),
      randRange(6, 20) | 0,
      randRange(1.5, 3),
      'rgba(16,16,18,.75)',
    );
  for (const [x, y] of [
    [345, 820],
    [850, 600],
  ]) {
    g.fillStyle = '#2f3133';
    g.beginPath();
    g.arc(x, y, 24, 0, 7);
    g.fill();
    g.strokeStyle = '#696c6e';
    g.lineWidth = 3;
    g.stroke();
    for (let i = -2; i < 3; i++) g.strokeRect(x - 14, y + i * 7, 28, 0.5);
  }
  const pt = (c, x, y, a, b) => {
    g.fillStyle = c;
    g.fillRect(x, y, a, b);
  };
  pt('#e9e1d2', 22, 0, 15, h);
  pt('#e9e1d2', w - 37, 0, 15, h);
  for (let k = 0; k < 4; k++) for (const x of [0.255, 0.745]) pt('#e9e1d2', x * w - 6, k * 512, 12, 215);
  pt('#eeb23a', w / 2 - 17, 0, 12, h);
  pt('#eeb23a', w / 2 + 5, 0, 12, h);
  g.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = 'rgba(70,71,74,.34)';
    const x = [22, w - 37, 0.255 * w - 6, 0.745 * w - 6, w / 2 - 17, w / 2 + 5][(rnd() * 6) | 0];
    g.fillRect(x + randRange(0, 15), randRange(0, h), randRange(1, 2.5), randRange(1, 3));
  }
});
roadT.premultiplyAlpha = true;
const roadMat = new THREE.MeshStandardMaterial({ map: roadT, roughness: 0.86, side: 2 });
/* asfalto con zonas pulidas y humedad de noche */
export const puddleUniform = { value: 0 },
  rainTimeUniform = { value: 0 };
roadMat.onBeforeCompile = (h) => {
  h.uniforms.wet = puddleUniform;
  h.uniforms.rT = rainTimeUniform;
  h.uniforms.rK = wetnessUniform;
  h.uniforms.pA = { value: photos.asf };
  h.uniforms.pN = { value: photos.asfN };
  h.vertexShader = h.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;');
  h.fragmentShader = h.fragmentShader
    .replace(
      '#include <common>',
      '#include <common>\nvarying vec3 vW;uniform float wet,rT,rK;uniform sampler2D pA,pN;' +
        NOISE +
        '\nvec2 rip(vec2 p,float t){vec2 i=floor(p),f=fract(p)-.5;float h=h2(i),k=fract(t*(.8+h*.5)+h*7.),id=floor(t*(.8+h*.5)+h*7.);vec2 o=(vec2(h2(i+id+3.),h2(i+id+9.))-.5)*.6;vec2 d=f-o;float l=length(d),r=k*.55;float w=sin((l-r)*46.)*smoothstep(.09,.0,abs(l-r))*(1.-k);return d/max(l,.001)*w;}',
    )
    .replace(
      '#include <map_fragment>',
      `vec4 mk=texture2D(map,vMapUv);vec2 q1=vW.xz*.31,q2=mat2(.8,.6,-.6,.8)*vW.xz*.23+.37;float mb=smoothstep(.42,.58,fbm(vW.xz*.12+3.));vec3 pa=mix(texture2D(pA,q1).rgb,texture2D(pA,q2).rgb,mb);float pl=dot(pa,vec3(.33));float big=fbm(vW.xz*.05);vec3 as=pa*vec3(1.02,1.,.98)*(.62+.62*big);float ps=step(.2,max(mk.r,max(mk.g,mk.b)))*smoothstep(.75,.98,mk.a);float wa=mix(1.,smoothstep(.025,.1,pl+.06*fbm(vW.xz*2.1)),ps*.75);diffuseColor.rgb=mix(as,as*(1.-mk.a)+mk.rgb*mix(1.,.62+3.*pl,ps),wa);`,
    )
    .replace(
      '#include <roughnessmap_fragment>',
      `float pu=fbm(vW.xz*.16);float dry=${track.dryRoad || '0.'};float wt=wet*(1.-.8*dry);float pd=smoothstep(.46,.62,pu)*wt;float roughnessFactor=mix(clamp(roughness-.2*smoothstep(.35,.7,fbm(vW.xz*vec2(.5,.5)+4.))+.9*(pl-.08),.35,1.),.06,pd);diffuseColor.rgb*=mix(1.,.45,pd);`,
    )
    .replace(
      '#include <normal_fragment_maps>',
      '{vec2 a=mix(texture2D(pN,q1).xy,texture2D(pN,q2).xy,mb)*2.-1.;float fd=1./(1.+length(vViewPosition)*.03);normal=normalize(normal+(viewMatrix*vec4(a.x,0.,-a.y,0.)).xyz*.6*fd*(1.-pd));if(rK>.5&&dry<.5){float rd=smoothstep(24.,5.,length(vViewPosition));if(rd>0.){vec2 rp=rip(vW.xz*2.3,rT)+rip(vW.xz*3.7+5.,rT*1.13)+.7*rip(vW.xz*1.4+9.,rT*.8);normal=normalize(normal+(viewMatrix*vec4(rp.x,0.,rp.y,0.)).xyz*.32*rd*(.12+.88*pd));}}}',
    )
    .replace(
      '#include <opaque_fragment>',
      '#include <opaque_fragment>\ngl_FragColor.a=1.-clamp(pd*.95+wt*.16,0.,1.);',
    );
};
strip(
  [
    [-ROAD_HALF, 0],
    [-3, 0],
    [3, 0],
    [ROAD_HALF, 0],
  ],
  0,
  TRACK_N,
  36,
  roadMat,
);
/* tramo urbano: del km final a la salida del centro */
export let urbanEnd = 0;
while (!track.leavesCity(trackPoints[urbanEnd])) urbanEnd++;
export let urbanStart = TRACK_N - 1;
while (!track.outsideCity(trackPoints[urbanStart])) urbanStart--;
urbanStart++;
export const isUrban = (i) => {
  i = wrapIndex(i);
  return i < urbanEnd || i >= urbanStart;
};
const walkT = canvasTexture(256, 256, (g) => {
  g.fillStyle = '#b9ab97';
  g.fillRect(0, 0, 256, 256);
  speckle(g, 256, 256, 5000, 110, 210, 0.2, 3);
  g.strokeStyle = '#8d8171';
  g.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    g.strokeRect(0, i * 64, 256, 64);
    for (let j = 0; j < 4; j++) g.strokeRect(j * 64 + (i % 2) * 32, i * 64, 64, 64);
  }
  for (let i = 0; i < 14; i++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? '228,120,92' : '70,140,132'},.35)`;
    const y = (rnd() * 4) | 0;
    g.fillRect(((rnd() * 4) | 0) * 64 + (y % 2) * 32 + 2, y * 64 + 2, 60, 60);
  }
});
const sidewalkMat = photoMaterial(
  new THREE.MeshStandardMaterial({ map: walkT, roughness: 0.9, side: 2 }),
  photos.con,
  photos.panN,
  0.45,
  0.85,
  0.5,
  3.1,
);
walkT.repeat.set(1.6, 1);
photos.tie2 = photos.tie;
const dirtMat = photoMaterial(
  new THREE.MeshStandardMaterial({ color: '#fff', roughness: 1, side: 2 }),
  photos.tie,
  photos.pasN,
  0.24,
  1,
  0.8,
  1,
);
/* la franja de tierra de la orilla se corta donde un canal pasa por debajo */
const shoulderRuns = { 1: [[urbanEnd, urbanStart]], [-1]: [] };
{
  let a = -1;
  for (let i = urbanEnd; i <= urbanStart; i++) {
    const o = trackAt(i * STEP, -ROAD_HALF - 8, {}),
      free = i < urbanStart && !(surface == 'canal' && blocksCut(o.x, o.z, 1));
    if (free && a < 0) a = i;
    if (!free && a >= 0) {
      shoulderRuns[-1].push([a, i]);
      a = -1;
    }
  }
}
for (const s of [-1, 1]) {
  strip(
    [
      [s * (ROAD_HALF + 0.7), 0.14],
      [s * (ROAD_HALF + 3.2), 0.14],
      [s * (ROAD_HALF + 5.7), 0.14],
      [s * (ROAD_HALF + 8.2), 0.14],
    ],
    urbanStart,
    TRACK_N + urbanEnd,
    4.2,
    sidewalkMat,
  );
  strip(
    [
      [s * (ROAD_HALF + 8.2), 0.14],
      [s * (ROAD_HALF + 8.4), -1.1],
    ],
    urbanStart,
    TRACK_N + urbanEnd,
    4,
    sidewalkMat,
  );
  for (const [from, to] of shoulderRuns[s])
    strip(
      [
        [s * (ROAD_HALF - 0.05), -0.03],
        [s * (ROAD_HALF + 8), -0.75],
      ],
      from,
      to,
      7,
      dirtMat,
    );
}
/* malecón: muro de concreto con remate; loma: defensa metálica */
const wallT = canvasTexture(512, 256, (g, w, h) => {
  g.fillStyle = '#e6dac5';
  g.fillRect(0, 0, w, h);
  speckle(g, w, h, 6000, 150, 250, 0.16, 4);
  const pr = [0, 0.42, 0.58, 1];
  g.fillStyle = '#d9503d';
  g.fillRect(w * 0.42, 0, w * 0.16, h);
  g.fillStyle = 'rgba(255,246,234,.9)';
  for (let i = 0; i < 4; i++) g.fillRect(w * 0.42, i * 64, w * 0.16, 6);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = 'rgba(90,72,55,.13)';
    g.fillRect(
      rnd() < 0.5 ? randRange(0, 0.05) * w : randRange(0.3, 0.42) * w,
      randRange(0, h),
      randRange(10, 60),
      randRange(2, 7),
    );
  }
  g.fillStyle = 'rgba(60,50,40,.55)';
  g.fillRect(0, 126, w, 3);
});
const wallMat = photoMaterial(
  new THREE.MeshStandardMaterial({ map: wallT, roughness: 0.88, side: 2, flatShading: true }),
  photos.con,
  photos.panN,
  0.42,
  0.6,
  0.6,
  3.5,
);
for (const s of [-1, 1])
  strip(
    [
      [s * (ROAD_HALF + 0.12), -0.1],
      [s * (ROAD_HALF + 0.26), 0.78],
      [s * (ROAD_HALF + 0.2), 0.88],
      [s * (ROAD_HALF + 0.68), 0.88],
      [s * (ROAD_HALF + 0.62), 0.78],
      [s * (ROAD_HALF + 0.74), -0.1],
    ],
    urbanStart,
    TRACK_N + urbanEnd,
    12,
    wallMat,
    true,
  );
const steelMat = new THREE.MeshStandardMaterial({
  color: '#aeb4b4',
  metalness: 0.75,
  roughness: 0.42,
  side: 2,
});
/* la defensa de la izquierda se corta donde sale y donde entra el atajo */
const railRuns = {
  1: [[urbanEnd, urbanStart]],
  [-1]: [urbanEnd, ...mouths.flat(), urbanStart].reduce(
    (l, v, i) => (i % 2 ? l.at(-1).push(v) : l.push([v]), l),
    [],
  ),
};
for (const [s, a, b] of [-1, 1].flatMap((s) => railRuns[s].map((r) => [s, ...r])))
  strip(
    [0.42, 0.48, 0.55, 0.62, 0.69, 0.76, 0.82].map((y, i) => [
      s * (ROAD_HALF + [0.24, 0.14, 0.14, 0.24, 0.14, 0.14, 0.24][i]),
      y,
    ]),
    a,
    b,
    4,
    steelMat,
    true,
  );
/* pianos rojos y blancos en las curvas */
{
  const m = new THREE.MeshStandardMaterial({
    map: canvasTexture(8, 64, (g) => {
      g.fillStyle = '#efe7da';
      g.fillRect(0, 0, 8, 64);
      g.fillStyle = '#d3402f';
      g.fillRect(0, 0, 8, 32);
    }),
    roughness: 0.7,
    side: 2,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  let a = -1;
  for (let i = 0; i <= TRACK_N; i++) {
    const c = i < TRACK_N && abs(curvature[i]) > 0.0075;
    if (c && a < 0) a = i;
    if (!c && a >= 0) {
      if (i - a > 5)
        for (const s of [-1, 1])
          strip(
            [
              [s * (ROAD_HALF - 0.62), 0.015],
              [s * (ROAD_HALF - 0.3), 0.05],
              [s * (ROAD_HALF - 0.02), 0.03],
            ],
            a,
            i,
            2.4,
            m,
          );
      a = -1;
    }
  }
}
/* clima seco: pasto dorado en las lomas y, donde hay ciudad (azul del vértice), calles con sus luces */
const DRY =
  track.zones &&
  `float gold=smoothstep(.8,.9,nn.y)*smoothstep(5.,8.,vW.y);diffuseColor.rgb=mix(diffuseColor.rgb,dot(diffuseColor.rgb,vec3(.33))*vec3(1.75,1.28,.68),gold*.62*(1.-vColor.b));
  vec2 bk=vec2(${track.city.block}),sg=abs(fract(vW.xz/bk+.5)-.5)*bk;float sd=min(sg.x,sg.y),al=sg.x<sg.y?vW.z:vW.x,fw=length(fwidth(vW.xz)),st=smoothstep(4.6+fw,4.4-fw,sd),wk=smoothstep(6.4+fw,6.2-fw,sd)*(1.-st);
  vec3 lot=mix(vec3(.21,.19,.165),vec3(.15,.16,.09),smoothstep(.45,.6,fbm(vW.xz*.09+2.)))*(.7+.6*f2);
  vec3 pav=mix(mix(lot,vec3(.3,.28,.25),wk),vec3(.055,.056,.06)*(.8+.5*f2),st);pav=mix(pav,vec3(.6,.42,.08),smoothstep(.2+fw,.08,sd)*step(.45,fract(al/9.))*step(fw,.6)*.8);
  float urb=smoothstep(.35,.65,vColor.b+(f2-.5)*.2);diffuseColor.rgb=mix(diffuseColor.rgb,pav*(1.-.3*wetA),urb);
  float pool=exp(-pow(abs(fract(al/26.)-.5)*26./6.5,2.))*smoothstep(9.,1.,sd);cityLight=urb*pool*mix(vec3(1.,.62,.28),vec3(.95,.9,.8),step(.6,h2(floor(vW.xz/bk+.5))));`;
/* terreno con pasto, roca, arena y espuma */
export const terrainUniforms = { t: { value: 0 } };
{
  const nx = 230,
    nz = 195,
    sx = 2500,
    sz = 2100,
    g = new THREE.PlaneGeometry(sx, sz, nx, nz).rotateX(-PI / 2),
    p = g.attributes.position,
    c = [];
  for (let i = 0; i < p.count; i++) {
    const q = ground(p.getX(i), p.getZ(i));
    p.setY(i, q.y);
    c.push(q.out ? 0 : 1 - q.no, smooth(26, 10, q.n.r), track.paved?.(p.getX(i), p.getZ(i), q) ?? 0);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ color: '#fff', roughness: 1, vertexColors: true });
  m.onBeforeCompile = (h) => {
    Object.assign(h.uniforms, {
      wetA: wetnessUniform,
      gr: { value: photos.pas },
      rk: { value: photos.roc },
      rkN: { value: photos.rocN },
      grN: { value: photos.pasN },
      ti: { value: photos.tie },
      ar: { value: photos.are },
      t: terrainUniforms.t,
      lamp: puddleUniform,
    });
    h.vertexShader = h.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW,vN2;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;vN2=normal;');
    h.fragmentShader = h.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vW,vN2;uniform sampler2D gr,rk,rkN,grN,ti,ar;uniform float t,wetA;' +
          NOISE +
          (track.zones ? 'uniform float lamp;vec3 cityLight;' : ''),
      )
      .replace(
        '#include <color_fragment>',
        `vec3 nn=normalize(vN2);float f1=fbm(vW.xz*.021),f2=fbm(vW.xz*.11+7.);
  vec3 g=mix(texture2D(gr,vW.xz*.21).rgb,texture2D(gr,vW.zx*.057+.3).rgb,.42);g*=mix(vec3(.62,.8,.55),vec3(1.12,1.02,.8),smoothstep(.3,.7,f1))*(.75+.6*f2);
  vec3 r=mix(texture2D(rk,vW.xy*.085).rgb,texture2D(rk,vW.zy*.085).rgb,abs(nn.x));r*=.75+.5*f2;
  vec3 dirt=mix(texture2D(ti,vW.xz*.19).rgb,texture2D(ti,vW.zx*.071).rgb,.4)*1.05;vec3 c=mix(g,dirt,smoothstep(.56,.7,f2)*.75);c=mix(c,vec3(.36,.31,.25)*(.75+.5*f2),vColor.r*(.35+.5*smoothstep(.35,.6,f1)));
  c=mix(c,r,smoothstep(.86,.74,nn.y+(f2-.5)*.14));vec3 sand=mix(texture2D(ar,vW.xz*.3).rgb,texture2D(ar,vW.zx*.083).rgb,.5)*vec3(3.3,2.95,2.3)*(.85+.3*fbm(vW.xz*.6));c=mix(c,sand,smoothstep(5.4,2.6,vW.y+(f1-.5)*3.));
  c*=mix(1.,.5,smoothstep(1.,.25,vW.y));float wv=sin(t*.7+f1*22.)*.28+.55;float fo=smoothstep(.22,.0,abs(vW.y-wv)-.1*f2)*step(vW.y,1.4);c=mix(c,vec3(.92),fo*.85);c*=1.-.3*wetA;/* matas de pasto alto vistas de lejos */float tu=smoothstep(.45,.75,ns(vW.xz*.9)*.6+ns(vW.xz*2.7)*.4);float gm0=smoothstep(.8,.9,nn.y)*smoothstep(4.,7.,vW.y)*(1.-vColor.r);c*=mix(1.,.8+.36*tu,gm0*.8);c=mix(c,c*vec3(1.3,1.16,.72),gm0*smoothstep(.52,.75,fbm(vW.xz*.034+11.))*.7);diffuseColor.rgb=c;float rkA=smoothstep(.86,.74,nn.y+(f2-.5)*.14);${DRY || ''}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `{vec2 a=texture2D(grN,vW.xz*.21).xy*2.-1.,b=texture2D(rkN,vW.xy*.085).xy*2.-1.,d=texture2D(rkN,vW.zy*.085).xy*2.-1.;vec3 q=mix(vec3(a.x,0.,-a.y)*.9,mix(vec3(b,0.),vec3(0.,d.y,d.x),abs(nn.x))*1.3,rkA);normal=normalize(normal+(viewMatrix*vec4(q,0.)).xyz);}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        track.zones
          ? 'totalEmissiveRadiance+=cityLight*min(lamp,1.)*.55;'
          : '#include <emissivemap_fragment>',
      );
  };
  const o = new THREE.Mesh(g, m);
  o.receiveShadow = true;
  scene.add(o);
}
