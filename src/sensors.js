/**
 * 零延迟体感与交互控制器：
 * 1. 手机端：首次轻触同时申请动作（DeviceMotion）与方向（DeviceOrientation）权限，
 *    授权后全时响应体感倾斜滑菜与手腕上抬颠勺（无需死死按住屏幕，握住手机两侧也能零延迟甩锅）；
 * 2. 颠勺检测采用瞬时角速度 + 上升沿加速度脉冲（无多帧低通拖影，冷却仅 190ms）；
 * 3. 电脑端 / 触屏备用：按住木柄快滑（14px 即瞬发）、拖拽倾斜，或键盘方向键倾斜 + 空格颠锅。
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
    this.motionAsked = false;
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

    // 瞬时高通滤波（仅保留上一帧，消除多帧滞后）
    this.prevLinZ = null;
    this.prevRawZ = null;

    // 电脑键盘倾斜状态
    this.keys = { left: false, right: false, down: false };

    this._bindEvents();
  }

  _bindEvents() {
    // 任意位置首次轻触都尝试解锁传感器权限（iOS 要求必须在用户手势内调用）
    const firstUnlock = () => {
      this._ensureSensorPermission();
    };
    window.addEventListener('pointerdown', firstUnlock, { passive: true });
    window.addEventListener('touchstart', firstUnlock, { passive: true });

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
        }, 120);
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

  async _ensureSensorPermission() {
    if (this.motionAsked) return;
    this.motionAsked = true;

    const hasMotion = typeof window.DeviceMotionEvent !== 'undefined';
    const hasOrient = typeof window.DeviceOrientationEvent !== 'undefined';
    if (!hasMotion && !hasOrient) return;

    try {
      let granted = true;
      if (hasMotion && typeof window.DeviceMotionEvent.requestPermission === 'function') {
        const res = await window.DeviceMotionEvent.requestPermission();
        if (res !== 'granted') granted = false;
      }
      if (hasOrient && typeof window.DeviceOrientationEvent.requestPermission === 'function') {
        try {
          const res2 = await window.DeviceOrientationEvent.requestPermission();
          if (res2 !== 'granted') granted = granted && false;
        } catch {
          // 部分浏览器单独拒绝 orientation，仍可用 accelerationIncludingGravity 计算倾斜
        }
      }

      if (granted) {
        this._startSensors();
        if (
          (hasMotion && typeof window.DeviceMotionEvent.requestPermission === 'function') ||
          (hasOrient && typeof window.DeviceOrientationEvent.requestPermission === 'function')
        ) {
          this.onPermissionStatus('granted');
        }
      } else {
        this.onPermissionStatus('denied');
      }
    } catch {
      this.onPermissionStatus('denied');
    }
  }

  _startSensors() {
    if (this.motionReady) return;
    this.motionReady = true;

    // 1. 实时方向角：最顺滑的左右/前后倾斜滑菜
    window.addEventListener(
      'deviceorientation',
      (e) => {
        if (e.gamma == null || e.beta == null) return;
        this.hasOrientationEvent = true;
        // 正常单手握持角度约 beta=32°（前倾），向任意方向歪斜 30° 即给足滑动力
        const tx = Math.max(-1, Math.min(1, e.gamma / 32));
        const ty = Math.max(-1, Math.min(1, (e.beta - 32) / 32));
        this.onTilt(tx, ty);
      },
      { passive: true }
    );

    // 2. 零延迟动作感应：瞬时颠勺识别 + 无 orientation 事件时的重力倾斜回退
    window.addEventListener(
      'devicemotion',
      (e) => {
        const lin = e.acceleration;
        const grav = e.accelerationIncludingGravity;
        const rot = e.rotationRate;

        // 若系统未触发 deviceorientation，直接用重力分量零延迟算倾斜
        if (!this.hasOrientationEvent && grav && grav.x != null && grav.y != null) {
          // 竖屏手机向右歪时 gravity.x 为负或正（iOS/Android 略有差异，用温和映射）
          const tx = Math.max(-1, Math.min(1, (-grav.x) / 6.5));
          const ty = Math.max(-1, Math.min(1, (grav.y + 4.5) / 6.5));
          this.onTilt(tx, ty);
        }

        // 零延迟上升沿检测：同时监测去重力瞬时加速度 + 原始加速度突变 + 手腕上甩角速度
        let spike = 0;
        let dirX = 0;

        if (lin && (lin.z != null || lin.y != null)) {
          const curLin = (lin.z || 0) + (lin.y || 0) * 0.65;
          const jerk = this.prevLinZ === null ? 0 : Math.abs(curLin - this.prevLinZ);
          this.prevLinZ = curLin;
          spike = Math.max(spike, Math.abs(curLin) * 0.95 + jerk * 0.45);
          dirX = Math.max(-1, Math.min(1, (lin.x || 0) / 7));
        } else if (grav && (grav.z != null || grav.y != null)) {
          const curRaw = (grav.z || 0) + (grav.y || 0) * 0.6;
          const jerk = this.prevRawZ === null ? 0 : Math.abs(curRaw - this.prevRawZ);
          this.prevRawZ = curRaw;
          spike = Math.max(spike, jerk * 1.15);
          dirX = Math.max(-1, Math.min(1, (grav.x || 0) / 8));
        }

        // 手腕向上“颠”的一瞬间，alpha 角速度响应最早、延迟最低！
        const pitchRate = rot && rot.alpha != null ? Math.abs(rot.alpha) : 0;
        const combined = spike + pitchRate * 0.032;

        // 灵敏触发阈值（约 3.8 即可瞬发，避免甩完半拍才动）
        if (combined > 3.8 || pitchRate > 125) {
          const power = Math.max(0.62, Math.min(1.46, 0.48 + combined * 0.075));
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
    this._ensureSensorPermission();
  }

  _onPointerMove(e) {
    if (e.pointerId !== this.pointerId) return;
    const now = performance.now();
    const dt = Math.max(6, now - this.prevTime);
    const dy = e.clientY - this.prevY;
    const dx = e.clientX - this.prevX;
    const totalDy = e.clientY - this.startY;
    const totalDx = e.clientX - this.startX;

    // 拖拽倾斜实时滑动食材（手机无陀螺仪 / 电脑鼠标都能玩倾斜滑菜）
    if (!this.motionReady) {
      const tx = Math.max(-1, Math.min(1, totalDx / 110));
      const ty = Math.max(-1, Math.min(1, totalDy / 140));
      this.onTilt(tx, ty);
    }

    // 零延迟上滑触发（移动 14px 且速度 > 0.30 px/ms 立即触发，不拖泥带水）
    const upSpeed = -dy / dt;
    if (!this.swipeTriggered && upSpeed > 0.30 && totalDy < -14) {
      this.swipeTriggered = true;
      const power = Math.max(0.66, Math.min(1.45, 0.56 + upSpeed * 0.38));
      const dirX = Math.max(-0.85, Math.min(0.85, dx / 42));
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
    if (now - this.lastTossTime < 190) return;
    this.lastTossTime = now;
    this.onToss(power, dirX);
  }
}
