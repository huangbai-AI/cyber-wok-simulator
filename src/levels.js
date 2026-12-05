import * as THREE from 'three';
import { createFishTextures } from './textures.js';
import { PAN_CENTER_Y, PAN_INNER_R, PAN_OUTER_R, getPanFloorZ } from './wokBuilder.js';
import { createCookingEgg } from './eggEntity.js';

export const EGG_UNSTICK_COOK = 0.45;
export const EGG_TEAR_COOK = 0.43;
export const FISH_UNSTICK_COOK = 0.34;

export const LEVEL_META = [
  {
    id: 0,
    code: '01',
    name: '荷包蛋',
    hint: '生蛋液倾斜会流动，等变白脱锅再翻面',
    burnSeconds: 9.8,
    dropPenalty: 30,
  },
  {
    id: 1,
    code: '02',
    name: '香煎鱼块',
    hint: '先煎 2 秒定型不粘皮，再连颠煎金黄',
    burnSeconds: 8.4,
    dropPenalty: 20,
  },
  {
    id: 2,
    code: '03',
    name: '黄金蛋炒饭',
    hint: '连颠 15 下炒散出锅气，停太久会炒糊',
    burnSeconds: 5.6,
    dropPenalty: 5,
  },
];

const GRAVITY = -17.6;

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

  return { group, radius: Math.max(w, h) * 0.86, scorchMats: [paleMat, searMat] };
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

export class LevelManager {
  constructor(scene, callbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
    this.fishTextures = createFishTextures();

    this.foodRoot = new THREE.Group();
    this.foodRoot.position.set(0, PAN_CENTER_Y, 0);
    this.scene.add(this.foodRoot);

    this.levelIndex = 0;
    this.items = [];
    this.state = 'playing';
    this.score = 100;
    this.totalTosses = 0;
    this.totalDrops = 0;
    this.levelTosses = 0;
    this.validCatchPending = false;
    this.eggFlippedHold = 0;
    this.riceTossCount = 0;
    this.riceTarget = 15;
    this.airbornePeak = 0;
    this.lastLandSoundAt = 0;
    this.clearedLevels = new Set();

    // 体感倾斜状态（-1 ~ 1）
    this.tiltX = 0;
    this.tiltY = 0;
    this.prevTiltX = 0;
    this.prevTiltY = 0;
    this.steepTiltHold = 0;

    // 糊锅 / 定型状态
    this.heatTimer = 0;
    this.graceTimer = 0;
    this.heatRatio = 0;
    this.lastHeatWarnAt = 0;
    this.prevGoldenFishCount = 0;
    this.fishSearTime = 0;
    this.fishDetachedNotified = false;
    this.eggDetachedNotified = false;

    this._tmpUp = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._charColor = new THREE.Color(0x3a2012);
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
    this.levelIndex = index;
    this.state = 'playing';
    this.levelTosses = 0;
    this.validCatchPending = false;
    this.eggFlippedHold = 0;
    this.riceTossCount = 0;
    this.airbornePeak = 0;
    this.heatTimer = 0;
    this.graceTimer = index === 2 ? 0.8 : 0.4;
    this.heatRatio = 0;
    this.lastHeatWarnAt = 0;
    this.steepTiltHold = 0;
    this.fishSearTime = 0;
    this.fishDetachedNotified = false;
    this.eggDetachedNotified = false;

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
      flowAcc: new THREE.Vector2(0, 0),
      dropped: false,
      airborne: true,
    });
    this.callbacks.onIngredientDropIn();
  }

  _spawnFishLevel() {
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
      const { group, radius, scorchMats } = buildFishChunkMesh(this.fishTextures, idx);
      const r = Math.hypot(x, y);
      const z0 = getPanFloorZ(r) + 0.15;
      group.position.set(x, y, z0);
      const rotZ = Math.atan2(y, x) + Math.PI * 0.5 + (Math.random() - 0.5) * 0.35;
      const rotX = idx < 2 ? Math.PI : 0;
      group.rotation.set(rotX, 0, rotZ);
      this.foodRoot.add(group);

      this.items.push({
        kind: 'fish',
        mesh: group,
        scorchMats,
        baseColors: [new THREE.Color(0xffffff), new THREE.Color(0xffffff)],
        radius: radius * 0.85,
        halfH: 0.13,
        pos: new THREE.Vector3(x, y, z0),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(rotX, 0, rotZ),
        angVel: new THREE.Vector3(),
        detached: false,
        dropped: false,
        airborne: false,
      });
    });
    this.prevGoldenFishCount = 2;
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

    specs.forEach((kind) => {
      const { mesh, radius, mat, rawColor, goldColor } = buildRicePiece(kind);
      const a = Math.random() * Math.PI * 2;
      // 刚下锅略微聚团在锅中，连颠后才会逐渐散开蓬松！
      const r = Math.sqrt(Math.random()) * 1.18;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      const z0 = getPanFloorZ(r) + radius + Math.random() * 0.16;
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
        detached: true,
        dropped: false,
        airborne: false,
      });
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
    this.graceTimer = 0;
    if (this.levelIndex === 0) {
      const egg = this.items[0];
      if (egg) {
        egg.cook = r;
        egg.age = Math.max(egg.age, 1.5);
        egg.uniforms.uSpread.value = 1.0;
        egg.uniforms.uCook.value = r;
        egg.uniforms.uFluidity.value = THREE.MathUtils.clamp(1.0 - r / EGG_UNSTICK_COOK, 0, 1);
        if (r >= EGG_UNSTICK_COOK) egg.detached = true;
      }
      this.heatRatio = r;
    } else {
      const limit = LEVEL_META[this.levelIndex].burnSeconds;
      this.heatTimer = r * limit;
      this.heatRatio = r;
      if (this.levelIndex === 1 && r >= FISH_UNSTICK_COOK) {
        this.fishSearTime = limit * FISH_UNSTICK_COOK;
        for (const it of this.items) it.detached = true;
      }
    }
  }

  triggerToss(power = 0.88, dirX = 0) {
    if (this.state !== 'playing') return false;

    const p = THREE.MathUtils.clamp(power, 0.35, 1.5);
    this.totalTosses += 1;
    this.levelTosses += 1;
    this.validCatchPending = true;
    this.airbornePeak = 0;

    if (this.levelIndex === 0) {
      const egg = this.items[0];
      if (!egg || egg.dropped) return false;

      // 第一关真实难点：蛋液未凝固强行翻面会直接扯碎！
      if (!egg.flipped && egg.cook < EGG_TEAR_COOK) {
        egg.torn = true;
        egg.yolkBroken = true;
        egg.spillMesh.visible = true;
        egg.vel.z = 1.25;
        egg.vel.x += dirX * 0.8;
        egg.airborne = true;
        this.state = 'failed';
        this.callbacks.onEarlyTearFail('翻早啦！蛋清还没凝固，直接碎锅了', this.getHUDState());
        return true;
      }

      const vz = 5.6 + p * 3.8;
      egg.vel.z = vz;
      egg.vel.x += dirX * (1.2 + p * 1.4) + (Math.random() - 0.5) * 0.3;
      egg.vel.y += (p > 1.26 ? 2.7 : 0.3) + (Math.random() - 0.5) * 0.25;
      const airTime = (2 * vz) / Math.abs(GRAVITY);
      const targetSpin = Math.PI / Math.max(0.45, airTime);
      egg.angVel.x = targetSpin * (0.92 + p * 0.16);
      egg.angVel.y = dirX * 1.4 + (Math.random() - 0.5) * 0.45;
      egg.angVel.z = (Math.random() - 0.5) * 0.65;
      egg.airborne = true;
      return true;
    }

    if (this.levelIndex === 1) {
      // 第二关真实难点：鱼皮还没煎定型（前 ~2.5 秒）时粘锅颠不动，提醒先煎定型！
      const fishReady = this.fishSearTime >= LEVEL_META[1].burnSeconds * FISH_UNSTICK_COOK;
      if (!fishReady) {
        for (const item of this.items) {
          if (item.dropped) continue;
          item.vel.z = 1.6 + Math.random() * 0.5;
          item.airborne = true;
        }
        this.callbacks.onStickyHint('鱼皮还粘锅，先煎两秒定型再翻！');
        return true;
      }

      // 鱼块定型后正常降温并翻面
      this.heatTimer = Math.max(0, this.heatTimer * 0.2);
      this.heatRatio = this.heatTimer / LEVEL_META[1].burnSeconds;
      this._applyScorchTint(this.heatRatio);
      this.callbacks.onHeatChange(this.heatRatio, false);

      for (const item of this.items) {
        if (item.dropped) continue;
        const distFactor = 0.92 + (item.pos.y / PAN_INNER_R) * 0.14;
        const vz = (5.0 + p * 3.6) * distFactor + (Math.random() - 0.5) * 1.0;
        item.vel.z = vz;
        const pullIn = p > 1.24 ? -0.45 : 0.36;
        item.vel.x += -item.pos.x * pullIn + dirX * (1.6 + p * 1.4) + (Math.random() - 0.5) * 0.75;
        item.vel.y += -item.pos.y * pullIn + (p > 1.24 ? 2.4 : 0.25) + (Math.random() - 0.5) * 0.75;
        const isGoldenUp = this._isFlippedUp(item);
        const airTime = (2 * vz) / Math.abs(GRAVITY);
        const baseSpin = Math.PI / Math.max(0.42, airTime);
        const spinMul = isGoldenUp
          ? Math.random() < 0.8
            ? 0.2
            : 1.95
          : Math.random() < 0.65
            ? 0.96 + Math.random() * 0.22
            : 0.3;
        item.angVel.x = baseSpin * spinMul;
        item.angVel.y = (Math.random() - 0.5) * 2.4;
        item.angVel.z = (Math.random() - 0.5) * 2.2;
        item.airborne = true;
      }
      return true;
    }

    // 第三关：黄金蛋炒饭，每次颠锅立刻降温、打散米粒、增加锅气金黄度
    this.heatTimer = Math.max(0, this.heatTimer * 0.15);
    this.heatRatio = this.heatTimer / LEVEL_META[2].burnSeconds;
    this._applyScorchTint(this.heatRatio);
    this.callbacks.onHeatChange(this.heatRatio, false);

    // 越炒越散越蓬松（前期微微聚团，后期粒粒分明）
    const fluffBoost = 0.85 + Math.min(0.35, (this.riceTossCount / this.riceTarget) * 0.35);
    for (const item of this.items) {
      if (item.dropped) continue;
      const vz = (5.0 + p * 3.8) * fluffBoost + (Math.random() - 0.5) * 1.9;
      item.vel.z = vz;
      const spillPush = p > 1.2 ? -0.58 : 0.42;
      item.vel.x += -item.pos.x * spillPush + dirX * (1.8 + p * 1.7) + (Math.random() - 0.5) * 1.25;
      item.vel.y += -item.pos.y * spillPush + (p > 1.2 ? 2.3 : 0.2) + (Math.random() - 0.5) * 1.25;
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

  _applyScorchTint(ratio) {
    if (this.levelIndex === 0) return;
    const darkT = ratio <= 0.52 ? 0 : Math.min(0.76, ((ratio - 0.52) / 0.48) * 0.76);
    const wokHei =
      this.levelIndex === 2 ? Math.min(1, this.riceTossCount / this.riceTarget) : 0;

    for (const item of this.items) {
      if (!item.scorchMats) continue;
      for (let i = 0; i < item.scorchMats.length; i++) {
        if (this.levelIndex === 2 && item.rawColor && item.goldColor) {
          this._tmpColor.copy(item.rawColor).lerp(item.goldColor, wokHei);
          item.scorchMats[i].color.copy(this._tmpColor).lerp(this._charColor, darkT);
        } else {
          item.scorchMats[i].color.copy(item.baseColors[i]).lerp(this._charColor, darkT);
        }
      }
    }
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

    for (const item of this.items) {
      if (item.kind === 'egg' && item.uniforms) {
        item.uniforms.uTime.value = timeSec;
        item.uniforms.uTilt.value.set(this.tiltX, this.tiltY);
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

      // 第一关荷包蛋生液流动 + 凝固状态推进
      if (item.kind === 'egg' && item.uniforms) {
        item.age += step;
        const spreadT = Math.min(1, item.age / 1.35);
        item.uniforms.uSpread.value = 0.62 + 0.38 * (1 - Math.pow(1 - spreadT, 2.4));

        if (!item.airborne && this._isFlippedUp(item)) {
          item.flipped = true;
        }

        if (this.state === 'playing' && !item.airborne && !item.torn) {
          if (!item.flipped) {
            const slideRelief = item.detached && tiltMag > 0.25 ? 0.72 : 1.0;
            item.cook = Math.min(1.02, item.cook + (step * slideRelief) / LEVEL_META[0].burnSeconds);
          }
          item.uniforms.uCook.value = item.cook;
          const fluidity = THREE.MathUtils.clamp(1.0 - item.cook / EGG_UNSTICK_COOK, 0, 1);
          item.uniforms.uFluidity.value = fluidity;

          // 生蛋液顺着倾斜方向真正向下流动摊长，凝固后永久定型锁住该流痕！
          if (fluidity > 0.04 && tiltMag > 0.08) {
            item.flowAcc.x += this.tiltX * fluidity * 0.52 * step;
            item.flowAcc.y -= this.tiltY * fluidity * 0.52 * step;
            const fLen = item.flowAcc.length();
            if (fLen > 0.62) item.flowAcc.multiplyScalar(0.62 / fLen);
          }
          item.uniforms.uFlowAcc.value.copy(item.flowAcc);

          // 蛋黄在流动蛋清中顺坡果冻晃动与微移
          const targetYx = 0.05 + item.flowAcc.x * 0.22 + this.tiltX * 0.14 * fluidity;
          const targetYy = 0.02 + item.flowAcc.y * 0.22 - this.tiltY * 0.14 * fluidity;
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
              this.callbacks.onIngredientDetached('荷包蛋凝固脱锅啦！倾斜能滑了，快翻面！', this.getHUDState());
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

      if (item.pos.z > this.airbornePeak) {
        this.airbornePeak = item.pos.z;
      }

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

        if (item.airborne && impact > 1.3) {
          landedThisFrame = true;
          if (item.kind === 'egg' && r > PAN_INNER_R - 0.55 && impact > 9.0 && !item.yolkBroken && !item.torn) {
            item.yolkBroken = true;
            item.yolkMesh.scale.set(1.6, 1.4, 0.2);
            item.spillMesh.visible = true;
            item.spillMesh.scale.set(0.95, 0.85, 1);
            this._fail('蛋黄磕破啦，点锅柄重来');
            return;
          }
        }

        item.vel.z = impact > 2.2 ? impact * 0.15 : 0;

        if (!item.detached) {
          item.vel.x *= 0.25;
          item.vel.y *= 0.25;
        } else {
          const slideDamp = tiltMag > 0.08 ? 0.945 : 0.86;
          item.vel.x *= slideDamp;
          item.vel.y *= slideDamp;

          if (r > 0.14) {
            const slopePull = (r / PAN_INNER_R) * 1.15 * step;
            item.vel.x -= (item.pos.x / r) * slopePull;
            item.vel.y -= (item.pos.y / r) * slopePull;
          }
        }

        if (item.kind === 'egg' || item.kind === 'fish') {
          const flipped = this._isFlippedUp(item);
          const targetRx = flipped ? Math.PI : 0;
          item.rot.x = THREE.MathUtils.lerp(item.rot.x, targetRx, 0.3);
          item.rot.y = THREE.MathUtils.lerp(item.rot.y, 0, 0.3);
          item.angVel.multiplyScalar(0.55);
        } else {
          item.angVel.multiplyScalar(0.78);
        }

        if (impact < 2.2) {
          item.airborne = false;
        }
      } else {
        airborneCount += 1;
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

    if (this.levelIndex === 1) {
      this._separateFishChunks();
    }

    if (landedThisFrame && nowMs - this.lastLandSoundAt > 90) {
      this.lastLandSoundAt = nowMs;
      this.callbacks.onFoodLand(this.levelIndex);
    }

    if (this.state === 'playing') {
      if (this.levelIndex === 0) {
        const egg = this.items[0];
        this.heatRatio = egg && !egg.flipped ? egg.cook : 0;
        const isWarning = this.heatRatio >= 0.72;
        this.callbacks.onHeatChange(this.heatRatio, isWarning);
        if (isWarning && nowMs - this.lastHeatWarnAt > 800) {
          this.lastHeatWarnAt = nowMs;
          this.callbacks.onHeatWarnPulse(this.heatRatio);
        }
        if (egg && !egg.flipped && egg.cook >= 1.0) {
          this._fail('煎糊啦！太久没翻面，点锅柄重来');
          return;
        }
      } else {
        if (this.graceTimer > 0) {
          this.graceTimer = Math.max(0, this.graceTimer - step);
        } else if (airborneCount === 0 && activeCount > 0) {
          const limit = LEVEL_META[this.levelIndex].burnSeconds;
          if (this.levelIndex === 1) {
            this.fishSearTime += step;
            if (!this.fishDetachedNotified && this.fishSearTime >= limit * FISH_UNSTICK_COOK) {
              this.fishDetachedNotified = true;
              for (const it of this.items) it.detached = true;
              this.callbacks.onIngredientDetached('鱼皮煎定型脱锅啦！现在可以颠锅翻面！', this.getHUDState());
            }
          }
          const slideRelief = tiltMag > 0.25 ? 0.68 : 1.0;
          this.heatTimer += step * slideRelief;
          this.heatRatio = Math.min(1, this.heatTimer / limit);
          this._applyScorchTint(this.heatRatio);

          const isWarning = this.heatRatio >= 0.56;
          this.callbacks.onHeatChange(this.heatRatio, isWarning);

          if (isWarning && nowMs - this.lastHeatWarnAt > 820) {
            this.lastHeatWarnAt = nowMs;
            this.callbacks.onHeatWarnPulse(this.heatRatio);
          }

          if (this.heatRatio >= 1) {
            this._fail('糊锅啦！太久没翻面，点锅柄重来');
            return;
          }
        }
      }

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
      this.callbacks.onProgressUpdate(this.getHUDState());
      if (!egg.airborne && this._isFlippedUp(egg) && this.levelTosses > 0) {
        this.eggFlippedHold += step;
        if (this.eggFlippedHold >= 0.36) {
          this.score += 100;
          this._clear('漂亮！荷包蛋完美翻面 +100');
        }
      } else {
        this.eggFlippedHold = 0;
      }
    } else if (this.levelIndex === 1) {
      if (droppedCount > 2) {
        this._fail('鱼块掉出太多啦，点锅柄重来');
        return;
      }
      const goldenCount = this.items.filter((it) => !it.dropped && this._isFlippedUp(it)).length;
      if (goldenCount > this.prevGoldenFishCount && airborneCount === 0) {
        const gained = (goldenCount - this.prevGoldenFishCount) * 15;
        this.score += gained;
        this.prevGoldenFishCount = goldenCount;
        this.callbacks.onScoreBonus(gained, this.getHUDState());
      }
      this.callbacks.onProgressUpdate(this.getHUDState());
      if (this.levelTosses > 0 && airborneCount === 0 && goldenCount >= 9) {
        this.score += 60;
        this._clear(`焦香出锅！${goldenCount} 块鱼段翻匀 +60`);
      }
    } else {
      const total = this.items.length;
      const maxDrop = Math.floor(total * 0.18);
      if (droppedCount > maxDrop) {
        this._fail('蛋炒饭洒太多啦，点锅柄重来');
        return;
      }
      if (this.validCatchPending && this.airbornePeak > 0.72 && airborneCount < activeCount * 0.25) {
        this.validCatchPending = false;
        this.riceTossCount += 1;
        this.score += 10;
        this._applyScorchTint(this.heatRatio);
        this.callbacks.onRiceTossCount(this.riceTossCount, this.getHUDState());
        if (this.riceTossCount >= this.riceTarget) {
          this.score += 60;
          this._clear('粒粒金黄出锅气！三关全通 +60');
        }
      }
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

  _fail(message) {
    this.state = 'failed';
    this.callbacks.onLevelFail(this.levelIndex, message, this.getHUDState());
  }

  getHUDState() {
    if (this.levelIndex === 0) {
      const egg = this.items[0];
      const phase = egg && egg.flipped ? '已翻面' : egg && egg.detached ? '已脱锅·快翻' : '生液凝固中';
      return {
        bigNumber: '01',
        subStatus: `荷包蛋 · ${phase}`,
        score: this.score,
        heatRatio: this.heatRatio,
      };
    }
    if (this.levelIndex === 1) {
      const golden = this.items.filter((it) => !it.dropped && this._isFlippedUp(it)).length;
      const ready = this.fishSearTime >= LEVEL_META[1].burnSeconds * FISH_UNSTICK_COOK;
      return {
        bigNumber: '02',
        subStatus: ready ? `香煎鱼块 ${golden}/9` : '香煎鱼块 · 煎皮定型',
        score: this.score,
        heatRatio: this.heatRatio,
      };
    }
    const displayNum =
      this.riceTossCount > 0 ? String(this.riceTossCount).padStart(2, '0') : '03';
    return {
      bigNumber: displayNum,
      subStatus: `蛋炒饭 ${this.riceTossCount}/${this.riceTarget}`,
      score: this.score,
      heatRatio: this.heatRatio,
    };
  }
}
