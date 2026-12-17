import { useRef } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Film,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DimensionMode,
  DRONE_COUNT,
  FORMATIONS,
  FormationId,
  FormationMeta,
} from '../drone/formations';
import { CAMERA_PRESETS, CameraPresetId } from './DroneShowCanvas';

export interface ControlDockProps {
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  audioUnlocked: boolean;
  activeFormation: FormationId;
  dimensionMode: DimensionMode;
  autoVideoChoreo: boolean;
  cameraPreset: CameraPresetId;
  collapsed: boolean;
  videoLabel: string;
  isCustomVideo: boolean;
  videoVisualSync: boolean;
  videoError: string | null;
  currentTime: number;
  duration: number;
  lyricLine: string;
  onTogglePlay: () => void;
  onEnableSound: () => void;
  onToggleMute: () => void;
  onVolumeChange: (v: number) => void;
  onSeek: (timeSec: number) => void;
  onSelectFormation: (id: FormationId, seekSec?: number) => void;
  onSelectDimension: (mode: DimensionMode) => void;
  onToggleAutoVideoChoreo: () => void;
  onSelectCamera: (id: CameraPresetId) => void;
  onToggleCollapsed: () => void;
  onUploadVideo: (file: File) => void;
  onToggleVideoVisualSync: () => void;
  onResetAttachedVideo: () => void;
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function ControlDock({
  isPlaying,
  isMuted,
  volume,
  audioUnlocked,
  activeFormation,
  dimensionMode,
  autoVideoChoreo,
  cameraPreset,
  collapsed,
  videoLabel,
  isCustomVideo,
  videoVisualSync,
  videoError,
  currentTime,
  duration,
  lyricLine,
  onTogglePlay,
  onEnableSound,
  onToggleMute,
  onVolumeChange,
  onSeek,
  onSelectFormation,
  onSelectDimension,
  onToggleAutoVideoChoreo,
  onSelectCamera,
  onToggleCollapsed,
  onUploadVideo,
  onToggleVideoVisualSync,
  onResetAttachedVideo,
}: ControlDockProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const currentMeta: FormationMeta =
    FORMATIONS.find((f) => f.id === activeFormation) ?? FORMATIONS[0];

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadVideo(file);
    }
    e.target.value = '';
  };

  return (
    <>
      {/* Minimal Top-Left Header — Zero Pill Badges, Zero Pulsing Dots */}
      <header className="pointer-events-none fixed top-5 left-6 z-20 select-none">
        <div className="flex flex-col items-start gap-1.5">
          <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-white whitespace-nowrap">
            {videoLabel}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300/85">
            <span className="font-mono-tabular">{DRONE_COUNT} Drones</span>
            <span aria-hidden="true">·</span>
            <span>{dimensionMode} Space</span>
            <span aria-hidden="true">·</span>
            <span>
              {videoVisualSync
                ? 'Live Video Mirror'
                : `Act ${currentMeta.index}: ${currentMeta.name}`}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular text-slate-400">
              {formatSec(currentTime)} / {formatSec(duration)}
            </span>
          </div>
          {!audioUnlocked && (
            <button
              type="button"
              onClick={onEnableSound}
              className="pointer-events-auto mt-1 inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors shadow-lg whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-300"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Play Video Sound</span>
            </button>
          )}
          {videoError && (
            <p className="text-xs text-rose-400 mt-0.5">{videoError}</p>
          )}
        </div>
      </header>

      {/* Poetic Synced Lyric Caption above the horizon / dock */}
      {lyricLine && !isCustomVideo && (
        <div
          className={`pointer-events-none fixed left-1/2 -translate-x-1/2 z-10 text-center px-4 max-w-xl transition-all duration-200 ${
            collapsed ? 'bottom-12' : 'bottom-44 sm:bottom-40'
          }`}
        >
          <p className="font-display text-base sm:text-lg font-medium tracking-wide text-amber-100/95 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
            &ldquo;{lyricLine}&rdquo;
          </p>
        </div>
      )}

      {/* Hidden Video Picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,.mp4,.webm,.mov,.m4v"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Unified Collapsible Bottom Control Dock */}
      <div
        className={`fixed left-1/2 bottom-5 z-20 -translate-x-1/2 w-[min(980px,94vw)] transition-transform duration-200 ease-out ${
          collapsed ? 'translate-y-[calc(100%+8px)]' : 'translate-y-0'
        }`}
      >
        {/* Collapse / Expand Handle */}
        <div className="flex justify-center mb-1.5">
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? 'Show controls' : 'Hide controls'}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-slate-200 bg-[#090d1a]/92 border border-white/15 rounded-md hover:bg-[#11182c] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            {collapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Show Controls</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Hide Controls</span>
              </>
            )}
          </button>
        </div>

        {/* Main Dock Panel */}
        <div className="bg-[#090d1a]/92 border border-white/12 rounded-xl px-4 py-3 shadow-2xl flex flex-col gap-2.5">
          {/* Timeline Scrubber synced to attached video */}
          <div className="flex items-center gap-3">
            <span className="font-mono-tabular text-[11px] text-slate-400 w-10 shrink-0">
              {formatSec(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration || 37.1}
              step={0.1}
              value={Math.min(currentTime, duration || 37.1)}
              onChange={(e) => onSeek(parseFloat(e.target.value))}
              aria-label="Seek drone show timeline"
              className="dock-slider w-full"
            />
            <span className="font-mono-tabular text-[11px] text-slate-400 w-10 text-right shrink-0">
              {formatSec(duration)}
            </span>
          </div>

          {/* Row 1: Playback, Audio, 3D/4D Mode, Video Mode & Camera Presets */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Playback & Audio Group */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onTogglePlay}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-300"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5 fill-current" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Play</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onToggleMute}
                aria-label={isMuted ? 'Unmute music' : 'Mute music'}
                className="p-2 rounded-lg bg-white/6 border border-white/10 text-slate-200 hover:bg-white/12 hover:text-white transition-colors shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                {isMuted || !audioUnlocked ? (
                  <VolumeX className="w-4 h-4 text-rose-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-amber-400" />
                )}
              </button>

              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={isMuted ? 0 : volume}
                onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                aria-label="Music volume"
                className="dock-slider w-16 hidden md:block"
              />
            </div>

            {/* 3D / 4D Dimension Switch */}
            <div className="flex items-center gap-1 bg-white/5 p-1 rounded-lg border border-white/8">
              {(['3D', '4D'] as DimensionMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onSelectDimension(mode)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    dimensionMode === mode
                      ? 'bg-purple-500/30 text-purple-100 border border-purple-400/40'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>

            {/* Video Mode & Custom Video Upload */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleVideoVisualSync}
                className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  videoVisualSync
                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                    : 'bg-white/6 border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                {videoVisualSync ? 'Video Mirror' : 'Choreography'}
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-white/8 border border-white/12 text-slate-100 hover:bg-white/14 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <Film className="w-3.5 h-3.5 text-amber-400" />
                <span>Video</span>
              </button>

              {isCustomVideo && (
                <button
                  type="button"
                  onClick={onResetAttachedVideo}
                  className="px-2.5 py-2 text-xs font-medium rounded-lg bg-white/6 border border-white/10 text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Original
                </button>
              )}
            </div>

            {/* Camera Angle Selector */}
            <div className="flex items-center gap-1 bg-white/5 p-1 rounded-lg border border-white/8">
              {CAMERA_PRESETS.map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => onSelectCamera(cam.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    cameraPreset === cam.id
                      ? 'bg-white/16 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>
          </div>

          {/* Row 2: Video-Synced Choreography Acts */}
          <div className="flex items-center gap-1.5 overflow-x-auto pt-1 border-t border-white/8">
            <button
              type="button"
              onClick={onToggleAutoVideoChoreo}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                autoVideoChoreo && !videoVisualSync
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                  : 'bg-white/5 text-slate-400 border border-transparent hover:text-slate-200'
              }`}
            >
              <RotateCcw className="w-3 h-3" />
              <span>Sync Timeline</span>
            </button>

            <div className="h-4 w-px bg-white/10 mx-0.5 shrink-0" />

            {FORMATIONS.map((f) => {
              const isSelected = activeFormation === f.id && !videoVisualSync;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() =>
                    onSelectFormation(
                      f.id,
                      f.endSec > f.startSec && f.index <= '05' ? f.startSec : undefined
                    )
                  }
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-white/16 text-white border border-white/20'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-white/6 border border-transparent'
                  }`}
                >
                  {f.index}. {f.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}
