import type { AspectRatio, MediaClip, StudioProject } from '../types/studio';

export function formatTimecode(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const centis = Math.floor((safe - Math.floor(safe)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

export function formatShortTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getAspectDimensions(
  ratio: AspectRatio,
  preset: '720p' | '1080p' = '720p'
): { width: number; height: number } {
  const isHd = preset === '1080p';
  switch (ratio) {
    case '9:16':
      return isHd ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
    case '1:1':
      return isHd ? { width: 1080, height: 1080 } : { width: 720, height: 720 };
    case '16:9':
    default:
      return isHd ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
  }
}

export function getMediaTotalDuration(clips: MediaClip[]): number {
  return clips.reduce((sum, clip) => sum + Math.max(0.5, clip.duration), 0);
}

export function getProjectDuration(project: StudioProject, mode: 'pro' | 'auto'): number {
  const mediaTotal = getMediaTotalDuration(project.mediaClips);
  const audioTotal = project.audioClip?.duration ?? 0;

  if (mode === 'auto') {
    if (audioTotal > 0) return audioTotal;
    if (mediaTotal > 0) {
      return project.mediaClips.length * Math.max(1, project.autoMv.slideDuration);
    }
    return 15;
  }

  const textEnd = project.textClips.reduce(
    (max, clip) => Math.max(max, Math.max(0, clip.startTime) + Math.max(0.5, clip.duration)),
    0
  );

  const longest = Math.max(mediaTotal, textEnd, audioTotal);
  return longest > 0 ? longest : 10;
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function reorderArray<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return list;
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}
