/**
 * 统一交互与体感控制器：
 * 1. 手机端：首次按住木柄凹窝自动申请动作与方向传感器权限（兼容 iOS Safari / Android），
 *    实时识别手腕抬甩加速度与角速度轨迹触发颠勺，并联动铁锅微倾；
 * 2. 电脑端 / 触屏备用：按住锅柄向上快滑，或按空格键/方向上键直接颠勺。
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
    this.lastTossTime = 0;

    // 指针滑屏跟踪
    this.pointerId = null;
    this.startX = 0;
    this.startY = 0;
    this.prevX = 0;
    this.prevY = 0;
    this.prevTime = 0;
    this.swipeTriggered = false;

    // 陀螺仪滤波
    this.smoothAccZ = 0;

    this._bindEvents();
  }

  _bindEvents() {
    this.handleEl.addEventListener('pointerdown', (e) => this._onPointerDown(e));
    window.addEventListener('pointermove', (e) => this._onPointerMove(e));
    window.addEventListener('pointerup', (e) => this._onPointerUp(e));
    window.addEventListener('pointercancel', (e) => this._onPointerUp(e));

    // 电脑键盘快捷颠勺（空格 / 上箭头）
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        e.preventDefault();
        this.onGripChange(true);
        const power = e.shiftKey ? 1.38 : 0.86;
        this._emitToss(power, (Math.random() - 0.5) * 0.2);
        setTimeout(() => {
          if (this.pointerId === null) this.onGripChange(false);
        }, 160);
      }
    });
  }

  async _ensureSensorPermission() {
    if (this.motionAsked) return;
    this.motionAsked = true;

    const hasMotion = typeof window.DeviceMotionEvent !== 'undefined';
    if (!hasMotion) return;

    try {
      if (typeof window.DeviceMotionEvent.requestPermission === 'function') {
        const res = await window.DeviceMotionEvent.requestPermission();
        if (res === 'granted') {
          this._startSensors();
          this.onPermissionStatus('granted');
        } else {
          this.onPermissionStatus('denied');
        }
      } else {
        // Android / 支持无弹窗传感器的设备直接挂监听
        this._startSensors();
      }
    } catch {
      this.onPermissionStatus('denied');
    }
  }

  _startSensors() {
    if (this.motionReady) return;
    this.motionReady = true;

    window.addEventListener('deviceorientation', (e) => {
      if (e.gamma == null || e.beta == null) return;
      const tx = Math.max(-0.35, Math.min(0.35, (e.gamma / 45) * 0.32));
      const ty = Math.max(-0.35, Math.min(0.35, ((e.beta - 35) / 45) * 0.28));
      this.onTilt(tx, ty);
    });

    window.addEventListener('devicemotion', (e) => {
      // 仅在握住锅柄时响应体感颠勺，防止日常拿手机误触发
      if (!this.isGripped) return;

      const acc = e.acceleration || e.accelerationIncludingGravity;
      const rot = e.rotationRate;
      if (!acc) return;

      const az = (acc.z || 0) + (acc.y || 0) * 0.55;
      const pitchRate = rot && rot.alpha ? Math.abs(rot.alpha) : 0;

      // 低通减去重力基线，提取手腕瞬时上扬脉冲
      const delta = az - this.smoothAccZ;
      this.smoothAccZ = this.smoothAccZ * 0.8 + az * 0.2;

      const impulse = Math.abs(delta) + pitchRate * 0.028;
      if (impulse > 5.8) {
        const power = Math.max(0.58, Math.min(1.42, (impulse - 3.2) / 9.2));
        const dirX = Math.max(-1, Math.min(1, (acc.x || 0) / 8));
        this._emitToss(power, dirX);
      }
    });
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
    const dt = Math.max(8, now - this.prevTime);
    const dy = e.clientY - this.prevY;
    const dx = e.clientX - this.prevX;
    const totalDy = e.clientY - this.startY;
    const totalDx = e.clientX - this.startX;

    // 轻微左右拖拽联动铁锅微倾
    const tx = Math.max(-0.28, Math.min(0.28, totalDx / 220));
    const ty = Math.max(-0.22, Math.min(0.22, totalDy / 260));
    this.onTilt(tx, ty);

    // 向上快滑识别为颠勺动作（电脑端鼠标 / 手机未开陀螺仪备用）
    const upSpeed = -dy / dt; // px/ms
    if (!this.swipeTriggered && upSpeed > 0.52 && totalDy < -26) {
      this.swipeTriggered = true;
      const power = Math.max(0.62, Math.min(1.42, 0.5 + upSpeed * 0.42));
      const dirX = Math.max(-0.8, Math.min(0.8, dx / 45));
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
    this.onTilt(0, 0);
  }

  _emitToss(power, dirX) {
    const now = performance.now();
    if (now - this.lastTossTime < 300) return;
    this.lastTossTime = now;
    this.onToss(power, dirX);
  }
}
