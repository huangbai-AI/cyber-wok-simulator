/**
 * 极低延迟体感与交互控制器（带自动水平校准 + 一键归零校准）：
 * 1. 进入授权后自动以用户当前握持/平放角度作为水平零点（不再写死 30° 倾角，避免平放时食材直接飞出）；
 * 2. 内置 4° 防抖死区，手机平放或稳稳端着时严格输出 (0, 0) 不漂移；
 * 3. 支持随时调用 calibrate() 把当前手势设为水平中心；
 * 4. 启动后 280ms 静默校准期，避免刚点屏幕授权就误触发一次颠勺。
 */
export class WokInputController {
  constructor(handleEl, { onGripChange, onTilt, onToss, onPermissionStatus }) {
    this.handleEl = handleEl;
    this.onGripChange = onGripChange;
    this.onTilt = onTilt;
    this.onToss = onToss;
    this.onPermissionStatus = onPermissionStatus;

    this.isGripped = false;
    this.motionReady = false;
    this.permissionInFlight = false;
    this.hasOrientationEvent = false;
    this.hasMotionEvent = false;
    this.lastTossTime = 0;
    this.sensorReadyAt = 0;

    // 水平零点校准状态（默认按平放 0° 起步，首帧自动贴合用户实际握姿）
    this.orientCalibrated = false;
    this.baseBeta = 0;
    this.baseGamma = 0;
    this.lastBeta = 0;
    this.lastGamma = 0;

    this.gravCalibrated = false;
    this.baseGravX = 0;
    this.baseGravY = 0;
    this.lastGravX = 0;
    this.lastGravY = 0;

    // 指针滑屏跟踪
    this.pointerId = null;
    this.startX = 0;
    this.startY = 0;
    this.prevX = 0;
    this.prevY = 0;
    this.prevTime = 0;
    this.swipeTriggered = false;

    // 仅保留上一采样点用于瞬时上升沿求导
    this.prevRawZ = null;
    this.prevRawY = null;
    this.prevLinZ = null;

    // 电脑键盘倾斜状态
    this.keys = { left: false, right: false, down: false };

    this._bindEvents();
    this._autoStartIfNoPromptNeeded();
  }

  /** 将当前手机姿态立刻校准为“水平居中”基准 */
  calibrate() {
    this.baseBeta = this.lastBeta;
    this.baseGamma = this.lastGamma;
    this.orientCalibrated = true;

    this.baseGravX = this.lastGravX;
    this.baseGravY = this.lastGravY;
    this.gravCalibrated = true;

    // 重置上一帧差值并短暂屏蔽 240ms，避免点击校准按钮的微震触发颠勺
    this.prevRawZ = null;
    this.prevRawY = null;
    this.prevLinZ = null;
    this.sensorReadyAt = performance.now() + 240;

    this.onTilt(0, 0);
  }

  _applyDeadzone(delta, deadzone, span) {
    if (Math.abs(delta) <= deadzone) return 0;
    const sign = delta > 0 ? 1 : -1;
    return Math.max(-1, Math.min(1, (sign * (Math.abs(delta) - deadzone)) / span));
  }

  _needsPermissionPrompt() {
    const mReq =
      typeof window.DeviceMotionEvent !== 'undefined' &&
      typeof window.DeviceMotionEvent.requestPermission === 'function';
    const oReq =
      typeof window.DeviceOrientationEvent !== 'undefined' &&
      typeof window.DeviceOrientationEvent.requestPermission === 'function';
    return mReq || oReq;
  }

  _autoStartIfNoPromptNeeded() {
    const hasAny =
      typeof window.DeviceMotionEvent !== 'undefined' ||
      typeof window.DeviceOrientationEvent !== 'undefined';
    if (hasAny && !this._needsPermissionPrompt()) {
      this._startSensors();
    }
  }

  _bindEvents() {
    // iOS 13-18 Safari / 微信要求 requestPermission 必须在 click 或 touchend 同步手势里调用
    const unlockGesture = () => {
      if (!this.motionReady) {
        this._ensureSensorPermission();
      }
    };
    window.addEventListener('click', unlockGesture, { passive: true });
    window.addEventListener('touchend', unlockGesture, { passive: true });

    this.handleEl.addEventListener('pointerdown', (e) => this._onPointerDown(e));
    window.addEventListener('pointermove', (e) => this._onPointerMove(e));
    window.addEventListener('pointerup', (e) => this._onPointerUp(e));
    window.addEventListener('pointercancel', (e) => this._onPointerUp(e));

    // 电脑键盘：空格/上键颠勺，左右/下方向键倾斜滑菜
    window.addEventListener('keydown', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        this.keys.left = true;
        this._syncKeyTilt();
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        this.keys.right = true;
        this._syncKeyTilt();
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        this.keys.down = true;
        this._syncKeyTilt();
      } else if (!e.repeat && (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW')) {
        e.preventDefault();
        this.onGripChange(true, false);
        const power = e.shiftKey ? 1.42 : 0.88;
        const dirX = (this.keys.right ? 0.45 : 0) - (this.keys.left ? 0.45 : 0);
        this._emitToss(power, dirX);
        setTimeout(() => {
          if (this.pointerId === null) this.onGripChange(false, false);
        }, 110);
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        this.keys.left = false;
        this._syncKeyTilt();
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        this.keys.right = false;
        this._syncKeyTilt();
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        this.keys.down = false;
        this._syncKeyTilt();
      }
    });
  }

  _syncKeyTilt() {
    const tx = (this.keys.right ? 0.65 : 0) - (this.keys.left ? 0.65 : 0);
    const ty = this.keys.down ? 0.55 : 0;
    this.onTilt(tx, ty);
  }

  _ensureSensorPermission() {
    if (this.motionReady || this.permissionInFlight) return;

    const hasMotion = typeof window.DeviceMotionEvent !== 'undefined';
    const hasOrient = typeof window.DeviceOrientationEvent !== 'undefined';
    if (!hasMotion && !hasOrient) return;

    const promises = [];
    if (hasMotion && typeof window.DeviceMotionEvent.requestPermission === 'function') {
      try {
        promises.push(window.DeviceMotionEvent.requestPermission());
      } catch {
        return;
      }
    }
    if (hasOrient && typeof window.DeviceOrientationEvent.requestPermission === 'function') {
      try {
        promises.push(window.DeviceOrientationEvent.requestPermission());
      } catch {
        // 即使方向权限同步调用失败，只要动作权限成功也可通过重力分量滑菜
      }
    }

    if (promises.length === 0) {
      this._startSensors();
      return;
    }

    this.permissionInFlight = true;
    Promise.allSettled(promises)
      .then((results) => {
        this.permissionInFlight = false;
        const anyGranted = results.some(
          (r) => r.status === 'fulfilled' && r.value === 'granted'
        );
        if (anyGranted) {
          this._startSensors();
          this.onPermissionStatus('granted');
        } else {
          this.onPermissionStatus('denied');
        }
      })
      .catch(() => {
        this.permissionInFlight = false;
      });
  }

  /**
   * 体感是否真的在出数据：授权通过但 1.5 秒内一个方向/动作事件都没收到，
   * 说明当前浏览器（常见于 App 内置 WebView）根本拿不到陀螺仪，需要明确告诉用户。
   */
  _scheduleSensorLivenessCheck() {
    setTimeout(() => {
      // 桌面浏览器本来就没有陀螺仪，不打扰用键鼠/键盘玩的用户
      const isTouch =
        (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
        navigator.maxTouchPoints > 0;
      if (!isTouch) return;
      if (!this.hasOrientationEvent && !this.hasMotionEvent) {
        this.onPermissionStatus('noevents');
      }
    }, 1500);
  }

  _startSensors() {
    if (this.motionReady) return;
    this.motionReady = true;
    this.orientCalibrated = false;
    this.gravCalibrated = false;
    this.prevRawZ = null;
    this.prevRawY = null;
    this.prevLinZ = null;
    this.sensorReadyAt = performance.now() + 280;
    this._scheduleSensorLivenessCheck();

    // 1. 实时方向角：首帧自动以当前平放/握持姿态归零 + 4° 防抖死区
    window.addEventListener(
      'deviceorientation',
      (e) => {
        if (e.gamma == null || e.beta == null) return;
        this.hasOrientationEvent = true;
        this.lastBeta = e.beta;
        this.lastGamma = e.gamma;

        if (!this.orientCalibrated) {
          // 自动将首帧姿态设为零点（若开机时手机拿得很歪超过 45°，则回退到平放 0°）
          this.baseBeta = Math.abs(e.beta) <= 45 ? e.beta : 0;
          this.baseGamma = Math.abs(e.gamma) <= 25 ? e.gamma : 0;
          this.orientCalibrated = true;
          this.onTilt(0, 0);
          return;
        }

        const dGamma = e.gamma - this.baseGamma;
        const dBeta = e.beta - this.baseBeta;
        // 4° 以内防抖死区，超过 4° 后再歪 30° 达到满幅度倾斜
        const tx = this._applyDeadzone(dGamma, 4, 30);
        const ty = this._applyDeadzone(dBeta, 4, 30);
        this.onTilt(tx, ty);
      },
      { passive: true }
    );

    // 2. 零延迟动作感应：无 orientation 时的重力零点校准回退 + 防误触上升沿颠勺识别
    window.addEventListener(
      'devicemotion',
      (e) => {
        const lin = e.acceleration;
        const grav = e.accelerationIncludingGravity;
        const rot = e.rotationRate;
        // 只有真的带数据才算「体感在出数」（部分 WebView 会推空事件）
        if ((grav && grav.x != null) || (lin && (lin.z != null || lin.y != null))) {
          this.hasMotionEvent = true;
        }

        if (grav && grav.x != null && grav.y != null) {
          this.lastGravX = grav.x;
          this.lastGravY = grav.y;

          if (!this.gravCalibrated) {
            this.baseGravX = Math.abs(grav.x) <= 4.5 ? grav.x : 0;
            this.baseGravY = Math.abs(grav.y) <= 6.5 ? grav.y : 0;
            this.gravCalibrated = true;
          } else if (!this.hasOrientationEvent) {
            const dgx = -(grav.x - this.baseGravX);
            const dgy = grav.y - this.baseGravY;
            const tx = this._applyDeadzone(dgx, 0.75, 5.2);
            const ty = this._applyDeadzone(dgy, 0.75, 5.2);
            this.onTilt(tx, ty);
          }
        }

        // 启动/校准后的短暂静默期，同步更新基线但不触发颠勺
        const inWarmup = performance.now() < this.sensorReadyAt;

        let dirX = 0;
        let rawJerk = 0;
        if (grav && (grav.z != null || grav.y != null)) {
          const rz = grav.z || 0;
          const ry = grav.y || 0;
          if (this.prevRawZ !== null) {
            rawJerk = Math.abs(rz - this.prevRawZ) + Math.abs(ry - this.prevRawY) * 0.6;
          }
          this.prevRawZ = rz;
          this.prevRawY = ry;
          dirX = Math.max(-1, Math.min(1, ((grav.x || 0) - this.baseGravX) / 7.5));
        }

        let linSpike = 0;
        if (lin && (lin.z != null || lin.y != null)) {
          const curLin = (lin.z || 0) + (lin.y || 0) * 0.55;
          const linJerk = this.prevLinZ === null ? 0 : Math.abs(curLin - this.prevLinZ);
          this.prevLinZ = curLin;
          linSpike = Math.abs(curLin) * 0.9 + linJerk * 0.5;
          if (lin.x != null) {
            dirX = Math.max(-1, Math.min(1, lin.x / 6.5));
          }
        }

        if (inWarmup) return;

        // 真正抬腕甩动时角速度会瞬间抬升，平放桌面或轻拿不会误触发
        const pitchRate = rot && rot.alpha != null ? Math.abs(rot.alpha) : 0;
        const rollRate = rot && rot.beta != null ? Math.abs(rot.beta) : 0;
        const peakGyro = Math.max(pitchRate, rollRate * 0.72);

        const combined = Math.max(linSpike, rawJerk * 1.1) + peakGyro * 0.036;

        if (peakGyro > 102 || (rawJerk > 3.6 && peakGyro > 35) || combined > 4.2) {
          const power = Math.max(0.66, Math.min(1.46, 0.5 + combined * 0.075));
          this._emitToss(power, dirX);
        }
      },
      { passive: true }
    );
  }

  _onPointerDown(e) {
    if (this.pointerId !== null) return;
    this.pointerId = e.pointerId;
    this.isGripped = true;
    this.startX = e.clientX;
    this.startY = e.clientY;
    this.prevX = e.clientX;
    this.prevY = e.clientY;
    this.prevTime = performance.now();
    this.swipeTriggered = false;

    this.onGripChange(true, true);
  }

  _onPointerMove(e) {
    if (e.pointerId !== this.pointerId) return;
    const now = performance.now();
    const dt = Math.max(4, now - this.prevTime);
    const dy = e.clientY - this.prevY;
    const dx = e.clientX - this.prevX;
    const totalDy = e.clientY - this.startY;
    const totalDx = e.clientX - this.startX;

    // 拖拽倾斜实时滑动食材（未授权体感或电脑端也能直接玩）
    if (!this.motionReady) {
      const tx = Math.max(-1, Math.min(1, totalDx / 95));
      const ty = Math.max(-1, Math.min(1, totalDy / 120));
      this.onTilt(tx, ty);
    }

    // 零延迟上滑触发（移动 12px 且速度 > 0.26 px/ms 立即触发）
    const upSpeed = -dy / dt;
    if (!this.swipeTriggered && upSpeed > 0.26 && totalDy < -12) {
      this.swipeTriggered = true;
      const power = Math.max(0.68, Math.min(1.45, 0.58 + upSpeed * 0.36));
      const dirX = Math.max(-0.85, Math.min(0.85, dx / 40));
      this._emitToss(power, dirX);
    }

    this.prevX = e.clientX;
    this.prevY = e.clientY;
    this.prevTime = now;
  }

  _onPointerUp(e) {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.isGripped = false;
    this.onGripChange(false, false);
    if (!this.motionReady) {
      this.onTilt(0, 0);
    }
  }

  _emitToss(power, dirX) {
    const now = performance.now();
    if (now - this.lastTossTime < 175) return;
    this.lastTossTime = now;
    this.onToss(power, dirX);
  }
}
