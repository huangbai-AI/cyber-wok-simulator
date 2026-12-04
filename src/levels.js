import * as THREE from 'three';
import { createEggWhiteTextures, createFishTextures } from './textures.js';
import { PAN_CENTER_Y, PAN_INNER_R, PAN_OUTER_R, getPanFloorZ } from './wokBuilder.js';

export const LEVEL_META = [
  {
    id: 0,
    code: '01',
    name: '荷包蛋',
    hint: '按住木柄凹窝，抬腕把荷包蛋翻面',
    targetText: '第 1 关 · 荷包蛋翻面',
  },
  {
    id: 1,
    code: '02',
    name: '香煎鱼块',
    hint: '连续颠翻，把鱼块都煎成金黄',
    targetText: '第 2 关 · 香煎鱼块',
  },
  {
    id: 2,
    code: '03',
    name: '黄金蛋炒饭',
    hint: '稳稳连颠 15 下，别把炒饭甩洒',
    targetText: '第 3 关 · 黄金蛋炒饭',
  },
];

const GRAVITY = -16.8;

/**
 * 构建单个有机焦边 3D 荷包蛋模型（正面白蛋白+饱满蛋黄，反面金黄焦香底）
 */
function buildFriedEggMesh(eggTextures) {
  const group = new THREE.Group();

  // 不规则圆润荷包蛋轮廓
  const shape = new THREE.Shape();
  const pts = 40;
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const rx = 1.06 + Math.sin(a * 3) * 0.08 + Math.cos(a * 5 + 0.6) * 0.04;
    const ry = 0.84 + Math.cos(a * 2 - 0.3) * 0.09 + Math.sin(a * 4) * 0.03;
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * ry;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }

  const whiteGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.085,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.055,
    bevelSegments: 4,
    curveSegments: 24,
  });
  whiteGeo.center();

  // 归一化平面 UV 让放射状焦边贴图严丝合缝贴合蛋形
  const pos = whiteGeo.attributes.position;
  const uv = whiteGeo.attributes.uv;
  whiteGeo.computeBoundingBox();
  const bb = whiteGeo.boundingBox;
  const sx = bb.max.x - bb.min.x;
  const sy = bb.max.y - bb.min.y;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) - bb.min.x) / sx, (pos.getY(i) - bb.min.y) / sy);
  }

  // 根据法线方向拆出正面蛋白与反面金黄焦底（直接用双层超薄贴面最稳）
  const topWhiteMat = new THREE.MeshStandardMaterial({
    map: eggTextures.topMap,
    roughness: 0.28,
    metalness: 0.02,
  });
  const whiteMesh = new THREE.Mesh(whiteGeo, topWhiteMat);
  whiteMesh.castShadow = true;
  whiteMesh.receiveShadow = true;
  group.add(whiteMesh);

  // 反面金黄焦脆壳层（翻面后一眼看出“煎得焦黄翻过来了”）
  const backGeo = new THREE.ShapeGeometry(shape, 28);
  backGeo.computeBoundingBox();
  const bbb = backGeo.boundingBox;
  const bpos = backGeo.attributes.position;
  const buv = backGeo.attributes.uv;
  for (let i = 0; i < bpos.count; i++) {
    buv.setXY(
      i,
      (bpos.getX(i) - bbb.min.x) / (bbb.max.x - bbb.min.x),
      (bpos.getY(i) - bbb.min.y) / (bbb.max.y - bbb.min.y)
    );
  }
  backGeo.rotateY(Math.PI);
  const backMat = new THREE.MeshStandardMaterial({
    map: eggTextures.bottomMap,
    roughness: 0.42,
    metalness: 0.02,
  });
  const backMesh = new THREE.Mesh(backGeo, backMat);
  backMesh.position.z = -0.092;
  backMesh.castShadow = true;
  backMesh.receiveShadow = true;
  group.add(backMesh);

  // 饱满晶莹亮黄蛋黄（半球穹顶只凸在正面，翻面后绝不会从底面穿帮）
  const yolkGeo = new THREE.SphereGeometry(0.41, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.52);
  yolkGeo.rotateX(Math.PI / 2);
  const yolkMat = new THREE.MeshStandardMaterial({
    color: 0xffa600,
    emissive: 0x3b1c00,
    emissiveIntensity: 0.16,
    roughness: 0.14,
    metalness: 0.02,
  });
  const yolkMesh = new THREE.Mesh(yolkGeo, yolkMat);
  yolkMesh.position.set(0.06, 0.02, 0.065);
  yolkMesh.scale.set(1.0, 0.96, 0.58);
  yolkMesh.castShadow = true;
  group.add(yolkMesh);

  return { group, yolkMesh, yolkMat };
}

/**
 * 构建单块 3D 香煎鱼段（一面雪白嫩肉，另一面焦黄金脆，侧边深色鱼皮）
 */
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
    bevelSegments: 5,
    curveSegments: 16,
  });
  geo.center();

  // 给侧面和顶面材质
  const sideMat = new THREE.MeshStandardMaterial({
    map: fishTextures.skinMap,
    roughness: 0.46,
    metalness: 0.08,
  });
  const paleMat = new THREE.MeshStandardMaterial({
    map: fishTextures.paleMap,
    roughness: 0.44,
    metalness: 0.02,
  });
  const searMat = new THREE.MeshStandardMaterial({
    map: fishTextures.searMap,
    roughness: 0.36,
    metalness: 0.03,
  });

  // 归一化主面 UV
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(
      i,
      (pos.getX(i) - bb.min.x) / (bb.max.x - bb.min.x),
      (pos.getY(i) - bb.min.y) / (bb.max.y - bb.min.y)
    );
  }

  const body = new THREE.Mesh(geo, [paleMat, sideMat]);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 反面铺一层金黄焦脆面（翻过来后整块鱼变成诱人焦黄色）
  const searFaceGeo = new THREE.ShapeGeometry(shape, 16);
  searFaceGeo.computeBoundingBox();
  const sbb = searFaceGeo.boundingBox;
  const spos = searFaceGeo.attributes.position;
  const suv = searFaceGeo.attributes.uv;
  for (let i = 0; i < spos.count; i++) {
    suv.setXY(
      i,
      (spos.getX(i) - sbb.min.x) / (sbb.max.x - sbb.min.x),
      (spos.getY(i) - sbb.min.y) / (sbb.max.y - sbb.min.y)
    );
  }
  searFaceGeo.rotateY(Math.PI);
  const searFace = new THREE.Mesh(searFaceGeo, searMat);
  searFace.position.z = -0.152;
  searFace.castShadow = true;
  searFace.receiveShadow = true;
  group.add(searFace);

  return { group, radius: Math.max(w, h) * 0.86 };
}

/**
 * 构建第三关散粒食材：米饭粒、软萌鸡蛋丁、翠绿葱花圈
 */
function buildRicePiece(kind) {
  if (kind === 'rice') {
    const geo = new THREE.CapsuleGeometry(0.066, 0.13, 6, 10);
    const palette = [0xf5be45, 0xf8cc5c, 0xebb035, 0xf3c24f];
    const tone = palette[Math.floor(Math.random() * palette.length)];
    const mat = new THREE.MeshStandardMaterial({
      color: tone,
      roughness: 0.18,
      metalness: 0.02,
    });
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return { mesh: m, radius: 0.105 };
  }
  if (kind === 'egg') {
    // 软萌饱满的 3D 嫩黄鸡蛋块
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
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffcb2e,
      roughness: 0.34,
      metalness: 0.01,
    });
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return { mesh: m, radius: 0.17 };
  }
  // 翠绿空心葱花圈
  const geo = new THREE.TorusGeometry(0.105, 0.044, 10, 20);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x4ba928,
    roughness: 0.28,
    metalness: 0.02,
  });
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return { mesh: m, radius: 0.13 };
}

/**
 * 三关 3D 物理与状态管理器
 */
export class LevelManager {
  constructor(scene, callbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
    this.eggTextures = createEggWhiteTextures();
    this.fishTextures = createFishTextures();

    this.foodRoot = new THREE.Group();
    this.foodRoot.position.set(0, PAN_CENTER_Y, 0);
    this.scene.add(this.foodRoot);

    this.levelIndex = 0;
    this.items = [];
    this.state = 'playing'; // playing | cleared | failed
    this.totalTosses = 0;
    this.levelTosses = 0;
    this.validCatchPending = false;
    this.eggFlippedHold = 0;
    this.riceTossCount = 0;
    this.riceTarget = 15;
    this.airbornePeak = 0;
    this.lastLandSoundAt = 0;
    this.clearedLevels = new Set();
    this.tiltX = 0;
    this.tiltY = 0;

    this._tmpUp = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
  }

  loadLevel(index) {
    this.levelIndex = index;
    this.state = 'playing';
    this.levelTosses = 0;
    this.validCatchPending = false;
    this.eggFlippedHold = 0;
    this.riceTossCount = 0;
    this.airbornePeak = 0;

    // 清理旧食材
    while (this.foodRoot.children.length > 0) {
      this.foodRoot.remove(this.foodRoot.children[0]);
    }
    this.items = [];

    if (index === 0) {
      this._spawnEggLevel();
    } else if (index === 1) {
      this._spawnFishLevel();
    } else {
      this._spawnRiceLevel();
    }

    this.callbacks.onLevelChange(index, this.getHUDState());
  }

  _spawnEggLevel() {
    const { group, yolkMesh, yolkMat } = buildFriedEggMesh(this.eggTextures);
    const z0 = getPanFloorZ(0) + 0.12;
    group.position.set(0, 0, z0);
    this.foodRoot.add(group);

    this.items.push({
      kind: 'egg',
      mesh: group,
      yolkMesh,
      yolkMat,
      radius: 0.92,
      halfH: 0.11,
      pos: new THREE.Vector3(0, 0, z0),
      vel: new THREE.Vector3(0, 0, 0),
      rot: new THREE.Euler(0, 0, -0.22),
      angVel: new THREE.Vector3(0, 0, 0),
      dropped: false,
      airborne: false,
      yolkBroken: false,
    });
    group.rotation.copy(this.items[0].rot);
  }

  _spawnFishLevel() {
    // 12 块紧凑排布的香煎鱼段（内圈 3 块 + 外圈 9 块，贴近参考图）
    const coords = [
      [0.0, 0.34],
      [-0.46, -0.28],
      [0.46, -0.26],
    ];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.25;
      const r = 1.18 + (i % 2) * 0.1;
      coords.push([Math.cos(a) * r, Math.sin(a) * r]);
    }

    coords.forEach(([x, y], idx) => {
      const { group, radius } = buildFishChunkMesh(this.fishTextures, idx);
      const r = Math.hypot(x, y);
      const z0 = getPanFloorZ(r) + 0.15;
      group.position.set(x, y, z0);
      const rotZ = Math.atan2(y, x) + Math.PI * 0.5 + (Math.random() - 0.5) * 0.35;
      // 初始为浅色生面朝上（小概率留 2 块半焦增加自然感），颠翻后焦黄金面朝上
      const rotX = idx < 2 ? Math.PI : 0;
      group.rotation.set(rotX, 0, rotZ);
      this.foodRoot.add(group);

      this.items.push({
        kind: 'fish',
        mesh: group,
        radius: radius * 0.85,
        halfH: 0.13,
        pos: new THREE.Vector3(x, y, z0),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(rotX, 0, rotZ),
        angVel: new THREE.Vector3(),
        dropped: false,
        airborne: false,
      });
    });
  }

  _spawnRiceLevel() {
    const specs = [];
    for (let i = 0; i < 152; i++) specs.push('rice');
    for (let i = 0; i < 18; i++) specs.push('egg');
    for (let i = 0; i < 24; i++) specs.push('scallion');

    // Fisher-Yates 洗牌，让米饭、鸡蛋丁、葱花从开局就均匀拌匀
    for (let i = specs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [specs[i], specs[j]] = [specs[j], specs[i]];
    }

    specs.forEach((kind, idx) => {
      const { mesh, radius } = buildRicePiece(kind);
      // 黄金角均匀螺旋铺满锅心，消除空洞感
      const a = idx * 2.39996 + (Math.random() - 0.5) * 0.25;
      const r = Math.sqrt((idx + 0.5) / specs.length) * 1.48;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      const z0 = getPanFloorZ(r) + radius + Math.random() * 0.22;
      mesh.position.set(x, y, z0);
      const rot = new THREE.Euler(
        Math.random() * Math.PI,
        Math.random() * Math.PI,
        Math.random() * Math.PI
      );
      mesh.rotation.copy(rot);
      this.foodRoot.add(mesh);

      this.items.push({
        kind,
        mesh,
        radius,
        halfH: radius * 0.85,
        pos: new THREE.Vector3(x, y, z0),
        vel: new THREE.Vector3(),
        rot,
        angVel: new THREE.Vector3(),
        dropped: false,
        airborne: false,
      });
    });
  }

  setTilt(tx, ty) {
    this.tiltX = THREE.MathUtils.clamp(tx, -0.35, 0.35);
    this.tiltY = THREE.MathUtils.clamp(ty, -0.35, 0.35);
  }

  /**
   * 触发一次颠勺冲量
   * @param {number} power 0.35 ~ 1.45（约 0.72~1.05 为黄金手感区，>1.32 容易甩飞出锅）
   * @param {number} dirX 横向偏斜 -1 ~ 1
   */
  triggerToss(power = 0.85, dirX = 0) {
    if (this.state !== 'playing') return false;

    const p = THREE.MathUtils.clamp(power, 0.35, 1.5);
    this.totalTosses += 1;
    this.levelTosses += 1;
    this.validCatchPending = true;
    this.airbornePeak = 0;

    if (this.levelIndex === 0) {
      // 第一关：荷包蛋精准 180° 翻转手感
      const egg = this.items[0];
      if (!egg.dropped) {
        const vz = 5.4 + p * 3.8; // p=0.85 -> 8.63, 空中约 1.0s
        egg.vel.z = vz;
        egg.vel.x += dirX * (1.2 + p * 1.4) + (Math.random() - 0.5) * 0.35;
        egg.vel.y += (p > 1.24 ? 2.6 : 0.35) + (Math.random() - 0.5) * 0.3;
        // 控制旋转速度使黄金力度正好翻 ~180°（PI rad / 空中时长）
        const airTime = (2 * vz) / Math.abs(GRAVITY);
        const targetSpin = Math.PI / Math.max(0.45, airTime);
        egg.angVel.x = targetSpin * (0.88 + p * 0.22);
        egg.angVel.y = dirX * 1.6 + (Math.random() - 0.5) * 0.6;
        egg.angVel.z = (Math.random() - 0.5) * 0.8;
        egg.airborne = true;
      }
    } else if (this.levelIndex === 1) {
      // 第二关：12 块香煎鱼块集体抛起翻面
      for (const item of this.items) {
        if (item.dropped) continue;
        const distFactor = 0.92 + (item.pos.y / PAN_INNER_R) * 0.14;
        const vz = (4.8 + p * 3.6) * distFactor + (Math.random() - 0.5) * 1.1;
        item.vel.z = vz;
        // 轻微往锅心收拢，除非甩太猛或歪斜太大
        const pullIn = p > 1.25 ? -0.4 : 0.35;
        item.vel.x += -item.pos.x * pullIn + dirX * (1.6 + p * 1.4) + (Math.random() - 0.5) * 0.8;
        item.vel.y += -item.pos.y * pullIn + (p > 1.25 ? 2.3 : 0.25) + (Math.random() - 0.5) * 0.8;
        // 未翻面的每次颠锅约 60% 概率翻面成功，需要 2~3 次连颠把整锅翻匀，更有成就感
        const isGoldenUp = this._isFlippedUp(item);
        const airTime = (2 * vz) / Math.abs(GRAVITY);
        const baseSpin = Math.PI / Math.max(0.42, airTime);
        const spinMul = isGoldenUp
          ? Math.random() < 0.8
            ? 0.2
            : 1.95
          : Math.random() < 0.62
            ? 0.96 + Math.random() * 0.22
            : 0.3;
        item.angVel.x = baseSpin * spinMul;
        item.angVel.y = (Math.random() - 0.5) * 2.4;
        item.angVel.z = (Math.random() - 0.5) * 2.2;
        item.airborne = true;
      }
    } else {
      // 第三关：上百粒黄金蛋炒饭空中绚丽翻腾
      for (const item of this.items) {
        if (item.dropped) continue;
        const vz = 5.0 + p * 3.9 + (Math.random() - 0.5) * 2.0;
        item.vel.z = vz;
        const spillPush = p > 1.22 ? -0.55 : 0.42;
        item.vel.x += -item.pos.x * spillPush + dirX * (1.8 + p * 1.7) + (Math.random() - 0.5) * 1.3;
        item.vel.y += -item.pos.y * spillPush + (p > 1.22 ? 2.2 : 0.2) + (Math.random() - 0.5) * 1.3;
        item.angVel.set(
          (Math.random() - 0.5) * 11,
          (Math.random() - 0.5) * 11,
          (Math.random() - 0.5) * 10
        );
        item.airborne = true;
      }
    }

    return true;
  }

  _isFlippedUp(item) {
    this._tmpQuat.setFromEuler(item.rot);
    this._tmpUp.set(0, 0, 1).applyQuaternion(this._tmpQuat);
    return this._tmpUp.z < -0.35;
  }

  update(dt, nowMs) {
    const step = Math.min(dt, 0.033);
    let airborneCount = 0;
    let activeCount = 0;
    let droppedCount = 0;
    let landedThisFrame = false;

    for (const item of this.items) {
      if (item.dropped) {
        droppedCount += 1;
        // 掉出锅外的食材下落淡出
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

      // 重力 + 锅体微倾加速度
      item.vel.z += GRAVITY * step;
      item.vel.x += this.tiltX * 5.2 * step;
      item.vel.y -= this.tiltY * 5.2 * step;

      item.pos.addScaledVector(item.vel, step);
      item.rot.x += item.angVel.x * step;
      item.rot.y += item.angVel.y * step;
      item.rot.z += item.angVel.z * step;

      const r = Math.hypot(item.pos.x, item.pos.y);

      if (item.pos.z > this.airbornePeak) {
        this.airbornePeak = item.pos.z;
      }

      // 判断是否飞出锅沿
      if (r > PAN_OUTER_R - item.radius * 0.15 && item.pos.z > -0.12) {
        if (r > PAN_OUTER_R + 0.08 || (item.vel.z < 0 && r > PAN_INNER_R + 0.18)) {
          item.dropped = true;
          item.vel.x *= 1.15;
          item.vel.y *= 1.15;
          droppedCount += 1;
          activeCount -= 1;
          continue;
        }
      }

      const floorZ = getPanFloorZ(r) + item.halfH;
      if (item.pos.z <= floorZ) {
        const impact = Math.abs(item.vel.z);
        item.pos.z = floorZ;

        if (item.airborne && impact > 1.3) {
          landedThisFrame = true;
          // 荷包蛋重砸锅沿检测破黄
          if (item.kind === 'egg' && r > PAN_INNER_R - 0.55 && impact > 8.6 && !item.yolkBroken) {
            item.yolkBroken = true;
            item.yolkMesh.scale.set(1.55, 1.35, 0.22);
            item.yolkMat.color.setHex(0xffb922);
            this._fail('蛋黄磕破啦，轻点锅柄重来');
            return;
          }
        }

        // 柔和弹跳与锅底摩擦
        item.vel.z = impact > 2.2 ? impact * 0.16 : 0;
        item.vel.x *= 0.82;
        item.vel.y *= 0.82;

        // 锅碗弧度自然回滑向锅心
        if (r > 0.15) {
          const slopePull = (r / PAN_INNER_R) * 2.2 * step;
          item.vel.x -= (item.pos.x / r) * slopePull;
          item.vel.y -= (item.pos.y / r) * slopePull;
        }

        // 落地后扁平食材（荷包蛋、鱼块）自然贴平到正面或反面
        if (item.kind === 'egg' || item.kind === 'fish') {
          const flipped = this._isFlippedUp(item);
          const targetRx = flipped ? Math.PI : 0;
          item.rot.x = THREE.MathUtils.lerp(item.rot.x, targetRx, 0.28);
          item.rot.y = THREE.MathUtils.lerp(item.rot.y, 0, 0.28);
          item.angVel.multiplyScalar(0.55);
        } else {
          item.angVel.multiplyScalar(0.75);
        }

        if (impact < 2.2) {
          item.airborne = false;
        }
      } else {
        airborneCount += 1;
      }

      // 锅壁软约束（在锅口高度以下撞到锅壁时反弹）
      const maxR = PAN_INNER_R - item.radius * 0.55;
      if (r > maxR && item.pos.z < 0.08) {
        const nx = item.pos.x / r;
        const ny = item.pos.y / r;
        item.pos.x = nx * maxR;
        item.pos.y = ny * maxR;
        const vn = item.vel.x * nx + item.vel.y * ny;
        if (vn > 0) {
          item.vel.x -= 1.45 * vn * nx;
          item.vel.y -= 1.45 * vn * ny;
        }
      }

      item.mesh.position.copy(item.pos);
      item.mesh.rotation.copy(item.rot);
    }

    // 第二关鱼块之间做柔和防重叠分离，保持参考图里的紧凑排列质感
    if (this.levelIndex === 1) {
      this._separateFishChunks();
    }

    if (landedThisFrame && nowMs - this.lastLandSoundAt > 95) {
      this.lastLandSoundAt = nowMs;
      this.callbacks.onFoodLand(this.levelIndex);
    }

    if (this.state === 'playing') {
      this._evaluateRules(step, airborneCount, activeCount, droppedCount);
    }
  }

  _separateFishChunks() {
    const n = this.items.length;
    for (let i = 0; i < n; i++) {
      const a = this.items[i];
      if (a.dropped) continue;
      for (let j = i + 1; j < n; j++) {
        const b = this.items[j];
        if (b.dropped) continue;
        const dx = b.pos.x - a.pos.x;
        const dy = b.pos.y - a.pos.y;
        const dz = b.pos.z - a.pos.z;
        const dist = Math.hypot(dx, dy, dz);
        const minDist = (a.radius + b.radius) * 0.84;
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
    if (this.levelIndex === 0) {
      const egg = this.items[0];
      if (egg.dropped) {
        this._fail('荷包蛋飞出锅外啦，点锅柄重来');
        return;
      }
      if (!egg.airborne && this._isFlippedUp(egg) && this.levelTosses > 0) {
        this.eggFlippedHold += step;
        if (this.eggFlippedHold >= 0.42) {
          this._clear('漂亮！荷包蛋完美翻面');
        }
      } else {
        this.eggFlippedHold = 0;
      }
    } else if (this.levelIndex === 1) {
      if (droppedCount > 2) {
        this._fail('鱼块甩飞太多啦，点锅柄重来');
        return;
      }
      const goldenCount = this.items.filter((it) => !it.dropped && this._isFlippedUp(it)).length;
      this.callbacks.onProgressUpdate(this.getHUDState());
      if (this.levelTosses > 0 && airborneCount === 0 && goldenCount >= 9) {
        this._clear(`焦香出锅！${goldenCount} 块鱼段全部翻匀`);
      }
    } else {
      const total = this.items.length;
      const maxDrop = Math.floor(total * 0.18);
      if (droppedCount > maxDrop) {
        this._fail('蛋炒饭洒出锅外啦，点锅柄重来');
        return;
      }
      // 一次有效颠勺：食材明显抛起后再稳稳落回大半
      if (this.validCatchPending && this.airbornePeak > 0.72 && airborneCount < activeCount * 0.25) {
        this.validCatchPending = false;
        this.riceTossCount += 1;
        this.callbacks.onRiceTossCount(this.riceTossCount, this.getHUDState());
        if (this.riceTossCount >= this.riceTarget) {
          this._clear('粒粒分明！三关全部通关');
        }
      }
    }
  }

  _clear(message) {
    this.state = 'cleared';
    this.clearedLevels.add(this.levelIndex);
    this.callbacks.onLevelClear(this.levelIndex, message, this.totalTosses);
  }

  _fail(message) {
    this.state = 'failed';
    this.callbacks.onLevelFail(this.levelIndex, message);
  }

  getHUDState() {
    if (this.levelIndex === 0) {
      return {
        bigNumber: '01',
        subStatus: '荷包蛋 · 翻面',
      };
    }
    if (this.levelIndex === 1) {
      const golden = this.items.filter((it) => !it.dropped && this._isFlippedUp(it)).length;
      const dropped = this.items.filter((it) => it.dropped).length;
      return {
        bigNumber: '02',
        subStatus: `香煎鱼块 · 金黄 ${golden}/9${dropped > 0 ? ` · 掉 ${dropped}` : ''}`,
      };
    }
    const displayNum =
      this.riceTossCount > 0 ? String(this.riceTossCount).padStart(2, '0') : '03';
    const dropped = this.items.filter((it) => it.dropped).length;
    return {
      bigNumber: displayNum,
      subStatus: `蛋炒饭 · ${this.riceTossCount}/${this.riceTarget}${dropped > 0 ? ` · 洒 ${dropped}` : ''}`,
    };
  }
}
