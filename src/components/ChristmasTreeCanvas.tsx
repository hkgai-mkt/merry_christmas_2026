import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { CARD_HEIGHT, CARD_WIDTH, TREE_BASE_Y, TREE_TOP_Y } from '../constants/milestones';
import { createPolaroidManager } from '../three/polaroidManager';
import { VIGNETTE_TONEMAP_SHADER } from '../three/shaders';
import { createStudioEnvironment } from '../three/studioEnv';
import { buildStardust, buildTreeParticles } from '../three/treeParticles';
import { buildTreeProps } from '../three/treeProps';
import type { GestureCommand, PolaroidItem, TreeMode } from '../types/xmas';
import { createSeededRandom } from '../utils/treeMath';

interface ChristmasTreeCanvasProps {
  mode: TreeMode;
  polaroids: PolaroidItem[];
  showPolaroids: boolean;
  focusedId: string | null;
  onSelectPolaroid: (id: string | null) => void;
  resetTrigger: number;
  handOrbitRef: React.MutableRefObject<{ dTheta: number; dPhi: number }>;
  gestureCommand: GestureCommand | null;
}

export const ChristmasTreeCanvas: React.FC<ChristmasTreeCanvasProps> = ({
  mode,
  polaroids,
  showPolaroids,
  focusedId,
  onSelectPolaroid,
  resetTrigger,
  handOrbitRef,
  gestureCommand,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [contextLost, setContextLost] = useState(false);

  const modeRef = useRef<TreeMode>(mode);
  const polaroidsRef = useRef<PolaroidItem[]>(polaroids);
  const showPolaroidsRef = useRef<boolean>(showPolaroids);
  const focusedIdRef = useRef<string | null>(focusedId);
  const onSelectRef = useRef(onSelectPolaroid);

  const controlsRef = useRef<OrbitControls | null>(null);
  const syncPolaroidsRef = useRef<((items: PolaroidItem[]) => void) | null>(null);
  const resetCameraRef = useRef<(() => void) | null>(null);
  const handleGestureCommandRef = useRef<((type: GestureCommand['type']) => void) | null>(null);

  modeRef.current = mode;
  polaroidsRef.current = polaroids;
  showPolaroidsRef.current = showPolaroids;
  focusedIdRef.current = focusedId;
  onSelectRef.current = onSelectPolaroid;

  useEffect(() => {
    syncPolaroidsRef.current?.(polaroids);
  }, [polaroids]);

  useEffect(() => {
    if (controlsRef.current) controlsRef.current.enabled = !focusedId;
  }, [focusedId]);

  useEffect(() => {
    if (resetTrigger > 0) resetCameraRef.current?.();
  }, [resetTrigger]);

  useEffect(() => {
    if (gestureCommand && gestureCommand.seq > 0) {
      handleGestureCommandRef.current?.(gestureCommand.type);
    }
  }, [gestureCommand]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const rng = createSeededRandom(20261225);
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#03130d', 0.024);

    const initW = Math.max(container.clientWidth, 1);
    const initH = Math.max(container.clientHeight, 1);
    const initPr = Math.min(window.devicePixelRatio || 1, 2);
    const camera = new THREE.PerspectiveCamera(40, initW / initH, 0.1, 100);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(initPr);
    renderer.setSize(initW, initH);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const envMap = createStudioEnvironment(renderer);
    scene.environment = envMap;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    scene.add(new THREE.HemisphereLight('#fff2cc', '#072b1e', 0.9));
    const keyLight = new THREE.DirectionalLight('#ffdfa0', 1.65);
    keyLight.position.set(5.5, 8.5, 7.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#47b385', 0.85);
    rimLight.position.set(-7.5, 4.0, -6.5);
    scene.add(rimLight);

    const starLight = new THREE.PointLight('#ffd87a', 2.4, 10, 1.8);
    starLight.position.set(0, TREE_TOP_Y + 0.55, 0);
    scene.add(starLight);

    const baseFillLight = new THREE.PointLight('#d4af37', 1.0, 9, 2);
    baseFillLight.position.set(0, TREE_BASE_Y + 1.1, 3.8);
    scene.add(baseFillLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 4.6;
    controls.maxDistance = 26;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = Math.PI * 0.53;
    controls.target.set(0, 0.45, 0);
    controls.enabled = !focusedIdRef.current;
    controlsRef.current = controls;

    const onControlStart = () => {
      handOrbitRef.current.dTheta = 0;
      handOrbitRef.current.dPhi = 0;
    };
    controls.addEventListener('start', onControlStart);

    const placeCameraAtIdeal = (aspect: number) => {
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const tanHalfV = Math.tan(vFov / 2);
      const tanHalfH = tanHalfV * Math.max(aspect, 0.35);
      const dist = Math.max(4.45 / tanHalfV, 4.05 / tanHalfH) * 1.1;
      const elevation = 0.14;
      const azimuth = 0.25;
      controls.target.set(0, 0.45, 0);
      camera.position.set(
        Math.sin(azimuth) * Math.cos(elevation) * dist,
        0.45 + Math.sin(elevation) * dist,
        Math.cos(azimuth) * Math.cos(elevation) * dist
      );
      controls.update();
    };

    placeCameraAtIdeal(initW / initH);
    resetCameraRef.current = () => {
      handOrbitRef.current.dTheta = 0;
      handOrbitRef.current.dPhi = 0;
      placeCameraAtIdeal(Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1));
    };

    const treeRoot = new THREE.Group();
    scene.add(treeRoot);

    const treeParticles = buildTreeParticles(rng, initPr);
    treeRoot.add(treeParticles.points);

    const treeProps = buildTreeProps(rng);
    treeRoot.add(treeProps.group);

    const stardust = buildStardust(rng, initPr);
    scene.add(stardust.points);

    const polaroidsMgr = createPolaroidManager(
      scene,
      Math.min(renderer.capabilities.getMaxAnisotropy(), 4)
    );
    polaroidsMgr.sync(polaroidsRef.current);
    syncPolaroidsRef.current = polaroidsMgr.sync;

    const pickFrontMostPolaroidId = (): string | null => {
      const cards = polaroidsMgr.getCards();
      if (!showPolaroidsRef.current || cards.length === 0) return null;
      const camDir = new THREE.Vector3().subVectors(camera.position, controls.target).normalize();
      const cardDir = new THREE.Vector3();
      let bestId: string | null = null;
      let bestDot = -Infinity;
      for (const card of cards) {
        if (!card.group.visible) continue;
        cardDir.subVectors(card.group.position, controls.target).normalize();
        const dot = cardDir.dot(camDir);
        if (dot > bestDot) {
          bestDot = dot;
          bestId = card.id;
        }
      }
      return bestId ?? cards[0].id;
    };

    handleGestureCommandRef.current = (type) => {
      const cards = polaroidsMgr.getCards();
      if (!showPolaroidsRef.current || cards.length === 0) return;
      if (type === 'focus_front') {
        if (focusedIdRef.current) onSelectRef.current(null);
        else {
          const frontId = pickFrontMostPolaroidId();
          if (frontId) onSelectRef.current(frontId);
        }
      } else {
        const curIdx = focusedIdRef.current ? cards.findIndex((c) => c.id === focusedIdRef.current) : -1;
        if (curIdx >= 0) {
          const delta = type === 'next_polaroid' ? 1 : -1;
          onSelectRef.current(cards[(curIdx + delta + cards.length) % cards.length].id);
        } else {
          const frontId = pickFrontMostPolaroidId();
          if (frontId) onSelectRef.current(frontId);
        }
      }
    };

    const useHalfFloat = renderer.capabilities.isWebGL2;
    const composerRT = new THREE.WebGLRenderTarget(initW, initH, {
      type: useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: useHalfFloat ? 2 : 0,
    });
    const composer = new EffectComposer(renderer, composerRT);
    composer.setPixelRatio(initPr);
    composer.setSize(initW, initH);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.44, 0.55, 0.92);
    composer.addPass(bloomPass);
    composer.addPass(new ShaderPass(VIGNETTE_TONEMAP_SHADER));

    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();
    let hoveredId: string | null = null;
    let downX = 0;
    let downY = 0;

    const pickPolaroidId = (event: PointerEvent): string | null => {
      const pickables = polaroidsMgr.getPickables();
      if (!showPolaroidsRef.current || pickables.length === 0) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(pickables, false);
      for (const hit of hits) {
        const pid = hit.object.userData.polaroidId as string | undefined;
        if (pid) return pid;
      }
      return null;
    };

    const onPointerMove = (e: PointerEvent) => {
      const pid = pickPolaroidId(e);
      hoveredId = pid;
      renderer.domElement.style.cursor = pid ? 'pointer' : 'grab';
    };
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 7) return;
      const pid = pickPolaroidId(e);
      if (pid) onSelectRef.current(focusedIdRef.current === pid ? null : pid);
      else if (focusedIdRef.current) onSelectRef.current(null);
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    let lastAspect = initW / initH;
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(Math.round(entry.contentRect.width), 1);
      const h = Math.max(Math.round(entry.contentRect.height), 1);
      const newAspect = w / h;
      const pr = Math.min(window.devicePixelRatio || 1, 2);

      camera.aspect = newAspect;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(pr);
      renderer.setSize(w, h);
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      bloomPass.resolution.set(w, h);
      treeParticles.uniforms.uPixelRatio.value = pr;
      stardust.uniforms.uPixelRatio.value = pr;

      if (Math.abs(newAspect - lastAspect) > 0.14 && !focusedIdRef.current) {
        placeCameraAtIdeal(newAspect);
      }
      lastAspect = newAspect;
    });
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    const tmpCamDir = new THREE.Vector3();
    const tmpLocalPos = new THREE.Vector3();
    const tmpTargetPos = new THREE.Vector3();
    const tmpTargetQuat = new THREE.Quaternion();
    const tmpTargetScale = new THREE.Vector3();
    const tmpSwayEuler = new THREE.Euler();
    const tmpSwayQuat = new THREE.Quaternion();
    const tmpOrbitOffset = new THREE.Vector3();
    const tmpSpherical = new THREE.Spherical();
    const starScatterPos = new THREE.Vector3(0, 5.2, -1.6);

    let progress = 0;
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      const targetProgress = modeRef.current === 'scattered' ? 1 : 0;
      progress = THREE.MathUtils.lerp(progress, targetProgress, 1 - Math.exp(-3.4 * delta));
      const smoothP = progress * progress * (3 - 2 * progress);

      treeParticles.uniforms.uTime.value = elapsed;
      treeParticles.uniforms.uProgress.value = progress;
      stardust.uniforms.uTime.value = elapsed;

      if (smoothP < 0.2 && !focusedIdRef.current) treeRoot.rotation.y += delta * 0.055;

      treeProps.spiralTubeMat.opacity = 1 - smoothP * 0.85;
      treeProps.spiralTubeMat.transparent = smoothP > 0.02;
      treeProps.baseDiscMat.opacity = 0.28 * (1 - smoothP * 0.88);
      treeProps.goldRingMat.opacity = 0.55 * (1 - smoothP * 0.88);

      for (const b of treeProps.bulbs) {
        b.mesh.position.lerpVectors(b.basePos, b.scatterPos, smoothP);
        b.mesh.scale.setScalar(0.72 + 0.36 * Math.sin(elapsed * 2.8 + b.phase));
      }

      for (const prop of treeProps.animatedProps) {
        prop.obj.position.lerpVectors(prop.basePos, prop.scatterPos, smoothP);
        if (smoothP > 0.05) {
          prop.obj.rotation.x += prop.rotSpeed.x * delta * smoothP;
          prop.obj.rotation.y += prop.rotSpeed.y * delta * smoothP;
          prop.obj.rotation.z += prop.rotSpeed.z * delta * smoothP;
        } else {
          prop.obj.rotation.x = THREE.MathUtils.lerp(prop.obj.rotation.x, prop.baseRot.x, delta * 4);
          prop.obj.rotation.y = THREE.MathUtils.lerp(prop.obj.rotation.y, prop.baseRot.y, delta * 4);
          prop.obj.rotation.z = THREE.MathUtils.lerp(prop.obj.rotation.z, prop.baseRot.z, delta * 4);
        }
      }

      treeProps.starGroup.position.lerpVectors(treeProps.starBasePos, starScatterPos, smoothP);
      treeProps.starMesh.rotation.y = elapsed * 0.55;
      treeProps.starHalo.rotation.x = Math.PI * 0.32 + Math.sin(elapsed * 0.8) * 0.25;
      treeProps.starHalo.rotation.y = -elapsed * 0.4;
      treeProps.starMat.emissiveIntensity = 1.45 + 0.28 * Math.sin(elapsed * 2.3);
      starLight.intensity = 2.2 + 0.45 * Math.sin(elapsed * 2.3);

      const activeFocusedId = focusedIdRef.current;
      const isVisible = showPolaroidsRef.current;
      const treeQuat = treeRoot.quaternion;

      for (const card of polaroidsMgr.getCards()) {
        const isFocused = activeFocusedId === card.id;
        const isHovered = hoveredId === card.id && !activeFocusedId;

        if (isFocused && isVisible) {
          camera.getWorldDirection(tmpCamDir);
          const vFovRad = THREE.MathUtils.degToRad(camera.fov);
          const tanV = Math.tan(vFovRad / 2);
          const tanH = tanV * camera.aspect;
          const focusDist = THREE.MathUtils.clamp(
            Math.max((CARD_HEIGHT * 0.5) / (tanV * 0.31), (CARD_WIDTH * 0.5) / (tanH * 0.36)),
            1.35,
            5.2
          );
          tmpTargetPos.copy(camera.position).addScaledVector(tmpCamDir, focusDist);
          tmpTargetQuat.copy(camera.quaternion);
          tmpTargetScale.setScalar(1.0);
        } else {
          tmpLocalPos.lerpVectors(card.basePos, card.scatterPos, smoothP);
          tmpLocalPos.applyQuaternion(treeQuat);
          tmpLocalPos.y += Math.sin(elapsed * 1.1 + card.phase) * (0.03 + 0.075 * smoothP);
          tmpTargetPos.copy(tmpLocalPos);

          tmpTargetQuat.copy(card.baseQuat).slerp(card.scatterQuat, smoothP);
          tmpTargetQuat.premultiply(treeQuat);
          tmpSwayEuler.set(
            Math.sin(elapsed * 0.8 + card.phase) * 0.025,
            Math.cos(elapsed * 0.65 + card.phase) * 0.03,
            Math.sin(elapsed * 0.9 + card.phase) * 0.022
          );
          tmpSwayQuat.setFromEuler(tmpSwayEuler);
          tmpTargetQuat.multiply(tmpSwayQuat);
          tmpTargetScale.setScalar(isVisible ? (isHovered ? 1.24 : 1.0) : 0.001);
        }

        const lerpAlpha = 1 - Math.exp(-(isFocused ? 8.5 : 6.2) * delta);
        card.group.position.lerp(tmpTargetPos, lerpAlpha);
        card.group.quaternion.slerp(tmpTargetQuat, lerpAlpha);
        card.group.scale.lerp(tmpTargetScale, lerpAlpha);
        card.group.visible = isVisible || card.group.scale.x > 0.02;
      }

      if (controls.enabled) {
        const pendingTheta = handOrbitRef.current.dTheta;
        const pendingPhi = handOrbitRef.current.dPhi;
        if (Math.abs(pendingTheta) > 0.0001 || Math.abs(pendingPhi) > 0.0001) {
          const stepFactor = 1 - Math.exp(-12 * delta);
          const applyTheta = pendingTheta * stepFactor;
          const applyPhi = pendingPhi * stepFactor;
          handOrbitRef.current.dTheta -= applyTheta;
          handOrbitRef.current.dPhi -= applyPhi;

          tmpOrbitOffset.subVectors(camera.position, controls.target);
          tmpSpherical.setFromVector3(tmpOrbitOffset);
          tmpSpherical.theta -= applyTheta;
          tmpSpherical.phi = THREE.MathUtils.clamp(
            tmpSpherical.phi - applyPhi,
            controls.minPolarAngle + 0.04,
            controls.maxPolarAngle - 0.04
          );
          tmpOrbitOffset.setFromSpherical(tmpSpherical);
          camera.position.copy(controls.target).add(tmpOrbitOffset);
        }
        controls.update();
      } else {
        handOrbitRef.current.dTheta = 0;
        handOrbitRef.current.dPhi = 0;
      }

      composer.render();
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      syncPolaroidsRef.current = null;
      resetCameraRef.current = null;
      handleGestureCommandRef.current = null;
      controlsRef.current = null;

      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      resizeObserver.disconnect();

      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      polaroidsMgr.dispose();
      treeProps.dispose();
      treeParticles.dispose();
      stardust.dispose();
      envMap.dispose();
      composerRT.dispose();
      composer.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, [handOrbitRef]);

  return (
    <div ref={containerRef} className="relative h-full w-full touch-none">
      {contextLost && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#03110c]/80 text-sm tracking-wider text-[#f4e4bd]">
          WebGL 圖形上下文中斷，正在嘗試恢復…
        </div>
      )}
    </div>
  );
};