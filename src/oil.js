import * as THREE from 'three';
import { PAN_INNER_R } from './wokBuilder.js';

/**
 * 锅里的油：贴锅底的一层金黄油膜 + 会“滋啦滋啦”冒泡的油花
 * - 油膜贴着铁锅内壁剖面（与 wokBuilder 的 LatheGeometry 内壁一致），比锅壁高一点避免穿模
 * - 油泡完全程序化：每个格子里一个随机位置/大小/相位的泡，越吵（uSizzle）泡越多
 * - 倾斜时油会往低的一侧流（uTilt），锅心油更厚
 */
const OIL_R = PAN_INNER_R - 0.07;
const LIFT = 0.014;

// 铁锅内壁剖面（半径, 高度），与 wokBuilder 保持一致
const PROFILE = [
  [0.0, -0.58],
  [1.05, -0.56],
  [1.62, -0.44],
  [2.04, -0.05],
];

function profileZ(r) {
  for (let i = 1; i < PROFILE.length; i++) {
    const [r0, z0] = PROFILE[i - 1];
    const [r1, z1] = PROFILE[i];
    if (r <= r1) return z0 + ((r - r0) / (r1 - r0)) * (z1 - z0);
  }
  return PROFILE[PROFILE.length - 1][1];
}

function buildOilGeometry() {
  const radii = [0, 0.3, 0.6, 0.85, 1.05, 1.25, 1.45, 1.62, 1.78, 1.9, OIL_R];
  const seg = 64;
  const positions = [];
  const indices = [];

  for (let ri = 0; ri < radii.length; ri++) {
    const r = radii[ri];
    const z = profileZ(r) + LIFT;
    for (let s = 0; s < seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      positions.push(Math.cos(a) * r, Math.sin(a) * r, z);
    }
  }
  for (let ri = 0; ri < radii.length - 1; ri++) {
    for (let s = 0; s < seg; s++) {
      const a = ri * seg + s;
      const b = ri * seg + ((s + 1) % seg);
      const c = (ri + 1) * seg + s;
      const d = (ri + 1) * seg + ((s + 1) % seg);
      indices.push(a, b, d, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return geo;
}

const VERT = /* glsl */ `
  varying vec2 vP;
  void main() {
    vP = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uSizzle;
  uniform float uHeat;
  uniform vec2 uTilt;
  uniform float uRadius;
  varying vec2 vP;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  // 一层油泡：每个格子一个泡，位置/大小/相位都随机；density 越高亮起的格子越多
  float bubbleLayer(vec2 p, float cell, float seed, float t, float density) {
    vec2 g = p / cell;
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float acc = 0.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 o = vec2(float(i), float(j));
        vec2 cid = id + o;
        float r1 = hash21(cid + seed);
        float r2 = hash21(cid * 1.7 + seed + 3.1);
        float r3 = hash21(cid * 2.3 + seed + 7.7);
        vec2 c = o + (vec2(r1, r2) - 0.5) * 0.72 - f;
        float life = fract(t * (0.5 + r3 * 0.8) + r1 * 9.0);
        float rad = (0.2 + r3 * 0.22) * cell * (0.35 + life * 0.85);
        float d = length(c);
        float ring = smoothstep(rad, rad * 0.84, d) * smoothstep(rad * 0.5, rad * 0.8, d);
        float glint = smoothstep(rad * 0.3, 0.0, length(c + vec2(0.32, -0.38) * rad));
        float fade = smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.72, 1.0, life));
        float on = step(1.0 - density, r3);
        acc += (ring * 0.95 + glint * 0.8) * fade * on;
      }
    }
    return acc;
  }

  void main() {
    vec2 p = vP - uTilt * 0.42; // 油往低的一侧流
    float r = length(p) / uRadius;
    float edge = smoothstep(1.0, 0.66, r);
    float pool = smoothstep(1.0, 0.0, r);

    // 油膜底色：锅心油厚更金黄，边缘薄油更透
    vec3 oil = mix(vec3(1.0, 0.85, 0.4), vec3(0.98, 0.7, 0.16), pool);
    float alpha = mix(0.14, 0.34, pool) * edge;

    // 油面反光：一大块柔光 + 几条会晃的亮纹（油亮油亮的关键）
    vec2 q = p - vec2(-0.55, 0.5) - uTilt * 0.8;
    float soft = exp(-dot(q, q) * 0.9);
    float w1 = sin(p.x * 2.6 + p.y * 1.3 + uTime * 1.1);
    float w2 = sin(p.x * -1.9 + p.y * 3.1 - uTime * 0.8);
    float ripple = smoothstep(0.55, 1.0, w1 * w2 * 0.5 + 0.5);
    float spec = clamp(soft * 0.55 + ripple * 0.35, 0.0, 1.0);
    oil = mix(oil, vec3(1.0, 0.96, 0.78), spec);
    alpha = max(alpha, spec * 0.6 * edge);

    // 油泡：滋啦滋啦
    float density = clamp(0.22 + uSizzle * 0.7, 0.0, 0.95);
    float b = bubbleLayer(p, 0.5, 1.0, uTime, density)
            + bubbleLayer(p + 3.7, 0.3, 5.0, uTime * 1.35, density * 0.9);
    b = clamp(b, 0.0, 1.0) * edge;
    oil = mix(oil, vec3(1.0, 0.99, 0.92), b * 0.85);
    alpha = max(alpha, b * 0.85);

    gl_FragColor = vec4(oil, alpha);
  }
`;

export class PanOil {
  constructor() {
    this.uniforms = {
      uTime: { value: 0 },
      uSizzle: { value: 0.35 },
      uHeat: { value: 0 },
      uTilt: { value: new THREE.Vector2(0, 0) },
      uRadius: { value: OIL_R },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(buildOilGeometry(), mat);
    this.mesh.renderOrder = 1;
    this.sizzle = 0.35;
    this.boost = 0;
  }

  /** 食材下锅 / 落回锅里时油会猛地滋啦一下 */
  kick(amount = 0.6) {
    this.boost = Math.min(1, Math.max(this.boost, amount));
  }

  update(dt, { sizzle = 0.35, heat = 0, tiltX = 0, tiltY = 0 } = {}) {
    this.boost *= Math.exp(-2.4 * dt);
    this.sizzle += (sizzle - this.sizzle) * (1 - Math.exp(-6 * dt));
    this.uniforms.uTime.value += dt;
    this.uniforms.uSizzle.value = Math.min(1, this.sizzle + this.boost);
    this.uniforms.uHeat.value = heat;
    this.uniforms.uTilt.value.set(tiltX, tiltY);
  }
}
