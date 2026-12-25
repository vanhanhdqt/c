import type { DetectedCodec } from '../types/studio';

const CANDIDATE_CODECS: Array<{ mimeType: string; extension: 'mp4' | 'webm'; label: string }> = [
  {
    mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    extension: 'mp4',
    label: 'MP4 (H.264 + AAC)',
  },
  {
    mimeType: 'video/mp4;codecs=avc1.4D401E,mp4a.40.2',
    extension: 'mp4',
    label: 'MP4 (H.264 Main + AAC)',
  },
  {
    mimeType: 'video/mp4;codecs=avc1',
    extension: 'mp4',
    label: 'MP4 (H.264)',
  },
  {
    mimeType: 'video/mp4',
    extension: 'mp4',
    label: 'MP4 (Trình duyệt mặc định)',
  },
  {
    mimeType: 'video/webm;codecs=vp9,opus',
    extension: 'webm',
    label: 'WebM (VP9 + Opus)',
  },
  {
    mimeType: 'video/webm;codecs=vp8,opus',
    extension: 'webm',
    label: 'WebM (VP8 + Opus)',
  },
  {
    mimeType: 'video/webm;codecs=vp9',
    extension: 'webm',
    label: 'WebM (VP9)',
  },
  {
    mimeType: 'video/webm',
    extension: 'webm',
    label: 'WebM (Mặc định)',
  },
];

export function detectBestVideoCodec(): DetectedCodec | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }

  for (const candidate of CANDIDATE_CODECS) {
    try {
      if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
        return {
          ...candidate,
          isMp4: candidate.extension === 'mp4',
        };
      }
    } catch {
      // Skip unsupported mime type
    }
  }

  return null;
}

export function getAllSupportedCodecs(): DetectedCodec[] {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return [];
  }

  const supported: DetectedCodec[] = [];
  for (const candidate of CANDIDATE_CODECS) {
    try {
      if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
        supported.push({
          ...candidate,
          isMp4: candidate.extension === 'mp4',
        });
      }
    } catch {
      // Ignore
    }
  }
  return supported;
}

export function sanitizeFileName(name: string, extension: 'mp4' | 'webm'): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*]+/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 64);
  const base = cleaned || 'top1-music-video';
  // Never rename a WebM blob to .mp4
  return `${base}.${extension}`;
}
