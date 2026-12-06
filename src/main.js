import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import './style.css';
import { sound } from './audio.js';
import { buildWokRig, PAN_CENTER_Y } from './wokBuilder.js';
import { LevelManager, LEVEL_META } from './levels.js';
import { WokInputController } from './sensors.js';
import { PanParticles } from './particles.js';
import { PanOil } from './oil.js';
import { installCheatSwipe, CHEAT_SWIPE } from './cheat.js';

const appEl = document.getElementById('app');
const dangerBgEl = document.getElementById('danger-bg');
const themeColorMeta = document.querySelector('meta[name="theme-color"]');
const canvas = document.getElementById('scene');
const counterEl = document.getElementById('counter');
const subStatusEl = document.getElementById('sub-status');
const scoreBadgeEl = document.getElementById('score-badge');
/** 得分徽标（2026-12-06 起状态条只留一句短话，徽标已从 DOM 移除，这里做空保护） */
const setScoreBadge = (v) => {
  if (scoreBadgeEl) scoreBadgeEl.textContent = `得分 ${v}`;
};
const calibrateBtn = document.getElementById('calibrate-btn');
const floatLayerEl = document.getElementById('float-layer');
const toastEl = document.getElementById('toast');
const bottomBarEl = document.getElementById('bottom-bar');
const handleZone = document.getElementById('handle-zone');
const dots = Array.from(document.querySelectorAll('.dot'));
const victoryOverlay = document.getElementById('victory-overlay');
const victoryScoreEl = document.getElementById('victory-score');
const victoryStatsEl = document.getElementById('victory-stats');
const replayBtn = document.getElementById('replay-btn');

// 1. 极致低延迟轻量化渲染器（手机端锁满帧，消除画面排队延迟）
const isMobile =
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(pointer: coarse)').matches;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: !isMobile,
  alpha: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

const camera = new THREE.PerspectiveCamera(31, 1, 0.5, 40);
camera.position.set(0, -0.45, 16.5);
camera.lookAt(0, -0.45, 0);

// 2. 柔光三点照明（1024 软阴影保证手机端锁满帧零延迟）
const hemiLight = new THREE.HemisphereLight(0xfffdf5, 0x8bb07c, 0.95);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfff9ee, 1.45);
keyLight.position.set(-2.6, 3.8, 10.5);
keyLight.castShadow = true;
const shadowRes = isMobile ? 512 : 1024;
keyLight.shadow.mapSize.set(shadowRes, shadowRes);
keyLight.shadow.camera.near = 2;
keyLight.shadow.camera.far = 22;
keyLight.shadow.camera.left = -4.5;
keyLight.shadow.camera.right = 4.5;
keyLight.shadow.camera.top = 5.5;
keyLight.shadow.camera.bottom = -6.5;
keyLight.shadow.bias = -0.0006;
keyLight.shadow.radius = 3.5;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0xd9f2ff, 0.38);
rimLight.position.set(4.5, -2.5, 6);
scene.add(rimLight);

const bgShadowPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(18, 24),
  new THREE.ShadowMaterial({ color: 0x3b5930, opacity: 0.16 })
);
bgShadowPlane.position.set(0, -0.5, -0.68);
bgShadowPlane.receiveShadow = true;
scene.add(bgShadowPlane);

// 3. 3D 铁锅与长木柄
const { wokGroup, setGripped } = buildWokRig();
scene.add(wokGroup);

// 锅里的油：贴锅底的油膜 + 滋啦冒泡（挂在锅上，跟着锅一起颠）
const oil = new PanOil();
wokGroup.add(oil.mesh);

const wokAnim = {
  kickY: 0,
  kickZ: 0,
  kickPitch: 0,
  tiltX: 0,
  tiltY: 0,
  targetTiltX: 0,
  targetTiltY: 0,
};

let toastTimer = null;
let inHeatWarning = false;
let lastChromeHex = '#a8cb97';

function syncChromeColor(redAlpha) {
  const t = Math.max(0, Math.min(1, redAlpha));
  const r = Math.round(168 + (229 - 168) * t);
  const g = Math.round(203 + (37 - 203) * t);
  const b = Math.round(151 + (26 - 151) * t);
  const hex =
    '#' +
    r.toString(16).padStart(2, '0') +
    g.toString(16).padStart(2, '0') +
    b.toString(16).padStart(2, '0');
  if (hex === lastChromeHex) return;
  lastChromeHex = hex;
  document.documentElement.style.backgroundColor = hex;
  document.body.style.backgroundColor = hex;
  if (themeColorMeta) themeColorMeta.setAttribute('content', hex);
}

// 顶部大数字火候配色：第二/三关用绿 -> 黄 -> 红表达火候，第一关保持白色立体数字
let lastNumberTint = '';

function tintBigNumber(ratio) {
  if (levels.kind === 'egg') {
    if (lastNumberTint !== '') {
      counterEl.style.color = '';
      counterEl.style.textShadow = '';
      lastNumberTint = '';
    }
    return;
  }
  const t = Math.max(0, Math.min(1, ratio));
  const hue = Math.round(130 - 130 * t);
  const key = String(hue);
  if (key === lastNumberTint) return;
  lastNumberTint = key;
  const layers = [1, 2, 3]
    .map((i) => `0 ${i}px 0 hsl(${hue}, 72%, ${52 - i * 6}%)`)
    .join(', ');
  counterEl.style.color = `hsl(${hue}, 78%, 52%)`;
  counterEl.style.textShadow = `${layers}, 0 6px 12px rgba(58, 86, 48, 0.22), 0 1px 3px rgba(58, 86, 48, 0.14)`;
}

/**
 * 底部唯一信息条的显示规则：
 * - 有提示消息（引导 / 脱锅 / 翻早 / 快糊了 / 失败 / 过关）→ 整条显示消息，进度条让位
 * - 消息到期或被清除 → 回到关卡进度（做好 x/y · 焦糊 · 得分 · 校准）
 * - duration = 0 的消息（失败、快糊了）常驻，直到下一条消息或手动清除
 */
function showToast(text, type = '', duration = 2600) {
  toastEl.textContent = text;
  toastEl.className = `toast visible ${type}`.trim();
  bottomBarEl.classList.add('msg');
  clearTimeout(toastTimer);
  if (duration > 0) {
    toastTimer = setTimeout(() => {
      hideToast();
    }, duration);
  }
}

function hideToast() {
  clearTimeout(toastTimer);
  toastEl.classList.remove('visible', 'danger');
  bottomBarEl.classList.remove('msg');
}

function updateHUD(hud, pop = false) {
  counterEl.textContent = hud.bigNumber;
  subStatusEl.textContent = hud.subStatus;
  setScoreBadge(hud.score);
  if (pop) {
    counterEl.classList.remove('pop');
    void counterEl.offsetWidth;
    counterEl.classList.add('pop');
    setTimeout(() => counterEl.classList.remove('pop'), 180);
  }
}

/** 把 3D 锅内坐标投影到屏幕，在掉出锅沿处弹红色扣分飘字 */
function spawnFloatScore(text, isMinus, worldX = 0, worldY = 0) {
  const v = new THREE.Vector3(worldX, PAN_CENTER_Y + worldY, 0.2);
  v.project(camera);
  const px = Math.max(48, Math.min(window.innerWidth - 48, (v.x * 0.5 + 0.5) * window.innerWidth));
  const py = Math.max(110, Math.min(window.innerHeight - 120, (-v.y * 0.5 + 0.5) * window.innerHeight));

  const el = document.createElement('div');
  el.className = `score-float ${isMinus ? 'minus' : 'plus'}`;
  el.textContent = text;
  el.style.left = `${px}px`;
  el.style.top = `${py}px`;
  floatLayerEl.appendChild(el);
  setTimeout(() => el.remove(), 1120);
}

/**
 * 翻面成功「PERFECT」弹出效果：一圈扩散的金环 + 大字弹出 + 油星爆一下
 * big = 过关时的大号版本（更大、更久）
 */
function spawnPerfectPop(worldX = 0, worldY = 0.15, combo = 1, big = false) {
  const v = new THREE.Vector3(worldX, PAN_CENTER_Y + worldY, 0.2);
  v.project(camera);
  const px = Math.max(70, Math.min(window.innerWidth - 70, (v.x * 0.5 + 0.5) * window.innerWidth));
  const py = Math.max(120, Math.min(window.innerHeight - 140, (-v.y * 0.5 + 0.5) * window.innerHeight));

  const ring = document.createElement('div');
  ring.className = `perfect-ring${big ? ' big' : ''}`;
  ring.style.left = `${px}px`;
  ring.style.top = `${py}px`;
  floatLayerEl.appendChild(ring);
  setTimeout(() => ring.remove(), big ? 900 : 620);

  const el = document.createElement('div');
  el.className = `perfect-pop${big ? ' big' : ''}`;
  el.textContent = big ? '完美出锅' : combo > 1 ? `PERFECT ×${combo}` : 'PERFECT';
  el.style.left = `${px}px`;
  el.style.top = `${py}px`;
  floatLayerEl.appendChild(el);
  setTimeout(() => el.remove(), big ? 1500 : 1000);
}

function syncDots(activeIdx) {
  dots.forEach((dot, i) => {
    dot.classList.toggle('active', i === activeIdx);
    dot.classList.toggle('cleared', levels.clearedLevels.has(i));
  });
}

let autoAdvanceTimer = null;
let lastPenaltyFloatAt = 0;

// 4. 三关 3D 玩法引擎
const particles = new PanParticles();
scene.add(particles.root);

const levels = new LevelManager(scene, {
  onLevelWillLoad() {
    particles.clear();
    sound.setSmokeHiss(0);
    oil.sizzle = 0.3;
    oil.boost = 0;
  },
  onLevelChange(idx, hud) {
    clearTimeout(autoAdvanceTimer);
    victoryOverlay.classList.add('hidden');
    inHeatWarning = false;
    dangerBgEl.style.opacity = '0';
    dangerBgEl.classList.remove('pulsing');
    appEl.classList.remove('danger-mode');
    syncChromeColor(0);
    tintBigNumber(0);
    syncDots(idx);
    updateHUD(hud, true);
    const meta = LEVEL_META[idx];
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const tip = isTouch ? meta.hint : `${meta.hint} · 上滑/空格颠锅`;
    showToast(tip, '', 3200);
  },
  onIngredientDropIn() {
    sound.playCrackDrop(levels.kind);
    oil.kick(0.85);
    // 下锅瞬间的热油飞溅（鱼块 / 米粒按 1/3 抽样，避免过量）
    const stride = levels.items.length > 20 ? 3 : 1;
    for (let i = 0; i < levels.items.length; i += stride) {
      const it = levels.items[i];
      particles.burstSparks(it.pos.x, it.pos.y, it.pos.z, 5, 1);
    }
  },
  onIngredientDetached(msg, hud) {
    sound.playUnstick();
    updateHUD(hud, false);
    if (!inHeatWarning) {
      // 定型后约 1 秒就会粘成一片，提示别挡着锅巴提示
      showToast(msg, 'good', 1300);
    }
  },
  onStickyHint(msg) {
    sound.playGrip();
    showToast(msg, 'warn', 1600);
  },
  onCrustFormed(hud) {
    sound.playUnstick();
    updateHUD(hud, false);
    if (!inHeatWarning) {
      showToast('煎出锅巴！粘成一片，可以整个翻', 'good', 2600);
    }
  },
  onCrustFlipDud(msg, hud) {
    sound.playGrip();
    updateHUD(hud, false);
    if (!inHeatWarning) {
      showToast(msg, 'warn', 1800);
    }
  },
  onEarlyTearFail(msg, hud) {
    sound.playTearFail();
    updateHUD(hud, false);
    showToast(msg, 'warn', 0);
  },
  onProgressUpdate(hud) {
    subStatusEl.textContent = hud.subStatus;
    setScoreBadge(hud.score);
  },
  onScoreBonus(gained, hud) {
    updateHUD(hud, false);
    spawnFloatScore(`+${gained}`, false, 0, 0.6);
  },
  onDropPenalty(penalty, wx, wy, hud) {
    setScoreBadge(hud.score);
    if (scoreBadgeEl) {
      scoreBadgeEl.classList.add('deduct');
      setTimeout(() => scoreBadgeEl.classList.remove('deduct'), 240);
    }

    const now = performance.now();
    if (now - lastPenaltyFloatAt > 120) {
      lastPenaltyFloatAt = now;
      sound.playPenalty();
      spawnFloatScore(`-${penalty}`, true, wx, wy);
    }
  },
  onHeatChange(ratio, isWarning) {
    const charSourceCount = levels.getCharSources().length;
    // 第一关 0.67 起泛红、第二/三关 0.48 起泛红，保证各关警报节奏准确
    const startRatio = levels.kind === 'egg' ? 0.67 : 0.48;
    const span = levels.kind === 'egg' ? 0.3 : 0.44;
    const redAlpha =
      ratio <= startRatio ? 0 : Math.min(0.96, ((ratio - startRatio) / span) * 0.96);
    dangerBgEl.style.opacity = redAlpha.toFixed(3);
    dangerBgEl.classList.toggle('pulsing', isWarning);
    appEl.classList.toggle('danger-mode', redAlpha >= 0.35);
    syncChromeColor(redAlpha);
    tintBigNumber(ratio);

    // 糊锅区间开始冒焦烟，越糊越浓
    const smokeStart = levels.kind === 'egg' ? 0.72 : 0.56;
    const smokeLevel =
      ratio <= smokeStart ? 0 : Math.min(1, (ratio - smokeStart) / (1 - smokeStart));
    // 有正在焦糊的食材时，焦烟主要从食材位置升起（见 animate 里的 emitSmokeAt），锅底随机烟减弱
    particles.setSmokeLevel(charSourceCount > 0 ? smokeLevel * 0.3 : smokeLevel);
    sound.setSmokeHiss(smokeLevel);

    if (isWarning && !inHeatWarning) {
      inHeatWarning = true;
      showToast('快糊了！赶紧翻面！', 'danger', 0);
    } else if (!isWarning && inHeatWarning) {
      inHeatWarning = false;
      hideToast();
    }
  },
  onHeatWarnPulse() {
    sound.playHeatWarn();
  },
  onPerfectFlip(count, wx, wy, combo) {
    sound.playPerfect(combo);
    spawnPerfectPop(wx, wy, combo, false);
    oil.kick(0.7);
    // 翻面成功的油星爆一下（食材多时抽样，避免过量）
    const stride = levels.items.length > 20 ? 3 : 1;
    for (let i = 0; i < levels.items.length; i += stride) {
      const it = levels.items[i];
      if (it.dropped || it.airborne) continue;
      particles.burstSparks(it.pos.x, it.pos.y, it.pos.z, 4, 1);
    }
  },
  onSparkBurst(x, y, z, intensity) {
    particles.burstSparks(x, y, z, Math.round(4 + intensity * 10), 0.8 + intensity * 0.7);
    sound.playSizzleBurst(intensity);
    oil.kick(0.25 + intensity * 0.35);
  },
  onFoodLand() {
    sound.playLand(levels.kind, 0.75);
    oil.kick(0.5);
  },
  onLevelClear(idx, msg, summary) {
    sound.playClear();
    inHeatWarning = false;
    dangerBgEl.style.opacity = '0';
    dangerBgEl.classList.remove('pulsing');
    appEl.classList.remove('danger-mode');
    syncChromeColor(0);
    particles.setSmokeLevel(0);
    sound.setSmokeHiss(0);
    syncDots(idx);
    setScoreBadge(summary.score);
    showToast(msg, 'good', 2000);
    // 过关的强反馈：延后一点，避免和翻面的 PERFECT 叠在一起
    setTimeout(() => spawnPerfectPop(0, 0.1, 1, true), 460);
    clearTimeout(autoAdvanceTimer);
    if (idx < LEVEL_META.length - 1) {
      autoAdvanceTimer = setTimeout(() => {
        levels.loadLevel(idx + 1);
      }, 1350);
    } else {
      autoAdvanceTimer = setTimeout(() => {
        victoryScoreEl.textContent = `${summary.score} 分`;
        victoryStatsEl.textContent = `共颠勺 ${summary.totalTosses} 下 · 掉落 ${summary.totalDrops} 次`;
        victoryOverlay.classList.remove('hidden');
      }, 850);
    }
  },
  onLevelFail(_idx, msg, hud) {
    sound.playFail();
    updateHUD(hud, false);
    showToast(msg, 'warn', 0);
  },
});

// 5. 零延迟体感陀螺仪 + 倾斜滑动 + 触屏/键盘控制器
const input = new WokInputController(handleZone, {
  onGripChange(gripped, isNewPress) {
    sound.unlock();
    setGripped(gripped);
    if (gripped && isNewPress) {
      sound.playGrip();
      if (levels.state === 'failed') {
        input.calibrate();
        levels.loadLevel(levels.levelIndex);
      }
    }
  },
  onTilt(tx, ty) {
    wokAnim.targetTiltX = tx;
    wokAnim.targetTiltY = ty;
    levels.setTilt(tx, ty);
  },
  onToss(power, dirX) {
    sound.unlock();
    if (levels.state === 'failed') {
      levels.loadLevel(levels.levelIndex);
      return;
    }
    if (levels.triggerToss(power, dirX)) {
      sound.playToss(power);
      wokAnim.kickY = 0.25 * power;
      wokAnim.kickZ = 0.36 * power;
      wokAnim.kickPitch = -0.24 * power;
    }
  },
  onPermissionStatus(status) {
    if (status === 'granted') {
      showToast('体感已校准：倾斜滑菜、抬腕颠锅', 'good', 2200);
    } else if (status === 'denied') {
      showToast('体感没授权：设置里打开「动作与方向」', 'warn', 4200);
    } else if (status === 'noevents') {
      showToast('体感没开：用 Safari / Chrome 打开', 'warn', 5200);
    }
  },
});

calibrateBtn.addEventListener('click', () => {
  sound.unlock();
  input.calibrate();
  wokAnim.targetTiltX = 0;
  wokAnim.targetTiltY = 0;
  wokAnim.tiltX = 0;
  wokAnim.tiltY = 0;
  levels.setTilt(0, 0);
  showToast('握姿已校准为水平中心', 'good', 1600);
});

dots.forEach((dot) => {
  dot.addEventListener('click', () => {
    sound.unlock();
    const lv = Number(dot.dataset.level);
    levels.loadLevel(lv);
  });
});

// 测试用作弊：锅柄区之外左右滑直接切关（正式发布时删掉这一段 + cheat.js）
const cheatBadge = document.getElementById('cheat-badge');
if (cheatBadge) cheatBadge.hidden = !CHEAT_SWIPE;
if (CHEAT_SWIPE) {
  installCheatSwipe({
    getLevelCount: () => LEVEL_META.length,
    getLevelIndex: () => levels.levelIndex,
    onSwitch: (next) => {
      sound.unlock();
      levels.loadLevel(next);
      showToast(`测试模式 · 第 ${next + 1} 关 ${LEVEL_META[next].name}`, 'good', 1800);
    },
  });
}

replayBtn.addEventListener('click', () => {
  sound.unlock();
  levels.resetGame();
});

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;

  const isPortrait = h >= w;
  if (isPortrait) {
    const aspect = w / h;
    camera.position.z = aspect < 0.52 ? 17.6 : 16.0;
    camera.position.y = -0.42;
  } else {
    camera.position.z = 14.8;
    camera.position.y = -0.55;
  }
  camera.lookAt(0, camera.position.y, 0);
  camera.updateProjectionMatrix();
}

window.addEventListener('resize', resize);
resize();
levels.loadLevel(0);

// 任何一次交互都尝试解锁音频（浏览器要求在用户手势里 resume；iOS 切后台回来会再次 suspended）
['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach((evt) => {
  window.addEventListener(evt, () => sound.unlock(), { passive: true });
});
// 页面重新可见时也补一次
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') sound.unlock();
});

// 6. 零滞后主循环
let prevTime = performance.now();
let smokeSourceCarry = 0;
let sizzleCarry = 0;
function animate(now) {
  requestAnimationFrame(animate);
  // 注意：首帧的 rAF 时间戳可能早于初始化结束时取的 prevTime（初始化阻塞了 2 秒多），
  // 不加下界会得到一个很大的负 dt，把蛋的 age 变成负数 → uSpread 变成天文数字 → 蛋清铺满整口锅
  const dt = Math.max(0, Math.min((now - prevTime) / 1000, 0.05));
  prevTime = now;

  // 极速直连追踪（单帧跟手，消除手腕与画面的视觉滞后）
  const kickDecay = Math.exp(-16 * dt);
  const tiltAlpha = 1 - Math.exp(-60 * dt);

  wokAnim.kickY *= kickDecay;
  wokAnim.kickZ *= kickDecay;
  wokAnim.kickPitch *= kickDecay;
  wokAnim.tiltX += (wokAnim.targetTiltX - wokAnim.tiltX) * tiltAlpha;
  wokAnim.tiltY += (wokAnim.targetTiltY - wokAnim.tiltY) * tiltAlpha;

  wokGroup.position.set(0, PAN_CENTER_Y + wokAnim.kickY, wokAnim.kickZ);
  wokGroup.rotation.set(
    wokAnim.kickPitch + wokAnim.tiltY * 0.18,
    wokAnim.tiltX * 0.2,
    -wokAnim.tiltX * 0.07
  );

  levels.foodRoot.position.set(0, PAN_CENTER_Y + wokAnim.kickY * 0.65, wokAnim.kickZ * 0.5);
  levels.foodRoot.rotation.copy(wokGroup.rotation);
  particles.root.position.copy(levels.foodRoot.position);
  particles.root.rotation.copy(levels.foodRoot.rotation);

  levels.update(dt, now);

  // 焦烟从正在焦糊的食材位置升起（第二关按块焦色）；没有焦糊食材时沿用锅底随机烟
  smokeSourceCarry += dt * 9;
  if (smokeSourceCarry >= 1) {
    smokeSourceCarry = 0;
    const sources = levels.getCharSources();
    if (sources.length > 0) {
      const s = sources[Math.floor(Math.random() * sources.length)];
      particles.emitSmokeAt(s.x, s.y, s.z, s.char);
    }
  }

  // 油温越高、贴着锅的食材越多，油越吵（视觉冒泡 + 滋啦声同步）
  let contact = 0;
  for (const it of levels.items) {
    if (!it.dropped && !it.airborne) contact += 1;
  }
  const contactRatio = levels.items.length ? contact / levels.items.length : 0;
  const heatRatio = levels.heatRatio || 0;
  const sizzle =
    levels.state === 'playing'
      ? 0.26 + 0.34 * contactRatio + 0.32 * heatRatio
      : 0.16;
  sound.setSizzle(sizzle);
  sound.tick(dt);
  oil.update(dt, {
    sizzle,
    tiltX: wokAnim.tiltX,
    tiltY: wokAnim.tiltY,
    items: levels.items,
  });

  // 贴着锅的食材边缘不时溅起一两颗油星
  sizzleCarry += dt * (1.5 + 9 * sizzle);
  if (sizzleCarry >= 1) {
    sizzleCarry = 0;
    if (levels.state === 'playing' && levels.items.length > 0) {
      const it = levels.items[Math.floor(Math.random() * levels.items.length)];
      if (it && !it.dropped && !it.airborne) {
        const a = Math.random() * Math.PI * 2;
        const rr = (it.halfW ?? it.radius ?? 0.3) * (0.95 + Math.random() * 0.35);
        particles.burstSparks(it.pos.x + Math.cos(a) * rr, it.pos.y + Math.sin(a) * rr, it.pos.z, 1, 0.5);
      }
    }
  }

  particles.update(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);

// 自动化验收钩子
window.__WOK_APP__ = {
  sound,
  oil,
  loadLevel: (i) => levels.loadLevel(i),
  calibrate: () => input.calibrate(),
  setTilt: (tx, ty) => {
    wokAnim.targetTiltX = tx;
    wokAnim.targetTiltY = ty;
    levels.setTilt(tx, ty);
  },
  setHeat: (r) => levels.setHeatRatio(r),
  toss: (power = 0.88, dirX = 0) => {
    sound.unlock();
    if (levels.triggerToss(power, dirX)) {
      wokAnim.kickY = 0.25 * power;
      wokAnim.kickZ = 0.36 * power;
      wokAnim.kickPitch = -0.24 * power;
    }
  },
  getState: () => ({
    levelIndex: levels.levelIndex,
    state: levels.state,
    score: levels.score,
    totalDrops: levels.totalDrops,
    heatRatio: Number(levels.heatRatio.toFixed(2)),
    airborne: levels.debugAirborne ?? null,
    active: levels.debugActive ?? null,
    dangerBgOpacity: dangerBgEl.style.opacity,
    eggPos: levels.items[0] ? { x: Number(levels.items[0].pos.x.toFixed(2)), y: Number(levels.items[0].pos.y.toFixed(2)) } : null,
    debug: {
      crustGroups: levels.crustGroups.length,
      crustPairs: levels.crustPairs.length,
      flippedUp: levels.items.filter((it) => !it.dropped && levels._isFlippedUp(it)).length,
      sear: levels.items.map((it) => Number((it.sear || 0).toFixed(2))),
      rotX: levels.items.map((it) => Number(it.rot.x.toFixed(2))),
      rotY: levels.items.map((it) => Number(it.rot.y.toFixed(2))),
      rotZ: levels.items.map((it) => Number(it.rot.z.toFixed(2))),
      pos: levels.items.map((it) => [Number(it.pos.x.toFixed(2)), Number(it.pos.y.toFixed(2))]),
      airborneFlags: levels.items.map((it) => it.airborne),
      // 蛋清自发外流：平均半径 / 初始平均半径（1 = 还没摊开）与最远液舌
      eggCook: levels.items[0] && levels.items[0].kind === 'egg' ? Number((levels.items[0].cook || 0).toFixed(3)) : null,
      eggSpread: levels.items[0] && levels.items[0].fluid ? Number(levels.items[0].fluid.spreadRatio.toFixed(3)) : null,
      eggReach: levels.items[0] && levels.items[0].fluid ? Number(levels.items[0].fluid.reach.toFixed(3)) : null,
    },
    hud: levels.getHUDState(),
  }),
};
