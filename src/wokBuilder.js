import * as THREE from 'three';
import {
  createCastIronTextures,
  createMapleWoodTexture,
  createThumbDimpleTexture,
} from './textures.js';

export const PAN_CENTER_Y = 0.45;
export const PAN_INNER_R = 2.04;
export const PAN_OUTER_R = 2.28;
export const PAN_DEPTH = 0.58;

/**
 * 严格 90° 正俯视的清爽 3D 玩具风铁锅 + 黄铜铆钉套箍 + 竖向浅枫木长手柄与拇指凹窝
 */
export function buildWokRig() {
  const wokGroup = new THREE.Group();
  wokGroup.position.set(0, PAN_CENTER_Y, 0);

  const { map: ironMap, bumpMap: ironBump } = createCastIronTextures();
  const ironMat = new THREE.MeshStandardMaterial({
    map: ironMap,
    bumpMap: ironBump,
    bumpScale: 0.014,
    roughness: 0.64,
    metalness: 0.18,
  });

  // 1. 铁锅碗体（LatheGeometry 绕 Y 轴旋转后整体旋转 +90° 使锅口正对 +Z 镜头）
  const profile = [
    new THREE.Vector2(0.0, -PAN_DEPTH),
    new THREE.Vector2(1.05, -PAN_DEPTH + 0.02),
    new THREE.Vector2(1.62, -PAN_DEPTH + 0.14),
    new THREE.Vector2(PAN_INNER_R, -0.05),
    new THREE.Vector2(PAN_INNER_R + 0.06, 0.05),
    new THREE.Vector2(PAN_OUTER_R - 0.06, 0.055),
    new THREE.Vector2(PAN_OUTER_R, -0.02),
    new THREE.Vector2(PAN_OUTER_R - 0.12, -0.22),
    new THREE.Vector2(1.72, -PAN_DEPTH - 0.02),
    new THREE.Vector2(1.12, -PAN_DEPTH - 0.07),
    new THREE.Vector2(0.0, -PAN_DEPTH - 0.08),
  ];
  const panGeo = new THREE.LatheGeometry(profile, 72);
  panGeo.rotateX(Math.PI / 2);
  const panMesh = new THREE.Mesh(panGeo, ironMat);
  panMesh.castShadow = true;
  panMesh.receiveShadow = true;
  wokGroup.add(panMesh);

  // 锅底微亮内环（让正俯视的立体碗深感更像定稿）
  const rimHighlightGeo = new THREE.TorusGeometry(PAN_INNER_R + 0.11, 0.075, 20, 72);
  const rimHighlightMat = new THREE.MeshStandardMaterial({
    color: 0x4b4643,
    roughness: 0.5,
    metalness: 0.22,
  });
  const rimMesh = new THREE.Mesh(rimHighlightGeo, rimHighlightMat);
  rimMesh.position.z = 0.015;
  rimMesh.receiveShadow = true;
  rimMesh.castShadow = true;
  wokGroup.add(rimMesh);

  // 2. 6 点钟方向黄铜铆钉套箍（牢牢铆在锅沿，绝不断开）
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xe6be5c,
    roughness: 0.28,
    metalness: 0.72,
  });

  // 铁锅延伸连接舌（插入黄铜箍）
  const neckGeo = new THREE.CylinderGeometry(0.32, 0.38, 0.42, 28);
  const neckMesh = new THREE.Mesh(neckGeo, ironMat);
  neckMesh.position.set(0, -PAN_OUTER_R + 0.06, -0.08);
  neckMesh.castShadow = true;
  wokGroup.add(neckMesh);

  // 圆润厚实黄铜套箍
  const collarGroup = new THREE.Group();
  collarGroup.position.set(0, -PAN_OUTER_R - 0.16, -0.05);

  const collarGeo = new THREE.CylinderGeometry(0.47, 0.44, 0.48, 36);
  const collarMesh = new THREE.Mesh(collarGeo, brassMat);
  collarMesh.castShadow = true;
  collarMesh.receiveShadow = true;
  collarGroup.add(collarMesh);

  // 上下圆润滚边
  const lipGeo = new THREE.TorusGeometry(0.46, 0.055, 16, 40);
  lipGeo.rotateX(Math.PI / 2);
  const topLip = new THREE.Mesh(lipGeo, brassMat);
  topLip.position.y = 0.22;
  const botLip = new THREE.Mesh(lipGeo, brassMat);
  botLip.position.y = -0.22;
  botLip.scale.setScalar(0.95);
  collarGroup.add(topLip, botLip);

  // 两颗对称圆头黄铜铆钉（正面朝向镜头）
  const rivetGeo = new THREE.SphereGeometry(0.115, 20, 16);
  const leftRivet = new THREE.Mesh(rivetGeo, brassMat);
  leftRivet.position.set(-0.26, 0.02, 0.43);
  leftRivet.scale.set(1, 1, 0.65);
  const rightRivet = new THREE.Mesh(rivetGeo, brassMat);
  rightRivet.position.set(0.26, 0.02, 0.43);
  rightRivet.scale.set(1, 1, 0.65);
  collarGroup.add(leftRivet, rightRivet);

  wokGroup.add(collarGroup);

  // 3. 下半屏竖直居中的浅枫木圆柱长锅柄（微锥形直通屏幕最底边）
  const woodTex = createMapleWoodTexture();
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.56,
    metalness: 0.02,
  });

  const handleLen = 4.9;
  const handleGeo = new THREE.CylinderGeometry(0.42, 0.55, handleLen, 40);
  const handleMesh = new THREE.Mesh(handleGeo, woodMat);
  handleMesh.position.set(0, -PAN_OUTER_R - 0.34 - handleLen / 2, -0.05);
  handleMesh.castShadow = true;
  handleMesh.receiveShadow = true;
  wokGroup.add(handleMesh);

  // 4. 木柄中部光滑内凹圆形大拇指按压凹窝（贴合圆柱面，真实凹陷光影）
  const dimpleGroup = new THREE.Group();
  dimpleGroup.position.set(0, -PAN_OUTER_R - 1.72, 0.435);

  const dimpleTex = createThumbDimpleTexture();
  const dimplePlaneGeo = new THREE.CircleGeometry(0.30, 40);
  const dimplePlaneMat = new THREE.MeshBasicMaterial({
    map: dimpleTex,
    transparent: true,
    depthWrite: false,
  });
  const dimpleDisc = new THREE.Mesh(dimplePlaneGeo, dimplePlaneMat);
  dimpleDisc.scale.set(1, 1.12, 1);
  dimpleGroup.add(dimpleDisc);

  // 按住时柔和亮圈反馈
  const gripRingGeo = new THREE.RingGeometry(0.25, 0.30, 36);
  const gripRingMat = new THREE.MeshBasicMaterial({
    color: 0xfff5d6,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  });
  const gripRing = new THREE.Mesh(gripRingGeo, gripRingMat);
  gripRing.position.z = 0.01;
  gripRing.scale.set(1, 1.12, 1);
  dimpleGroup.add(gripRing);

  wokGroup.add(dimpleGroup);

  return {
    wokGroup,
    setGripped(isGripped) {
      gripRingMat.opacity = isGripped ? 0.55 : 0;
      dimpleGroup.scale.setScalar(isGripped ? 0.94 : 1.0);
    },
  };
}

/** 根据锅内半径计算当前点的锅底 Z 高度（平滑凹面，让食物自然向锅心聚拢） */
export function getPanFloorZ(r) {
  const clamped = Math.min(r, PAN_INNER_R);
  const t = clamped / PAN_INNER_R;
  return -PAN_DEPTH + 0.05 + (t * t) * (PAN_DEPTH - 0.14);
}
