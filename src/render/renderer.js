import * as THREE from 'three';
import { $, PI, color3, vec3 } from '../core/util.js';

/* ---------- Render ---------- */
{
  const C0 = THREE.ShaderChunk;
  C0.lights_fragment_begin = C0.lights_fragment_begin.replace(
    'getDirectionalLightInfo( directionalLight, directLight );',
    `getDirectionalLightInfo( directionalLight, directLight );
 {vec3 cwp=cameraPosition+(-vViewPosition)*mat3(viewMatrix);vec2 cq=cwp.xz*.0062;vec2 ci=floor(cq),cf=fract(cq);cf=cf*cf*(3.-2.*cf);
 #define CHS(p) fract(sin(dot(p,vec2(127.1,311.7)))*43758.5)
 float cn=mix(mix(CHS(ci),CHS(ci+vec2(1.,0.)),cf.x),mix(CHS(ci+vec2(0.,1.)),CHS(ci+vec2(1.,1.)),cf.x),cf.y);vec2 cq2=cq*2.7+4.;ci=floor(cq2);cf=fract(cq2);cf=cf*cf*(3.-2.*cf);cn=cn*.68+.32*mix(mix(CHS(ci),CHS(ci+vec2(1.,0.)),cf.x),mix(CHS(ci+vec2(0.,1.)),CHS(ci+vec2(1.,1.)),cf.x),cf.y);
 directLight.color*=1.-.42*smoothstep(.5,.74,cn)*smoothstep(1.6,3.,max(directionalLight.color.r,directionalLight.color.g));}`,
  );
}
export const canvas = $('c'),
  gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
gl.setPixelRatio(1);
gl.shadowMap.enabled = true;
gl.shadowMap.type = THREE.PCFSoftShadowMap;
gl.autoClear = true;
export const scene = new THREE.Scene(),
  cam = new THREE.PerspectiveCamera(62, 1, 0.3, 4200);
scene.fog = new THREE.FogExp2('#fff', 0.001);
export const sun = new THREE.DirectionalLight('#fff', 3),
  hemi = new THREE.HemisphereLight('#fff', '#fff', 1);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.05;
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 420 });
scene.add(sun, sun.target, hemi);
export const sunDir = vec3(0.8, 0.27, 0.5).normalize();
export const NOISE = `float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}`;
export const skyUniforms = {
  top: { value: color3('#000') },
  mid: { value: color3('#000') },
  hor: { value: color3('#000') },
  sc: { value: color3('#000') },
  sd: { value: sunDir },
  star: { value: 0 },
  cov: { value: 0.3 },
};
export const sky = new THREE.Mesh(
  new THREE.SphereGeometry(3500, 32, 20),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader:
      'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:
      NOISE +
      `varying vec3 d;uniform vec3 top,mid,hor,sc,sd;uniform float star,cov;
 void main(){vec3 n=normalize(d);float y=max(n.y,0.),s=max(dot(n,sd),0.);
 vec3 c=mix(hor,mid,smoothstep(0.,.16,y));c=mix(c,top,smoothstep(.08,.55,y));
 vec2 q=n.xz/(y+.16)*1.25;q+=(vec2(fbm(q*2.3),fbm(q*2.3+9.))-.5)*.5;float d1=fbm(q)*.8+fbm(q*5.1)*.2,d2=fbm(q+sd.xz*.22)*.8+.1,th=mix(.66,.1,cov);float cl=smoothstep(th,th+.24,d1+.05*(fbm(q*13.)-.5))*smoothstep(.0,.12,y);float li=clamp(.55+(d1-d2)*2.6,0.,1.);float thin=1.-cov*cl;
 vec3 cs=mix(mid,top,.35)*mix(.62,.8,cov),cb=mix(hor,vec3(dot(hor,vec3(.33))),.4)*1.12+sc*.3*pow(s,4.)*(1.-cov);c=mix(c,mix(cs,cb,li),cl*.88);
 c+=(sc*(pow(s,8.)*.16+pow(s,120.)*.5)+sc*smoothstep(.9990,.9994,s)*9.*(1.-star))*(1.-cl*.85)*(cov>.9?0.:1.);
 if(star>.5){vec2 sp=n.xz/(y+.35);float mw=exp(-pow((sp.x*.75+sp.y*.66-.12)*2.6,2.))*(.35+.9*fbm(sp*4.+3.))*(1.-.7*smoothstep(.45,.7,fbm(sp*7.+9.)));c+=vec3(.2,.26,.42)*mw*.16*(1.-cl)*smoothstep(.02,.3,y);
 for(int k=0;k<2;k++){vec2 g0=sp*(k==0?150.:330.),g=floor(g0),f=fract(g0)-.5;float h=h2(g+float(k)*31.);if(h>(k==0?.985:.968-mw*.05)){vec2 o=vec2(h2(g+3.),h2(g+7.))-.5;float d=length(f-o*.6);float b=pow(h2(g+11.),3.)*(k==0?2.4:.9)+.12;c+=mix(vec3(.75,.85,1.25),vec3(1.2,1.,.78),h2(g+17.))*b*smoothstep(.2,.02,d)*(1.-cl)*smoothstep(.02,.22,y);}}
 vec3 mx=normalize(cross(vec3(0.,1.,0.),sd)),my=cross(sd,mx);vec2 mp=vec2(dot(n,mx),dot(n,my))/.034;float md=length(mp);if(md<1.1&&dot(n,sd)>0.){float lim=sqrt(max(0.,1.-md*md));float mar=smoothstep(.42,.66,fbm(mp*2.1+5.))*.55+.22*fbm(mp*8.);c=mix(c,vec3(1.5,1.48,1.36)*(.55+.5*lim)*(1.-mar*.62),smoothstep(1.03,.97,md)*(1.-cl*.7));}}
 gl_FragColor=vec4(c,1.);}`,
  }),
);
sky.frustumCulled = false;
sky.renderOrder = -5;
scene.add(sky);
export const seaUniforms = {
  t: { value: 0 },
  col: { value: color3('#000') },
  col2: { value: color3('#000') },
  hor: skyUniforms.hor,
  mid: skyUniforms.mid,
  sc: skyUniforms.sc,
  sd: skyUniforms.sd,
  fc: { value: color3('#000') },
  fd: { value: 0 },
};
export const sea = new THREE.Mesh(
  new THREE.PlaneGeometry(9000, 9000).rotateX(-PI / 2),
  new THREE.ShaderMaterial({
    uniforms: seaUniforms,
    vertexShader:
      'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader:
      NOISE +
      `varying vec3 w;uniform float t,fd;uniform vec3 col,col2,hor,mid,sc,sd,fc;
 void main(){vec3 v=cameraPosition-w;float D=length(v);v/=D;vec2 p=w.xz*.09;float e=.35,f=1./(1.+D*.004);
 float a=ns(p+t*.35)+.5*ns(p*2.7-t*.5),bx=ns(p+vec2(e,0)+t*.35)+.5*ns((p+vec2(e,0))*2.7-t*.5),bz=ns(p+vec2(0,e)+t*.35)+.5*ns((p+vec2(0,e))*2.7-t*.5);
 vec3 n=normalize(vec3((a-bx)*.7*f,1.,(a-bz)*.7*f));float fr=pow(1.-max(dot(n,v),0.),4.);
 float shr=smoothstep(860.,500.,w.z+90.*(fbm(w.xz*.006)-.5))*step(-700.,w.x)*step(380.,w.z);float reef=smoothstep(.5,.66,fbm(w.xz*.017+4.));vec3 c0=mix(col,col2,shr*(1.-.45*reef));c0*=.86+.28*ns(p*1.7+t*.2);vec3 c=mix(c0,mix(mid,hor,.5),clamp(fr,0.,1.)*.74);vec3 h=normalize(v+sd);
 c+=sc*pow(max(dot(n,h),0.),260.)*3.;{vec2 gp=w.xz*1.6;vec3 n2=normalize(vec3((ns(gp+t*.9)-.5)*.5,1.,(ns(gp*1.3-t)-.5)*.5));c+=sc*pow(max(dot(n2,h),0.),420.)*9.*f*step(.55,ns(gp*2.1+t*2.));}c+=smoothstep(1.13,1.34,a)*(.16+.3*shr)*f*ns(w.xz*1.9);
 float g=1.-exp(-fd*fd*D*D);gl_FragColor=vec4(mix(c,fc,g),1.);}`,
  }),
);
scene.add(sea);
