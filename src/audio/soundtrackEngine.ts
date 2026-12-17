import { ATTACHED_VIDEO_URL, DRONE_COUNT, FormationId } from '../drone/formations';
import { sampleSongEnvelope, SONG_DURATION_SEC } from './songBeatMap';

export interface AudioBands {
  bass: number;
  mid: number;
  treble: number;
  overall: number;
  beat: number; // Sharp 0..1 beat transient pulse for tight visual synchronization
}

export type AudioSourceMode = 'video' | 'synth';

export class SoundtrackEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private videoGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(512));

  private isPlaying = true;
  private isMuted = false;
  private volume = 0.85;
  private audioUnlocked = false;

  // Adaptive beat detector state
  private rollingBassAvg = 0.15;
  private beatPulse = 0;
  private lastBandUpdate = 0;

  // Video sync state
  private videoEl: HTMLVideoElement | null = null;
  private videoSourceNode: MediaElementAudioSourceNode | null = null;
  private videoObjectUrl: string | null = null;
  private sampleCanvas: HTMLCanvasElement;
  private sampleCtx: CanvasRenderingContext2D;
  private readonly sampleW = 48;
  private readonly sampleH = 27;
  private lastSampleTime = 0;
  private readonly cachedPoints = new Float32Array(DRONE_COUNT * 6);
  private loadedUrl: string | null = null;

  constructor() {
    this.sampleCanvas = document.createElement('canvas');
    this.sampleCanvas.width = this.sampleW;
    this.sampleCanvas.height = this.sampleH;
    this.sampleCtx = this.sampleCanvas.getContext('2d', { willReadFrequently: true })!;
  }

  private ensureVideoElement(): HTMLVideoElement {
    if (!this.videoEl) {
      const video = document.createElement('video');
      video.loop = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.muted = true;
      video.volume = 1.0;
      this.videoEl = video;
    }
    return this.videoEl;
  }

  private ensureAudioGraph(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.ctx = new AudioCtx();
      this.analyser = this.ctx.createAnalyser();
      // 1024 FFT -> 512 bins (~46 Hz per bin) for tight bass vs vocal vs treble separation
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.72;
      this.freqData = new Uint8Array(
        new ArrayBuffer(this.analyser.frequencyBinCount)
      );

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : this.volume;

      this.videoGain = this.ctx.createGain();
      this.videoGain.gain.value = 1;

      this.videoGain.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      const video = this.ensureVideoElement();
      if (!this.videoSourceNode) {
        this.videoSourceNode = this.ctx.createMediaElementSource(video);
        this.videoSourceNode.connect(this.videoGain);
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public async initAttachedVideo(): Promise<void> {
    if (this.loadedUrl === ATTACHED_VIDEO_URL && this.videoEl) return;
    await this.loadVideoUrl(ATTACHED_VIDEO_URL);
  }

  public async loadVideoUrl(url: string): Promise<HTMLVideoElement> {
    const video = this.ensureVideoElement();
    this.loadedUrl = url;
    video.src = url;
    video.load();

    await new Promise<void>((resolve, reject) => {
      const onReady = () => {
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('error', onErr);
        resolve();
      };
      const onErr = () => {
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('error', onErr);
        reject(new Error('Unable to load video track.'));
      };
      if (video.readyState >= 2) {
        resolve();
        return;
      }
      video.addEventListener('loadeddata', onReady);
      video.addEventListener('error', onErr);
    });

    this.updateVideoFrameSample(true);

    if (this.isPlaying) {
      try {
        await video.play();
      } catch {
        video.muted = true;
        try {
          await video.play();
        } catch {
          // Will start on first gesture
        }
      }
    }
    return video;
  }

  public async loadVideoFile(file: File): Promise<HTMLVideoElement> {
    if (this.videoObjectUrl) {
      URL.revokeObjectURL(this.videoObjectUrl);
    }
    this.videoObjectUrl = URL.createObjectURL(file);
    this.ensureAudioGraph();
    this.audioUnlocked = true;
    const video = await this.loadVideoUrl(this.videoObjectUrl);
    video.muted = this.isMuted;
    if (this.isPlaying) {
      await video.play();
    }
    return video;
  }

  /**
   * Unlocks Web Audio, resumes AudioContext, and restarts video from 00:00 if
   * it was silently drifting before audio was enabled so show + sound align 1:1.
   */
  public async unlockAudio(): Promise<void> {
    const wasLocked = !this.audioUnlocked;
    const ctx = this.ensureAudioGraph();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    this.audioUnlocked = true;
    const video = this.ensureVideoElement();
    video.muted = this.isMuted;
    if (wasLocked && video.currentTime > 1.2 && !this.videoObjectUrl) {
      video.currentTime = 0;
    }
    if (this.isPlaying) {
      if (video.paused) {
        try {
          await video.play();
        } catch {
          // Ignore buffering
        }
      }
    }
  }

  public setFormation(_formation: FormationId): void {
    // Tracked by app state
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.videoEl && this.audioUnlocked) {
      this.videoEl.muted = muted;
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.isMuted) {
      this.masterGain.gain.setTargetAtTime(
        this.volume,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  public async play(): Promise<void> {
    this.isPlaying = true;
    const ctx = this.ensureAudioGraph();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    this.audioUnlocked = true;
    const video = this.ensureVideoElement();
    video.muted = this.isMuted;
    try {
      await video.play();
    } catch {
      // Fallback
    }
  }

  public pause(): void {
    this.isPlaying = false;
    if (this.videoEl && !this.videoEl.paused) {
      this.videoEl.pause();
    }
  }

  public seek(timeSec: number): void {
    if (this.videoEl && Number.isFinite(this.videoEl.duration)) {
      this.videoEl.currentTime = Math.max(
        0,
        Math.min(this.videoEl.duration, timeSec)
      );
    }
  }

  public getCurrentTime(): number {
    return this.videoEl ? this.videoEl.currentTime : 0;
  }

  public getDuration(): number {
    if (
      this.videoEl &&
      Number.isFinite(this.videoEl.duration) &&
      this.videoEl.duration > 0
    ) {
      return this.videoEl.duration;
    }
    return SONG_DURATION_SEC;
  }

  public resetToAttachedVideo(): Promise<HTMLVideoElement> {
    if (this.videoObjectUrl) {
      URL.revokeObjectURL(this.videoObjectUrl);
      this.videoObjectUrl = null;
    }
    return this.loadVideoUrl(ATTACHED_VIDEO_URL);
  }

  public getVideoSamplePoints(): Float32Array {
    this.updateVideoFrameSample(false);
    return this.cachedPoints;
  }

  private updateVideoFrameSample(force: boolean): void {
    const video = this.videoEl;
    if (!video || video.readyState < 2) return;
    const now = performance.now();
    if (!force && now - this.lastSampleTime < 38) return;
    this.lastSampleTime = now;

    this.sampleCtx.drawImage(video, 0, 0, this.sampleW, this.sampleH);
    const imgData = this.sampleCtx.getImageData(0, 0, this.sampleW, this.sampleH).data;

    const totalPixels = this.sampleW * this.sampleH;
    const brightIndices: number[] = [];
    for (let p = 0; p < totalPixels; p++) {
      const i4 = p * 4;
      const lum =
        imgData[i4] * 0.299 + imgData[i4 + 1] * 0.587 + imgData[i4 + 2] * 0.114;
      if (lum > 30) {
        brightIndices.push(p);
      }
    }

    const useList = brightIndices.length >= 60;
    const poolLen = useList ? brightIndices.length : totalPixels;

    for (let d = 0; d < DRONE_COUNT; d++) {
      const pick = Math.floor((d / DRONE_COUNT) * poolLen);
      const pixelIdx = useList ? brightIndices[pick] : pick;
      const px = pixelIdx % this.sampleW;
      const py = Math.floor(pixelIdx / this.sampleW);
      const i4 = pixelIdx * 4;

      const r = imgData[i4] / 255;
      const g = imgData[i4 + 1] / 255;
      const b = imgData[i4 + 2] / 255;
      const lum = r * 0.299 + g * 0.587 + b * 0.114;

      const dst = d * 6;
      this.cachedPoints[dst] = (px / (this.sampleW - 1)) * 2 - 1;
      this.cachedPoints[dst + 1] = 1 - (py / (this.sampleH - 1)) * 2;
      this.cachedPoints[dst + 2] = (lum - 0.5) * 1.2;
      this.cachedPoints[dst + 3] = Math.max(0.18, r);
      this.cachedPoints[dst + 4] = Math.max(0.18, g);
      this.cachedPoints[dst + 5] = Math.max(0.18, b);
    }
  }

  public getAudioBands(elapsedTime: number): AudioBands {
    const now = performance.now();
    const dt = this.lastBandUpdate ? Math.min(0.1, (now - this.lastBandUpdate) * 0.001) : 0.016;
    this.lastBandUpdate = now;

    const vt = this.getCurrentTime();
    const isAttachedSong = !this.videoObjectUrl;
    const exact = isAttachedSong ? sampleSongEnvelope(vt) : { exactBass: 0, exactBeat: 0 };

    let liveBass = 0;
    let liveMid = 0;
    let liveTreble = 0;
    let liveBeat = 0;

    if (
      this.analyser &&
      this.isPlaying &&
      this.audioUnlocked &&
      !this.isMuted &&
      this.ctx?.state === 'running'
    ) {
      this.analyser.getByteFrequencyData(this.freqData);

      let bassSum = 0;
      for (let i = 1; i <= 5; i++) bassSum += this.freqData[i];
      const rawBass = bassSum / (5 * 255);

      let midSum = 0;
      for (let i = 6; i <= 38; i++) midSum += this.freqData[i];
      const rawMid = midSum / (33 * 255);

      let trebleSum = 0;
      for (let i = 42; i <= 190; i++) trebleSum += this.freqData[i];
      const rawTreble = trebleSum / (149 * 255);

      const overall = rawBass * 0.5 + rawMid * 0.35 + rawTreble * 0.15;

      if (overall > 0.005) {
        this.rollingBassAvg = this.rollingBassAvg * 0.94 + rawBass * 0.06;
        if (rawBass > this.rollingBassAvg * 1.14 && rawBass > 0.16) {
          this.beatPulse = Math.min(
            1,
            Math.max(this.beatPulse, (rawBass - this.rollingBassAvg) * 4.5)
          );
        } else {
          this.beatPulse = Math.max(0, this.beatPulse - dt * 4.2);
        }
        liveBass = Math.min(1, rawBass * 1.35);
        liveMid = Math.min(1, rawMid * 1.5);
        liveTreble = Math.min(1, rawTreble * 1.8);
        liveBeat = this.beatPulse;
      }
    }

    if (isAttachedSong) {
      const bass = Math.max(exact.exactBass, liveBass);
      const beat = Math.max(exact.exactBeat, liveBeat);
      const introSway = vt < 7.35 ? 0.15 + Math.sin(elapsedTime * 1.8) * 0.06 : 0.3;
      const mid = Math.max(liveMid, beat * 0.55 + introSway * 0.4);
      const treble = Math.max(liveTreble, beat * 0.45 + introSway * 0.3);
      return {
        bass,
        mid,
        treble,
        overall: bass * 0.55 + mid * 0.3 + treble * 0.15,
        beat,
      };
    }

    if (liveBass > 0 || liveMid > 0) {
      return {
        bass: liveBass,
        mid: liveMid,
        treble: liveTreble,
        overall: liveBass * 0.5 + liveMid * 0.35 + liveTreble * 0.15,
        beat: liveBeat,
      };
    }

    const pulse = (Math.sin(elapsedTime * 3.0) + 1) * 0.15;
    return {
      bass: pulse,
      mid: pulse * 0.8,
      treble: pulse * 0.6,
      overall: pulse,
      beat: pulse,
    };
  }

  public dispose(): void {
    this.pause();
    if (this.videoObjectUrl) {
      URL.revokeObjectURL(this.videoObjectUrl);
      this.videoObjectUrl = null;
    }
    if (this.videoEl) {
      this.videoEl.removeAttribute('src');
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
