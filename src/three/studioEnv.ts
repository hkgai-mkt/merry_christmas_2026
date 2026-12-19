import * as THREE from 'three';

export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#041710');

  const panels: Array<{
    pos: [number, number, number];
    color: string;
    size: [number, number];
    look: [number, number, number];
  }> = [
    { pos: [6, 7, 6], color: '#ffe3a3', size: [7, 5], look: [0, 0, 0] },
    { pos: [-7, 4, 5], color: '#ffd984', size: [6, 6], look: [0, 0, 0] },
    { pos: [0, 9, -4], color: '#fff3d4', size: [9, 6], look: [0, 0, 0] },
    { pos: [-5, -3, -6], color: '#2b8a64', size: [10, 6], look: [0, 0, 0] },
    { pos: [6, -2, -5], color: '#d4af37', size: [8, 4], look: [0, 0, 0] },
  ];

  const createdGeos: THREE.BufferGeometry[] = [];
  const createdMats: THREE.Material[] = [];

  for (const p of panels) {
    const geo = new THREE.PlaneGeometry(p.size[0], p.size[1]);
    const mat = new THREE.MeshBasicMaterial({ color: p.color, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...p.pos);
    mesh.lookAt(...p.look);
    envScene.add(mesh);
    createdGeos.push(geo);
    createdMats.push(mat);
  }

  const rt = pmrem.fromScene(envScene, 0.04);
  createdGeos.forEach((g) => g.dispose());
  createdMats.forEach((m) => m.dispose());
  pmrem.dispose();

  return rt.texture;
}