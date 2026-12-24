import * as THREE from 'three';
import { game } from '../core/game.js';
import { max, min, vec3 } from '../core/util.js';
import { cam, gl } from './renderer.js';

/* postproceso propio: oclusión, rayos de sol, bloom, desenfoque y color */
export const quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)),
  quadScene = new THREE.Scene(),
  quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
quadScene.add(quadMesh);
quadMesh.frustumCulled = false;
const makeTarget = (s, d) =>
  new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: s, depthBuffer: d });
export const mainTarget = makeTarget(4, true),
  bloomA = makeTarget(0, false),
  bloomB = makeTarget(0, false),
  aoA = makeTarget(0, false),
  aoB = makeTarget(0, false),
  raysTarget = makeTarget(0, false);
mainTarget.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
const pass = (u, f) =>
  new THREE.ShaderMaterial({
    uniforms: u,
    depthTest: false,
    depthWrite: false,
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: 'varying vec2 u;' + f,
  });
export const brightPass = pass(
  { t: { value: mainTarget.texture } },
  'uniform sampler2D t;void main(){vec3 c=min(texture2D(t,u).rgb,vec3(8.));float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(1.1,2.6,l),1.);}',
);
export const blurPass = pass(
  { t: { value: null }, d: { value: new THREE.Vector2() } },
  'uniform sampler2D t;uniform vec2 d;void main(){vec3 c=texture2D(t,u).rgb*.2;float w[5];w[0]=.16;w[1]=.115;w[2]=.07;w[3]=.038;w[4]=.017;for(int i=0;i<5;i++){vec2 o=d*(float(i)*1.6+1.);c+=(texture2D(t,u+o).rgb+texture2D(t,u-o).rgb)*w[i];}gl_FragColor=vec4(c,1.);}',
);
const LINEAR_DEPTH =
  'uniform sampler2D dp;float lz(vec2 p){float d=texture2D(dp,p).r;return .3*4200./(4200.-d*4199.7);}';
export const aoPass = pass(
  {
    dp: { value: mainTarget.depthTexture },
    k: { value: new THREE.Vector2(1, 1) },
    px: { value: new THREE.Vector2() },
  },
  LINEAR_DEPTH +
    `uniform vec2 k,px;vec3 vp(vec2 p){float z=lz(p);return vec3((p*2.-1.)*k*z,-z);}
 void main(){vec3 p=vp(u);float z=-p.z;if(z>110.){gl_FragColor=vec4(1.,z,0.,1.);return;}
 vec3 a=vp(u+vec2(px.x,0.))-p,b=p-vp(u-vec2(px.x,0.)),c=vp(u+vec2(0.,px.y))-p,d=p-vp(u-vec2(0.,px.y));vec3 dx=abs(a.z)<abs(b.z)?a:b,dy=abs(c.z)<abs(d.z)?c:d;vec3 n=normalize(cross(dx,dy));
 float R=.85+z*.02,s=0.,j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))*6.283;vec2 r=min(vec2(R)/(k*z)*.5,vec2(.13));
 for(int i=0;i<11;i++){float f=(float(i)+.6)/11.,q=j+float(i)*2.4;vec3 v=vp(u+vec2(cos(q),sin(q))*r*f)-p;float l=dot(v,v);s+=max(dot(n,v)-.03-z*.006,0.)/(l+.05)*smoothstep(R*R*2.2,0.,l);}
 float o=clamp(1.-s*.3,0.,1.);gl_FragColor=vec4(mix(o,1.,smoothstep(60.,110.,z)),z,0.,1.);}`,
);
export const aoBlurPass = pass(
  { t: { value: aoA.texture }, px: { value: new THREE.Vector2() } },
  'uniform sampler2D t;uniform vec2 px;void main(){vec2 c=texture2D(t,u).rg;float s=0.,w=0.;for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){vec2 v=texture2D(t,u+vec2(x,y)*px).rg;float q=max(0.,1.-abs(v.g-c.g)/(c.g*.06+.1))+.001;s+=v.r*q;w+=q;}gl_FragColor=vec4(s/w);}',
);
export const raysPass = pass(
  {
    t: { value: mainTarget.texture },
    dp: { value: mainTarget.depthTexture },
    s: { value: new THREE.Vector2() },
  },
  'uniform sampler2D t,dp;uniform vec2 s;void main(){vec2 d=(s-u)*.75/26.,p=u;float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.23)))*43758.5);p+=d*j;vec3 c=vec3(0);float w=1.;for(int i=0;i<26;i++){float k=step(.99999,texture2D(dp,p).r);c+=min(texture2D(t,p).rgb,vec3(2.5))*k*w*smoothstep(.55,.0,distance(p,s));w*=.955;p+=d;}gl_FragColor=vec4(c/26.,1.);}',
);
export const outputPass = pass(
  {
    t: { value: mainTarget.texture },
    b: { value: bloomA.texture },
    ao: { value: aoB.texture },
    g: { value: raysTarget.texture },
    s: { value: 0 },
    e: { value: 1 },
    n: { value: 0 },
    gs: { value: 0 },
    sat: { value: 1 },
    aoK: { value: 1 },
    tm: { value: 0 },
    hit: { value: 0 },
    sr: { value: null },
    srK: { value: 0 },
    dr: { value: 0 },
    hz: { value: 0 },
    T2: { value: 0 },
    gn: { value: vec3(1, 1, 1) },
    sh: { value: vec3(0, 0, 0) },
    px: { value: new THREE.Vector2() },
    dp: { value: mainTarget.depthTexture },
  },
  `uniform sampler2D t,b,ao,g,sr,dp;uniform float s,e,n,gs,sat,aoK,tm,hit,srK,dr,hz,T2;uniform vec3 gn,sh;uniform vec2 px;float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
 vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
 void main(){vec2 k=u-vec2(.5,.46);float r=smoothstep(.14,.8,length(k));vec3 c=vec3(0);float j=fract(sin(dot(u,vec2(12.9,78.2)))*43758.5);vec2 U=u;
 if(dr>0.)for(int L=0;L<2;L++){float z=L==0?1.:1.9;vec2 g0=u*vec2(17.,9.5)*z;g0.x+=float(L)*.37;float cx=floor(g0.x);float sp=(.12+.5*hs(vec2(cx,3.+float(L))))*(L==0?1.:.25);g0.y+=T2*sp+hs(vec2(cx,7.))*9.;vec2 c0=floor(g0),f0=fract(g0)-.5;float h=hs(c0+.5);if(h>.72){vec2 o=(vec2(hs(c0+1.7),hs(c0+4.1))-.5)*.5;vec2 d=f0-o;d.y*=.8;float R=.1+.12*hs(c0+9.);float m=smoothstep(R,R*.35,length(d));U-=d*m*dr*.075/z;}}
 if(hz>0.){float dd=texture2D(dp,u).r;U+=vec2(sin(u.y*620.+T2*9.),cos(u.x*310.+T2*7.))*hz*smoothstep(.9962,.9992,dd)*smoothstep(.66,.5,u.y)*smoothstep(.36,.45,u.y);}
 for(int i=0;i<8;i++){vec2 q=U-k*s*r*(float(i)+j)/8.;c+=min(texture2D(t,q).rgb,vec3(12.))*mix(1.,texture2D(ao,q).r,aoK);}c/=8.;if(aoK>.5&&s<.04){vec3 q=min(texture2D(t,U+vec2(px.x,0.)).rgb,vec3(4.))+min(texture2D(t,U-vec2(px.x,0.)).rgb,vec3(4.))+min(texture2D(t,U+vec2(0.,px.y)).rgb,vec3(4.))+min(texture2D(t,U-vec2(0.,px.y)).rgb,vec3(4.));vec3 m0=min(texture2D(t,U).rgb,vec3(4.));c+=clamp(m0-q*.25,-.12,.12)*.55;}
 c+=texture2D(sr,U).rgb*srK;c+=texture2D(b,u).rgb*.42;c+=texture2D(g,u).rgb*gs;c+=vec3(.0,.08,.09)*n*r;c*=e*(1.-.5*dot(k,k));
 c=aces(c*gn);c+=sh*(1.-c)*(1.-c);float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,sat);c=mix(c,vec3(l)*vec3(1.1,.95,.95),hit*.35);c=mix(c,c*c*(3.-2.*c),.22);
 c=mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));c+=(fract(sin(dot(u+fract(tm),vec2(91.7,47.3)))*24634.6)-.5)*.018;gl_FragColor=vec4(c,1.);}`,
);
/* reflejos en pantalla sobre la calle mojada: el asfalto escribe cuánta agua tiene en el canal alfa */
export const ssrA = makeTarget(0, false),
  ssrB = makeTarget(0, false),
  ssrPass = pass(
    {
      t: { value: mainTarget.texture },
      dp: { value: mainTarget.depthTexture },
      k: { value: new THREE.Vector2(1, 1) },
      up: { value: vec3(0, 1, 0) },
      tm: { value: 0 },
    },
    LINEAR_DEPTH +
      `uniform sampler2D t;uniform vec2 k;uniform vec3 up;uniform float tm;vec3 vp(vec2 p){float z=lz(p);return vec3((p*2.-1.)*k*z,-z);}
 void main(){float w=1.-texture2D(t,u).a;if(w<.04){gl_FragColor=vec4(0.);return;}vec3 p=vp(u);float z=-p.z;if(z>140.){gl_FragColor=vec4(0.);return;}vec3 v=normalize(p);float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));
 vec3 n=normalize(up+vec3(j-.5,0.,fract(j*7.3)-.5)*.018);vec3 r=reflect(v,n);float st=.18+z*.012;vec3 q=p+r*st*j;vec4 o=vec4(0.);
 for(int i=0;i<30;i++){q+=r*st;st*=1.17;if(q.z>-.3)break;vec2 c=q.xy/(-q.z)/k*.5+.5;if(c.x<0.||c.x>1.||c.y<0.||c.y>1.)break;float d=-q.z-lz(c);if(d>0.&&d<st*1.5+.35){vec3 a=q-r*st/1.17,b=q;for(int m=0;m<4;m++){vec3 h=(a+b)*.5;vec2 e=h.xy/(-h.z)/k*.5+.5;if(-h.z-lz(e)>0.)b=h;else a=h;}c=b.xy/(-b.z)/k*.5+.5;float e=smoothstep(0.,.12,c.x)*smoothstep(1.,.88,c.x)*smoothstep(1.,.86,c.y);o=vec4(min(texture2D(t,c).rgb,vec3(6.)),1.)*e;break;}}
 float f=mix(.1,1.,pow(1.-max(dot(-v,n),0.),2.6));gl_FragColor=o*w*f*smoothstep(140.,80.,z);}`,
  );
export const ssrBlurPass = pass(
  { t: { value: ssrA.texture }, px: { value: new THREE.Vector2() } },
  'uniform sampler2D t;uniform vec2 px;void main(){vec4 s=vec4(0.);float w=0.;for(int y=-4;y<=4;y++)for(int x=-1;x<=1;x++){float q=exp(-float(y*y)*.09-float(x*x)*.8);s+=texture2D(t,u+vec2(float(x),float(y)*1.6)*px)*q;w+=q;}gl_FragColor=s/w;}',
);
game.pixelRatio = min(devicePixelRatio || 1, 1.6);
export let W = 1;
export let H = 1;
game.highQuality = true;
export const sunScreen = vec3(0, 0, 0);
export function size() {
  W = innerWidth || 2;
  H = innerHeight || 2;
  const w = max(2, (W * game.pixelRatio) | 0),
    h = max(2, (H * game.pixelRatio) | 0),
    z = (r, k) => r.setSize(max(1, (w / k) | 0), max(1, (h / k) | 0));
  gl.setSize(w, h, false);
  mainTarget.setSize(w, h);
  z(bloomA, 4);
  z(bloomB, 4);
  z(aoA, 2);
  z(aoB, 2);
  z(raysTarget, 4);
  z(ssrA, 2);
  z(ssrB, 2);
  ssrBlurPass.uniforms.px.value.set(2 / w, 2 / h);
  aoPass.uniforms.px.value.set(2 / w, 2 / h);
  outputPass.uniforms.px.value.set(1 / w, 1 / h);
  aoBlurPass.uniforms.px.value.set(2 / w, 2 / h);
  cam.aspect = W / H;
  cam.updateProjectionMatrix();
}
addEventListener('resize', size);
