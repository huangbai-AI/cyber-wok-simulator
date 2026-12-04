/**
 * 极低延迟体感与交互控制器（针对 iOS Safari / 微信内置浏览器 / Android 专项优化）：
 * 1. Android 等免授权设备进入页面即刻开启体感，零等待；
 * 2. iOS 设备在 click / touchend 同步并行申请动作 + 方向双权限，避免 await 吞掉手势上下文导致授权失败；
 * 3. 颠勺检测直接读取原生角速度 + 原始加速度上升沿突变（绕过系统低通延迟，16ms 内首帧触发）；
 * 4. 倾斜滑菜直连原始角度与重力分量，无额外多帧平滑拖影。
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
    this.lastTossTime = 0;

    // 指针滑屏跟踪
    this.pointerId = null;
    this.startX = 0;
    this.startY = 0;
    this.prevX = 0;
    this.prevY = 0;
    this.prevTime = 0;
    this.swipeTriggered = false;

    // 仅保留上一采样点用于瞬时上升沿求导（零多帧滞后）
    this.prevRawZ = null;
    this.prevRawY = null;
    this.prevLinZ = null;

    // 电脑键盘倾斜状态
    this.keys = { left: false, right: false, down: false };

    this._bindEvents();
    this._autoStartIfNoPromptNeeded();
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
        // 非有效手势调用，留待下一次 click 重试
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

  _startSensors() {
    if (this.motionReady) return;
    this.motionReady = true;

    // 1. 实时方向角：直连倾斜滑菜
    window.addEventListener(
      'deviceorientation',
      (e) => {
        if (e.gamma == null || e.beta == null) return;
        this.hasOrientationEvent = true;
        // 正常手持前倾角约 30°，向任意方向歪斜 26° 即可满速滑菜
        const tx = Math.max(-1, Math.min(1, e.gamma / 26));
        const ty = Math.max(-1, Math.min(1, (e.beta - 30) / 26));
        this.onTilt(tx, ty);
      },
      { passive: true }
    );

    // 2. 零延迟动作感应：绕过系统高通滤波滞后，直接抓角速度与原始加速度上升沿
    window.addEventListener(
      'devicemotion',
      (e) => {
        const lin = e.acceleration;
        const grav = e.accelerationIncludingGravity;
        const rot = e.rotationRate;

        // 若系统未发 orientation，直接用原始重力分量零延迟驱动倾斜
        if (!this.hasOrientationEvent && grav && grav.x != null && grav.y != null) {
          const tx = Math.max(-1, Math.min(1, -grav.x / 5.5));
          const ty = Math.max(-1, Math.min(1, (grav.y + 4.5) / 5.5));
          this.onTilt(tx, ty);
        }

        let dirX = 0;
        let rawJerk = 0;
        if (grav && (grav.z != null || grav.y != null)) {
          const rz = grav.z || 0;
          const ry = grav.y || 0;
          if (this.prevRawZ !== null) {
            rawJerk = Math.abs(rz - this.prevRawZ) + Math.abs(ry - this.prevRawY) * 0.65;
          }
          this.prevRawZ = rz;
          this.prevRawY = ry;
          dirX = Math.max(-1, Math.min(1, (grav.x || 0) / 7.5));
        }

        let linSpike = 0;
        if (lin && (lin.z != null || lin.y != null)) {
          const curLin = (lin.z || 0) + (lin.y || 0) * 0.6;
          const linJerk = this.prevLinZ === null ? 0 : Math.abs(curLin - this.prevLinZ);
          this.prevLinZ = curLin;
          linSpike = Math.abs(curLin) * 0.9 + linJerk * 0.55;
          if (lin.x != null) {
            dirX = Math.max(-1, Math.min(1, lin.x / 6.5));
          }
        }

        // 手腕开始上抬的第一帧（16ms 内）角速度最快冒头，优先用角速度 + 原始加速度突变抢先触发
        const pitchRate = rot && rot.alpha != null ? Math.abs(rot.alpha) : 0;
        const rollRate = rot && rot.beta != null ? Math.abs(rot.beta) : 0;
        const peakGyro = Math.max(pitchRate, rollRate * 0.72);

        const combined = Math.max(linSpike, rawJerk * 1.25) + peakGyro * 0.036;

        if (peakGyro > 82 || rawJerk > 2.85 || combined > 3.2) {
          const power = Math.max(0.66, Math.min(1.46, 0.52 + combined * 0.08));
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
