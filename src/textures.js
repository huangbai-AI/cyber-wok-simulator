import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** 哑光炭黑铁锅微颗粒质感贴图 */
export function createCastIronTextures() {
  const size = 512;
  const colorCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  const cctx = colorCanvas.getContext('2d');
  const bctx = bumpCanvas.getContext('2d');

  // 哑光暖炭黑底色，贴近清爽 3D 玩具风定稿
  cctx.fillStyle = '#3b3735';
  cctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 24000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = Math.random() * 1.4 + 0.3;
    const v = 46 + Math.floor(Math.random() * 24);
    cctx.fillStyle = `rgb(${v + 2}, ${v}, ${v - 2})`;
    cctx.fillRect(x, y, r, r);

    const bv = 108 + Math.floor(Math.random() * 40);
    bctx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
    bctx.fillRect(x, y, r, r);
  }

  // 极其克制的同心旋压细纹
  cctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
  cctx.lineWidth = 1;
  for (let r = 16; r < size / 2; r += 8) {
    cctx.beginPath();
    cctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    cctx.stroke();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap };
}

/** 浅枫木圆木柄纹理贴图 */
export function createMapleWoodTexture() {
  const w = 512;
  const h = 512;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, '#d8a067');
  grad.addColorStop(0.25, '#e8ba86');
  grad.addColorStop(0.5, '#f0c898');
  grad.addColorStop(0.75, '#e2b07a');
  grad.addColorStop(1, '#d8a067');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 细腻的纵向浅木纹纤维
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * w;
    const width = 0.8 + Math.random() * 2.4;
    const alpha = 0.04 + Math.random() * 0.09;
    const dark = Math.random() > 0.3;
    ctx.strokeStyle = dark
      ? `rgba(148, 92, 42, ${alpha})`
      : `rgba(255, 236, 205, ${alpha * 0.8})`;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    const wave = (Math.random() - 0.5) * 14;
    ctx.bezierCurveTo(x + wave, h * 0.33, x - wave, h * 0.66, x + wave * 0.4, h);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** 荷包蛋蛋白正反面纹理（带焦脆金黄蕾丝边） */
export function createEggWhiteTextures() {
  const size = 512;
  const topCanvas = makeCanvas(size, size);
  const botCanvas = makeCanvas(size, size);
  const tctx = topCanvas.getContext('2d');
  const bctx = botCanvas.getContext('2d');

  // 正面：洁白丝滑蛋白 + 焦香酥脆金黄外边
  const tGrad = tctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.14,
    size * 0.5,
    size * 0.5,
    size * 0.5
  );
  tGrad.addColorStop(0.0, '#fffef9');
  tGrad.addColorStop(0.68, '#faf6ec');
  tGrad.addColorStop(0.84, '#f0ce8c');
  tGrad.addColorStop(0.94, '#cc7d29');
  tGrad.addColorStop(1.0, '#9e5415');
  tctx.fillStyle = tGrad;
  tctx.fillRect(0, 0, size, size);

  // 焦边气泡颗粒感
  for (let i = 0; i < 240; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = size * (0.39 + Math.random() * 0.09);
    const x = size / 2 + Math.cos(a) * r;
    const y = size / 2 + Math.sin(a) * r;
    const rad = 2 + Math.random() * 6;
    tctx.fillStyle =
      Math.random() > 0.45 ? 'rgba(176, 95, 22, 0.35)' : 'rgba(255, 232, 185, 0.45)';
    tctx.beginPath();
    tctx.arc(x, y, rad, 0, Math.PI * 2);
    tctx.fill();
  }

  // 反面（翻面后露出）：香脆金黄焦香底面，一眼看出“翻过来了！”
  const bGrad = bctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.06,
    size * 0.5,
    size * 0.5,
    size * 0.5
  );
  bGrad.addColorStop(0.0, '#f3d18d');
  bGrad.addColorStop(0.45, '#e7b45c');
  bGrad.addColorStop(0.76, '#d18a2f');
  bGrad.addColorStop(0.92, '#ad621a');
  bGrad.addColorStop(1.0, '#854310');
  bctx.fillStyle = bGrad;
  bctx.fillRect(0, 0, size, size);

  // 反面焦斑点缀
  for (let i = 0; i < 360; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * size * 0.46;
    const x = size / 2 + Math.cos(a) * r;
    const y = size / 2 + Math.sin(a) * r;
    const rad = 2 + Math.random() * 8;
    bctx.fillStyle =
      Math.random() > 0.4 ? 'rgba(145, 72, 14, 0.24)' : 'rgba(255, 238, 198, 0.28)';
    bctx.beginPath();
    bctx.arc(x, y, rad, 0, Math.PI * 2);
    bctx.fill();
  }

  const topMap = new THREE.CanvasTexture(topCanvas);
  topMap.colorSpace = THREE.SRGBColorSpace;
  const bottomMap = new THREE.CanvasTexture(botCanvas);
  bottomMap.colorSpace = THREE.SRGBColorSpace;
  return { topMap, bottomMap };
}

/** 第二关香煎鱼块贴图：未翻面（浅煎嫩鱼肉带骨环纹） / 已翻面（焦黄金脆） / 鱼皮外侧 */
export function createFishTextures() {
  const size = 256;

  // 1. 浅煎鱼肉面（温润奶油白嫩肉 + 中央微粉鱼骨环 + 边沿淡淡微黄油边，像真实待翻面的煎鱼段）
  const paleCanvas = makeCanvas(size, size);
  const pctx = paleCanvas.getContext('2d');
  const pGrad = pctx.createRadialGradient(size * 0.5, size * 0.5, 10, size * 0.5, size * 0.5, size * 0.52);
  pGrad.addColorStop(0.0, '#edd6b8');
  pGrad.addColorStop(0.22, '#faf2e4');
  pGrad.addColorStop(0.7, '#f2e3c8');
  pGrad.addColorStop(0.88, '#e3ba7c');
  pGrad.addColorStop(1.0, '#c28540');
  pctx.fillStyle = pGrad;
  pctx.fillRect(0, 0, size, size);

  // 细密鱼肉肌理弧线
  pctx.strokeStyle = 'rgba(182, 146, 102, 0.32)';
  pctx.lineWidth = 2.4;
  for (let i = 0; i < 12; i++) {
    pctx.beginPath();
    pctx.arc(size * 0.5, size * 0.5, 20 + i * 9, 0.3 + i * 0.2, Math.PI * 1.45 + i * 0.2);
    pctx.stroke();
  }
  // 中心小鱼骨点缀
  pctx.fillStyle = 'rgba(190, 145, 105, 0.45)';
  pctx.beginPath();
  pctx.arc(size * 0.5, size * 0.5, 11, 0, Math.PI * 2);
  pctx.fill();

  // 2. 金黄焦香面（还原第二关参考图焦黄诱人色泽）
  const searCanvas = makeCanvas(size, size);
  const sctx = searCanvas.getContext('2d');
  const sGrad = sctx.createRadialGradient(size * 0.48, size * 0.48, 8, size * 0.5, size * 0.5, size * 0.54);
  sGrad.addColorStop(0.0, '#ffd470');
  sGrad.addColorStop(0.45, '#eea134');
  sGrad.addColorStop(0.8, '#c66a14');
  sGrad.addColorStop(1.0, '#8d4009');
  sctx.fillStyle = sGrad;
  sctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 240; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 2 + Math.random() * 6;
    sctx.fillStyle =
      Math.random() > 0.45 ? 'rgba(118, 46, 6, 0.24)' : 'rgba(255, 232, 168, 0.32)';
    sctx.beginPath();
    sctx.arc(x, y, r, 0, Math.PI * 2);
    sctx.fill();
  }

  // 3. 侧面：深色鱼皮鳞纹
  const skinCanvas = makeCanvas(size, size);
  const kctx = skinCanvas.getContext('2d');
  kctx.fillStyle = '#3f3e3b';
  kctx.fillRect(0, 0, size, size);
  for (let row = 0; row < 20; row++) {
    for (let col = 0; col < 20; col++) {
      const x = col * 14 + (row % 2) * 7;
      const y = row * 14;
      kctx.fillStyle = row % 2 === 0 ? 'rgba(145, 140, 124, 0.4)' : 'rgba(24, 24, 22, 0.5)';
      kctx.beginPath();
      kctx.arc(x, y, 6, 0, Math.PI, false);
      kctx.fill();
    }
  }

  const paleMap = new THREE.CanvasTexture(paleCanvas);
  paleMap.colorSpace = THREE.SRGBColorSpace;
  const searMap = new THREE.CanvasTexture(searCanvas);
  searMap.colorSpace = THREE.SRGBColorSpace;
  const skinMap = new THREE.CanvasTexture(skinCanvas);
  skinMap.colorSpace = THREE.SRGBColorSpace;

  return { paleMap, searMap, skinMap };
}

/** 鱼皮被粘掉后的「破皮」贴图：不规则浅色鱼肉斑 + 深色卷边（透明底） */
export function createFishTornSkinTexture() {
  const size = 128;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const pts = 11;
  ctx.beginPath();
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const r = size * (0.3 + 0.1 * Math.sin(i * 2.3) + 0.06 * Math.cos(i * 3.7));
    const x = size / 2 + Math.cos(a) * r;
    const y = size / 2 + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();

  // 露出的嫩鱼肉
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size * 0.42);
  grad.addColorStop(0.0, '#f6e7d0');
  grad.addColorStop(0.7, '#ecd6b6');
  grad.addColorStop(1.0, '#d9b98e');
  ctx.fillStyle = grad;
  ctx.fill();

  // 撕裂处卷起发焦的深色边
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(92, 48, 20, 0.82)';
  ctx.stroke();

  // 鱼肉纤维细纹
  ctx.strokeStyle = 'rgba(176, 132, 92, 0.45)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 8 + i * 6, 0.4 + i * 0.3, Math.PI * 1.3 + i * 0.3);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 凹陷圆形大拇指木纹凹窝贴图（左上受暗影、右下泛暖木高光） */
export function createThumbDimpleTexture() {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // 内凹真实阴影渐变（对应左上主光）
  const grad = ctx.createLinearGradient(size * 0.2, size * 0.15, size * 0.82, size * 0.85);
  grad.addColorStop(0.0, 'rgba(130, 74, 28, 0.72)');
  grad.addColorStop(0.45, 'rgba(176, 114, 56, 0.42)');
  grad.addColorStop(0.85, 'rgba(244, 206, 158, 0.52)');
  grad.addColorStop(1.0, 'rgba(255, 228, 186, 0.65)');

  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.44, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // 极柔和外缘过渡
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(155, 96, 42, 0.24)';
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 食材通用凹凸贴图（多尺度起伏 + 细颗粒 + 气孔），让煎面/鱼皮/豆腐不再像塑料。
 * 灰度图，颜色由材质 color 决定；UV 已按整块归一化到 0~1。
 */
export function createFoodBumpTexture() {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // 大尺度起伏（煎面鼓包 / 鱼皮不平）
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 12 + Math.random() * 26;
    const v = Math.random() > 0.5 ? 255 : 0;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${v}, ${v}, ${v}, 0.17)`);
    g.addColorStop(1, `rgba(${v}, ${v}, ${v}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // 细颗粒
  for (let i = 0; i < 5200; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 0.6 + Math.random() * 1.6;
    const v = 86 + Math.floor(Math.random() * 96);
    ctx.fillStyle = `rgba(${v}, ${v}, ${v}, 0.5)`;
    ctx.fillRect(x, y, r, r);
  }

  // 气孔小凹坑（热油煎出的蜂窝感）
  for (let i = 0; i < 110; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 1.4 + Math.random() * 3.6;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.6)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * 锅巴蕾丝纹理：灰度亮度 + 透明气孔（蕾丝感），颜色由材质 color 决定，
 * 这样「越煎越焦」的变色逻辑不用改。
 */
export function createCrustLaceTexture() {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // 1. 不规则焦黄底
  for (let i = 0; i < 300; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * size * 0.5;
    const x = size / 2 + Math.cos(a) * r;
    const y = size / 2 + Math.sin(a) * r;
    const rad = 5 + Math.random() * 15;
    const v = 150 + Math.floor(Math.random() * 105);
    ctx.fillStyle = `rgba(${v}, ${v}, ${v}, 0.92)`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. 深色焦斑
  for (let i = 0; i < 90; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * size * 0.5;
    const x = size / 2 + Math.cos(a) * r;
    const y = size / 2 + Math.sin(a) * r;
    const rad = 2 + Math.random() * 7;
    ctx.fillStyle = `rgba(70, 70, 70, ${0.25 + Math.random() * 0.35})`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. 气孔：挖成透明洞 → 蕾丝锅巴
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 150; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * size * 0.48;
    const x = size / 2 + Math.cos(a) * r;
    const y = size / 2 + Math.sin(a) * r;
    const rad = 1.4 + Math.random() * 5.2;
    ctx.fillStyle = `rgba(0, 0, 0, ${0.55 + Math.random() * 0.45})`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 整条小黄鱼的鱼侧皮肤（俯视看到的那一面）：
 * 画布 x = 体长（0 尾 → 1 头），画布 y = 体高（顶 = 背，底 = 腹）。
 * 背灰黄、侧银黄、腹乳白，带鳞片弧纹、侧线、鳃盖弧线与嘴。
 */
export function createCroakerSkinTexture() {
  const w = 512;
  const h = 192;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // 1. 背深腹浅的银黄渐变
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, '#8d8762');
  g.addColorStop(0.32, '#c6bd8b');
  g.addColorStop(0.68, '#e6daae');
  g.addColorStop(1.0, '#f5eecf');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // 2. 鳞片：交错弧线
  ctx.strokeStyle = 'rgba(118, 108, 68, 0.3)';
  ctx.lineWidth = 1.2;
  const sx = 11;
  const sy = 9;
  for (let y = 0; y < h + sy; y += sy) {
    const off = (Math.floor(y / sy) % 2) * (sx / 2);
    for (let x = off; x < w + sx; x += sx) {
      ctx.beginPath();
      ctx.arc(x, y, sx * 0.62, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
  }

  // 3. 侧线
  ctx.strokeStyle = 'rgba(104, 94, 54, 0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.1, h * 0.42);
  ctx.quadraticCurveTo(w * 0.5, h * 0.36, w * 0.78, h * 0.44);
  ctx.stroke();

  // 4. 鳃盖弧线（朝尾部鼓出）
  ctx.strokeStyle = 'rgba(88, 78, 48, 0.7)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(w * 0.87, h * 0.5, h * 0.42, Math.PI * 0.62, Math.PI * 1.38);
  ctx.stroke();

  // 5. 头部略深
  const hg = ctx.createLinearGradient(w * 0.74, 0, w, 0);
  hg.addColorStop(0, 'rgba(108, 98, 58, 0)');
  hg.addColorStop(1, 'rgba(108, 98, 58, 0.36)');
  ctx.fillStyle = hg;
  ctx.fillRect(w * 0.74, 0, w * 0.26, h);

  // 6. 嘴
  ctx.strokeStyle = 'rgba(68, 58, 38, 0.75)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(w * 0.995, h * 0.52);
  ctx.lineTo(w * 0.95, h * 0.57);
  ctx.stroke();

  // 7. 细碎反光斑点
  for (let i = 0; i < 280; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    ctx.fillStyle = `rgba(255, 250, 225, ${0.1 + Math.random() * 0.22})`;
    ctx.fillRect(x, y, 1.5 + Math.random() * 2.5, 1 + Math.random() * 1.6);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 香菇菌盖顶面（俯视）：棕褐菌盖 + 十字花刀（奶白切口） */
export function createShiitakeCapTexture() {
  const s = 512;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const c = s / 2;

  // 1. 菌盖底色：中心浅、边缘深的棕褐径向渐变
  const g = ctx.createRadialGradient(c, c, s * 0.04, c, c, s * 0.5);
  g.addColorStop(0.0, '#a87444');
  g.addColorStop(0.5, '#86552c');
  g.addColorStop(1.0, '#5c3719');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);

  // 2. 放射状细纹
  ctx.strokeStyle = 'rgba(58, 32, 12, 0.22)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2 + (i % 3) * 0.02;
    const r0 = s * (0.08 + ((i * 7) % 10) / 70);
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.lineTo(c + Math.cos(a) * s * 0.49, c + Math.sin(a) * s * 0.49);
    ctx.stroke();
  }

  // 3. 十字花刀：两道张开的奶白切口（先画深色切口阴影，再画奶白切面）
  const drawCut = (angle) => {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(angle);
    ctx.fillStyle = 'rgba(38, 18, 6, 0.6)';
    ctx.beginPath();
    ctx.moveTo(-s * 0.35, 0);
    ctx.quadraticCurveTo(0, -s * 0.055, s * 0.35, 0);
    ctx.quadraticCurveTo(0, s * 0.055, -s * 0.35, 0);
    ctx.fill();
    ctx.fillStyle = '#f3e2c4';
    ctx.beginPath();
    ctx.moveTo(-s * 0.31, 0);
    ctx.quadraticCurveTo(0, -s * 0.032, s * 0.31, 0);
    ctx.quadraticCurveTo(0, s * 0.032, -s * 0.31, 0);
    ctx.fill();
    // 切面里的细纤维纹
    ctx.strokeStyle = 'rgba(196, 164, 116, 0.55)';
    ctx.lineWidth = 1.5;
    for (let k = -4; k <= 4; k++) {
      ctx.beginPath();
      ctx.moveTo(k * s * 0.06, -s * 0.014);
      ctx.lineTo(k * s * 0.06, s * 0.014);
      ctx.stroke();
    }
    ctx.restore();
  };
  drawCut(Math.PI * 0.25);
  drawCut(Math.PI * 0.75);

  // 4. 菌盖边缘一圈深色
  ctx.strokeStyle = 'rgba(44, 24, 10, 0.5)';
  ctx.lineWidth = s * 0.045;
  ctx.beginPath();
  ctx.arc(c, c, s * 0.475, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 香菇底面菌褶（煎面）：奶白底 + 放射状菌褶纹，煎后整体转金黄 */
export function createShiitakeGillTexture() {
  const s = 256;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');
  const c = s / 2;

  const g = ctx.createRadialGradient(c, c, s * 0.05, c, c, s * 0.5);
  g.addColorStop(0.0, '#f6ead2');
  g.addColorStop(0.7, '#ecd9b4');
  g.addColorStop(1.0, '#d9bf90');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);

  // 菌褶：密密的放射线
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2;
    const r0 = s * 0.13;
    ctx.strokeStyle = i % 2 ? 'rgba(150, 118, 72, 0.55)' : 'rgba(168, 136, 88, 0.4)';
    ctx.lineWidth = i % 2 ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.lineTo(c + Math.cos(a) * s * 0.49, c + Math.sin(a) * s * 0.49);
    ctx.stroke();
  }

  // 中心菌柄切口
  ctx.fillStyle = '#f8efdc';
  ctx.beginPath();
  ctx.arc(c, c, s * 0.13, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 苦瓜表皮：翠绿底 + 浅色疣点与纵向棱纹 */
export function createBitterMelonTexture() {
  const s = 256;
  const canvas = makeCanvas(s, s);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#4fa62b';
  ctx.fillRect(0, 0, s, s);

  // 深浅交错的绿斑
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const r = 8 + Math.random() * 22;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(120, 200, 70, 0.28)' : 'rgba(30, 96, 20, 0.26)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 疣点（苦瓜表面的颗粒）
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    ctx.fillStyle = `rgba(190, 236, 130, ${0.35 + Math.random() * 0.4})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.4 + Math.random() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
