import * as THREE from 'three';
import {
  CARD_DEPTH,
  CARD_HEIGHT,
  CARD_WIDTH,
  MAX_POLAROIDS,
  MILESTONE_PRESETS,
  TREE_BASE_Y,
  TREE_HEIGHT,
} from '../constants/milestones';
import type { PolaroidItem } from '../types/xmas';
import { createMilestoneArtworkDataUrl, renderPolaroidFrontCanvas } from '../utils/milestoneArtwork';
import { computePolaroidSlotLayout, getTreeRadiusAtRatio } from '../utils/treeMath';

export interface CardHandle {
  id: string;
  group: THREE.Group;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  frontMat: THREE.MeshStandardMaterial;
  basePos: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  scatterPos: THREE.Vector3;
  scatterQuat: THREE.Quaternion;
  phase: number;
  loadToken: number;
  lastImgUrl: string;
  lastCaption: string;
  lastDate: string;
}

export interface PolaroidManager {
  sync: (items: PolaroidItem[]) => void;
  getCards: () => CardHandle[];
  getPickables: () => THREE.Object3D[];
  dispose: () => void;
}

export function createPolaroidManager(
  scene: THREE.Scene,
  maxAnisotropy: number
): PolaroidManager {
  const cardBodyGeo = new THREE.BoxGeometry(CARD_WIDTH, CARD_HEIGHT, CARD_DEPTH);
  const cardFaceGeo = new THREE.PlaneGeometry(CARD_WIDTH - 0.012, CARD_HEIGHT - 0.012);
  const clipWoodGeo = new THREE.BoxGeometry(0.068, 0.155, 0.028);
  const clipSpringGeo = new THREE.TorusGeometry(0.022, 0.007, 8, 16);

  const cardPaperMat = new THREE.MeshStandardMaterial({ color: '#ede3ce', roughness: 0.82, metalness: 0.02 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#a87849', roughness: 0.72, metalness: 0.04 });
  const springMat = new THREE.MeshStandardMaterial({ color: '#c9a653', roughness: 0.3, metalness: 0.88 });

  const cardMap = new Map<string, CardHandle>();
  let cardOrder: CardHandle[] = [];
  let pickableMeshes: THREE.Object3D[] = [];
  const lookHelper = new THREE.Object3D();

  const disposeCard = (card: CardHandle) => {
    scene.remove(card.group);
    card.texture.dispose();
    card.frontMat.dispose();
  };

  const createCardHandle = (item: PolaroidItem, idx: number): CardHandle => {
    const group = new THREE.Group();
    const canvas = document.createElement('canvas');
    canvas.width = 448;
    canvas.height = 546;
    renderPolaroidFrontCanvas(canvas, null, item.caption, item.dateLabel);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = maxAnisotropy;

    const frontMat = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.78,
      metalness: 0.0,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: texture,
      emissiveIntensity: 0.28,
    });

    const bodyMesh = new THREE.Mesh(cardBodyGeo, cardPaperMat);
    bodyMesh.userData.polaroidId = item.id;
    group.add(bodyMesh);

    const frontMesh = new THREE.Mesh(cardFaceGeo, frontMat);
    frontMesh.position.z = CARD_DEPTH / 2 + 0.002;
    frontMesh.userData.polaroidId = item.id;
    group.add(frontMesh);

    const clipFront = new THREE.Mesh(clipWoodGeo, woodMat);
    clipFront.position.set(0, CARD_HEIGHT / 2 + 0.028, 0.015);
    clipFront.rotation.x = -0.05;
    clipFront.userData.polaroidId = item.id;
    group.add(clipFront);

    const clipBack = new THREE.Mesh(clipWoodGeo, woodMat);
    clipBack.position.set(0, CARD_HEIGHT / 2 + 0.028, -0.015);
    clipBack.rotation.x = 0.05;
    clipBack.userData.polaroidId = item.id;
    group.add(clipBack);

    const clipSpring = new THREE.Mesh(clipSpringGeo, springMat);
    clipSpring.position.set(0, CARD_HEIGHT / 2 + 0.036, 0);
    clipSpring.rotation.y = Math.PI / 2;
    clipSpring.userData.polaroidId = item.id;
    group.add(clipSpring);

    scene.add(group);
    return {
      id: item.id,
      group,
      canvas,
      texture,
      frontMat,
      basePos: new THREE.Vector3(),
      baseQuat: new THREE.Quaternion(),
      scatterPos: new THREE.Vector3(),
      scatterQuat: new THREE.Quaternion(),
      phase: idx * 0.65,
      loadToken: 0,
      lastImgUrl: '',
      lastCaption: '',
      lastDate: '',
    };
  };

  const sync = (items: PolaroidItem[]) => {
    const clampedItems = items.slice(0, MAX_POLAROIDS);
    const validIds = new Set(clampedItems.map((it) => it.id));

    for (const [id, handle] of cardMap.entries()) {
      if (!validIds.has(id)) {
        disposeCard(handle);
        cardMap.delete(id);
      }
    }

    const nextOrder: CardHandle[] = [];
    const nextPickables: THREE.Object3D[] = [];
    const total = clampedItems.length;

    clampedItems.forEach((item, idx) => {
      let card = cardMap.get(item.id);
      const isNew = !card;
      if (!card) {
        card = createCardHandle(item, idx);
        cardMap.set(item.id, card);
      }

      const slot = computePolaroidSlotLayout(idx, total);
      const radius = getTreeRadiusAtRatio(slot.heightRatio) + 0.34;
      const y = TREE_BASE_Y + slot.heightRatio * TREE_HEIGHT;
      card.basePos.set(Math.cos(slot.angle) * radius, y, Math.sin(slot.angle) * radius);

      lookHelper.position.copy(card.basePos);
      lookHelper.lookAt(card.basePos.x * 2.4, y + 0.55, card.basePos.z * 2.4);
      lookHelper.rotateZ(slot.tiltZ);
      card.baseQuat.copy(lookHelper.quaternion);

      card.scatterPos.set(...slot.scatterPos);
      lookHelper.position.copy(card.scatterPos);
      lookHelper.lookAt(0, card.scatterPos.y, 0);
      lookHelper.rotateY(Math.PI);
      lookHelper.rotateZ(slot.tiltZ * 1.5);
      card.scatterQuat.copy(lookHelper.quaternion);
      card.phase = idx * 0.65;

      if (isNew) {
        card.group.position.copy(card.basePos);
        card.group.quaternion.copy(card.baseQuat);
      }

      if (
        item.imageDataUrl !== card.lastImgUrl ||
        item.caption !== card.lastCaption ||
        item.dateLabel !== card.lastDate
      ) {
        card.lastImgUrl = item.imageDataUrl;
        card.lastCaption = item.caption;
        card.lastDate = item.dateLabel;
        const token = ++card.loadToken;
        const targetCard = card;
        const presetIdx = MILESTONE_PRESETS.findIndex((p) => p.id === item.id);
        const fallbackOrder = presetIdx >= 0 ? presetIdx + 1 : idx + 1;

        const img = new Image();
        img.onload = () => {
          if (targetCard.loadToken !== token) return;
          renderPolaroidFrontCanvas(targetCard.canvas, img, item.caption, item.dateLabel);
          targetCard.texture.needsUpdate = true;
        };
        img.onerror = () => {
          if (targetCard.loadToken !== token) return;
          const artworkUrl = createMilestoneArtworkDataUrl(
            fallbackOrder,
            item.dateLabel,
            item.caption,
            item.theme,
            fallbackOrder
          );
          const artworkImg = new Image();
          artworkImg.onload = () => {
            if (targetCard.loadToken !== token) return;
            renderPolaroidFrontCanvas(targetCard.canvas, artworkImg, item.caption, item.dateLabel);
            targetCard.texture.needsUpdate = true;
          };
          artworkImg.src = artworkUrl;
        };
        img.src = item.imageDataUrl;
      }

      nextOrder.push(card);
      card.group.children.forEach((child) => {
        if (child.userData.polaroidId) nextPickables.push(child);
      });
    });

    cardOrder = nextOrder;
    pickableMeshes = nextPickables;
  };

  return {
    sync,
    getCards: () => cardOrder,
    getPickables: () => pickableMeshes,
    dispose: () => {
      cardMap.forEach((card) => disposeCard(card));
      cardMap.clear();
      cardBodyGeo.dispose();
      cardFaceGeo.dispose();
      clipWoodGeo.dispose();
      clipSpringGeo.dispose();
      cardPaperMat.dispose();
      woodMat.dispose();
      springMat.dispose();
    },
  };
}