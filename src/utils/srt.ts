import type { TextClip } from '../types/studio';

function toSrtTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(Math.min(999, ms)).padStart(3, '0')}`;
}

export function generateSrtContent(clips: TextClip[]): string {
  const sorted = [...clips].sort((a, b) => a.startTime - b.startTime);
  return sorted
    .map((clip, idx) => {
      const start = toSrtTimestamp(clip.startTime);
      const end = toSrtTimestamp(clip.startTime + Math.max(0.5, clip.duration));
      return `${idx + 1}\n${start} --> ${end}\n${clip.text.trim()}\n`;
    })
    .join('\n');
}

export function downloadSrtFile(clips: TextClip[], fileName: string): void {
  const content = generateSrtContent(clips);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safeName = fileName.trim().replace(/[<>:"/\\|?*]+/g, '').replace(/\s+/g, '-') || 'phu-de-mv';
  a.download = `${safeName}.srt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
