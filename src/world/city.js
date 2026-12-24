import * as THREE from 'three';
import { PI, abs, atan2, color3, cos, exp, floor, lerp, max, randRange, rnd, sin } from '../core/util.js';
import { ROAD_HALF } from '../config/data.js';
import { track } from '../config/tracks.js';
import { NOISE, scene } from '../render/renderer.js';
import { STEP, TRACK_N, atA, curvature, deltaS, ground, hash2, trackAt, wrapIndex } from './track.js';
import { canvasTexture, photoMaterial, photos, speckle } from './textures.js';
import { urbanEnd, urbanStart } from './ground.js';
import { box, cyl, matrix4, merge, vertexColorMat } from './geometry.js';
import { solidBox } from './solids.js';
import { instancedChunks } from './instances.js';

/* ---------- Ciudad ---------- */
/* cuartos detrás de cada ventana: se calculan en el shader, con pared, piso, techo y muebles */
export const roomUniform = { value: 0.1 };
const ROOM = `uniform float uDay;float hh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 rayL(vec2 uv,vec3 dim){vec3 V=normalize(vW-cameraPosition),N=normalize(vec3(vWN.x,0.,vWN.z)),T=vec3(N.z,0.,-N.x);vec3 d=vec3(dot(V,T),V.y,max(-dot(V,N),.02))/dim;return d;}
vec4 hit(vec2 f,vec3 d){d.x=abs(d.x)<1e-4?1e-4:d.x;d.y=abs(d.y)<1e-4?1e-4:d.y;float tx=(step(0.,d.x)-f.x)/d.x,ty=(step(0.,d.y)-f.y)/d.y,tz=1./d.z,t=min(tx,min(ty,tz));vec3 h=vec3(f,0.)+d*t;return vec4(h,t==tz?0.:t==tx?1.:d.y>0.?2.:3.);}
vec3 room(vec2 c,vec2 f,vec3 d){vec4 h=hit(f,d);float r=hh(c+3.1),q=hh(c+9.7);vec3 w=mix(vec3(.75,.62,.45),mix(vec3(.45,.6,.58),vec3(.78,.72,.66),step(.6,r)),step(.35,r));
 vec3 k=h.w<.5?w:h.w<1.5?w*.72:h.w<2.5?vec3(.85):vec3(.32,.2,.12);
 if(h.w<.5){float s=step(abs(h.x-.3-.4*q),.24)*step(h.y,.36);k=mix(k,mix(vec3(.16,.09,.06),vec3(.1,.2,.24),q),s);float p=step(abs(h.x-.35-.3*r),.1)*step(abs(h.y-.62),.1);k=mix(k,vec3(q,r,.4)*.5,p);float o=step(abs(h.x-.82+.6*q),.09)*step(h.y,.74);k=mix(k,vec3(.2,.13,.08),o*step(.5,r));}
 if(h.w>1.5&&h.w<2.5)k+=smoothstep(.16,.05,length((h.xz-.5)*vec2(1.,1.)))*2.5;
 return k*(1.05-.55*h.z)*(.7+.3*smoothstep(0.,.25,min(h.y,1.-h.y)));}
vec3 shop(vec2 c,vec2 f,vec3 d,float id){vec4 h=hit(f,d);vec3 k;float kd=mod(id,3.);vec3 wl=mix(vec3(.62,.6,.55),mix(vec3(.3,.45,.43),vec3(.6,.42,.3),step(1.5,kd)),step(.5,kd));if(h.w<1.5&&(kd>.5||h.w>.5)){k=wl*(h.w<.5?1.:.75);if(h.w<.5){float ct=step(h.y,.27)*step(.12,h.x)*step(h.x,.7);k=mix(k,vec3(.26,.16,.09),ct);k=mix(k,vec3(.6,.55,.48),ct*step(.245,h.y));vec2 g=vec2(h.x*7.,h.y*5.);vec2 i=floor(g),e=fract(g);float a=hh(i+id*7.);float fr=step(.14,e.x)*step(e.x,.86)*step(.2,e.y)*step(e.y,.8)*step(1.5,i.y)*step(i.y,3.5);k=mix(k,mix(vec3(.55,.2,.14),vec3(.2,.32,.4),a)*(.5+a),fr*step(.45,a));if(id>9.5&&id<10.5){vec2 m=vec2(fract(h.x*9.),h.y*6.);float in0=step(h.y,.34)*step(.04,m.x)*step(m.x,.96);k=mix(wl,vec3(.86,.88,.88),in0);float rr=length((m-vec2(.5,.95))*vec2(1.,.95));k=mix(k,vec3(.45,.48,.5),in0*step(rr,.36));k=mix(k,mix(vec3(.08,.12,.16),vec3(.3,.42,.5),hh(vec2(floor(h.x*9.),id))),in0*step(rr,.27));k=mix(k,vec3(.2,.3,.6),in0*step(1.72,m.y)*step(m.x,.5));}}if(h.y<.03)k=vec3(.2,.14,.1);}
 else if(h.w<1.5){vec2 g=h.w<.5?vec2(h.x*34.,h.y*6.):vec2(h.z*17.,h.y*6.);vec2 i=floor(g),e=fract(g);float a=hh(i+c*17.),b=hh(i+c*17.+5.);vec3 col=mix(mix(vec3(.42,.13,.09),vec3(.62,.45,.16),step(.3,a)),mix(vec3(.14,.3,.28),mix(vec3(.62,.58,.5),vec3(.14,.2,.34),step(.8,a)),step(.62,a)),step(.5,a));
  float it=step(.1,e.x)*step(e.x,.9)*step(.16,e.y)*step(e.y,.5+.38*b);if(id>2.5&&id<3.5)col=mix(vec3(.82,.84,.82),mix(vec3(.2,.55,.42),vec3(.35,.55,.75),step(.5,b)),step(.55,a));if(id>5.5&&id<6.5)col=mix(vec3(.16,.17,.18),mix(vec3(.55,.12,.08),vec3(.7,.6,.15),step(.5,b)),step(.66,a));k=mix(id>2.5&&id<3.5?vec3(.7,.74,.72):vec3(.3,.22,.15),col,it*step(.12,b));k=mix(k,vec3(.5,.42,.32),step(e.y,.09));k*=h.y>.86?0.:1.;k+=h.y>.86?vec3(.7,.66,.58):vec3(0.);if(h.y<.07)k=vec3(.2,.14,.1);}
 else if(h.w<2.5){vec2 g=fract(h.xz*vec2(3.,3.));k=vec3(.7)+step(abs(g.x-.5),.3)*step(abs(g.y-.5),.08)*3.;}else{vec2 g=floor(h.xz*vec2(14.,9.));k=mix(vec3(.55,.5,.44),vec3(.4,.36,.32),mod(g.x+g.y,2.));}
 return k*(1.1-.45*h.z);}
`;
const facadeShader = (f) =>
  f.replace(
    '#include <emissivemap_fragment>',
    `vec4 et=texture2D(emissiveMap,vEmissiveMapUv);totalEmissiveRadiance*=et.rgb;{vec3 mt0=texture2D(map,vMapUv).rgb;float gl0=smoothstep(.3,.5,texture2D(metalnessMap,vMetalnessMapUv).b)*(1.-smoothstep(.1,.22,dot(mt0,vec3(.33))));metalnessFactor=0.;roughnessFactor=mix(.9,.05,gl0);
 vec2 gu=vMapUv*8.,cc0=floor(gu);if(gl0>.01){vec3 rm=room(cc0,fract(gu),rayL(vMapUv,vec3(4.,3.45,4.6)));float lt=smoothstep(.02,.2,max(et.r,max(et.g,et.b)));vec3 lc=mix(vec3(1.,.72,.42),vec3(1.,.9,.74),step(.5,hh(cc0)));totalEmissiveRadiance=mix(totalEmissiveRadiance,rm*(lc*emissive*lt*.62+uDay*vec3(.9,1.,1.1)),gl0);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.15,.16),gl0);metalnessFactor=gl0;normal=normalize(mix(normal,nonPerturbedNormal,gl0));}
 /* chorreras de humedad bajo las ventanas y zócalo sucio */
 float dr=fbm(vec2(dot(vW.xz,vec2(vWN.z,-vWN.x))*2.2,vW.y*.12));diffuseColor.rgb*=1.-(1.-gl0)*.42*smoothstep(.5,.78,dr);}`,
  );
const shopShader = (f) =>
  f.replace(
    '#include <emissivemap_fragment>',
    `vec4 et=texture2D(emissiveMap,vEmissiveMapUv);totalEmissiveRadiance*=et.rgb;{vec2 g=vMapUv*vec2(4.,3.),c=floor(g),q=fract(g),p=vec2(q.x*512.,(1.-q.y)*256.);float id=c.x+(2.-c.y)*4.;float open=step(.5,abs(mod(id,5.)-4.));
 float w1=step(20.,p.x)*step(p.x,190.)*step(p.y,216.),w2=step(200.,p.x)*step(p.x,310.),w3=step(320.,p.x)*step(p.x,492.)*step(p.y,216.);float mu=step(2.6,abs(p.x-105.))*step(2.6,abs(p.x-255.))*step(2.6,abs(p.x-406.));float gw=(w1+w2+w3)*step(88.,p.y)*mu*open;
 roughnessFactor=mix(.62,.04,gw);if(gw>.5){vec3 rm=shop(c,q,rayL(vMapUv,vec3(9.,4.6,5.5)),id);totalEmissiveRadiance=rm*vec3(1.,.86,.66)*(emissive.r*.52+uDay*.5);diffuseColor.rgb=vec3(.12,.13,.14);metalnessFactor=1.;normal=nonPerturbedNormal;}}`,
  );
/* un atlas de fachada por estilo; el canal azul marca vidrio reflectivo */
export const facadeMats = [0, 1, 2, 3].map((st) => {
  const S = 1024,
    n = 8,
    u = S / n,
    lit = [];
  for (let i = 0; i < 64; i++)
    lit[i] = rnd() < 0.45 ? ['#ffd28a', '#ffbf6b', '#fff0cf', '#a9e4e6'][(rnd() * 4) | 0] : 0;
  const dr = (kind) => (g) => {
    const W = kind == 'c';
    g.fillStyle = W ? '#fff' : kind == 'e' ? '#000' : 'rgb(190,215,0)';
    g.fillRect(0, 0, S, S);
    if (W) {
      speckle(g, S, S, 9000, 150, 255, 0.13, 5);
      for (let i = 0; i < 70; i++) {
        g.fillStyle = 'rgba(95,78,60,.07)';
        g.fillRect(randRange(0, S), randRange(0, S), randRange(3, 12), randRange(40, 190));
      }
    }
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const X = x * u,
          Y = y * u,
          l = lit[y * 8 + x],
          w = (a, b, c, d, arch) => {
            if (W) {
              g.fillStyle = 'rgba(70,58,48,.45)';
              g.fillRect(X + a - 7, Y + b - 3, c + 14, d + 12);
              g.fillStyle = '#f7f2e8';
              g.fillRect(X + a - 6, Y + b - 6, c + 12, d + 12);
              const q = g.createLinearGradient(0, Y + b, 0, Y + b + d);
              q.addColorStop(0, '#1d2f38');
              q.addColorStop(1, '#4d6a74');
              g.fillStyle = q;
              g.fillRect(X + a, Y + b, c, d);
              if (hash2(x * 3.1, y * 7.7 + st) < 0.5) {
                g.fillStyle = 'rgba(240,228,205,.75)';
                g.fillRect(X + a, Y + b, c * (0.2 + hash2(y, x) * 0.4), d);
              }
              g.fillStyle = '#ece5d8';
              g.fillRect(X + a + c / 2 - 2, Y + b, 4, d);
              if (d > 60) g.fillRect(X + a, Y + b + d * 0.4, c, 3);
            } else if (kind == 'r') {
              g.fillStyle = 'rgb(30,28,150)';
              g.fillRect(X + a, Y + b, c, d);
            } else if (l) {
              const q = g.createLinearGradient(0, Y + b, 0, Y + b + d);
              q.addColorStop(0, l);
              q.addColorStop(1, '#6b4a26');
              g.fillStyle = q;
              g.fillRect(X + a, Y + b, c, d);
              g.fillStyle = 'rgba(0,0,0,.65)';
              g.fillRect(X + a + c / 2 - 2, Y + b, 4, d);
              if (hash2(x, y + 9) < 0.6) g.fillRect(X + a, Y + b, c * 0.35, d);
            }
          };
        if (st == 0) {
          w(30, 26, 68, 68);
          if (W) {
            g.fillStyle = 'rgba(80,66,52,.3)';
            g.fillRect(X, Y + u - 7, u, 7);
          }
        } else if (st == 1) {
          w(38, 20, 52, 88);
          if (W) {
            const c = ['#2c7f7a', '#2f6d94', '#a84a36'][floor(x / 3) % 3];
            g.fillStyle = c;
            g.fillRect(X + 12, Y + 20, 24, 88);
            g.fillRect(X + 92, Y + 20, 24, 88);
            g.fillStyle = 'rgba(0,0,0,.22)';
            for (let k = 0; k < 11; k++) {
              g.fillRect(X + 14, Y + 24 + k * 8, 20, 3);
              g.fillRect(X + 94, Y + 24 + k * 8, 20, 3);
            }
          }
        } else if (st == 2) {
          w(4, 14, 120, 86);
          if (W) {
            g.fillStyle = 'rgba(60,52,44,.35)';
            g.fillRect(X, Y + 104, u, 5);
          }
        } else {
          w(14, 20, 100, 92);
          if (W) {
            g.fillStyle = 'rgba(60,50,42,.4)';
            g.fillRect(X, Y + u - 6, u, 6);
          }
        }
      }
  };
  const t = canvasTexture(S, S, dr('c')),
    e = canvasTexture(S, S, dr('e')),
    r = canvasTexture(S, S, dr('r'));
  r.colorSpace = THREE.NoColorSpace;
  return photoMaterial(
    new THREE.MeshStandardMaterial({
      map: t,
      bumpMap: r,
      bumpScale: 5,
      emissiveMap: e,
      emissive: '#fff',
      roughnessMap: r,
      metalnessMap: r,
      metalness: 1,
      roughness: 1,
      vertexColors: true,
    }),
    photos.pan,
    photos.panN,
    0.24,
    0.9,
    0.55,
    1.62,
    { key: 'fac', u: { uDay: roomUniform }, head: NOISE + ROOM, f: facadeShader },
  );
});
const shopLit = ['#ffd9a0', '#fff1d0', '#ffc27a'];
const SHOPN = track.city.shops || [
  'Colmado',
  'Salón Yuli',
  'Barra Lola',
  'Farmacia',
  'Banca',
  'Cafetería',
  'Repuestos',
  'Helados',
  'Panadería',
  'Ferretería',
  'Lavandería',
  'Tapicería',
];
const drawShops = (em) => (g, w, h) => {
  const cs = ['#12a596', '#e4553f', '#f2b705', '#1d4f8f', '#7a2f5c', '#2f7d46'];
  for (let i = 0; i < 12; i++) {
    const X = (i % 4) * 512,
      Y = floor(i / 4) * 256;
    g.fillStyle = em ? '#000' : '#cfc3b0';
    g.fillRect(X, Y, 512, 256);
    g.fillStyle = em
      ? color3(cs[i % 6])
          .multiplyScalar(0.5)
          .getStyle()
      : cs[i % 6];
    g.fillRect(X + 14, Y + 14, 484, 58);
    g.fillStyle = i % 6 == 2 ? '#33201a' : '#fff6ea';
    g.font = 'italic 800 50px "Barlow Condensed",Arial Narrow,sans-serif';
    g.textAlign = 'center';
    g.fillText(SHOPN[i], X + 256, Y + 61);
    for (const [a, b] of [
      [20, 170],
      [200, 110],
      [320, 172],
    ]) {
      const door = b == 110;
      g.fillStyle = em ? (i % 5 == 4 ? '#000' : shopLit[i % 3]) : '#20313a';
      if (!em) {
        g.fillStyle = '#544a40';
        g.fillRect(X + a - 5, Y + 82, b + 10, 174);
        g.fillStyle = i % 5 == 4 ? '#8b8f8c' : '#2b404a';
      }
      g.fillRect(X + a, Y + 88, b, door ? 168 : 128);
      if (i % 5 == 4) {
        if (!em) {
          g.fillStyle = 'rgba(0,0,0,.25)';
          for (let k = 0; k < 16; k++) g.fillRect(X + a, Y + 88 + k * 10, b, 3);
        }
      } else {
        for (let r = 0; r < 3; r++) {
          const yy = Y + 124 + r * 36;
          for (let x = 6; x < b - 14;) {
            const z = hash2(x + i * 31, r * 7 + a),
              ww = 6 + z * 9,
              hh = 9 + hash2(x, r + i) * 17;
            if (z > 0.16) {
              g.globalAlpha = 0.8;
              g.fillStyle = ['#8a3b24', '#c98a2e', '#3f6d63', '#d8c49a', '#574030'][((z * 37) % 5) | 0];
              g.fillRect(X + a + x, yy - hh, ww, hh);
            }
            x += ww + 2;
          }
          g.globalAlpha = 1;
          g.fillStyle = 'rgba(60,38,22,.8)';
          g.fillRect(X + a + 3, yy, b - 6, 3);
        }
      }
      g.fillStyle = em ? '#000' : '#e9e0d0';
      g.fillRect(X + a + b / 2 - 2, Y + 88, 4, door ? 168 : 128);
    }
  }
};
export const shopMat = photoMaterial(
  new THREE.MeshStandardMaterial({
    map: canvasTexture(2048, 768, drawShops(0)),
    emissiveMap: canvasTexture(2048, 768, drawShops(1)),
    emissive: '#fff',
    roughness: 0.6,
  }),
  photos.pan,
  photos.panN,
  0.3,
  0.6,
  0.4,
  1.62,
  { key: 'shop', u: { uDay: roomUniform }, head: ROOM, f: shopShader },
);
export const roofMat = photoMaterial(
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, side: 2 }),
  photos.pan,
  photos.panN,
  0.35,
  0.9,
  0.5,
  1.62,
);
/* las pistas con `zones` traen su propia ciudad: ver `la*.js` */
if (!track.zones) {
  class Geo {
    constructor() {
      this.p = [];
      this.n = [];
      this.u = [];
      this.c = [];
    }
    quad(a, b, c, d, n, u, k, k0 = k) {
      for (const [v, t, q] of [
        [a, 0, k0],
        [b, 1, k0],
        [c, 2, k],
        [a, 0, k0],
        [c, 2, k],
        [d, 3, k],
      ]) {
        this.p.push(v[0], v[1], v[2]);
        this.n.push(n[0], n[1], n[2]);
        this.u.push(u[t * 2], u[t * 2 + 1]);
        this.c.push(q.r, q.g, q.b);
      }
    }
    mesh(m, sh = true) {
      const g = new THREE.BufferGeometry();
      for (const [k, a, s] of [
        ['position', this.p, 3],
        ['normal', this.n, 3],
        ['uv', this.u, 2],
        ['color', this.c, 3],
      ])
        g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
      const o = new THREE.Mesh(g, m);
      o.castShadow = sh;
      o.receiveShadow = true;
      scene.add(o);
    }
  }
  const F = facadeMats.map(() => new Geo()),
    D = new Geo(),
    Sh = new Geo(),
    U0 = [0, 0, 0, 0, 0, 0, 0, 0],
    white = color3('#efe6d6'),
    dark = color3('#4a4f50'),
    tanks = [],
    acs = [];
  const pal = [
    '#d9b29d',
    '#dcc79a',
    '#a3bdb4',
    '#e4ddcf',
    '#bf8876',
    '#a9bac6',
    '#d8cbb4',
    '#b9a9b0',
    '#d8c0af',
    '#b3bda2',
  ];
  const bld = (x, z, w, d, h, y, a, near0) => {
    const ca = cos(a),
      sa = sin(a),
      q = (lx, ly, lz) => [x + lx * ca + lz * sa, y + ly, z - lx * sa + lz * ca],
      nn = (lx, lz) => [lx * ca + lz * sa, 0, -lx * sa + lz * ca];
    const bx = (x0, x1, y0, y1, z0, z1, k, G = D) => {
      const A = q(x0, y0, z1),
        B = q(x1, y0, z1),
        Cc = q(x1, y1, z1),
        E = q(x0, y1, z1),
        a2 = q(x0, y0, z0),
        b2 = q(x1, y0, z0),
        c2 = q(x1, y1, z0),
        e2 = q(x0, y1, z0);
      G.quad(A, B, Cc, E, nn(0, 1), U0, k);
      G.quad(b2, a2, e2, c2, nn(0, -1), U0, k);
      G.quad(B, b2, c2, Cc, nn(1, 0), U0, k);
      G.quad(a2, A, E, e2, nn(-1, 0), U0, k);
      G.quad(E, Cc, c2, e2, [0, 1, 0], U0, k);
      G.quad(a2, b2, B, A, [0, -1, 0], U0, k);
    };
    solidBox('edif', x, z, a, w / 2, d / 2, y - 3, y + h + 2);
    const tall = h > 38,
      st = tall ? (rnd() < 0.6 ? 2 : 3) : h < 13 ? 1 : rnd() < 0.45 ? 3 : rnd() < 0.5 ? 0 : 1,
      k = color3(pal[(rnd() * 10) | 0]).multiplyScalar(randRange(0.82, 1)),
      kd = k.clone().multiplyScalar(0.62),
      shop = near0 || rnd() < 0.4,
      y0 = shop ? 4 : 0,
      fl = max(1, Math.round((h - y0) / 3.4)),
      H = y0 + fl * 3.4,
      W = w / 2,
      Dd = d / 2,
      nx = max(2, Math.round(w / 3.6)),
      nz = max(2, Math.round(d / 3.6)),
      o = (rnd() * 8) | 0,
      oy = (rnd() * 8) | 0;
    for (const [ax, L, n] of [
      [0, W, nx],
      [1, Dd, nz],
    ])
      for (const s of [-1, 1]) {
        const pq = ax ? (l, y) => q(s * W, y, -s * l) : (l, y) => q(s * l, y, s * Dd),
          N1 = ax ? nn(s, 0) : nn(0, s),
          u0 = o / 8,
          u1 = (o + n) / 8,
          v0 = oy / 8,
          v1 = (oy + fl) / 8;
        F[st].quad(
          pq(-L, y0),
          pq(L, y0),
          pq(L, H),
          pq(-L, H),
          N1,
          [u0, v0, u1, v0, u1, v1, u0, v1],
          k,
          shop ? k : kd,
        );
        if (shop) {
          const m = max(1, Math.round((L * 2) / 9));
          for (let i = 0; i < m; i++) {
            const c = (rnd() * 12) | 0,
              cu = (c % 4) / 4,
              cv = 1 - (floor(c / 4) + 1) / 3,
              a = -L + (i * 2 * L) / m,
              b = a + (2 * L) / m;
            Sh.quad(
              pq(a, -0.6),
              pq(b, -0.6),
              pq(b, y0),
              pq(a, y0),
              N1,
              [cu, cv, cu + 0.25, cv, cu + 0.25, cv + 1 / 3, cu, cv + 1 / 3],
              white,
            );
            if (near0 && rnd() < 0.55) {
              const ac = [color3('#d9503d'), color3('#1f9c90'), color3('#efb12f'), color3('#f1e9da')][
                  (rnd() * 4) | 0
                ],
                e = 1.5,
                oq = (l, y, e) => {
                  const v = pq(l, y);
                  return [v[0] + N1[0] * e, v[1], v[2] + N1[2] * e];
                };
              const seg = 8;
              for (let j = 0; j < seg; j++) {
                const l0 = lerp(a + 0.4, b - 0.4, j / seg),
                  l1 = lerp(a + 0.4, b - 0.4, (j + 1) / seg),
                  kk = j % 2 ? ac : white;
                D.quad(
                  oq(l0, 2.35, e),
                  oq(l1, 2.35, e),
                  oq(l1, 2.95, 0.02),
                  oq(l0, 2.95, 0.02),
                  [N1[0] * 0.4, 0.9, N1[2] * 0.4],
                  U0,
                  kk,
                );
                D.quad(oq(l0, 2.1, e), oq(l1, 2.1, e), oq(l1, 2.35, e), oq(l0, 2.35, e), N1, U0, kk);
              }
            }
          }
        } else
          F[st].quad(
            pq(-L, -8),
            pq(L, -8),
            pq(L, 0),
            pq(-L, 0),
            N1,
            [0.001, 0.001, 0.001, 0.001, 0.001, 0.001, 0.001, 0.001],
            kd,
          );
        if ((near0 && (st == 3 || st == 0 || st == 1) && !tall) || (near0 && st == 3)) {
          const bw = (2 * L) / n;
          for (let f = 0; f < fl; f++)
            for (let i = 0; i < n; i++) {
              if (st != 3 && hash2(i * 3 + x, f * 5 + z) > 0.34) continue;
              const l = -L + (i + 0.5) * bw,
                yy = y0 + f * 3.4,
                e = st == 3 ? 1.25 : 0.75,
                hw = bw * (st == 3 ? 0.47 : 0.36);
              const B = (l0, l1, a0, a1, e0, e1, k) =>
                ax
                  ? bx(
                      ...(s > 0 ? [W + e0, W + e1] : [-W - e1, -W - e0]),
                      a0,
                      a1,
                      ...(s > 0 ? [-l1, -l0] : [l0, l1]),
                      k,
                    )
                  : bx(
                      ...(s > 0 ? [l0, l1] : [-l1, -l0]),
                      a0,
                      a1,
                      ...(s > 0 ? [Dd + e0, Dd + e1] : [-Dd - e1, -Dd - e0]),
                      k,
                    );
              B(l - hw, l + hw, yy - 0.12, yy + 0.06, 0, e, white);
              if (hash2(f, i + x) < 0.45) B(l - hw, l + hw, yy + 0.06, yy + 0.95, e - 0.08, e, k);
              else {
                B(l - hw, l + hw, yy + 0.9, yy + 0.97, e - 0.06, e, dark);
                for (let j = 0; j <= 6; j++) {
                  const t = lerp(l - hw + 0.03, l + hw - 0.03, j / 6);
                  B(t - 0.02, t + 0.02, yy + 0.06, yy + 0.9, e - 0.05, e - 0.01, dark);
                }
              }
            }
        }
        if (near0)
          for (let j = 0; j < 3; j++)
            if (rnd() < 0.6) {
              const l = randRange(-L + 1, L - 1),
                yy = y0 + 3.4 * ((rnd() * fl) | 0) + 0.55,
                p = pq(l, yy);
              acs.push(matrix4(p[0] + N1[0] * 0.25, p[1], p[2] + N1[2] * 0.25, 0, atan2(N1[0], N1[2])));
            }
      }
    bx(-W - 0.35, W + 0.35, H, H + 0.4, -Dd - 0.35, Dd + 0.35, white);
    bx(-W, W, H + 0.4, H + 0.45, -Dd, Dd, kd);
    for (const s of [-1, 1]) {
      bx(-W, W, H + 0.4, H + 1.2, s * Dd - 0.12, s * Dd + 0.12, k);
      bx(s * W - 0.12, s * W + 0.12, H + 0.4, H + 1.2, -Dd, Dd, k);
    }
    if (shop) bx(-W - 0.25, W + 0.25, 3.9, 4.15, -Dd - 0.25, Dd + 0.25, white);
    const sx = randRange(-W + 3, W - 3),
      sz = randRange(-Dd + 3, Dd - 3);
    bx(sx - 1.7, sx + 1.7, H + 0.4, H + 3, sz - 1.7, sz + 1.7, kd);
    for (let i = 0; i < ((rnd() * 3) | 0) + 1; i++) {
      const t = q(randRange(-W + 2, W - 2), H + 1.75, randRange(-Dd + 2, Dd - 2));
      tanks.push(matrix4(...t, 0, 0, 0, 0.8, 0.95, 0.8));
    }
    if (tall) {
      bx(-W * 0.55, W * 0.55, H, H + 5, -Dd * 0.55, Dd * 0.55, k);
      bx(-0.08, 0.08, H + 5, H + 13, -0.08, 0.08, dark);
    }
  };
  /* primera línea alineada a la avenida, y manzanas detrás */
  for (const s of [-1, 1])
    for (let i = urbanStart + 4; i < TRACK_N + urbanEnd - 6;) {
      const w = randRange(13, 21),
        n = Math.ceil(w / STEP) + (rnd() < 0.2 ? 5 : 1),
        d = randRange(13, 18),
        m = i + n / 2,
        o = trackAt(m * STEP, s * (ROAD_HALF + 8.8 + d / 2 + 0.5), atA);
      const q = ground(o.x, o.z);
      if (
        !track.city.keepOut(s, o.z) &&
        q.y > 2.6 &&
        q.n.r > ROAD_HALF + 8 + d / 2 - 1.5 &&
        abs(curvature[wrapIndex(m | 0)]) < 0.013 &&
        deltaS(m * STEP) ** 2 > 1600
      )
        bld(o.x, o.z, d, w, randRange(8, 20) + (rnd() < 0.18 ? randRange(14, 34) : 0), o.y, o.h, true);
      i += n;
    }
  const { x: gx, z: gz, core, tall, skip } = track.city;
  for (let x = gx[0]; x < gx[1]; x += 31)
    for (let z = gz[0]; z < gz[1]; z += 31) {
      const X = x + randRange(-4, 4),
        Z = z + randRange(-4, 4),
        q = ground(X, Z),
        w = randRange(14, 22),
        d = randRange(14, 22);
      if (q.n.r < 44 + max(w, d) / 2 || q.y < 3 || (q.out && q.n.r > 70) || skip?.(X, Z)) continue;
      const c = exp(-(((X - core[0]) / core[1]) ** 2 + ((Z - core[2]) / core[3]) ** 2));
      bld(
        X,
        Z,
        w,
        d,
        randRange(8, 18) + c * randRange(12, tall),
        q.y - 0.5,
        rnd() < 0.5 ? 0.12 : -0.1,
        false,
      );
    }
  F.forEach((f, i) => f.mesh(facadeMats[i]));
  Sh.mesh(shopMat);
  D.mesh(roofMat);
  instancedChunks(
    [
      [
        merge([
          cyl(1.5, 1.6, 2.4, 0, 0, 0, '#24506a', 0, 0, 16),
          cyl(0.45, 1.5, 0.45, 0, 1.4, 0, '#1b4152', 0, 0, 16),
          cyl(1.56, 1.56, 0.1, 0, 0.5, 0, '#1b4152', 0, 0, 16),
        ]),
        vertexColorMat,
      ],
    ],
    tanks.map((m) => ({ m })),
    700,
    false,
  );
  instancedChunks(
    [
      [
        merge([
          box(0.9, 0.62, 0.42, 0, 0, 0, '#dcdcd4'),
          cyl(0.23, 0.23, 0.03, -0.12, 0, 0.22, '#51585a', PI / 2, 0, 14),
          box(0.2, 0.5, 0.02, 0.32, 0, 0.22, '#b5b7b0'),
        ]),
        vertexColorMat,
      ],
    ],
    acs.map((m) => ({ m })),
    190,
    false,
  );
}
