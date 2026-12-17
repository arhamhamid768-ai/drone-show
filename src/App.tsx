import { useCallback, useEffect, useRef, useState } from 'react';
import { SoundtrackEngine } from './audio/soundtrackEngine';
import { ControlDock } from './components/ControlDock';
import { CameraPresetId, DroneShowCanvas } from './components/DroneShowCanvas';
import {
  DimensionMode,
  FormationId,
  getActForVideoTime,
  getLyricForVideoTime,
} from './drone/formations';

export default function App() {
  const soundtrackRef = useRef<SoundtrackEngine | null>(null);
  if (!soundtrackRef.current) {
    soundtrackRef.current = new SoundtrackEngine();
  }
  const soundtrack = soundtrackRef.current;

  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [audioUnlocked, setAudioUnlocked] = useState(false);

  const [activeFormation, setActiveFormation] = useState<FormationId>('moon_palms');
  const [dimensionMode, setDimensionMode] = useState<DimensionMode>('3D');
  const [autoVideoChoreo, setAutoVideoChoreo] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('orbit3d');
  const [cameraTrigger, setCameraTrigger] = useState(0);
  const [collapsed, setCollapsed] = useState(false);

  const [videoLabel, setVideoLabel] = useState('Biba Sada — 3D Drone Show');
  const [isCustomVideo, setIsCustomVideo] = useState(false);
  const [videoVisualSync, setVideoVisualSync] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(37.1);
  const [lyricLine, setLyricLine] = useState('');

  useEffect(() => {
    void soundtrack.initAttachedVideo().catch((err) => {
      setVideoError(
        err instanceof Error ? err.message : 'Could not load attached video.'
      );
    });
    return () => {
      soundtrack.dispose();
    };
  }, [soundtrack]);

  const handleEnableSound = useCallback(async () => {
    setAudioUnlocked(true);
    setIsMuted(false);
    await soundtrack.unlockAudio();
  }, [soundtrack]);

  useEffect(() => {
    const onFirstGesture = () => {
      if (!audioUnlocked) {
        setAudioUnlocked(true);
        void soundtrack.unlockAudio();
      }
    };
    window.addEventListener('click', onFirstGesture, { once: true });
    window.addEventListener('touchend', onFirstGesture, { once: true });
    window.addEventListener('keydown', onFirstGesture, { once: true });
    return () => {
      window.removeEventListener('click', onFirstGesture);
      window.removeEventListener('touchend', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, [audioUnlocked, soundtrack]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const vt = soundtrack.getCurrentTime();
      const dur = soundtrack.getDuration();
      setCurrentTime(vt);
      setDuration(dur);

      if (!isCustomVideo) {
        setLyricLine(getLyricForVideoTime(vt));
        if (autoVideoChoreo) {
          setActiveFormation(getActForVideoTime(vt));
        }
      } else {
        setLyricLine('');
      }
    }, 80);
    return () => clearInterval(timer);
  }, [soundtrack, autoVideoChoreo, isCustomVideo]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setCollapsed((c) => !c);
      } else if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((prev) => {
          const next = !prev;
          if (next) {
            setAudioUnlocked(true);
            void soundtrack.play();
          } else {
            soundtrack.pause();
          }
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [soundtrack]);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      if (next) {
        setAudioUnlocked(true);
        void soundtrack.play();
      } else {
        soundtrack.pause();
      }
      return next;
    });
  }, [soundtrack]);

  const handleToggleMute = useCallback(() => {
    if (!audioUnlocked) {
      void handleEnableSound();
      return;
    }
    setIsMuted((prev) => {
      const next = !prev;
      soundtrack.setMuted(next);
      return next;
    });
  }, [audioUnlocked, handleEnableSound, soundtrack]);

  const handleVolumeChange = useCallback(
    (v: number) => {
      if (!audioUnlocked) {
        void handleEnableSound();
      }
      setVolume(v);
      soundtrack.setVolume(v);
      if (v > 0 && isMuted) {
        setIsMuted(false);
        soundtrack.setMuted(false);
      }
    },
    [audioUnlocked, handleEnableSound, isMuted, soundtrack]
  );

  const handleSeek = useCallback(
    (sec: number) => {
      soundtrack.seek(sec);
      setCurrentTime(sec);
      if (!isCustomVideo) {
        setLyricLine(getLyricForVideoTime(sec));
        if (autoVideoChoreo) {
          setActiveFormation(getActForVideoTime(sec));
        }
      }
    },
    [autoVideoChoreo, isCustomVideo, soundtrack]
  );

  const handleSelectFormation = useCallback(
    (id: FormationId, seekSec?: number) => {
      if (!audioUnlocked) {
        void handleEnableSound();
      }
      setVideoVisualSync(false);
      setActiveFormation(id);
      if (seekSec !== undefined && !isCustomVideo) {
        setAutoVideoChoreo(true);
        soundtrack.seek(seekSec);
      } else {
        setAutoVideoChoreo(false);
      }
    },
    [audioUnlocked, handleEnableSound, isCustomVideo, soundtrack]
  );

  const handleSelectDimension = useCallback((mode: DimensionMode) => {
    setDimensionMode(mode);
  }, []);

  const handleToggleAutoVideoChoreo = useCallback(() => {
    setVideoVisualSync(false);
    setAutoVideoChoreo((prev) => !prev);
  }, []);

  const handleSelectCamera = useCallback((id: CameraPresetId) => {
    setCameraPreset(id);
    setCameraTrigger((n) => n + 1);
  }, []);

  const handleUploadVideo = useCallback(
    async (file: File) => {
      setVideoError(null);
      try {
        await soundtrack.loadVideoFile(file);
        setVideoLabel(file.name.replace(/\.[^/.]+$/, ''));
        setIsCustomVideo(true);
        setVideoVisualSync(true);
        setAutoVideoChoreo(false);
        setIsPlaying(true);
        setAudioUnlocked(true);
      } catch (err) {
        setVideoError(
          err instanceof Error ? err.message : 'Could not load video file.'
        );
      }
    },
    [soundtrack]
  );

  const handleResetAttachedVideo = useCallback(async () => {
    setVideoError(null);
    await soundtrack.resetToAttachedVideo();
    setVideoLabel('Biba Sada — 3D Drone Show');
    setIsCustomVideo(false);
    setVideoVisualSync(false);
    setAutoVideoChoreo(true);
    setIsPlaying(true);
    setAudioUnlocked(true);
    await soundtrack.play();
  }, [soundtrack]);

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDraggingFile(false);
      const file = e.dataTransfer.files?.[0];
      if (file && file.type.startsWith('video/')) {
        void handleUploadVideo(file);
      } else if (file) {
        setVideoError('Please drop a video file (.mp4, .webm, or .mov).');
      }
    },
    [handleUploadVideo]
  );

  return (
    <main
      className="relative w-screen h-screen overflow-hidden bg-[#040712]"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) {
          setIsDraggingFile(false);
        }
      }}
      onDrop={handleDrop}
    >
      <DroneShowCanvas
        formation={activeFormation}
        dimensionMode={dimensionMode}
        autoVideoChoreo={autoVideoChoreo && !isCustomVideo}
        isPlaying={isPlaying}
        cameraPreset={cameraPreset}
        cameraTrigger={cameraTrigger}
        videoVisualSync={videoVisualSync}
        soundtrack={soundtrack}
      />

      {isDraggingFile && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#040712]/80 border-2 border-dashed border-amber-400/70 pointer-events-none">
          <div className="text-center space-y-1.5 px-6">
            <p className="font-display text-2xl font-semibold text-white">
              Drop Video to Sync Drone Show &amp; Sound
            </p>
            <p className="text-sm text-slate-300">
              Plays the exact video soundtrack and mirrors its frames across 720 sky drones
            </p>
          </div>
        </div>
      )}

      <ControlDock
        isPlaying={isPlaying}
        isMuted={isMuted}
        volume={volume}
        audioUnlocked={audioUnlocked}
        activeFormation={activeFormation}
        dimensionMode={dimensionMode}
        autoVideoChoreo={autoVideoChoreo}
        cameraPreset={cameraPreset}
        collapsed={collapsed}
        videoLabel={videoLabel}
        isCustomVideo={isCustomVideo}
        videoVisualSync={videoVisualSync}
        videoError={videoError}
        currentTime={currentTime}
        duration={duration}
        lyricLine={lyricLine}
        onTogglePlay={handleTogglePlay}
        onEnableSound={() => void handleEnableSound()}
        onToggleMute={handleToggleMute}
        onVolumeChange={handleVolumeChange}
        onSeek={handleSeek}
        onSelectFormation={handleSelectFormation}
        onSelectDimension={handleSelectDimension}
        onToggleAutoVideoChoreo={handleToggleAutoVideoChoreo}
        onSelectCamera={handleSelectCamera}
        onToggleCollapsed={() => setCollapsed((c) => !c)}
        onUploadVideo={(f) => void handleUploadVideo(f)}
        onToggleVideoVisualSync={() => setVideoVisualSync((v) => !v)}
        onResetAttachedVideo={() => void handleResetAttachedVideo()}
      />
    </main>
  );
}
