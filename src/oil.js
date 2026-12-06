import * as THREE from 'three';
import { PAN_INNER_R } from './wokBuilder.js';

/**
 * 锅里的油：贴锅底的一层薄油膜 + 只在食材边缘“滋啦滋啦”冒的油泡
 * - 油膜贴着铁锅内壁剖面（与 wokBuilder 的 LatheGeometry 内壁一致），比锅壁高一点避免穿模
 * - 油泡完全程序化，但**只在贴着食材边缘的一圈**炸开（uFoodA/uFoodB 传入每块食材的胶囊体轮廓），
 *   离食材远的锅底几乎没有油泡、也几乎看不出油
 * - 食材在空中时也不消失：按「影子」在原地留一部分油泡（uFoodW 权重），落回锅里再恢复满强度
 * - 荷包蛋的油跟着蛋清真实的不规则轮廓走（uEggR[52] 极坐标边缘半径），不是一个圆
 * - 倾斜时油会往低的一侧流（uTilt）
 */
const OIL_R = PAN_INNER_R - 0.07;
const LIFT = 0.014;
const MAX_FOOD = 26;
const EGG_SEGS = 52;
/** 食材在空中时，原地留下的油泡强度（0 = 完全消失，1 = 跟贴着锅一样） */
const GHOST_W = 0.62;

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
  #define MAX_FOOD ${MAX_FOOD}
  uniform float uTime;
  uniform float uSizzle;
  uniform vec2 uTilt;
  uniform float uRadius;
  uniform int uCount;
  uniform vec4 uFoodA[MAX_FOOD]; // xy = 中心，zw = 长轴方向
  uniform vec2 uFoodB[MAX_FOOD]; // x = 半宽，y = 线段半长
  uniform float uFoodW[MAX_FOOD]; // 该食材的油泡权重：贴着锅 = 1，在空中 = GHOST_W
  uniform float uEggOn;
  uniform float uEggW;
  uniform vec2 uEggC;      // 蛋心（锅面坐标）
  uniform vec4 uEggInv;    // 锅面 -> 蛋局部（已除以 scale）
  uniform float uEggSpread;
  uniform float uEggR[${EGG_SEGS}]; // 蛋清每个角度的真实边缘半径
  varying vec2 vP;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  // 荷包蛋轮廓：把锅面坐标换回蛋的局部坐标，按角度在 uEggR[52] 里线性插值出蛋清边缘半径，
  // 返回「到蛋清边缘的距离」（负数 = 在蛋清里面）。油泡就贴着这条真实轮廓滋啦
  float eggDist(vec2 p) {
    vec2 d = p - uEggC;
    vec2 lp = vec2(uEggInv.x * d.x + uEggInv.y * d.y, uEggInv.z * d.x + uEggInv.w * d.y);
    float th = atan(lp.y, lp.x);
    if (th < 0.0) th += 6.28318530718;
    float f = th / 6.28318530718 * ${EGG_SEGS}.0;
    int i0 = int(floor(f));
    float fr = f - float(i0);
    int i1 = i0 + 1;
    if (i1 >= ${EGG_SEGS}) i1 = 0;
    float r = mix(uEggR[i0], uEggR[i1], fr) * uEggSpread;
    return length(lp) - r;
  }

  // 食材场：x = 贴着食材边缘的滋滋带，y = 周围一圈亮油，z = 紧贴边缘的细密泡沫，w = 在食材正下方
  vec4 foodField(vec2 p) {
    float edge = 0.0;
    float halo = 0.0;
    float foam = 0.0;
    float under = 0.0;
    for (int i = 0; i < MAX_FOOD; i++) {
      if (i >= uCount) break;
      vec2 d = p - uFoodA[i].xy;
      float t = clamp(dot(d, uFoodA[i].zw), -uFoodB[i].y, uFoodB[i].y);
      float dist = length(d - uFoodA[i].zw * t) - uFoodB[i].x;
      float w = uFoodW[i];
      edge = max(edge, w * (1.0 - smoothstep(0.0, 0.36, dist)));
      halo = max(halo, w * (1.0 - smoothstep(0.0, 0.72, dist)));
      foam = max(foam, w * (1.0 - smoothstep(0.0, 0.13, dist)));
      // 只有贴着锅的食材才盖住油；空中的食材不该让锅底那圈油消失
      under = max(under, step(0.99, w) * (1.0 - smoothstep(-0.04, 0.02, dist)));
    }
    if (uEggOn > 0.5) {
      float dist = eggDist(p);
      float w = uEggW;
      edge = max(edge, w * (1.0 - smoothstep(0.0, 0.36, dist)));
      halo = max(halo, w * (1.0 - smoothstep(0.0, 0.72, dist)));
      foam = max(foam, w * (1.0 - smoothstep(0.0, 0.13, dist)));
      under = max(under, step(0.99, w) * (1.0 - smoothstep(-0.04, 0.02, dist)));
    }
    return vec4(edge, halo, foam, under);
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
        vec2 c = (o + (vec2(r1, r2) - 0.5) * 0.72 - f) * cell; // 换算成世界单位再比半径
        float life = fract(t * (0.6 + r3 * 0.9) + r1 * 9.0);
        float rad = (0.2 + r3 * 0.2) * cell * (0.35 + life * 0.85);
        float d = length(c);
        // 亮环：外沿 0.88~1.0、内沿 0.6~0.8，中间留出透油的泡心；左上亮、右下暗，像个立体的泡
        float outer = 1.0 - smoothstep(rad * 0.88, rad, d);
        float inner = smoothstep(rad * 0.6, rad * 0.8, d);
        float side = 0.5 + 0.5 * clamp(dot(c / max(d, 1e-4), vec2(-0.6, 0.8)), -1.0, 1.0);
        float ring = outer * inner * (0.45 + 0.55 * side);
        // 左上角的高光点
        float glint = 1.0 - smoothstep(0.0, rad * 0.3, length(c + vec2(0.34, -0.4) * rad));
        float fade = smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.72, 1.0, life));
        float on = step(1.0 - density, r3);
        acc += (ring + glint * 0.85) * fade * on;
      }
    }
    return acc;
  }

  void main() {
    vec2 p = vP - uTilt * 0.42; // 油往低的一侧流
    float r = length(p) / uRadius;
    float rim = 1.0 - smoothstep(0.66, 1.0, r);
    vec4 ff = foodField(p);
    float near = ff.x;
    float halo = ff.y;
    float foamBand = ff.z;
    float under = ff.w;

    // 锅底本来就有一层油：食材全被颠到空中时也看得见（只是不冒泡）
    float pool = 1.0 - smoothstep(0.5, 0.96, r);

    // 油膜：锅心一层薄油，靠近食材再亮一圈；离食材远的地方油很少
    vec3 oil = mix(vec3(1.0, 0.9, 0.56), vec3(0.99, 0.76, 0.24), max(halo, pool * 0.75));
    float alpha = (0.2 * pool + 0.19 * halo + 0.13 * near) * rim;

    // 油面高光（跟着倾斜走）
    vec2 q = p - vec2(-0.5, 0.45) - uTilt * 0.8;
    float soft = exp(-dot(q, q) * 1.1);
    float w1 = sin(p.x * 2.6 + p.y * 1.3 + uTime * 1.1);
    float w2 = sin(p.x * -1.9 + p.y * 3.1 - uTime * 0.8);
    float ripple = smoothstep(0.6, 1.0, w1 * w2 * 0.5 + 0.5);
    float spec = clamp(soft * 0.4 + ripple * 0.25, 0.0, 1.0) * (0.35 + 0.65 * max(halo, pool * 0.85));
    oil = mix(oil, vec3(1.0, 0.97, 0.82), spec);
    alpha = max(alpha, spec * 0.4 * rim);

    // 紧贴食材边缘的一圈细泡（滋滋的泡沫边，越吵越亮）
    float shimmer = 0.5 + 0.5 * sin(p.x * 34.0 + uTime * 9.0) * sin(p.y * 37.0 - uTime * 7.0);
    float foam = foamBand * (0.3 + 0.7 * shimmer) * (0.45 + 0.55 * uSizzle);
    oil = mix(oil, vec3(1.0, 0.98, 0.9), foam * 0.7);
    alpha = max(alpha, foam * 0.75);

    // 油泡：只在食材边缘滋啦（极细的泡沫 + 细泡 + 偶尔一个大泡）
    float density = clamp(near * 1.15 * (0.5 + 0.42 * uSizzle) + 0.02 * halo + 0.11 * pool * (1.0 - near), 0.0, 0.9);
    float b = bubbleLayer(p + 1.9, 0.1, 9.0, uTime * 2.6, density) * 0.85
            + bubbleLayer(p, 0.2, 1.0, uTime * 1.7, density) * 1.0
            + bubbleLayer(p + 3.7, 0.34, 5.0, uTime * 1.15, density * 0.6);
    b = clamp(b, 0.0, 1.0) * rim;
    oil = mix(oil, vec3(1.0, 0.99, 0.95), clamp(b, 0.0, 1.0) * 0.9);
    alpha = max(alpha, clamp(b, 0.0, 1.0) * 0.86);

    // 食材正下方不画油：半透明的蛋清会被油染色，保留食材原本的色泽
    alpha *= 1.0 - under;

    gl_FragColor = vec4(oil, alpha);
  }
`;

export class PanOil {
  constructor() {
    this.foodA = [];
    this.foodB = [];
    this.foodW = new Float32Array(MAX_FOOD).fill(1);
    for (let i = 0; i < MAX_FOOD; i++) {
      this.foodA.push(new THREE.Vector4());
      this.foodB.push(new THREE.Vector2());
    }
    this.uniforms = {
      uTime: { value: 0 },
      uSizzle: { value: 0.35 },
      uTilt: { value: new THREE.Vector2(0, 0) },
      uRadius: { value: OIL_R },
      uCount: { value: 0 },
      uFoodA: { value: this.foodA },
      uFoodB: { value: this.foodB },
      uFoodW: { value: this.foodW },
      uEggOn: { value: 0 },
      uEggW: { value: 1 },
      uEggC: { value: new THREE.Vector2() },
      uEggInv: { value: new THREE.Vector4(1, 0, 0, 1) },
      uEggSpread: { value: 1 },
      uEggR: { value: new Float32Array(EGG_SEGS).fill(1) },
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
    this.mesh.renderOrder = -1; // 先于其它半透明物体（蛋清）绘制，避免盖在食材上
    this.sizzle = 0.35;
    this.boost = 0;
    this._q = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this._m = new THREE.Matrix4();
  }

  /** 食材下锅 / 落回锅里时油会猛地滋啦一下 */
  kick(amount = 0.6) {
    this.boost = Math.min(1, Math.max(this.boost, amount));
  }

  update(dt, { sizzle = 0.35, tiltX = 0, tiltY = 0, items = null } = {}) {
    this.boost *= Math.exp(-2.4 * dt);
    this.sizzle += (sizzle - this.sizzle) * (1 - Math.exp(-6 * dt));
    this.uniforms.uTime.value += dt;
    this.uniforms.uSizzle.value = Math.min(1, this.sizzle + this.boost);
    this.uniforms.uTilt.value.set(tiltX, tiltY);

    // 把食材轮廓传给着色器：贴着锅的满强度，空中的按「影子」留一部分油泡在原地
    let k = 0;
    let eggOn = 0;
    if (items) {
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.dropped) continue;
        const w = it.airborne ? GHOST_W : 1;
        this._q.setFromEuler(it.rot);

        if (it.kind === 'egg') {
          // 荷包蛋：传真实轮廓（52 个角度的蛋清边缘半径）+ 锅面→蛋局部的逆变换
          if (!it.fluid || !it.fluid.radii) continue;
          const e = this._m.makeRotationFromQuaternion(this._q).elements; // 列主序
          const m00 = e[0];
          const m01 = e[4];
          const m10 = e[1];
          const m11 = e[5];
          let det = m00 * m11 - m01 * m10;
          if (Math.abs(det) < 0.3) det = det < 0 ? -0.3 : 0.3; // 蛋侧立时别把轮廓压成一条线
          const sc = it.scale || 1;
          this.uniforms.uEggC.value.set(it.pos.x, it.pos.y);
          this.uniforms.uEggInv.value.set(m11 / det / sc, -m01 / det / sc, -m10 / det / sc, m00 / det / sc);
          this.uniforms.uEggR.value = it.fluid.radii;
          const spread = it.uniforms && it.uniforms.uSpread ? it.uniforms.uSpread.value : 1;
          this.uniforms.uEggSpread.value = Math.min(1.2, Math.max(0.5, Number.isFinite(spread) ? spread : 1));
          this.uniforms.uEggW.value = w;
          eggOn = 1;
          continue;
        }

        if (k >= MAX_FOOD) continue;
        let hw;
        let hl;
        hw = it.halfW ?? it.radius ?? 0.3;
        hl = it.halfL ?? it.radius ?? 0.3;
        // 长轴方向 = 局部 X 轴（鱼身沿 X 建模；翻面后自动镜像）
        this._v.set(1, 0, 0).applyQuaternion(this._q);
        const len = Math.hypot(this._v.x, this._v.y) || 1;
        this.foodA[k].set(it.pos.x, it.pos.y, this._v.x / len, this._v.y / len);
        this.foodB[k].set(hw, Math.max(0, hl - hw));
        this.foodW[k] = w;
        k += 1;
      }
    }
    this.uniforms.uEggOn.value = eggOn;
    this.uniforms.uCount.value = k;
  }
}
