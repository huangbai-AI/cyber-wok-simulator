/**
 * 荷包蛋生蛋液「融球场」流体（CPU 侧）：
 * - 用少量融球（metaball）粒子描述蛋清池：核心球 + 环绕球跟随蛋黄，液舌球可被倾斜推向下坡；
 * - 每帧沿 52 个角度从蛋黄位置向外步进，找到场值跌破阈值的首个交点，得到真实的自由轮廓（可淌出液舌）；
 * - 熟度到位后调用 settle() 冻结全部球位，把流淌出的形状永久“冻住”；
 * - 轮廓会被精确夹在锅壁圆内（射线与锅壁求交），蛋液绝不会爬上锅壁。
 *
 * 场函数使用紧支撑核 (1 - (d/R)^2)^3：轮廓被球的影响半径严格界定，
 * 不会像 1/d^2 那样无限拖尾导致蛋清无限摊开。
 * 流动以「面积守恒 + 邻球排斥 + 弱向心」维持蛋清池不散不塌，流过的地方基本不回弹（真实粘稠液体）。
 */

export const EGG_SEGS = 52;

const FIELD_THRESHOLD = 0.5;
const RAY_STEPS = 26;
/** 蛋清轮廓到蛋黄的最小距离（保证蛋黄始终被蛋白裹住） */
const YOLK_GUARD = 0.52;

function makeBall(x, y, R, w, role) {
  return { x, y, vx: 0, vy: 0, R, w, role };
}

/** 稳定的伪随机（同一 seed 每次结果一致，保证自动化测试可复现） */
function rand(seed, i) {
  const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

export function createEggFluid({ seed = 0 } = {}) {
  const balls = [];
  // 1 个核心球（厚蛋白池中心）
  balls.push(makeBall(0.0, 0.0, 1.2, 1.0, 'core'));

  // 6 个环绕球：围成基础蛋清池（半径/权重带差异，形成不规则有机轮廓）
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + seed * 0.7 + (rand(seed, i) - 0.5) * 0.5;
    const d = 0.42 + rand(seed, i + 10) * 0.2;
    balls.push(makeBall(Math.cos(a) * d, Math.sin(a) * d, 0.74 + rand(seed, i + 20) * 0.2, 0.5, 'ring'));
  }

  // 8 个液舌球：可被倾斜推向下坡，形成自由液舌
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.35 + seed * 0.45 + (rand(seed, i + 30) - 0.5) * 0.55;
    const d = 0.68 + rand(seed, i + 40) * 0.26;
    balls.push(makeBall(Math.cos(a) * d, Math.sin(a) * d, 0.58 + rand(seed, i + 50) * 0.18, 0.4, 'tongue'));
  }

  const radii = new Float32Array(EGG_SEGS);
  const smoothed = new Float32Array(EGG_SEGS);
  let settled = false;
  let meanRadius = 1.0;
  let targetMean = 1.0;
  let centroidX = 0;
  let centroidY = 0;
  let lastCx = 0;
  let lastCy = 0;
  let lastWall = { cx: 0, cy: 0, r: 99 };

  function fieldAt(x, y) {
    let f = 0;
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      const dx = x - b.x;
      const dy = y - b.y;
      const q = (dx * dx + dy * dy) / (b.R * b.R);
      if (q >= 1) continue;
      const k = 1 - q;
      f += b.w * k * k * k;
    }
    return f;
  }

  /** 射线（原点 c，方向 d）与锅壁圆求交，返回不越过锅壁的最大步长 */
  function wallLimit(cx, cy, dx, dy) {
    const wx = cx - lastWall.cx;
    const wy = cy - lastWall.cy;
    const b = wx * dx + wy * dy;
    const c = wx * wx + wy * wy - lastWall.r * lastWall.r;
    if (c >= 0) return 0.05; // 蛋心已在锅外（异常保护）
    const disc = b * b - c;
    if (disc <= 0) return 0.05;
    return Math.max(0.05, -b + Math.sqrt(disc));
  }

  function solveOutline(cx, cy, rayMax) {
    let sum = 0;
    for (let s = 0; s < EGG_SEGS; s++) {
      const a = (s / EGG_SEGS) * Math.PI * 2;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      const limit = Math.min(rayMax, wallLimit(cx, cy, dx, dy));
      const startR = 0.02;
      let prevR = startR;
      let prevF = fieldAt(cx + dx * prevR, cy + dy * prevR);
      let found = limit;

      if (prevF >= FIELD_THRESHOLD) {
        for (let k = 1; k <= RAY_STEPS; k++) {
          const t = k / RAY_STEPS;
          // 前段密、后段疏，保证液舌尖端也有足够分辨率
          const r = startR + (limit - startR) * (t * t * 0.6 + t * 0.4);
          const f = fieldAt(cx + dx * r, cy + dy * r);
          if (f < FIELD_THRESHOLD) {
            const k2 = (prevF - FIELD_THRESHOLD) / Math.max(1e-5, prevF - f);
            found = prevR + (r - prevR) * k2;
            break;
          }
          prevR = r;
          prevF = f;
        }
      } else {
        found = startR;
      }
      // 蛋清永远要把蛋黄裹住：上坡一侧再薄也不能薄过蛋黄
      const guarded = Math.max(found, YOLK_GUARD);
      radii[s] = guarded;
      sum += guarded;
    }
    meanRadius = sum / EGG_SEGS;

    // 相邻角度平滑，避免轮廓锯齿
    for (let s = 0; s < EGG_SEGS; s++) {
      const p = radii[(s + EGG_SEGS - 1) % EGG_SEGS];
      const c = radii[s];
      const n = radii[(s + 1) % EGG_SEGS];
      smoothed[s] = p * 0.22 + c * 0.56 + n * 0.22;
    }
    radii.set(smoothed);
  }

  /**
   * 推进流体。
   * @param {number} dt 帧时间（秒）
   * @param {number} tiltX 倾斜 X（-1~1，向右为正）
   * @param {number} tiltY 倾斜 Y（-1~1，屏幕向上为正）
   * @param {number} fluidity 1=完全生液，0=已凝固
   * @param {number} wallCx 锅心在蛋局部坐标中的 X
   * @param {number} wallCy 锅心在蛋局部坐标中的 Y
   * @param {number} wallR 锅内壁半径（蛋液不得越过）
   * @param {number} cx 蛋黄（射线原点）局部 X
   * @param {number} cy 蛋黄（射线原点）局部 Y
   */
  function step(dt, tiltX, tiltY, fluidity, wallCx = 0, wallCy = 0, wallR = 1.94, cx = 0, cy = 0) {
    lastCx = cx;
    lastCy = cy;
    lastWall = { cx: wallCx, cy: wallCy, r: wallR };
    const rayMax = 2.6;

    if (settled || fluidity <= 0.02) {
      solveOutline(cx, cy, rayMax);
      return;
    }

    const h = Math.min(dt, 0.033);
    const gx = tiltX;
    const gy = -tiltY;

    // 蛋清池质心
    let mx = 0;
    let my = 0;
    for (let i = 0; i < balls.length; i++) {
      mx += balls[i].x;
      my += balls[i].y;
    }
    mx /= balls.length;
    my /= balls.length;
    centroidX = mx;
    centroidY = my;

    // 面积守恒：摊得比初始面积大就向内收，塌得比初始小就向外撑
    const areaErr = meanRadius - targetMean;

    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      let ax = 0;
      let ay = 0;

      // 1. 重力沿坡分量：液舌球最敏感，核心球几乎不动
      const gravityGain = b.role === 'tongue' ? 4.4 : b.role === 'ring' ? 0.9 : 0.1;
      ax += gx * gravityGain * fluidity;
      ay += gy * gravityGain * fluidity;

      // 2. 面积守恒（表面张力）：以质心为基准整体收放
      const areaGain = b.role === 'core' ? 0.4 : 2.6;
      ax += (mx - b.x) * areaErr * areaGain;
      ay += (my - b.y) * areaErr * areaGain;

      // 3. 弱向心：蛋清始终裹住蛋黄
      const centering = b.role === 'tongue' ? 0.5 : 0.9;
      ax += (cx - b.x) * centering;
      ay += (cy - b.y) * centering;

      // 4. 邻球排斥：保持蛋清池面积，不塌成一团
      for (let j = 0; j < balls.length; j++) {
        if (i === j) continue;
        const o = balls[j];
        const dx = b.x - o.x;
        const dy = b.y - o.y;
        const d = Math.hypot(dx, dy);
        const minD = (b.R + o.R) * 0.36;
        if (d < minD && d > 1e-4) {
          const push = ((minD - d) / minD) * 6.0;
          ax += (dx / d) * push;
          ay += (dy / d) * push;
        }
      }

      b.vx += ax * h;
      b.vy += ay * h;

      // 5. 粘滞阻尼（蛋清很稠，流过基本不回弹）
      const damp = Math.exp(-(b.role === 'tongue' ? 2.6 : 5.5) * h);
      b.vx *= damp;
      b.vy *= damp;

      b.x += b.vx * h;
      b.y += b.vy * h;
    }

    // 6. 球心夹取：让蛋清在锅壁前自然堆积，而不是被轮廓硬切
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      const dx = b.x - wallCx;
      const dy = b.y - wallCy;
      const d = Math.hypot(dx, dy);
      const limit = Math.max(0.12, wallR - b.R * 0.46);
      if (d > limit) {
        const nx = dx / d;
        const ny = dy / d;
        b.x = wallCx + nx * limit;
        b.y = wallCy + ny * limit;
        const vn = b.vx * nx + b.vy * ny;
        if (vn > 0) {
          b.vx -= vn * nx;
          b.vy -= vn * ny;
        }
      }
    }

    solveOutline(cx, cy, rayMax);
  }

  /** 凝固：锁住当前球位，形状永久定型 */
  function settle() {
    settled = true;
    for (let i = 0; i < balls.length; i++) {
      balls[i].vx = 0;
      balls[i].vy = 0;
    }
    solveOutline(lastCx, lastCy, 2.6);
  }

  // 初始轮廓，并把它记为面积守恒的目标值
  lastWall = { cx: 0, cy: 0, r: 99 };
  solveOutline(0, 0, 2.6);
  targetMean = meanRadius;

  return {
    balls,
    radii,
    step,
    settle,
    get settled() {
      return settled;
    },
    get meanRadius() {
      return meanRadius;
    },
    get centroidX() {
      return centroidX;
    },
    get centroidY() {
      return centroidY;
    },
    /** 轮廓最远伸展（用于调试与测试） */
    get reach() {
      let m = 0;
      for (let s = 0; s < EGG_SEGS; s++) if (radii[s] > m) m = radii[s];
      return m;
    },
  };
}
