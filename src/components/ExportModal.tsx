import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Film, Square, X } from 'lucide-react';
import {
  EXPORT_PRESETS,
  type AspectRatio,
  type DetectedCodec,
  type ExportPresetId,
  type StudioProject,
} from '../types/studio';
import { createMediaCache, pauseAllCachedVideos, renderFrame, syncMediaCache } from '../utils/canvasRenderer';
import { detectBestVideoCodec, getAllSupportedCodecs, sanitizeFileName } from '../utils/codec';
import { formatTimecode, getAspectDimensions, getProjectDuration } from '../utils/time';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  project: StudioProject;
  mode: 'pro' | 'auto';
  onChangeAspectRatio?: (ratio: AspectRatio) => void;
}

type ExportPhase = 'idle' | 'recording' | 'done' | 'error';

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  project,
  mode,
  onChangeAspectRatio,
}) => {
  const supportedCodecs = useMemo(() => getAllSupportedCodecs(), []);
  const bestCodec = useMemo(() => detectBestVideoCodec(), []);

  const [presetId, setPresetId] = useState<ExportPresetId>('custom');
  const [selectedMime, setSelectedMime] = useState<string>(bestCodec?.mimeType ?? '');
  const [resolution, setResolution] = useState<'720p' | '1080p'>('720p');
  const [fps, setFps] = useState<24 | 30>(30);
  const [targetBitrate, setTargetBitrate] = useState<number>(3_200_000);
  const [exportDuration, setExportDuration] = useState<number>(15);
  const [phase, setPhase] = useState<ExportPhase>('idle');
  const [progress, setProgress] = useState<number>(0);
  const [elapsed, setElapsed] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultCodec, setResultCodec] = useState<DetectedCodec | null>(null);
  const [resultSize, setResultSize] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cancelRef = useRef<boolean>(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const totalProjectDuration = getProjectDuration(project, mode);

  const applyPreset = (id: ExportPresetId) => {
    setPresetId(id);
    const preset = EXPORT_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setResolution(preset.resolution);
    setFps(preset.fps);
    setTargetBitrate(preset.bitrate);
    if (onChangeAspectRatio && preset.id !== 'quick') {
      onChangeAspectRatio(preset.ratio);
    }
  };

  useEffect(() => {
    if (open) {
      setExportDuration(Math.max(1, Number(totalProjectDuration.toFixed(1))));
      if (!selectedMime && bestCodec) {
        setSelectedMime(bestCodec.mimeType);
      }
      setPhase('idle');
      setProgress(0);
      setElapsed(0);
      setErrorMsg('');
    } else {
      stopExport();
      if (resultUrl) {
        URL.revokeObjectURL(resultUrl);
        setResultUrl(null);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, totalProjectDuration]);

  useEffect(() => {
    return () => {
      stopExport();
      if (resultUrl) {
        URL.revokeObjectURL(resultUrl);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopExport = () => {
    cancelRef.current = true;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  };

  const activeCodec: DetectedCodec | null =
    supportedCodecs.find((c) => c.mimeType === selectedMime) ?? bestCodec;

  const handleStartExport = async () => {
    if (!activeCodec) {
      setPhase('error');
      setErrorMsg('Trình duyệt hiện tại không hỗ trợ MediaRecorder để ghi video.');
      return;
    }

    if (resultUrl) {
      URL.revokeObjectURL(resultUrl);
      setResultUrl(null);
    }

    cancelRef.current = false;
    setPhase('recording');
    setProgress(0);
    setElapsed(0);
    setErrorMsg('');

    const dims = getAspectDimensions(project.aspectRatio, resolution);
    const canvas = canvasRef.current ?? document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setPhase('error');
      setErrorMsg('Không thể khởi tạo Canvas 2D để dựng khung hình.');
      return;
    }

    const cache = createMediaCache();
    syncMediaCache(cache, project.mediaClips);

    // Give images a brief chance to finish decoding before recording starts
    await Promise.all(
      Array.from(cache.images.values()).map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((res) => {
              img.onload = () => res();
              img.onerror = () => res();
            })
      )
    );

    const stream = canvas.captureStream(fps);
    let analyser: AnalyserNode | null = null;
    let freqData: Uint8Array<ArrayBuffer> | null = null;

    if (project.audioClip?.objectUrl) {
      try {
        const audioEl = new Audio();
        audioEl.src = project.audioClip.objectUrl;
        audioEl.crossOrigin = 'anonymous';
        audioEl.currentTime = 0;
        audioRef.current = audioEl;

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const audioCtx = new AudioCtx();
        audioCtxRef.current = audioCtx;
        const source = audioCtx.createMediaElementSource(audioEl);
        const dest = audioCtx.createMediaStreamDestination();
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

        source.connect(analyser);
        analyser.connect(dest);
        // Also monitor softly during export? Keep silent/low or connect destination so browser drives clock cleanly
        dest.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
        await audioCtx.resume().catch(() => {});
        await audioEl.play().catch(() => {});
      } catch {
        // Proceed with video-only stream if audio capture fails in browser
      }
    }

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType: activeCodec.mimeType,
        videoBitsPerSecond: targetBitrate,
      });
    } catch {
      try {
        recorder = new MediaRecorder(stream);
      } catch (err) {
        setPhase('error');
        setErrorMsg(
          err instanceof Error
            ? `Không thể khởi tạo MediaRecorder: ${err.message}`
            : 'Không thể khởi tạo bộ ghi video trên trình duyệt này.'
        );
        return;
      }
    }

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    recorder.onstop = () => {
      pauseAllCachedVideos(cache);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }

      if (cancelRef.current) {
        setPhase('idle');
        setProgress(0);
        setElapsed(0);
        return;
      }

      const finalMime = recorder.mimeType || activeCodec.mimeType;
      const isActuallyMp4 = finalMime.toLowerCase().includes('mp4');
      const verifiedCodec: DetectedCodec = {
        mimeType: finalMime,
        extension: isActuallyMp4 ? 'mp4' : 'webm',
        label: activeCodec.label,
        isMp4: isActuallyMp4,
      };
      const blob = new Blob(chunks, { type: finalMime });
      const url = URL.createObjectURL(blob);
      setResultSize(blob.size);
      setResultCodec(verifiedCodec);
      setResultUrl(url);
      setProgress(100);
      setPhase('done');
    };

    recorder.onerror = () => {
      stopExport();
      setPhase('error');
      setErrorMsg('Quá trình ghi video gặp sự cố bộ nhớ hoặc codec. Hãy thử độ phân giải 720p hoặc đoạn ngắn hơn.');
    };

    recorderRef.current = recorder;
    recorder.start(250);

    const startWall = performance.now();
    const targetSec = Math.max(1, exportDuration);

    const tick = () => {
      if (cancelRef.current) return;
      const currentSec = (performance.now() - startWall) / 1000;

      if (analyser && freqData) {
        analyser.getByteFrequencyData(freqData);
      }

      renderFrame({
        ctx,
        width: dims.width,
        height: dims.height,
        project,
        mode,
        time: Math.min(currentSec, targetSec),
        isPlaying: true,
        cache,
        frequencyData: freqData,
      });

      setElapsed(Math.min(currentSec, targetSec));
      setProgress(Math.min(99, (currentSec / targetSec) * 100));

      if (currentSec >= targetSec) {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        return;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  const handleDownload = () => {
    if (!resultUrl || !resultCodec) return;
    const a = document.createElement('a');
    a.href = resultUrl;
    a.download = sanitizeFileName(
      mode === 'auto' ? project.autoMv.title || project.name : project.name,
      resultCodec.extension
    );
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  if (!open) return null;

  const dims = getAspectDimensions(project.aspectRatio, resolution);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-[#262c3a] bg-[#12151c] text-[#f1f3f5] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#262c3a] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Film className="h-5 w-5 text-[#e89b19]" />
            <h2 id="export-modal-title" className="text-base font-semibold tracking-tight">
              Xuất video ({mode === 'auto' ? 'AUTO MV' : 'PRO STUDIO V2'})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              if (phase === 'recording') stopExport();
              onClose();
            }}
            className="rounded-md p-1.5 text-[#98a2b3] transition-colors hover:bg-[#1c212c] hover:text-white"
            aria-label="Đóng cửa sổ xuất video"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          {/* Hidden/live canvas for recording */}
          <div className={phase === 'recording' ? 'block' : 'hidden'}>
            <canvas
              ref={canvasRef}
              className="mx-auto max-h-56 w-auto rounded-lg border border-[#262c3a] bg-black"
            />
          </div>

          {phase === 'idle' && (
            <>
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#98a2b3]">
                  Preset nền tảng (V3)
                </label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {EXPORT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset.id)}
                      className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                        presetId === preset.id
                          ? 'border-[#e89b19] bg-[#1f1b14]'
                          : 'border-[#242a37] bg-[#181c25] hover:border-[#374054]'
                      }`}
                    >
                      <div className="truncate text-[11px] font-semibold text-[#f1f3f5]">
                        {preset.name}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-[#98a2b3]">
                        {preset.id === 'quick' ? '720p · 24fps' : `${preset.ratio} · 1080p`}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                    Độ phân giải ({project.aspectRatio})
                  </label>
                  <select
                    value={resolution}
                    onChange={(e) => {
                      setPresetId('custom');
                      const r = e.target.value as '720p' | '1080p';
                      setResolution(r);
                      setTargetBitrate(r === '1080p' ? 5_500_000 : 3_200_000);
                    }}
                    className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-2 text-sm text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                  >
                    <option value="720p">HD 720p ({getAspectDimensions(project.aspectRatio, '720p').width}×{getAspectDimensions(project.aspectRatio, '720p').height})</option>
                    <option value="1080p">Full HD 1080p ({getAspectDimensions(project.aspectRatio, '1080p').width}×{getAspectDimensions(project.aspectRatio, '1080p').height})</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                    Tốc độ khung hình
                  </label>
                  <select
                    value={fps}
                    onChange={(e) => {
                      setPresetId('custom');
                      setFps(Number(e.target.value) as 24 | 30);
                    }}
                    className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-2 text-sm text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                  >
                    <option value={30}>30 fps (Mượt mà)</option>
                    <option value={24}>24 fps (Nhẹ RAM)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                    Codec trình duyệt hỗ trợ
                  </label>
                  {supportedCodecs.length > 0 ? (
                    <select
                      value={selectedMime}
                      onChange={(e) => setSelectedMime(e.target.value)}
                      className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-2 text-sm text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                    >
                      {supportedCodecs.map((codec) => (
                        <option key={codec.mimeType} value={codec.mimeType}>
                          {codec.label} (.{codec.extension})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                      Trình duyệt không hỗ trợ MediaRecorder.
                    </div>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                    Thời lượng kết xuất (giây)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={Math.max(10, Math.ceil(totalProjectDuration))}
                      step={0.5}
                      value={exportDuration}
                      onChange={(e) => setExportDuration(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-2 font-mono text-sm text-[#f1f3f5] tabular-nums focus:border-[#e89b19] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setExportDuration(Math.min(10, Math.max(1, totalProjectDuration)))}
                      className="shrink-0 rounded-lg border border-[#2b3242] bg-[#181c25] px-2.5 py-2 text-xs text-[#d0d5dd] transition-colors hover:bg-[#202531] whitespace-nowrap"
                    >
                      Thử 10s
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 border-t border-[#262c3a] pt-4 text-xs leading-relaxed text-[#98a2b3]">
                <p>
                  Định dạng xuất thực tế:{' '}
                  <span className="font-medium text-[#f1f3f5]">
                    {activeCodec ? `${activeCodec.label} (.${activeCodec.extension})` : 'Chưa phát hiện'}
                  </span>
                  {activeCodec && !activeCodec.isMp4 && (
                    <span> — Trình duyệt không có codec MP4 tương thích nên hệ thống dùng WebM chuẩn (không đổi đuôi giả sang .mp4).</span>
                  )}
                </p>
                <p>
                  Kích thước: <span className="font-mono tabular-nums text-[#f1f3f5]">{dims.width}×{dims.height}</span> · Nên xuất thử đoạn ngắn (5–10s) trước khi kết xuất dự án dài. Kết xuất chạy theo thời gian thực ngay trong trình duyệt.
                </p>
              </div>
            </>
          )}

          {phase === 'recording' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#f1f3f5]">
                  Đang dựng khung hình & ghi {activeCodec?.extension.toUpperCase()}...
                </span>
                <span className="font-mono tabular-nums text-[#e89b19]">
                  {formatTimecode(elapsed)} / {formatTimecode(exportDuration)} ({Math.round(progress)}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#202531]">
                <div
                  className="h-full bg-[#e89b19] transition-[width] duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-xs text-[#98a2b3]">
                Giữ nguyên tab trình duyệt này đang mở để MediaRecorder ghi đều khung hình và âm thanh.
              </p>
            </div>
          )}

          {phase === 'done' && resultUrl && resultCodec && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-medium text-emerald-400">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Đã kết xuất xong tệp .{resultCodec.extension.toUpperCase()} ({(resultSize / (1024 * 1024)).toFixed(2)} MB)
                </span>
              </div>
              <video
                src={resultUrl}
                controls
                className="max-h-64 w-full rounded-lg border border-[#262c3a] bg-black"
              />
              <p className="text-xs text-[#98a2b3]">
                MIME thực tế: <span className="font-mono text-[#d0d5dd]">{resultCodec.mimeType}</span>
              </p>
            </div>
          )}

          {phase === 'error' && (
            <div className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-end gap-3 border-t border-[#262c3a] px-6 py-4">
          {phase === 'idle' && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-4 py-2 text-sm font-medium text-[#d0d5dd] transition-colors hover:bg-[#1c212c] whitespace-nowrap"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={handleStartExport}
                disabled={!activeCodec}
                className="inline-flex items-center gap-2 rounded-lg bg-[#e89b19] px-5 py-2 text-sm font-semibold text-[#0b0d11] transition-colors hover:bg-[#f5ad2e] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
              >
                <Film className="h-4 w-4" />
                Bắt đầu xuất
              </button>
            </>
          )}

          {phase === 'recording' && (
            <button
              type="button"
              onClick={stopExport}
              className="inline-flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/15 px-4 py-2 text-sm font-medium text-red-200 transition-colors hover:bg-red-500/25 whitespace-nowrap"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Hủy xuất
            </button>
          )}

          {phase === 'done' && (
            <>
              <button
                type="button"
                onClick={() => setPhase('idle')}
                className="rounded-lg px-4 py-2 text-sm font-medium text-[#d0d5dd] transition-colors hover:bg-[#1c212c] whitespace-nowrap"
              >
                Xuất lại
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-2 rounded-lg bg-[#e89b19] px-5 py-2 text-sm font-semibold text-[#0b0d11] transition-colors hover:bg-[#f5ad2e] whitespace-nowrap"
              >
                <Download className="h-4 w-4" />
                Tải về .{resultCodec?.extension ?? 'webm'}
              </button>
            </>
          )}

          {phase === 'error' && (
            <button
              type="button"
              onClick={() => setPhase('idle')}
              className="rounded-lg bg-[#e89b19] px-5 py-2 text-sm font-semibold text-[#0b0d11] transition-colors hover:bg-[#f5ad2e] whitespace-nowrap"
            >
              Thử lại
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
