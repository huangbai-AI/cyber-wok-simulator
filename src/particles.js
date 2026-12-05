import * as THREE from 'three';
import { getPanFloorZ } from './wokBuilder.js';

/**
 * 锅内轻量粒子系统（零外部贴图、纯 CPU 池化更新）：
 * 1. 油星（additive）：食材下锅 / 落锅瞬间从接触点向外飞溅的暖黄白小火星；
 * 2. 焦烟（普通混合）：进入糊锅区间后从锅底升起、半透明灰白、逐渐放大淡出的烟团。
 *
 * 相机固定 90° 正俯视，所以每个粒子就是一个朝 +Z 的小方片（无需 billboard），
 * 不用 THREE.Points 以避开移动端 gl_PointSize 上限。
 */

const SPARK_MAX = 64;
const SMOKE_MAX = 36;

const VERT = /* glsl */ `
  attribute vec4 aColor;
  varying vec4 vColor;
  varying vec2 vUv;
  void main() {
    vColor = aColor;
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  varying vec4 vColor;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float soft = smoothstep(1.0, 0.0, d);
    gl_FragColor = vec4(vColor.rgb, vColor.a * soft * soft);
  }
`;

class QuadBatch {
  constructor(max, { blending, depthTest = true }) {
    this.max = max;
    this.count = 0;
    this.positions = new Float32Array(max * 4 * 3);
    this.colors = new Float32Array(max * 4 * 4);
    const uvs = new Float32Array(max * 4 * 2);
    const indices = new Uint16Array(max * 6);

    for (let i = 0; i < max; i++) {
      const v = i * 4;
      uvs.set([0, 0, 1, 0, 1, 1, 0, 1], v * 2);
      indices.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
    }

    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.colors, 4);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('aColor', this.colAttr);
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.setDrawRange(0, 0);

    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      depthTest,
      blending,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
  }

  begin() {
    this.count = 0;
  }

  push(x, y, z, size, r, g, b, a) {
    if (this.count >= this.max) return;
    const i = this.count++;
    const p = this.positions;
    const c = this.colors;
    const h = size * 0.5;
    const o = i * 12;
    p[o] = x - h;
    p[o + 1] = y - h;
    p[o + 2] = z;
    p[o + 3] = x + h;
    p[o + 4] = y - h;
    p[o + 5] = z;
    p[o + 6] = x + h;
    p[o + 7] = y + h;
    p[o + 8] = z;
    p[o + 9] = x - h;
    p[o + 10] = y + h;
    p[o + 11] = z;

    const co = i * 16;
    for (let k = 0; k < 4; k++) {
      c[co + k * 4] = r;
      c[co + k * 4 + 1] = g;
      c[co + k * 4 + 2] = b;
      c[co + k * 4 + 3] = a;
    }
  }

  /** 沿 (dx, dy) 方向拉长的方片（油星拖尾用）：dx/dy 需为单位向量 */
  pushStreak(x, y, z, halfLen, halfWid, dx, dy, r, g, b, a) {
    if (this.count >= this.max) return;
    const i = this.count++;
    const p = this.positions;
    const c = this.colors;
    const ax = dx * halfLen;
    const ay = dy * halfLen;
    const bx = -dy * halfWid;
    const by = dx * halfWid;
    const o = i * 12;
    p[o] = x - ax - bx;
    p[o + 1] = y - ay - by;
    p[o + 2] = z;
    p[o + 3] = x + ax - bx;
    p[o + 4] = y + ay - by;
    p[o + 5] = z;
    p[o + 6] = x + ax + bx;
    p[o + 7] = y + ay + by;
    p[o + 8] = z;
    p[o + 9] = x - ax + bx;
    p[o + 10] = y - ay + by;
    p[o + 11] = z;

    const co = i * 16;
    for (let k = 0; k < 4; k++) {
      c[co + k * 4] = r;
      c[co + k * 4 + 1] = g;
      c[co + k * 4 + 2] = b;
      c[co + k * 4 + 3] = a;
    }
  }

  end() {
    this.mesh.geometry.setDrawRange(0, this.count * 6);
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  clear() {
    this.count = 0;
    this.mesh.geometry.setDrawRange(0, 0);
  }
}

export class PanParticles {
  constructor() {
    this.root = new THREE.Group();

    this.sparks = [];
    for (let i = 0; i < SPARK_MAX; i++) {
      this.sparks.push({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0.06 });
    }
    this.smokes = [];
    for (let i = 0; i < SMOKE_MAX; i++) {
      this.smokes.push({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0.3, grow: 0.5, heat: 0 });
    }

    this.sparkBatch = new QuadBatch(SPARK_MAX, { blending: THREE.AdditiveBlending });
    this.smokeBatch = new QuadBatch(SMOKE_MAX, { blending: THREE.NormalBlending });
    this.smokeBatch.mesh.renderOrder = 19;
    this.root.add(this.smokeBatch.mesh, this.sparkBatch.mesh);

    this.smokeLevel = 0;
    this.smokeCarry = 0;
    this.sparkCursor = 0;
    this.smokeCursor = 0;
  }

  /** 油星飞溅：count 颗，从 (x, y, z) 向外向上喷出 */
  burstSparks(x, y, z, count = 8, power = 1) {
    for (let n = 0; n < count; n++) {
      const p = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % SPARK_MAX;
      const a = Math.random() * Math.PI * 2;
      const sp = (0.7 + Math.random() * 1.6) * power;
      p.alive = true;
      p.x = x + Math.cos(a) * 0.05;
      p.y = y + Math.sin(a) * 0.05;
      p.z = z;
      p.vx = Math.cos(a) * sp;
      p.vy = Math.sin(a) * sp;
      p.vz = (1.4 + Math.random() * 2.4) * power;
      p.max = 0.22 + Math.random() * 0.26;
      p.life = p.max;
      p.size = 0.095 + Math.random() * 0.08;
    }
  }

  /** 设置焦烟强度（0 = 不冒烟，1 = 浓烟） */
  setSmokeLevel(level) {
    this.smokeLevel = Math.max(0, Math.min(1, level));
  }

  /** 从指定位置（正在焦糊的食材）升起一缕焦烟，heat 越高越黑越浓 */
  emitSmokeAt(x, y, z, heat = 0.6) {
    const p = this.smokes[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % SMOKE_MAX;
    p.alive = true;
    p.x = x + (Math.random() - 0.5) * 0.14;
    p.y = y + (Math.random() - 0.5) * 0.14;
    p.z = z + 0.06;
    p.vx = (Math.random() - 0.5) * 0.2;
    p.vy = (Math.random() - 0.5) * 0.2;
    p.vz = 0.5 + Math.random() * 0.4;
    p.max = 0.95 + Math.random() * 0.5;
    p.life = p.max;
    p.size = 0.2 + Math.random() * 0.12;
    p.grow = 0.5 + Math.random() * 0.3;
    p.heat = Math.max(0.2, Math.min(1, heat));
  }

  clear() {
    for (const p of this.sparks) p.alive = false;
    for (const p of this.smokes) p.alive = false;
    this.smokeLevel = 0;
    this.smokeCarry = 0;
    this.sparkBatch.clear();
    this.smokeBatch.clear();
  }

  _spawnSmoke() {
    const p = this.smokes[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % SMOKE_MAX;
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 1.75;
    p.alive = true;
    p.x = Math.cos(a) * r;
    p.y = Math.sin(a) * r;
    p.z = getPanFloorZ(r) + 0.06;
    p.vx = (Math.random() - 0.5) * 0.28;
    p.vy = (Math.random() - 0.5) * 0.28;
    p.vz = 0.45 + Math.random() * 0.4;
    p.max = 1.1 + Math.random() * 0.6;
    p.life = p.max;
    p.size = 0.26 + Math.random() * 0.16;
    p.grow = 0.55 + Math.random() * 0.35;
    p.heat = this.smokeLevel;
  }

  update(dt) {
    const step = Math.min(dt, 0.05);

    // 焦烟按强度持续发射
    if (this.smokeLevel > 0.02) {
      this.smokeCarry += this.smokeLevel * 13 * step;
      while (this.smokeCarry >= 1) {
        this.smokeCarry -= 1;
        this._spawnSmoke();
      }
    } else {
      this.smokeCarry = 0;
    }

    this.sparkBatch.begin();
    for (const p of this.sparks) {
      if (!p.alive) continue;
      p.life -= step;
      if (p.life <= 0) {
        p.alive = false;
        continue;
      }
      p.vz -= 7.5 * step;
      p.vx *= Math.exp(-3.2 * step);
      p.vy *= Math.exp(-3.2 * step);
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.z += p.vz * step;
      const k = p.life / p.max;
      const size = p.size * (0.5 + 0.5 * k);
      const speed = Math.hypot(p.vx, p.vy);
      if (speed > 0.35) {
        // 飞得快时沿速度方向拉出拖尾，头部仍留在当前位置
        const dx = p.vx / speed;
        const dy = p.vy / speed;
        const stretch = Math.min(2.6, 1 + speed * 0.5);
        const halfLen = size * 0.5 * stretch;
        this.sparkBatch.pushStreak(
          p.x - dx * (halfLen - size * 0.5),
          p.y - dy * (halfLen - size * 0.5),
          p.z,
          halfLen,
          size * 0.34,
          dx,
          dy,
          1.0,
          0.86,
          0.46,
          0.95 * k
        );
      } else {
        this.sparkBatch.push(p.x, p.y, p.z, size, 1.0, 0.86, 0.46, 0.95 * k);
      }
    }
    this.sparkBatch.end();

    this.smokeBatch.begin();
    for (const p of this.smokes) {
      if (!p.alive) continue;
      p.life -= step;
      if (p.life <= 0) {
        p.alive = false;
        continue;
      }
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.z += p.vz * step;
      p.size += p.grow * step;
      const t = 1 - p.life / p.max;
      // 先淡入再淡出
      const fade = Math.min(1, t * 5) * (1 - t);
      const shade = 0.9 - p.heat * 0.16;
      this.smokeBatch.push(
        p.x,
        p.y,
        p.z,
        p.size,
        shade,
        shade * 0.985,
        shade * 0.96,
        (0.2 + p.heat * 0.2) * fade
      );
    }
    this.smokeBatch.end();
  }
}
