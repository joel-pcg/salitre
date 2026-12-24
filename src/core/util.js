import * as THREE from 'three';

export const $ = (i) => document.getElementById(i),
  PI = Math.PI,
  { sin, cos, abs, min, max, sqrt, floor, exp, sign, atan2, hypot } = Math;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp = (a, b, t) => a + (b - a) * t,
  smooth = (a, b, v) => {
    v = clamp((v - a) / (b - a), 0, 1);
    return v * v * (3 - 2 * v);
  };
export const wrapA = (a) => {
  a = (a + PI) % (2 * PI);
  return a < 0 ? a + PI : a - PI;
};
let seed = 7;
export const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  },
  randRange = (a, b) => a + rnd() * (b - a);
export const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
export const store = {
  get(k, d) {
    try {
      return JSON.parse(localStorage.getItem('salitre-' + k)) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('salitre-' + k, JSON.stringify(v));
    } catch {}
  },
};
export const fmt = (t) => (t == null ? '--' : floor(t / 60) + ':' + (t % 60).toFixed(2).padStart(5, '0'));
export const vec3 = (x, y, z) => new THREE.Vector3(x, y, z),
  color3 = (h) => new THREE.Color(h);
