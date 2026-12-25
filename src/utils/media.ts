import type { AudioClip, MediaClip } from '../types/studio';
import { createId } from './time';

export async function readImageDimensions(
  url: string
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ width: 1280, height: 720 });
    img.src = url;
  });
}

export async function readVideoMetadataAndThumb(url: string): Promise<{
  duration: number;
  width: number;
  height: number;
  thumbnailUrl?: string;
}> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    const finish = (result: {
      duration: number;
      width: number;
      height: number;
      thumbnailUrl?: string;
    }) => {
      if (settled) return;
      settled = true;
      video.src = '';
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      finish({
        duration: Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5,
        width: video.videoWidth || 1280,
        height: video.videoHeight || 720,
      });
    }, 3500);

    video.onloadeddata = () => {
      const seekTarget = Math.min(0.4, Math.max(0, (video.duration || 1) * 0.1));
      try {
        video.currentTime = seekTarget;
      } catch {
        window.clearTimeout(timer);
        finish({
          duration: Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5,
          width: video.videoWidth || 1280,
          height: video.videoHeight || 720,
        });
      }
    };

    video.onseeked = () => {
      window.clearTimeout(timer);
      let thumbnailUrl: string | undefined;
      try {
        const w = 160;
        const h = video.videoWidth
          ? Math.max(90, Math.round((video.videoHeight / video.videoWidth) * w))
          : 90;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, w, h);
          thumbnailUrl = c.toDataURL('image/jpeg', 0.72);
        }
      } catch {
        thumbnailUrl = undefined;
      }
      finish({
        duration: Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5,
        width: video.videoWidth || 1280,
        height: video.videoHeight || 720,
        thumbnailUrl,
      });
    };

    video.onerror = () => {
      window.clearTimeout(timer);
      finish({ duration: 5, width: 1280, height: 720 });
    };

    video.src = url;
  });
}

export async function generateVideoThumbnail(url: string): Promise<string | undefined> {
  const meta = await readVideoMetadataAndThumb(url);
  return meta.thumbnailUrl;
}

export async function buildMediaClipFromFile(file: File): Promise<MediaClip | null> {
  const isVideo = file.type.startsWith('video/');
  const isImage = file.type.startsWith('image/');
  if (!isVideo && !isImage) return null;

  const objectUrl = URL.createObjectURL(file);
  const cleanName = file.name.replace(/\.[^/.]+$/, '') || file.name;

  if (isImage) {
    const dims = await readImageDimensions(objectUrl);
    return {
      id: createId('media'),
      name: cleanName,
      kind: 'image',
      mimeType: file.type || 'image/jpeg',
      duration: 4,
      fadeIn: 0,
      transition: 'fade',
      width: dims.width,
      height: dims.height,
      blob: file,
      objectUrl,
      thumbnailUrl: objectUrl,
    };
  }

  const meta = await readVideoMetadataAndThumb(objectUrl);
  return {
    id: createId('media'),
    name: cleanName,
    kind: 'video',
    mimeType: file.type || 'video/mp4',
    duration: Math.max(1, Number(meta.duration.toFixed(1))),
    sourceDuration: Number(meta.duration.toFixed(2)),
    fadeIn: 0,
    transition: 'none',
    width: meta.width,
    height: meta.height,
    blob: file,
    objectUrl,
    thumbnailUrl: meta.thumbnailUrl,
  };
}

export async function extractAudioDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    audio.preload = 'metadata';
    const done = (dur: number) => {
      audio.src = '';
      resolve(Number.isFinite(dur) && dur > 0 ? dur : 0);
    };
    audio.onloadedmetadata = () => done(audio.duration);
    audio.onerror = () => done(0);
    audio.src = url;
  });
}

export async function extractWaveformPeaks(blob: Blob, bars = 120): Promise<number[]> {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return createFallbackPeaks(bars);
    // Avoid decoding excessively large audio blobs into memory
    if (blob.size > 45 * 1024 * 1024) {
      return createFallbackPeaks(bars);
    }
    const ctx = new AudioCtx();
    try {
      const arrayBuf = await blob.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      const channelData = decoded.getChannelData(0);
      const blockSize = Math.max(1, Math.floor(channelData.length / bars));
      const peaks: number[] = [];
      let maxPeak = 0.01;
      for (let i = 0; i < bars; i++) {
        let sum = 0;
        const start = i * blockSize;
        const step = Math.max(1, Math.floor(blockSize / 64));
        let count = 0;
        for (let j = start; j < start + blockSize && j < channelData.length; j += step) {
          sum += Math.abs(channelData[j]);
          count++;
        }
        const avg = count > 0 ? sum / count : 0;
        peaks.push(avg);
        if (avg > maxPeak) maxPeak = avg;
      }
      return peaks.map((p) => Math.max(0.08, Math.min(1, p / maxPeak)));
    } finally {
      await ctx.close().catch(() => {});
    }
  } catch {
    return createFallbackPeaks(bars);
  }
}

function createFallbackPeaks(bars: number): number[] {
  return Array.from({ length: bars }, (_, idx) => {
    const wave = Math.abs(Math.sin(idx * 0.27) * 0.65 + Math.cos(idx * 0.73) * 0.25);
    return Math.max(0.14, Math.min(0.95, wave));
  });
}

export async function buildAudioClipFromFile(file: File): Promise<AudioClip | null> {
  const isAudio =
    file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name);
  if (!isAudio) return null;

  const objectUrl = URL.createObjectURL(file);
  const duration = await extractAudioDuration(objectUrl);
  const peaks = await extractWaveformPeaks(file, 140);
  const cleanName = file.name.replace(/\.[^/.]+$/, '') || file.name;

  return {
    id: createId('audio'),
    name: cleanName,
    mimeType: file.type || 'audio/mpeg',
    duration: Number((duration || 30).toFixed(2)),
    peaks,
    blob: file,
    objectUrl,
  };
}

export function revokeProjectUrls(project: StudioProjectLike): void {
  for (const clip of project.mediaClips) {
    if (clip.objectUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(clip.objectUrl);
    }
  }
  if (project.audioClip?.objectUrl?.startsWith('blob:')) {
    URL.revokeObjectURL(project.audioClip.objectUrl);
  }
}

interface StudioProjectLike {
  mediaClips: MediaClip[];
  audioClip: AudioClip | null;
}
