/**
 * 轻量内置拟真音效 + 震动反馈（无需外部音频文件，首次交互自动解锁）
 */
const MASTER_GAIN = 3.4;

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.sizzleGain = null;
    this.hissGain = null;
    this.lastSizzleBurstAt = 0;
    this.unlocked = false;
    this.sizzleLevel = 0.3;
    this.sizzleBoost = 0;
    this.crackleCarry = 0;
  }

  unlock() {
    if (this.unlocked && this.ctx && this.ctx.state === 'running') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      // 主音量 + 限幅：各个音效单独写得很轻（0.05~0.2），统一在这里放大才不会听不见
      this.master = this.ctx.createGain();
      this.master.gain.value = MASTER_GAIN;
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.knee.value = 8;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.12;
      this.master.connect(limiter);
      limiter.connect(this.ctx.destination);
      this._createNoiseBuffer();
      this._startAmbientSizzle();
    }
    if (this.ctx.state !== 'running') {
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
    gain.gain.value = 0.03;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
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
    hissGain.connect(this.master);
    hissSrc.start();
    this.hissGain = hissGain;
  }

  /** 锅里油温越高、食材越多，滋啦底噪越响（0~1） */
  setSizzle(level) {
    this.sizzleLevel = Math.max(0, Math.min(1, level));
  }

  /** 每帧调用：把滋啦强度写进增益，并随机炸几个油泡爆点（滋啦滋啦的“滋啦”就是它） */
  tick(dt) {
    if (!this.ctx || !this.sizzleGain || this.ctx.state !== 'running') return;
    this.sizzleBoost *= Math.exp(-3.2 * dt);
    const level = Math.min(1, this.sizzleLevel + this.sizzleBoost);
    const now = this.ctx.currentTime;
    this.sizzleGain.gain.setTargetAtTime(0.16 + level * 0.42, now, 0.08);

    this.crackleCarry += dt * (2 + 26 * level);
    let guard = 0;
    while (this.crackleCarry >= 1 && guard++ < 6) {
      this.crackleCarry -= 1;
      if (Math.random() < 0.3 + 0.7 * level) this._playCrackle(0.25 + 0.75 * level);
    }
  }

  /** 单个油泡炸开：几十毫秒的高频噪声爆点 */
  _playCrackle(power = 0.5) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2400 + Math.random() * 4200;
    filter.Q.value = 1.4 + Math.random() * 2.2;
    const g = this.ctx.createGain();
    const vol = (0.11 + Math.random() * 0.17) * (0.55 + power * 0.9);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.02 + Math.random() * 0.05);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(now, Math.random() * 1.5);
    src.stop(now + 0.09);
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
    g.connect(this.master);
    src.start(now, Math.random() * 1.2);
    src.stop(now + 0.28);
  }

  /** 焦烟低频嘶声强度（0 = 无声，1 = 最浓） */
  setSmokeHiss(level) {
    if (!this.ctx || !this.hissGain) return;
    const v = Math.max(0, Math.min(1, level)) * 0.3;
    this.hissGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.12);
  }

  /** 食材下锅滋啦声（按食材区分） */
  playCrackDrop(kind = 'egg') {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const voice = DROP_VOICES[kind] || DROP_VOICES.egg;
    osc.type = voice.type;
    osc.frequency.setValueAtTime(voice.f0 * (0.94 + Math.random() * 0.12), now);
    osc.frequency.exponentialRampToValueAtTime(voice.f1, now + voice.dur);
    g.gain.setValueAtTime(voice.vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + voice.dur + 0.02);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + voice.dur + 0.03);

    // 贴着油面的滋啦爆点
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = voice.nType;
    filter.frequency.value = voice.nFreq;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(voice.noise, now + 0.02);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.28 + voice.sizzle * 0.3);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(this.master);
    src.start(now, Math.random() * 1.2);
    src.stop(now + 0.7);

    this.sizzleBoost = Math.max(this.sizzleBoost, 0.75 * voice.sizzle + 0.25);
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
    g.connect(this.master);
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
    g.connect(this.master);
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
    gain.connect(this.master);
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
    gain.connect(this.master);
    src.start(now);
    src.stop(now + 0.22);
    this.vibrate(18);
  }

  /** 食材落回热锅的拟真声（按食材区分：蛋软糯、鱼块沉、小黄鱼脆、蛋饼闷、豆腐湿、香菇木质） */
  playLand(kind, intensity = 0.7) {
    if (!this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const voice = LAND_VOICES[kind] || LAND_VOICES.fish;

    // 1. 落锅瞬间油猛地滋啦一下
    this.sizzleBoost = Math.max(this.sizzleBoost, 0.35 + intensity * 0.45);

    // 2. 物理碰撞主音
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = voice.type;
    const jitter = 0.9 + Math.random() * 0.22;
    osc.frequency.setValueAtTime(voice.f0 * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(voice.f1, now + voice.dur);
    gain.gain.setValueAtTime(voice.vol * intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + voice.dur + 0.01);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + voice.dur + 0.03);

    // 3. 食材自带的质感噪声（湿的闷、干的脆）
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = voice.nType;
    filter.frequency.value = voice.nFreq;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(voice.noise * intensity, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + voice.nDur);
    src.connect(filter);
    filter.connect(ng);
    ng.connect(this.master);
    src.start(now, Math.random() * 1.2);
    src.stop(now + voice.nDur + 0.03);

    if (intensity > 0.35) {
      this.vibrate(12);
    }
  }

  /** 翻面成功「PERFECT」提示音：两声上扬的清脆叮 + 高频闪亮，连击越高音越高 */
  playPerfect(combo = 1) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const base = 784 * Math.pow(1.0595, Math.min(Math.max(combo - 1, 0), 7));
    [base, base * 1.5].forEach((freq, i) => {
      const t = now + i * 0.075;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.15, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + 0.36);

      // 高八度泛音，闪一下
      const o2 = this.ctx.createOscillator();
      const g2 = this.ctx.createGain();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(freq * 2, t);
      g2.gain.setValueAtTime(0.001, t);
      g2.gain.linearRampToValueAtTime(0.07, t + 0.01);
      g2.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      o2.connect(g2);
      g2.connect(this.master);
      o2.start(t);
      o2.stop(t + 0.22);
    });
    this.sizzleBoost = Math.max(this.sizzleBoost, 0.5);
    this.vibrate([12, 22, 18]);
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
      gain.connect(this.master);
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
    gain.connect(this.master);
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
    gain.connect(this.master);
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
    gain.connect(this.master);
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

/**
 * 下锅音色表：type 波形 / f0→f1 滑音 / dur 时长 / vol 音量 / noise 噪声质感 / nType+nFreq 噪声滤波
 */
const DROP_VOICES = {
  egg: { type: 'sine', f0: 240, f1: 92, dur: 0.09, vol: 0.14, noise: 0.2, nType: 'highpass', nFreq: 2200, sizzle: 1 },
  fish: { type: 'triangle', f0: 260, f1: 96, dur: 0.08, vol: 0.13, noise: 0.16, nType: 'highpass', nFreq: 2600, sizzle: 0.9 },
  croaker: { type: 'triangle', f0: 340, f1: 150, dur: 0.055, vol: 0.1, noise: 0.2, nType: 'highpass', nFreq: 3400, sizzle: 1 },
  pancake: { type: 'sine', f0: 190, f1: 80, dur: 0.1, vol: 0.13, noise: 0.15, nType: 'bandpass', nFreq: 1800, sizzle: 0.8 },
  tofu: { type: 'sine', f0: 150, f1: 62, dur: 0.11, vol: 0.15, noise: 0.12, nType: 'bandpass', nFreq: 1400, sizzle: 0.7 },
  veggie: { type: 'triangle', f0: 215, f1: 105, dur: 0.08, vol: 0.12, noise: 0.15, nType: 'bandpass', nFreq: 2100, sizzle: 0.85 },
  rice: { type: 'triangle', f0: 420, f1: 170, dur: 0.05, vol: 0.08, noise: 0.2, nType: 'highpass', nFreq: 3800, sizzle: 1 },
};

const LAND_VOICES = {
  // 荷包蛋：软糯“啪唧”
  egg: { type: 'sine', f0: 165, f1: 68, dur: 0.09, vol: 0.18, noise: 0.1, nType: 'lowpass', nFreq: 700, nDur: 0.12 },
  // 鱼块：沉实翻滚
  fish: { type: 'triangle', f0: 215, f1: 88, dur: 0.075, vol: 0.11, noise: 0.07, nType: 'bandpass', nFreq: 1400, nDur: 0.1 },
  // 小黄鱼：薄脆“嗒”+ 干爽油爆
  croaker: { type: 'triangle', f0: 340, f1: 150, dur: 0.05, vol: 0.08, noise: 0.12, nType: 'highpass', nFreq: 3200, nDur: 0.14 },
  // 蛋饼：软塌“噗”
  pancake: { type: 'sine', f0: 140, f1: 70, dur: 0.1, vol: 0.15, noise: 0.08, nType: 'lowpass', nFreq: 900, nDur: 0.12 },
  // 豆腐：湿软“噗叽”
  tofu: { type: 'sine', f0: 120, f1: 58, dur: 0.11, vol: 0.16, noise: 0.06, nType: 'lowpass', nFreq: 520, nDur: 0.14 },
  // 香菇苦瓜：木质“咚”
  veggie: { type: 'triangle', f0: 185, f1: 96, dur: 0.08, vol: 0.12, noise: 0.09, nType: 'bandpass', nFreq: 1100, nDur: 0.1 },
  // 蛋炒饭：颗粒“沙沙”
  rice: { type: 'triangle', f0: 560, f1: 190, dur: 0.045, vol: 0.05, noise: 0.14, nType: 'highpass', nFreq: 4200, nDur: 0.1 },
};

export const sound = new SoundEngine();
