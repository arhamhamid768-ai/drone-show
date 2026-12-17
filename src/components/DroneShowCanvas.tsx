import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SoundtrackEngine } from '../audio/soundtrackEngine';
import { buildNightEnvironment } from '../drone/environment';
import {
  computeFormationTargets,
  computeVideoTargets,
  DimensionMode,
  DRONE_COUNT,
  FormationId,
  getActForVideoTime,
} from '../drone/formations';

export type CameraPresetId = 'orbit3d' | 'harbor' | 'wide' | 'zenith';

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: CameraPreset[] = [
  { id: 'orbit3d', label: '3D Orbit', position: [28, 22, 64], target: [0, 32, 0] },
  { id: 'harbor', label: 'Harbor', position: [0, 14, 68], target: [0, 32, 0] },
  { id: 'wide', label: 'Wide', position: [-44, 24, 80], target: [0, 30, 0] },
  { id: 'zenith', label: 'Zenith', position: [0, 82, 18], target: [0, 30, 0] },
];

export interface DroneShowCanvasProps {
  formation: FormationId;
  dimensionMode: DimensionMode;
  autoVideoChoreo: boolean;
  isPlaying: boolean;
  cameraPreset: CameraPresetId;
  cameraTrigger: number;
  videoVisualSync: boolean;
  soundtrack: SoundtrackEngine;
  onAudioEnergy?: (energy: number) => void;
}

const TRAIL_STEPS = 5;

// Pre-allocated math helpers outside render loop (Zero GC)
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3(1, 1, 1);
const _color = new THREE.Color();

export function DroneShowCanvas({
  formation,
  dimensionMode,
  autoVideoChoreo,
  isPlaying,
  cameraPreset,
  cameraTrigger,
  videoVisualSync,
  soundtrack,
  onAudioEnergy,
}: DroneShowCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const stateRef = useRef({
    formation,
    dimensionMode,
    autoVideoChoreo,
    isPlaying,
    videoVisualSync,
    cameraPreset,
    onAudioEnergy,
  });
  stateRef.current = {
    formation,
    dimensionMode,
    autoVideoChoreo,
    isPlaying,
    videoVisualSync,
    cameraPreset,
    onAudioEnergy,
  };

  const cameraGoalRef = useRef<{
    active: boolean;
    manualOverride: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    manualOverride: false,
    pos: new THREE.Vector3(28, 22, 64),
    target: new THREE.Vector3(0, 32, 0),
  });

  useEffect(() => {
    const preset = CAMERA_PRESETS.find((p) => p.id === cameraPreset);
    if (preset) {
      cameraGoalRef.current.pos.set(...preset.position);
      cameraGoalRef.current.target.set(...preset.target);
      cameraGoalRef.current.active = true;
      cameraGoalRef.current.manualOverride = false;
    }
  }, [cameraPreset, cameraTrigger]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const glCanvas = document.createElement('canvas');
    let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
    try {
      gl =
        (glCanvas.getContext('webgl2', {
          antialias: true,
          alpha: false,
          failIfMajorPerformanceCaveat: false,
        }) as WebGL2RenderingContext | null) ||
        (glCanvas.getContext('webgl', {
          antialias: true,
          alpha: false,
          failIfMajorPerformanceCaveat: false,
        }) as WebGLRenderingContext | null);
    } catch {
      gl = null;
    }

    if (gl) {
      try {
        return startWebGLRenderer(
          container,
          glCanvas,
          gl,
          stateRef,
          cameraGoalRef,
          soundtrack,
          setContextLost
        );
      } catch {
        if (glCanvas.parentNode === container) {
          container.removeChild(glCanvas);
        }
      }
    }

    return startCanvas2DFallback(container, stateRef, cameraGoalRef, soundtrack);
  }, [soundtrack]);

  return (
    <div className="relative w-full h-full">
      <div ref={mountRef} className="w-full h-full" />
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#040712] text-slate-200 z-20">
          <div className="text-center space-y-2 px-6">
            <p className="font-display text-xl font-semibold">Graphics Context Paused</p>
            <p className="text-sm text-slate-400">
              Restoring the 3D night sky viewport...
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

interface SharedCanvasState {
  formation: FormationId;
  dimensionMode: DimensionMode;
  autoVideoChoreo: boolean;
  isPlaying: boolean;
  videoVisualSync: boolean;
  cameraPreset: CameraPresetId;
  onAudioEnergy?: (energy: number) => void;
}

interface SharedCameraGoal {
  active: boolean;
  manualOverride: boolean;
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

function startWebGLRenderer(
  container: HTMLDivElement,
  glCanvas: HTMLCanvasElement,
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  stateRef: React.MutableRefObject<SharedCanvasState>,
  cameraGoalRef: React.MutableRefObject<SharedCameraGoal>,
  soundtrack: SoundtrackEngine,
  setContextLost: React.Dispatch<React.SetStateAction<boolean>>
): () => void {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param) || '');
  const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);

  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;

  const renderer = new THREE.WebGLRenderer({
    canvas: glCanvas,
    context: gl,
    antialias: !isSoftwareGl,
    powerPreference: 'default',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const onLost = (e: Event) => {
    e.preventDefault();
    setContextLost(true);
  };
  const onRestored = () => {
    setContextLost(false);
  };
  renderer.domElement.addEventListener('webglcontextlost', onLost);
  renderer.domElement.addEventListener('webglcontextrestored', onRestored);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x040712);
  scene.fog = new THREE.FogExp2(0x040712, 0.0046);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(52, width / height, 0.5, 420);
  camera.position.set(28, 22, 64);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 32, 0);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.minDistance = 16;
  controls.maxDistance = 145;
  controls.update();

  const cancelPresetGlide = () => {
    cameraGoalRef.current.active = false;
    cameraGoalRef.current.manualOverride = true;
  };
  controls.addEventListener('start', cancelPresetGlide);

  const hemiLight = new THREE.HemisphereLight(0x3b82f6, 0x090d1a, 0.75);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffe4b5, 1.35);
  keyLight.position.set(36, 55, 48);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -65;
    keyLight.shadow.camera.right = 65;
    keyLight.shadow.camera.top = 65;
    keyLight.shadow.camera.bottom = -65;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
  rimLight.position.set(-40, 28, -60);
  scene.add(rimLight);

  const swarmWaterLight = new THREE.PointLight(0xf59e0b, 18, 120, 1.4);
  swarmWaterLight.position.set(0, 28, 0);
  scene.add(swarmWaterLight);

  const nightEnv = buildNightEnvironment(renderer, isSoftwareGl);
  scene.add(nightEnv.group);

  const curPos = new Float32Array(DRONE_COUNT * 3);
  const curVel = new Float32Array(DRONE_COUNT * 3);
  const targetPos = new Float32Array(DRONE_COUNT * 3);
  const curCol = new Float32Array(DRONE_COUNT * 3);
  const targetCol = new Float32Array(DRONE_COUNT * 3);

  // 3D motion trail ring buffer
  const trailHistory = new Float32Array(DRONE_COUNT * TRAIL_STEPS * 3);
  const trailSegCount = DRONE_COUNT * (TRAIL_STEPS - 1);
  const trailPosBuf = new Float32Array(trailSegCount * 6);
  const trailColBuf = new Float32Array(trailSegCount * 6);

  for (let i = 0; i < DRONE_COUNT; i++) {
    const col = i % 36;
    const row = Math.floor(i / 36);
    const ix = (col - 17.5) * 0.72;
    const iy = 1.2 + (i % 3) * 0.12;
    const iz = (row - 9.5) * 0.78;
    curPos[i * 3] = ix;
    curPos[i * 3 + 1] = iy;
    curPos[i * 3 + 2] = iz;
    curCol[i * 3] = 1.0;
    curCol[i * 3 + 1] = 0.75;
    curCol[i * 3 + 2] = 0.25;
    for (let s = 0; s < TRAIL_STEPS; s++) {
      const hIdx = (i * TRAIL_STEPS + s) * 3;
      trailHistory[hIdx] = ix;
      trailHistory[hIdx + 1] = iy;
      trailHistory[hIdx + 2] = iz;
    }
  }

  const trailGeo = new THREE.BufferGeometry();
  const trailPosAttr = new THREE.BufferAttribute(trailPosBuf, 3);
  const trailColAttr = new THREE.BufferAttribute(trailColBuf, 3);
  trailGeo.setAttribute('position', trailPosAttr);
  trailGeo.setAttribute('color', trailColAttr);
  const trailMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const trailLines = new THREE.LineSegments(trailGeo, trailMat);
  trailLines.frustumCulled = false;
  scene.add(trailLines);

  const bodyGeo = new THREE.BoxGeometry(0.46, 0.1, 0.46);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.35,
    metalness: 0.85,
  });
  const bodyMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, DRONE_COUNT);
  bodyMesh.frustumCulled = false;
  scene.add(bodyMesh);

  const ledGeo = new THREE.IcosahedronGeometry(0.24, 1);
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const ledMesh = new THREE.InstancedMesh(ledGeo, ledMat, DRONE_COUNT);
  ledMesh.frustumCulled = false;
  scene.add(ledMesh);

  const haloGeo = new THREE.BufferGeometry();
  const haloPosAttr = new THREE.BufferAttribute(curPos, 3);
  const haloColAttr = new THREE.BufferAttribute(curCol, 3);
  haloGeo.setAttribute('position', haloPosAttr);
  haloGeo.setAttribute('color', haloColAttr);

  const haloMat = new THREE.PointsMaterial({
    size: 2.85,
    map: nightEnv.glowTexture,
    vertexColors: true,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const haloPoints = new THREE.Points(haloGeo, haloMat);
  haloPoints.frustumCulled = false;
  scene.add(haloPoints);

  let composer: EffectComposer | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  if (!isSoftwareGl) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.34,
      0.22,
      0.84
    );
    composer.addPass(bloomPass);
  }

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  const handleResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (composer) composer.setSize(w, h);
    if (bloomPass) bloomPass.resolution.set(w, h);
  };
  window.addEventListener('resize', handleResize);

  let frameId = 0;
  let disposed = false;
  let simTime = 0;
  let lastNow = performance.now();
  let trailTick = 0;

  function afterDraw(cb: () => void) {
    const ctx = renderer.getContext() as WebGL2RenderingContext;
    if (typeof ctx.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 50);
      return;
    }
    const sync = ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0);
    ctx.flush();
    const poll = () => {
      if (disposed) return;
      const state = sync && ctx.getSyncParameter(sync, ctx.SYNC_STATUS);
      if (state === ctx.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) ctx.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  }

  function tick() {
    if (disposed) return;
    const now = performance.now();
    const rawDt = (now - lastNow) * 0.001;
    lastNow = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    const {
      formation: curFormation,
      dimensionMode: dimMode,
      autoVideoChoreo: syncToVideoTimeline,
      isPlaying: playing,
      videoVisualSync: useVideoVisual,
      cameraPreset: activeCamPreset,
      onAudioEnergy: energyCb,
    } = stateRef.current;

    if (playing) {
      simTime += dt;
    }

    const videoTime = soundtrack.getCurrentTime();
    const effectiveFormation = syncToVideoTimeline
      ? getActForVideoTime(videoTime)
      : curFormation;

    const bands = soundtrack.getAudioBands(simTime);
    if (energyCb) {
      energyCb(bands.overall);
    }

    const waterShader = nightEnv.waterMesh.material as THREE.MeshStandardMaterial;
    if (waterShader.userData.shader) {
      waterShader.userData.shader.uniforms.uTime.value = simTime;
    }
    nightEnv.starField.rotation.y = simTime * 0.008;
    if (nightEnv.searchlights[0]) {
      nightEnv.searchlights[0].rotation.z = Math.sin(simTime * 0.4) * 0.34 - 0.15;
      nightEnv.searchlights[0].rotation.x = Math.cos(simTime * 0.31) * 0.18;
    }
    if (nightEnv.searchlights[1]) {
      nightEnv.searchlights[1].rotation.z = -Math.sin(simTime * 0.4 + 1.2) * 0.34 + 0.15;
      nightEnv.searchlights[1].rotation.x = Math.sin(simTime * 0.27) * 0.18;
    }

    if (useVideoVisual) {
      const videoPts = soundtrack.getVideoSamplePoints();
      computeVideoTargets(videoPts, dimMode, simTime, bands.bass, bands.beat, targetPos, targetCol);
    } else {
      computeFormationTargets(
        effectiveFormation,
        dimMode,
        simTime,
        bands.bass,
        bands.mid,
        bands.treble,
        bands.beat,
        targetPos,
        targetCol
      );
    }

    const stiffness = 22.0;
    const damping = 7.4;
    const colLerp = 1 - Math.exp(-8.5 * dt);
    const pushTrail = trailTick++ % 2 === 0;

    let avgR = 0;
    let avgG = 0;
    let avgB = 0;
    let segWrite = 0;

    for (let i = 0; i < DRONE_COUNT; i++) {
      const idx = i * 3;
      const ax = (targetPos[idx] - curPos[idx]) * stiffness - curVel[idx] * damping;
      const ay = (targetPos[idx + 1] - curPos[idx + 1]) * stiffness - curVel[idx + 1] * damping;
      const az = (targetPos[idx + 2] - curPos[idx + 2]) * stiffness - curVel[idx + 2] * damping;

      curVel[idx] += ax * dt;
      curVel[idx + 1] += ay * dt;
      curVel[idx + 2] += az * dt;

      curPos[idx] += curVel[idx] * dt;
      curPos[idx + 1] += curVel[idx + 1] * dt;
      curPos[idx + 2] += curVel[idx + 2] * dt;

      curCol[idx] += (targetCol[idx] - curCol[idx]) * colLerp;
      curCol[idx + 1] += (targetCol[idx + 1] - curCol[idx + 1]) * colLerp;
      curCol[idx + 2] += (targetCol[idx + 2] - curCol[idx + 2]) * colLerp;

      avgR += curCol[idx];
      avgG += curCol[idx + 1];
      avgB += curCol[idx + 2];

      if (pushTrail) {
        const base = i * TRAIL_STEPS * 3;
        for (let s = TRAIL_STEPS - 1; s > 0; s--) {
          trailHistory[base + s * 3] = trailHistory[base + (s - 1) * 3];
          trailHistory[base + s * 3 + 1] = trailHistory[base + (s - 1) * 3 + 1];
          trailHistory[base + s * 3 + 2] = trailHistory[base + (s - 1) * 3 + 2];
        }
        trailHistory[base] = curPos[idx];
        trailHistory[base + 1] = curPos[idx + 1];
        trailHistory[base + 2] = curPos[idx + 2];
      }

      const hBase = i * TRAIL_STEPS * 3;
      for (let s = 0; s < TRAIL_STEPS - 1; s++) {
        const aIdx = hBase + s * 3;
        const bIdx = hBase + (s + 1) * 3;
        const fade0 = (1 - s / (TRAIL_STEPS - 1)) * 0.7;
        const fade1 = (1 - (s + 1) / (TRAIL_STEPS - 1)) * 0.7;

        trailPosBuf[segWrite] = trailHistory[aIdx];
        trailPosBuf[segWrite + 1] = trailHistory[aIdx + 1];
        trailPosBuf[segWrite + 2] = trailHistory[aIdx + 2];
        trailPosBuf[segWrite + 3] = trailHistory[bIdx];
        trailPosBuf[segWrite + 4] = trailHistory[bIdx + 1];
        trailPosBuf[segWrite + 5] = trailHistory[bIdx + 2];

        trailColBuf[segWrite] = curCol[idx] * fade0;
        trailColBuf[segWrite + 1] = curCol[idx + 1] * fade0;
        trailColBuf[segWrite + 2] = curCol[idx + 2] * fade0;
        trailColBuf[segWrite + 3] = curCol[idx] * fade1;
        trailColBuf[segWrite + 4] = curCol[idx + 1] * fade1;
        trailColBuf[segWrite + 5] = curCol[idx + 2] * fade1;
        segWrite += 6;
      }

      _pos.set(curPos[idx], curPos[idx + 1], curPos[idx + 2]);
      _euler.set(
        THREE.MathUtils.clamp(curVel[idx + 2] * 0.04, -0.45, 0.45),
        0,
        THREE.MathUtils.clamp(-curVel[idx] * 0.04, -0.45, 0.45)
      );
      _quat.setFromEuler(_euler);

      const ledScale = 0.9 + bands.bass * 0.42;
      _scale.set(1, 1, 1);
      _mat4.compose(_pos, _quat, _scale);
      bodyMesh.setMatrixAt(i, _mat4);

      _pos.y -= 0.08;
      _scale.set(ledScale, ledScale, ledScale);
      _mat4.compose(_pos, _quat, _scale);
      ledMesh.setMatrixAt(i, _mat4);

      _color.setRGB(curCol[idx], curCol[idx + 1], curCol[idx + 2]);
      ledMesh.setColorAt(i, _color);
    }

    bodyMesh.instanceMatrix.needsUpdate = true;
    ledMesh.instanceMatrix.needsUpdate = true;
    if (ledMesh.instanceColor) ledMesh.instanceColor.needsUpdate = true;
    haloPosAttr.needsUpdate = true;
    haloColAttr.needsUpdate = true;
    trailPosAttr.needsUpdate = true;
    trailColAttr.needsUpdate = true;
    haloMat.size = 1.38 + bands.beat * 0.48;
    haloMat.opacity = 0.62;

    swarmWaterLight.color.setRGB(
      Math.min(1, avgR / DRONE_COUNT),
      Math.min(1, avgG / DRONE_COUNT),
      Math.min(1, avgB / DRONE_COUNT)
    );
    swarmWaterLight.intensity = 14 + bands.overall * 18;

    // Cinematic 3D orbital parallax when Orbit3D preset is active & user hasn't dragged
    if (activeCamPreset === 'orbit3d' && !cameraGoalRef.current.manualOverride && !cameraGoalRef.current.active) {
      const orbitAngle = simTime * 0.24 + 0.4;
      const orbitRadius = 68;
      const targetX = Math.sin(orbitAngle) * orbitRadius;
      const targetZ = Math.cos(orbitAngle) * orbitRadius;
      const targetY = 20 + Math.sin(simTime * 0.35) * 7;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetX, 2.2, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetY, 2.2, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ, 2.2, dt);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, 0, 2.2, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, 32, 2.2, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, 0, 2.2, dt);
    } else if (cameraGoalRef.current.active) {
      const g = cameraGoalRef.current;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, g.pos.x, 3.6, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, g.pos.y, 3.6, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, g.pos.z, 3.6, dt);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, g.target.x, 3.6, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, g.target.y, 3.6, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, g.target.z, 3.6, dt);
      if (
        camera.position.distanceTo(g.pos) < 0.15 &&
        controls.target.distanceTo(g.target) < 0.15
      ) {
        g.active = false;
      }
    }

    controls.update();

    if (composer && !isSoftwareGl) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  }

  tick();

  return () => {
    disposed = true;
    cancelAnimationFrame(frameId);
    clearTimeout(frameId);
    window.removeEventListener('resize', handleResize);
    controls.removeEventListener('start', cancelPresetGlide);
    controls.dispose();
    renderer.domElement.removeEventListener('webglcontextlost', onLost);
    renderer.domElement.removeEventListener('webglcontextrestored', onRestored);

    trailGeo.dispose();
    trailMat.dispose();
    bodyGeo.dispose();
    bodyMat.dispose();
    ledGeo.dispose();
    ledMat.dispose();
    haloGeo.dispose();
    haloMat.dispose();
    nightEnv.dispose();
    envTex.dispose();
    composer?.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
  };
}

/**
 * Full 3D-projected HTML5 2D Canvas Engine with depth-sorted drones, 3D motion trails,
 * 4D hyperspace projection, continuous 3D camera orbit, perspective harbor pier, and
 * shimmering water reflections when WebGL is blocked by older GPU drivers.
 */
function startCanvas2DFallback(
  container: HTMLDivElement,
  stateRef: React.MutableRefObject<SharedCanvasState>,
  cameraGoalRef: React.MutableRefObject<SharedCameraGoal>,
  soundtrack: SoundtrackEngine
): () => void {
  const canvas = document.createElement('canvas');
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  container.appendChild(canvas);

  const ctx = canvas.getContext('2d')!;
  let width = container.clientWidth || window.innerWidth;
  let height = container.clientHeight || window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  const resize = () => {
    width = container.clientWidth || window.innerWidth;
    height = container.clientHeight || window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
  };
  resize();
  window.addEventListener('resize', resize);

  const camPos = new THREE.Vector3(28, 22, 64);
  const camTarget = new THREE.Vector3(0, 32, 0);
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let yaw = 0.4;
  let pitch = -0.15;
  let dist = 70;

  const syncSphericalFromCam = () => {
    const dx = camPos.x - camTarget.x;
    const dy = camPos.y - camTarget.y;
    const dz = camPos.z - camTarget.z;
    dist = Math.max(18, Math.min(140, Math.hypot(dx, dy, dz)));
    yaw = Math.atan2(dx, dz);
    pitch = Math.asin(THREE.MathUtils.clamp(dy / dist, -0.9, 0.9));
  };
  syncSphericalFromCam();

  const onPointerDown = (e: PointerEvent) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    cameraGoalRef.current.active = false;
    cameraGoalRef.current.manualOverride = true;
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    yaw -= dx * 0.006;
    pitch = THREE.MathUtils.clamp(pitch + dy * 0.005, -0.55, 0.95);
    camPos.set(
      camTarget.x + dist * Math.cos(pitch) * Math.sin(yaw),
      camTarget.y + dist * Math.sin(pitch),
      camTarget.z + dist * Math.cos(pitch) * Math.cos(yaw)
    );
  };
  const onPointerUp = () => {
    dragging = false;
  };
  const onWheel = (e: WheelEvent) => {
    cameraGoalRef.current.active = false;
    cameraGoalRef.current.manualOverride = true;
    dist = THREE.MathUtils.clamp(dist + e.deltaY * 0.05, 18, 140);
    camPos.set(
      camTarget.x + dist * Math.cos(pitch) * Math.sin(yaw),
      camTarget.y + dist * Math.sin(pitch),
      camTarget.z + dist * Math.cos(pitch) * Math.cos(yaw)
    );
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: true });

  // 3D Starfield in spherical sky coordinates so stars parallax when camera orbits!
  const stars = Array.from({ length: 260 }, (_, i) => {
    const h1 = Math.sin(i * 17.13) * 43758.5453;
    const h2 = Math.sin(i * 41.77) * 23421.631;
    const h3 = Math.sin(i * 93.11) * 12345.678;
    const theta = (h1 - Math.floor(h1)) * Math.PI * 2;
    const phi = Math.acos((h2 - Math.floor(h2)) * 0.85 + 0.12);
    const rad = 180;
    return {
      x: rad * Math.sin(phi) * Math.cos(theta),
      y: rad * Math.cos(phi),
      z: rad * Math.sin(phi) * Math.sin(theta),
      size: 0.9 + (h3 - Math.floor(h3)) * 1.4,
      phase: i * 0.7,
    };
  });

  const towers = [
    { x: -92, z: -102, w: 12, h: 36 },
    { x: -74, z: -108, w: 14, h: 52 },
    { x: -55, z: -98, w: 11, h: 31 },
    { x: -36, z: -112, w: 15, h: 64 },
    { x: -16, z: -104, w: 12, h: 42 },
    { x: 14, z: -108, w: 14, h: 56 },
    { x: 35, z: -98, w: 11, h: 34 },
    { x: 54, z: -114, w: 16, h: 68 },
    { x: 76, z: -102, w: 13, h: 46 },
    { x: 96, z: -96, w: 12, h: 38 },
  ];

  // 720 Drone buffers + 3D motion trail ring buffer
  const curPos = new Float32Array(DRONE_COUNT * 3);
  const curVel = new Float32Array(DRONE_COUNT * 3);
  const targetPos = new Float32Array(DRONE_COUNT * 3);
  const curCol = new Float32Array(DRONE_COUNT * 3);
  const targetCol = new Float32Array(DRONE_COUNT * 3);
  const trailHistory = new Float32Array(DRONE_COUNT * TRAIL_STEPS * 3);

  // Pre-allocated sort array for depth-sorted 3D painter's order (Zero GC)
  const sortItems = Array.from({ length: DRONE_COUNT }, (_, i) => ({
    idx: i,
    sx: 0,
    sy: 0,
    cz: 0,
    scale: 0,
  }));

  for (let i = 0; i < DRONE_COUNT; i++) {
    const col = i % 36;
    const row = Math.floor(i / 36);
    const ix = (col - 17.5) * 0.72;
    const iy = 1.2 + (i % 3) * 0.12;
    const iz = (row - 9.5) * 0.78;
    curPos[i * 3] = ix;
    curPos[i * 3 + 1] = iy;
    curPos[i * 3 + 2] = iz;
    curCol[i * 3] = 1.0;
    curCol[i * 3 + 1] = 0.78;
    curCol[i * 3 + 2] = 0.3;
    for (let s = 0; s < TRAIL_STEPS; s++) {
      const hIdx = (i * TRAIL_STEPS + s) * 3;
      trailHistory[hIdx] = ix;
      trailHistory[hIdx + 1] = iy;
      trailHistory[hIdx + 2] = iz;
    }
  }

  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const rel = new THREE.Vector3();

  function project(
    wx: number,
    wy: number,
    wz: number
  ): { sx: number; sy: number; cz: number; scale: number } | null {
    rel.set(wx - camPos.x, wy - camPos.y, wz - camPos.z);
    const cz = rel.dot(forward);
    if (cz <= 1.2) return null;
    const cx = rel.dot(right);
    const cy = rel.dot(up);
    const fovScale = (height * 0.5) / Math.tan((52 * Math.PI) / 360);
    return {
      sx: width * 0.5 + (cx / cz) * fovScale,
      sy: height * 0.5 - (cy / cz) * fovScale,
      cz,
      scale: fovScale / cz,
    };
  }

  let frameId = 0;
  let disposed = false;
  let simTime = 0;
  let lastNow = performance.now();
  let trailTick = 0;

  function renderFrame() {
    if (disposed) return;
    const now = performance.now();
    const rawDt = (now - lastNow) * 0.001;
    lastNow = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    const {
      formation: curFormation,
      dimensionMode: dimMode,
      autoVideoChoreo: syncToVideoTimeline,
      isPlaying: playing,
      videoVisualSync: useVideoVisual,
      cameraPreset: activeCamPreset,
      onAudioEnergy: energyCb,
    } = stateRef.current;

    if (playing) simTime += dt;

    // Continuous 3D orbital parallax or smooth preset transition
    if (
      activeCamPreset === 'orbit3d' &&
      !cameraGoalRef.current.manualOverride &&
      !cameraGoalRef.current.active
    ) {
      const orbitAngle = simTime * 0.24 + 0.4;
      const orbitRadius = 68;
      const gx = Math.sin(orbitAngle) * orbitRadius;
      const gz = Math.cos(orbitAngle) * orbitRadius;
      const gy = 20 + Math.sin(simTime * 0.35) * 7;
      camPos.x = THREE.MathUtils.damp(camPos.x, gx, 2.2, dt);
      camPos.y = THREE.MathUtils.damp(camPos.y, gy, 2.2, dt);
      camPos.z = THREE.MathUtils.damp(camPos.z, gz, 2.2, dt);
      camTarget.x = THREE.MathUtils.damp(camTarget.x, 0, 2.2, dt);
      camTarget.y = THREE.MathUtils.damp(camTarget.y, 32, 2.2, dt);
      camTarget.z = THREE.MathUtils.damp(camTarget.z, 0, 2.2, dt);
      syncSphericalFromCam();
    } else if (cameraGoalRef.current.active) {
      const g = cameraGoalRef.current;
      camPos.x = THREE.MathUtils.damp(camPos.x, g.pos.x, 3.6, dt);
      camPos.y = THREE.MathUtils.damp(camPos.y, g.pos.y, 3.6, dt);
      camPos.z = THREE.MathUtils.damp(camPos.z, g.pos.z, 3.6, dt);
      camTarget.x = THREE.MathUtils.damp(camTarget.x, g.target.x, 3.6, dt);
      camTarget.y = THREE.MathUtils.damp(camTarget.y, g.target.y, 3.6, dt);
      camTarget.z = THREE.MathUtils.damp(camTarget.z, g.target.z, 3.6, dt);
      syncSphericalFromCam();
      if (camPos.distanceTo(g.pos) < 0.2 && camTarget.distanceTo(g.target) < 0.2) {
        g.active = false;
      }
    }

    forward.subVectors(camTarget, camPos).normalize();
    right.crossVectors(forward, worldUp).normalize();
    up.crossVectors(right, forward).normalize();

    const videoTime = soundtrack.getCurrentTime();
    const effectiveFormation = syncToVideoTimeline
      ? getActForVideoTime(videoTime)
      : curFormation;

    const bands = soundtrack.getAudioBands(simTime);
    if (energyCb) energyCb(bands.overall);

    if (useVideoVisual) {
      computeVideoTargets(
        soundtrack.getVideoSamplePoints(),
        dimMode,
        simTime,
        bands.bass,
        bands.beat,
        targetPos,
        targetCol
      );
    } else {
      computeFormationTargets(
        effectiveFormation,
        dimMode,
        simTime,
        bands.bass,
        bands.mid,
        bands.treble,
        bands.beat,
        targetPos,
        targetCol
      );
    }

    const stiffness = 22.0;
    const damping = 7.4;
    const colLerp = 1 - Math.exp(-8.5 * dt);
    const pushTrail = trailTick++ % 2 === 0;

    for (let i = 0; i < DRONE_COUNT; i++) {
      const idx = i * 3;
      const ax = (targetPos[idx] - curPos[idx]) * stiffness - curVel[idx] * damping;
      const ay = (targetPos[idx + 1] - curPos[idx + 1]) * stiffness - curVel[idx + 1] * damping;
      const az = (targetPos[idx + 2] - curPos[idx + 2]) * stiffness - curVel[idx + 2] * damping;

      curVel[idx] += ax * dt;
      curVel[idx + 1] += ay * dt;
      curVel[idx + 2] += az * dt;

      curPos[idx] += curVel[idx] * dt;
      curPos[idx + 1] += curVel[idx + 1] * dt;
      curPos[idx + 2] += curVel[idx + 2] * dt;

      curCol[idx] += (targetCol[idx] - curCol[idx]) * colLerp;
      curCol[idx + 1] += (targetCol[idx + 1] - curCol[idx + 1]) * colLerp;
      curCol[idx + 2] += (targetCol[idx + 2] - curCol[idx + 2]) * colLerp;

      if (pushTrail) {
        const base = i * TRAIL_STEPS * 3;
        for (let s = TRAIL_STEPS - 1; s > 0; s--) {
          trailHistory[base + s * 3] = trailHistory[base + (s - 1) * 3];
          trailHistory[base + s * 3 + 1] = trailHistory[base + (s - 1) * 3 + 1];
          trailHistory[base + s * 3 + 2] = trailHistory[base + (s - 1) * 3 + 2];
        }
        trailHistory[base] = curPos[idx];
        trailHistory[base + 1] = curPos[idx + 1];
        trailHistory[base + 2] = curPos[idx + 2];
      }
    }

    // Begin 3D-Projected 2D Canvas Frame
    ctx.save();
    ctx.scale(dpr, dpr);

    // Horizon line derived from camera pitch
    const horizonProj = project(
      camPos.x + forward.x * 160,
      0,
      camPos.z + forward.z * 160
    );
    const horizonY = horizonProj
      ? THREE.MathUtils.clamp(horizonProj.sy, height * 0.35, height * 0.88)
      : height * 0.72;

    // 1. Night sky gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    skyGrad.addColorStop(0, '#030610');
    skyGrad.addColorStop(0.65, '#070e22');
    skyGrad.addColorStop(1, '#0d1936');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, horizonY);

    // 2. Dark reflective harbor water
    const waterGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    waterGrad.addColorStop(0, '#070e20');
    waterGrad.addColorStop(1, '#03050c');
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, horizonY, width, height - horizonY);

    // 3. 3D Parallax Starfield
    for (const s of stars) {
      const sp = project(s.x, s.y, s.z);
      if (!sp || sp.sy > horizonY) continue;
      const alpha = 0.35 + 0.45 * Math.sin(simTime * 1.8 + s.phase);
      ctx.fillStyle = `rgba(219, 234, 254, ${alpha.toFixed(2)})`;
      ctx.fillRect(sp.sx, sp.sy, s.size, s.size);
    }

    // 4. 3D Perspective Harbor Water Grid & Launch Barge
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)';
    ctx.lineWidth = 1;
    for (let gx = -60; gx <= 60; gx += 15) {
      const a = project(gx, 0, -60);
      const b = project(gx, 0, 60);
      if (a && b) {
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
      }
    }
    for (let gz = -60; gz <= 60; gz += 15) {
      const a = project(-60, 0, gz);
      const b = project(60, 0, gz);
      if (a && b) {
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
      }
    }

    // Launch barge outline in 3D center
    const bCorners = [
      project(-14, 0.5, -9),
      project(14, 0.5, -9),
      project(14, 0.5, 9),
      project(-14, 0.5, 9),
    ];
    if (bCorners.every(Boolean)) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(bCorners[0]!.sx, bCorners[0]!.sy);
      ctx.lineTo(bCorners[1]!.sx, bCorners[1]!.sy);
      ctx.lineTo(bCorners[2]!.sx, bCorners[2]!.sy);
      ctx.lineTo(bCorners[3]!.sx, bCorners[3]!.sy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 5. Distant illuminated skyline silhouettes
    for (const t of towers) {
      const pBase = project(t.x, 0, t.z);
      const pTop = project(t.x, t.h, t.z);
      if (!pBase || !pTop) continue;
      const tw = t.w * pBase.scale;
      const th = Math.max(8, pBase.sy - pTop.sy);
      ctx.fillStyle = '#070b17';
      ctx.fillRect(pBase.sx - tw * 0.5, pTop.sy, tw, th);
      ctx.fillStyle = 'rgba(251, 191, 36, 0.24)';
      for (let wy = pTop.sy + 6; wy < pBase.sy - 6; wy += 8) {
        for (let wx = pBase.sx - tw * 0.35; wx < pBase.sx + tw * 0.35; wx += 6) {
          if (Math.sin(wx * 13 + wy * 7) > 0.35) {
            ctx.fillRect(wx, wy, 2.5, 3);
          }
        }
      }
      if (t.h > 48) {
        ctx.fillStyle = '#f43f5e';
        ctx.beginPath();
        ctx.arc(pBase.sx, pTop.sy - 4, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 6. Sweeping harbor searchlights
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const b1 = project(-46, 0.5, -32);
    const b2 = project(46, 0.5, -32);
    for (const [idx, b] of [b1, b2].entries()) {
      if (!b) continue;
      const sway = Math.sin(simTime * 0.4 + idx * 1.2) * 90;
      const beamGrad = ctx.createLinearGradient(b.sx, b.sy, b.sx + sway, 0);
      beamGrad.addColorStop(0, 'rgba(56, 189, 248, 0.08)');
      beamGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(b.sx - 6, b.sy);
      ctx.lineTo(b.sx + sway - 45, 0);
      ctx.lineTo(b.sx + sway + 45, 0);
      ctx.lineTo(b.sx + 6, b.sy);
      ctx.closePath();
      ctx.fill();
    }

    // 7. Depth-Sort all 720 Drones back-to-front for crisp 3D depth occlusion & perspective trails
    for (let i = 0; i < DRONE_COUNT; i++) {
      const idx = i * 3;
      const p = project(curPos[idx], curPos[idx + 1], curPos[idx + 2]);
      const item = sortItems[i];
      item.idx = i;
      if (!p) {
        item.cz = -1e9;
        item.sx = 0;
        item.sy = 0;
        item.scale = 0;
      } else {
        item.sx = p.sx;
        item.sy = p.sy;
        item.cz = p.cz;
        item.scale = p.scale;
      }
    }

    sortItems.sort((a, b) => b.cz - a.cz);

    for (let k = 0; k < DRONE_COUNT; k++) {
      const item = sortItems[k];
      if (item.cz <= 1.2) continue;
      const i = item.idx;
      const idx = i * 3;

      const depthFactor = THREE.MathUtils.clamp(1.18 - item.cz / 135, 0.38, 1.08);
      const r = Math.max(0, Math.min(255, Math.floor(curCol[idx] * 255)));
      const g = Math.max(0, Math.min(255, Math.floor(curCol[idx + 1] * 255)));
      const b = Math.max(0, Math.min(255, Math.floor(curCol[idx + 2] * 255)));

      // Draw crisp 3D motion trail only when moving fast during transitions
      const hBase = i * TRAIL_STEPS * 3;
      const tailPt = project(
        trailHistory[hBase + (TRAIL_STEPS - 1) * 3],
        trailHistory[hBase + (TRAIL_STEPS - 1) * 3 + 1],
        trailHistory[hBase + (TRAIL_STEPS - 1) * 3 + 2]
      );
      if (tailPt) {
        const dx = item.sx - tailPt.sx;
        const dy = item.sy - tailPt.sy;
        if (dx * dx + dy * dy > 7.5) {
          ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(0.28 * depthFactor).toFixed(2)})`;
          ctx.lineWidth = Math.max(0.7, Math.min(1.8, item.scale * 0.11));
          ctx.beginPath();
          ctx.moveTo(tailPt.sx, tailPt.sy);
          ctx.lineTo(item.sx, item.sy);
          ctx.stroke();
        }
      }

      // Tight, crisp pinpoint drone optics (zero blurry wash)
      const haloRadius = THREE.MathUtils.clamp(
        item.scale * (0.36 + bands.beat * 0.18),
        2.2,
        6.8
      );
      const coreRadius = THREE.MathUtils.clamp(
        item.scale * (0.14 + bands.beat * 0.04),
        1.0,
        2.6
      );

      // Subtle tight colored aura
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(0.22 * depthFactor).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(item.sx, item.sy, haloRadius, 0, Math.PI * 2);
      ctx.fill();

      // Foreground quadcopter rotor cross-tick when zoomed close
      if (item.scale > 13) {
        const arm = Math.min(5.5, item.scale * 0.28);
        ctx.strokeStyle = `rgba(148, 163, 184, ${(0.4 * depthFactor).toFixed(2)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(item.sx - arm, item.sy - arm * 0.45);
        ctx.lineTo(item.sx + arm, item.sy + arm * 0.45);
        ctx.moveTo(item.sx - arm, item.sy + arm * 0.45);
        ctx.lineTo(item.sx + arm, item.sy - arm * 0.45);
        ctx.stroke();
      }

      // Razor-sharp inner LED core
      ctx.fillStyle = `rgba(${Math.min(255, r + 55)}, ${Math.min(255, g + 55)}, ${Math.min(255, b + 55)}, ${(0.96 * depthFactor).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(item.sx, item.sy, coreRadius, 0, Math.PI * 2);
      ctx.fill();

      // Crisp reflection shimmer on harbor water below horizon
      if (i % 4 === 0 && item.sy < horizonY) {
        const reflY = horizonY + (horizonY - item.sy) * 0.36;
        if (reflY < height) {
          const waveX = Math.sin(simTime * 2.5 + i) * 2.5;
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(0.1 * depthFactor).toFixed(2)})`;
          ctx.fillRect(item.sx + waveX - 3, reflY, 6, 1.5);
        }
      }
    }

    ctx.restore();
    ctx.restore();

    frameId = requestAnimationFrame(renderFrame);
  }

  renderFrame();

  return () => {
    disposed = true;
    cancelAnimationFrame(frameId);
    window.removeEventListener('resize', resize);
    canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('wheel', onWheel);
    if (canvas.parentNode === container) {
      container.removeChild(canvas);
    }
  };
}
