import * as THREE from 'three';
import {
  createFishTextures,
  createFishTornSkinTexture,
  createFoodBumpTexture,
  createCrustLaceTexture,
  createCroakerSkinTexture,
  createShiitakeCapTexture,
  createShiitakeGillTexture,
  createBitterMelonTexture,
} from './textures.js';
import { PAN_CENTER_Y, PAN_INNER_R, PAN_OUTER_R, getPanFloorZ } from './wokBuilder.js';
import { createCookingEgg } from './eggEntity.js';

export const EGG_UNSTICK_COOK = 0.45;
export const EGG_TEAR_COOK = 0.43;
export const FISH_UNSTICK_COOK = 0.34;
/** 鱼块底面煎到这个熟度后开始发焦 */
export const FISH_CHAR_START = 0.72;
/** 焦色达到这个值算「煎糊的一块」 */
export const FISH_CHAR_COUNT_AT = 0.6;
/** 煎糊的鱼块达到这个数量即失败 */
export const FISH_CHAR_FAIL = 3;
/** 第二关：金黄面朝上的鱼块达到这个数量即通关（HUD 与判定共用，不再硬编码 9） */
export const FISH_GOLDEN_CLEAR = 9;
/** 蛋炒饭：单粒焦色达到这个值计入「焦糊米粒」（与鱼块阈值解耦，改鱼不会悄悄改炒饭失败线） */
export const RICE_CHAR_COUNT_AT = 0.6;
/** 蛋炒饭：焦糊米粒占比超过这个值即失败 */
export const RICE_CHAR_FAIL_RATIO = 0.25;
/** 蛋炒饭：熟度达到这个值即出锅 */
export const RICE_DONE_CLEAR = 0.98;
/** 蛋炒饭：连续贴锅超过这个秒数开始焦糊（关卡表与判定共用） */
/** 锅巴脆边提前多久开始长出来（以 bondAt 为基准，熟度差）；定型（unstickCook）时就开始长 */
const CRUST_GROW_LEAD = 0.1;

const RICE_BURN_SECONDS = 5.6;
/** 蛋炒饭：单粒从生白到金黄需要的贴锅秒数 */
export const RICE_COOK_SECONDS = 12;

/**
 * 关卡顺序（2026-12-06 按作者要求重排）：
 * 0 荷包蛋 / 1 香煎鱼块 / 2 香煎小黄鱼 / 3 葱香蛋饼 / 4 干煎豆腐 / 5 黄金蛋炒饭（最难，收尾）
 * 玩法分发一律按 `kind`，不要再用 levelIndex 硬编码（改顺序不会再踩坑）。
 */
export const LEVEL_META = [
  {
    id: 0,
    code: '01',
    kind: 'egg',
    name: '荷包蛋',
    hint: '等蛋白变白脱锅再翻面',
    burnSeconds: 9.8,
    dropPenalty: 30,
  },
  {
    id: 1,
    code: '02',
    kind: 'fish',
    name: '香煎鱼块',
    hint: '先煎 2 秒定型，再颠到金黄',
    burnSeconds: 8.4,
    dropPenalty: 20,
  },
  {
    id: 2,
    code: '03',
    kind: 'croaker',
    name: '香煎小黄鱼',
    hint: '鱼身长易甩飞，轻颠翻面',
    burnSeconds: 10,
    dropPenalty: 40,
  },
  {
    id: 3,
    code: '04',
    kind: 'pancake',
    name: '葱香蛋饼',
    hint: '先定型再翻，翻早会破',
    burnSeconds: 7.6,
    dropPenalty: 30,
  },
  {
    id: 4,
    code: '05',
    kind: 'tofu',
    name: '干煎豆腐',
    hint: '豆腐易碎，轻颠，两面金黄',
    burnSeconds: 8.0,
    dropPenalty: 20,
  },
  {
    id: 5,
    code: '06',
    kind: 'veggie',
    name: '香菇煎苦瓜',
    hint: '香菇苦瓜都要煎定型再翻',
    burnSeconds: 8.6,
    dropPenalty: 25,
  },
];

/**
 * 块状食材关卡（第二关鱼块 + 第四/五/六关）的差异化参数。
 * 同一套「粘锅 → 定型脱锅 → 翻面 → 按块火候」机制，靠这张表做出不同难点：
 * - fish：单面金黄即可，翻面率跟力度挂钩
 * - croaker：鱼身长易甩飞，条数多，翻面率整体偏低
 * - pancake：粘得久、翻早会破，块数多但每张都要煎好
 * - tofu：必须轻颠（重颠直接碎），且两面都要煎到金黄
 *
 * 锅巴（bond）：同一面煎到 bondAt 之后，挨着的食材会粘成一整片，
 * 之后只能整片一起翻（成功率 bondFlipOk），翻过去片里每块都算做好；
 * 代价是整片一起糊——片里有一块焦了，整片都计入焦糊。
 */
export const CHUNK_LEVELS = {
  fish: {
    kind: 'fish',
    preGolden: 2,
    burnSeconds: 8.4,
    maxDrops: 2,
    unstickCook: FISH_UNSTICK_COOK,
    charStart: FISH_CHAR_START,
    charCountAt: FISH_CHAR_COUNT_AT,
    charFail: FISH_CHAR_FAIL,
    goldenClear: FISH_GOLDEN_CLEAR,
    needBothSides: false,
    goldenAt: 0,
    flipOk: { light: 0.88, mid: 0.7, heavy: 0.55 },
    flipBack: { light: 0.08, mid: 0.18, heavy: 0.34 },
    breakPower: 0,
    breakOnEarly: false,
    breakFail: 0,
    bondAt: 0.44,
    bondFlipOk: 0.96,
    perGolden: 15,
    clearBonus: 60,
    unit: '块',
    stickyHint: '还粘锅，先煎定型再翻',
    detachHint: '定型了！等脆边连成一片',
    clearText: () => '焦香出锅！鱼段翻匀',
    failDrop: () => '鱼块掉出锅了 · 颠轻点',
    failChar: () => '鱼块煎糊了 · 红屏前翻面',
    failBreak: null,
  },
  croaker: {
    kind: 'croaker',
    preGolden: 0,
    burnSeconds: 10,
    maxDrops: 3,
    unstickCook: 0.36,
    charStart: 0.85,
    charCountAt: 0.6,
    charFail: 5,
    goldenClear: 17,
    needBothSides: false,
    goldenAt: 0,
    flipOk: { light: 0.76, mid: 0.6, heavy: 0.4 },
    flipBack: { light: 0.1, mid: 0.2, heavy: 0.4 },
    breakPower: 0,
    breakOnEarly: false,
    breakFail: 0,
    bondAt: 0.46,
    bondFlipOk: 0.95,
    perGolden: 25,
    clearBonus: 100,
    unit: '条',
    stickyHint: '还粘锅，先煎定型再翻',
    detachHint: '定型了！等脆边连成一片',
    clearText: () => '金黄酥脆！小黄鱼出锅',
    failDrop: () => '小黄鱼掉出锅了 · 颠轻点',
    failChar: () => '小黄鱼煎糊了 · 红屏前翻面',
    failBreak: null,
  },
  pancake: {
    kind: 'pancake',
    preGolden: 0,
    burnSeconds: 7.6,
    maxDrops: 2,
    unstickCook: 0.5,
    charStart: 0.82,
    charCountAt: 0.6,
    charFail: 3,
    goldenClear: 6,
    needBothSides: false,
    goldenAt: 0,
    flipOk: { light: 0.85, mid: 0.7, heavy: 0.5 },
    flipBack: { light: 0.05, mid: 0.12, heavy: 0.3 },
    breakPower: 0,
    breakOnEarly: true,
    breakFail: 3,
    bondAt: 0.55,
    crustScale: 1.36,
    bondFlipOk: 0.95,
    perGolden: 30,
    clearBonus: 120,
    unit: '张',
    stickyHint: '还没定型，翻早会破',
    detachHint: '定型了！等脆边连成一片',
    clearText: () => '葱香四溢！蛋饼煎好',
    failDrop: () => '蛋饼掉出锅了 · 颠轻点',
    failChar: () => '蛋饼煎糊了 · 红屏前翻面',
    failBreak: () => '蛋饼翻破了 · 定型再翻',
  },
  tofu: {
    kind: 'tofu',
    preGolden: 0,
    burnSeconds: 8.0,
    maxDrops: 3,
    unstickCook: 0.4,
    charStart: 0.75,
    charCountAt: 0.6,
    charFail: 4,
    goldenClear: 20,
    needBothSides: true,
    goldenAt: 0.45,
    flipOk: { light: 0.9, mid: 0.76, heavy: 0.6 },
    flipBack: { light: 0.05, mid: 0.14, heavy: 0.3 },
    breakPower: 1.15,
    breakOnEarly: false,
    breakFail: 4,
    bondAt: 0.5,
    bondFlipOk: 0.96,
    perGolden: 20,
    clearBonus: 80,
    unit: '块',
    stickyHint: '还粘锅，先煎定型再翻',
    detachHint: '定型了！等脆边连成一片',
    clearText: () => '两面金黄！豆腐煎透',
    failDrop: () => '豆腐掉出锅了 · 颠轻点',
    failChar: () => '豆腐煎糊了 · 两面都要煎',
    failBreak: () => '豆腐颠碎了 · 只能轻颠',
  },
  veggie: {
    kind: 'veggie',
    preGolden: 0,
    burnSeconds: 8.6,
    maxDrops: 2,
    unstickCook: 0.4,
    charStart: 0.8,
    charCountAt: 0.6,
    charFail: 3,
    goldenClear: 10,
    needBothSides: false,
    goldenAt: 0,
    flipOk: { light: 0.86, mid: 0.72, heavy: 0.55 },
    flipBack: { light: 0.06, mid: 0.14, heavy: 0.3 },
    breakPower: 0,
    breakOnEarly: false,
    breakFail: 0,
    bondAt: 0.5,
    bondFlipOk: 0.95,
    perGolden: 20,
    clearBonus: 100,
    unit: '块',
    stickyHint: '还粘锅，先煎定型再翻',
    detachHint: '定型了！等脆边连成一片',
    clearText: () => '香菇苦瓜煎好了',
    failDrop: () => '食材掉出锅了 · 颠轻点',
    failChar: () => '煎糊了 · 红屏前翻面',
    failBreak: null,
  },
};

/**
 * 物理量纲（2026-12-06 重调「重量感」）
 * 原来 GRAVITY=-17.6、起跳 vz≈5~11，滞空 1.1~1.3 秒，食材像气球一样飘。
 * 现在把重力提到 -55，同时把起跳速度放大 1.75 倍 —— 抛物线最高点几乎不变，
 * 但滞空缩短到约 0.45~0.75 秒，下落明显更「沉」；水平速度放大 1.45 倍，
 * 抵消滞空变短带来的位移损失，甩飞风险保持不变。
 * 改这两个常量时，所有按「落地冲击速度」写的阈值都要跟着换算（见 IMPACT_*）。
 */
const GRAVITY = -55;
const TOSS_VZ_SCALE = 1.75;
const TOSS_H_SCALE = 1.45;
/** 落地冲击速度阈值（= 旧阈值 × TOSS_VZ_SCALE） */
const IMPACT_LAND = 1.3 * TOSS_VZ_SCALE;
const IMPACT_BOUNCE = 2.2 * TOSS_VZ_SCALE;
const IMPACT_SPARK_FULL = 9 * TOSS_VZ_SCALE;
const IMPACT_YOLK_BREAK = 9.0 * TOSS_VZ_SCALE;
/** 饭团落地撞击震散：bond 扣减 = 冲击速度 / 这个值（越大越难震散） */
const CLUMP_SHATTER_DIVISOR = 16 * TOSS_VZ_SCALE;


/**
 * 蛋液流动度：前期稀（更爱流）、后期稠（临近凝固迅速变稠），不再是线性。
 * cook 到达 EGG_UNSTICK_COOK 时归零，settleFluid() 冻形。
 */
function eggFluidity(cook) {
  const r = THREE.MathUtils.clamp(cook / EGG_UNSTICK_COOK, 0, 1);
  return Math.pow(1 - r, 0.6);
}

function buildFishChunkMesh(fishTextures, seed) {
  const group = new THREE.Group();

  const w = 0.44 + (seed % 3) * 0.05;
  const h = 0.34 + ((seed + 1) % 3) * 0.04;

  const shape = new THREE.Shape();
  shape.moveTo(-w * 0.72, -h * 0.65);
  shape.quadraticCurveTo(0, -h * 0.92, w * 0.78, -h * 0.58);
  shape.quadraticCurveTo(w * 0.96, 0, w * 0.68, h * 0.68);
  shape.quadraticCurveTo(0, h * 0.92, -w * 0.72, h * 0.62);
  shape.quadraticCurveTo(-w * 0.94, 0, -w * 0.72, -h * 0.65);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.06,
    bevelSegments: 3,
    curveSegments: 16,
  });
  geo.center();

  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const sx = bb.max.x - bb.min.x;
  const sy = bb.max.y - bb.min.y;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) - bb.min.x) / sx, (pos.getY(i) - bb.min.y) / sy);
  }

  const skinMat = new THREE.MeshStandardMaterial({
    map: fishTextures.skinMap,
    roughness: 0.55,
    metalness: 0.08,
  });
  const paleMat = new THREE.MeshStandardMaterial({
    map: fishTextures.paleMap,
    color: new THREE.Color(0xffffff),
    roughness: 0.36,
    metalness: 0.02,
  });

  const bodyMesh = new THREE.Mesh(geo, [paleMat, skinMat]);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  const searGeo = new THREE.ShapeGeometry(shape, 18);
  searGeo.computeBoundingBox();
  const sbb = searGeo.boundingBox;
  const spos = searGeo.attributes.position;
  const suv = searGeo.attributes.uv;
  for (let i = 0; i < spos.count; i++) {
    suv.setXY(
      i,
      (spos.getX(i) - sbb.min.x) / (sbb.max.x - sbb.min.x),
      (spos.getY(i) - sbb.min.y) / (sbb.max.y - sbb.min.y)
    );
  }
  searGeo.rotateY(Math.PI);
  const searMat = new THREE.MeshStandardMaterial({
    map: fishTextures.searMap,
    color: new THREE.Color(0xffffff),
    roughness: 0.42,
    metalness: 0.02,
  });
  const searMesh = new THREE.Mesh(searGeo, searMat);
  searMesh.position.z = -0.155;
  searMesh.castShadow = true;
  searMesh.receiveShadow = true;
  group.add(searMesh);

  // 破皮面片：鱼皮还没煎定型就强行颠锅，会粘掉一块鱼皮（默认隐藏）
  const tornGeo = new THREE.PlaneGeometry(0.3, 0.3);
  const tornMat = new THREE.MeshStandardMaterial({
    map: fishTextures.tornMap,
    transparent: true,
    alphaTest: 0.08,
    roughness: 0.5,
    metalness: 0.02,
  });
  const tornPatch = new THREE.Mesh(tornGeo, tornMat);
  const a = seed * 2.399;
  tornPatch.position.set(Math.cos(a) * w * 0.3, Math.sin(a) * h * 0.3, 0.158);
  tornPatch.rotation.z = a;
  tornPatch.scale.setScalar(0.85 + ((seed * 7) % 5) * 0.09);
  tornPatch.visible = false;
  group.add(tornPatch);

  return {
    group,
    radius: Math.max(w, h) * 0.86,
    scorchMats: [paleMat, searMat],
    tornPatch,
  };
}

function buildRicePiece(kind) {
  if (kind === 'rice') {
    const geo = new THREE.CapsuleGeometry(0.066, 0.13, 6, 10);
    // 开局是微白偏淡的蒸米饭色，随着连颠出锅气逐渐染成金黄蛋炒饭！
    const rawPalette = [0xf4edd8, 0xf7f1df, 0xefe7ce, 0xf5eedb];
    const goldPalette = [0xf5be45, 0xf8cc5c, 0xebb035, 0xf3c24f];
    const idx = Math.floor(Math.random() * rawPalette.length);
    const rawColor = new THREE.Color(rawPalette[idx]);
    const goldColor = new THREE.Color(goldPalette[idx]);
    const mat = new THREE.MeshStandardMaterial({
      color: rawColor.clone(),
      roughness: 0.24,
      metalness: 0.02,
    });
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = false;
    m.receiveShadow = true;
    return { mesh: m, radius: 0.105, mat, rawColor, goldColor };
  }
  if (kind === 'eggBit') {
    const geo = new THREE.IcosahedronGeometry(0.165, 2);
    const p = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const bump = 0.88 + 0.16 * Math.sin(v.x * 18 + v.y * 14) * Math.cos(v.z * 16);
      v.multiplyScalar(bump);
      p.setXYZ(i, v.x * 1.12, v.y * 0.96, v.z * 0.88);
    }
    geo.computeVertexNormals();
    const rawColor = new THREE.Color(0xffe066);
    const goldColor = new THREE.Color(0xffbd1f);
    const mat = new THREE.MeshStandardMaterial({
      color: rawColor.clone(),
      roughness: 0.34,
      metalness: 0.01,
    });
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return { mesh: m, radius: 0.17, mat, rawColor, goldColor };
  }
  const geo = new THREE.TorusGeometry(0.105, 0.044, 10, 20);
  const rawColor = new THREE.Color(0x4ba928);
  const goldColor = new THREE.Color(0x3e9620);
  const mat = new THREE.MeshStandardMaterial({
    color: rawColor.clone(),
    roughness: 0.28,
    metalness: 0.02,
  });
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return { mesh: m, radius: 0.13, mat, rawColor, goldColor };
}

/**
 * 给食材材质统一加上凹凸贴图（煎面气孔 / 鱼皮起伏 / 豆腐蜂窝），不再像塑料。
 * 透明贴图面片（破皮补丁等）与没有 UV 的几何体跳过。
 */
function applyFoodBump(root, bumpMap) {
  if (!bumpMap || !root) return;
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.uv) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m || !m.isMeshStandardMaterial) continue;
      if (m.map && m.transparent) continue;
      if (m.bumpMap) continue;
      m.bumpMap = bumpMap;
      // 煎面（sear）起伏最明显，食材本体次之
      m.bumpScale = m.userData && m.userData.bumpScale ? m.userData.bumpScale : 1.7;
      m.needsUpdate = true;
    }
  });
}

/** 把几何体 UV 归一化到 0~1，让程序化纹理铺满整块 */
function normalizeUv(geo) {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const sx = bb.max.x - bb.min.x || 1;
  const sy = bb.max.y - bb.min.y || 1;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) - bb.min.x) / sx, (pos.getY(i) - bb.min.y) / sy);
  }
}

/** 破皮 / 破口面片：默认隐藏，出问题时显示在生面（+Z）上 */
function makeTornPatch(tornMap, size, z, seed) {
  const geo = new THREE.PlaneGeometry(size, size);
  const mat = new THREE.MeshStandardMaterial({
    map: tornMap,
    transparent: true,
    alphaTest: 0.08,
    roughness: 0.5,
    metalness: 0.02,
  });
  const patch = new THREE.Mesh(geo, mat);
  const a = seed * 2.399;
  patch.position.set(Math.cos(a) * size * 0.12, Math.sin(a) * size * 0.12, z);
  patch.rotation.z = a;
  patch.scale.setScalar(0.85 + ((seed * 7) % 5) * 0.09);
  patch.visible = false;
  return patch;
}

/** 第四关：干煎豆腐块（方块，生面朝上、煎面在底；背面煎熟后由 _updateChunkSear 染金黄） */
function buildTofuCubeMesh(textures, seed) {
  const group = new THREE.Group();
  const s = 0.4 + (seed % 3) * 0.035;
  const h = s * 0.5;
  const c = 0.05;
  const shape = new THREE.Shape();
  shape.moveTo(-h + c, -h);
  shape.lineTo(h - c, -h);
  shape.quadraticCurveTo(h, -h, h, -h + c);
  shape.lineTo(h, h - c);
  shape.quadraticCurveTo(h, h, h - c, h);
  shape.lineTo(-h + c, h);
  shape.quadraticCurveTo(-h, h, -h, h - c);
  shape.lineTo(-h, -h + c);
  shape.quadraticCurveTo(-h, -h, -h + c, -h);

  const depth = 0.2;
  const bevel = 0.025;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geo.center();
  normalizeUv(geo);

  const bodyMat = new THREE.MeshStandardMaterial({
    map: textures.paleMap,
    color: 0xfff7e6,
    roughness: 0.58,
    metalness: 0.0,
  });
  const body = new THREE.Mesh(geo, bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const searGeo = new THREE.ShapeGeometry(shape, 6);
  normalizeUv(searGeo);
  searGeo.rotateY(Math.PI);
  const searMat = new THREE.MeshStandardMaterial({
    map: textures.searMap,
    roughness: 0.5,
    metalness: 0.0,
  });
  const sear = new THREE.Mesh(searGeo, searMat);
  sear.position.z = -(depth * 0.5 + bevel + 0.004);
  group.add(sear);

  const patch = makeTornPatch(textures.tornMap, s * 0.62, depth * 0.5 + bevel + 0.004, seed);
  group.add(patch);

  return {
    group,
    radius: s * 0.72,
    halfW: s * 0.5,
    halfL: s * 0.5,
    halfH: depth * 0.5 + bevel,
    scorchMats: [bodyMat, searMat],
    tornPatch: patch,
  };
}

/** 第五关：整条小黄鱼（长身 + 尾鳍 + 眼睛，鱼身长所以容易甩飞） */
/** 小黄鱼体型：t ∈ [-1 尾, +1 头] 处的半宽（背腹方向） */
function croakerHalfWidth(t, W) {
  if (t >= 0) {
    // 吻端钝尖，t≈0.2 处最宽
    const k = Math.max(0, 1 - Math.pow(t, 2.6));
    return W * 0.5 * (0.13 + 0.87 * Math.pow(k, 0.6));
  }
  // 尾柄收细
  const k = Math.pow(Math.max(0, 1 + t), 0.85);
  return W * 0.5 * (0.17 + 0.83 * k);
}

/** 网格曲面：fn(gx, gy) → [x, y, z]；flip=true 时绕序翻转（用于朝下的底面） */
function gridSurface(NX, NY, fn, flip = false) {
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let j = 0; j <= NY; j++) {
    for (let i = 0; i <= NX; i++) {
      const gx = (i / NX) * 2 - 1;
      const gy = (j / NY) * 2 - 1;
      const p = fn(gx, gy);
      positions.push(p[0], p[1], p[2]);
      uvs.push(gx * 0.5 + 0.5, gy * 0.5 + 0.5);
    }
  }
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i;
      const b = a + 1;
      const c = a + (NX + 1);
      const d = c + 1;
      if (flip) indices.push(a, d, b, a, c, d);
      else indices.push(a, b, d, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 小黄鱼（2026-12-06 重做）：原来是一块「鱼形饼干」（平挤出 + 两个黑点），完全不像鱼。
 * 现在是圆润的鱼身（网格曲面，中间鼓、边缘收）+ 叉形尾鳍 + 背鳍小刺 + 胸鳍 + 眼白瞳孔。
 * 俯视看到的是鱼的侧身：顶面 = 生鱼皮（银黄带鳞、侧线、鳃盖），底面 = 煎面（金黄焦香）。
 */
function buildCroakerMesh(textures, seed) {
  const group = new THREE.Group();
  const L = 0.78 + (seed % 3) * 0.045;
  const W = 0.28 + (seed % 2) * 0.025;
  const T = 0.11 + (seed % 2) * 0.012;
  const hl = L * 0.5;

  /** 鱼身表面高度（给定局部 x,y 处的顶面 z） */
  const bodyZ = (x, y) => {
    const gx = Math.max(-1, Math.min(1, x / hl));
    const half = croakerHalfWidth(gx, W) || 1e-4;
    const gy = Math.max(-1, Math.min(1, y / half));
    const edge = Math.sqrt(Math.max(0, 1 - gy * gy));
    const along = 1 - 0.5 * Math.pow(Math.abs(gx), 2.0);
    return T * 0.5 * edge * along * (1 + 0.12 * gy);
  };
  const bodyFn = (sign) => (gx, gy) => [
    gx * hl,
    gy * croakerHalfWidth(gx, W),
    sign *
      T *
      0.5 *
      Math.sqrt(Math.max(0, 1 - gy * gy)) *
      (1 - 0.5 * Math.pow(Math.abs(gx), 2.0)) *
      (1 + 0.12 * gy),
  ];

  const skinMat = new THREE.MeshStandardMaterial({
    map: textures.croakerSkinMap,
    roughness: 0.42,
    metalness: 0.16,
  });
  const searMat = new THREE.MeshStandardMaterial({
    map: textures.searMap,
    roughness: 0.45,
    metalness: 0.02,
  });

  const top = new THREE.Mesh(gridSurface(40, 12, bodyFn(1), false), skinMat);
  const bottom = new THREE.Mesh(gridSurface(40, 12, bodyFn(-1), true), searMat);
  top.castShadow = true;
  top.receiveShadow = true;
  bottom.castShadow = true;
  bottom.receiveShadow = true;
  group.add(top, bottom);

  // 鳍：薄薄一层黄褐色，煎过会变脆
  const finMat = new THREE.MeshStandardMaterial({
    color: 0xd9b96a,
    roughness: 0.55,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  // 尾鳍（叉形）
  const x0 = -hl * 0.94;
  const tl = L * 0.3;
  const tail = new THREE.Shape();
  tail.moveTo(x0 + 0.03, W * 0.1);
  tail.quadraticCurveTo(x0 - tl * 0.45, W * 0.34, x0 - tl, W * 0.56);
  tail.quadraticCurveTo(x0 - tl * 0.7, W * 0.17, x0 - tl * 0.55, 0);
  tail.quadraticCurveTo(x0 - tl * 0.7, -W * 0.17, x0 - tl, -W * 0.56);
  tail.quadraticCurveTo(x0 - tl * 0.45, -W * 0.34, x0 + 0.03, -W * 0.1);
  tail.closePath();
  const tailGeo = new THREE.ShapeGeometry(tail, 10);
  normalizeUv(tailGeo);
  group.add(new THREE.Mesh(tailGeo, finMat));

  // 背鳍（沿背部的一排小刺）
  const n = 7;
  const dx0 = -hl * 0.55;
  const dx1 = hl * 0.42;
  const backY = (x) => croakerHalfWidth(x / hl, W) * 0.9;
  const dorsal = new THREE.Shape();
  dorsal.moveTo(dx0, backY(dx0));
  for (let i = 0; i < n; i++) {
    const xb = dx0 + ((dx1 - dx0) * (i + 0.5)) / n;
    const xc = dx0 + ((dx1 - dx0) * (i + 1)) / n;
    dorsal.lineTo(xb, backY(xb) + 0.05 * (1 - (i / n) * 0.45));
    dorsal.lineTo(xc, backY(xc));
  }
  for (let i = n; i >= 0; i--) {
    const x = dx0 + ((dx1 - dx0) * i) / n;
    dorsal.lineTo(x, backY(x) - 0.035);
  }
  dorsal.closePath();
  const dorsalGeo = new THREE.ShapeGeometry(dorsal, 4);
  normalizeUv(dorsalGeo);
  const dorsalMesh = new THREE.Mesh(dorsalGeo, finMat);
  dorsalMesh.position.z = 0.004;
  group.add(dorsalMesh);

  // 胸鳍（贴在鱼身前部的小扇形）
  const px = hl * 0.4;
  const py = -W * 0.05;
  const pec = new THREE.Shape();
  pec.moveTo(px, py);
  pec.quadraticCurveTo(px - 0.09, py - 0.07, px - 0.2, py - 0.13);
  pec.quadraticCurveTo(px - 0.12, py - 0.02, px - 0.05, py + 0.05);
  pec.closePath();
  const pecGeo = new THREE.ShapeGeometry(pec, 8);
  normalizeUv(pecGeo);
  const pecMesh = new THREE.Mesh(pecGeo, finMat);
  pecMesh.position.z = bodyZ(px - 0.08, py - 0.05) + 0.006;
  group.add(pecMesh);

  // 眼睛：眼白 + 瞳孔，上下两面都有（翻面后看到的是另一只眼）
  const eyeWhiteGeo = new THREE.SphereGeometry(0.034, 12, 10);
  const eyePupilGeo = new THREE.SphereGeometry(0.02, 10, 8);
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf7f2e2, roughness: 0.3 });
  const eyePupilMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.2 });
  const ex = hl * 0.68;
  const ey = W * 0.1;
  const ez = bodyZ(ex, ey);
  for (const sgn of [1, -1]) {
    const white = new THREE.Mesh(eyeWhiteGeo, eyeWhiteMat);
    white.position.set(ex, ey, sgn * (ez - 0.004));
    const pupil = new THREE.Mesh(eyePupilGeo, eyePupilMat);
    pupil.position.set(ex + 0.004, ey, sgn * (ez + 0.018));
    group.add(white, pupil);
  }

  // 破皮面片（翻早了粘掉一块鱼皮）
  const patch = makeTornPatch(textures.tornMap, 0.26, bodyZ(0, 0) + 0.004, seed);
  group.add(patch);

  return {
    group,
    radius: hl * 0.84,
    halfW: W * 0.5,
    halfL: hl,
    halfH: T * 0.5,
    scorchMats: [skinMat, searMat],
    tornPatch: patch,
  };
}

/** 第六关：葱香蛋饼（圆饼 + 葱花，粘得久、翻早会破） */
function buildPancakeMesh(textures, seed) {
  const group = new THREE.Group();
  const R = 0.46 + (seed % 2) * 0.05;
  const shape = new THREE.Shape();
  shape.absarc(0, 0, R, 0, Math.PI * 2, false);

  const depth = 0.06;
  const bevel = 0.02;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 24,
  });
  geo.center();
  normalizeUv(geo);

  const bodyMat = new THREE.MeshStandardMaterial({
    map: textures.paleMap,
    color: 0xffe27a,
    roughness: 0.45,
    metalness: 0.0,
  });
  const body = new THREE.Mesh(geo, bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 葱花
  const scallionGeo = new THREE.BoxGeometry(0.075, 0.032, 0.012);
  const scallionMat = new THREE.MeshStandardMaterial({ color: 0x4ba928, roughness: 0.5 });
  for (let i = 0; i < 6; i++) {
    const a = seed * 1.7 + i * 1.05;
    const r = R * (0.18 + ((i * 37) % 10) / 15);
    const m = new THREE.Mesh(scallionGeo, scallionMat);
    m.position.set(Math.cos(a) * r, Math.sin(a) * r, depth * 0.5 + bevel + 0.004);
    m.rotation.z = a * 1.3;
    group.add(m);
  }

  const searGeo = new THREE.ShapeGeometry(shape, 24);
  normalizeUv(searGeo);
  searGeo.rotateY(Math.PI);
  const searMat = new THREE.MeshStandardMaterial({
    map: textures.searMap,
    color: 0xf2b24a,
    roughness: 0.5,
    metalness: 0.0,
  });
  const sear = new THREE.Mesh(searGeo, searMat);
  sear.position.z = -(depth * 0.5 + bevel + 0.004);
  group.add(sear);

  const patch = makeTornPatch(textures.tornMap, R * 1.1, depth * 0.5 + bevel + 0.004, seed);
  group.add(patch);

  return {
    group,
    radius: R * 0.92,
    halfH: depth * 0.5 + bevel,
    scorchMats: [bodyMat, searMat],
    tornPatch: patch,
  };
}

/**
 * 第六关：香菇（菌盖顶面十字花刀、底面菌褶朝下煎）
 */
function buildShiitakeMesh(textures, seed) {
  const group = new THREE.Group();
  const R = 0.3 + (seed % 3) * 0.022;
  const h = 0.17;

  // 菌盖：圆柱（侧面棕、顶面花刀贴图、底面菌褶），轴转到 Z
  const capGeo = new THREE.CylinderGeometry(R, R * 0.9, h, 32);
  capGeo.rotateX(Math.PI / 2);
  const sideMat = new THREE.MeshStandardMaterial({ color: 0x7a4c28, roughness: 0.72, metalness: 0 });
  const topMat = new THREE.MeshStandardMaterial({ map: textures.shroomCapMap, roughness: 0.62, metalness: 0 });
  const gillMat = new THREE.MeshStandardMaterial({ map: textures.shroomGillMap, roughness: 0.78, metalness: 0 });
  const cap = new THREE.Mesh(capGeo, [sideMat, topMat, gillMat]);
  cap.castShadow = true;
  cap.receiveShadow = true;
  group.add(cap);

  // 菌柄：菌盖底下一小截奶白圆柱（翻面/腾空时能看到）
  const stemGeo = new THREE.CylinderGeometry(0.075, 0.09, 0.07, 14);
  stemGeo.rotateX(Math.PI / 2);
  const stemMat = new THREE.MeshStandardMaterial({ color: 0xf5ead6, roughness: 0.8, metalness: 0 });
  const stem = new THREE.Mesh(stemGeo, stemMat);
  stem.position.z = -(h * 0.5 + 0.03);
  group.add(stem);

  const patch = makeTornPatch(textures.tornMap, R * 1.5, h * 0.5 + 0.006, seed);
  group.add(patch);

  return {
    group,
    radius: R * 0.95,
    halfH: h * 0.5 + 0.07,
    scorchMats: [topMat, gillMat],
    tornPatch: patch,
  };
}

/**
 * 第六关：苦瓜圈（带棱的绿环 + 中间金黄蛋液）
 */
function buildBitterMelonMesh(textures, seed) {
  const group = new THREE.Group();
  const R = 0.36 + (seed % 3) * 0.02;
  const inner = R * 0.56;
  const lobes = 11;

  // 外圈：11 道棱的波纹圆
  const shape = new THREE.Shape();
  const N = 66;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const r = R * (1 + 0.055 * Math.cos(lobes * a));
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const hole = new THREE.Path();
  hole.absarc(0, 0, inner, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const depth = 0.13;
  const bevel = 0.02;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.center();
  normalizeUv(geo);

  const ringMat = new THREE.MeshStandardMaterial({
    map: textures.melonMap,
    roughness: 0.52,
    metalness: 0.0,
  });
  const ring = new THREE.Mesh(geo, ringMat);
  ring.castShadow = true;
  ring.receiveShadow = true;
  group.add(ring);

  // 中间酿的蛋液：金黄圆饼，比瓜圈略低一点
  const eggGeo = new THREE.CylinderGeometry(inner * 1.04, inner * 1.04, depth * 0.82, 26);
  eggGeo.rotateX(Math.PI / 2);
  const eggMat = new THREE.MeshStandardMaterial({ color: 0xf6c445, roughness: 0.42, metalness: 0 });
  const egg = new THREE.Mesh(eggGeo, eggMat);
  egg.position.z = -0.006;
  group.add(egg);

  // 煎面（朝下那面）
  const searGeo = new THREE.ShapeGeometry(shape, 10);
  normalizeUv(searGeo);
  searGeo.rotateY(Math.PI);
  const searMat = new THREE.MeshStandardMaterial({
    map: textures.searMap,
    roughness: 0.5,
    metalness: 0.0,
  });
  const sear = new THREE.Mesh(searGeo, searMat);
  sear.position.z = -(depth * 0.5 + bevel + 0.004);
  group.add(sear);

  const patch = makeTornPatch(textures.tornMap, R * 1.3, depth * 0.5 + bevel + 0.004, seed);
  group.add(patch);

  return {
    group,
    radius: R * 0.94,
    halfH: depth * 0.5 + bevel,
    scorchMats: [ringMat, searMat],
    tornPatch: patch,
  };
}

const CHUNK_BUILDERS = {
  fish: (textures, seed) => {
    const built = buildFishChunkMesh(textures, seed);
    return {
      group: built.group,
      radius: built.radius * 0.85,
      halfH: 0.13,
      scorchMats: built.scorchMats,
      tornPatch: built.tornPatch,
    };
  },
  tofu: buildTofuCubeMesh,
  croaker: buildCroakerMesh,
  pancake: buildPancakeMesh,
  // 香菇苦瓜关：前 4 块是香菇，其余是苦瓜圈（与 CHUNK_LAYOUTS.veggie 的顺序一致）
  veggie: (textures, seed) => (seed < 4 ? buildShiitakeMesh(textures, seed) : buildBitterMelonMesh(textures, seed)),
};

/** 各块状食材的开局摆盘：返回 [x, y, rotZ] */
const CHUNK_LAYOUTS = {
  fish() {
    const out = [
      [0.0, 0.34],
      [-0.46, -0.28],
      [0.46, -0.26],
    ];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.25;
      const r = 1.18 + (i % 2) * 0.1;
      out.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    return out.map(([x, y]) => [
      x,
      y,
      Math.atan2(y, x) + Math.PI * 0.5 + (Math.random() - 0.5) * 0.35,
    ]);
  },
  tofu() {
    // 参考图：25 块豆腐在锅中央排成 5×5 的紧密方阵（块块相挨）
    const out = [];
    const n = 5;
    const step = 0.45;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        out.push([
          (c - (n - 1) / 2) * step + (Math.random() - 0.5) * 0.02,
          (r - (n - 1) / 2) * step + (Math.random() - 0.5) * 0.02,
        ]);
      }
    }
    return out.map(([x, y]) => [x, y, (Math.random() - 0.5) * 0.28]);
  },
  croaker() {
    // 参考图：整锅小黄鱼平行紧排成一片（全部朝同一方向），7 列 × 3 行 = 21 条
    const out = [];
    const cols = 7;
    const rows = 3;
    const dx = 0.315;
    const dy = 0.84;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        out.push([
          (c - (cols - 1) / 2) * dx + (Math.random() - 0.5) * 0.02,
          (r - (rows - 1) / 2) * dy + (Math.random() - 0.5) * 0.05,
        ]);
      }
    }
    // 全部朝 +Y（鱼头朝上），只留一点点自然的角度差
    return out.map(([x, y]) => [x, y, Math.PI * 0.5 + (Math.random() - 0.5) * 0.1]);
  },
  veggie() {
    // 香菇 4 朵 + 苦瓜圈 8 个：外圈 8 个（苦瓜/香菇交替）+ 内圈 4 个苦瓜
    // 注意前 4 个必须是香菇（CHUNK_BUILDERS.veggie 按 seed < 4 选模型）
    const out = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      out.push([Math.cos(a) * 1.12, Math.sin(a) * 1.12, i]);
    }
    // 把外圈里 4 个位置换成香菇（隔一个放一个）
    const shroomSlots = [0, 2, 4, 6];
    const ordered = [];
    for (const slot of shroomSlots) ordered.push(out[slot]);
    for (let i = 0; i < 8; i++) {
      if (!shroomSlots.includes(i)) ordered.push(out[i]);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.6;
      ordered.push([Math.cos(a) * 0.46, Math.sin(a) * 0.46, i]);
    }
    return ordered.map(([x, y]) => [x, y, Math.random() * Math.PI * 2]);
  },
  pancake() {
    // 6 张围一圈，饼边几乎相碰
    const out = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.5;
      out.push([Math.cos(a) * 1.02, Math.sin(a) * 1.02]);
    }
    return out.map(([x, y]) => [x, y, Math.random() * Math.PI]);
  },
};

export class LevelManager {
  constructor(scene, callbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
    this.fishTextures = createFishTextures();
    this.fishTextures.tornMap = createFishTornSkinTexture();
    this.fishTextures.croakerSkinMap = createCroakerSkinTexture();
    this.fishTextures.shroomCapMap = createShiitakeCapTexture();
    this.fishTextures.shroomGillMap = createShiitakeGillTexture();
    this.fishTextures.melonMap = createBitterMelonTexture();
    // 食材通用凹凸（煎面/鱼皮/豆腐的气孔与起伏）与锅巴蕾丝纹理（灰度 + 透明气孔）
    this.foodBumpMap = createFoodBumpTexture();
    this.crustLaceMap = createCrustLaceTexture();

    this.foodRoot = new THREE.Group();
    this.foodRoot.position.set(0, PAN_CENTER_Y, 0);
    this.scene.add(this.foodRoot);

    this.levelIndex = 0;
    this.kind = LEVEL_META[0].kind;
    this.items = [];
    this.clumps = [];
    this.state = 'playing';
    this.score = 100;
    this.totalTosses = 0;
    this.totalDrops = 0;
    this.levelTosses = 0;
    this.eggFlippedHold = 0;
    this.lastLandSoundAt = 0;
    // 「PERFECT」反馈：同一片锅巴一次只弹一次，连续成功会累计连击
    this._lastPerfectAt = 0;
    this._lastPerfectComboAt = 0;
    this.perfectCombo = 0;
    this.clearedLevels = new Set();

    // 体感倾斜状态（-1 ~ 1）
    this.tiltX = 0;
    this.tiltY = 0;
    this.prevTiltX = 0;
    this.prevTiltY = 0;
    this.steepTiltHold = 0;

    // 火候 / 判定状态
    this.heatRatio = 0;
    this.lastHeatWarnAt = 0;
    this.prevGoldenFishCount = 0;
    this.fishGolden = 0;
    this.fishCharred = 0;
    this.fishDetachedNotified = false;
    this.eggDetachedNotified = false;
    this.riceDoneness = 0;
    this.riceCharRatio = 0;
    this.riceMaxRest = 0;
    this.riceMilestone = 0;
    this.chunkCfg = null;
    this.chunkBroken = 0;
    this.crustGroups = [];
    this.crustPairs = [];
    this.crustNotified = false;

    this._tmpUp = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpQuat2 = new THREE.Quaternion();
    this._tmpV3 = new THREE.Vector3();
    this._charColor = new THREE.Color(0x3a2012);
    this._goldColor = new THREE.Color(0xf0b445);
    this._crustBaseColor = new THREE.Color(0xc98a2e);
    this._yolkChar = new THREE.Color(0x52250a);
    this._tmpColor = new THREE.Color();
  }

  resetGame() {
    this.clearedLevels.clear();
    this.score = 100;
    this.totalTosses = 0;
    this.totalDrops = 0;
    this.loadLevel(0);
  }

  loadLevel(index) {
    const meta = LEVEL_META[index] || LEVEL_META[0];
    this.levelIndex = index;
    this.kind = meta.kind;
    this.state = 'playing';
    this.callbacks.onLevelWillLoad(index);
    this.levelTosses = 0;
    this.eggFlippedHold = 0;
    this.heatRatio = 0;
    this.lastHeatWarnAt = 0;
    this.steepTiltHold = 0;
    this.fishDetachedNotified = false;
    this.eggDetachedNotified = false;
    this.fishGolden = 0;
    this.fishCharred = 0;
    this.riceDoneness = 0;
    this.riceCharRatio = 0;
    this.riceMaxRest = 0;
    this.riceMilestone = 0;
    this.chunkCfg = CHUNK_LEVELS[meta.kind] || null;
    this.chunkBroken = 0;

    while (this.foodRoot.children.length > 0) {
      this.foodRoot.remove(this.foodRoot.children[0]);
    }
    this.items = [];
    this.clumps = [];
    this.crustGroups = [];
    this.crustPairs = [];
    this.crustNotified = false;

    if (meta.kind === 'egg') {
      this._spawnEggLevel();
    } else if (meta.kind === 'rice') {
      this._spawnRiceLevel();
    } else if (this.chunkCfg) {
      this._spawnChunkLevel(this.chunkCfg);
    }

    this.callbacks.onHeatChange(0, false);
    this.callbacks.onLevelChange(index, this.getHUDState());
  }

  _spawnEggLevel() {
    const entity = createCookingEgg({ scale: 1.0, seed: 1 });
    const zFloor = getPanFloorZ(0) + entity.halfH;
    const startZ = zFloor + 0.5;
    entity.group.position.set(0, 0, startZ);
    entity.group.rotation.set(0, 0, -0.22);
    this.foodRoot.add(entity.group);

    this.items.push({
      ...entity,
      kind: 'egg',
      mesh: entity.group,
      pos: new THREE.Vector3(0, 0, startZ),
      vel: new THREE.Vector3(0, 0, -2.4),
      rot: new THREE.Euler(0, 0, -0.22),
      angVel: new THREE.Vector3(0, 0, 0),
      cook: 0,
      age: 0,
      detached: false,
      flipped: false,
      torn: false,
      tearProgress: 0,
      yolkBroken: false,
      yolkVel: new THREE.Vector2(0, 0),
      dropped: false,
      airborne: true,
    });
    this.callbacks.onIngredientDropIn();
  }

  /** 块状食材关卡（鱼块 / 豆腐 / 小黄鱼 / 蛋饼）通用摆盘与初始化 */
  _spawnChunkLevel(cfg) {
    const layout = CHUNK_LAYOUTS[cfg.kind]();
    layout.forEach(([x, y, rotZ], idx) => {
      const built = CHUNK_BUILDERS[cfg.kind](this.fishTextures, idx);
      applyFoodBump(built.group, this.foodBumpMap);
      const r = Math.hypot(x, y);
      const z0 = getPanFloorZ(r) + built.halfH + 0.02;
      built.group.position.set(x, y, z0);
      const preGolden = idx < (cfg.preGolden || 0);
      const rotX = preGolden ? Math.PI : 0;
      built.group.rotation.set(rotX, 0, rotZ);
      this.foodRoot.add(built.group);

      this.items.push({
        kind: cfg.kind,
        mesh: built.group,
        scorchMats: built.scorchMats,
        tornPatch: built.tornPatch,
        baseColors: built.scorchMats.map((m) => m.color.clone()),
        radius: built.radius,
        halfW: built.halfW ?? built.radius,
        halfL: built.halfL ?? built.radius,
        halfH: built.halfH,
        pos: new THREE.Vector3(x, y, z0),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(rotX, 0, rotZ),
        angVel: new THREE.Vector3(),
        // 每块独立熟度：sear = 当前朝下那面的熟度；searBack = 另一面（豆腐双面金黄用）
        sear: preGolden ? 0.5 : 0,
        searBack: 0,
        char: 0,
        restTime: 0,
        crust: null,
        bondedWith: new Set(),
        torn: false,
        broken: false,
        detached: preGolden,
        dropped: false,
        airborne: false,
      });
    });
    this.prevGoldenFishCount = cfg.preGolden || 0;
    this.chunkBroken = 0;
    this.callbacks.onIngredientDropIn();
  }

  _spawnRiceLevel() {
    const specs = [];
    for (let i = 0; i < 90; i++) specs.push('rice');
    for (let i = 0; i < 8; i++) specs.push('eggBit');
    for (let i = 0; i < 7; i++) specs.push('scallion');
    for (let i = specs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [specs[i], specs[j]] = [specs[j], specs[i]];
    }

    // 开局是 4 坨真正粘在一起的饭团：前几次颠锅靠落地撞击把它们震散成满锅颗粒
    const clumpCount = 4;
    for (let i = 0; i < clumpCount; i++) {
      const a = (i / clumpCount) * Math.PI * 2 + 0.6;
      const r = 0.7 + (i % 2) * 0.2;
      const cx = Math.cos(a) * r;
      const cy = Math.sin(a) * r;
      this.clumps.push({
        cx,
        cy,
        cz: getPanFloorZ(Math.hypot(cx, cy)) + 0.3,
        vx: 0,
        vy: 0,
        vz: 0,
        bond: 1,
        radius: 0.42,
        halfH: 0.2,
        airborne: false,
        dropped: false,
        members: [],
      });
    }

    specs.forEach((kind, i) => {
      const { mesh, radius, mat, rawColor, goldColor } = buildRicePiece(kind);
      const clump = this.clumps[i % clumpCount];
      // 紧凑半球堆积：团内成员各自记录相对团心的偏移
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * 0.34;
      const ox = Math.cos(a) * d;
      const oy = Math.sin(a) * d;
      const oz = Math.sqrt(Math.max(0, 0.34 * 0.34 - d * d)) * 0.55 + radius;
      const x = clump.cx + ox;
      const y = clump.cy + oy;
      const z0 = clump.cz + oz;
      mesh.position.set(x, y, z0);
      const rot = new THREE.Euler(
        Math.random() * Math.PI,
        Math.random() * Math.PI,
        Math.random() * Math.PI
      );
      mesh.rotation.copy(rot);
      applyFoodBump(mesh, this.foodBumpMap);
      this.foodRoot.add(mesh);

      const item = {
        kind,
        mesh,
        scorchMats: [mat],
        rawColor,
        goldColor,
        baseColors: [rawColor.clone()],
        radius,
        halfH: radius * 0.85,
        pos: new THREE.Vector3(x, y, z0),
        vel: new THREE.Vector3(),
        rot,
        angVel: new THREE.Vector3(),
        clump,
        ox,
        oy,
        oz,
        // 熟度（贴锅受热才涨）与焦糊（连续贴锅太久）
        done: 0,
        char: 0,
        restTime: 0,
        detached: true,
        dropped: false,
        airborne: false,
      };
      clump.members.push(item);
      this.items.push(item);
    });
    this.callbacks.onIngredientDropIn();
  }

  setTilt(tx, ty) {
    this.tiltX = THREE.MathUtils.clamp(tx, -1, 1);
    this.tiltY = THREE.MathUtils.clamp(ty, -1, 1);
  }

  /** 调试/测试辅助：直接设置当前熟度/糊锅进度 */
  setHeatRatio(ratio) {
    const r = THREE.MathUtils.clamp(ratio, 0, 1.05);
    if (this.kind === 'egg') {
      const egg = this.items[0];
      if (egg) {
        egg.cook = r;
        egg.age = Math.max(egg.age, 1.5);
        egg.uniforms.uSpread.value = 1.0;
        egg.uniforms.uCook.value = r;
        egg.uniforms.uFluidity.value = eggFluidity(r);
        if (r >= EGG_UNSTICK_COOK) {
          egg.detached = true;
          egg.settleFluid();
        }
      }
      this.heatRatio = r;
      return;
    }

    if (this.chunkCfg) {
      // 块状食材：给每块写入相同的底面熟度（豆腐同时写背面）
      const cfg = this.chunkCfg;
      for (const it of this.items) {
        it.sear = r;
        it.searBack = cfg.needBothSides ? r : 0;
        it.char = THREE.MathUtils.clamp((r - cfg.charStart) / (1 - cfg.charStart), 0, 1);
        it.detached = r >= cfg.unstickCook;
      }
      this.heatRatio = Math.min(1, r);
      return;
    }

    // 蛋炒饭：给每粒写入相同的熟度与连续贴锅时长
    const limit = RICE_BURN_SECONDS;
    for (const it of this.items) {
      it.done = Math.min(1, r);
      it.restTime = r * limit;
      it.char = 0;
    }
    this.heatRatio = Math.min(1, r);
  }

  triggerToss(power = 0.88, dirX = 0) {
    if (this.state !== 'playing') return false;

    const p = THREE.MathUtils.clamp(power, 0.35, 1.5);
    this.totalTosses += 1;
    this.levelTosses += 1;

    if (this.kind === 'egg') {
      const egg = this.items[0];
      if (!egg || egg.dropped) return false;

      // 第一关真实难点：蛋液未凝固强行翻面会直接扯碎！
      if (!egg.flipped && egg.cook < EGG_TEAR_COOK) {
        egg.torn = true;
        egg.yolkBroken = true;
        egg.spillMesh.visible = true;
        egg.vel.z = 1.25 * TOSS_VZ_SCALE;
        egg.vel.x += dirX * 0.8 * TOSS_H_SCALE;
        egg.airborne = true;
        this.state = 'failed';
        this.callbacks.onEarlyTearFail(
          '翻早啦！蛋白还没凝固',
          this.getHUDState()
        );
        return true;
      }

      const vz = (5.6 + p * 3.8) * TOSS_VZ_SCALE;
      egg.vel.z = vz;
      egg.vel.x += (dirX * (1.2 + p * 1.4) + (Math.random() - 0.5) * 0.3) * TOSS_H_SCALE;
      egg.vel.y += ((p > 1.26 ? 2.7 : 0.3) + (Math.random() - 0.5) * 0.25) * TOSS_H_SCALE;
      const airTime = (2 * vz) / Math.abs(GRAVITY);
      const targetSpin = Math.PI / Math.max(0.45, airTime);
      egg.angVel.x = targetSpin * (0.92 + p * 0.16);
      egg.angVel.y = dirX * 1.4 + (Math.random() - 0.5) * 0.45;
      egg.angVel.z = (Math.random() - 0.5) * 0.65;
      egg.airborne = true;
      return true;
    }

    if (this.chunkCfg) {
      // 块状食材：每块独立判断——底面还没煎定型就强行颠锅，只会小幅抖动并粘掉一块皮（蛋饼直接算破）
      const cfg = this.chunkCfg;
      const tier = p < 0.7 ? 'light' : p > 1.1 ? 'heavy' : 'mid';
      const flipOk = cfg.flipOk[tier];
      const flipBack = cfg.flipBack[tier];

      // 锅巴片：整片共用一次翻面判定，并且**整片当一块刚体起飞**——
      // 统一质心、统一速度、统一自旋，成员只跟着质心一起翻，空中不会散开
      let crustDud = false;
      for (const group of this.crustGroups) {
        const members = group.members.filter((m) => !m.dropped);
        if (members.length === 0) continue;
        const anyRawDown = members.some((m) => !this._isFlippedUp(m));
        const willFlip = anyRawDown
          ? Math.random() < (cfg.bondFlipOk ?? 0.95)
          : Math.random() < 0.06;
        if (anyRawDown && !willFlip) crustDud = true;
        let cx = 0;
        let cy = 0;
        let cz = 0;
        for (const m of members) {
          cx += m.pos.x;
          cy += m.pos.y;
          cz += m.pos.z;
        }
        cx /= members.length;
        cy /= members.length;
        cz /= members.length;
        const vz = (5.0 + p * 3.6) * TOSS_VZ_SCALE;
        const pullIn = p > 1.24 ? -0.45 : 0.36;
        const airTime = (2 * vz) / Math.abs(GRAVITY);
        const baseSpin = Math.PI / Math.max(0.42, airTime);
        const spin = willFlip ? baseSpin * (0.98 + Math.random() * 0.16) : baseSpin * 0.3;
        group.rb = {
          cx,
          cy,
          cz,
          vx: (-cx * pullIn + dirX * (1.6 + p * 1.4)) * TOSS_H_SCALE,
          vy: (-cy * pullIn + (p > 1.24 ? 2.4 : 0.25)) * TOSS_H_SCALE,
          vz,
          rot: new THREE.Euler(0, 0, 0),
          spinX: spin,
          spinY: (Math.random() - 0.5) * 0.4,
          spinZ: (Math.random() - 0.5) * 0.4,
          halfH: Math.max(...members.map((m) => m.halfH)),
          airborne: true,
        };
        for (const m of members) {
          m.gOff = new THREE.Vector3(m.pos.x - cx, m.pos.y - cy, m.pos.z - cz);
          m.gRot0 = new THREE.Quaternion().setFromEuler(m.rot);
          m.airborne = true;
        }
      }

      if (crustDud && this.callbacks.onCrustFlipDud) {
        this.callbacks.onCrustFlipDud('锅巴太沉没翻过来，再颠一次', this.getHUDState());
      }

      let stuckCount = 0;
      for (const item of this.items) {
        if (item.dropped || item.crust) continue;
        const rawSideDown = !this._isFlippedUp(item);
        const ready = item.sear >= cfg.unstickCook;

        if (rawSideDown && !ready) {
          stuckCount += 1;
          if (!item.torn) {
            item.torn = true;
            if (item.tornPatch) item.tornPatch.visible = true;
            if (cfg.breakOnEarly && !item.broken) {
              item.broken = true;
              this.chunkBroken += 1;
            }
          }
          item.vel.z = (1.6 + Math.random() * 0.5) * TOSS_VZ_SCALE;
          item.angVel.set(
            (Math.random() - 0.5) * 1.4,
            (Math.random() - 0.5) * 1.4,
            (Math.random() - 0.5) * 1.4
          );
          item.airborne = true;
          continue;
        }

        const distFactor = 0.92 + (item.pos.y / PAN_INNER_R) * 0.14;
        const vz = ((5.0 + p * 3.6) * distFactor + (Math.random() - 0.5) * 1.0) * TOSS_VZ_SCALE;
        item.vel.z = vz;
        const pullIn = p > 1.24 ? -0.45 : 0.36;
        item.vel.x += (-item.pos.x * pullIn + dirX * (1.6 + p * 1.4) + (Math.random() - 0.5) * 0.75) * TOSS_H_SCALE;
        item.vel.y += (-item.pos.y * pullIn + (p > 1.24 ? 2.4 : 0.25) + (Math.random() - 0.5) * 0.75) * TOSS_H_SCALE;
        const isGoldenUp = !rawSideDown;
        const airTime = (2 * vz) / Math.abs(GRAVITY);
        const baseSpin = Math.PI / Math.max(0.42, airTime);
        // 翻面成功率跟颠锅力度挂钩：轻颠更稳、重颠更容易翻面但也更容易把煎好的面翻回去
        const spinMul = isGoldenUp
          ? Math.random() < 1 - flipBack
            ? 0.2
            : 1.95
          : Math.random() < flipOk
            ? 0.96 + Math.random() * 0.22
            : 0.3;
        item.angVel.x = baseSpin * spinMul;
        item.angVel.y = (Math.random() - 0.5) * 2.4;
        item.angVel.z = (Math.random() - 0.5) * 2.2;
        item.airborne = true;

        // 豆腐易碎：颠太重直接碎一块
        if (cfg.breakPower > 0 && p > cfg.breakPower && !item.broken) {
          item.broken = true;
          this.chunkBroken += 1;
          if (item.tornPatch) item.tornPatch.visible = true;
        }
      }
      if (stuckCount > 0) {
        this.callbacks.onStickyHint(cfg.stickyHint);
      }
      return true;
    }

    // 第三关：还没震散的饭团整团起飞；已散开的米粒各自飞散
    for (const c of this.clumps) {
      if (c.dropped || c.bond <= 0) continue;
      c.vz = (5.0 + p * 3.8 + (Math.random() - 0.5) * 1.2) * TOSS_VZ_SCALE;
      const spillPush = p > 1.2 ? -0.58 : 0.42;
      c.vx += (-c.cx * spillPush + dirX * (1.8 + p * 1.7) + (Math.random() - 0.5) * 0.8) * TOSS_H_SCALE;
      c.vy += (-c.cy * spillPush + (p > 1.2 ? 2.3 : 0.2) + (Math.random() - 0.5) * 0.8) * TOSS_H_SCALE;
      c.airborne = true;
    }

    for (const item of this.items) {
      if (item.dropped) continue;
      if (item.clump && item.clump.bond > 0) continue;
      const vz = ((5.0 + p * 3.8) * 1.15 + (Math.random() - 0.5) * 1.9) * TOSS_VZ_SCALE;
      item.vel.z = vz;
      const spillPush = p > 1.2 ? -0.58 : 0.42;
      item.vel.x += (-item.pos.x * spillPush + dirX * (1.8 + p * 1.7) + (Math.random() - 0.5) * 1.25) * TOSS_H_SCALE;
      item.vel.y += (-item.pos.y * spillPush + (p > 1.2 ? 2.3 : 0.2) + (Math.random() - 0.5) * 1.25) * TOSS_H_SCALE;
      item.angVel.set(
        (Math.random() - 0.5) * 11,
        (Math.random() - 0.5) * 11,
        (Math.random() - 0.5) * 10
      );
      item.airborne = true;
    }
    return true;
  }

  _isFlippedUp(item) {
    this._tmpQuat.setFromEuler(item.rot);
    this._tmpUp.set(0, 0, 1).applyQuaternion(this._tmpQuat);
    return this._tmpUp.z < -0.35;
  }

  /** 当前朝下那一面的熟度（豆腐翻面后看背面，其它关卡翻面后熟度冻结） */
  _downSideSear(item) {
    const cfg = this.chunkCfg;
    if (!cfg) return item.sear;
    if (!cfg.needBothSides) return item.sear;
    return this._isFlippedUp(item) ? item.searBack : item.sear;
  }

  /** 锅巴：把两块粘成一片（同一组），并给每块食材垫上一圈焦黄锅巴底 */
  _bondPair(a, b) {
    let group = a.crust || b.crust;
    if (!group) {
      group = { members: [], flippedUp: false };
      this.crustGroups.push(group);
    }
    for (const m of [a, b]) {
      if (m.crust === group) continue;
      if (m.crust) {
        const old = m.crust;
        for (const om of old.members) {
          om.crust = group;
          group.members.push(om);
        }
        const idx = this.crustGroups.indexOf(old);
        if (idx >= 0) this.crustGroups.splice(idx, 1);
      } else {
        m.crust = group;
        group.members.push(m);
      }
    }
    for (const m of [a, b]) {
      if (!m.crustDisc) m.crustDisc = this._makeCrustDisc(m);
    }
    a.bondedWith.add(b);
    b.bondedWith.add(a);
    const rest = Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
    const restQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0, 0, Math.atan2(b.pos.y - a.pos.y, b.pos.x - a.pos.x))
    );
    // 两块之间拉出一片脆边「桥」，这样粘连一眼看得出来
    this.crustPairs.push({ a, b, rest, restQuat, bridge: this._makeCrustBridge() });
    if (!this.crustNotified) {
      this.crustNotified = true;
      this.callbacks.onCrustFormed(this.getHUDState());
    }
  }

  /** 锅巴底：挂在食材自身网格底下，跟着食材一起翻面；粘住后相邻的锅巴底连成一整片 */
  _makeCrustDisc(item) {
    // 外圈焦边 + 内圈金黄，边缘做成不规则的脆边
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x7a4212,
      map: this.crustLaceMap,
      roughness: 1,
      metalness: 0,
      transparent: true,
      alphaTest: 0.2,
      opacity: 0.94,
      side: THREE.DoubleSide,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: this._crustBaseColor.clone(),
      map: this.crustLaceMap,
      roughness: 0.95,
      metalness: 0,
      transparent: true,
      alphaTest: 0.2,
      opacity: 0.96,
      side: THREE.DoubleSide,
    });
    const rim = new THREE.Mesh(this._crustShape(1.0, 0.16), rimMat);
    const disc = new THREE.Mesh(this._crustShape(0.8, 0.12), coreMat);
    disc.position.z = 0.004;
    disc.receiveShadow = true;
    rim.add(disc);
    const cs = this.chunkCfg?.crustScale ?? 1.32;
    item.crustBaseScale = item.radius * cs;
    rim.scale.set(item.crustBaseScale, item.crustBaseScale, 1);
    rim.position.set(0, 0, -(item.halfH + 0.006));
    rim.receiveShadow = true;
    item.mesh.add(rim);
    item.crustRim = rim;
    return disc;
  }

  /** 粘连桥：两块食材之间被煎成一整片的脆边（两端宽、中间收窄的哑铃形，长度归一化为 1） */
  _makeCrustBridge() {
    const mat = new THREE.MeshStandardMaterial({
      color: this._crustBaseColor.clone(),
      map: this.crustLaceMap,
      roughness: 0.95,
      metalness: 0,
      transparent: true,
      alphaTest: 0.2,
      opacity: 0.96,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this._bridgeShape(), mat);
    mesh.receiveShadow = true;
    mesh.visible = false;
    this.foodRoot.add(mesh);
    return mesh;
  }

  _bridgeShape() {
    const segs = 14;
    const pos = [];
    const uv = [];
    const idx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = t - 0.5;
      // 两端贴住食材宽、中间拉细，带随机抖动
      const w = 0.34 + 0.66 * (1 - Math.abs(Math.sin(Math.PI * t))) + (Math.random() - 0.5) * 0.14;
      pos.push(x, w * 0.5, 0, x, -w * 0.5, 0);
      uv.push(t, 1, t, 0);
      if (i < segs) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  /** 不规则脆边圆片（XY 平面），半径 1 附近随机抖动 */
  _crustShape(scale, jitter) {
    const segs = 26;
    const pos = [0, 0, 0];
    const uv = [0.5, 0.5];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const r = scale * (1 - jitter + Math.random() * jitter * 2);
      pos.push(Math.cos(a) * r, Math.sin(a) * r, 0);
      uv.push(0.5 + Math.cos(a) * r * 0.5, 0.5 + Math.sin(a) * r * 0.5);
    }
    const idx = [];
    for (let i = 0; i < segs; i++) {
      idx.push(0, 1 + i, 1 + ((i + 1) % segs));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * 锅巴片刚体飞行：整片绕质心翻转，成员位置 = 质心 + R·初始偏移，成员朝向 = R·初始朝向。
   * 落地后把成员交还给普通物理（锅巴约束重新生效）。
   */
  _updateCrustRigid(step) {
    for (const group of this.crustGroups) {
      const rb = group.rb;
      if (!rb || !rb.airborne) continue;
      const members = group.members.filter((m) => !m.dropped);
      if (members.length === 0) {
        group.rb = null;
        continue;
      }

      rb.vz += GRAVITY * step;
      rb.cx += rb.vx * step;
      rb.cy += rb.vy * step;
      rb.cz += rb.vz * step;
      rb.rot.x += rb.spinX * step;
      rb.rot.y += rb.spinY * step;
      rb.rot.z += rb.spinZ * step;

      const r = Math.hypot(rb.cx, rb.cy);
      // 整片甩出锅外
      if (r > PAN_OUTER_R + 0.12 && rb.cz > -0.12) {
        for (const m of members) {
          if (!m.dropped) this._recordDrop(m);
        }
        group.rb = null;
        continue;
      }

      const floorZ = getPanFloorZ(r) + rb.halfH;
      let landed = false;
      if (rb.cz <= floorZ && rb.vz < 0) {
        rb.cz = floorZ;
        landed = true;
      }

      this._tmpQuat.setFromEuler(rb.rot);
      for (const m of members) {
        this._tmpV3.copy(m.gOff).applyQuaternion(this._tmpQuat);
        m.pos.set(rb.cx + this._tmpV3.x, rb.cy + this._tmpV3.y, rb.cz + this._tmpV3.z);
        this._tmpQuat2.copy(this._tmpQuat).multiply(m.gRot0);
        m.mesh.quaternion.copy(this._tmpQuat2);
        m.rot.setFromQuaternion(this._tmpQuat2, 'XYZ');
      }

      if (landed) {
        const impact = Math.abs(rb.vz);
        for (const m of members) {
          m.vel.set(rb.vx * 0.4, rb.vy * 0.4, 0);
          m.angVel.set(0, 0, 0);
          m.airborne = false;
        }
        this.crustLanded = { x: rb.cx, y: rb.cy, z: rb.cz, impact };
        group.rb = null;
      }
    }
  }

  /** 每帧：找新的粘连对 → 把已粘连的食材拉回原间距并同步速度 → 更新锅巴片网格与朝向 */
  _updateCrustBonds(step) {
    const cfg = this.chunkCfg;
    if (!cfg || !cfg.bondAt) return;
    const items = this.items;

    // 锅巴随熟度渐进生成：朝下那面快煎到 bondAt 时先长出一小圈脆边，粘住后才长满
    const growFrom = cfg.bondAt - CRUST_GROW_LEAD;
    for (const it of items) {
      if (it.dropped || it.crustDisc) continue;
      if (this._isFlippedUp(it)) continue;
      if (this._downSideSear(it) < growFrom) continue;
      it.crustDisc = this._makeCrustDisc(it);
    }

    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      if (a.dropped || a.airborne || a.bondedWith.size >= 3) continue;
      for (let j = i + 1; j < items.length; j++) {
        const b = items[j];
        if (b.dropped || b.airborne || a.bondedWith.has(b)) continue;
        if (this._isFlippedUp(a) !== this._isFlippedUp(b)) continue;
        // 单面金黄的关卡：已经翻好面的食材熟度冻结，不会再长锅巴（预煎金黄的鱼块开局也不会粘）
        if (!cfg.needBothSides && this._isFlippedUp(a)) continue;
        if (this._downSideSear(a) < cfg.bondAt || this._downSideSear(b) < cfg.bondAt) continue;
        if ((a.restTime || 0) < 0.5 || (b.restTime || 0) < 0.5) continue;
        const d = Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
        if (d > a.radius + b.radius + 0.24) continue;
        this._bondPair(a, b);
      }
    }

    for (const pair of this.crustPairs) {
      const { a, b } = pair;
      if (a.dropped || b.dropped) continue;
      // 空中不约束：锅底是碗形，空中把两块往一起拉会让它们提前"落地"、自旋被吃掉
      if (a.airborne || b.airborne) continue;
      const dx = b.pos.x - a.pos.x;
      const dy = b.pos.y - a.pos.y;
      const d = Math.hypot(dx, dy) || 1e-4;
      const diff = (d - pair.rest) * 0.25;
      if (Math.abs(diff) > 1e-4) {
        const nx = dx / d;
        const ny = dy / d;
        a.pos.x += nx * diff;
        a.pos.y += ny * diff;
        b.pos.x -= nx * diff;
        b.pos.y -= ny * diff;
      }
      const vx = (a.vel.x + b.vel.x) * 0.5;
      const vy = (a.vel.y + b.vel.y) * 0.5;
      a.vel.x = vx;
      a.vel.y = vy;
      b.vel.x = vx;
      b.vel.y = vy;
    }

    for (const group of this.crustGroups) {
      const alive = group.members.filter((m) => !m.dropped);
      if (alive.length === 0) continue;
      if (alive.some((m) => m.airborne)) continue;
      group.flippedUp = alive.some((m) => this._isFlippedUp(m));
    }

    this._updateCrustMeshes();
  }

  _updateCrustMeshes() {
    const cfg = this.chunkCfg;
    const growFrom = cfg && cfg.bondAt ? cfg.bondAt - CRUST_GROW_LEAD : 0;
    for (const item of this.items) {
      const disc = item.crustDisc;
      if (!disc) continue;
      if (item.dropped) {
        disc.visible = false;
        if (item.crustRim) item.crustRim.visible = false;
        continue;
      }
      // 翻面后锅巴底朝上会盖住食材本身，隐藏掉（食材自己的焦黄面已经说明问题了）
      const up = this._isFlippedUp(item);
      if (item.crustRim) item.crustRim.visible = !up;
      disc.visible = !up;
      const charT = Math.min(1, (item.char || 0) * 1.35);
      disc.material.color.copy(this._crustBaseColor).lerp(this._charColor, charT);
      if (item.crustRim) {
        item.crustRim.material.color.setHex(0x7a4212).lerp(this._charColor, charT);
        // 脆边随熟度长大：刚出现时只有 42%，煎到 bondAt 时长满
        const grow = THREE.MathUtils.clamp((this._downSideSear(item) - growFrom) / CRUST_GROW_LEAD, 0.42, 1);
        const sc = (item.crustBaseScale || item.radius) * grow;
        item.crustRim.scale.set(sc, sc, 1);
      }
    }

    // 粘连桥：两块都在锅里、都没翻面时显示；整片刚体飞行时跟着刚体一起翻（不再在空中消失）
    for (const pair of this.crustPairs) {
      const { a, b, bridge } = pair;
      if (!bridge) continue;
      const hide = a.dropped || b.dropped || this._isFlippedUp(a) || this._isFlippedUp(b);
      bridge.visible = !hide;
      if (hide) continue;
      const rb = a.crust && a.crust.rb && a.crust.rb.airborne ? a.crust.rb : null;
      if (rb) {
        this._tmpQuat.setFromEuler(rb.rot);
        this._tmpV3.set(0, 0, -(Math.min(a.halfH, b.halfH) + 0.012)).applyQuaternion(this._tmpQuat);
        bridge.position.set(
          (a.pos.x + b.pos.x) * 0.5 + this._tmpV3.x,
          (a.pos.y + b.pos.y) * 0.5 + this._tmpV3.y,
          (a.pos.z + b.pos.z) * 0.5 + this._tmpV3.z
        );
        bridge.quaternion.copy(this._tmpQuat).multiply(pair.restQuat);
        bridge.scale.set(pair.rest + 0.14, Math.min(a.radius, b.radius) * 0.86, 1);
      } else {
        const dx = b.pos.x - a.pos.x;
        const dy = b.pos.y - a.pos.y;
        const d = Math.hypot(dx, dy);
        bridge.position.set(
          (a.pos.x + b.pos.x) * 0.5,
          (a.pos.y + b.pos.y) * 0.5,
          Math.min(a.pos.z - a.halfH, b.pos.z - b.halfH) + 0.012
        );
        bridge.rotation.set(0, 0, Math.atan2(dy, dx));
        bridge.scale.set(d + 0.14, Math.min(a.radius, b.radius) * 0.86, 1);
      }
      const charT = Math.min(1, Math.max(a.char || 0, b.char || 0) * 1.35);
      bridge.material.color.copy(this._crustBaseColor).lerp(this._charColor, charT);
    }
  }

  /** 已粘成锅巴的食材数量（HUD 用） */
  _crustCount() {
    let n = 0;
    for (const it of this.items) {
      if (!it.dropped && it.crust) n += 1;
    }
    return n;
  }

  /** 块状食材：每块独立的底面熟度、焦色与脱锅（参数来自 CHUNK_LEVELS） */
  _updateChunkSear(item, step) {
    const cfg = this.chunkCfg;
    if (!cfg) return;
    const resting = !item.airborne;
    const rawSideDown = !this._isFlippedUp(item);
    item.restTime = resting ? (item.restTime || 0) + step : 0;
    if (resting) {
      if (rawSideDown) {
        item.sear = Math.min(1.3, item.sear + step / cfg.burnSeconds);
      } else if (cfg.needBothSides) {
        item.searBack = Math.min(1.3, item.searBack + step / cfg.burnSeconds);
      }
    }
    // 单面金黄（鱼/小黄鱼/蛋饼）：翻面后 sear 冻结，焦色跟着冻结；
    // 双面金黄（豆腐）：焦色只看当前朝下那一面
    const charBase = cfg.needBothSides ? (rawSideDown ? item.sear : item.searBack) : item.sear;
    item.char = THREE.MathUtils.clamp((charBase - cfg.charStart) / (1 - cfg.charStart), 0, 1);

    if (!item.detached && item.sear >= cfg.unstickCook) {
      item.detached = true;
      if (!this.fishDetachedNotified) {
        this.fishDetachedNotified = true;
        this.callbacks.onIngredientDetached(cfg.detachHint, this.getHUDState());
      }
    }

    const charT = Math.min(1, item.char * 1.35);
    const backGold = cfg.needBothSides ? Math.min(1, item.searBack / cfg.goldenAt) * 0.9 : 0;
    for (let i = 0; i < item.scorchMats.length; i++) {
      this._tmpColor.copy(item.baseColors[i]);
      // 双面金黄：背面煎熟后把生面染成金黄，再叠加焦色
      if (i === 0 && backGold > 0) this._tmpColor.lerp(this._goldColor, backGold);
      item.scorchMats[i].color.copy(this._tmpColor).lerp(this._charColor, charT);
    }
  }

  /** 这一块算不算「做好」：单面金黄 = 煎面朝上；豆腐 = 两面都煎到 goldenAt */
  _isChunkGolden(item) {
    const cfg = this.chunkCfg;
    if (!cfg) return false;
    if (cfg.needBothSides) {
      return item.sear >= cfg.goldenAt && item.searBack >= cfg.goldenAt;
    }
    // 锅巴片：整片翻过去后，片里每块都算做好
    if (item.crust && item.crust.flippedUp) return true;
    return this._isFlippedUp(item);
  }

  _isChunkKind(kind) {
    return kind === 'fish' || kind === 'tofu' || kind === 'croaker' || kind === 'pancake' || kind === 'veggie';
  }

  /** 第三关：单粒熟度（贴锅才涨）与焦糊（连续贴锅太久） */
  _updateRiceCook(item, step, resting) {
    if (resting) {
      item.done = Math.min(1, item.done + step / RICE_COOK_SECONDS);
      item.restTime += step;
      if (item.restTime > RICE_BURN_SECONDS) {
        item.char = Math.min(1, item.char + step / 3.0);
      }
    } else {
      item.restTime = 0;
    }
    // 生白 -> 金黄（熟度），再按焦糊变黑
    this._tmpColor.copy(item.rawColor).lerp(item.goldColor, item.done);
    item.scorchMats[0].color
      .copy(this._tmpColor)
      .lerp(this._charColor, Math.min(1, item.char * 1.35));
  }

  /** 第三关：还没震散的饭团按刚体运动（整团一起滑、一起落） */
  _updateClumps(step, nowMs) {
    for (const c of this.clumps) {
      if (c.dropped || c.bond <= 0) continue;

      c.vz += GRAVITY * step;
      c.vx += this.tiltX * 4.0 * step;
      c.vy -= this.tiltY * 4.0 * step;
      c.cx += c.vx * step;
      c.cy += c.vy * step;
      c.cz += c.vz * step;

      const r = Math.hypot(c.cx, c.cy);

      if (r > PAN_OUTER_R - c.radius * 0.2 && c.cz > -0.12) {
        c.dropped = true;
        for (const m of c.members) {
          if (!m.dropped) this._recordDrop(m);
        }
        continue;
      }

      const floorZ = getPanFloorZ(r) + c.halfH;
      if (c.cz <= floorZ) {
        const impact = Math.abs(c.vz);
        c.cz = floorZ;
        if (c.airborne && impact > IMPACT_LAND) {
          this.callbacks.onSparkBurst(c.cx, c.cy, c.cz, Math.min(1, impact / IMPACT_SPARK_FULL));
          if (nowMs - this.lastLandSoundAt > 90) {
            this.lastLandSoundAt = nowMs;
            this.callbacks.onFoodLand(2);
          }
          this._shatterClump(c, impact);
        }
        c.vz = impact > IMPACT_BOUNCE ? impact * 0.15 : 0;
        c.vx *= 0.86;
        c.vy *= 0.86;
        if (r > 0.14) {
          const slopePull = (r / PAN_INNER_R) * 1.15 * step;
          c.vx -= (c.cx / r) * slopePull;
          c.vy -= (c.cy / r) * slopePull;
        }
        if (impact < IMPACT_BOUNCE) c.airborne = false;
      } else {
        c.airborne = true;
      }

      const maxR = Math.max(0.45, PAN_INNER_R - c.radius * 0.96);
      if (r > maxR && c.cz < 0.08) {
        const nx = c.cx / r;
        const ny = c.cy / r;
        c.cx = nx * maxR;
        c.cy = ny * maxR;
        const vn = c.vx * nx + c.vy * ny;
        if (vn > 0) {
          c.vx -= 1.35 * vn * nx;
          c.vy -= 1.35 * vn * ny;
        }
      }
    }
  }

  /** 落地撞击把饭团真正震散：bond 扣到 0 时成员获得径向冲量并释放为独立颗粒 */
  _shatterClump(c, impact) {
    c.bond -= impact / CLUMP_SHATTER_DIVISOR;
    if (c.bond > 0) return;
    c.bond = 0;
    for (const m of c.members) {
      if (m.dropped) continue;
      const d = Math.hypot(m.ox, m.oy) || 1;
      const k = 0.5 + Math.random() * 1.0;
      m.pos.set(c.cx + m.ox, c.cy + m.oy, c.cz + m.oz);
      m.vel.set(
        (c.vx + (m.ox / d) * k * 1.4 + (Math.random() - 0.5) * 0.9) * TOSS_H_SCALE,
        (c.vy + (m.oy / d) * k * 1.4 + (Math.random() - 0.5) * 0.9) * TOSS_H_SCALE,
        (1.0 + Math.random() * 1.8) * TOSS_VZ_SCALE
      );
      m.angVel.set(
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9
      );
      m.airborne = true;
    }
    c.members = [];
  }

  _recordDrop(item) {
    item.dropped = true;
    this.totalDrops += 1;
    const penalty = LEVEL_META[this.levelIndex].dropPenalty;
    this.score = Math.max(0, this.score - penalty);
    this.callbacks.onDropPenalty(penalty, item.pos.x, item.pos.y, this.getHUDState());
  }

  update(dt, nowMs) {
    const step = Math.min(dt, 0.033);
    const timeSec = nowMs * 0.001;
    let airborneCount = 0;
    let activeCount = 0;
    let droppedCount = 0;
    let landedThisFrame = false;
    let sparkBursts = 0;

    const tiltMag = Math.hypot(this.tiltX, this.tiltY);
    const dTiltX = this.tiltX - this.prevTiltX;
    const dTiltY = this.tiltY - this.prevTiltY;
    this.prevTiltX = this.tiltX;
    this.prevTiltY = this.tiltY;

    if (tiltMag > 0.94) {
      this.steepTiltHold += step;
    } else {
      this.steepTiltHold = 0;
    }

    if (this.kind === 'rice') {
      this._updateClumps(step, nowMs);
    }

    if (this.chunkCfg) {
      this._updateCrustBonds(step);
      this._updateCrustRigid(step);
    }

    for (const item of this.items) {
      if (item.kind === 'egg' && item.uniforms) {
        item.uniforms.uTime.value = timeSec;
        if (item.torn) {
          item.tearProgress = Math.min(1, item.tearProgress + step * 4.5);
          item.uniforms.uTear.value = item.tearProgress;
          item.yolkMesh.scale.set(
            1.0 + item.tearProgress * 0.72,
            0.96 + item.tearProgress * 0.62,
            Math.max(0.14, 0.62 - item.tearProgress * 0.48)
          );
          const s = 0.01 + item.tearProgress * 1.15;
          item.spillMesh.scale.set(s, s * 0.88, 1);
        }
      }

      if (item.dropped) {
        droppedCount += 1;
        item.vel.z += GRAVITY * step;
        item.pos.addScaledVector(item.vel, step);
        item.rot.x += item.angVel.x * step;
        item.rot.y += item.angVel.y * step;
        item.mesh.position.copy(item.pos);
        item.mesh.rotation.copy(item.rot);
        if (item.pos.z < -4.5) item.mesh.visible = false;
        continue;
      }

      activeCount += 1;

      // 锅巴片刚体飞行中：位置/朝向已由 _updateCrustRigid 同步，这里只统计
      if (item.crust && item.crust.rb && item.crust.rb.airborne) {
        airborneCount += 1;
        item.mesh.position.copy(item.pos);
        continue;
      }

      // 还没震散的饭团：成员跟随团刚体运动（整团一起滑、一起落、一起受热）
      if (item.clump && item.clump.bond > 0) {
        const c = item.clump;
        item.pos.set(c.cx + item.ox, c.cy + item.oy, c.cz + item.oz);
        item.airborne = c.airborne;
        item.mesh.position.copy(item.pos);
        item.mesh.rotation.copy(item.rot);
        this._updateRiceCook(item, step, !c.airborne);
        if (c.airborne) airborneCount += 1;
        continue;
      }

      // 第一关荷包蛋生液流动 + 凝固状态推进
      if (item.kind === 'egg' && item.uniforms) {
        item.age = Math.max(0, item.age + step);
        // 下锅瞬间「啪」地溅开（0.09 秒内完成），之后的持续外流交给 eggFluid 的粘性重力流
        item.uniforms.uSpread.value = 0.84 + 0.16 * (1 - Math.exp(-item.age / 0.09));

        if (!item.airborne && this._isFlippedUp(item)) {
          item.flipped = true;
        }

        if (this.state === 'playing' && !item.airborne && !item.torn) {
          if (!item.flipped) {
            const slideRelief = item.detached && tiltMag > 0.25 ? 0.72 : 1.0;
            item.cook = Math.min(1.02, item.cook + (step * slideRelief) / LEVEL_META[0].burnSeconds);
          }
          item.uniforms.uCook.value = item.cook;
          const fluidity = eggFluidity(item.cook);
          item.uniforms.uFluidity.value = fluidity;

          // 生蛋液顺着倾斜方向真正向下流淌摊长（CPU 融球场流体），凝固后永久定型锁住该流痕！
          // 蛋会自转，先把倾斜方向与锅心位置变换到蛋的局部坐标系
          this._tmpQuat.setFromEuler(item.rot).invert();
          this._tmpV3.set(this.tiltX, this.tiltY, 0).applyQuaternion(this._tmpQuat);
          const localTiltX = this._tmpV3.x;
          const localTiltY = this._tmpV3.y;
          item.uniforms.uTilt.value.set(localTiltX, localTiltY);
          this._tmpV3.set(-item.pos.x, -item.pos.y, 0).applyQuaternion(this._tmpQuat);
          item.stepFluid(
            step,
            localTiltX,
            localTiltY,
            fluidity,
            this._tmpV3.x,
            this._tmpV3.y,
            PAN_INNER_R - 0.1
          );

          // 蛋黄在流动蛋清中顺坡果冻晃动与微移
          const flowX = item.fluid.centroidX;
          const flowY = item.fluid.centroidY;
          const targetYx = 0.05 + flowX * 0.55 + localTiltX * 0.12 * fluidity;
          const targetYy = 0.02 + flowY * 0.55 - localTiltY * 0.12 * fluidity;
          item.yolkVel.x += (targetYx - item.yolkMesh.position.x) * 62 * step;
          item.yolkVel.y += (targetYy - item.yolkMesh.position.y) * 62 * step;
          item.yolkVel.multiplyScalar(Math.exp(-10 * step));
          item.yolkMesh.position.x += item.yolkVel.x * step;
          item.yolkMesh.position.y += item.yolkVel.y * step;

          const yolkBurn = THREE.MathUtils.clamp((item.cook - 0.78) / 0.22, 0, 0.55);
          item.yolkMat.color.copy(item.yolkBaseColor).lerp(this._yolkChar, yolkBurn);

          if (!item.detached && item.cook >= EGG_UNSTICK_COOK) {
            item.detached = true;
            if (!this.eggDetachedNotified) {
              this.eggDetachedNotified = true;
              this.callbacks.onIngredientDetached('脱锅啦！倾斜能滑，快翻面', this.getHUDState());
            }
          }
        }
      }

      // 物理运动：未脱锅时粘锅不动，脱锅后首帧丝滑响应
      item.vel.z += GRAVITY * step;
      const canSlide = item.detached || item.airborne;
      if (canSlide) {
        const accel = item.detached ? 22.0 : 4.0;
        item.vel.x += this.tiltX * accel * step + (item.detached ? dTiltX * 1.35 : 0);
        item.vel.y -= this.tiltY * accel * step + (item.detached ? dTiltY * 1.35 : 0);
      }

      item.pos.addScaledVector(item.vel, step);
      item.rot.x += item.angVel.x * step;
      item.rot.y += item.angVel.y * step;
      item.rot.z += item.angVel.z * step;

      const r = Math.hypot(item.pos.x, item.pos.y);

      const pushingOut = item.pos.x * this.tiltX - item.pos.y * this.tiltY > 0.2;
      const maxR = Math.max(0.45, PAN_INNER_R - item.radius * 0.96);
      const climbingRim = item.detached && this.steepTiltHold >= 0.35 && pushingOut && r > maxR - 0.06;
      const slidOverRim = climbingRim && r > PAN_OUTER_R - item.radius * 0.35;

      if (
        (r > PAN_OUTER_R - item.radius * 0.15 &&
          item.pos.z > -0.12 &&
          (r > PAN_OUTER_R + 0.06 || (item.vel.z < 0 && r > PAN_INNER_R + 0.16))) ||
        slidOverRim
      ) {
        item.vel.x *= 1.15;
        item.vel.y *= 1.15;
        this._recordDrop(item);
        droppedCount += 1;
        activeCount -= 1;
        continue;
      }

      const floorZ = getPanFloorZ(r) + item.halfH;
      if (item.pos.z <= floorZ) {
        const impact = Math.abs(item.vel.z);
        item.pos.z = floorZ;

        if (item.airborne && impact > IMPACT_LAND) {
          landedThisFrame = true;
          if (sparkBursts < 5) {
            sparkBursts += 1;
            this.callbacks.onSparkBurst(
              item.pos.x,
              item.pos.y,
              item.pos.z,
              Math.min(1, impact / IMPACT_SPARK_FULL)
            );
          }
          if (item.kind === 'egg' && r > PAN_INNER_R - 0.55 && impact > IMPACT_YOLK_BREAK && !item.yolkBroken && !item.torn) {
            item.yolkBroken = true;
            item.yolkMesh.scale.set(1.6, 1.4, 0.2);
            item.spillMesh.visible = true;
            item.spillMesh.scale.set(0.95, 0.85, 1);
            this._fail(
              '蛋黄磕破了 · 颠轻点',
              { cook: item.cook }
            );
            return;
          }
        }

        item.vel.z = impact > IMPACT_BOUNCE ? impact * 0.15 : 0;

        if (!item.detached) {
          item.vel.x *= 0.25;
          item.vel.y *= 0.25;
        } else {
          const slideDamp = tiltMag > 0.08 ? 0.945 : 0.86;
          item.vel.x *= slideDamp;
          item.vel.y *= slideDamp;

          if (r > 0.14) {
            // 块状关卡（鱼群/豆腐/蛋饼/香菇苦瓜）要保持整片摆盘不被碗底拽散，碗底拉力调弱
            const pullK = this.chunkCfg ? 0.42 : 1.15;
            const slopePull = (r / PAN_INNER_R) * pullK * step;
            item.vel.x -= (item.pos.x / r) * slopePull;
            item.vel.y -= (item.pos.y / r) * slopePull;
          }
        }

        if (item.kind === 'egg' || this._isChunkKind(item.kind)) {
          const flipped = this._isFlippedUp(item);
          const targetRx = flipped ? Math.PI : 0;
          // 按最短角度差收敛（整片刚体翻面后欧拉角可能是 -π，直接 lerp 到 +π 会绕回 0 把食材翻回去）
          let dRx = targetRx - item.rot.x;
          dRx = Math.atan2(Math.sin(dRx), Math.cos(dRx));
          item.rot.x += dRx * 0.3;
          item.rot.y = THREE.MathUtils.lerp(item.rot.y, 0, 0.3);
          item.angVel.multiplyScalar(0.55);
        } else {
          item.angVel.multiplyScalar(0.78);
        }

        if (impact < IMPACT_BOUNCE) {
          item.airborne = false;
        }
      } else {
        airborneCount += 1;
      }

      if (this._isChunkKind(item.kind)) {
        this._updateChunkSear(item, step);
      } else if (this.kind === 'rice') {
        this._updateRiceCook(item, step, !item.airborne);
      }

      if (r > maxR && item.pos.z < 0.08 && !climbingRim) {
        const nx = item.pos.x / r;
        const ny = item.pos.y / r;
        item.pos.x = nx * maxR;
        item.pos.y = ny * maxR;
        const vn = item.vel.x * nx + item.vel.y * ny;
        if (vn > 0) {
          item.vel.x -= 1.35 * vn * nx;
          item.vel.y -= 1.35 * vn * ny;
        }
      }

      item.mesh.position.copy(item.pos);
      item.mesh.rotation.copy(item.rot);
    }

    if (this.crustLanded) {
      const cl = this.crustLanded;
      this.crustLanded = null;
      if (cl.impact > IMPACT_LAND) {
        landedThisFrame = true;
        this.callbacks.onSparkBurst(cl.x, cl.y, cl.z, Math.min(1, cl.impact / IMPACT_SPARK_FULL));
      }
    }

    this.debugAirborne = airborneCount;
    this.debugActive = activeCount;

    if (this.chunkCfg) {
      this._separateFishChunks();
    }

    if (landedThisFrame && nowMs - this.lastLandSoundAt > 90) {
      this.lastLandSoundAt = nowMs;
      this.callbacks.onFoodLand(this.levelIndex);
    }

    if (this.state === 'playing') {
      if (this.kind === 'egg') {
        const egg = this.items[0];
        this.heatRatio = egg && !egg.flipped ? egg.cook : 0;
        const isWarning = this.heatRatio >= 0.72;
        this.callbacks.onHeatChange(this.heatRatio, isWarning);
        if (isWarning && nowMs - this.lastHeatWarnAt > 800) {
          this.lastHeatWarnAt = nowMs;
          this.callbacks.onHeatWarnPulse(this.heatRatio);
        }
        if (egg && !egg.flipped && egg.cook >= 1.0) {
          this._fail('煎糊啦！一直没翻面', { cook: egg.cook });
          return;
        }
      } else if (this.chunkCfg) {
        // 块状食材：火候 = 还没做好的块里朝下那面熟度的最大值
        const cfg = this.chunkCfg;
        let maxSear = 0;
        let golden = 0;
        let charred = 0;
        const charredGroups = new Set();
        for (const it of this.items) {
          if (it.dropped) continue;
          if (this._isChunkGolden(it)) {
            golden += 1;
          } else {
            maxSear = Math.max(maxSear, it.sear, cfg.needBothSides ? it.searBack : 0);
          }
          // 锅巴片：片里有一块焦了，整片都计入焦糊
          if (it.char >= cfg.charCountAt) {
            if (it.crust) {
              if (!charredGroups.has(it.crust)) {
                charredGroups.add(it.crust);
                for (const m of it.crust.members) {
                  if (!m.dropped) charred += 1;
                }
              }
            } else {
              charred += 1;
            }
          }
        }
        this.fishGolden = golden;
        this.fishCharred = charred;
        this.heatRatio = Math.min(1, maxSear);

        const isWarning = this.heatRatio >= 0.56;
        this.callbacks.onHeatChange(this.heatRatio, isWarning);
        if (isWarning && nowMs - this.lastHeatWarnAt > 820) {
          this.lastHeatWarnAt = nowMs;
          this.callbacks.onHeatWarnPulse(this.heatRatio);
        }
      } else {
        // 第三关：火候 = 焦糊率 / 最长连续贴锅时长
        let doneSum = 0;
        let charred = 0;
        let maxRest = 0;
        let active = 0;
        for (const it of this.items) {
          if (it.dropped) continue;
          active += 1;
          doneSum += it.done;
          if (it.char >= RICE_CHAR_COUNT_AT) charred += 1;
          maxRest = Math.max(maxRest, it.restTime);
        }
        // 熟度与焦糊率都只按「还在锅里」的米粒算，洒出去的不会拖住出锅
        const total = Math.max(1, active);
        this.riceDoneness = doneSum / total;
        this.riceCharRatio = charred / total;
        this.riceMaxRest = maxRest;
        this.heatRatio = Math.min(
          1,
          Math.max(this.riceCharRatio / RICE_CHAR_FAIL_RATIO, maxRest / RICE_BURN_SECONDS)
        );

        const isWarning = this.heatRatio >= 0.56;
        this.callbacks.onHeatChange(this.heatRatio, isWarning);
        if (isWarning && nowMs - this.lastHeatWarnAt > 820) {
          this.lastHeatWarnAt = nowMs;
          this.callbacks.onHeatWarnPulse(this.heatRatio);
        }
      }

      this._evaluateRules(step, airborneCount, activeCount, droppedCount);
    }
  }

  /**
   * 食材之间互相排挤：每块按“胶囊体”算（沿长轴的一段线段 + 半宽），
   * 这样小黄鱼能平行紧排成一片而不会被当成圆球挤散；圆块/方块退化成原来的圆形排挤
   */
  _separateFishChunks() {
    const n = this.items.length;
    for (let i = 0; i < n; i++) {
      const a = this.items[i];
      if (a.dropped) continue;
      for (let j = i + 1; j < n; j++) {
        const b = this.items[j];
        if (b.dropped) continue;
        // 已经粘成锅巴的两块不再互相推开，否则会把整片扯散
        if (a.bondedWith && a.bondedWith.has(b)) continue;
        // 上下叠着（一块在空中）时不排挤
        if (Math.abs(b.pos.z - a.pos.z) > a.halfH + b.halfH) continue;

        const ra = a.halfW ?? a.radius;
        const rb = b.halfW ?? b.radius;
        const la = Math.max(0, (a.halfL ?? a.radius) - ra);
        const lb = Math.max(0, (b.halfL ?? b.radius) - rb);

        // 长轴方向 = 局部 X 轴在世界里的方向（鱼身沿 X 建模；翻面后会自动镜像）
        this._tmpQuat.setFromEuler(a.rot);
        this._tmpV3.set(1, 0, 0).applyQuaternion(this._tmpQuat);
        const dax = this._tmpV3.x;
        const day = this._tmpV3.y;
        this._tmpQuat.setFromEuler(b.rot);
        this._tmpV3.set(1, 0, 0).applyQuaternion(this._tmpQuat);
        const dbx = this._tmpV3.x;
        const dby = this._tmpV3.y;

        // 两条线段最近点（迭代夹取，2D 足够）
        let t = 0;
        let s = 0;
        for (let k = 0; k < 3; k++) {
          const px = a.pos.x + dax * t - b.pos.x;
          const py = a.pos.y + day * t - b.pos.y;
          s = Math.max(-lb, Math.min(lb, px * dbx + py * dby));
          const qx = b.pos.x + dbx * s - a.pos.x;
          const qy = b.pos.y + dby * s - a.pos.y;
          t = Math.max(-la, Math.min(la, qx * dax + qy * day));
        }
        const dx = b.pos.x + dbx * s - (a.pos.x + dax * t);
        const dy = b.pos.y + dby * s - (a.pos.y + day * t);
        const dist = Math.hypot(dx, dy);
        const minDist = ra + rb;
        if (dist > 0.0001 && dist < minDist) {
          const push = (minDist - dist) * 0.35;
          const nx = dx / dist;
          const ny = dy / dist;
          a.pos.x -= nx * push;
          a.pos.y -= ny * push;
          b.pos.x += nx * push;
          b.pos.y += ny * push;
          a.mesh.position.copy(a.pos);
          b.mesh.position.copy(b.pos);
        }
      }
    }
  }

  _evaluateRules(step, airborneCount, activeCount, droppedCount) {
    if (this.kind === 'egg') {
      const egg = this.items[0];
      if (egg.dropped) {
        this._fail('荷包蛋飞出锅外 · 别大幅倾斜');
        return;
      }
      this.callbacks.onProgressUpdate(this.getHUDState());
      if (!egg.airborne && this._isFlippedUp(egg) && this.levelTosses > 0) {
        if (this.eggFlippedHold === 0) this._firePerfect(1, egg.pos.x, egg.pos.y);
        this.eggFlippedHold += step;
        if (this.eggFlippedHold >= 0.36) {
          this.score += 100;
          this._clear('漂亮！荷包蛋完美翻面 +100');
        }
      } else {
        this.eggFlippedHold = 0;
      }
    } else if (this.chunkCfg) {
      const cfg = this.chunkCfg;
      if (droppedCount > cfg.maxDrops) {
        this._fail(cfg.failDrop(droppedCount, cfg.maxDrops), { dropped: droppedCount });
        return;
      }
      if (this.fishCharred >= cfg.charFail) {
        this._fail(cfg.failChar(this.fishCharred), { charred: this.fishCharred });
        return;
      }
      if (cfg.breakFail > 0 && this.chunkBroken >= cfg.breakFail) {
        this._fail(cfg.failBreak(this.chunkBroken), { broken: this.chunkBroken });
        return;
      }
      const goldenCount = this.fishGolden;
      if (goldenCount > this.prevGoldenFishCount && airborneCount === 0) {
        const newly = goldenCount - this.prevGoldenFishCount;
        const gained = newly * cfg.perGolden;
        this.score += gained;
        this.prevGoldenFishCount = goldenCount;
        this.callbacks.onScoreBonus(gained, this.getHUDState());
        // 翻面成功：整片锅巴落回锅里、煎面开始上色 → 弹 PERFECT
        this._firePerfect(newly, 0, 0.15);
      }
      this.callbacks.onProgressUpdate(this.getHUDState());
      if (this.levelTosses > 0 && airborneCount === 0 && goldenCount >= cfg.goldenClear) {
        this.score += cfg.clearBonus;
        this._clear(`${cfg.clearText(goldenCount)} +${cfg.clearBonus}`);
      }
    } else {
      const total = this.items.length;
      const maxDrop = Math.floor(total * 0.18);
      if (droppedCount > maxDrop) {
        this._fail('蛋炒饭洒出锅了 · 颠轻点', {
          dropped: droppedCount,
          maxDrop,
        });
        return;
      }
      if (this.riceCharRatio > RICE_CHAR_FAIL_RATIO) {
        this._fail('炒糊啦 · 别停手太久', { charRatio: this.riceCharRatio });
        return;
      }
      // 得分跟着熟度走：每熟透 10% +10
      const milestone = Math.min(10, Math.floor(this.riceDoneness * 10));
      if (milestone > this.riceMilestone) {
        const gained = (milestone - this.riceMilestone) * 10;
        this.riceMilestone = milestone;
        this.score += gained;
        this.callbacks.onScoreBonus(gained, this.getHUDState());
      }
      this.callbacks.onProgressUpdate(this.getHUDState());
      if (this.riceDoneness >= RICE_DONE_CLEAR) {
        this.score += 60;
        this._clear('粒粒金黄出锅气！+60');
      }
    }
  }

  /** 翻面成功 → 通知外部弹「PERFECT」+ 音效（700ms 内只触发一次，连续翻面累计连击） */
  _firePerfect(count = 1, wx = 0, wy = 0) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this._lastPerfectAt < 700) return;
    this._lastPerfectAt = now;
    this.perfectCombo = now - this._lastPerfectComboAt < 5000 ? this.perfectCombo + 1 : 1;
    this._lastPerfectComboAt = now;
    if (this.callbacks.onPerfectFlip) {
      this.callbacks.onPerfectFlip(count, wx, wy, this.perfectCombo);
    }
  }

  _clear(message) {
    this.state = 'cleared';
    this.clearedLevels.add(this.levelIndex);
    this.heatRatio = 0;
    this.callbacks.onHeatChange(0, false);
    this.callbacks.onLevelClear(this.levelIndex, message, {
      score: this.score,
      totalTosses: this.totalTosses,
      totalDrops: this.totalDrops,
    });
  }

  _fail(message, stats = null) {
    this.state = 'failed';
    this.callbacks.onLevelFail(this.levelIndex, message, this.getHUDState(), stats);
  }

  /**
   * 当前正在焦糊的食材位置（供焦烟从食材上升起）。
   * 块状食材关卡（鱼块 / 豆腐 / 小黄鱼 / 蛋饼）按块焦色启用；蛋炒饭本轮不动。
   */
  getCharSources() {
    const out = [];
    if (!this.chunkCfg) return out;
    for (const it of this.items) {
      if (it.dropped || !it.char || it.char <= 0.02) continue;
      out.push({ x: it.pos.x, y: it.pos.y, z: it.pos.z, char: it.char });
    }
    return out;
  }

  /**
   * 底部状态条：只给一句很短的话，不折行、不列数字。
   * 2026-12-06 按作者要求改：原来「做好 x/y 需≥z · 焦糊 a/b · 锅巴 n」太啰嗦，观众根本不看。
   */
  getHUDState() {
    const meta = LEVEL_META[this.levelIndex] || LEVEL_META[0];
    if (this.kind === 'egg') {
      const egg = this.items[0];
      const phase = egg && egg.flipped ? '翻好了，等它煎香' : egg && egg.detached ? '脱锅了，该翻面' : '等蛋白凝固';
      return {
        bigNumber: meta.code,
        subStatus: `${meta.name} · ${phase}`,
        score: this.score,
        heatRatio: this.heatRatio,
      };
    }
    if (this.chunkCfg) {
      const cfg = this.chunkCfg;
      const crustUp = this.crustGroups.some(
        (g) => !g.flippedUp && g.members.some((m) => !m.dropped)
      );
      let tip = '还没达标，接着翻';
      if (crustUp) tip = '粘成一片了，整片翻';
      else if (cfg.needBothSides) tip = '两面都要煎到金黄';
      else if (cfg.breakOnEarly) tip = '先定型再翻，翻早会破';
      return {
        bigNumber: meta.code,
        subStatus: `${meta.name} · ${tip}`,
        score: this.score,
        heatRatio: this.heatRatio,
      };
    }
    let tip = '勤颠别停手';
    if (this.riceCharRatio > 0.08) tip = '要糊了，赶紧颠';
    else if (this.riceDoneness >= 0.8) tip = '快出锅了';
    return {
      bigNumber: meta.code,
      subStatus: `${meta.name} · ${tip}`,
      score: this.score,
      heatRatio: this.heatRatio,
    };
  }
}
