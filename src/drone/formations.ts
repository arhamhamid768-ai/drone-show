export const DRONE_COUNT = 720;

export const ATTACHED_VIDEO_URL =
  '/assets/aistudio/Je_tu_akhiyan_de_samne_nii_rehna____Biba_Sada_song_edit__Aesthetic_edits___shorts__sad__bibasada_-_Arishhh__1080p__h264__39106d42.mp4';

export type DimensionMode = '3D' | '4D';

export type FormationId =
  | 'moon_palms'
  | 'akhiyan_eye'
  | 'indigo_crescent'
  | 'clay_heart'
  | 'moon_finale'
  | 'tesseract_4d'
  | 'galaxy';

export interface FormationMeta {
  id: FormationId;
  index: string;
  name: string;
  subtitle: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  accentHex: string;
}

export const FORMATIONS: FormationMeta[] = [
  {
    id: 'moon_palms',
    index: '01',
    name: 'Moonlit Palms',
    subtitle: 'Crisp 3D full moon sphere & swaying palm silhouettes',
    startSec: 0,
    endSec: 7.4,
    durationSec: 7.4,
    accentHex: '#FBBF24',
  },
  {
    id: 'akhiyan_eye',
    index: '02',
    name: 'Akhiyan De Samne',
    subtitle: 'Luminous 3D eye with a human silhouette standing before it',
    startSec: 7.4,
    endSec: 15.4,
    durationSec: 8.0,
    accentHex: '#38BDF8',
  },
  {
    id: 'indigo_crescent',
    index: '03',
    name: 'Indigo Crescent',
    subtitle: 'Dusk crescent moon above the watching eye & silhouette',
    startSec: 15.4,
    endSec: 22.4,
    durationSec: 7.0,
    accentHex: '#93C5FD',
  },
  {
    id: 'clay_heart',
    index: '04',
    name: 'Mitti Da Khilona',
    subtitle: 'Beat-pulsing 3D heart, shockwaves & shattering clay shards',
    startSec: 22.4,
    endSec: 32.3,
    durationSec: 9.9,
    accentHex: '#FB7185',
  },
  {
    id: 'moon_finale',
    index: '05',
    name: 'Dil Mod De',
    subtitle: '3D celestial moon sphere, heart & ascending embers',
    startSec: 32.3,
    endSec: 37.1,
    durationSec: 4.8,
    accentHex: '#F59E0B',
  },
  {
    id: 'tesseract_4d',
    index: '06',
    name: '4D Tesseract',
    subtitle: 'Rotating 4D hypercube projected into 3D space',
    startSec: 0,
    endSec: 16,
    durationSec: 16,
    accentHex: '#A855F7',
  },
  {
    id: 'galaxy',
    index: '07',
    name: 'Spiral Galaxy',
    subtitle: 'Three-arm 3D cosmic vortex in sapphire & gold',
    startSec: 0,
    endSec: 16,
    durationSec: 16,
    accentHex: '#38BDF8',
  },
];

export const VIDEO_ACTS = FORMATIONS.slice(0, 5);

export interface LyricCue {
  start: number;
  end: number;
  text: string;
}

export const VIDEO_LYRICS: LyricCue[] = [
  { start: 0.1, end: 3.6, text: 'Je sang mere vi tu kalle dukh sehna' },
  { start: 3.6, end: 7.35, text: 'Te biba sada dil mod de' },
  { start: 7.4, end: 11.4, text: 'Je tu akhiyan de samne nii rehna' },
  { start: 11.4, end: 15.35, text: 'Te biba sada dil mod de' },
  { start: 15.4, end: 19.3, text: 'Je tu akhiyan de samne nii rehna' },
  { start: 19.3, end: 22.35, text: 'Te biba sada dil mod de' },
  { start: 22.4, end: 27.9, text: 'Ohh, dil sada naiyo mitti da khilona' },
  { start: 27.9, end: 32.3, text: 'Dil sada naiyo mitti da khilona' },
  { start: 32.3, end: 37.1, text: 'Te biba sada dil mod de' },
];

export function getActForVideoTime(t: number): FormationId {
  for (const act of VIDEO_ACTS) {
    if (t >= act.startSec && t < act.endSec) {
      return act.id;
    }
  }
  return 'moon_finale';
}

export function getLyricForVideoTime(t: number): string {
  for (const cue of VIDEO_LYRICS) {
    if (t >= cue.start && t <= cue.end) {
      return cue.text;
    }
  }
  return '';
}

function hash(i: number, salt: number): number {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const HYPERCUBE_VERTS: Array<[number, number, number, number]> = [];
for (let i = 0; i < 16; i++) {
  HYPERCUBE_VERTS.push([
    i & 1 ? 1 : -1,
    i & 2 ? 1 : -1,
    i & 4 ? 1 : -1,
    i & 8 ? 1 : -1,
  ]);
}
const HYPERCUBE_EDGES: Array<[number, number]> = [];
for (let a = 0; a < 16; a++) {
  for (let b = a + 1; b < 16; b++) {
    const diff = a ^ b;
    if (diff === 1 || diff === 2 || diff === 4 || diff === 8) {
      HYPERCUBE_EDGES.push([a, b]);
    }
  }
}

function project4D(
  x: number,
  y: number,
  z: number,
  w: number,
  angleXW: number,
  angleYW: number,
  dist4D = 62
): [number, number, number] {
  const cos1 = Math.cos(angleXW);
  const sin1 = Math.sin(angleXW);
  const x1 = x * cos1 - w * sin1;
  const w1 = x * sin1 + w * cos1;

  const cos2 = Math.cos(angleYW);
  const sin2 = Math.sin(angleYW);
  const y1 = y * cos2 - w1 * sin2;
  const w2 = y * sin2 + w1 * cos2;

  const factor = dist4D / Math.max(22, dist4D - w2);
  return [x1 * factor, y1 * factor, z * factor];
}

export function computeFormationTargets(
  id: FormationId,
  dimensionMode: DimensionMode,
  time: number,
  bass: number,
  mid: number,
  treble: number,
  beat: number,
  outPositions: Float32Array,
  outColors: Float32Array
): void {
  const centerY = 33;
  const is4D = dimensionMode === '4D';

  for (let i = 0; i < DRONE_COUNT; i++) {
    const idx = i * 3;
    const r1 = hash(i, 1);
    const r2 = hash(i, 2);
    const r3 = hash(i, 3);

    let x = 0;
    let y = 0;
    let z = 0;
    let w = 0;
    let cr = 1;
    let cg = 0.8;
    let cb = 0.3;

    if (id === 'moon_palms') {
      if (i < 240) {
        // Crisp 3D Fibonacci moon sphere pulsing gently with vocals/bass
        const fy = 1 - (i / 239) * 2;
        const radAtY = Math.sqrt(Math.max(0, 1 - fy * fy));
        const theta = i * 2.39996 + time * 0.2;
        const sphereR = 7.4 + beat * 1.15 + mid * 0.6;
        x = Math.cos(theta) * radAtY * sphereR;
        y = 6 + fy * sphereR;
        z = Math.sin(theta) * radAtY * sphereR;
        w = Math.sin(time * 0.9 + fy * 2) * 3.5;
        cr = 1.0;
        cg = 0.93;
        cb = 0.72;
      } else if (i < 390) {
        // Sharp tilted orbital rings around the moon
        const hi = i - 240;
        const ring = hi % 2;
        const angle = (hi / 150) * Math.PI * 2 + time * (ring === 0 ? 0.38 : -0.3);
        const ringR = 13.5 + (ring === 0 ? 0 : 2.8) + beat * 1.2;
        const rx = Math.cos(angle) * ringR;
        const rz = Math.sin(angle) * ringR;
        const tilt = ring === 0 ? 0.52 : -0.58;
        x = rx;
        y = 6 + rz * Math.sin(tilt);
        z = rz * Math.cos(tilt);
        w = Math.cos(angle * 2 + time) * 4.5;
        cr = 1.0;
        cg = 0.82;
        cb = 0.42 + treble * 0.28;
      } else {
        // Clean 3D swaying palm fronds framing the harbor sky
        const pi = i - 390;
        const cluster = pi % 6;
        const local = Math.floor(pi / 6);
        const frond = local % 5;
        const ft = Math.floor(local / 5) / 11;
        const baseAngle = (cluster / 6) * Math.PI * 2 + time * 0.06;
        const ringDist = 23;
        const sway = Math.sin(time * 1.5 + frond + cluster + beat * 0.6) * (0.6 + ft * 1.4);

        const frondAngle = baseAngle + (frond - 2) * 0.22;
        const reach = ft * 10.5;
        x = Math.cos(baseAngle) * ringDist + Math.cos(frondAngle) * reach + sway;
        z = Math.sin(baseAngle) * ringDist + Math.sin(frondAngle) * reach;
        y = -18 + Math.sin(ft * Math.PI * 0.78) * 14.5 - ft * ft * 3.5;
        w = (ft - 0.5) * 5;
        cr = 0.25 + ft * 0.35;
        cg = 0.65 + ft * 0.24;
        cb = 0.75 + treble * 0.2;
      }
    } else if (id === 'akhiyan_eye') {
      // Act 02 ("Je tu akhiyan de samne nii rehna"): Giant glowing 3D Eye + a Person standing right in front of it
      const blinkWave = Math.pow(Math.max(0, Math.sin(time * 0.95)), 16);
      const lidOpen = 1 - blinkWave * 0.72;
      const eyeCenterY = 5.5;
      const eyeZ = -6;

      if (i < 430) {
        // --- PART 1: LUMINOUS 3D EYE (0..429) ---
        if (i < 130) {
          // Upper almond eyelid arch + delicate upper lashes
          const t = i / 129;
          const ex = (t - 0.5) * 34; // -17 .. +17
          const arch = Math.cos((ex / 17) * (Math.PI * 0.5));
          const isLash = i % 9 === 0 && t > 0.15 && t < 0.85;
          x = ex;
          y = eyeCenterY + arch * 8.2 * lidOpen + (isLash ? 1.8 : 0);
          z = eyeZ - (ex / 17) * (ex / 17) * 3.2;
          w = Math.sin(t * Math.PI) * 3;
          cr = 0.88;
          cg = 0.95;
          cb = 1.0;
        } else if (i < 240) {
          // Lower almond eyelid arch
          const t = (i - 130) / 109;
          const ex = (t - 0.5) * 34;
          const arch = Math.cos((ex / 17) * (Math.PI * 0.5));
          x = ex;
          y = eyeCenterY - arch * 7.4 * lidOpen;
          z = eyeZ - (ex / 17) * (ex / 17) * 3.2;
          w = -Math.sin(t * Math.PI) * 3;
          cr = 0.72;
          cg = 0.88;
          cb = 1.0;
        } else if (i < 375) {
          // Radial 3D Iris (electric sapphire-cyan outer ring + golden inner halo)
          const ii = i - 240;
          const angle = (ii / 135) * Math.PI * 2 + time * 0.18;
          const ringFrac = (ii % 3) / 2;
          const irisR = (2.7 + ringFrac * 3.4) * (1 + beat * 0.12);
          x = Math.cos(angle) * irisR;
          y = eyeCenterY + Math.sin(angle) * irisR * Math.min(1, lidOpen * 1.15);
          z = eyeZ + 0.8;
          w = Math.sin(angle * 2) * 4;
          if (ringFrac < 0.5) {
            cr = 0.25;
            cg = 0.85 + beat * 0.15;
            cb = 1.0;
          } else {
            cr = 0.45;
            cg = 0.72;
            cb = 1.0;
          }
        } else {
          // Bright Pupil + sharp upper-right eye catchlight glint
          const pi = i - 375;
          if (pi < 40) {
            const angle = (pi / 40) * Math.PI * 2;
            const pr = 1.1 + (pi % 2) * 0.65;
            x = Math.cos(angle) * pr;
            y = eyeCenterY + Math.sin(angle) * pr * lidOpen;
            z = eyeZ + 1.2;
            cr = 0.95;
            cg = 0.68;
            cb = 1.0;
          } else {
            // Crisp white catchlight glint on the iris/pupil
            const gi = pi - 40;
            const angle = (gi / 15) * Math.PI * 2;
            const gr = 0.75;
            x = 2.0 + Math.cos(angle) * gr;
            y = eyeCenterY + 2.0 * lidOpen + Math.sin(angle) * gr;
            z = eyeZ + 1.6;
            cr = 1.0;
            cg = 1.0;
            cb = 1.0;
          }
        }
      } else {
        // --- PART 2: PERSON ("INSAAN") STANDING RIGHT IN FRONT OF THE EYE (430..719) ---
        const pi = i - 430; // 290 drones
        const personZ = 10.5; // Clearly in front (+Z) of the Eye at -6
        const swayX = Math.sin(time * 0.9) * 0.45;
        const baseY = -12.5;

        if (pi < 55) {
          // Head sphere
          const fy = 1 - (pi / 54) * 2;
          const radAtY = Math.sqrt(Math.max(0, 1 - fy * fy));
          const theta = pi * 2.39996;
          const hr = 2.15;
          x = swayX + Math.cos(theta) * radAtY * hr;
          y = baseY + 14.8 + fy * hr;
          z = personZ + Math.sin(theta) * radAtY * hr;
        } else if (pi < 155) {
          // Neck & Torso (shoulders tapering neatly to waist)
          const ti = pi - 55;
          const row = Math.floor(ti / 10); // 0..9
          const col = (ti % 10) / 9; // 0..1
          const ty = row / 9; // 0=waist, 1=shoulders
          const halfW = 1.8 + ty * 1.45;
          const angle = col * Math.PI * 2;
          x = swayX + Math.cos(angle) * halfW;
          y = baseY + 7.2 + ty * 5.2;
          z = personZ + Math.sin(angle) * (0.9 + ty * 0.45);
        } else if (pi < 205) {
          // Left & Right Arms (gently extended/wistful stance)
          const ai = pi - 155;
          const side = ai % 2 === 0 ? -1 : 1;
          const at = Math.floor(ai / 2) / 24;
          const raise = Math.sin(time * 1.4 + beat * 0.5) * 0.35;
          x = swayX + side * (3.1 + at * 1.45);
          y = baseY + 12.1 - at * 5.4 + at * raise;
          z = personZ + at * 1.1;
        } else if (pi < 255) {
          // Left & Right Standing Legs
          const li = pi - 205;
          const side = li % 2 === 0 ? -1 : 1;
          const lt = Math.floor(li / 2) / 24;
          x = swayX + side * (0.95 + lt * 0.45);
          y = baseY + 7.1 - lt * 7.1;
          z = personZ + (r1 - 0.5) * 0.7;
        } else {
          // Grounded luminous aura ring beneath the person's feet
          const gi = pi - 255;
          const angle = (gi / 35) * Math.PI * 2 + time * 0.4;
          const gr = 4.2 + beat * 0.9;
          x = swayX + Math.cos(angle) * gr;
          y = baseY - 0.2;
          z = personZ + Math.sin(angle) * gr;
        }

        // Warm golden-amber human silhouette contrasting sharply against the cool cyan-blue Eye
        w = 4;
        cr = 1.0;
        cg = 0.78 + beat * 0.16;
        cb = 0.34;
      }
    } else if (id === 'indigo_crescent') {
      // Act 03: Indigo Crescent Moon above + watching Eye & Person silhouette below
      if (i < 190) {
        // Sharp 3D crescent moon high in the indigo dusk sky
        const t = i / 189;
        const theta = -Math.PI * 0.65 + t * Math.PI * 1.45;
        const thickness = Math.sin(t * Math.PI) * 1.5;
        const rad = 7.2 + (r1 - 0.5) * thickness + beat * 0.45;
        x = -12 + Math.cos(theta) * rad;
        y = 14 + Math.sin(theta) * rad;
        z = -10 + (r2 - 0.5) * 1.8;
        cr = 0.96;
        cg = 0.98;
        cb = 1.0;
      } else if (i < 460) {
        // Glowing Eye in deep indigo-cyan gazing at the person
        const ei = i - 190;
        const eyeY = 2.5;
        const eyeZ = -5;
        if (ei < 160) {
          const upper = ei < 80;
          const t = (ei % 80) / 79;
          const ex = (t - 0.5) * 26;
          const arch = Math.cos((ex / 13) * (Math.PI * 0.5));
          x = ex;
          y = eyeY + (upper ? 6.0 : -5.4) * arch;
          z = eyeZ - (ex / 13) * (ex / 13) * 2.2;
          cr = 0.58;
          cg = 0.86;
          cb = 1.0;
        } else {
          const ii = ei - 160;
          const angle = (ii / 110) * Math.PI * 2 + time * 0.25;
          const irisR = (2.2 + (ii % 3) * 1.1) * (1 + beat * 0.14);
          x = Math.cos(angle) * irisR;
          y = eyeY + Math.sin(angle) * irisR;
          z = eyeZ + 0.6;
          cr = 0.38;
          cg = 0.78 + beat * 0.2;
          cb = 1.0;
        }
      } else if (i < 630) {
        // Person standing in front of the Eye under the crescent moon
        const pi = i - 460; // 170 drones
        const personZ = 9.5;
        const baseY = -12.5;
        if (pi < 38) {
          const fy = 1 - (pi / 37) * 2;
          const radAtY = Math.sqrt(Math.max(0, 1 - fy * fy));
          const theta = pi * 2.39996;
          x = Math.cos(theta) * radAtY * 1.9;
          y = baseY + 13.5 + fy * 1.9;
          z = personZ + Math.sin(theta) * radAtY * 1.9;
        } else if (pi < 105) {
          const ti = pi - 38;
          const ty = Math.floor(ti / 7) / 9;
          const angle = ((ti % 7) / 7) * Math.PI * 2;
          const halfW = 1.5 + ty * 1.25;
          x = Math.cos(angle) * halfW;
          y = baseY + 6.5 + ty * 4.8;
          z = personZ + Math.sin(angle) * 1.0;
        } else if (pi < 138) {
          const ai = pi - 105;
          const side = ai % 2 === 0 ? -1 : 1;
          const at = Math.floor(ai / 2) / 16;
          x = side * (2.7 + at * 1.2);
          y = baseY + 11.1 - at * 4.8;
          z = personZ + at * 0.8;
        } else {
          const li = pi - 138;
          const side = li % 2 === 0 ? -1 : 1;
          const lt = Math.floor(li / 2) / 15;
          x = side * (0.85 + lt * 0.35);
          y = baseY + 6.4 - lt * 6.4;
          z = personZ;
        }
        cr = 1.0;
        cg = 0.76 + beat * 0.16;
        cb = 0.38;
      } else {
        // Twinkling dusk canopy stars
        const si = i - 630;
        const fy = 1 - (si / 89) * 2;
        const radAtY = Math.sqrt(Math.max(0, 1 - fy * fy));
        const theta = si * 2.39996 + time * 0.22;
        const rad = 23 + r1 * 6 + beat * 1.8;
        x = Math.cos(theta) * radAtY * rad;
        y = fy * rad * 0.8;
        z = Math.sin(theta) * radAtY * rad;
        const twinkle = 0.72 + beat * 0.28;
        cr = 0.65 * twinkle;
        cg = 0.84 * twinkle;
        cb = 1.0 * twinkle;
      }
    } else if (id === 'clay_heart') {
      // "Ohh, dil sada naiyo mitti da khilona" — crisp 3D beating ruby heart + shockwave + shattering outer clay shards
      const beatPulse = 1 + beat * 0.22 + bass * 0.1;

      if (i < 340) {
        // 4 structured front-to-back 3D heart contours for a razor-sharp solid heart
        const slice = i % 4;
        const perSlice = 85;
        const step = Math.floor(i / 4);
        const t = (step / perSlice) * Math.PI * 2;
        const depthOffsets = [-3.6, -1.2, 1.2, 3.6];
        const depthZ = depthOffsets[slice];
        const contourScale = (1.0 - Math.abs(depthZ) * 0.065) * beatPulse;

        x = 15.2 * Math.pow(Math.sin(t), 3) * contourScale;
        y =
          -1.5 +
          (12.2 * Math.cos(t) -
            4.7 * Math.cos(2 * t) -
            1.9 * Math.cos(3 * t) -
            Math.cos(4 * t)) *
            contourScale;
        z = depthZ * (1 + beat * 0.15);
        w = Math.sin(t * 2 + time * 1.4) * 4.0;

        const isOuterContour = slice === 1 || slice === 2;
        cr = 1.0;
        cg = (isOuterContour ? 0.26 : 0.42) + beat * 0.28;
        cb = (isOuterContour ? 0.44 : 0.56) + treble * 0.18;
      } else if (i < 460) {
        // Dual expanding heartbeat shockwave rings radiating outward on the beat
        const wi = i - 340;
        const ring = wi < 60 ? 0 : 1;
        const pt = ((wi % 60) / 60) * Math.PI * 2;
        const wavePhase = (time * 1.25 + ring * 0.5) % 1;
        const waveScale = (1.08 + wavePhase * 0.52 + beat * 0.12);

        x = 15.2 * Math.pow(Math.sin(pt), 3) * waveScale;
        y =
          -1.5 +
          (12.2 * Math.cos(pt) -
            4.7 * Math.cos(2 * pt) -
            1.9 * Math.cos(3 * pt) -
            Math.cos(4 * pt)) *
            waveScale;
        z = (ring === 0 ? 4.4 : -4.4) * (1 - wavePhase * 0.3);
        w = wavePhase * 5;

        const fade = 1.0 - wavePhase * 0.42;
        cr = 1.0 * fade;
        cg = (0.76 + beat * 0.2) * fade;
        cb = (0.58 + treble * 0.2) * fade;
      } else if (i < 600) {
        // Shattering outer "mitti" (terracotta clay) shards breaking off outside the unbroken heart
        const si = i - 460;
        const shardId = Math.floor(si / 14); // 10 cohesive clay shards
        const localIdx = si % 14;
        const shardAngle = (shardId / 10) * Math.PI * 2 + time * 0.22;
        const driftCycle = (time * 0.55 + shardId * 0.19) % 1;
        const shardDist = 20.5 + driftCycle * 7.5 + beat * 1.8;
        const spreadA = shardAngle + (localIdx % 5 - 2) * 0.045;
        const spreadY = ((Math.floor(localIdx / 5) - 1) * 1.35) + driftCycle * 6.5;

        x = Math.cos(spreadA) * shardDist;
        y = -2.0 + Math.sin(shardAngle * 2) * 7.5 + spreadY;
        z = Math.sin(spreadA) * shardDist * 0.65;
        w = Math.cos(shardAngle + time) * 4.5;

        cr = 1.0;
        cg = 0.52 + driftCycle * 0.36;
        cb = 0.16 + driftCycle * 0.32;
      } else {
        // Misty full moon sphere in upper-left corner matching the video shot
        const mi = i - 600;
        const fy = 1 - (mi / 119) * 2;
        const radAtY = Math.sqrt(Math.max(0, 1 - fy * fy));
        const theta = mi * 2.39996 + time * 0.25;
        const rad = 4.8 + beat * 0.55;
        x = -16 + Math.cos(theta) * radAtY * rad;
        y = 15 + fy * rad;
        z = -10 + Math.sin(theta) * radAtY * rad;
        w = Math.cos(time + fy) * 3.5;
        cr = 1.0;
        cg = 0.92;
        cb = 0.74;
      }
    } else if (id === 'moon_finale') {
      const beatScale = 1 + beat * 0.2 + bass * 0.08;
      if (i < 340) {
        const t = (i / 340) * Math.PI * 2;
        const phi = (r1 - 0.5) * Math.PI * 0.75;
        const depthMul = Math.cos(phi);
        const hx = 13.5 * Math.pow(Math.sin(t), 3) * beatScale * depthMul;
        const hy =
          (11 * Math.cos(t) -
            4.2 * Math.cos(2 * t) -
            1.7 * Math.cos(3 * t) -
            Math.cos(4 * t)) *
          beatScale;
        x = hx;
        y = -3 + hy;
        z = Math.sin(phi) * 6.5;
        w = Math.sin(t * 3 + time * 1.5) * 4.5;
        cr = 1.0;
        cg = 0.38 + beat * 0.25;
        cb = 0.52;
      } else if (i < 530) {
        const mi = i - 340;
        const fy = 1 - (mi / 189) * 2;
        const radAtY = Math.sqrt(Math.max(0, 1 - fy * fy));
        const theta = mi * 2.39996 + time * 0.28;
        const rad = 5.4 + beat * 1.0;
        x = Math.cos(theta) * radAtY * rad;
        y = 15 + fy * rad;
        z = Math.sin(theta) * radAtY * rad;
        w = Math.sin(time + mi * 0.1) * 3.5;
        cr = 1.0;
        cg = 0.95;
        cb = 0.78;
      } else {
        const ei = i - 530;
        const ft = (ei / 190 + time * 0.28) % 1;
        const angle = r1 * Math.PI * 2 + ft * Math.PI * 3 + time * 0.35;
        const spread = 13 + ft * 17 + beat * 2.5;
        x = Math.cos(angle) * spread;
        z = Math.sin(angle) * spread;
        y = -17 + ft * 36;
        w = Math.sin(ft * Math.PI * 2 + time) * 5;
        cr = 1.0;
        cg = 0.78 - ft * 0.25;
        cb = 0.3 + ft * 0.45;
      }
    } else if (id === 'tesseract_4d') {
      const size = 13.5 + beat * 2.5 + bass * 1.2;
      if (i < 576) {
        const edgeIdx = Math.floor(i / 18);
        const et = (i % 18) / 17;
        const [vaIdx, vbIdx] = HYPERCUBE_EDGES[edgeIdx];
        const va = HYPERCUBE_VERTS[vaIdx];
        const vb = HYPERCUBE_VERTS[vbIdx];

        x = (va[0] * (1 - et) + vb[0] * et) * size;
        y = (va[1] * (1 - et) + vb[1] * et) * size;
        z = (va[2] * (1 - et) + vb[2] * et) * size;
        w = (va[3] * (1 - et) + vb[3] * et) * size;

        const wNorm = (w / size + 1) * 0.5;
        cr = 0.35 + wNorm * 0.65;
        cg = 0.45 + (1 - wNorm) * 0.5;
        cb = 1.0;
      } else {
        const ci = i - 576;
        const angle = ci * 2.39996 + time;
        const fy = 1 - (ci / 143) * 2;
        const radAtY = Math.sqrt(Math.max(0, 1 - fy * fy));
        const rad = 5.2 + beat * 1.8;
        x = Math.cos(angle) * radAtY * rad;
        y = fy * rad;
        z = Math.sin(angle) * radAtY * rad;
        w = Math.sin(time * 2 + ci * 0.2) * 6;
        cr = 1.0;
        cg = 0.85;
        cb = 0.35;
      }
    } else {
      // Spiral Galaxy 3D
      if (i < 110) {
        const phi = Math.acos(1 - 2 * r1);
        const theta = r2 * Math.PI * 2 + time * 0.6;
        const rad = Math.pow(r3, 0.55) * (4.5 + beat * 1.8);
        x = Math.sin(phi) * Math.cos(theta) * rad;
        y = Math.cos(phi) * rad * 0.65;
        z = Math.sin(phi) * Math.sin(theta) * rad;
        w = Math.sin(theta + time) * 3.5;
        cr = 1.0;
        cg = 0.92;
        cb = 0.65;
      } else {
        const gi = i - 110;
        const arm = gi % 3;
        const t = Math.floor(gi / 3) / 203;
        const radius = 4.5 + t * 25 + beat * 1.5;
        const angle =
          (arm * Math.PI * 2) / 3 +
          t * Math.PI * 3.2 -
          time * 0.45 +
          (r1 - 0.5) * 0.35;
        const thickness = (1 - t * 0.5) * 1.8;
        const gx = Math.cos(angle) * radius;
        const gz = Math.sin(angle) * radius;
        const gy = (r2 - 0.5) * thickness + Math.sin(t * 6 + time) * 1.1;
        const tilt = 0.48;
        x = gx;
        y = gy * Math.cos(tilt) - gz * Math.sin(tilt);
        z = gy * Math.sin(tilt) + gz * Math.cos(tilt);
        w = Math.cos(t * 4 + time) * 5;
        cr = (1 - t) * 0.95 + t * 0.28;
        cg = 0.65 + Math.sin(t * Math.PI) * 0.3 + mid * 0.12;
        cb = 0.35 + t * 0.65;
      }
    }

    if (id === 'tesseract_4d') {
      const aXW = time * 0.72 + beat * 0.2;
      const aYW = time * 0.5;
      const [px, py, pz] = project4D(x, y, z, w, aXW, aYW, 46);
      x = px;
      y = py;
      z = pz;
    } else if (is4D) {
      const aXW = time * 0.32 + beat * 0.14;
      const aYW = Math.sin(time * 0.25) * 0.24;
      const [px, py, pz] = project4D(x, y, z, w, aXW, aYW, 62);
      x = px;
      y = py;
      z = pz;
    }

    // Minimal hover jitter for razor-sharp formations
    const drift = 0.05;
    x += Math.sin(time * 1.7 + i * 0.7) * drift;
    y += Math.cos(time * 1.3 + i * 1.1) * drift;
    z += Math.sin(time * 1.5 + i * 0.9) * drift;

    outPositions[idx] = x;
    outPositions[idx + 1] = centerY + y;
    outPositions[idx + 2] = z;

    const boost = 0.8 + beat * 0.36 + treble * 0.12;
    outColors[idx] = Math.min(1.08, cr * boost);
    outColors[idx + 1] = Math.min(1.08, cg * boost);
    outColors[idx + 2] = Math.min(1.08, cb * boost);
  }
}

export function computeVideoTargets(
  samplePoints: Float32Array,
  dimensionMode: DimensionMode,
  time: number,
  bass: number,
  beat: number,
  outPositions: Float32Array,
  outColors: Float32Array
): void {
  const centerY = 33;
  const widthSpan = 38;
  const heightSpan = 38;
  const is4D = dimensionMode === '4D';

  for (let i = 0; i < DRONE_COUNT; i++) {
    const srcIdx = i * 6;
    const dstIdx = i * 3;
    let x = samplePoints[srcIdx] * (widthSpan * 0.5);
    let y = samplePoints[srcIdx + 1] * (heightSpan * 0.5);
    let z = samplePoints[srcIdx + 2] * 10;

    if (is4D) {
      const w = Math.sin(time * 1.2 + samplePoints[srcIdx] * 3) * 5;
      const [px, py, pz] = project4D(x, y, z, w, time * 0.28, Math.sin(time * 0.2) * 0.2, 62);
      x = px;
      y = py;
      z = pz;
    }

    const scalePulse = 1 + beat * 0.08 + bass * 0.04;
    outPositions[dstIdx] = x * scalePulse + Math.sin(time * 1.5 + i) * 0.06;
    outPositions[dstIdx + 1] = centerY + y * scalePulse + Math.cos(time * 1.2 + i) * 0.06;
    outPositions[dstIdx + 2] = z;

    const lumBoost = 0.92 + beat * 0.2;
    outColors[dstIdx] = Math.min(1.05, samplePoints[srcIdx + 3] * lumBoost);
    outColors[dstIdx + 1] = Math.min(1.05, samplePoints[srcIdx + 4] * lumBoost);
    outColors[dstIdx + 2] = Math.min(1.05, samplePoints[srcIdx + 5] * lumBoost);
  }
}
