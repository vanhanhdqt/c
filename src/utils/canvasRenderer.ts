import {
  VISUAL_STYLES,
  type MediaClip,
  type StudioProject,
  type TextClip,
  type TextPosition,
  type VisualStyle,
  type VisualStyleOption,
  type VisualizerMode,
} from '../types/studio';
import { clamp, getProjectDuration } from './time';

export interface MediaElementCache {
  images: Map<string, HTMLImageElement>;
  videos: Map<string, HTMLVideoElement>;
}

export function createMediaCache(): MediaElementCache {
  return {
    images: new Map(),
    videos: new Map(),
  };
}

export function syncMediaCache(
  cache: MediaElementCache,
  mediaClips: MediaClip[]
): void {
  const validIds = new Set(mediaClips.map((c) => c.id));

  for (const [id] of cache.images) {
    if (!validIds.has(id)) {
      cache.images.delete(id);
    }
  }
  for (const [id, vid] of cache.videos) {
    if (!validIds.has(id)) {
      vid.pause();
      vid.src = '';
      cache.videos.delete(id);
    }
  }

  for (const clip of mediaClips) {
    if (!clip.objectUrl) continue;
    if (clip.kind === 'image') {
      const existing = cache.images.get(clip.id);
      if (!existing || existing.dataset.src !== clip.objectUrl) {
        const img = new Image();
        img.dataset.src = clip.objectUrl;
        img.src = clip.objectUrl;
        cache.images.set(clip.id, img);
      }
    } else {
      const existing = cache.videos.get(clip.id);
      if (!existing || existing.dataset.src !== clip.objectUrl) {
        const video = document.createElement('video');
        video.dataset.src = clip.objectUrl;
        video.src = clip.objectUrl;
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';
        video.crossOrigin = 'anonymous';
        cache.videos.set(clip.id, video);
      }
    }
  }
}

export function pauseAllCachedVideos(cache: MediaElementCache): void {
  for (const vid of cache.videos.values()) {
    if (!vid.paused) {
      vid.pause();
    }
  }
}

function getStyleOption(styleId: VisualStyle): VisualStyleOption {
  return VISUAL_STYLES.find((s) => s.id === styleId) ?? VISUAL_STYLES[0];
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLVideoElement,
  srcW: number,
  srcH: number,
  destW: number,
  destH: number,
  zoom = 1,
  panX = 0,
  panY = 0
): void {
  if (srcW <= 0 || srcH <= 0) return;
  const srcRatio = srcW / srcH;
  const destRatio = destW / destH;
  let drawW = destW;
  let drawH = destH;
  if (srcRatio > destRatio) {
    drawH = destH * zoom;
    drawW = drawH * srcRatio;
  } else {
    drawW = destW * zoom;
    drawH = drawW / srcRatio;
  }
  const offsetX = (destW - drawW) / 2 + panX * (drawW - destW) * 0.25;
  const offsetY = (destH - drawH) / 2 + panY * (drawH - destH) * 0.25;
  ctx.drawImage(source, offsetX, offsetY, drawW, drawH);
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  style: VisualStyleOption,
  time: number,
  hasMedia: boolean
): void {
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, style.gradient[0]);
  grad.addColorStop(1, style.gradient[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  if (!hasMedia) {
    // Subtle studio stage radial illumination (non-neon, restrained)
    const cx = width * (0.5 + Math.sin(time * 0.22) * 0.06);
    const cy = height * (0.45 + Math.cos(time * 0.18) * 0.04);
    const rad = Math.max(width, height) * 0.65;
    const glow = ctx.createRadialGradient(cx, cy, 10, cx, cy, rad);
    glow.addColorStop(0, `${style.accent}24`);
    glow.addColorStop(0.55, `${style.accent}08`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    // Delicate framing hairline grid
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    const inset = Math.min(width, height) * 0.06;
    ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
    ctx.restore();
  }
}

function drawVignette(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  strength: number
): void {
  const cx = width / 2;
  const cy = height / 2;
  const outer = Math.max(width, height) * 0.72;
  const vignette = ctx.createRadialGradient(cx, cy, outer * 0.25, cx, cy, outer);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, `rgba(0,0,0,${clamp(strength, 0, 0.85)})`);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
}

function drawVisualizer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mode: VisualizerMode,
  accent: string,
  time: number,
  isPlaying: boolean,
  frequencyData?: Uint8Array | null
): void {
  if (mode === 'none') return;

  const getLevel = (index: number, count: number): number => {
    if (frequencyData && frequencyData.length > 0 && isPlaying) {
      const binIndex = Math.floor((index / count) * Math.min(frequencyData.length, 96));
      return frequencyData[binIndex] / 255;
    }
    // Gentle resting preview waveform so users see placement immediately
    const phase = time * (isPlaying ? 3.2 : 0.9) + index * 0.34;
    const amp = isPlaying ? 0.52 : 0.18;
    const base = 0.08 + Math.abs(Math.sin(phase) * 0.6 + Math.cos(phase * 1.7) * 0.4) * amp;
    const envelope = Math.sin((index / Math.max(1, count - 1)) * Math.PI);
    return clamp(base * (0.35 + 0.65 * envelope), 0.04, 0.92);
  };

  ctx.save();

  if (mode === 'bars') {
    const barCount = width >= 900 ? 48 : 32;
    const areaW = width * 0.74;
    const startX = (width - areaW) / 2;
    const bottomY = height * 0.92;
    const maxBarH = height * 0.16;
    const gap = Math.max(3, areaW / (barCount * 3.2));
    const barW = Math.max(2, (areaW - gap * (barCount - 1)) / barCount);

    for (let i = 0; i < barCount; i++) {
      const level = getLevel(i, barCount);
      const h = Math.max(4, level * maxBarH);
      const x = startX + i * (barW + gap);
      const y = bottomY - h;
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.35 + level * 0.6;
      ctx.beginPath();
      const r = Math.min(barW / 2, 3);
      ctx.roundRect(x, y, barW, h, [r, r, 0, 0]);
      ctx.fill();
    }
  } else if (mode === 'wave') {
    const points = 64;
    const areaW = width * 0.82;
    const startX = (width - areaW) / 2;
    const midY = height * 0.85;
    const maxAmp = height * 0.075;

    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(2, width * 0.003);
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    for (let i = 0; i <= points; i++) {
      const t = i / points;
      const x = startX + t * areaW;
      const level = getLevel(i, points + 1);
      const sign = i % 2 === 0 ? 1 : -1;
      const y = midY + Math.sin(t * Math.PI * 6 + time * 3.2) * level * maxAmp * 0.8 + sign * level * 3;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(startX, midY);
    ctx.lineTo(startX + areaW, midY);
    ctx.stroke();
  } else if (mode === 'ring') {
    const cx = width / 2;
    const cy = height * 0.48;
    const baseRadius = Math.min(width, height) * 0.21;
    const spokes = 48;

    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(2, Math.min(width, height) * 0.004);
    for (let i = 0; i < spokes; i++) {
      const angle = (i / spokes) * Math.PI * 2 - Math.PI / 2;
      const level = getLevel(i, spokes);
      const len = level * Math.min(width, height) * 0.095;
      const x1 = cx + Math.cos(angle) * baseRadius;
      const y1 = cy + Math.sin(angle) * baseRadius;
      const x2 = cx + Math.cos(angle) * (baseRadius + Math.max(4, len));
      const y2 = cy + Math.sin(angle) * (baseRadius + Math.max(4, len));
      ctx.globalAlpha = 0.35 + level * 0.6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, baseRadius - 4, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function drawTextOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  text: string,
  color: string,
  baseFontSize: number,
  position: TextPosition,
  alpha: number,
  subtitle?: string,
  karaokeProgress?: number,
  highlightColor?: string
): void {
  if (!text.trim() || alpha <= 0.01) return;

  const scale = Math.min(width, height) / 720;
  const fontSize = Math.max(18, Math.round(baseFontSize * scale * (width < height ? 0.92 : 1)));
  const maxWidth = width * 0.84;

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;

  const lines = wrapLines(ctx, text, maxWidth);
  const lineHeight = fontSize * 1.28;
  const totalTextHeight = lines.length * lineHeight;

  let centerY = height * 0.5;
  if (position === 'top') {
    centerY = height * 0.16 + totalTextHeight * 0.5;
  } else if (position === 'bottom') {
    centerY = height * 0.78 - totalTextHeight * 0.25;
  }

  // Subtle dark scrim band for guaranteed WCAG legibility over bright imagery
  if (position === 'bottom' || position === 'top') {
    const scrimGrad =
      position === 'bottom'
        ? ctx.createLinearGradient(0, centerY - totalTextHeight - 40, 0, height)
        : ctx.createLinearGradient(0, 0, 0, centerY + totalTextHeight + 40);
    scrimGrad.addColorStop(0, position === 'bottom' ? 'rgba(0,0,0,0)' : 'rgba(0,0,0,0.62)');
    scrimGrad.addColorStop(1, position === 'bottom' ? 'rgba(0,0,0,0.68)' : 'rgba(0,0,0,0)');
    ctx.fillStyle = scrimGrad;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
  ctx.shadowBlur = Math.max(8, fontSize * 0.28);
  ctx.shadowOffsetY = 2;

  let startY = centerY - totalTextHeight / 2 + lineHeight / 2;
  if (subtitle) {
    startY -= fontSize * 0.35;
  }

  const useKaraoke =
    typeof karaokeProgress === 'number' &&
    karaokeProgress >= 0 &&
    !subtitle;

  if (useKaraoke) {
    const kp = clamp(karaokeProgress, 0, 1);
    const activeColor = highlightColor || '#F5AD2E';
    const baseDims = lines.map((line) => ctx.measureText(line).width);
    const totalChars = Math.max(1, lines.reduce((sum, l) => sum + l.length, 0));
    let charCursor = 0;

    lines.forEach((line, i) => {
      const y = startY + i * lineHeight;
      const lineW = baseDims[i];
      const lineStartX = width / 2 - lineW / 2;

      // Draw dim base lyric text
      ctx.fillStyle = color;
      ctx.globalAlpha = clamp(alpha * 0.62, 0, 1);
      ctx.fillText(line, width / 2, y);

      // Compute sweep fraction for this line
      const lineFracStart = charCursor / totalChars;
      const lineFracEnd = (charCursor + line.length) / totalChars;
      const lineSweep =
        kp >= lineFracEnd
          ? 1
          : kp <= lineFracStart
            ? 0
            : (kp - lineFracStart) / Math.max(0.001, lineFracEnd - lineFracStart);
      charCursor += line.length;

      if (lineSweep > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(lineStartX - 6, y - lineHeight * 0.65, (lineW + 12) * lineSweep, lineHeight * 1.3);
        ctx.clip();
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.fillStyle = activeColor;
        ctx.fillText(line, width / 2, y);
        ctx.restore();
      }
    });
  } else {
    ctx.fillStyle = color;
    lines.forEach((line, i) => {
      ctx.fillText(line, width / 2, startY + i * lineHeight);
    });
  }

  if (subtitle) {
    const subSize = Math.max(14, Math.round(fontSize * 0.44));
    ctx.font = `500 ${subSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(241, 243, 245, 0.85)';
    ctx.fillText(subtitle, width / 2, startY + lines.length * lineHeight + subSize * 0.35);
  }

  ctx.restore();
}

export interface RenderFrameOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  project: StudioProject;
  mode: 'pro' | 'auto';
  time: number;
  isPlaying: boolean;
  cache: MediaElementCache;
  frequencyData?: Uint8Array | null;
  forceSeekVideos?: boolean;
}

export function renderFrame({
  ctx,
  width,
  height,
  project,
  mode,
  time,
  isPlaying,
  cache,
  frequencyData,
  forceSeekVideos = false,
}: RenderFrameOptions): void {
  const styleId = mode === 'auto' ? project.autoMv.style : project.visualStyleInPro;
  const style = getStyleOption(styleId);
  const totalDuration = getProjectDuration(project, mode);

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // Determine active and previous media clips (for real crossfade transitions)
  let activeClip: MediaClip | null = null;
  let prevClip: MediaClip | null = null;
  let clipLocalTime = 0;
  let clipDuration = 4;

  const clips = project.mediaClips;
  if (clips.length > 0) {
    if (mode === 'auto') {
      if (project.autoMv.fitToAudio && project.audioClip && project.audioClip.duration > 0) {
        const each = project.audioClip.duration / clips.length;
        const idx = clamp(Math.floor(time / Math.max(0.1, each)), 0, clips.length - 1);
        activeClip = clips[idx];
        prevClip = idx > 0 ? clips[idx - 1] : null;
        clipLocalTime = time - idx * each;
        clipDuration = each;
      } else {
        const each = Math.max(1, project.autoMv.slideDuration);
        const loopTotal = each * clips.length;
        const t = time % loopTotal;
        const idx = clamp(Math.floor(t / each), 0, clips.length - 1);
        activeClip = clips[idx];
        prevClip = idx > 0 ? clips[idx - 1] : null;
        clipLocalTime = t - idx * each;
        clipDuration = each;
      }
    } else {
      let cursor = 0;
      for (let i = 0; i < clips.length; i++) {
        const clip = clips[i];
        const dur = Math.max(0.5, clip.duration);
        if (time >= cursor && time < cursor + dur) {
          activeClip = clip;
          prevClip = i > 0 ? clips[i - 1] : null;
          clipLocalTime = time - cursor;
          clipDuration = dur;
          break;
        }
        cursor += dur;
      }
    }
  }

  drawBackground(ctx, width, height, style, time, Boolean(activeClip));

  const drawSingleMediaClip = (
    clip: MediaClip,
    localTime: number,
    dur: number,
    alpha: number,
    syncVideo: boolean
  ) => {
    const progress = clamp(localTime / Math.max(0.1, dur), 0, 1);
    const useKenBurns = mode === 'auto' && project.autoMv.kenBurns;
    const zoom = useKenBurns ? 1.02 + progress * 0.09 : 1;
    const panX = useKenBurns ? Math.sin(progress * Math.PI) * 0.2 : 0;

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.filter = style.filter;

    if (clip.kind === 'image') {
      const img = cache.images.get(clip.id);
      if (img && img.complete && img.naturalWidth > 0) {
        drawCover(ctx, img, img.naturalWidth, img.naturalHeight, width, height, zoom, panX, 0);
      }
    } else {
      const video = cache.videos.get(clip.id);
      if (video) {
        const offset = Math.max(0, clip.startOffset || 0);
        const rawTarget = offset + localTime;
        const targetVideoTime =
          video.duration && Number.isFinite(video.duration) && video.duration > 0
            ? rawTarget % video.duration
            : rawTarget;

        if (syncVideo) {
          if (isPlaying) {
            if (video.paused) {
              video.play().catch(() => {});
            }
            if (Math.abs(video.currentTime - targetVideoTime) > 0.35 || forceSeekVideos) {
              try {
                video.currentTime = targetVideoTime;
              } catch {
                // Ignore seek errors before metadata ready
              }
            }
          } else {
            if (!video.paused) {
              video.pause();
            }
            if (Math.abs(video.currentTime - targetVideoTime) > 0.08) {
              try {
                video.currentTime = targetVideoTime;
              } catch {
                // Ignore
              }
            }
          }
        }

        if (video.readyState >= 2 && video.videoWidth > 0) {
          drawCover(ctx, video, video.videoWidth, video.videoHeight, width, height, 1, 0, 0);
        }
      }
    }
    ctx.restore();
  };

  // Draw active image/video clip with real Fade In/Out and Crossfade transition
  if (activeClip) {
    const fadeInSec = Math.max(0, activeClip.fadeIn || 0);
    const fadeOutSec = Math.max(0, activeClip.fadeOut || 0);
    const crossfadeSec = activeClip.transition === 'fade' ? Math.max(0.45, fadeInSec) : 0;

    // Crossfade underlying previous clip during transition window
    if (prevClip && crossfadeSec > 0 && clipLocalTime < crossfadeSec && prevClip.kind === 'image') {
      drawSingleMediaClip(prevClip, prevClip.duration, prevClip.duration, 1, false);
    }

    let opacity = 1;
    if (crossfadeSec > 0 && clipLocalTime < crossfadeSec) {
      opacity = clamp(clipLocalTime / crossfadeSec, 0, 1);
    } else if (fadeInSec > 0 && clipLocalTime < fadeInSec && (isPlaying || clipLocalTime > 0.02)) {
      opacity = clamp(clipLocalTime / fadeInSec, 0, 1);
    }

    if (fadeOutSec > 0 && clipDuration - clipLocalTime < fadeOutSec) {
      const outAlpha = clamp((clipDuration - clipLocalTime) / fadeOutSec, 0, 1);
      opacity = Math.min(opacity, outAlpha);
    }

    drawSingleMediaClip(activeClip, clipLocalTime, clipDuration, opacity, true);

    // Pause other non-active videos to preserve RAM/CPU
    for (const [id, vid] of cache.videos) {
      if (id !== activeClip.id && !vid.paused) {
        vid.pause();
      }
    }
  } else {
    pauseAllCachedVideos(cache);
  }

  // Apply gentle vignette to unify media + text overlays
  drawVignette(ctx, width, height, style.vignette);

  // Visualizer layer
  const vizMode =
    mode === 'auto'
      ? project.autoMv.visualizer
      : project.showVisualizerInPro
        ? project.visualizerModeInPro
        : 'none';
  drawVisualizer(ctx, width, height, vizMode, style.accent, time, isPlaying, frequencyData);

  // Text / Lyrics overlays
  if (mode === 'auto') {
    const rawLines = project.autoMv.lyricsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    if (project.autoMv.showTitle && (time < 4.5 || rawLines.length === 0)) {
      const fadeInAlpha = clamp(time / 0.6, 0, 1);
      const fadeOutAlpha = rawLines.length > 0 ? clamp((4.5 - time) / 0.6, 0, 1) : 1;
      const alpha = time < 0.01 ? 1 : Math.min(fadeInAlpha, fadeOutAlpha);
      drawTextOverlay(
        ctx,
        width,
        height,
        project.autoMv.title || 'Tên bài hát',
        '#FFFFFF',
        width >= height ? 54 : 44,
        'center',
        alpha,
        project.autoMv.artist || undefined
      );
    }

    if (rawLines.length > 0) {
      const introOffset = project.autoMv.showTitle ? Math.min(3.2, totalDuration * 0.14) : 0;
      if (time >= introOffset) {
        const remaining = Math.max(1, totalDuration - introOffset);
        const perLine = remaining / rawLines.length;
        const lineIdx = clamp(Math.floor((time - introOffset) / perLine), 0, rawLines.length - 1);
        const lineLocal = time - introOffset - lineIdx * perLine;
        const fadeIn = clamp(lineLocal / 0.3, 0, 1);
        const fadeOut = clamp((perLine - lineLocal) / 0.25, 0, 1);
        const alpha = Math.min(fadeIn, fadeOut);
        const karaokeProgress = project.autoMv.karaokeMode
          ? clamp(lineLocal / Math.max(0.4, perLine * 0.92), 0, 1)
          : undefined;
        drawTextOverlay(
          ctx,
          width,
          height,
          rawLines[lineIdx],
          '#FFFFFF',
          width >= height ? 38 : 34,
          'bottom',
          alpha,
          undefined,
          karaokeProgress,
          style.accent
        );
      }
    }
  } else {
    // PRO STUDIO / V3 text & karaoke clips layered according to startTime & duration
    const activeTexts: TextClip[] = project.textClips.filter(
      (tc) => time >= tc.startTime && time <= tc.startTime + Math.max(0.5, tc.duration)
    );
    for (const tc of activeTexts) {
      const local = time - tc.startTime;
      const dur = Math.max(0.5, tc.duration);
      const fadeSec = Math.max(0, tc.fadeIn || 0);
      const fadeOutSec = Math.max(0, tc.fadeOut || 0);
      let alpha = 1;
      if (isPlaying && fadeSec > 0 && local < fadeSec) {
        alpha = clamp(local / fadeSec, 0, 1);
      } else if (!isPlaying && fadeSec > 0 && local > 0.02 && local < fadeSec) {
        alpha = clamp(local / fadeSec, 0, 1);
      }
      if (fadeOutSec > 0 && dur - local < fadeOutSec) {
        alpha = Math.min(alpha, clamp((dur - local) / fadeOutSec, 0, 1));
      }
      const karaokeProgress = tc.karaoke
        ? clamp(local / Math.max(0.3, dur * 0.92), 0, 1)
        : undefined;
      drawTextOverlay(
        ctx,
        width,
        height,
        tc.text,
        tc.color || '#FFFFFF',
        tc.fontSize || 40,
        tc.position || 'bottom',
        alpha,
        undefined,
        karaokeProgress,
        tc.highlightColor || style.accent
      );
    }

    // Empty stage hint when no media and no text exist yet
    if (project.mediaClips.length === 0 && project.textClips.length === 0) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(241, 243, 245, 0.82)';
      const headSize = Math.max(20, Math.round(Math.min(width, height) * 0.042));
      ctx.font = `600 ${headSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillText('Khung xem trước PRO STUDIO V3', width / 2, height / 2 - headSize * 0.65);

      ctx.fillStyle = 'rgba(152, 162, 179, 0.88)';
      const subSize = Math.max(13, Math.round(headSize * 0.52));
      ctx.font = `400 ${subSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillText(
        'Thêm ảnh, video, nhạc nền hoặc lớp chữ để bắt đầu dựng',
        width / 2,
        height / 2 + headSize * 0.55
      );
      ctx.restore();
    }
  }

  ctx.restore();
}
