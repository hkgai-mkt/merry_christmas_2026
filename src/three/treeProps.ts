import * as THREE from 'three';
import { TREE_BASE_Y, TREE_HEIGHT, TREE_TOP_Y } from '../constants/milestones';
import { getTreeRadiusAtRatio } from '../utils/treeMath';

export interface AnimatedProp {
  obj: THREE.Object3D;
  basePos: THREE.Vector3;
  scatterPos: THREE.Vector3;
  baseRot: THREE.Euler;
  rotSpeed: THREE.Vector3;
}

export interface BulbHandle {
  mesh: THREE.Mesh;
  basePos: THREE.Vector3;
  scatterPos: THREE.Vector3;
  phase: number;
}

export interface TreePropsHandle {
  group: THREE.Group;
  bulbs: BulbHandle[];
  animatedProps: AnimatedProp[];
  starGroup: THREE.Group;
  starMesh: THREE.Mesh;
  starHalo: THREE.Mesh;
  starMat: THREE.MeshStandardMaterial;
  starBasePos: THREE.Vector3;
  spiralTubeMat: THREE.MeshStandardMaterial;
  baseDiscMat: THREE.MeshBasicMaterial;
  goldRingMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function buildTreeProps(rng: () => number): TreePropsHandle {
  const disposables: Array<{ dispose: () => void }> = [];
  const register = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const group = new THREE.Group();

  const trunkMesh = new THREE.Mesh(
    register(new THREE.CylinderGeometry(0.18, 0.34, 1.35, 16)),
    register(new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 0.9, metalness: 0.05 }))
  );
  trunkMesh.position.set(0, TREE_BASE_Y + 0.35, 0);
  group.add(trunkMesh);

  const baseDiscMat = register(
    new THREE.MeshBasicMaterial({
      color: '#1b503c',
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    })
  );
  const baseDisc = new THREE.Mesh(register(new THREE.RingGeometry(0.4, 3.65, 64)), baseDiscMat);
  baseDisc.rotation.x = -Math.PI / 2;
  baseDisc.position.y = TREE_BASE_Y - 0.04;
  group.add(baseDisc);

  const goldRingMat = register(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.2, 0.95, 0.4),
      transparent: true,
      opacity: 0.55,
    })
  );
  const goldRing = new THREE.Mesh(register(new THREE.TorusGeometry(3.58, 0.018, 12, 96)), goldRingMat);
  goldRing.rotation.x = Math.PI / 2;
  goldRing.position.y = TREE_BASE_Y - 0.03;
  group.add(goldRing);

  const spiralPoints: THREE.Vector3[] = [];
  for (let i = 0; i <= 220; i++) {
    const t = i / 220;
    const ratio = 0.03 + t * 0.93;
    const radius = getTreeRadiusAtRatio(ratio) + 0.14;
    const angle = t * 5.1 * Math.PI * 2;
    spiralPoints.push(
      new THREE.Vector3(
        Math.cos(angle) * radius,
        TREE_BASE_Y + ratio * TREE_HEIGHT,
        Math.sin(angle) * radius
      )
    );
  }
  const spiralCurve = new THREE.CatmullRomCurve3(spiralPoints);
  const spiralTubeMat = register(
    new THREE.MeshStandardMaterial({
      color: '#e5be57',
      emissive: new THREE.Color('#ffcf6b'),
      emissiveIntensity: 1.05,
      metalness: 0.85,
      roughness: 0.25,
    })
  );
  group.add(new THREE.Mesh(register(new THREE.TubeGeometry(spiralCurve, 260, 0.022, 8, false)), spiralTubeMat));

  const bulbGeo = register(new THREE.SphereGeometry(0.048, 10, 10));
  const bulbMatWarm = register(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.48, 0.65) }));
  const bulbMatIvory = register(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.85, 1.72, 1.35) }));
  const bulbs: BulbHandle[] = [];

  for (let i = 0; i < 132; i++) {
    const pt = spiralCurve.getPoint(i / 131);
    const bulb = new THREE.Mesh(bulbGeo, i % 3 === 0 ? bulbMatIvory : bulbMatWarm);
    bulb.position.copy(pt);
    const scatterPos = pt.clone().normalize().multiplyScalar(4.8 + rng() * 4.5);
    scatterPos.y += (rng() - 0.5) * 2.5;
    bulbs.push({ mesh: bulb, basePos: pt.clone(), scatterPos, phase: rng() * Math.PI * 2 });
    group.add(bulb);
  }

  const animatedProps: AnimatedProp[] = [];
  const ornamentGeo = register(new THREE.SphereGeometry(1, 24, 24));
  const ornamentCapGeo = register(new THREE.CylinderGeometry(0.28, 0.34, 0.25, 10));
  const capMat = register(new THREE.MeshStandardMaterial({ color: '#d4af37', metalness: 0.94, roughness: 0.18 }));
  const ornamentMats = ['#9c1c2c', '#e5c15d', '#1c7c56', '#c27b48', '#f0e4cd'].map((hex) =>
    register(
      new THREE.MeshStandardMaterial({
        color: hex,
        metalness: 0.92,
        roughness: 0.14,
        envMapIntensity: 1.45,
      })
    )
  );

  for (let i = 0; i < 52; i++) {
    const ratio = 0.08 + rng() * 0.78;
    const r = getTreeRadiusAtRatio(ratio) * (0.86 + rng() * 0.14);
    const angle = rng() * Math.PI * 2;
    const x = Math.cos(angle) * r;
    const y = TREE_BASE_Y + ratio * TREE_HEIGHT;
    const z = Math.sin(angle) * r;

    const orbGroup = new THREE.Group();
    orbGroup.add(new THREE.Mesh(ornamentGeo, ornamentMats[i % ornamentMats.length]));
    const cap = new THREE.Mesh(ornamentCapGeo, capMat);
    cap.position.y = 1.02;
    orbGroup.add(cap);
    orbGroup.position.set(x, y, z);
    orbGroup.scale.setScalar(0.115 + rng() * 0.09);
    group.add(orbGroup);

    const scatterPos = new THREE.Vector3(x, y, z).normalize().multiplyScalar(4.4 + rng() * 4.8);
    scatterPos.y += (rng() - 0.5) * 2.4;
    animatedProps.push({
      obj: orbGroup,
      basePos: new THREE.Vector3(x, y, z),
      scatterPos,
      baseRot: new THREE.Euler(0, rng() * Math.PI * 2, 0),
      rotSpeed: new THREE.Vector3(rng() * 0.5, rng() * 0.8, rng() * 0.4),
    });
  }

  const giftColors = [
    { box: '#7a1925', ribbon: '#e6be5c' },
    { box: '#144c37', ribbon: '#f0cf7b' },
    { box: '#efe4cf', ribbon: '#8f1d2c' },
    { box: '#2a2219', ribbon: '#e2b84a' },
    { box: '#8e2430', ribbon: '#f4e3b8' },
    { box: '#185b43', ribbon: '#d4af37' },
  ];
  const ribbonUnitGeo = register(new THREE.BoxGeometry(1, 1, 1));
  const bowLoopGeo = register(new THREE.TorusGeometry(0.14, 0.042, 10, 20));

  for (let i = 0; i < 12; i++) {
    const palette = giftColors[i % giftColors.length];
    const angle = (i / 12) * Math.PI * 2 + (rng() - 0.5) * 0.25;
    const dist = 1.65 + rng() * 1.48;
    const w = 0.48 + rng() * 0.34;
    const h = 0.36 + rng() * 0.32;
    const d = 0.48 + rng() * 0.34;

    const boxGroup = new THREE.Group();
    const boxMat = register(new THREE.MeshStandardMaterial({ color: palette.box, roughness: 0.52, metalness: 0.16 }));
    const ribMat = register(new THREE.MeshStandardMaterial({ color: palette.ribbon, roughness: 0.26, metalness: 0.82 }));
    boxGroup.add(new THREE.Mesh(register(new THREE.BoxGeometry(w, h, d)), boxMat));

    const ribX = new THREE.Mesh(ribbonUnitGeo, ribMat);
    ribX.scale.set(w + 0.025, h + 0.022, Math.min(w, d) * 0.16);
    boxGroup.add(ribX);

    const ribZ = new THREE.Mesh(ribbonUnitGeo, ribMat);
    ribZ.scale.set(Math.min(w, d) * 0.16, h + 0.022, d + 0.025);
    boxGroup.add(ribZ);

    const bowLeft = new THREE.Mesh(bowLoopGeo, ribMat);
    bowLeft.position.set(-0.11, h / 2 + 0.08, 0);
    bowLeft.rotation.set(0.25, 0, 0.55);
    boxGroup.add(bowLeft);

    const bowRight = new THREE.Mesh(bowLoopGeo, ribMat);
    bowRight.position.set(0.11, h / 2 + 0.08, 0);
    bowRight.rotation.set(-0.25, 0, -0.55);
    boxGroup.add(bowRight);

    const basePos = new THREE.Vector3(Math.cos(angle) * dist, TREE_BASE_Y + h / 2 - 0.02, Math.sin(angle) * dist);
    const baseRot = new THREE.Euler(0, rng() * Math.PI * 2, 0);
    boxGroup.position.copy(basePos);
    boxGroup.rotation.copy(baseRot);
    group.add(boxGroup);

    animatedProps.push({
      obj: boxGroup,
      basePos,
      scatterPos: new THREE.Vector3(
        Math.cos(angle) * (5.2 + rng() * 2.5),
        -2.6 + (rng() - 0.5) * 3.8,
        Math.sin(angle) * (5.2 + rng() * 2.5)
      ),
      baseRot,
      rotSpeed: new THREE.Vector3(0.25 + rng() * 0.3, 0.35 + rng() * 0.4, 0.15),
    });
  }

  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.52 : 0.22;
    const a = (i * Math.PI) / 5 + Math.PI / 2;
    if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  starShape.closePath();

  const starGeo = register(
    new THREE.ExtrudeGeometry(starShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.045,
      bevelSegments: 3,
    })
  );
  starGeo.center();

  const starMat = register(
    new THREE.MeshStandardMaterial({
      color: '#ffe89c',
      emissive: new THREE.Color('#ffcf5e'),
      emissiveIntensity: 1.55,
      metalness: 0.86,
      roughness: 0.16,
    })
  );

  const starGroup = new THREE.Group();
  const starMesh = new THREE.Mesh(starGeo, starMat);
  starGroup.add(starMesh);

  const starHaloMat = register(
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.25, 0.55), transparent: true, opacity: 0.52 })
  );
  const starHalo = new THREE.Mesh(register(new THREE.TorusGeometry(0.68, 0.015, 10, 48)), starHaloMat);
  starGroup.add(starHalo);

  const starBasePos = new THREE.Vector3(0, TREE_TOP_Y + 0.34, 0);
  starGroup.position.copy(starBasePos);
  group.add(starGroup);

  return {
    group,
    bulbs,
    animatedProps,
    starGroup,
    starMesh,
    starHalo,
    starMat,
    starBasePos,
    spiralTubeMat,
    baseDiscMat,
    goldRingMat,
    dispose: () => {
      disposables.forEach((d) => {
        try {
          d.dispose();
        } catch {
          // Ignore
        }
      });
    },
  };
}