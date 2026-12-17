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
  private analyser: AnalyserNode | null = null;
  private streamSourceNode: MediaStreamAudioSourceNode | null = null;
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
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.preload = 'auto';
      video.muted = true;
      video.volume = this.volume;
      // Keep attached offscreen in DOM so Safari/Firefox/mobile never throttle detached media
      video.style.position = 'fixed';
      video.style.width = '1px';
      video.style.height = '1px';
      video.style.opacity = '0';
      video.style.pointerEvents = 'none';
      video.style.left = '-9999px';
      video.style.top = '-9999px';
      if (document.body) {
        document.body.appendChild(video);
      }
      this.videoEl = video;
    }
    return this.videoEl;
  }

  /**
   * Non-destructive audio analyser tap for custom uploaded videos using captureStream().
   * Never uses createMediaElementSource() so native <video> audio playback is never
   * silenced by CORS or suspended AudioContext across Safari/Firefox/Edge/mobile.
   */
  private tryAttachStreamAnalyser(video: HTMLVideoElement): void {
    if (this.streamSourceNode) return;
    const capVideo = video as HTMLVideoElement & {
      captureStream?: () => MediaStream;
      mozCaptureStream?: () => MediaStream;
    };
    const captureFn = capVideo.captureStream || capVideo.mozCaptureStream;
    if (typeof captureFn !== 'function') return;

    try {
      const stream = captureFn.call(video);
      if (!stream || stream.getAudioTracks().length === 0) return;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      if (!this.analyser) {
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 1024;
        this.analyser.smoothingTimeConstant = 0.72;
        this.freqData = new Uint8Array(
          new ArrayBuffer(this.analyser.frequencyBinCount)
        );
      }
      this.streamSourceNode = this.ctx.createMediaStreamSource(stream);
      this.streamSourceNode.connect(this.analyser);
    } catch {
      // Optional FFT analyser; native <video> audio still plays cleanly
    }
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
      video.muted = this.audioUnlocked ? this.isMuted : true;
      video.volume = this.volume;
      try {
        await video.play();
      } catch {
        video.muted = true;
        try {
          await video.play();
        } catch {
          // Will start on first user click
        }
      }
    }
    return video;
  }

  public async loadVideoFile(file: File): Promise<HTMLVideoElement> {
    if (this.videoObjectUrl) {
      URL.revokeObjectURL(this.videoObjectUrl);
    }
    if (this.streamSourceNode) {
      this.streamSourceNode.disconnect();
      this.streamSourceNode = null;
    }
    this.videoObjectUrl = URL.createObjectURL(file);
    this.audioUnlocked = true;
    const video = await this.loadVideoUrl(this.videoObjectUrl);
    video.muted = this.isMuted;
    video.volume = this.volume;
    if (this.isPlaying) {
      try {
        await video.play();
      } catch {
        // Playback can resume on user click
      }
    }
    this.tryAttachStreamAnalyser(video);
    return video;
  }

  /**
   * Unlocks native <video> audio SYNCHRONOUSLY inside the user gesture call stack
   * so Safari, Firefox, Edge, Chrome, and mobile browsers immediately unmute & play.
   */
  public unlockAudio(): Promise<void> {
    const wasLocked = !this.audioUnlocked;
    this.audioUnlocked = true;

    const video = this.ensureVideoElement();
    video.muted = this.isMuted;
    video.volume = this.volume;

    if (wasLocked && video.currentTime > 1.2 && !this.videoObjectUrl) {
      video.currentTime = 0;
    }

    if (this.ctx?.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    if (this.isPlaying) {
      const playPromise = video.play();
      if (playPromise) {
        return playPromise
          .then(() => {
            if (this.videoObjectUrl) {
              this.tryAttachStreamAnalyser(video);
            }
          })
          .catch(() => {
            // Ignore autoplay restriction if still loading
          });
      }
    }
    return Promise.resolve();
  }

  public setFormation(_formation: FormationId): void {
    // Tracked by app state
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.videoEl && this.audioUnlocked) {
      this.videoEl.muted = muted;
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.videoEl) {
      this.videoEl.volume = this.volume;
    }
  }

  public play(): Promise<void> {
    this.isPlaying = true;
    this.audioUnlocked = true;

    const video = this.ensureVideoElement();
    video.muted = this.isMuted;
    video.volume = this.volume;

    if (this.ctx?.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    const playPromise = video.play();
    if (playPromise) {
      return playPromise
        .then(() => {
          if (this.videoObjectUrl) {
            this.tryAttachStreamAnalyser(video);
          }
        })
        .catch(() => {
          // Fallback
        });
    }
    return Promise.resolve();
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
    if (this.streamSourceNode) {
      this.streamSourceNode.disconnect();
      this.streamSourceNode = null;
    }
    return this.loadVideoUrl(ATTACHED_VIDEO_URL);
  }

  public getVideoSamplePoints(): Float32Array {
    this.updateVideoFrameSample(false);
    return this.cachedPoints;
  }

  private updateVideoFrameSample(force: boolean): void {
    const video = this.videoEl;
    if (
      !video ||
      video.readyState < 2 ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      return;
    }
    const now = performance.now();
    if (!force && now - this.lastSampleTime < 38) return;
    this.lastSampleTime = now;

    let imgData: Uint8ClampedArray;
    try {
      this.sampleCtx.drawImage(video, 0, 0, this.sampleW, this.sampleH);
      imgData = this.sampleCtx.getImageData(0, 0, this.sampleW, this.sampleH).data;
    } catch {
      return;
    }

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
    const dt = this.lastBandUpdate
      ? Math.min(0.1, (now - this.lastBandUpdate) * 0.001)
      : 0.016;
    this.lastBandUpdate = now;

    const vt = this.getCurrentTime();
    const isAttachedSong = !this.videoObjectUrl;
    const exact = isAttachedSong
      ? sampleSongEnvelope(vt)
      : { exactBass: 0, exactBeat: 0 };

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
      const bass = exact.exactBass;
      const beat = exact.exactBeat;
      const introSway = vt < 7.35 ? 0.15 + Math.sin(elapsedTime * 1.8) * 0.06 : 0.3;
      const mid = beat * 0.55 + introSway * 0.4;
      const treble = beat * 0.45 + introSway * 0.3;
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
    this.loadedUrl = null;
    this.audioUnlocked = false;
    if (this.videoObjectUrl) {
      URL.revokeObjectURL(this.videoObjectUrl);
      this.videoObjectUrl = null;
    }
    if (this.streamSourceNode) {
      this.streamSourceNode.disconnect();
      this.streamSourceNode = null;
    }
    if (this.videoEl) {
      this.videoEl.removeAttribute('src');
      this.videoEl.load();
      if (this.videoEl.parentNode) {
        this.videoEl.parentNode.removeChild(this.videoEl);
      }
      this.videoEl = null;
    }
    this.analyser = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
