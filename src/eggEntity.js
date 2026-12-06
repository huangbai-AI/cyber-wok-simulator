import * as THREE from 'three';
import { createEggFluid, EGG_SEGS } from './eggFluid.js';

/**
 * 升级版 3D 荷包蛋实体（更真实的粘稠液体流动 -> 渐进定型凝固 -> 黄金脆边 -> 焦糊 / 早翻扯碎）：
 * 1. 生蛋液阶段（uFluidity > 0）：蛋清轮廓由 CPU 融球场流体实时解算（见 eggFluid.js），
 *    倾斜手机时蛋清会真正顺着重力方向“向下流淌摊长”，淌出自由液舌，表面带水润光泽波纹，
 *    蛋黄在蛋清池内果冻般缓缓滑动与颤动；
 * 2. 凝固阶段：蛋清从受热外圈和锅底斑块处率先泛白起泡，逐步“冻住”刚才流淌出的真实形状，
 *    不再回弹成死板椭圆；
 * 3. 脱锅瞬间（cook >= 0.45）：整块荷包蛋变成完整固体，倾斜手机“呲溜”丝滑滑行；
 * 4. 早翻惩罚（cook < 0.43）：未凝固的蛋清直接扯裂破洞、蛋黄流淌破开。
 */
function buildSoftEggWhiteGeometry(seed = 0) {
  const rings = 24;
  const segs = EGG_SEGS;
  const positions = [];
  const uvs = [];
  const sides = [];
  const radials = [];
  const segIds = [];
  const indices = [];

  const phase1 = seed * 2.13 + 0.4;
  const phase2 = seed * 3.71 + 1.2;

  function organicRadius(angle) {
    const rx = 1.04 + Math.sin(angle * 3 + phase1) * 0.085 + Math.cos(angle * 5 + phase2) * 0.04;
    const ry = 0.88 + Math.cos(angle * 2 - phase1 * 0.5) * 0.085 + Math.sin(angle * 4 + phase2) * 0.035;
    return { x: Math.cos(angle) * rx, y: Math.sin(angle) * ry };
  }

  function buildHalf(sideSign) {
    const baseOffset = positions.length / 3;
    positions.push(0, 0, sideSign * 0.07);
    uvs.push(0.5, 0.5);
    sides.push(sideSign);
    radials.push(0);
    segIds.push(0);

    for (let r = 1; r <= rings; r++) {
      const t = r / rings;
      const thickness = Math.sqrt(Math.max(0.0, 1.0 - Math.pow(t, 2.25))) * 0.07;
      const lipLift = sideSign > 0 ? Math.pow(t, 5.5) * 0.015 : 0;
      const z = sideSign * thickness + lipLift;

      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const p = organicRadius(a);
        positions.push(p.x * t, p.y * t, z);
        uvs.push(0.5 + p.x * t * 0.42, 0.5 + p.y * t * 0.48);
        sides.push(sideSign);
        radials.push(t);
        segIds.push(s);
      }
    }

    for (let s = 0; s < segs; s++) {
      const next = (s + 1) % segs;
      if (sideSign > 0) {
        indices.push(baseOffset, baseOffset + 1 + s, baseOffset + 1 + next);
      } else {
        indices.push(baseOffset, baseOffset + 1 + next, baseOffset + 1 + s);
      }
    }

    for (let r = 1; r < rings; r++) {
      const innerStart = baseOffset + 1 + (r - 1) * segs;
      const outerStart = baseOffset + 1 + r * segs;
      for (let s = 0; s < segs; s++) {
        const next = (s + 1) % segs;
        const i0 = innerStart + s;
        const i1 = innerStart + next;
        const o0 = outerStart + s;
        const o1 = outerStart + next;
        if (sideSign > 0) {
          indices.push(i0, o0, o1, i0, o1, i1);
        } else {
          indices.push(i0, o1, o0, i0, i1, o1);
        }
      }
    }
  }

  buildHalf(1);
  buildHalf(-1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aSide', new THREE.Float32BufferAttribute(sides, 1));
  geo.setAttribute('aRadial', new THREE.Float32BufferAttribute(radials, 1));
  geo.setAttribute('aSeg', new THREE.Float32BufferAttribute(segIds, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const EGG_VERTEX_SHADER = /* glsl */ `
  attribute float aSide;
  attribute float aRadial;
  attribute float aSeg;

  uniform float uTime;
  uniform float uCook;
  uniform float uSpread;
  uniform float uFluidity;
  uniform float uTear;
  uniform vec2 uTilt;
  uniform float uSeed;
  uniform float uRadius[${EGG_SEGS}];

  varying vec2 vLocal;
  varying float vSide;
  varying float vRadial;
  varying vec3 vNormalW;
  varying vec3 vViewPos;
  varying float vLiquidWave;
  varying float vThin;

  void main() {
    vec3 pos = position;
    vSide = aSide;
    vRadial = aRadial;

    // 1. 轮廓来自 CPU 融球场流体（uRadius[52]：每个角度的真实蛋清边缘半径）
    float segAngle = aSeg * (6.28318530718 / ${EGG_SEGS}.0);
    vec2 dir = vec2(cos(segAngle), sin(segAngle));
    float fluidR = uRadius[int(aSeg + 0.5)];
    // 刚下锅时粘稠蛋液由 0.62 摊开到 1.0，且带轻微不均匀流瓣
    float lobeNoise = sin(segAngle * 3.0 + uSeed) * 0.06 + cos(segAngle * 5.0 - uSeed * 1.4) * 0.035;
    float rr = fluidR * (uSpread + lobeNoise * (1.0 - uSpread) * 2.0);
    pos.xy = dir * rr * aRadial;

    // 2. 液舌越长越薄（体积守恒）：上坡一侧厚、下坡液舌薄而透
    float thin = clamp(0.95 / max(rr, 0.3), 0.42, 1.0);
    vThin = thin;
    pos.z *= mix(1.0, thin, 0.75);

    // 2.5 蛋清外缘略厚的一圈（真实煎蛋蛋白边缘会鼓一圈，煎熟后更明显）
    float rimBump = exp(-pow((aRadial - 0.9) / 0.075, 2.0)) * 0.017 * (1.0 - uFluidity * 0.55);
    pos.z += max(aSide, 0.0) * rimBump;

    // 3. 瞬时粘稠果冻晃动与表面液态涟漪（仅在未凝固时生效）
    float ripple = sin(uTime * 6.2 + segAngle * 3.0 + uSeed) * 0.026
                 + cos(uTime * 4.3 - aRadial * 7.0 + uSeed * 1.6) * 0.018;
    pos.xy += pos.xy * ripple * uFluidity * aRadial;

    float shearWeight = uFluidity * (0.24 + 0.76 * aRadial);
    pos.x += uTilt.x * 0.14 * shearWeight;
    pos.y -= uTilt.y * 0.14 * shearWeight;

    // 液面高低微起伏，供片元着色器增强水光波动感
    float waveZ = sin(uTime * 7.5 + pos.x * 5.2 - pos.y * 4.8 + uSeed) * 0.009 * uFluidity * (1.0 - aRadial * 0.4);
    pos.z += aSide * waveZ;
    vLiquidWave = waveZ * 40.0;

    // 4. 翻早扯碎效果
    if (uTear > 0.001) {
      float lobe = sin(segAngle * 3.0 + uSeed * 2.3);
      float rip = smoothstep(-0.1, 0.75, lobe);
      pos.xy *= 1.0 + uTear * (0.24 + 0.44 * rip) * aRadial;
      pos.z *= mix(1.0, 0.36, uTear);
      pos.z += sin(segAngle * 7.0 + uSeed) * 0.032 * uTear * aRadial;
    }

    // 5. 热油煎制边缘微冒泡起伏
    float cookBubble = smoothstep(0.16, 0.65, uCook) * (1.0 - smoothstep(0.85, 1.0, uCook));
    pos.z += aSide * sin(uTime * 11.5 + pos.x * 9.5 + pos.y * 8.5 + uSeed) * 0.0065 * cookBubble * aRadial;

    vLocal = pos.xy;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalW = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const EGG_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uCook;
  uniform float uFluidity;
  uniform float uTear;
  uniform float uSeed;

  varying vec2 vLocal;
  varying float vSide;
  varying float vRadial;
  varying vec3 vNormalW;
  varying vec3 vViewPos;
  varying float vLiquidWave;
  varying float vThin;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.04 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 np = vLocal * 2.9 + vec2(uSeed * 3.1, uSeed * 1.9);
    float n = fbm(np);
    float fineN = noise(vLocal * 14.0 + vec2(uSeed * 4.0, uTime * 0.45));

    // 早翻撕裂破洞
    if (uTear > 0.08) {
      float tearMask = fbm(vLocal * 4.2 + vec2(uSeed * 5.0, 2.3));
      if (tearMask < uTear * 0.48 && vRadial > 0.24) {
        discard;
      }
    }

    // 未凝固时对法线叠加液体波动扰动，做出水润流动高光
    vec3 N = normalize(vNormalW + vec3(vLiquidWave * 0.14 * uFluidity, -vLiquidWave * 0.11 * uFluidity, 0.0));
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(vViewPos);
    vec3 L = normalize(vec3(-0.32, 0.42, 0.85));
    vec3 H = normalize(L + V);

    float ndl = max(dot(N, L), 0.0);
    float diff = 0.52 + 0.48 * ndl;

    // 真实蛋白凝固波前：先从外薄边 + 紧贴热锅底的斑块泛出乳白，再逐步向蛋黄周边的厚蛋清合拢
    float thinRim = smoothstep(0.55, 0.98, vRadial) * 0.44;
    float bottomPatches = n * 0.52;
    float solidifyFront = clamp((uCook * 1.68) - (1.0 - (thinRim + bottomPatches)) * 0.78, 0.0, 1.0);
    float solid = smoothstep(0.08, 0.58, solidifyFront);
    solid = max(solid, smoothstep(0.38, 0.50, uCook));

    // 生蛋液内圈带一圈更通透的厚蛋白凝胶光泽，外圈偏薄微透
    vec3 rawThin = vec3(0.82, 0.86, 0.82);
    vec3 rawThick = vec3(0.92, 0.94, 0.90);
    vec3 rawColor = mix(rawThick, rawThin, smoothstep(0.32, 0.88, vRadial));
    vec3 whiteColor = vec3(0.99, 0.985, 0.955);
    vec3 baseCol = mix(rawColor, whiteColor, solid);

    // 凝固交界线上的细微半透乳白油泡
    float bubblePhase = smoothstep(0.12, 0.34, uCook) * (1.0 - smoothstep(0.76, 0.96, uCook));
    float bubbleCell = smoothstep(0.74, 0.91, noise(vLocal * 19.0 + vec2(0.0, sin(uTime * 2.8) * 0.25)));
    float bubbleRing = smoothstep(0.38, 0.94, vRadial) * bubbleCell * bubblePhase;
    baseCol = mix(baseCol, vec3(1.0, 0.995, 0.94), bubbleRing * 0.65);

    // 黄金脆边（0.42 开始起金边，0.72 焦香蕾丝脆边最诱人）
    float goldAmt = smoothstep(0.42, 0.74, uCook);
    float rimMask = smoothstep(0.65 - goldAmt * 0.14, 0.96, vRadial + (n - 0.5) * 0.26);
    vec3 goldenColor = vec3(0.86, 0.52, 0.16);
    baseCol = mix(baseCol, goldenColor, rimMask * goldAmt * 0.92);

    // 翻面后的底面：焦香虎皮煎面
    if (vSide < 0.0) {
      float searSpot = smoothstep(0.35, 0.78, n * 0.75 + vRadial * 0.35);
      float bottomGold = smoothstep(0.34, 0.72, uCook);
      vec3 searCol = mix(vec3(0.97, 0.94, 0.86), vec3(0.83, 0.49, 0.15), searSpot * bottomGold);
      baseCol = mix(baseCol, searCol, 0.92);
    }

    // 过熟焦黑（从焦脆外边发黑向内蔓延，保留中心蛋白辨识度直到彻底糊锅）
    float burnAmt = smoothstep(0.76, 1.0, uCook);
    float burnSpread = smoothstep(0.96 - burnAmt * 0.46, 1.06 - burnAmt * 0.28, vRadial + (n - 0.45) * 0.28);
    vec3 charBrown = vec3(0.28, 0.12, 0.04);
    vec3 charBlack = vec3(0.09, 0.04, 0.02);
    vec3 burnCol = mix(charBrown, charBlack, smoothstep(0.86, 1.0, uCook));
    baseCol = mix(baseCol, burnCol, clamp(burnSpread * burnAmt * 1.12, 0.0, 0.95));
    baseCol = mix(baseCol, vec3(0.72, 0.56, 0.38), burnAmt * 0.22);

    // 水润湿亮高光（生蛋液像流动玻璃胶，熟后变成柔润奶白）
    float specPower = mix(76.0, 20.0, solid);
    float specStrength = mix(0.95, 0.18, solid) * (1.0 - burnAmt * 0.75);
    float spec = pow(max(dot(N, H), 0.0), specPower) * specStrength;
    // 生蛋液整片湿亮：再叠一层很宽的水光，避免只有一个小高光点
    float wetSheen = pow(max(dot(N, H), 0.0), 9.0) * 0.2 * (1.0 - solid);
    spec += wetSheen;

    // 生蛋液边缘一圈微弱折射亮边（菲涅尔湿感）
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0) * (1.0 - solid) * 0.32;

    baseCol *= 0.97 + 0.03 * fineN;
    float rimShade = 1.0 - smoothstep(0.78, 1.0, vRadial) * 0.12;
    vec3 finalRgb = baseCol * diff * rimShade + vec3(1.0, 0.99, 0.95) * (spec + fresnel);

    // 透明度：生蛋清外圈更清透（0.46），中心厚蛋白（0.74），凝固后彻底不透明（0.99）
    // （太透会在深色锅底上读成一片"影子"，所以比纯清透的生蛋白更乳浊一些）
    float rawAlpha = mix(0.74, 0.46, smoothstep(0.2, 0.92, vRadial));
    // 被拉长的液舌更薄更透
    rawAlpha *= mix(0.7, 1.0, smoothstep(0.42, 0.95, vThin));
    float alpha = mix(rawAlpha, 0.99, solid);
    alpha *= 1.0 - smoothstep(0.96, 1.0, vRadial) * 0.26;

    gl_FragColor = vec4(finalRgb, alpha);
  }
`;

export function createCookingEgg({ scale = 1.0, seed = 0 } = {}) {
  const group = new THREE.Group();

  const whiteGeo = buildSoftEggWhiteGeometry(seed);
  const fluid = createEggFluid({ seed });
  const uniforms = {
    uTime: { value: 0 },
    uCook: { value: 0 },
    uSpread: { value: 0.84 },
    uFluidity: { value: 1.0 },
    uTear: { value: 0.0 },
    uTilt: { value: new THREE.Vector2(0, 0) },
    uSeed: { value: seed * 1.37 + 0.5 },
    uRadius: { value: fluid.radii },
  };

  const whiteMat = new THREE.ShaderMaterial({
    vertexShader: EGG_VERTEX_SHADER,
    fragmentShader: EGG_FRAGMENT_SHADER,
    uniforms,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
  });

  const whiteMesh = new THREE.Mesh(whiteGeo, whiteMat);
  whiteMesh.castShadow = true;
  whiteMesh.receiveShadow = true;
  group.add(whiteMesh);

  // 饱满水润蛋黄（只做 +Z 上半球穹顶，翻面绝不穿透）
  const yolkGeo = new THREE.SphereGeometry(0.4, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.52);
  yolkGeo.rotateX(Math.PI / 2);
  const yolkBaseColor = new THREE.Color(0xffa400);
  const yolkMat = new THREE.MeshStandardMaterial({
    color: yolkBaseColor.clone(),
    emissive: 0x472100,
    emissiveIntensity: 0.18,
    roughness: 0.11,
    metalness: 0.02,
  });
  const yolkMesh = new THREE.Mesh(yolkGeo, yolkMat);
  yolkMesh.position.set(0.05, 0.02, 0.055);
  yolkMesh.scale.set(1.0, 0.96, 0.62);
  yolkMesh.castShadow = true;
  group.add(yolkMesh);

  // 蛋黄破损后的流淌黄液
  const spillGeo = new THREE.CircleGeometry(0.68, 28);
  const spillMat = new THREE.MeshStandardMaterial({
    color: 0xffb314,
    roughness: 0.16,
    metalness: 0.02,
    transparent: true,
    opacity: 0.92,
  });
  const spillMesh = new THREE.Mesh(spillGeo, spillMat);
  spillMesh.position.set(0.08, 0.0, 0.068);
  spillMesh.scale.set(0.01, 0.01, 1);
  spillMesh.visible = false;
  group.add(spillMesh);

  group.scale.setScalar(scale);

  /**
   * 推进生蛋液流体（凝固后自动冻结形状）。
   * @param {number} wallCx 锅心在蛋局部坐标中的 X
   * @param {number} wallCy 锅心在蛋局部坐标中的 Y
   * @param {number} wallR 蛋液不得越过的半径（锅内壁）
   */
  function stepFluid(dt, tiltX, tiltY, fluidity, wallCx = 0, wallCy = 0, wallR = 1.94) {
    fluid.step(
      dt,
      tiltX,
      tiltY,
      fluidity,
      wallCx / scale,
      wallCy / scale,
      wallR / scale,
      yolkMesh.position.x,
      yolkMesh.position.y
    );
  }

  return {
    group,
    whiteMesh,
    yolkMesh,
    yolkMat,
    yolkBaseColor,
    spillMesh,
    uniforms,
    fluid,
    stepFluid,
    settleFluid: () => fluid.settle(),
    scale,
    radius: 1.12 * scale,
    halfH: 0.095 * scale,
  };
}
