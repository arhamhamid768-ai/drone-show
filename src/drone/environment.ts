import * as THREE from 'three';

export interface NightEnvironment {
  group: THREE.Group;
  starField: THREE.Points;
  waterMesh: THREE.Mesh;
  searchlights: THREE.Mesh[];
  glowTexture: THREE.CanvasTexture;
  dispose: () => void;
}

function createDroneGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2
  );
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.16, 'rgba(255, 255, 255, 0.92)');
  grad.addColorStop(0.42, 'rgba(255, 240, 210, 0.38)');
  grad.addColorStop(0.75, 'rgba(255, 220, 180, 0.08)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkylineFacadeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#070b17';
  ctx.fillRect(0, 0, 256, 512);

  const cols = 12;
  const rows = 36;
  const cellW = 256 / cols;
  const cellH = 512 / rows;

  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const seed = Math.sin(r * 19.31 + c * 43.17) * 43758.5453;
      const rand = seed - Math.floor(seed);
      if (rand > 0.62) {
        const warm = rand > 0.82;
        ctx.fillStyle = warm
          ? `rgba(251, 191, 36, ${0.22 + (rand - 0.62) * 0.85})`
          : `rgba(147, 197, 253, ${0.15 + (rand - 0.62) * 0.55})`;
        ctx.fillRect(c * cellW + 4, r * cellH + 3, cellW - 8, cellH - 7);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function buildNightEnvironment(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean
): NightEnvironment {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const glowTexture = createDroneGlowTexture();
  disposables.push(glowTexture);

  const facadeTex = createSkylineFacadeTexture(maxAniso);
  disposables.push(facadeTex);

  // 1. Starfield dome
  const starCount = 1400;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * 0.85 + 0.12);
    const radius = 190 + Math.random() * 40;
    starPos[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = radius * Math.cos(phi);
    starPos[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);

    const tint = Math.random();
    starCol[i * 3] = tint > 0.7 ? 1.0 : 0.78;
    starCol[i * 3 + 1] = tint > 0.3 ? 0.88 : 0.92;
    starCol[i * 3 + 2] = tint < 0.4 ? 1.0 : 0.86;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  const starMat = new THREE.PointsMaterial({
    size: 0.75,
    vertexColors: true,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const starField = new THREE.Points(starGeo, starMat);
  group.add(starField);
  disposables.push(starGeo, starMat);

  // 2. Reflective nocturnal harbor water plane (Y = 0)
  const waterGeo = new THREE.PlaneGeometry(420, 420, 48, 48);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x050b18,
    roughness: 0.16,
    metalness: 0.85,
  });
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    waterMat.userData.shader = shader;
    shader.vertexShader =
      `uniform float uTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float wave1 = sin(position.x * 0.18 + uTime * 1.1) * cos(position.z * 0.16 + uTime * 0.9) * 0.14;
        float wave2 = sin(position.x * 0.42 - uTime * 1.6 + position.z * 0.33) * 0.06;
        transformed.y += wave1 + wave2;
        `
      );
  };
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.receiveShadow = !isSoftwareGl;
  group.add(waterMesh);
  disposables.push(waterGeo, waterMat);

  // 3. Multi-part grounded waterfront launch pier & observation deck (foreground-center & sides)
  const pierGroup = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x161d2e,
    roughness: 0.78,
    metalness: 0.12,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x2a344a,
    roughness: 0.34,
    metalness: 0.86,
  });
  const trimLightMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 1.4,
    roughness: 0.25,
  });
  disposables.push(concreteMat, steelMat, trimLightMat);

  // Main observation pier deck sitting flush at water level
  const deckGeo = new THREE.BoxGeometry(58, 1.2, 16);
  const deckMesh = new THREE.Mesh(deckGeo, concreteMat);
  deckMesh.position.set(0, 0.45, 58);
  deckMesh.receiveShadow = !isSoftwareGl;
  pierGroup.add(deckMesh);
  disposables.push(deckGeo);

  // Illuminated amber edge strip along pier promenade
  const stripGeo = new THREE.BoxGeometry(58.1, 0.16, 0.24);
  const stripMesh = new THREE.Mesh(stripGeo, trimLightMat);
  stripMesh.position.set(0, 1.02, 50.05);
  pierGroup.add(stripMesh);
  disposables.push(stripGeo);

  // Steel stanchions & safety rail along pier front
  const postGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.1, 8);
  const railGeo = new THREE.BoxGeometry(57.8, 0.08, 0.08);
  const railMesh = new THREE.Mesh(railGeo, steelMat);
  railMesh.position.set(0, 2.05, 50.25);
  pierGroup.add(railMesh);
  for (let px = -28; px <= 28; px += 4) {
    const post = new THREE.Mesh(postGeo, steelMat);
    post.position.set(px, 1.55, 50.25);
    pierGroup.add(post);
  }
  disposables.push(postGeo, railGeo);

  // Drone launch pad barge floating in center harbor (Y = 0.35)
  const bargeGeo = new THREE.BoxGeometry(28, 0.7, 18);
  const bargeMesh = new THREE.Mesh(bargeGeo, concreteMat);
  bargeMesh.position.set(0, 0.35, 0);
  pierGroup.add(bargeMesh);

  const bargeTrimGeo = new THREE.BoxGeometry(28.2, 0.12, 18.2);
  const bargeTrimMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: new THREE.Color(0x0ea5e9),
    emissiveIntensity: 1.2,
    roughness: 0.3,
  });
  const bargeTrim = new THREE.Mesh(bargeTrimGeo, bargeTrimMat);
  bargeTrim.position.set(0, 0.72, 0);
  pierGroup.add(bargeTrim);
  disposables.push(bargeGeo, bargeTrimGeo, bargeTrimMat);

  group.add(pierGroup);

  // 4. Distant illuminated night skyline silhouette along far harbor (-Z)
  const skylineGroup = new THREE.Group();
  const towerMat = new THREE.MeshStandardMaterial({
    map: facadeTex,
    emissiveMap: facadeTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.85,
    roughness: 0.45,
    metalness: 0.6,
  });
  const roofBeaconMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  const spireMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.35,
    metalness: 0.85,
  });
  disposables.push(towerMat, roofBeaconMat, spireMat);

  const towerSpecs = [
    { x: -92, z: -98, w: 12, h: 36, d: 12 },
    { x: -74, z: -106, w: 14, h: 52, d: 14 },
    { x: -55, z: -96, w: 11, h: 31, d: 11 },
    { x: -36, z: -112, w: 15, h: 64, d: 15 },
    { x: -16, z: -104, w: 12, h: 42, d: 12 },
    { x: 14, z: -108, w: 14, h: 56, d: 14 },
    { x: 35, z: -98, w: 11, h: 34, d: 11 },
    { x: 54, z: -114, w: 16, h: 68, d: 16 },
    { x: 76, z: -102, w: 13, h: 46, d: 13 },
    { x: 96, z: -96, w: 12, h: 38, d: 12 },
  ];

  const beaconGeo = new THREE.SphereGeometry(0.32, 8, 8);
  const spireGeo = new THREE.CylinderGeometry(0.12, 0.35, 8, 6);
  disposables.push(beaconGeo, spireGeo);

  for (const spec of towerSpecs) {
    const bGeo = new THREE.BoxGeometry(spec.w, spec.h, spec.d);
    const tower = new THREE.Mesh(bGeo, towerMat);
    tower.position.set(spec.x, spec.h * 0.5 - 0.5, spec.z);
    skylineGroup.add(tower);
    disposables.push(bGeo);

    if (spec.h > 48) {
      const spire = new THREE.Mesh(spireGeo, spireMat);
      spire.position.set(spec.x, spec.h + 3.5, spec.z);
      skylineGroup.add(spire);

      const beacon = new THREE.Mesh(beaconGeo, roofBeaconMat);
      beacon.position.set(spec.x, spec.h + 7.6, spec.z);
      skylineGroup.add(beacon);
    }
  }
  group.add(skylineGroup);

  // 5. Harbor atmospheric searchlight beams
  const beamGeo = new THREE.ConeGeometry(8.5, 95, 24, 1, true);
  beamGeo.translate(0, 47.5, 0);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.045,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  disposables.push(beamGeo, beamMat);

  const searchlights: THREE.Mesh[] = [];
  const beamPositions = [
    [-46, 0.8, -32],
    [46, 0.8, -32],
  ];
  for (const [bx, by, bz] of beamPositions) {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(bx, by, bz);
    skylineGroup.add(beam);
    searchlights.push(beam);
  }

  return {
    group,
    starField,
    waterMesh,
    searchlights,
    glowTexture,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
