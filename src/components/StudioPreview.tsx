import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, SkipBack, Volume2, VolumeX } from 'lucide-react';
import type { StudioProject } from '../types/studio';
import {
  createMediaCache,
  pauseAllCachedVideos,
  renderFrame,
  syncMediaCache,
} from '../utils/canvasRenderer';
import { formatTimecode, getAspectDimensions, getProjectDuration } from '../utils/time';

interface StudioPreviewProps {
  project: StudioProject;
  mode: 'pro' | 'auto';
  currentTime: number;
  onTimeChange: (time: number) => void;
  isPlaying: boolean;
  onPlayingChange: (playing: boolean) => void;
  compact?: boolean;
}

export const StudioPreview: React.FC<StudioPreviewProps> = ({
  project,
  mode,
  currentTime,
  onTimeChange,
  isPlaying,
  onPlayingChange,
  compact = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cacheRef = useRef(createMediaCache());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const freqDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const lastFrameRef = useRef<number>(0);
  const timeRef = useRef<number>(currentTime);
  const projectRef = useRef<StudioProject>(project);
  const playingRef = useRef<boolean>(isPlaying);

  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.9);

  const totalDuration = getProjectDuration(project, mode);
  const dims = getAspectDimensions(project.aspectRatio, '720p');

  useEffect(() => {
    timeRef.current = currentTime;
  }, [currentTime]);

  useEffect(() => {
    projectRef.current = project;
    syncMediaCache(cacheRef.current, project.mediaClips);
  }, [project]);

  useEffect(() => {
    playingRef.current = isPlaying;
  }, [isPlaying]);

  // Cleanup on unmount
  useEffect(() => {
    const cache = cacheRef.current;
    return () => {
      pauseAllCachedVideos(cache);
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  // Connect audio element to Web Audio API Analyser once created
  const ensureAudioGraph = () => {
    const audioEl = audioRef.current;
    if (!audioEl || audioCtxRef.current) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audioEl);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      freqDataRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    } catch {
      // Fallback: plain HTMLAudioElement playback without spectrum data
    }
  };

  // Sync audio playback when play state or audio source changes
  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl) return;
    audioEl.muted = muted;
    audioEl.volume = volume;
  }, [muted, volume]);

  useEffect(() => {
    const audioEl = audioRef.current;
    const audioUrl = project.audioClip?.objectUrl;
    if (!audioEl) return;

    if (!audioUrl) {
      audioEl.pause();
      audioEl.removeAttribute('src');
      return;
    }

    if (audioEl.dataset.src !== audioUrl) {
      audioEl.dataset.src = audioUrl;
      audioEl.src = audioUrl;
      audioEl.load();
    }

    if (isPlaying) {
      ensureAudioGraph();
      audioCtxRef.current?.resume().catch(() => {});
      const clipDur = project.audioClip?.duration ?? 0;
      if (clipDur > 0 && timeRef.current < clipDur) {
        try {
          if (Math.abs(audioEl.currentTime - timeRef.current) > 0.25) {
            audioEl.currentTime = timeRef.current;
          }
        } catch {
          // Ignore seek errors before ready
        }
        audioEl.play().catch(() => {});
      }
    } else {
      audioEl.pause();
    }
  }, [isPlaying, project.audioClip?.objectUrl, project.audioClip?.duration]);

  // Main render + playback clock loop
  useEffect(() => {
    let rafId = 0;

    const draw = (now: number) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const currentProj = projectRef.current;
      const dur = getProjectDuration(currentProj, mode);

      if (playingRef.current) {
        const audioEl = audioRef.current;
        const audioDur = currentProj.audioClip?.duration ?? 0;
        const hasPlayingAudio =
          audioEl &&
          currentProj.audioClip?.objectUrl &&
          !audioEl.paused &&
          audioDur > 0 &&
          timeRef.current < audioDur;

        let nextTime = timeRef.current;
        if (hasPlayingAudio && Number.isFinite(audioEl.currentTime)) {
          nextTime = audioEl.currentTime;
        } else if (lastFrameRef.current > 0) {
          const dt = Math.min(0.1, (now - lastFrameRef.current) / 1000);
          nextTime = timeRef.current + dt;
        }

        if (nextTime >= dur) {
          timeRef.current = 0;
          onTimeChange(0);
          onPlayingChange(false);
          if (audioEl) {
            audioEl.pause();
            try {
              audioEl.currentTime = 0;
            } catch {
              // Ignore
            }
          }
          pauseAllCachedVideos(cacheRef.current);
        } else {
          timeRef.current = nextTime;
          onTimeChange(nextTime);
        }
      }

      lastFrameRef.current = now;

      if (analyserRef.current && freqDataRef.current && playingRef.current) {
        analyserRef.current.getByteFrequencyData(freqDataRef.current);
      }

      if (canvas && ctx) {
        const targetDims = getAspectDimensions(currentProj.aspectRatio, '720p');
        if (canvas.width !== targetDims.width || canvas.height !== targetDims.height) {
          canvas.width = targetDims.width;
          canvas.height = targetDims.height;
        }
        renderFrame({
          ctx,
          width: canvas.width,
          height: canvas.height,
          project: currentProj,
          mode,
          time: timeRef.current,
          isPlaying: playingRef.current,
          cache: cacheRef.current,
          frequencyData: freqDataRef.current,
        });
      }

      rafId = requestAnimationFrame(draw);
    };

    lastFrameRef.current = performance.now();
    rafId = requestAnimationFrame(draw);

    return () => cancelAnimationFrame(rafId);
  }, [mode, onPlayingChange, onTimeChange]);

  const handleTogglePlay = () => {
    if (!isPlaying && currentTime >= totalDuration - 0.05) {
      onTimeChange(0);
      timeRef.current = 0;
      if (audioRef.current) {
        try {
          audioRef.current.currentTime = 0;
        } catch {
          // Ignore
        }
      }
    }
    onPlayingChange(!isPlaying);
  };

  const handleRestart = () => {
    onTimeChange(0);
    timeRef.current = 0;
    if (audioRef.current) {
      try {
        audioRef.current.currentTime = 0;
      } catch {
        // Ignore
      }
    }
  };

  const handleScrub = (val: number) => {
    timeRef.current = val;
    onTimeChange(val);
    if (audioRef.current && project.audioClip?.objectUrl) {
      const clipDur = project.audioClip.duration;
      if (val < clipDur) {
        try {
          audioRef.current.currentTime = val;
        } catch {
          // Ignore
        }
      } else {
        audioRef.current.pause();
      }
    }
  };

  const aspectFrameClass =
    project.aspectRatio === '9:16'
      ? 'h-full max-h-[380px] sm:max-h-[430px] aspect-[9/16]'
      : project.aspectRatio === '1:1'
        ? 'h-full max-h-[380px] sm:max-h-[420px] aspect-square'
        : 'w-full max-w-[740px] max-h-[420px] aspect-[16/9]';

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#07080b]">
      {/* Hidden audio element controlled by studio transport */}
      <audio ref={audioRef} preload="auto" crossOrigin="anonymous" />

      {/* Preview stage */}
      <div
        className={`flex flex-1 min-h-0 items-center justify-center overflow-hidden ${
          compact ? 'p-3' : 'p-4 sm:p-6'
        }`}
      >
        <div
          className={`relative flex items-center justify-center overflow-hidden rounded-lg border border-[#262c3a] bg-black shadow-2xl ${aspectFrameClass}`}
          style={{
            maxWidth: '100%',
            aspectRatio: `${dims.width} / ${dims.height}`,
          }}
        >
          <canvas
            ref={canvasRef}
            width={dims.width}
            height={dims.height}
            className="h-full w-full object-contain"
          />
        </div>
      </div>

      {/* Transport bar */}
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[#202531] bg-[#12151c] px-4 py-2.5 sm:flex-nowrap">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleRestart}
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#98a2b3] transition-colors hover:bg-[#1e232e] hover:text-white"
            title="Về đầu"
            aria-label="Về đầu"
          >
            <SkipBack className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleTogglePlay}
            className="flex h-9 w-9 items-center justify-center rounded-md bg-[#e89b19] text-[#0b0d11] transition-colors hover:bg-[#f5ad2e]"
            title={isPlaying ? 'Tạm dừng' : 'Phát'}
            aria-label={isPlaying ? 'Tạm dừng' : 'Phát'}
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 fill-current ml-0.5" />
            )}
          </button>
        </div>

        <div className="shrink-0 font-mono text-xs tabular-nums text-[#d0d5dd] whitespace-nowrap">
          <span>{formatTimecode(currentTime)}</span>
          <span className="mx-1.5 text-[#667085]">/</span>
          <span className="text-[#98a2b3]">{formatTimecode(totalDuration)}</span>
        </div>

        <div className="flex flex-1 min-w-[120px] items-center">
          <input
            type="range"
            min={0}
            max={Math.max(1, totalDuration)}
            step={0.05}
            value={Math.min(currentTime, totalDuration)}
            onChange={(e) => handleScrub(Number(e.target.value))}
            aria-label="Thanh tua thời gian preview"
            className="studio-slider w-full"
          />
        </div>

        <div className="hidden items-center gap-2 shrink-0 sm:flex">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#98a2b3] transition-colors hover:bg-[#1e232e] hover:text-white"
            aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'}
          >
            {muted || volume === 0 ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => {
              const v = Number(e.target.value);
              setVolume(v);
              if (v > 0 && muted) setMuted(false);
            }}
            aria-label="Âm lượng"
            className="studio-slider w-16"
          />
        </div>
      </div>
    </div>
  );
};
