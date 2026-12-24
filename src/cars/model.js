import * as THREE from 'three';
import {
  PI,
  abs,
  clamp,
  color3,
  cos,
  exp,
  floor,
  hypot,
  lerp,
  max,
  min,
  sign,
  sin,
  smooth,
  sqrt,
  vec3,
} from '../core/util.js';
import { NOISE, scene } from '../render/renderer.js';
import { hash2 } from '../world/track.js';
import { canvasTexture } from '../world/textures.js';
import { matrix4 } from '../world/geometry.js';
import { limb } from '../world/vegetation.js';

/* ---------- Carros ---------- */
/* Cada carrocería es una malla de paneles; vidrios, juntas, focos y parrilla se dibujan en el shader, nítidos a cualquier distancia */
export const monotoneCurve = (p) => {
  const n = p.length,
    m = p.map((_, i) => {
      const a = p[max(0, i - 1)],
        b = p[min(n - 1, i + 1)];
      return (b[1] - a[1]) / (b[0] - a[0]);
    });
  return (x) => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n - 1][0]) return p[n - 1][1];
    let i = 0;
    while (p[i + 1][0] < x) i++;
    const h = p[i + 1][0] - p[i][0],
      t = (x - p[i][0]) / h,
      t2 = t * t,
      t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * p[i][1] +
      (t3 - 2 * t2 + t) * h * m[i] +
      (3 * t2 - 2 * t3) * p[i + 1][1] +
      (t3 - t2) * h * m[i + 1]
    );
  };
};
export const CAR_SHAPES = {
  coupe: {
    zf: 2.2,
    zr: -2.18,
    ax: 1.34,
    rr: 0.345,
    sill: 0.17,
    bow: 0.36,
    deck: [
      [-2.18, 0.93],
      [-1.75, 0.985],
      [-1.1, 0.99],
      [0, 0.95],
      [0.95, 0.93],
      [1.6, 0.83],
      [2.2, 0.63],
    ],
    sh: [
      [-2.18, 0.86],
      [-1.35, 0.94],
      [-0.4, 0.86],
      [0.6, 0.835],
      [1.34, 0.83],
      [1.8, 0.73],
      [2.2, 0.57],
    ],
    w: [
      [-2.18, 0.86],
      [-1.35, 0.975],
      [-0.3, 0.915],
      [0.5, 0.905],
      [1.34, 0.96],
      [2.2, 0.83],
    ],
    g: { zf: 1.0, zb: -1.68, rf: 0.12, rr: -0.78, yr: 1.29, yb: 1.24, wb: 0.79, wr: 0.55 },
    door: [0.72, -0.52],
    nose: 0.09,
    hl: [0.6, 0.6, 0.2, 0.05, -0.3],
    tl: [0.55, 0.76, 0.27, 0.045],
    gr: [0.36, 0.52, 0.095, 0],
    sp: 'duck',
  },
  wedge: {
    zf: 2.32,
    zr: -2.2,
    ax: 1.4,
    rr: 0.335,
    sill: 0.14,
    bow: 0.5,
    deck: [
      [-2.2, 0.88],
      [-1.6, 0.96],
      [-0.9, 0.97],
      [0, 0.86],
      [1.1, 0.79],
      [1.7, 0.69],
      [2.32, 0.45],
    ],
    sh: [
      [-2.2, 0.84],
      [-1.4, 0.95],
      [-0.5, 0.84],
      [0.5, 0.77],
      [1.4, 0.8],
      [1.85, 0.67],
      [2.32, 0.41],
    ],
    w: [
      [-2.2, 0.93],
      [-1.4, 1.02],
      [-0.35, 0.93],
      [0.5, 0.92],
      [1.4, 1.0],
      [2.32, 0.84],
    ],
    g: { zf: 1.28, zb: -1.75, rf: 0.22, rr: -0.5, yr: 1.13, yb: 1.1, wb: 0.78, wr: 0.48 },
    door: [0.85, -0.42],
    nose: 0.05,
    hl: [0.66, 0.42, 0.19, 0.028, -0.38],
    tl: [0.5, 0.74, 0.4, 0.022],
    gr: [0.25, 0.5, 0.07, 1],
    sp: 'wing',
    vent: 1,
  },
  muscle: {
    zf: 2.32,
    zr: -2.3,
    ax: 1.42,
    rr: 0.36,
    sill: 0.2,
    bow: 0.17,
    deck: [
      [-2.3, 0.98],
      [-1.7, 1.04],
      [-1, 1.03],
      [0, 1.01],
      [0.75, 1.02],
      [1.6, 0.98],
      [2.32, 0.88],
    ],
    sh: [
      [-2.3, 0.93],
      [-1.42, 1.0],
      [-0.6, 0.93],
      [0.4, 0.92],
      [1.42, 0.94],
      [2.32, 0.83],
    ],
    w: [
      [-2.3, 0.9],
      [-1.42, 0.985],
      [-0.3, 0.93],
      [0.6, 0.93],
      [1.42, 0.965],
      [2.32, 0.89],
    ],
    g: { zf: 0.62, zb: -1.75, rf: -0.05, rr: -0.8, yr: 1.37, yb: 1.33, wb: 0.8, wr: 0.6 },
    door: [0.5, -0.66],
    nose: 0.04,
    hl: [0.66, 0.68, 0.1, 0.1, 0],
    tl: [0.58, 0.8, 0.24, 0.055],
    gr: [0.68, 0.5, 0.11, 2],
    sp: 'lip',
    scoop: 1,
    stripe: 1,
  },
  sedan: {
    zf: 2.2,
    zr: -2.22,
    ax: 1.33,
    rr: 0.33,
    sill: 0.22,
    bow: 0.26,
    deck: [
      [-2.22, 0.98],
      [-1.7, 1.04],
      [-1.1, 1.04],
      [0, 1],
      [1.1, 0.98],
      [1.7, 0.9],
      [2.2, 0.74],
    ],
    sh: [
      [-2.22, 0.92],
      [-1.3, 0.98],
      [0, 0.94],
      [1.33, 0.88],
      [1.8, 0.8],
      [2.2, 0.68],
    ],
    w: [
      [-2.22, 0.84],
      [-1.33, 0.92],
      [0, 0.9],
      [1.33, 0.915],
      [2.2, 0.8],
    ],
    g: { zf: 1.15, zb: -1.62, rf: 0.38, rr: -0.86, yr: 1.43, yb: 1.41, wb: 0.79, wr: 0.6 },
    door: [0.86, -0.12],
    four: -1,
    nose: 0.06,
    hl: [0.6, 0.7, 0.19, 0.065, -0.18],
    tl: [0.62, 0.83, 0.17, 0.07],
    gr: [0.62, 0.3, 0.07, 3],
  },
  suv: {
    zf: 2.25,
    zr: -2.2,
    ax: 1.38,
    rr: 0.39,
    sill: 0.32,
    bow: 0.2,
    deck: [
      [-2.2, 1.1],
      [-1, 1.14],
      [0, 1.13],
      [1.1, 1.13],
      [1.7, 1.09],
      [2.25, 0.98],
    ],
    sh: [
      [-2.2, 1.04],
      [-1.3, 1.08],
      [0, 1.05],
      [1.38, 1.04],
      [2.25, 0.92],
    ],
    w: [
      [-2.2, 0.88],
      [-1.38, 0.96],
      [0, 0.93],
      [1.38, 0.955],
      [2.25, 0.86],
    ],
    g: { zf: 1.1, zb: -2.12, rf: 0.5, rr: -1.86, yr: 1.73, yb: 1.72, wb: 0.82, wr: 0.68 },
    door: [0.9, -0.1],
    four: -1,
    nose: 0.03,
    hl: [0.64, 0.88, 0.17, 0.05, -0.1],
    tl: [0.72, 1.0, 0.08, 0.14],
    gr: [0.8, 0.4, 0.1, 3],
    rail: 1,
  },
  van: {
    zf: 2.3,
    zr: -2.4,
    ax: 1.5,
    rr: 0.34,
    sill: 0.28,
    bow: 0.2,
    deck: [
      [-2.4, 1.1],
      [0, 1.12],
      [1.6, 1.12],
      [2.3, 0.98],
    ],
    sh: [
      [-2.4, 1.06],
      [0, 1.07],
      [1.5, 1.05],
      [2.3, 0.92],
    ],
    w: [
      [-2.4, 0.88],
      [-1.5, 0.93],
      [1.5, 0.93],
      [2.3, 0.84],
    ],
    g: { zf: 1.95, zb: -2.34, rf: 1.2, rr: -2.2, yr: 1.98, yb: 1.96, wb: 0.86, wr: 0.75 },
    door: [1.35, 0.5],
    four: -1,
    nose: 0.03,
    hl: [0.64, 0.82, 0.15, 0.08, -0.05],
    tl: [0.76, 1.0, 0.06, 0.17],
    gr: [0.74, 0.42, 0.08, 3],
    band: 1,
  },
};
const CAR_VERT = `varying vec3 vP,vO;varying float vI,vDn;varying vec4 vQ;`,
  CAR_FRAG =
    CAR_VERT +
    NOISE +
    `uniform float uGl,uPi;uniform vec3 uGH;uniform sampler2D uPl;
uniform float uFin,uVin;uniform vec3 uRim;uniform float uDmg;uniform float uB,uNight,uStripe,uCop,uBand,uVent,uFour;uniform vec4 uHL,uTL,uGR,uDoor;uniform float uTilt;uniform vec3 uAcc;
float rb(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float fl(float d){return 1.-smoothstep(-.5,.5,d/max(fwidth(d),1e-5));}
float ln(float d,float w){float a=max(fwidth(d),1e-5);return (1.-smoothstep(w-a*.5,w+a*.5+1e-5,abs(d)))*min(1.,w*2./a);}
float inr(float v,float a,float b){return step(a,v)*step(v,b);}
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}`;
const CAR_PAINT_GLSL = `
vec3 P=vP,col=diffuseColor.rgb,em=vec3(0.);float X=abs(P.x),rg=.34,mt=.3,cc=1.,sm=0.;int id=int(vI+.5);
if(uVin>.5){float vm=0.;if(uVin<1.5)vm=(id==3||id==7||id==0)?fl(abs(X-.2)-.1):0.;else if(uVin<2.5)vm=id==2?max(fl(abs(P.y-.56-.03*P.z)-.035-.02*smoothstep(-2.,2.,P.z)),fl(abs(P.y-.47-.03*P.z)-.009)):0.;else if(uVin<3.5)vm=(id<=5||id==7||id==11||id==1)?fl(-P.x+.0):0.;else if(id==2||id==4||id==5){float wv=P.y-(.5+.07*sin(P.z*2.3+.6)+.035*sin(P.z*5.1));vm=max(fl(wv),fl(abs(wv-.045)-.008));}col=mix(col,uAcc,vm);}
vec3 paint=col;vec3 vo=normalize(vO);vec2 par=vo.xy/max(.35,abs(vo.z));if(P.x<0.)par.x=-par.x;
if(id==6){col=vec3(.012,.013,.015);rg=.7;mt=0.;cc=0.;}
else if(id==9){col=vec3(.62,.64,.66);rg=.24;mt=1.;cc=0.;}
else if(id==10){col=vec3(.02);rg=.86;mt=0.;cc=0.;float rr=length(P.yz),an=atan(P.z,P.y);float tr=smoothstep(.28,.3,rr)*step(abs(P.x),.13);float gv=ln(abs(P.x)-.035,.007)+ln(abs(P.x)-.09,.006)+step(.8,fract(an*11.+abs(P.x)*9.))*step(.045,abs(P.x))*.8;col*=1.-.75*tr*min(1.,gv);col+=(1.-tr)*(.012*step(.5,fract(rr*46.))+.02*ln(rr-.285,.003));}
else if(id==12){col=vec3(.09,.1,.11);rg=.35;mt=.9;cc=0.;}
else if(id==13){col=uAcc;rg=.4;}
else if(id==19){float ch=step(.5,fract(P.z*2.6))*step(X,.5);col=mix(vec3(.13,.135,.14),vec3(.22,.215,.2),ch*.6+.4*fbm(P.xz*5.));col*=1.-.55*ln(fract(P.z*1.3)-.5,.02)*step(X,.6)-.5*ln(X-.5,.012);col=mix(col,vec3(.16,.08,.04),smoothstep(.55,.8,fbm(P.xz*3.+9.))*.5);rg=.7;mt=.35;cc=0.;}
else if(id==21){col=vec3(.3,.31,.32)*(.75+.5*fbm(P.xz*9.+P.y*4.));col=mix(col,vec3(.3,.15,.07),smoothstep(.55,.75,fbm(P.xz*6.+2.))*.55);rg=.55;mt=.55;cc=0.;}
else if(id==20){col=uRim;rg=.27;mt=.9;cc=.5;}
else if(id==15){col=mix(vec3(.05,.052,.058),vec3(.085,.08,.078),step(.5,fract(P.y*13.+P.z*5.)));rg=.92;mt=0.;cc=0.;}
else if(id==16){col=uAcc*.9+.02;rg=.3;mt=0.;}
else if(id==17){col=vec3(.34,.19,.12);rg=.7;mt=0.;cc=0.;}
else if(id==18){col=vec3(.02,.05,.07);rg=.04;mt=.6;}
else if(id==14){col=vec3(.004);rg=1.;mt=0.;cc=0.;}
else if(id==1||id==11){float d=rb(vQ.xy,vQ.zw,.06),g=fl(d),s=fl(d+.022);if(uGl>.5&&d<-.024&&!(id==11&&uFour<.5&&abs(P.z-uDoor.y)<.035))discard;
 col=mix(col,vec3(.01),g);rg=mix(rg,.5,g);cc=mix(cc,.0,g);mt*=1.-g;
 if(id==11&&uFour<.5)s*=1.-ln(P.z-uDoor.y,.035);
 col=mix(col,vec3(.2,.225,.235)+.08*smoothstep(-.3,.3,vQ.y),s);rg=mix(rg,.03,s);cc=mix(cc,1.,s);mt=mix(mt,1.,s);}
else if(id==2){float dz=P.z-uDoor.x-(P.y-.5)*.16,ez=P.z-uDoor.y+(P.y-.6)*.1;float iny=inr(P.y,.27,1.2);
 sm=max(ln(dz,.005)*iny,ln(ez,.005)*iny);sm=max(sm,ln(P.y-.27,.005)*step(dz,0.)*step(0.,ez));
 if(uFour<0.){float bz=P.z+1.02+(P.y-.6)*-.25;sm=max(sm,ln(bz,.005)*iny);sm=max(sm,ln(P.y-.27,.005)*step(0.,bz)*step(ez,0.));}
 float hy=uDoor.z-.13;float hd=fl(rb(vec2(P.z-uDoor.y-.17,P.y-hy),vec2(.085,.016),.015));col=mix(col,vec3(.02),hd*.8);
 sm=max(sm,ln(length(vec2(P.z+uDoor.w+.12,P.y-uDoor.z+.1))-.075,.004)*step(P.x,0.));
 if(uCop>.5){float b=inr(P.y,.42,.72);col=mix(col,vec3(.9,.92,.9),b);col=mix(col,vec3(1.,.42,.05),ln(P.y-.4,.02));float k=step(.5,fract((P.z+P.y)*3.2));col=mix(col,vec3(.02,.2,.24),b*k*inr(P.y,.5,.64)*step(1.,abs(P.z)));}
 if(uBand>.5){col=mix(col,uAcc,inr(P.y,.62,.8));col=mix(col,vec3(.93),ln(P.y-.84,.014));}
 if(uVent>.5){vec2 q=vec2(P.z+.68,P.y-.6);q.x+=q.y*.55;float v=fl(rb(q,vec2(.17,.15),.05));col=mix(col,vec3(.008),v);cc*=1.-v;rg=mix(rg,.8,v);mt*=1.-v;}
 float lo=1.-smoothstep(.225,.235,P.y-(uFour<0.?.04:0.));col=mix(col,vec3(.015),lo);rg=mix(rg,.7,lo);cc*=1.-lo;mt*=1.-lo;}
else if(id==3){if(uGl>.5){float cx=X/uGH.z,cu=1.-cx*cx;if(X<uGH.z-.015&&P.z<uGH.x+.26*cu-.03&&P.z>uGH.y-.14*cu+.03)discard;}float f=P.z-(uDoor.x+.42);float ex=mix(.72,.56,clamp(f/1.2,0.,1.));if(P.z>0.)sm=ln(X-ex,.005)*step(uDoor.x+.1,P.z);else sm=ln(X-.66,.005);
 if(uVent>.5&&P.z<-.9){float v=fl(rb(vec2(X,P.z+1.72),vec2(.42,.2),.05))*step(.45,fract(P.z*14.));col=mix(col,vec3(.01),v);cc*=1.-v;}
 if(uVent>.5&&P.z>1.){float v=fl(rb(vec2(X-.36-(P.z-1.6)*.2,P.z-1.62),vec2(.13,.09),.04));col=mix(col,vec3(.008),v);cc*=1.-v;}}
else if(id==4){vec2 q=vec2(X-uHL.x,P.y-uHL.y),q0=q;float t=uTilt;q=mat2(cos(t),sin(t),-sin(t),cos(t))*q;
 vec2 gp=P.xy+vec2(P.x<0.?-par.x:par.x,par.y)*0.;float g=fl(rb(vec2(P.x,P.y-uGR.x),uGR.yz,uGR.w==1.?.03:.05));vec3 gc=vec3(.012);float gl2=uGR.w==2.?step(.55,fract(P.y*26.)):uGR.w==3.?step(.6,fract(P.y*30.)):step(.35,abs(fract((P.x+P.y)*17.)-.5)+abs(fract((P.x-P.y)*17.)-.5)-.1);gc+=gl2*(uGR.w>=2.?.35:.05);
 col=mix(col,gc,g);cc*=1.-g;rg=mix(rg,.4,g);mt=mix(mt,.6,g*gl2);
 float lo=fl(rb(vec2(P.x,P.y-.24),vec2(.56,uGR.w==1.?.0:.045),.03));if(uGR.w>=2.){col=mix(col,vec3(.012),lo);cc*=1.-lo;rg=mix(rg,.7,lo);}
 float si=fl(rb(vec2(X-.7+(P.y-.33)*.25,P.y-.33),vec2(.075,.07),.03));if(uGR.w<2.){col=mix(col,vec3(.01),si);cc*=1.-si;}
 float d=rb(q,uHL.zw,uGR.w==2.?.1:.03),h=fl(d-.012),l=fl(d);{vec2 qq=q;q+=par*-.045;float rib=.5+.5*sin(q.x*170.);col=mix(col,vec3(.012),h);col=mix(col,mix(vec3(.34,.36,.38),vec3(.75),rib)*smoothstep(-.0,-.03,d),l);rg=mix(rg,.16,h);mt=mix(mt,1.,l);cc=mix(cc,1.,h);}
 float bulb=uGR.w==2.?fl(length(q)-.062):fl(abs(q.y-uHL.w*.35)-uHL.w*.28)*l+fl(length(vec2(abs(q.x)-uHL.z*.42,q.y+uHL.w*.35))-uHL.w*.42);
 float rf=uGR.w==2.?ln(length(q)-.082,.008):0.;em+=vec3(1.,.95,.84)*(bulb*(uNight>.5?9.:uNight<0.?0.:3.2)+rf*.8)+vec3(1.,.95,.9)*l*.07;
 if(uGR.w>=2.){vec2 pq=vec2(P.x,P.y-.42);float pl=fl(rb(pq,vec2(.18,.065),.012));vec2 pu=vec2(pq.x/.36+.5,pq.y/.13+.5);col=mix(col,texture2D(uPl,vec2((mod(uPi,4.)+clamp(pu.x,0.,1.))/4.,(floor(uPi/4.)+clamp(pu.y,0.,1.))/4.)).rgb,pl);cc*=1.-pl;mt*=1.-pl;}
 sm=ln(P.y-(uHL.y-.12-uHL.w)-X*.05,.004)*step(uGR.y,X)*step(uGR.w,2.5);}
else if(id==5){vec2 q=vec2(X-uTL.x,P.y-uTL.y);float d=rb(q,uTL.zw,min(uTL.z,uTL.w)*.6),h=fl(d-.014),l=fl(d);
 float bar=uGR.w<2.?fl(rb(vec2(P.x,P.y-uTL.y),vec2(uTL.x,.011),.01)):0.;{vec2 qq=q+par*-.03;float rb0=.6+.4*step(.5,fract(qq.x*42.))*step(.35,fract(qq.y*42.));col=mix(col,vec3(.22,.008,.006)*rb0,max(h,bar));rg=mix(rg,.08,h);cc=mix(cc,1.,h);mt=mix(mt,.3,h);}
 float seg=uGR.w==2.?step(.16,fract((X-uTL.x+uTL.z)/uTL.z*1.5)):smoothstep(.0,-uTL.w*.45,d)*.45+ln(d+uTL.w*.3,uTL.w*.22);
 em+=vec3(1.,.035,.015)*(l*seg+bar*.8)*max(0.,uNight*1.6+.9+uB*7.);
 float rv=fl(rb(q-vec2(-uTL.z*.0,-uTL.w-.05),vec2(uTL.z*.4,.014),.01));em+=vec3(.08)*rv;
 float df=1.-smoothstep(.36,.37,P.y+(X>.62?-.06:0.));col=mix(col,vec3(.014),df);cc*=1.-df;rg=mix(rg,.75,df);mt*=1.-df;
 vec2 pq=vec2(P.x,P.y-.5);float pl=fl(rb(pq,vec2(.18,.065),.015));vec2 pu=vec2(-pq.x/.36+.5,pq.y/.13+.5);col=mix(col,texture2D(uPl,vec2((mod(uPi,4.)+clamp(pu.x,0.,1.))/4.,(floor(uPi/4.)+clamp(pu.y,0.,1.))/4.)).rgb,pl);rg=mix(rg,.5,pl);col=mix(col,vec3(.03),ln(rb(pq,vec2(.18,.065),.015),.004));cc*=1.-pl;mt*=1.-pl;
 sm=max(ln(P.y-.42,.004)*step(.2,X),ln(X-.68,.004)*step(.42,P.y));sm*=1.-h;}
if(uStripe>.5&&(id==3||id==7||id==0)){float s=fl(abs(X-.2)-.1);col=mix(col,uAcc,s);}
if(uCop>.5&&(id==3||id==7)){col=mix(col,vec3(.9,.92,.9),fl(X-.34)*float(id==7));}
if(id<=3||id==4||id==5||id==7){vec2 q=vec2(P.z*3.+P.x*2.,P.y*9.);float w=h21(floor(vec2(P.z*22.+P.y*9.,P.y*70.+P.z*4.)));float zone=smoothstep(1.-uDmg*.85,1.1-uDmg*.7,.5+.28*sin(q.x*1.7+1.)+.24*sin(q.y*1.3+q.x))*smoothstep(1.05,.5,P.y);float sc=zone*smoothstep(.62,.8,ns(vec2(P.z*7.+P.y*5.,P.y*95.+P.z*6.)))*.9+zone*smoothstep(.66,.75,fbm(vec2(P.z*6.,P.y*14.)))*.7;if(id!=1){col=mix(col,vec3(.2,.19,.18),sc*.8);cc*=1.-zone*.8;rg=mix(rg,.75,zone*.7);col*=1.-zone*.25;}}
if((id<=5||id==7)&&cc>.5&&uFin>.5){float vf=1.-abs(dot(normalize(vNormal),normalize(vViewPosition)));if(uFin<1.5){float fz=clamp(1.3-length(fwidth(P))*160.,0.,1.);col*=1.+(h21(floor(P.xz*170.)+floor(P.y*170.))-.4)*.9*fz;mt=.72;rg=.31;}else if(uFin<2.5){col=mix(col,col.brg*1.15+.05,pow(vf,1.4)*.8);mt=.5;rg=.28;}else if(uFin<3.5){rg=.6;cc=0.;mt=.12;}else{col=mix(col,vec3(.9),.3);mt=1.;rg=.06;}}
if(id==0||id==2||id==3||id==7){float fk=h21(floor(P.xz*300.)+floor(P.y*300.)),fa=clamp(1.2-length(fwidth(P))*300.,0.,1.);col*=1.+(.07*fk-.035)*fa;}
if((id<=5||id==7)&&!gl_FrontFacing){col=vec3(.02);cc=0.;mt=0.;rg=.9;em*=0.;}
if(id<=5||id==7){float wh=exp(-pow((abs(P.z)-uDoor.w-.42)/.34,2.))*.6;float gm=smoothstep(.75+wh*.3,.16,P.y)*smoothstep(.25,.8,fbm(vec2(P.z*4.+P.x*2.,P.y*7.)+3.)+wh*.35);float du=smoothstep(.5,.85,fbm(P.xz*3.+P.y*2.))*.1;gm=clamp(gm*.62+du,0.,.8);col=mix(col,vec3(.2,.155,.11),gm);cc*=1.-gm;rg=mix(rg,.85,gm);mt*=1.-gm;}
col*=1.-.9*sm;cc*=1.-sm;rg=mix(rg,.9,sm);
col*=id==19||id==9||id==12||id==21?1.:mix(.55,1.,smoothstep(.1,.6,P.y));
diffuseColor.rgb=col;`;
const plateT = canvasTexture(
  1024,
  384,
  (g, w, h) => {
    for (let i = 0; i < 16; i++) {
      const x = (i % 4) * 256,
        y = floor(i / 4) * 96;
      g.fillStyle = '#eef0ea';
      g.fillRect(x, y, 256, 96);
      g.fillStyle = '#1c5f8c';
      g.fillRect(x, y, 256, 22);
      g.fillStyle = '#fff';
      g.font = '600 17px "Barlow Condensed",Arial Narrow,sans-serif';
      g.textAlign = 'center';
      g.fillText('ISLA SALITRE', x + 128, y + 17);
      g.fillStyle = '#14202a';
      g.font = '700 66px "Barlow Condensed",Arial Narrow,sans-serif';
      g.fillText('ABCGHKLMNPRSTVXZ'[i] + (100000 + ((hash2(i, 77) * 899999) | 0)), x + 128, y + 83);
    }
  },
  false,
);
export const nightUniform = { value: 0 },
  accs = {
    coupe: '#f6f1e4',
    wedge: '#15181b',
    muscle: '#f6f1e4',
    van: '#e4553f',
    sedan: '#222',
    suv: '#222',
  };
let plN = 0;
const DENT_VERT = `uniform vec4 uD[6];`,
  DENT_VERT_MAIN = `vec3 dp=vec3(0.);vDn=0.;if(aI<8.5||abs(aI-11.)<.5||abs(aI-1.)<.5)for(int i=0;i<6;i++){if(uD[i].w<=0.)continue;float f=uD[i].w*pow(max(0.,1.-distance(position*vec3(1.,1.15,1.),uD[i].xyz*vec3(1.,1.15,1.))/1.05),1.35);float cr=.72+.4*sin(position.x*19.+position.y*31.+uD[i].z*7.)*sin(position.z*23.+position.y*13.);dp+=normalize(vec3(0.,.5,uD[i].z*.42)-uD[i].xyz)*f*cr;vDn+=f;}transformed+=dp;`;
export function carPaint(k, color, cop, o = {}) {
  const s = CAR_SHAPES[k] || CAR_SHAPES.sedan,
    m = new THREE.MeshPhysicalMaterial({
      color,
      metalness: 0.3,
      roughness: 0.35,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      side: 2,
      envMapIntensity: 1.15,
    });
  const U = (m.U = {
    uFin: { value: o.fin || 0 },
    uVin: { value: o.vin || 0 },
    uRim: { value: color3(o.rc || '#9ea3a8') },
    uDmg: { value: 0 },
    uD: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uGl: { value: o.solid ? 0 : 1 },
    uGH: { value: vec3(s.g.zf, s.g.zb, s.g.wb) },
    uPi: { value: plN++ % 16 },
    uPl: { value: plateT },
    uB: { value: 0 },
    uNight: nightUniform,
    uStripe: { value: s.stripe || o.stripe ? 1 : 0 },
    uCop: { value: cop ? 1 : 0 },
    uBand: { value: s.band ? 1 : 0 },
    uVent: { value: s.vent ? 1 : 0 },
    uFour: { value: s.four || 0 },
    uHL: { value: new THREE.Vector4(...s.hl) },
    uTilt: { value: s.hl[4] },
    uTL: { value: new THREE.Vector4(...s.tl) },
    uGR: { value: new THREE.Vector4(...s.gr) },
    uDoor: { value: new THREE.Vector4(s.door[0], s.door[1], monotoneCurve(s.sh)(s.door[1]), s.ax) },
    uAcc: { value: color3(o.acc || accs[k] || '#fff') },
  });
  m.onBeforeCompile = (h) => {
    Object.assign(h.uniforms, U);
    h.vertexShader = (
      'attribute float aI;attribute vec4 aQ;' +
      DENT_VERT +
      CAR_VERT +
      '\n' +
      h.vertexShader
    ).replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\nvP=position;vI=aI;vQ=aQ;{mat4 mm=modelMatrix;\n#ifdef USE_INSTANCING\nmm=mm*instanceMatrix;\n#endif\nvO=(inverse(mm)*vec4(cameraPosition,1.)).xyz-position;}` +
        DENT_VERT_MAIN,
    );
    h.fragmentShader = h.fragmentShader
      .replace('#include <common>', '#include <common>\n' + CAR_FRAG)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + CAR_PAINT_GLSL)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rg;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mt;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=em;')
      .replace(
        '#include <lights_physical_fragment>',
        '#include <lights_physical_fragment>\nmaterial.clearcoat*=cc;',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
if(vDn>.004){vec3 fn=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));normal=normalize(mix(normal,fn,clamp(vDn*9.,0.,.8)));}else if(id<=3||id==7){vec2 op=vP.xz*55.+vP.y*40.;normal=normalize(normal+(vec3(ns(op),ns(op+9.),ns(op+31.))-.5)*.012);}`,
      )
      .replace(
        '#include <clearcoat_normal_fragment_begin>',
        '#include <clearcoat_normal_fragment_begin>\nclearcoatNormal=normal;',
      );
  };
  m.customProgramCacheKey = () => 'carro';
  return m;
}
/* constructor de paneles con normales soldadas */
export class Panels {
  constructor() {
    this.p = [];
    this.n = [];
    this.i = [];
    this.q = [];
  }
  patch(f, nu, nv, id, qf, c = [0, 0.6]) {
    const G = [];
    for (let a = 0; a <= nu; a++)
      for (let b = 0; b <= nv; b++) G.push([f(a / nu, b / nv), qf ? qf(a / nu, b / nv) : [0, 0, 0, 0]]);
    const at = (a, b) => G[a * (nv + 1) + b];
    for (let a = 0; a < nu; a++)
      for (let b = 0; b < nv; b++)
        for (let t of [
          [at(a, b), at(a + 1, b), at(a + 1, b + 1)],
          [at(a, b), at(a + 1, b + 1), at(a, b + 1)],
        ]) {
          const [A, B, D] = t.map((v) => v[0]),
            u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]],
            w = [D[0] - A[0], D[1] - A[1], D[2] - A[2]],
            n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]],
            l = hypot(...n);
          if (l < 1e-9) continue;
          if (
            (c.length == 3
              ? n[0] * c[0] + n[1] * c[1] + n[2] * c[2]
              : n[0] * A[0] + n[1] * (A[1] - c[1]) + n[2] * (A[2] - clamp(A[2], -1.2, 1.2))) < 0
          ) {
            t = [t[0], t[2], t[1]];
            n.forEach((_, i) => (n[i] *= -1));
          }
          for (const v of t) {
            this.p.push(...v[0]);
            this.n.push(...n);
            this.i.push(id);
            this.q.push(...v[1]);
          }
        }
  }
  weld() {
    const M = new Map(),
      K = (i) =>
        Math.round(this.p[i * 3] * 400) +
        ',' +
        Math.round(this.p[i * 3 + 1] * 400) +
        ',' +
        Math.round(this.p[i * 3 + 2] * 400),
      c = this.p.length / 3,
      o = [];
    for (let i = 0; i < c; i++) {
      const k = K(i);
      M.has(k) ? M.get(k).push(i) : M.set(k, [i]);
    }
    const N = this.n,
      un = (i) => {
        const l = hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
        return [N[i * 3] / l, N[i * 3 + 1] / l, N[i * 3 + 2] / l];
      };
    for (let i = 0; i < c; i++) {
      const a = un(i),
        s = [0, 0, 0];
      for (const j of M.get(K(i))) {
        const b = un(j);
        if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > 0.45) {
          s[0] += N[j * 3];
          s[1] += N[j * 3 + 1];
          s[2] += N[j * 3 + 2];
        }
      }
      const l = hypot(...s) || 1;
      o.push(s[0] / l, s[1] / l, s[2] / l);
    }
    this.n = o;
  }
  geo(g, m, id) {
    g = g.clone().applyMatrix4(m);
    if (g.index) g = g.toNonIndexed();
    const a = g.attributes.position.array,
      b = g.attributes.normal.array;
    for (let i = 0; i < a.length; i++) {
      this.p.push(a[i]);
      this.n.push(b[i]);
    }
    for (let i = 0; i < a.length / 3; i++) {
      this.i.push(id);
      this.q.push(0, 0, 0, 0);
    }
  }
  box(w, h, d, x, y, z, id, rx, ry, rz) {
    this.geo(new THREE.BoxGeometry(w, h, d), matrix4(x, y, z, rx, ry, rz), id);
  }
  cyl(r, h, x, y, z, id, rx = 0, rz = 0, n = 14, r2 = r, open = false) {
    this.geo(new THREE.CylinderGeometry(r, r2, h, n, 1, open), matrix4(x, y, z, rx, 0, rz), id);
  }
  done() {
    this.weld();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aI', new THREE.Float32BufferAttribute(this.i, 1));
    g.setAttribute('aQ', new THREE.Float32BufferAttribute(this.q, 4));
    return g;
  }
}
const glassMat = () => {
  const m = new THREE.MeshPhysicalMaterial({
    color: '#07100f',
    metalness: 0,
    roughness: 0.03,
    specularIntensity: 1,
    side: 2,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    envMapIntensity: 1.5,
  });
  m.onBeforeCompile = (h) => {
    Object.assign(h.uniforms, m.U);
    h.vertexShader = (
      'attribute float aI;attribute vec4 aQ;' +
      DENT_VERT +
      CAR_VERT +
      '\n' +
      h.vertexShader
    ).replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvP=position;vI=aI;vQ=aQ;vO=vec3(0.);' + DENT_VERT_MAIN,
    );
    h.fragmentShader = h.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uDmg;' +
          CAR_VERT +
          NOISE +
          'float rb(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}',
      )
      .replace(
        '#include <color_fragment>',
        `if(rb(vQ.xy,vQ.zw,.06)>-.018)discard;float ck=smoothstep(.02,.4,vDn+max(0.,uDmg-.75)*1.4),cl=0.,fz=0.;if(ck>.01){float px=length(fwidth(vQ.xy));for(int k=0;k<2;k++){vec2 c=k==0?vec2(vQ.z*.3,-vQ.w*.15):vec2(-vQ.z*.55,vQ.w*.35);vec2 q=vQ.xy-c;float rr=length(q),an=atan(q.y,q.x)*2.5465+float(k)*.4;
 float wob=(fbm(q*5.+float(k)*7.)-.5)*.9*min(1.,rr*3.);float ia=floor(an+wob+.5),da=abs(an+wob-ia)*rr*.39;float w=.0022+.0015*ck;float ray=(1.-smoothstep(w,w+px,da))*min(1.,w*2.5/px)*step(rr,.95-.5*float(k));
 float sg=floor(an+wob),rg=rr*7.5+fract(sin(sg*12.9+float(k)*3.)*43.7)*.8,dr=abs(fract(rg)-.5)/7.5;float ring=(1.-smoothstep(w,w+px,dr))*min(1.,w*2.5/px)*step(rr,.5-.2*float(k))*step(.3,fract(sin(sg*7.1+floor(rg)*3.7)*91.3));cl+=ray*.9+ring*.7;fz+=smoothstep(.13,.0,rr)*(k==0?1.:.6);}cl=min(cl,1.);fz=min(fz,1.);}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `float fr=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);float al=mix(.42,.9,fr);vec3 crk=vec3(.62,.67,.69)*(cl+fz*.55)*ck;gl_FragColor=vec4(min(outgoingLight*(1.+fr),vec3(1.3))+crk*.5,clamp(al+cl*ck*.5+fz*ck*.45,0.,1.));`,
      );
  };
  m.customProgramCacheKey = () => 'vidrio';
  return m;
};
function wheelGeo(r, style, q0 = 1) {
  const B = new Panels(),
    la = (pts, id) =>
      B.geo(
        new THREE.LatheGeometry(
          pts.map((p) => new THREE.Vector2(...p)),
          q0 < 1 ? 14 : 30,
        ).rotateZ(-PI / 2),
        matrix4(0, 0, 0),
        id,
      ),
    w = 0.135,
    q = r * 0.72;
  la(
    [
      [q, -w],
      [r * 0.9, -w - 0.004],
      [r * 0.975, -w * 0.86],
      [r, -w * 0.6],
      [r, w * 0.6],
      [r * 0.975, w * 0.86],
      [r * 0.9, w + 0.004],
      [q, w],
    ],
    10,
  );
  for (const s of [-1, 1]) {
    la(
      [
        [q + 0.004, s * w],
        [q - 0.008, s * (w + 0.006)],
        [q - 0.022, s * (w - 0.004)],
        [q - 0.03, s * (w - 0.06)],
        [q - 0.032, 0],
      ],
      20,
    );
    const n =
      style == 'muscle'
        ? 5
        : style == 'wedge'
          ? 10
          : style == 'turbina'
            ? 15
            : style == 'malla'
              ? 9
              : q0 < 1
                ? 5
                : 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * PI,
        tw = style == 'wedge' ? 0.12 : 0;
      for (const o of style == 'coupe' ? [-0.13, 0.13] : style == 'malla' ? [-0.2, 0.2] : [0]) {
        const b = a + (style == 'malla' ? 0 : o),
          L = q - 0.03;
        B.geo(
          new THREE.BoxGeometry(
            style == 'turbina' ? 0.012 : 0.03,
            L,
            style == 'muscle' ? 0.075 : style == 'turbina' ? 0.06 : style == 'malla' ? 0.02 : 0.034,
          )
            .rotateY(style == 'turbina' ? s * 0.7 : 0)
            .rotateX(style == 'malla' ? o * 1.9 : 0)
            .translate(0, L / 2, 0),
          new THREE.Matrix4()
            .makeTranslation(s * (w - 0.05), 0, 0)
            .multiply(new THREE.Matrix4().makeRotationX(b))
            .multiply(new THREE.Matrix4().makeRotationZ(-s * 0.1)),
          20,
        );
      }
    }
    B.cyl(0.055, 0.03, s * (w - 0.03), 0, 0, 12, 0, PI / 2, 16);
    B.cyl(0.03, 0.036, s * (w - 0.03), 0, 0, 13, 0, PI / 2, 12);
  }
  B.cyl(q * 0.8, 0.02, 0, 0, 0, 12, 0, PI / 2, 24);
  B.cyl(q - 0.02, 0.01, 0, 0, 0, 14, 0, PI / 2, 24);
  return B.done();
}
const geometryCache = {};
const RIMS = [0, 'muscle', 'wedge', 'turbina', 'malla'];
export function carGeometry(k, q0 = 1, rim = 0, spo) {
  const ck = k + q0 + '/' + rim + '/' + spo;
  if (geometryCache[ck]) return geometryCache[ck];
  const s = spo === undefined ? CAR_SHAPES[k] : { ...CAR_SHAPES[k], sp: spo },
    B = new Panels(),
    qn = (n) => Math.ceil(n * q0),
    dk = monotoneCurve(s.deck),
    sh = monotoneCurve(s.sh),
    wd = monotoneCurve(s.w),
    r = s.rr,
    ra = r + 0.052,
    sp = monotoneCurve([
      [0, 0.93],
      [0.1, 0.972],
      [0.34, 0.998],
      [0.56, 0.99],
      [0.645, 1.004],
      [0.7, 0.978],
      [0.86, 0.955],
      [1, 0.9],
    ]);
  const kk = (z) => {
    const a = s.ax + 0.1,
      e = z > 0 ? s.zf : -s.zr;
    return smooth(a, e + 0.25, abs(z)) * sign(z);
  };
  const bow = (x, z) => z - s.bow * (x / wd(z)) ** 2 * kk(z) * 1.25;
  const arch = (z) => {
    const d = min(abs(z - s.ax), abs(z + s.ax));
    return d < ra ? r + sqrt(ra * ra - d * d) : s.sill;
  };
  const flare = (y, z) => {
    const c = z > 0 ? s.ax : -s.ax,
      d = hypot(z - c, max(y - r, 0)) - ra;
    return 0.032 * exp(-((d / 0.085) ** 2)) * (d > -0.02 ? 1 : 0);
  };
  const sx = (y, z) => {
    const v = clamp((y - s.sill) / (sh(z) - s.sill), 0, 1);
    return wd(z) * sp(v) + flare(y, z);
  };
  const zs = [];
  const n0 = qn(46),
    n1 = qn(22);
  for (let i = 0; i <= n0; i++) zs.push(lerp(s.zr, s.zf, i / n0));
  for (const c of [-s.ax, s.ax]) {
    for (let i = 0; i <= n1; i++) zs.push(c - ra * cos((i / n1) * PI));
    zs.push(c - ra - 0.002, c + ra + 0.002);
  }
  zs.sort((a, b) => a - b);
  const nz = zs.length - 1,
    Z = (u) => zs[Math.round(u * nz)];
  for (const m of [-1, 1]) {
    B.patch(
      (u, v) => {
        const z = Z(u),
          lo = arch(z),
          y = lerp(lo, sh(z), v),
          x = sx(y, z);
        return [m * x, y, bow(x, z)];
      },
      nz,
      qn(24),
      2,
      null,
      [m, 0, 0],
    );
    for (const c of [-s.ax, s.ax])
      for (const [a, b, id] of [
        [0, 0.03, 6],
        [0.03, 0.5, 14],
      ])
        B.patch(
          (u, v) => {
            const t = u * PI,
              z = c - ra * cos(t),
              y = r + ra * sin(t),
              x = sx(y, z) - lerp(a, b, v);
            return [m * x, y, bow(sx(y, z), z)];
          },
          n1,
          1,
          id,
        );
    for (const c of [-s.ax, s.ax]) B.cyl(ra, 0.02, m * (wd(c) - 0.5), r, c, 14, 0, PI / 2, 24);
  }
  const dy = (xn, z) => {
    const e = sh(z),
      h = dk(z),
      a = abs(xn),
      f = exp(-(((abs(z) - s.ax) / 0.45) ** 2)) * 0.035 * exp(-(((a - 0.8) / 0.13) ** 2));
    return e + (h - e) * (1 - a ** 3.2) + f;
  };
  B.patch(
    (u, v) => {
      const z = Z(u),
        xn = v * 2 - 1,
        x = xn * wd(z) * 0.9;
      return [x, dy(xn, z), bow(xn * wd(z) * 0.9, z)];
    },
    nz,
    qn(30),
    3,
    null,
    [0, 1, 0],
  );
  for (const e of [1, -1]) {
    const z0 = e > 0 ? s.zf : s.zr,
      W = wd(z0),
      lo = s.sill;
    B.patch(
      (u, v) => {
        const xn = u * 2 - 1,
          top = dy(xn, z0),
          y = lerp(lo, top, v),
          x = xn * W * sp(v);
        const bu = (e > 0 ? s.nose + 0.05 : 0.07) * sin(PI * min(1, (1 - v) ** 0.8)) * (1 - xn ** 4);
        return [x, y, bow(x, z0) + e * bu];
      },
      qn(30),
      qn(14),
      e > 0 ? 4 : 5,
      null,
      [0, 0, e],
    );
  }
  const Gx = new Panels();
  const g = s.g,
    base = (z) => lerp(sh(z), dk(z), 0.45) - 0.035,
    ry = (u) => lerp(g.yr, g.yb, u) + 0.035 * sin(PI * u),
    gz = (u, v) => lerp(lerp(g.zf, g.zb, u), lerp(g.rf, g.rr, u), v),
    gx = (v) => lerp(g.wb, g.wr, v ** 1.12) + 0.03 * sin(PI * v);
  for (const m of [-1, 1])
    for (const BB of [B, Gx])
      BB.patch(
        (u, v) => [m * gx(v), lerp(base(gz(u, 0)), ry(u), v), gz(u, v)],
        qn(26),
        qn(10),
        11,
        (u, v) => {
          const L = lerp(g.zf - g.zb, g.rf - g.rr, v),
            H = g.yr - base(0),
            c = s.four ? (k == 'sedan' ? 0.44 : 0.48) : 0.42,
            hw = s.four ? (k == 'sedan' ? 0.33 : 0.42) : 0.31;
          return [(u - c) * L, (v - 0.5) * H, hw * L, 0.4 * H];
        },
        [m, 0.2, 0],
      );
  const ws = (e) => (u, v) => {
    const xn = u * 2 - 1,
      b = e > 0 ? 0 : 1,
      x = xn * gx(v),
      cu = (e > 0 ? 0.26 : 0.14) * (1 - xn * xn) * (1 - 0.62 * v);
    return [
      x,
      lerp(base(gz(b, 0)), ry(b) + 0.028 * (1 - xn * xn), v) + (v < 0.01 ? -0.01 : 0),
      gz(b, v) + e * cu,
    ];
  };
  const Gs = new Panels(),
    GP = (...a) => {
      B.patch(...a);
      Gs.patch(...a);
    };
  for (const e of [1, -1])
    GP(
      ws(e),
      qn(18),
      qn(10),
      1,
      (u, v) => {
        const x = (u * 2 - 1) * gx(v),
          H = hypot(g.yr - base(0), e > 0 ? g.zf - g.rf : g.rr - g.zb);
        return [x, (v - 0.5) * H, gx(v) - 0.07, H * 0.43];
      },
      [0, 0.5, e],
    );
  B.patch(
    (u, v) => {
      const xn = v * 2 - 1,
        a = 1 - xn * xn;
      return [xn * g.wr, ry(u) + 0.028 * a, lerp(g.rf + 0.26 * 0.38 * a, g.rr - 0.14 * 0.38 * a, u)];
    },
    qn(14),
    qn(12),
    7,
    null,
    [0, 1, 0],
  );

  Gs.p = Gs.p.concat(Gx.p);
  Gs.n = Gs.n.concat(Gx.n);
  Gs.i = Gs.i.concat(Gx.i);
  Gs.q = Gs.q.concat(Gx.q);

  /* cabina: piso, tablero, guía, asientos y quien maneja */
  {
    const fy = s.sill + 0.09,
      by = base(g.zf - 0.3),
      hy = g.yr - 0.15,
      cz = lerp(g.rf, g.rr, s.four ? 0.12 : 0.42),
      H = hy - fy,
      seat = (x, z, w) => {
        B.box(w, 0.13, 0.46, x, fy + H * 0.26, z + 0.06, 15);
        B.box(w, H * 0.56, 0.13, x, fy + H * 0.52, z - 0.23, 15, -0.2);
        B.box(w * 0.5, 0.13, 0.09, x, min(hy + 0.02, fy + H * 0.9), z - 0.31, 15, -0.15);
      };
    B.cyl(0.035, s.ax * 2, 0.22, s.sill - 0.0, -0.1, 9, PI / 2);
    B.cyl(0.045, s.ax * 1.9, 0, s.sill - 0.0, 0, 12, PI / 2);
    B.cyl(0.09, 0.5, -0.3, s.sill + 0.0, s.zr + 0.45, 9, PI / 2);
    for (const z of [s.ax, -s.ax]) B.cyl(0.035, 1.3, 0, s.sill + 0.05, z, 12, 0, PI / 2);
    B.box(0.5, 0.1, 0.55, 0, s.sill - 0.0, s.ax - 0.1, 12);
    {
      const u = s.sill - 0.025;
      for (const m of [-1, 1]) {
        B.box(0.09, 0.07, s.ax * 2 - 0.5, m * 0.48, u, 0, 21);
        for (const z of [s.ax, -s.ax]) {
          B.box(0.42, 0.045, 0.07, m * 0.52, u + 0.02, z + 0.13, 21, 0, m * 0.28);
          B.box(0.42, 0.045, 0.07, m * 0.52, u + 0.02, z - 0.13, 21, 0, -m * 0.28);
          B.cyl(0.045, 0.26, m * 0.62, u + 0.14, z, 13, 0, m * 0.35, 10);
        }
      }
      for (const z of [-0.75, 0, 0.75]) B.box(0.95, 0.06, 0.09, 0, u, z, 21);
      B.box(0.34, 0.12, 0.7, 0, u, s.ax - 0.75, 21);
      B.box(0.62, 0.1, 0.5, 0, u - 0.0, s.ax + 0.12, 12);
      B.box(0.95, 0.07, 0.12, 0, u, s.ax + 0.02, 21);
      B.geo(new THREE.SphereGeometry(0.15, 14, 10), matrix4(0, u + 0.02, -s.ax, 0, 0, 0, 1.1, 0.7, 1), 12);
      B.box(0.95, 0.07, 0.12, 0, u, -s.ax, 21);
      B.cyl(0.03, s.ax * 1.5, -0.3, u - 0.0, 0.2, 9, PI / 2);
      B.box(0.5, 0.09, 0.42, 0.28, u, -s.ax + 0.62, 21);
      B.cyl(0.1, 0.62, -0.3, u, -0.35, 9, PI / 2, 0, 14);
    }
    B.box(wd(0) * 1.6, 0.03, g.zf - g.zb - 0.3, 0, fy, (g.zf + g.zb) / 2, 14);
    B.box(g.wb * 1.75, 0.2, 0.34, 0, by - 0.1, g.zf - 0.32, 6);
    B.box(0.3, 0.03, 0.05, 0.36, by + 0.02, g.zf - 0.42, 6);
    B.box(0.24, 0.14, 0.03, 0, by + 0.0, g.zf - 0.51, 18);
    B.box(0.17, 0.17, 0.75, 0, fy + 0.12, cz + 0.35, 6);
    for (const x of [-0.36, 0.36]) seat(x, cz, 0.44);
    if (s.four) seat(0, cz - 0.95, 1.15);
    if (k == 'van') {
      seat(0, cz - 1.75, 1.2);
      seat(0, cz - 2.5, 1.2);
    }
    B.geo(new THREE.TorusGeometry(0.17, 0.017, 8, 22), matrix4(0.36, by - 0.03, g.zf - 0.62, -0.35), 6);
    B.cyl(0.02, 0.2, 0.36, by - 0.06, g.zf - 0.54, 6, 1.2);
    const px = 0.36,
      hd = min(hy - 0.02, fy + H * 0.9);
    B.geo(new THREE.SphereGeometry(1, 16, 12), matrix4(px, hd, cz - 0.06, 0, 0, 0, 0.128, 0.148, 0.15), 16);
    B.geo(
      new THREE.SphereGeometry(1, 16, 10),
      matrix4(px, hd + 0.005, cz + 0.0, 0, 0, 0, 0.118, 0.066, 0.11),
      18,
    );
    B.geo(
      new THREE.CapsuleGeometry(0.155, 0.26, 4, 12),
      matrix4(px, fy + H * 0.5, cz - 0.07, -0.14, 0, 0, 1.12, 1, 0.8),
      15,
    );
    for (const m of [-1, 1]) {
      const A = [px + m * 0.2, fy + H * 0.66, cz - 0.03],
        E = [px + m * 0.24, fy + H * 0.46, cz + 0.24],
        Z = [px + m * 0.13, by + 0.02, g.zf - 0.63];
      for (const [a, b] of [
        [A, E],
        [E, Z],
      ]) {
        const l = limb(a, b, 0.05, 0.042, '#fff');
        B.geo(l.g, l.m, 15);
      }
      B.geo(new THREE.SphereGeometry(0.05, 8, 6), matrix4(...Z), 17);
    }
  }
  for (const m of [-1, 1])
    for (const z of [s.ax, -s.ax])
      B.box(0.05, 0.15, 0.1, m * (wd(z) - 0.15 + 0.075), r + 0.05, z - r * 0.5, 13, -0.4);
  B.geo(
    new THREE.ConeGeometry(0.05, 0.09, 8),
    matrix4(0, g.yb + 0.075, g.rr + 0.1, -0.5, 0, 0, 0.35, 1, 1.6),
    0,
  );
  /* piezas sueltas */
  B.patch(
    (u, v) => {
      const z = lerp(s.zr + 0.1, s.zf - 0.12, u),
        x = (v * 2 - 1) * (arch(z) > s.sill ? wd(z) - 0.52 : wd(z) * 0.9);
      return [x, s.sill + 0.012, bow(x, z)];
    },
    qn(40),
    2,
    19,
  );
  for (const m of [-1, 1]) {
    const zz = g.zf - 0.42,
      x = g.wb + 0.13;
    B.geo(
      new THREE.SphereGeometry(1, 14, 10),
      matrix4(m * x, base(zz) + 0.13, zz, 0, m * 0.15, 0, 0.105, 0.062, 0.075),
      0,
    );
    B.box(0.12, 0.02, 0.035, m * (x - 0.1), base(zz) + 0.09, zz, 6, 0, 0, m * 0.3);
    B.box(0.05, 0.055, 2 * s.ax - 2 * ra - 0.02, m * (wd(0) * 0.95), s.sill + 0.01, 0, 6);
  }
  const lip = (e, ext, y, t, id) => {
    const z0 = e > 0 ? s.zf : s.zr;
    for (const h of [0, t])
      B.patch(
        (u, v) => {
          const xn = u * 2 - 1,
            x = xn * wd(z0) * 0.97;
          return [x, y + h, bow(x, z0) + e * (ext * v - 0.2 * (1 - v)) + e * s.nose * (1 - xn ** 4) * v];
        },
        20,
        1,
        id,
      );
    B.patch(
      (u, v) => {
        const xn = u * 2 - 1,
          x = xn * wd(z0) * 0.97;
        return [x, y + t * v, bow(x, z0) + e * (ext + s.nose * (1 - xn ** 4))];
      },
      20,
      1,
      id,
    );
  };
  lip(1, 0.045, s.sill - 0.035, 0.028, 6);
  if (!s.four) {
    for (let i = -3; i <= 3; i++) B.box(0.014, 0.13, 0.26, i * 0.15, s.sill + 0.045, s.zr + 0.07, 6);
    for (const m of [-1, 1])
      for (const o of k == 'wedge' ? [-0.07, 0.07] : [0]) {
        B.cyl(0.05, 0.16, m * 0.46 + o, s.sill + 0.12, s.zr - 0.03, 9, PI / 2, 0, 18, 0.05, true);
        B.cyl(0.043, 0.02, m * 0.46 + o, s.sill + 0.12, s.zr + 0.0, 14, PI / 2, 0, 18);
      }
  } else B.cyl(0.03, 0.14, 0.5, s.sill + 0.03, s.zr - 0.0, 9, PI / 2);
  if (s.sp == 'wing') {
    const y = dk(s.zr) + 0.36,
      z = s.zr + 0.2;
    B.patch(
      (u, v) => {
        const x = (u * 2 - 1) * 0.93,
          t = v * 2 * PI,
          c = cos(t);
        return [x, y + 0.02 * sin(t) * (1 - c * 0.4) - 0.05 * (x / 0.93) ** 2 + 0.03 * c * -1, z + c * 0.17];
      },
      14,
      14,
      6,
      null,
      [0, y],
    );
    for (const m of [-1, 1]) {
      B.box(0.022, 0.32, 0.13, m * 0.52, y - 0.17, z + 0.04, 6, 0.25);
      B.box(0.018, 0.17, 0.38, m * 0.935, y - 0.05, z, 0);
    }
  }
  if (s.sp == 'duck' || s.sp == 'lip')
    B.patch(
      (u, v) => {
        const xn = (u * 2 - 1) * 0.86,
          x = xn * wd(s.zr),
          t = v * PI * 1.35,
          h = s.sp == 'duck' ? 0.09 : 0.05;
        return [
          x,
          dy(xn, s.zr + 0.1) + h * sin(min(t, PI)) * (1 - abs(xn) ** 6) - 0.005,
          bow(x, s.zr + 0.14) + 0.17 * cos(t) - (s.sp == 'duck' ? 0.05 * sin(min(t, PI)) : 0),
        ];
      },
      24,
      10,
      0,
      null,
      [0, 0.6],
    );
  if (s.scoop) {
    B.patch(
      (u, v) => {
        const xn = u * 2 - 1,
          z = lerp(1.45, 0.72, v);
        return [xn * 0.24, dk(z) + 0.085 * (1 - xn ** 6) * (1 - v * v * 0.9) - 0.004, z];
      },
      12,
      8,
      0,
    );
    B.box(0.42, 0.055, 0.02, 0, dk(1.45) + 0.036, 1.452, 14);
    for (const m of [-1, 1]) B.cyl(0.018, 0.03, m * 0.52, dk(1.3) - 0.0, 1.3, 9);
  }
  if (s.rail)
    for (const m of [-1, 1]) {
      B.box(0.035, 0.035, 1.9, m * 0.6, g.yr + 0.07, -0.7, 6);
      for (const z of [0.1, -1.5]) B.box(0.03, 0.06, 0.06, m * 0.6, g.yr + 0.035, z, 6);
    }
  if (s.band) {
    B.box(1.1, 0.05, 1.7, 0, g.yr + 0.1, -0.6, 12);
    for (const m of [-1, 1]) B.box(0.04, 0.12, 0.04, m * 0.5, g.yr + 0.05, 0.1, 12);
  }
  for (const m of [-1, 1]) B.box(0.012, 0.012, 0.42, m * 0.24, dk(g.zf) + 0.03, g.zf + 0.17, 6, 0, 1.35);
  return (geometryCache[ck] = {
    s,
    body: B.done(),
    glass: Gs.done(),
    wheel: wheelGeo(r, RIMS[rim] || k, q0),
    wx: (z) => wd(z) - 0.15,
    wd,
  });
}
export const shadowTex = canvasTexture(
    128,
    128,
    (g) => {
      g.filter = 'blur(9px)';
      g.fillStyle = '#000';
      g.fillRect(36, 20, 56, 88);
    },
    false,
  ),
  shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
export const shadowGeo = new THREE.PlaneGeometry(4, 6.6).rotateX(-PI / 2);
export function makeCar(k, color, cop, o = {}) {
  const G = carGeometry(k, CAR_SHAPES[k].four ? 0.5 : 1, o.rim || 0, o.sp),
    g = new THREE.Group(),
    b = new THREE.Group();
  g.add(b);
  const paint = carPaint(k, color, cop, o),
    add = (q, m) => {
      const x = new THREE.Mesh(q, m);
      x.castShadow = true;
      b.add(x);
      return x;
    };
  add(G.body, paint);
  const gm = glassMat();
  gm.U = { uD: paint.U.uD, uDmg: paint.U.uDmg };
  {
    const x = add(G.glass, gm);
    x.castShadow = false;
    x.renderOrder = 2;
  }
  const wheels = [];
  for (const z of [G.s.ax, -G.s.ax])
    for (const x of [-1, 1]) {
      const p = new THREE.Group();
      p.position.set(x * G.wx(z), G.s.rr, z);
      const w = new THREE.Mesh(G.wheel, paint);
      p.add(w);
      g.add(p);
      wheels.push(p);
    }
  g.add(new THREE.Mesh(shadowGeo, shadowMat));
  g.children.at(-1).position.y = 0.05;
  const c = {
    g,
    b,
    paint,
    gm,
    wheels,
    S: G.s,
    sh: g.children.at(-1),
    rr: G.s.rr,
    brk: (v) => {
      paint.U.uB.value = v ? 1 : 0;
    },
  };
  if (cop) {
    const y = G.s.g.yr + 0.075,
      B = new Panels();
    B.box(1.12, 0.045, 0.24, 0, y, -0.3, 6);
    B.box(0.18, 0.1, 0.22, 0, y + 0.06, -0.3, 6);
    B.box(0.9, 0.05, 0.05, 0, 0.42, G.s.zf + 0.12, 6);
    for (const m of [-1, 1]) B.box(0.05, 0.34, 0.06, m * 0.34, 0.56, G.s.zf + 0.13, 6);
    const q = add(B.done(), paint);
    c.l = [-1, 1].map((x) => {
      const m = new THREE.MeshBasicMaterial(),
        q = add(new THREE.CapsuleGeometry(0.055, 0.32, 4, 10).rotateZ(PI / 2), m);
      q.position.set(x * 0.32, y + 0.06, -0.3);
      q.castShadow = false;
      return m;
    });
  }
  scene.add(g);
  return c;
}
/* `tilt` es la pendiente hacia la derecha y acuesta el carro entero, ruedas incluidas; `roll` solo la carrocería */
export const poseCar = (c, x, y, z, h, sl, roll, pitch, tilt = 0) => {
  c.g.position.set(x, y, z);
  c.g.rotation.set(-Math.atan(sl), h, -Math.atan(tilt), 'YXZ');
  c.b.rotation.set(pitch, 0, roll);
};
export const spinWheels = (c, v, st, dt) =>
  c.wheels.forEach((w, i) => {
    w.children[0].rotation.x += (v * dt) / c.rr;
    if (i < 2) w.rotation.y = st;
  });

export const flameMat = new THREE.MeshBasicMaterial({
  color: color3('#3fe6ff').multiplyScalar(3),
  transparent: true,
  opacity: 0.85,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
