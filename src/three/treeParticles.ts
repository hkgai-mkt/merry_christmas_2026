import * as THREE from 'three';
import {
  STARDUST_COUNT,
  TREE_BASE_Y,
  TREE_HEIGHT,
  TREE_PARTICLE_COUNT,
} from '../constants/milestones';
import { getTreeRadiusAtRatio } from '../utils/treeMath';

export interface TreeParticlesHandle {
  points: THREE.Points;
  uniforms: {
    uTime: { value: number };
    uProgress: { value: number };
    uPixelRatio: { value: number };
  };
  dispose: () => void;
}

export function buildTreeParticles(
  rng: () => number,
  pixelRatio: number
): TreeParticlesHandle {
  const assembledArr = new Float32Array(TREE_PARTICLE_COUNT * 3);
  const scatteredArr = new Float32Array(TREE_PARTICLE_COUNT * 3);
  const colorArr = new Float32Array(TREE_PARTICLE_COUNT * 3);
  const sizeArr = new Float32Array(TREE_PARTICLE_COUNT);
  const phaseArr = new Float32Array(TREE_PARTICLE_COUNT);

  const paletteGreen = [
    new THREE.Color('#0c5439'),
    new THREE.Color('#136f4b'),
    new THREE.Color('#1f8d5d'),
    new THREE.Color('#093c28'),
  ];
  const paletteGold = [
    new THREE.Color('#d4af37'),
    new THREE.Color('#f2c94c'),
    new THREE.Color('#e3b84b'),
    new THREE.Color('#ffe088'),
  ];
  const paletteWarm = [new THREE.Color('#fff1c1'), new THREE.Color('#ffd373')];

  for (let i = 0; i < TREE_PARTICLE_COUNT; i++) {
    const i3 = i * 3;
    const heightRatio = Math.pow(rng(), 1.28);
    const baseR = getTreeRadiusAtRatio(heightRatio);
    const shellWeight = 0.25 + 0.75 * Math.pow(rng(), 0.45);
    const theta = rng() * Math.PI * 2;
    const branchLobes = 7 + Math.floor((1 - heightRatio) * 5);
    const scallop = 1 + 0.08 * Math.sin(theta * branchLobes + heightRatio * 12);
    const r = baseR * shellWeight * scallop;
    const droopY = -0.18 * Math.pow(shellWeight, 1.8) * (1 - heightRatio * 0.65);

    assembledArr[i3] = Math.cos(theta) * r;
    assembledArr[i3 + 1] =
      TREE_BASE_Y + heightRatio * TREE_HEIGHT + droopY + (rng() - 0.5) * 0.11;
    assembledArr[i3 + 2] = Math.sin(theta) * r;

    const sPhi = Math.acos(2 * rng() - 1);
    const sTheta = rng() * Math.PI * 2;
    const sRadius = 3.8 + Math.pow(rng(), 0.75) * 6.8;
    scatteredArr[i3] = Math.sin(sPhi) * Math.cos(sTheta) * sRadius;
    scatteredArr[i3 + 1] = 0.5 + Math.cos(sPhi) * sRadius * 0.78;
    scatteredArr[i3 + 2] = Math.sin(sPhi) * Math.sin(sTheta) * sRadius;

    const cPick = rng();
    const isWarmHighlight = shellWeight > 0.88 && cPick > 0.55;
    const color = isWarmHighlight
      ? paletteWarm[Math.floor(rng() * paletteWarm.length)]
      : cPick < 0.62
      ? paletteGreen[Math.floor(rng() * paletteGreen.length)]
      : cPick < 0.9
      ? paletteGold[Math.floor(rng() * paletteGold.length)]
      : paletteWarm[Math.floor(rng() * paletteWarm.length)];

    sizeArr[i] = isWarmHighlight ? 2.6 + rng() * 3.1 : 2.2 + rng() * 3.0;
    colorArr[i3] = color.r;
    colorArr[i3 + 1] = color.g;
    colorArr[i3 + 2] = color.b;
    phaseArr[i] = rng() * Math.PI * 2;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(assembledArr, 3));
  geometry.setAttribute('aScattered', new THREE.BufferAttribute(scatteredArr, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colorArr, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizeArr, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phaseArr, 1));

  const uniforms = {
    uTime: { value: 0 },
    uProgress: { value: 0 },
    uPixelRatio: { value: pixelRatio },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aScattered;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform float uProgress;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float t = uProgress;
        float smoothT = t * t * (3.0 - 2.0 * t);
        vec3 mixedPos = mix(position, aScattered, smoothT);
        float swirl = sin(smoothT * 3.14159265) * 1.45;
        float angle = swirl * (0.4 + fract(aPhase));
        float ca = cos(angle);
        float sa = sin(angle);
        mixedPos.xz = mat2(ca, -sa, sa, ca) * mixedPos.xz;
        mixedPos.y += sin(uTime * 1.2 + aPhase) * (0.018 + 0.14 * smoothT);
        vec4 mvPosition = modelViewMatrix * vec4(mixedPos, 1.0);
        float twinkle = 0.65 + 0.35 * sin(uTime * (2.2 + fract(aPhase) * 2.0) + aPhase * 3.0);
        vColor = aColor * (0.85 + 0.55 * twinkle);
        vAlpha = 0.62 + 0.38 * twinkle;
        gl_PointSize = clamp(aSize * uPixelRatio * (18.0 / max(-mvPosition.z, 1.2)), 1.5, 18.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 cxy = 2.0 * gl_PointCoord - 1.0;
        float r = dot(cxy, cxy);
        if (r > 1.0) discard;
        float core = smoothstep(1.0, 0.08, r);
        float spark = smoothstep(0.35, 0.0, r) * 0.55;
        gl_FragColor = vec4(vColor * (0.88 + spark), vAlpha * core);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);

  return {
    points,
    uniforms,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}

export interface StardustHandle {
  points: THREE.Points;
  uniforms: {
    uTime: { value: number };
    uPixelRatio: { value: number };
  };
  dispose: () => void;
}

export function buildStardust(rng: () => number, pixelRatio: number): StardustHandle {
  const dustPos = new Float32Array(STARDUST_COUNT * 3);
  const dustPhase = new Float32Array(STARDUST_COUNT);

  for (let i = 0; i < STARDUST_COUNT; i++) {
    const r = 3.2 + rng() * 6.8;
    const theta = rng() * Math.PI * 2;
    dustPos[i * 3] = Math.cos(theta) * r;
    dustPos[i * 3 + 1] = -3.6 + rng() * 8.6;
    dustPos[i * 3 + 2] = Math.sin(theta) * r;
    dustPhase[i] = rng() * Math.PI * 2;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(dustPhase, 1));

  const uniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: pixelRatio },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aPhase;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        p.y += sin(uTime * 0.45 + aPhase) * 0.38;
        p.x += cos(uTime * 0.3 + aPhase * 1.4) * 0.22;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vAlpha = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * 1.6 + aPhase * 2.5), 2.0);
        gl_PointSize = clamp(2.6 * uPixelRatio * (18.0 / max(-mv.z, 1.2)), 1.5, 9.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        vec2 cxy = 2.0 * gl_PointCoord - 1.0;
        float r = dot(cxy, cxy);
        if (r > 1.0) discard;
        float soft = smoothstep(1.0, 0.0, r);
        gl_FragColor = vec4(1.35, 1.08, 0.52, vAlpha * soft * 0.85);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);

  return {
    points,
    uniforms,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}