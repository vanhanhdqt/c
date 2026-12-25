import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AudioLines,
  CheckCircle2,
  Clapperboard,
  Download,
  Loader2,
  Music,
  Pause,
  Play,
  Sparkles,
  Subtitles,
  Upload,
} from 'lucide-react';
import {
  VISUAL_STYLES,
  type AudioAnalysis,
  type MediaClip,
  type StudioProject,
  type StoryboardPlan,
  type TextClip,
} from '../types/studio';
import { analyzeAudioTrack, encodeAudioForTranscription } from '../utils/audioAnalysis';
import { downloadSrtFile } from '../utils/srt';
import { createId, formatShortTime, getProjectDuration } from '../utils/time';

interface AiStudioViewProps {
  project: StudioProject;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onImportAudioFile: (file: File) => Promise<void>;
  onJumpToPro: () => void;
  onNotify: (kind: 'success' | 'error' | 'info', message: string) => void;
}

interface SyncCue {
  text: string;
  startTime: number;
  duration: number;
  section?: string;
}

const SECTION_COLORS: Record<string, string> = {
  intro: 'bg-sky-500/25 border-sky-400/50 text-sky-200',
  verse: 'bg-slate-500/25 border-slate-400/40 text-slate-200',
  chorus: 'bg-amber-500/25 border-amber-400/60 text-amber-200',
  climax: 'bg-rose-500/25 border-rose-400/60 text-rose-200',
  outro: 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200',
};

export const AiStudioView: React.FC<AiStudioViewProps> = ({
  project,
  onUpdateProject,
  onImportAudioFile,
  onJumpToPro,
  onNotify,
}) => {
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const tapAudioRef = useRef<HTMLAudioElement | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [syncingLyrics, setSyncingLyrics] = useState(false);
  const [generatingBoard, setGeneratingBoard] = useState(false);

  const [lyricsDraft, setLyricsDraft] = useState<string>(project.autoMv.lyricsText || '');
  const [syncedCues, setSyncedCues] = useState<SyncCue[]>([]);

  // Tap-to-Sync Karaoke state
  const [tapActive, setTapActive] = useState(false);
  const [tapIdx, setTapIdx] = useState(0);
  const [tapTime, setTapTime] = useState(0);
  const [tapStamps, setTapStamps] = useState<Array<{ text: string; startTime: number }>>([]);

  useEffect(() => {
    if (!lyricsDraft && project.autoMv.lyricsText) {
      setLyricsDraft(project.autoMv.lyricsText);
    }
  }, [project.autoMv.lyricsText, lyricsDraft]);

  const analysis: AudioAnalysis | undefined = project.audioClip?.analysis;
  const duration = project.audioClip?.duration || getProjectDuration(project, 'auto');
  const rawLines = lyricsDraft
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  // Stop tap playback on unmount
  useEffect(() => {
    return () => {
      if (tapAudioRef.current) {
        tapAudioRef.current.pause();
      }
    };
  }, []);

  // Keyboard Space handler for Tap-to-Sync Karaoke
  useEffect(() => {
    if (!tapActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        recordTapStamp();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tapActive, tapIdx, rawLines]);

  const handleAnalyzeAudio = async () => {
    if (!project.audioClip?.blob) {
      onNotify('info', 'Hãy thêm một file nhạc nền trước khi phân tích nhịp và cấu trúc.');
      return;
    }
    setAnalyzing(true);
    try {
      const result = await analyzeAudioTrack(project.audioClip.blob);
      onUpdateProject((prev) => ({
        ...prev,
        audioClip: prev.audioClip ? { ...prev.audioClip, analysis: result } : null,
      }));
      onNotify(
        'success',
        `Đã phân tích xong: ~${result.bpm} BPM, ${result.beatTimes.length} nhịp, ${result.sections.length} đoạn cấu trúc.`
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Không thể phân tích file nhạc này.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAlignMediaToBeats = () => {
    if (project.mediaClips.length === 0) {
      onNotify('info', 'Hãy thêm ảnh/video trên PRO STUDIO trước khi căn theo nhịp.');
      return;
    }
    if (!analysis || analysis.beatTimes.length < 2) {
      onNotify('info', 'Hãy chạy Phân tích nhịp & cấu trúc trước.');
      return;
    }

    const total = project.audioClip?.duration || duration;
    const beatPeriod = 60 / Math.max(60, analysis.bpm);
    // Choose natural bar length (4 or 8 beats) matching total duration and clip count
    const idealEach = total / project.mediaClips.length;
    const beatsPerClip = Math.max(
      1,
      Math.round(idealEach / Math.max(0.25, beatPeriod))
    );
    const snappedDur = Math.max(1, Number((beatsPerClip * beatPeriod).toFixed(2)));

    onUpdateProject((prev) => {
      const nextMedia: MediaClip[] = prev.mediaClips.map((clip, i) => ({
        ...clip,
        duration:
          i === prev.mediaClips.length - 1
            ? Math.max(1, Number(Math.max(snappedDur, total - snappedDur * i).toFixed(2)))
            : snappedDur,
        transition: 'fade',
        fadeIn: Math.min(0.6, Number((beatPeriod * 0.6).toFixed(2))),
      }));
      return { ...prev, mediaClips: nextMedia };
    });

    onNotify(
      'success',
      `Đã căn chỉnh ${project.mediaClips.length} clip theo nhịp ${analysis.bpm} BPM (${beatsPerClip} phách / clip).`
    );
  };

  const handleTranscribeAudio = async () => {
    if (!project.audioClip?.blob) {
      onNotify('info', 'Hãy nhập một file nhạc nền trước khi tạo phụ đề tự động.');
      return;
    }
    setTranscribing(true);
    try {
      const encoded = await encodeAudioForTranscription(project.audioClip.blob, 180);
      const res = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: encoded.base64,
          mimeType: encoded.mimeType,
          duration: encoded.usedSeconds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Tách phụ đề thất bại.');
      }
      if (!data.text) {
        onNotify('info', 'Không phát hiện lời hát rõ ràng trong đoạn âm thanh này.');
        return;
      }
      setLyricsDraft(data.text);
      onUpdateProject((prev) => ({
        ...prev,
        autoMv: { ...prev.autoMv, lyricsText: data.text },
      }));
      onNotify('success', `Đã tách tự động ${data.lines?.length ?? 0} dòng lời bài hát bằng AI.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi khi tách phụ đề tự động.');
    } finally {
      setTranscribing(false);
    }
  };

  const handleAiSyncLyrics = async () => {
    if (rawLines.length === 0) {
      onNotify('info', 'Hãy nhập hoặc tách tự động lời bài hát trước khi đồng bộ.');
      return;
    }
    setSyncingLyrics(true);
    try {
      const res = await fetch('/api/ai/lyrics-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: project.autoMv.title || project.name,
          lyrics: lyricsDraft,
          duration,
          bpm: analysis?.bpm ?? 110,
          sections: analysis?.sections ?? [],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Không thể đồng bộ lời bài hát bằng AI.');
      }
      const cues: SyncCue[] = Array.isArray(data.cues) ? data.cues : [];
      setSyncedCues(cues);
      onUpdateProject((prev) => ({
        ...prev,
        autoMv: { ...prev.autoMv, lyricsText: lyricsDraft },
      }));
      onNotify('success', `Đã đồng bộ timestamp Karaoke cho ${cues.length} dòng lời.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi đồng bộ AI.');
    } finally {
      setSyncingLyrics(false);
    }
  };

  const startTapSync = () => {
    if (!project.audioClip?.objectUrl) {
      onNotify('info', 'Hãy thêm file nhạc nền để bấm nhịp Karaoke.');
      return;
    }
    if (rawLines.length === 0) {
      onNotify('info', 'Hãy nhập lời bài hát (mỗi câu một dòng) trước khi bấm nhịp.');
      return;
    }
    setTapStamps([]);
    setTapIdx(0);
    setTapTime(0);
    setTapActive(true);
    if (tapAudioRef.current) {
      tapAudioRef.current.src = project.audioClip.objectUrl;
      tapAudioRef.current.currentTime = 0;
      tapAudioRef.current.play().catch(() => {});
    }
  };

  const stopTapSync = () => {
    setTapActive(false);
    if (tapAudioRef.current) {
      tapAudioRef.current.pause();
    }
    if (tapStamps.length > 0) {
      const generated: SyncCue[] = tapStamps.map((stamp, i) => {
        const nextStart =
          i < tapStamps.length - 1 ? tapStamps[i + 1].startTime : Math.max(stamp.startTime + 2.5, duration);
        return {
          text: stamp.text,
          startTime: Number(stamp.startTime.toFixed(2)),
          duration: Math.max(0.6, Number((nextStart - stamp.startTime).toFixed(2))),
          section: 'Karaoke',
        };
      });
      setSyncedCues(generated);
      onNotify('success', `Đã ghi xong timestamp Karaoke cho ${generated.length} dòng.`);
    }
  };

  const recordTapStamp = () => {
    const audioEl = tapAudioRef.current;
    const t = audioEl ? audioEl.currentTime : tapTime;
    if (tapIdx >= rawLines.length) {
      stopTapSync();
      return;
    }
    const nextStamp = { text: rawLines[tapIdx], startTime: t };
    const updated = [...tapStamps, nextStamp];
    setTapStamps(updated);

    if (tapIdx + 1 >= rawLines.length) {
      setTapActive(false);
      if (audioEl) audioEl.pause();
      const generated: SyncCue[] = updated.map((stamp, i) => {
        const nextStart =
          i < updated.length - 1 ? updated[i + 1].startTime : Math.max(stamp.startTime + 3, duration);
        return {
          text: stamp.text,
          startTime: Number(stamp.startTime.toFixed(2)),
          duration: Math.max(0.6, Number((nextStart - stamp.startTime).toFixed(2))),
          section: 'Karaoke',
        };
      });
      setSyncedCues(generated);
      onNotify('success', `Hoàn tất bấm nhịp Karaoke (${generated.length} dòng).`);
    } else {
      setTapIdx(tapIdx + 1);
    }
  };

  const applyCuesToTimeline = (asKaraoke: boolean) => {
    if (syncedCues.length === 0) {
      onNotify('info', 'Chưa có mốc timestamp nào. Hãy chạy Đồng bộ AI hoặc Tap-to-Sync.');
      return;
    }
    const clips: TextClip[] = syncedCues.map((cue) => ({
      id: createId('text'),
      name: cue.text.slice(0, 28),
      text: cue.text,
      startTime: Number(Math.max(0, cue.startTime).toFixed(2)),
      duration: Number(Math.max(0.6, cue.duration).toFixed(2)),
      color: '#FFFFFF',
      fontSize: 40,
      position: 'bottom',
      fadeIn: 0.25,
      fadeOut: 0.2,
      transition: 'fade',
      karaoke: asKaraoke,
      highlightColor: '#F5AD2E',
    }));

    onUpdateProject((prev) => ({
      ...prev,
      textClips: clips,
      autoMv: {
        ...prev.autoMv,
        lyricsText: lyricsDraft,
        karaokeMode: asKaraoke,
      },
    }));
    onNotify('success', `Đã đưa ${clips.length} dòng ${asKaraoke ? 'Karaoke' : 'phụ đề'} lên timeline PRO STUDIO.`);
    onJumpToPro();
  };

  const handleGenerateStoryboard = async () => {
    setGeneratingBoard(true);
    try {
      const res = await fetch('/api/ai/storyboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: project.autoMv.title || project.name,
          artist: project.autoMv.artist,
          lyrics: lyricsDraft,
          duration,
          bpm: analysis?.bpm ?? 110,
          sections: analysis?.sections ?? [],
          mediaCount: project.mediaClips.length,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Không thể tạo gợi ý storyboard.');
      }
      const plan: StoryboardPlan = {
        ...data,
        createdAt: Date.now(),
      };
      onUpdateProject((prev) => ({ ...prev, storyboard: plan }));
      onNotify('success', `Đã tạo storyboard gồm ${plan.scenes.length} phân cảnh.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi tạo storyboard AI.');
    } finally {
      setGeneratingBoard(false);
    }
  };

  const handleApplyStoryboard = () => {
    const plan = project.storyboard;
    if (!plan) return;

    const textOverlays: TextClip[] = plan.scenes
      .filter((s) => s.textOverlay.trim().length > 0)
      .map((s) => ({
        id: createId('text'),
        name: s.label.slice(0, 28),
        text: s.textOverlay,
        startTime: Number(Math.max(0, s.startTime).toFixed(1)),
        duration: Number(Math.max(1.5, Math.min(s.duration, 5)).toFixed(1)),
        color: s.color || '#FFFFFF',
        fontSize: 44,
        position: s.section.toLowerCase().includes('mở') ? 'center' : 'bottom',
        fadeIn: 0.45,
        fadeOut: 0.4,
        transition: 'fade',
        karaoke: false,
      }));

    onUpdateProject((prev) => ({
      ...prev,
      visualStyleInPro: plan.recommendedStyle,
      showVisualizerInPro: plan.recommendedVisualizer !== 'none',
      visualizerModeInPro: plan.recommendedVisualizer,
      autoMv: {
        ...prev.autoMv,
        style: plan.recommendedStyle,
        visualizer: plan.recommendedVisualizer,
      },
      textClips: prev.textClips.length > 0 ? prev.textClips : textOverlays,
    }));

    const styleName =
      VISUAL_STYLES.find((st) => st.id === plan.recommendedStyle)?.name ?? plan.recommendedStyle;
    onNotify('success', `Đã áp dụng tông màu "${styleName}" và cấu hình visualizer lên Studio.`);
    onJumpToPro();
  };

  const handleExportSrt = () => {
    const sourceClips: TextClip[] =
      syncedCues.length > 0
        ? syncedCues.map((cue, i) => ({
            id: `srt-${i}`,
            name: cue.text,
            text: cue.text,
            startTime: cue.startTime,
            duration: cue.duration,
            color: '#FFFFFF',
            fontSize: 40,
            position: 'bottom',
            fadeIn: 0,
            transition: 'none',
          }))
        : project.textClips;

    if (sourceClips.length === 0) {
      onNotify('info', 'Chưa có phụ đề hoặc lớp chữ để xuất tệp .SRT.');
      return;
    }

    downloadSrtFile(sourceClips, project.autoMv.title || project.name);
    onNotify('success', `Đã tải xuống tệp phụ đề .SRT (${sourceClips.length} dòng).`);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-5 py-8">
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.ogg,.m4a"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file) await onImportAudioFile(file);
          e.target.value = '';
        }}
      />
      <audio
        ref={tapAudioRef}
        onTimeUpdate={(e) => setTapTime(e.currentTarget.currentTime)}
        onEnded={stopTapSync}
      />

      {/* Page Heading */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[#202531] pb-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#e89b19]">TOP 1 · Phiên bản V3 – AI Music Video</p>
          <h1 className="text-2xl font-bold tracking-tight text-[#f1f3f5] sm:text-3xl">
            AI Studio: Nhịp điệu, Storyboard & Karaoke
          </h1>
          <p className="max-w-2xl text-sm text-[#98a2b3]">
            Phân tích cấu trúc bài nhạc trực tiếp trong trình duyệt, tách phụ đề tự động, đồng bộ Karaoke và gợi ý phân cảnh bằng Gemini.
          </p>
        </div>
        <button
          type="button"
          onClick={() => audioInputRef.current?.click()}
          className="inline-flex items-center gap-2 rounded-lg border border-[#2b3242] bg-[#181c25] px-4 py-2 text-xs font-medium text-[#f1f3f5] transition-colors hover:bg-[#222836]"
        >
          {project.audioClip ? (
            <>
              <Music className="h-4 w-4 text-emerald-400" />
              {project.audioClip.name} ({formatShortTime(project.audioClip.duration)})
            </>
          ) : (
            <>
              <Upload className="h-4 w-4 text-[#e89b19]" />
              Nhập nhạc nền để phân tích
            </>
          )}
        </button>
      </header>

      {/* Section 1: Web Audio Beat & Song Structure Analysis */}
      <section className="rounded-xl border border-[#262c3a] bg-[#12151c] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#f1f3f5]">
              <Activity className="h-4 w-4 text-emerald-400" />
              1. Phân tích nhịp & cấu trúc bài nhạc
            </h2>
            <p className="text-xs text-[#98a2b3]">
              Xử lý cục bộ bằng Web Audio API: nhận diện BPM, điểm nhịp và các đoạn Mở đầu, Phiên khúc, Điệp khúc, Cao trào.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAnalyzeAudio}
              disabled={analyzing || !project.audioClip}
              className="inline-flex items-center gap-2 rounded-lg bg-[#e89b19] px-4 py-2 text-xs font-semibold text-[#0b0d11] transition-colors hover:bg-[#f5ad2e] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {analyzing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <AudioLines className="h-3.5 w-3.5" />}
              {analyzing ? 'Đang phân tích...' : 'Phân tích bài nhạc'}
            </button>
            {analysis && (
              <button
                type="button"
                onClick={handleAlignMediaToBeats}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#2b3242] bg-[#181c25] px-3.5 py-2 text-xs font-medium text-[#d0d5dd] transition-colors hover:bg-[#222836]"
              >
                Căn chỉnh ảnh theo nhịp
              </button>
            )}
          </div>
        </div>

        {!analysis ? (
          <div className="rounded-lg border border-dashed border-[#2b3242] bg-[#0e1015] py-8 text-center text-xs text-[#98a2b3]">
            {project.audioClip
              ? 'Nhấn "Phân tích bài nhạc" để đo BPM, điểm nhịp và đường cong năng lượng.'
              : 'Chưa có file nhạc nền. Hãy nhập MP3/WAV/OGG/M4A ở góc trên phải.'}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-6 border-b border-[#202531] pb-3 text-sm">
              <div>
                <span className="text-xs text-[#98a2b3]">Nhịp độ ước tính</span>
                <div className="font-mono text-lg font-bold tabular-nums text-[#f1f3f5]">
                  {analysis.bpm} BPM
                </div>
              </div>
              <div>
                <span className="text-xs text-[#98a2b3]">Số phách phát hiện</span>
                <div className="font-mono text-lg font-bold tabular-nums text-[#f1f3f5]">
                  {analysis.beatTimes.length}
                </div>
              </div>
              <div>
                <span className="text-xs text-[#98a2b3]">Cấu trúc phân đoạn</span>
                <div className="font-mono text-lg font-bold tabular-nums text-[#f1f3f5]">
                  {analysis.sections.length} đoạn
                </div>
              </div>
            </div>

            {/* Energy envelope chart */}
            <div className="space-y-1.5">
              <div className="flex h-20 items-end gap-[2px] rounded-lg border border-[#202531] bg-[#0a0c10] p-2">
                {analysis.energyCurve.filter((_, i) => i % Math.max(1, Math.floor(analysis.energyCurve.length / 110)) === 0).map((lvl, idx) => (
                  <div
                    key={idx}
                    className="flex-1 rounded-t-xs transition-all"
                    style={{
                      height: `${Math.max(8, Math.round(lvl * 100))}%`,
                      backgroundColor: lvl > 0.78 ? '#f59e0b' : lvl > 0.5 ? '#38bdf8' : '#475569',
                    }}
                  />
                ))}
              </div>
              {/* Labeled structure bar */}
              <div className="flex gap-1">
                {analysis.sections.map((sec) => {
                  const pct = duration > 0 ? ((sec.endTime - sec.startTime) / duration) * 100 : 20;
                  return (
                    <div
                      key={sec.id}
                      style={{ width: `${Math.max(8, pct)}%` }}
                      className={`truncate rounded-md border px-2 py-1 text-[11px] font-medium ${
                        SECTION_COLORS[sec.kind] ?? SECTION_COLORS.verse
                      }`}
                      title={`${sec.label}: ${formatShortTime(sec.startTime)} – ${formatShortTime(sec.endTime)}`}
                    >
                      {sec.label} · {formatShortTime(sec.startTime)}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Section 2: Auto Subtitles & Karaoke Sync */}
      <section className="rounded-xl border border-[#262c3a] bg-[#12151c] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#f1f3f5]">
              <Subtitles className="h-4 w-4 text-amber-400" />
              2. Phụ đề tự động & Đồng bộ Karaoke
            </h2>
            <p className="text-xs text-[#98a2b3]">
              Tự tách lời từ audio, ước tính timestamp theo cấu trúc nhạc, bấm phím Space để ghi nhịp Karaoke hoặc xuất file .SRT.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTranscribeAudio}
              disabled={transcribing || !project.audioClip}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2b3242] bg-[#181c25] px-3.5 py-2 text-xs font-medium text-[#f1f3f5] transition-colors hover:bg-[#222836] disabled:opacity-45"
            >
              {transcribing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-[#e89b19]" />}
              {transcribing ? 'Đang tách lời...' : 'Tách lời từ nhạc (AI)'}
            </button>
            <button
              type="button"
              onClick={handleExportSrt}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2b3242] bg-[#181c25] px-3.5 py-2 text-xs font-medium text-[#d0d5dd] transition-colors hover:bg-[#222836]"
            >
              <Download className="h-3.5 w-3.5" />
              Xuất .SRT
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            <label className="block text-xs font-medium text-[#98a2b3]">
              Lời bài hát (mỗi câu một dòng · {rawLines.length} dòng)
            </label>
            <textarea
              rows={8}
              value={lyricsDraft}
              onChange={(e) => {
                setLyricsDraft(e.target.value);
                onUpdateProject((prev) => ({
                  ...prev,
                  autoMv: { ...prev.autoMv, lyricsText: e.target.value },
                }));
              }}
              placeholder={'Dán lời bài hát hoặc nhấn "Tách lời từ nhạc (AI)"...\nVí dụ:\nĐêm nay gió khẽ qua thềm\nÁnh đèn phố cũ êm đềm trôi'}
              className="w-full resize-y rounded-lg border border-[#2b3242] bg-[#0e1015] px-3.5 py-2.5 text-sm leading-relaxed text-[#f1f3f5] placeholder-[#667085] focus:border-[#e89b19] focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAiSyncLyrics}
                disabled={syncingLyrics || rawLines.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#e89b19] px-4 py-2 text-xs font-semibold text-[#0b0d11] transition-colors hover:bg-[#f5ad2e] disabled:opacity-45"
              >
                {syncingLyrics ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                Đồng bộ bằng AI
              </button>
              {!tapActive ? (
                <button
                  type="button"
                  onClick={startTapSync}
                  disabled={!project.audioClip || rawLines.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#2b3242] bg-[#181c25] px-3.5 py-2 text-xs font-medium text-[#f1f3f5] transition-colors hover:bg-[#222836] disabled:opacity-45"
                >
                  <Play className="h-3.5 w-3.5 text-emerald-400" />
                  Tap-to-Sync Karaoke
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopTapSync}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-3.5 py-2 text-xs font-medium text-red-200"
                >
                  <Pause className="h-3.5 w-3.5" />
                  Dừng & Lưu mốc
                </button>
              )}
            </div>
          </div>

          {/* Right column: Tap-to-Sync live card OR Synced cues list */}
          <div className="flex flex-col space-y-3">
            {tapActive ? (
              <div className="flex flex-1 flex-col justify-between rounded-lg border border-[#e89b19] bg-[#1a1710] p-5 space-y-4">
                <div className="flex items-center justify-between text-xs text-[#fcd34d]">
                  <span>Đang ghi mốc Karaoke · Dòng {tapIdx + 1}/{rawLines.length}</span>
                  <span className="font-mono tabular-nums">{formatShortTime(tapTime)}</span>
                </div>
                <div className="space-y-1.5">
                  <div className="text-lg font-semibold text-white">
                    {rawLines[tapIdx] ?? 'Hoàn tất'}
                  </div>
                  {rawLines[tapIdx + 1] && (
                    <div className="text-xs text-[#98a2b3]">Tiếp theo: {rawLines[tapIdx + 1]}</div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={recordTapStamp}
                  className="w-full rounded-lg bg-[#e89b19] py-3 text-sm font-semibold text-[#0b0d11] transition-colors hover:bg-[#f5ad2e]"
                >
                  Ghim câu này (hoặc nhấn phím Space)
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#98a2b3]">
                    Mốc thời gian đã đồng bộ ({syncedCues.length})
                  </span>
                  {syncedCues.length > 0 && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => applyCuesToTimeline(false)}
                        className="text-xs font-medium text-[#d0d5dd] hover:text-white"
                      >
                        Đưa thành phụ đề
                      </button>
                      <button
                        type="button"
                        onClick={() => applyCuesToTimeline(true)}
                        className="text-xs font-semibold text-[#e89b19] hover:text-[#f5ad2e]"
                      >
                        Áp dụng Karaoke
                      </button>
                    </div>
                  )}
                </div>
                <div className="max-h-60 flex-1 overflow-y-auto rounded-lg border border-[#202531] bg-[#0e1015] divide-y divide-[#1a1f2b]">
                  {syncedCues.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#98a2b3]">
                      Kết quả timestamp sẽ xuất hiện tại đây sau khi bạn đồng bộ AI hoặc bấm nhịp Tap-to-Sync.
                    </div>
                  ) : (
                    syncedCues.map((cue, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                        <span className="truncate text-[#f1f3f5]">{cue.text}</span>
                        <span className="shrink-0 font-mono tabular-nums text-[#98a2b3]">
                          {formatShortTime(cue.startTime)} · {cue.duration.toFixed(1)}s
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Section 3: AI Storyboard */}
      <section className="rounded-xl border border-[#262c3a] bg-[#12151c] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#f1f3f5]">
              <Clapperboard className="h-4 w-4 text-sky-400" />
              3. Gợi ý Storyboard AI theo lời bài hát & cấu trúc nhạc
            </h2>
            <p className="text-xs text-[#98a2b3]">
              Tạo kế hoạch phân cảnh, đề xuất phong cách màu, visualizer và câu chữ điểm nhấn để áp dụng thẳng vào PRO STUDIO.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleGenerateStoryboard}
              disabled={generatingBoard}
              className="inline-flex items-center gap-2 rounded-lg bg-[#e89b19] px-4 py-2 text-xs font-semibold text-[#0b0d11] transition-colors hover:bg-[#f5ad2e] disabled:opacity-45"
            >
              {generatingBoard ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              {generatingBoard ? 'Đang lên kịch bản...' : 'Tạo gợi ý Storyboard'}
            </button>
            {project.storyboard && (
              <button
                type="button"
                onClick={handleApplyStoryboard}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-200 transition-colors hover:bg-emerald-500/25"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Áp dụng lên Timeline
              </button>
            )}
          </div>
        </div>

        {!project.storyboard ? (
          <div className="rounded-lg border border-dashed border-[#2b3242] bg-[#0e1015] py-8 text-center text-xs text-[#98a2b3]">
            Chưa có storyboard. Nhấn "Tạo gợi ý Storyboard" để AI đề xuất kịch bản hình ảnh theo bài hát của bạn.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[#202531] pb-3">
              <div>
                <span className="text-xs font-semibold text-[#e89b19]">{project.storyboard.mood}</span>
                <p className="mt-0.5 text-sm text-[#d0d5dd]">{project.storyboard.summary}</p>
              </div>
              <div className="text-xs text-[#98a2b3]">
                Đề xuất style:{' '}
                <span className="font-medium text-[#f1f3f5]">
                  {VISUAL_STYLES.find((s) => s.id === project.storyboard?.recommendedStyle)?.name ?? project.storyboard.recommendedStyle}
                </span>
                {' · '}Visualizer:{' '}
                <span className="font-medium text-[#f1f3f5]">{project.storyboard.recommendedVisualizer}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {project.storyboard.scenes.map((scene, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-[#242a37] bg-[#181c25] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#f1f3f5]">
                      {idx + 1}. {scene.label}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#98a2b3]">
                      {scene.section} · {formatShortTime(scene.startTime)} ({scene.duration.toFixed(1)}s)
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#98a2b3]">{scene.visualPrompt}</p>
                  {scene.textOverlay && (
                    <div className="flex items-center gap-2 pt-1 text-xs">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: scene.color || '#FFFFFF' }}
                      />
                      <span className="font-medium text-[#f1f3f5]">“{scene.textOverlay}”</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
