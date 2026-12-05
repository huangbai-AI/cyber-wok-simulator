import * as THREE from 'three';
import { createFishTextures, createFishTornSkinTexture } from './textures.js';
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
    hint: '颠锅让米粒受热均匀，熟透出锅气，停太久会炒糊',
    burnSeconds: 5.6,
    riceCookSeconds: 12,
    dropPenalty: 5,
  },
];

const GRAVITY = -17.6;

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

export class LevelManager {
  constructor(scene, callbacks) {
    this.scene = scene;
    this.callbacks = callbacks;
    this.fishTextures = createFishTextures();
    this.fishTextures.tornMap = createFishTornSkinTexture();

    this.foodRoot = new THREE.Group();
    this.foodRoot.position.set(0, PAN_CENTER_Y, 0);
    this.scene.add(this.foodRoot);

    this.levelIndex = 0;
    this.items = [];
    this.clumps = [];
    this.state = 'playing';
    this.score = 100;
    this.totalTosses = 0;
    this.totalDrops = 0;
    this.levelTosses = 0;
    this.eggFlippedHold = 0;
    this.lastLandSoundAt = 0;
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

    this._tmpUp = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpV3 = new THREE.Vector3();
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

    while (this.foodRoot.children.length > 0) {
      this.foodRoot.remove(this.foodRoot.children[0]);
    }
    this.items = [];
    this.clumps = [];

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
      const { group, radius, scorchMats, tornPatch } = buildFishChunkMesh(this.fishTextures, idx);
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
        tornPatch,
        baseColors: [new THREE.Color(0xffffff), new THREE.Color(0xffffff)],
        radius: radius * 0.85,
        halfH: 0.13,
        pos: new THREE.Vector3(x, y, z0),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(rotX, 0, rotZ),
        angVel: new THREE.Vector3(),
        // 每块独立熟度：开局就有两块是金黄面朝上（底面早已煎好）
        sear: idx < 2 ? 0.5 : 0,
        char: 0,
        torn: false,
        detached: idx < 2,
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
    if (this.levelIndex === 0) {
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

    if (this.levelIndex === 1) {
      // 鱼块：给每块写入相同的底面熟度
      for (const it of this.items) {
        it.sear = r;
        it.char = THREE.MathUtils.clamp((r - FISH_CHAR_START) / (1 - FISH_CHAR_START), 0, 1);
        it.detached = r >= FISH_UNSTICK_COOK;
      }
      this.heatRatio = Math.min(1, r);
      return;
    }

    // 蛋炒饭：给每粒写入相同的熟度与连续贴锅时长
    const limit = LEVEL_META[2].burnSeconds;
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
        this.callbacks.onEarlyTearFail(
          `翻早啦！熟度才 ${Math.round(egg.cook * 100)}%，蛋清还没凝固（要 ≥${Math.round(
            EGG_TEAR_COOK * 100
          )}%），等边缘泛白再翻`,
          this.getHUDState()
        );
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
      // 第二关：每块鱼独立判断——底面还没煎定型就强行颠锅，只会小幅抖动并粘掉一块鱼皮
      let stuckCount = 0;
      for (const item of this.items) {
        if (item.dropped) continue;
        const rawSideDown = !this._isFlippedUp(item);
        const ready = item.sear >= FISH_UNSTICK_COOK;

        if (rawSideDown && !ready) {
          stuckCount += 1;
          if (!item.torn) {
            item.torn = true;
            if (item.tornPatch) item.tornPatch.visible = true;
          }
          item.vel.z = 1.6 + Math.random() * 0.5;
          item.angVel.set(
            (Math.random() - 0.5) * 1.4,
            (Math.random() - 0.5) * 1.4,
            (Math.random() - 0.5) * 1.4
          );
          item.airborne = true;
          continue;
        }

        const distFactor = 0.92 + (item.pos.y / PAN_INNER_R) * 0.14;
        const vz = (5.0 + p * 3.6) * distFactor + (Math.random() - 0.5) * 1.0;
        item.vel.z = vz;
        const pullIn = p > 1.24 ? -0.45 : 0.36;
        item.vel.x += -item.pos.x * pullIn + dirX * (1.6 + p * 1.4) + (Math.random() - 0.5) * 0.75;
        item.vel.y += -item.pos.y * pullIn + (p > 1.24 ? 2.4 : 0.25) + (Math.random() - 0.5) * 0.75;
        const isGoldenUp = !rawSideDown;
        const airTime = (2 * vz) / Math.abs(GRAVITY);
        const baseSpin = Math.PI / Math.max(0.42, airTime);
        // 翻面成功率跟颠锅力度挂钩：轻颠更稳、重颠更容易翻面但也更容易把煎好的面翻回去
        const flipOk = p < 0.7 ? 0.88 : p > 1.1 ? 0.55 : 0.7;
        const flipBack = p < 0.7 ? 0.08 : p > 1.1 ? 0.34 : 0.18;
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
      }
      if (stuckCount > 0) {
        this.callbacks.onStickyHint('鱼皮还粘锅，先煎两秒定型再翻！');
      }
      return true;
    }

    // 第三关：还没震散的饭团整团起飞；已散开的米粒各自飞散
    for (const c of this.clumps) {
      if (c.dropped || c.bond <= 0) continue;
      c.vz = 5.0 + p * 3.8 + (Math.random() - 0.5) * 1.2;
      const spillPush = p > 1.2 ? -0.58 : 0.42;
      c.vx += -c.cx * spillPush + dirX * (1.8 + p * 1.7) + (Math.random() - 0.5) * 0.8;
      c.vy += -c.cy * spillPush + (p > 1.2 ? 2.3 : 0.2) + (Math.random() - 0.5) * 0.8;
      c.airborne = true;
    }

    for (const item of this.items) {
      if (item.dropped) continue;
      if (item.clump && item.clump.bond > 0) continue;
      const vz = (5.0 + p * 3.8) * 1.15 + (Math.random() - 0.5) * 1.9;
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

  /** 第二关：每块鱼独立的底面熟度、焦色与脱锅 */
  _updateFishSear(item, step) {
    const resting = !item.airborne;
    const rawSideDown = !this._isFlippedUp(item);
    if (resting && rawSideDown) {
      item.sear = Math.min(1.3, item.sear + step / LEVEL_META[1].burnSeconds);
    }
    item.char = THREE.MathUtils.clamp(
      (item.sear - FISH_CHAR_START) / (1 - FISH_CHAR_START),
      0,
      1
    );
    if (!item.detached && item.sear >= FISH_UNSTICK_COOK) {
      item.detached = true;
      if (!this.fishDetachedNotified) {
        this.fishDetachedNotified = true;
        this.callbacks.onIngredientDetached(
          '鱼皮煎定型脱锅啦！现在可以颠锅翻面！',
          this.getHUDState()
        );
      }
    }
    // 焦色按块独立：已翻面的鱼块不再跟着变黑；达到「煎糊」阈值（0.6）时已经明显发黑
    const charT = Math.min(1, item.char * 1.35);
    for (let i = 0; i < item.scorchMats.length; i++) {
      item.scorchMats[i].color.copy(item.baseColors[i]).lerp(this._charColor, charT);
    }
  }

  /** 第三关：单粒熟度（贴锅才涨）与焦糊（连续贴锅太久） */
  _updateRiceCook(item, step, resting) {
    if (resting) {
      item.done = Math.min(1, item.done + step / LEVEL_META[2].riceCookSeconds);
      item.restTime += step;
      if (item.restTime > LEVEL_META[2].burnSeconds) {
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
        if (c.airborne && impact > 1.3) {
          this.callbacks.onSparkBurst(c.cx, c.cy, c.cz, Math.min(1, impact / 9));
          if (nowMs - this.lastLandSoundAt > 90) {
            this.lastLandSoundAt = nowMs;
            this.callbacks.onFoodLand(2);
          }
          this._shatterClump(c, impact);
        }
        c.vz = impact > 2.2 ? impact * 0.15 : 0;
        c.vx *= 0.86;
        c.vy *= 0.86;
        if (r > 0.14) {
          const slopePull = (r / PAN_INNER_R) * 1.15 * step;
          c.vx -= (c.cx / r) * slopePull;
          c.vy -= (c.cy / r) * slopePull;
        }
        if (impact < 2.2) c.airborne = false;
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
    c.bond -= impact / 16;
    if (c.bond > 0) return;
    c.bond = 0;
    for (const m of c.members) {
      if (m.dropped) continue;
      const d = Math.hypot(m.ox, m.oy) || 1;
      const k = 0.5 + Math.random() * 1.0;
      m.pos.set(c.cx + m.ox, c.cy + m.oy, c.cz + m.oz);
      m.vel.set(
        c.vx + (m.ox / d) * k * 1.4 + (Math.random() - 0.5) * 0.9,
        c.vy + (m.oy / d) * k * 1.4 + (Math.random() - 0.5) * 0.9,
        1.0 + Math.random() * 1.8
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

    if (this.levelIndex === 2) {
      this._updateClumps(step, nowMs);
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
          if (sparkBursts < 5) {
            sparkBursts += 1;
            this.callbacks.onSparkBurst(
              item.pos.x,
              item.pos.y,
              item.pos.z,
              Math.min(1, impact / 9)
            );
          }
          if (item.kind === 'egg' && r > PAN_INNER_R - 0.55 && impact > 9.0 && !item.yolkBroken && !item.torn) {
            item.yolkBroken = true;
            item.yolkMesh.scale.set(1.6, 1.4, 0.2);
            item.spillMesh.visible = true;
            item.spillMesh.scale.set(0.95, 0.85, 1);
            this._fail(
              `蛋黄磕破啦（熟度 ${Math.round(item.cook * 100)}%）· 颠太高容易磕破，轻一点颠`,
              { cook: item.cook }
            );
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

      if (item.kind === 'fish') {
        this._updateFishSear(item, step);
      } else if (this.levelIndex === 2) {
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

    this.debugAirborne = airborneCount;
    this.debugActive = activeCount;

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
          this._fail('煎糊啦！熟度 100% 都没翻面 · 红屏报警前就要翻', { cook: egg.cook });
          return;
        }
      } else if (this.levelIndex === 1) {
        // 第二关：火候 = 仍在煎的鱼块里底面熟度的最大值（已翻面的块不再升温）
        let maxSear = 0;
        let golden = 0;
        let charred = 0;
        for (const it of this.items) {
          if (it.dropped) continue;
          if (this._isFlippedUp(it)) golden += 1;
          else maxSear = Math.max(maxSear, it.sear);
          if (it.char >= FISH_CHAR_COUNT_AT) charred += 1;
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
          Math.max(this.riceCharRatio / RICE_CHAR_FAIL_RATIO, maxRest / LEVEL_META[2].burnSeconds)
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
        this._fail('荷包蛋飞出锅外啦 · 脱锅后别长时间大幅倾斜');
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
        this._fail(`鱼块掉出 ${droppedCount} 块啦（最多掉 2 块）· 颠轻一点、别甩太歪`, {
          dropped: droppedCount,
        });
        return;
      }
      if (this.fishCharred >= FISH_CHAR_FAIL) {
        this._fail(
          `鱼块煎糊 ${this.fishCharred} 块啦 · 已翻面的块不会再糊，红屏报警前翻`,
          { charred: this.fishCharred }
        );
        return;
      }
      const goldenCount = this.fishGolden;
      if (goldenCount > this.prevGoldenFishCount && airborneCount === 0) {
        const gained = (goldenCount - this.prevGoldenFishCount) * 15;
        this.score += gained;
        this.prevGoldenFishCount = goldenCount;
        this.callbacks.onScoreBonus(gained, this.getHUDState());
      }
      this.callbacks.onProgressUpdate(this.getHUDState());
      if (this.levelTosses > 0 && airborneCount === 0 && goldenCount >= FISH_GOLDEN_CLEAR) {
        this.score += 60;
        this._clear(`焦香出锅！${goldenCount} 块鱼段翻匀 +60`);
      }
    } else {
      const total = this.items.length;
      const maxDrop = Math.floor(total * 0.18);
      if (droppedCount > maxDrop) {
        this._fail(`蛋炒饭洒出 ${droppedCount} 粒啦（最多洒 ${maxDrop} 粒）· 颠锅别太猛`, {
          dropped: droppedCount,
          maxDrop,
        });
        return;
      }
      if (this.riceCharRatio > RICE_CHAR_FAIL_RATIO) {
        this._fail(
          `蛋炒饭炒糊啦（焦糊率 ${Math.round(
            this.riceCharRatio * 100
          )}%）· 停手别超过 ${LEVEL_META[2].burnSeconds} 秒`,
          { charRatio: this.riceCharRatio }
        );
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
        this._clear('粒粒金黄出锅气！三关全通 +60');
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

  _fail(message, stats = null) {
    this.state = 'failed';
    this.callbacks.onLevelFail(this.levelIndex, message, this.getHUDState(), stats);
  }

  /**
   * 当前正在焦糊的食材位置（供焦烟从食材上升起）。
   * 目前只在第二关（鱼块按块焦色）启用，第三关玩法本轮不动。
   */
  getCharSources() {
    const out = [];
    if (this.levelIndex !== 1) return out;
    for (const it of this.items) {
      if (it.dropped || !it.char || it.char <= 0.02) continue;
      out.push({ x: it.pos.x, y: it.pos.y, z: it.pos.z, char: it.char });
    }
    return out;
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
      return {
        bigNumber: '02',
        subStatus: `香煎鱼块 · 做好 ${this.fishGolden}/${this.items.length} 需≥${FISH_GOLDEN_CLEAR} · 焦糊 ${this.fishCharred}/${FISH_CHAR_FAIL}`,
        score: this.score,
        heatRatio: this.heatRatio,
      };
    }
    return {
      bigNumber: '03',
      subStatus: `蛋炒饭 · 熟度 ${Math.round(this.riceDoneness * 100)}% · 焦糊 ${Math.round(
        this.riceCharRatio * 100
      )}%`,
      score: this.score,
      heatRatio: this.heatRatio,
    };
  }
}
