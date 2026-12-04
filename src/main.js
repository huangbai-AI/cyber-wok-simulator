import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import './style.css';
import { sound } from './audio.js';
import { buildWokRig, PAN_CENTER_Y } from './wokBuilder.js';
import { LevelManager, LEVEL_META } from './levels.js';
import { WokInputController } from './sensors.js';

const canvas = document.getElementById('scene');
const counterEl = document.getElementById('counter');
const subStatusEl = document.getElementById('sub-status');
const toastEl = document.getElementById('toast');
const handleZone = document.getElementById('handle-zone');
const dots = Array.from(document.querySelectorAll('.dot'));
const victoryOverlay = document.getElementById('victory-overlay');
const victoryStatsEl = document.getElementById('victory-stats');
const replayBtn = document.getElementById('replay-btn');

// 1. 渲染器与柔光工作台环境
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

// 严格 90° 正俯视镜头
const camera = new THREE.PerspectiveCamera(31, 1, 0.5, 40);
camera.position.set(0, -0.45, 16.5);
camera.lookAt(0, -0.45, 0);

// 2. 柔光三点照明（还原清爽 3D 玩具风质感）
const hemiLight = new THREE.HemisphereLight(0xfffdf5, 0x8bb07c, 0.95);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfff9ee, 1.45);
keyLight.position.set(-2.6, 3.8, 10.5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 2;
keyLight.shadow.camera.far = 22;
keyLight.shadow.camera.left = -4.5;
keyLight.shadow.camera.right = 4.5;
keyLight.shadow.camera.top = 5.5;
keyLight.shadow.camera.bottom = -6.5;
keyLight.shadow.bias = -0.0005;
keyLight.shadow.radius = 4;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0xd9f2ff, 0.38);
rimLight.position.set(4.5, -2.5, 6);
scene.add(rimLight);

// 背景接影平面（铁锅和木柄在鼠尾草绿背景上投出极柔和的接触阴影）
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

// 锅体颠勺回弹动画状态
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
function showToast(text, type = '', duration = 2600) {
  toastEl.textContent = text;
  toastEl.className = `toast visible ${type}`.trim();
  clearTimeout(toastTimer);
  if (duration > 0) {
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('visible');
    }, duration);
  }
}

function updateHUD(hud, pop = false) {
  counterEl.textContent = hud.bigNumber;
  subStatusEl.textContent = hud.subStatus;
  if (pop) {
    counterEl.classList.remove('pop');
    void counterEl.offsetWidth;
    counterEl.classList.add('pop');
    setTimeout(() => counterEl.classList.remove('pop'), 220);
  }
}

function syncDots(activeIdx) {
  dots.forEach((dot, i) => {
    dot.classList.toggle('active', i === activeIdx);
    dot.classList.toggle('cleared', levels.clearedLevels.has(i));
  });
}

let autoAdvanceTimer = null;

// 4. 三关 3D 玩法引擎
const levels = new LevelManager(scene, {
  onLevelChange(idx, hud) {
    clearTimeout(autoAdvanceTimer);
    victoryOverlay.classList.add('hidden');
    syncDots(idx);
    updateHUD(hud, true);
    const meta = LEVEL_META[idx];
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const tip = isTouch ? meta.hint : `${meta.hint}（上滑木柄或按空格）`;
    showToast(tip, '', 3600);
  },
  onProgressUpdate(hud) {
    subStatusEl.textContent = hud.subStatus;
  },
  onRiceTossCount(_count, hud) {
    updateHUD(hud, true);
  },
  onFoodLand(idx) {
    sound.playLand(idx, 0.75);
  },
  onLevelClear(idx, msg, totalTosses) {
    sound.playClear();
    syncDots(idx);
    showToast(msg, 'good', 2200);
    clearTimeout(autoAdvanceTimer);
    if (idx < 2) {
      autoAdvanceTimer = setTimeout(() => {
        levels.loadLevel(idx + 1);
      }, 1500);
    } else {
      autoAdvanceTimer = setTimeout(() => {
        victoryStatsEl.textContent = `三关全通 · 共颠勺 ${totalTosses} 下`;
        victoryOverlay.classList.remove('hidden');
      }, 950);
    }
  },
  onLevelFail(_idx, msg) {
    sound.playFail();
    showToast(msg, 'warn', 0);
  },
});

// 5. 体感陀螺仪 + 触屏滑屏 + 键盘控制器
new WokInputController(handleZone, {
  onGripChange(gripped, isNewPress) {
    sound.unlock();
    setGripped(gripped);
    if (gripped && isNewPress) {
      sound.playGrip();
      // 若当前处于失败态，轻点锅柄即秒速重来
      if (levels.state === 'failed') {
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
      wokAnim.kickY = 0.24 * power;
      wokAnim.kickZ = 0.34 * power;
      wokAnim.kickPitch = -0.22 * power;
    }
  },
  onPermissionStatus(status) {
    if (status === 'granted') {
      showToast('体感已开启，抬腕就能颠勺', 'good', 1800);
    } else if (status === 'denied') {
      showToast('未开启体感，按住木柄向上滑动也能颠勺', '', 2600);
    }
  },
});

// 顶部极轻三点支持直接切换任意关卡
dots.forEach((dot) => {
  dot.addEventListener('click', () => {
    sound.unlock();
    const lv = Number(dot.dataset.level);
    levels.loadLevel(lv);
  });
});

replayBtn.addEventListener('click', () => {
  sound.unlock();
  levels.clearedLevels.clear();
  levels.totalTosses = 0;
  levels.loadLevel(0);
});

// 自适应竖屏与宽屏比例（确保手机 9:16 和桌面浏览器构图都完整美观）
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;

  const isPortrait = h >= w;
  if (isPortrait) {
    // 竖屏手机严格适配锅+木柄贯穿底边
    const aspect = w / h;
    camera.position.z = aspect < 0.52 ? 17.6 : 16.0;
    camera.position.y = -0.42;
  } else {
    // 横屏桌面保持整把锅完整居中
    camera.position.z = 14.8;
    camera.position.y = -0.55;
  }
  camera.lookAt(0, camera.position.y, 0);
  camera.updateProjectionMatrix();
}

window.addEventListener('resize', resize);
resize();
levels.loadLevel(0);

// 6. 主渲染与物理循环
let prevTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - prevTime) / 1000, 0.05);
  prevTime = now;

  // 锅体回弹阻尼
  const decay = Math.exp(-12 * dt);
  wokAnim.kickY *= decay;
  wokAnim.kickZ *= decay;
  wokAnim.kickPitch *= decay;
  wokAnim.tiltX = THREE.MathUtils.lerp(wokAnim.tiltX, wokAnim.targetTiltX, 0.16);
  wokAnim.tiltY = THREE.MathUtils.lerp(wokAnim.tiltY, wokAnim.targetTiltY, 0.16);

  wokGroup.position.set(0, PAN_CENTER_Y + wokAnim.kickY, wokAnim.kickZ);
  wokGroup.rotation.set(
    wokAnim.kickPitch + wokAnim.tiltY * 0.45,
    wokAnim.tiltX * 0.55,
    -wokAnim.tiltX * 0.14
  );

  // 食材同步微小锅体位移
  levels.foodRoot.position.y = PAN_CENTER_Y + wokAnim.kickY * 0.65;

  levels.update(dt, now);
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);

// 调试钩子（用于本机测试三关物理与截图验收）
window.__WOK_APP__ = {
  loadLevel: (i) => levels.loadLevel(i),
  toss: (power = 0.88, dirX = 0) => {
    sound.unlock();
    if (levels.triggerToss(power, dirX)) {
      wokAnim.kickY = 0.24 * power;
      wokAnim.kickZ = 0.34 * power;
      wokAnim.kickPitch = -0.22 * power;
    }
  },
  getState: () => ({
    levelIndex: levels.levelIndex,
    state: levels.state,
    riceTossCount: levels.riceTossCount,
    totalTosses: levels.totalTosses,
    hud: levels.getHUDState(),
  }),
};
