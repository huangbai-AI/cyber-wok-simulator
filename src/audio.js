/**
 * 轻量内置拟真音效 + 震动反馈（无需外部音频文件，首次交互自动解锁）
 */
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.sizzleGain = null;
    this.hissGain = null;
    this.lastSizzleBurstAt = 0;
    this.unlocked = false;
  }

  unlock() {
    if (this.unlocked && this.ctx && this.ctx.state === 'running') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this._createNoiseBuffer();
      this._startAmbientSizzle();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
  }

  _createNoiseBuffer() {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.18) * 0.55;
    }
    this.noiseBuffer = buffer;
  }

  _startAmbientSizzle() {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 3400;
    filter.Q.value = 0.9;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.014;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
    this.sizzleGain = gain;

    // 焦烟低频嘶声（默认静音，随焦烟强度渐强）
    const hissSrc = this.ctx.createBufferSource();
    hissSrc.buffer = this.noiseBuffer;
    hissSrc.loop = true;
    const hissFilter = this.ctx.createBiquadFilter();
    hissFilter.type = 'lowpass';
    hissFilter.frequency.value = 520;
    const hissGain = this.ctx.createGain();
    hissGain.gain.value = 0;
    hissSrc.connect(hissFilter);
    hissFilter.connect(hissGain);
    hissGain.connect(this.ctx.destination);
    hissSrc.start();
    this.hissGain = hissGain;
  }

  /** 油星飞溅的滋啦声（按撞击力度，60ms 内只响一次，避免一帧多声） */
  playSizzleBurst(intensity = 0.5) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    if (now - this.lastSizzleBurstAt < 0.06) return;
    this.lastSizzleBurstAt = now;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2600;
    const g = this.ctx.createGain();
    const vol = Math.min(0.2, 0.04 + intensity * 0.14);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12 + intensity * 0.1);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(now, Math.random() * 1.2);
    src.stop(now + 0.28);
  }

  /** 焦烟低频嘶声强度（0 = 无声，1 = 最浓） */
  setSmokeHiss(level) {
    if (!this.ctx || !this.hissGain) return;
    const v = Math.max(0, Math.min(1, level)) * 0.07;
    this.hissGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.12);
  }

  /** 生蛋/食材下锅滋啦声 */
  playCrackDrop() {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.09);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
    if (this.sizzleGain) {
      this.sizzleGain.gain.cancelScheduledValues(now);
      this.sizzleGain.gain.setValueAtTime(0.02, now);
      this.sizzleGain.gain.linearRampToValueAtTime(0.088, now + 0.04);
      this.sizzleGain.gain.exponentialRampToValueAtTime(0.016, now + 0.6);
    }
    this.vibrate(14);
  }

  /** 食材定型脱锅轻响 */
  playUnstick() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.09);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
    this.vibrate(10);
  }

  /** 翻早扯碎湿润失败音 */
  playTearFail() {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.25);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.3);
    this.playFail();
  }

  /** 拇指按住木柄凹窝的轻触声 */
  playGrip() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.055);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
    this.vibrate(10);
  }

  /** 抬腕颠勺破风声 */
  playToss(power = 0.7) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(1450 + power * 600, now + 0.14);
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    const vol = Math.min(0.28, 0.1 + power * 0.16);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.045);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.22);
    this.vibrate(18);
  }

  /** 食材落回热锅的拟真声（按关卡区分） */
  playLand(levelIndex, intensity = 0.7) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // 1. 瞬间增强油煎滋啦声
    if (this.sizzleGain) {
      this.sizzleGain.gain.cancelScheduledValues(now);
      this.sizzleGain.gain.setValueAtTime(0.016, now);
      this.sizzleGain.gain.linearRampToValueAtTime(0.055 + intensity * 0.05, now + 0.03);
      this.sizzleGain.gain.exponentialRampToValueAtTime(0.014, now + 0.42);
    }

    // 2. 物理碰撞主音
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    if (levelIndex === 0) {
      // 荷包蛋软糯“啪唧”
      osc.type = 'sine';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(68, now + 0.09);
      gain.gain.setValueAtTime(0.18 * intensity, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    } else if (levelIndex === 1) {
      // 鱼块沉实翻滚声
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210 + Math.random() * 50, now);
      osc.frequency.exponentialRampToValueAtTime(88, now + 0.075);
      gain.gain.setValueAtTime(0.11 * intensity, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    } else {
      // 蛋炒饭颗粒“沙沙”脆响
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520 + Math.random() * 240, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.045);
      gain.gain.setValueAtTime(0.05 * intensity, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    }
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);

    if (intensity > 0.35) {
      this.vibrate(12);
    }
  }

  /** 过关清脆叮咚和弦 */
  playClear() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.075;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
    });
    this.vibrate([15, 30, 25]);
  }

  /** 甩出锅外 / 破黄 / 糊锅失败音 */
  playFail() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.24);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
    this.vibrate([35, 25, 45]);
  }

  /** 掉落扣分短促提示音 */
  playPenalty() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.11);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
    this.vibrate(24);
  }

  /** 快糊了的急促警告滴滴声 */
  playHeatWarn() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.setValueAtTime(840, now + 0.06);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
    this.vibrate(14);
  }

  vibrate(pattern) {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // ignore unsupported browser
      }
    }
  }
}

export const sound = new SoundEngine();
