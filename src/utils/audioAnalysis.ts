import type { AudioAnalysis, SongSection } from '../types/studio';
import { createId } from './time';

/**
 * Analyzes an audio Blob in the browser using Web Audio API:
 * - Computes normalized RMS energy curve
 * - Estimates BPM using peak onset interval clustering
 * - Detects beat timestamps for timeline markers / beat-sync cuts
 * - Segments track into Intro / Verse / Chorus / Climax / Outro
 */
export async function analyzeAudioTrack(blob: Blob): Promise<AudioAnalysis> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) {
    throw new Error('Trình duyệt không hỗ trợ Web Audio API để phân tích nhạc.');
  }

  const ctx = new AudioCtx();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const sampleRate = audioBuffer.sampleRate;
    const duration = audioBuffer.duration;

    // Mix down to mono channel for fast analysis
    const ch0 = audioBuffer.getChannelData(0);
    const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;
    const totalSamples = ch0.length;

    // 1. RMS energy curve in 0.25s frames
    const frameSec = 0.25;
    const frameSize = Math.max(256, Math.floor(sampleRate * frameSec));
    const frameCount = Math.max(1, Math.floor(totalSamples / frameSize));
    const rawEnergy: number[] = [];
    let maxEnergy = 0.0001;

    for (let i = 0; i < frameCount; i++) {
      const start = i * frameSize;
      const step = Math.max(1, Math.floor(frameSize / 256));
      let sumSq = 0;
      let count = 0;
      for (let j = start; j < start + frameSize && j < totalSamples; j += step) {
        const s = ch1 ? (ch0[j] + ch1[j]) * 0.5 : ch0[j];
        sumSq += s * s;
        count++;
      }
      const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
      rawEnergy.push(rms);
      if (rms > maxEnergy) maxEnergy = rms;
    }

    const energyCurve = rawEnergy.map((v) => Math.min(1, v / maxEnergy));

    // 2. Fast onset/beat detection using 0.04s sub-frames (spectral flux proxy via amplitude jump)
    const hopSec = 0.04;
    const hopSize = Math.max(128, Math.floor(sampleRate * hopSec));
    const hopCount = Math.floor(totalSamples / hopSize);
    const hopEnv: number[] = [];
    for (let i = 0; i < hopCount; i++) {
      const start = i * hopSize;
      let sum = 0;
      const step = Math.max(1, Math.floor(hopSize / 64));
      let count = 0;
      for (let j = start; j < start + hopSize && j < totalSamples; j += step) {
        const s = ch1 ? (ch0[j] + ch1[j]) * 0.5 : ch0[j];
        sum += Math.abs(s);
        count++;
      }
      hopEnv.push(count > 0 ? sum / count : 0);
    }

    const onsets: number[] = [];
    const localWindow = 16; // ~0.64s adaptive threshold window
    let lastOnsetSec = -1;
    for (let i = 2; i < hopEnv.length - 1; i++) {
      const diff = hopEnv[i] - hopEnv[i - 1];
      if (diff <= 0) continue;
      let localSum = 0;
      const wStart = Math.max(0, i - localWindow);
      const wEnd = Math.min(hopEnv.length, i + localWindow);
      for (let k = wStart; k < wEnd; k++) localSum += hopEnv[k];
      const localAvg = localSum / Math.max(1, wEnd - wStart);

      const t = i * hopSec;
      if (hopEnv[i] > localAvg * 1.32 && hopEnv[i] > 0.03 && t - lastOnsetSec >= 0.28) {
        onsets.push(t);
        lastOnsetSec = t;
      }
    }

    // 3. Estimate BPM via interval histogram (70–175 BPM)
    const bpmBins = new Map<number, number>();
    for (let i = 0; i < onsets.length - 1; i++) {
      for (let j = 1; j <= 4 && i + j < onsets.length; j++) {
        const dt = onsets[i + j] - onsets[i];
        if (dt < 0.34 || dt > 0.9) continue;
        let candBpm = Math.round(60 / dt);
        while (candBpm < 72) candBpm *= 2;
        while (candBpm > 172) candBpm = Math.round(candBpm / 2);
        const bucket = Math.round(candBpm / 2) * 2;
        bpmBins.set(bucket, (bpmBins.get(bucket) ?? 0) + (j === 1 ? 2 : 1));
      }
    }

    let bestBpm = 110;
    let bestWeight = 0;
    for (const [bpm, weight] of bpmBins) {
      if (weight > bestWeight) {
        bestWeight = weight;
        bestBpm = bpm;
      }
    }

    // Generate clean grid-aligned beat timestamps anchored to first strong onset
    const beatPeriod = 60 / bestBpm;
    const anchor = onsets.length > 0 ? onsets[0] % beatPeriod : 0;
    const beatTimes: number[] = [];
    for (let t = anchor; t < duration; t += beatPeriod) {
      beatTimes.push(Number(t.toFixed(2)));
    }

    // 4. Segment song into structural sections based on smoothed energy curve
    const sections = detectSongSections(energyCurve, frameSec, duration);

    return {
      bpm: bestBpm,
      beatTimes: beatTimes.slice(0, 600),
      energyCurve,
      sections,
      analyzedAt: Date.now(),
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}

function detectSongSections(
  energyCurve: number[],
  frameSec: number,
  duration: number
): SongSection[] {
  if (duration < 18 || energyCurve.length < 16) {
    return [
      {
        id: createId('sec'),
        label: 'Toàn bài',
        kind: 'chorus',
        startTime: 0,
        endTime: Number(duration.toFixed(1)),
        energy: 0.7,
      },
    ];
  }

  // Smooth into macro blocks (~10% of duration, min 6s, max 18s)
  const targetSegDur = Math.max(6, Math.min(18, duration / 6));
  const segCount = Math.max(4, Math.min(8, Math.round(duration / targetSegDur)));
  const segDur = duration / segCount;

  const avgEnergies: number[] = [];
  for (let i = 0; i < segCount; i++) {
    const startIdx = Math.floor((i * segDur) / frameSec);
    const endIdx = Math.min(energyCurve.length, Math.floor(((i + 1) * segDur) / frameSec));
    let sum = 0;
    let count = 0;
    for (let k = startIdx; k < endIdx; k++) {
      sum += energyCurve[k];
      count++;
    }
    avgEnergies.push(count > 0 ? sum / count : 0.5);
  }

  const maxSeg = Math.max(...avgEnergies, 0.01);
  const minSeg = Math.min(...avgEnergies, 0);
  const span = Math.max(0.05, maxSeg - minSeg);
  let climaxAssigned = false;

  const sections: SongSection[] = avgEnergies.map((e, i) => {
    const rel = (e - minSeg) / span;
    const startTime = Number((i * segDur).toFixed(1));
    const endTime = Number((i === segCount - 1 ? duration : (i + 1) * segDur).toFixed(1));

    let kind: SongSection['kind'] = 'verse';
    let label = 'Phiên khúc';

    if (i === 0 && rel < 0.65) {
      kind = 'intro';
      label = 'Mở đầu';
    } else if (i === segCount - 1 && rel < 0.7) {
      kind = 'outro';
      label = 'Kết thúc';
    } else if (e >= maxSeg * 0.96 && !climaxAssigned && i > 0) {
      kind = 'climax';
      label = 'Cao trào';
      climaxAssigned = true;
    } else if (rel >= 0.58) {
      kind = 'chorus';
      label = 'Điệp khúc';
    } else {
      kind = 'verse';
      label = 'Phiên khúc';
    }

    return {
      id: createId('sec'),
      label,
      kind,
      startTime,
      endTime,
      energy: Number(e.toFixed(2)),
    };
  });

  return sections;
}

/**
 * Downsamples an audio Blob to a compact 16kHz mono WAV (up to maxSeconds)
 * encoded as base64 so server-side transcription stays fast and well under payload limits.
 */
export async function encodeAudioForTranscription(
  blob: Blob,
  maxSeconds = 180
): Promise<{ base64: string; mimeType: string; usedSeconds: number }> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) {
    // Fallback: pass raw blob if small
    const buf = await blob.arrayBuffer();
    return {
      base64: arrayBufferToBase64(buf),
      mimeType: blob.type || 'audio/mp3',
      usedSeconds: 0,
    };
  }

  const ctx = new AudioCtx();
  try {
    const arrayBuf = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
    const targetRate = 12000;
    const usedSeconds = Math.min(maxSeconds, decoded.duration);
    const frameCount = Math.max(1, Math.floor(usedSeconds * targetRate));

    const offline = new OfflineAudioContext(1, frameCount, targetRate);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0, 0, usedSeconds);
    const rendered = await offline.startRendering();

    const wavBuffer = audioBufferToWav16Bit(rendered);
    return {
      base64: arrayBufferToBase64(wavBuffer),
      mimeType: 'audio/wav',
      usedSeconds: Number(usedSeconds.toFixed(1)),
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}

function audioBufferToWav16Bit(buffer: AudioBuffer): ArrayBuffer {
  const numChannels = 1;
  const sampleRate = buffer.sampleRate;
  const samples = buffer.getChannelData(0);
  const dataSize = samples.length * 2;
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return out;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
