import React, { useRef } from 'react';
import {
  ArrowRight,
  Film,
  ImagePlus,
  Music,
  Trash2,
} from 'lucide-react';
import {
  VISUAL_STYLES,
  type AspectRatio,
  type AutoMvConfig,
  type StudioProject,
  type TextClip,
  type VisualizerMode,
} from '../types/studio';
import { createId, formatShortTime, getProjectDuration } from '../utils/time';
import { StudioPreview } from './StudioPreview';

interface AutoMvViewProps {
  project: StudioProject;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onImportMediaFiles: (files: FileList | File[]) => Promise<void>;
  onImportAudioFile: (file: File) => Promise<void>;
  onOpenExport: () => void;
  onTransferToProStudio: () => void;
  currentTime: number;
  onTimeChange: (time: number) => void;
  isPlaying: boolean;
  onPlayingChange: (playing: boolean) => void;
  isBusy: boolean;
}

const ASPECT_OPTIONS: AspectRatio[] = ['16:9', '9:16', '1:1'];

const VISUALIZER_OPTIONS: Array<{ id: VisualizerMode; label: string }> = [
  { id: 'bars', label: 'Cột sóng' },
  { id: 'wave', label: 'Đường sóng' },
  { id: 'ring', label: 'Vòng tròn' },
  { id: 'none', label: 'Tắt' },
];

export const AutoMvView: React.FC<AutoMvViewProps> = ({
  project,
  onUpdateProject,
  onImportMediaFiles,
  onImportAudioFile,
  onOpenExport,
  onTransferToProStudio,
  currentTime,
  onTimeChange,
  isPlaying,
  onPlayingChange,
  isBusy,
}) => {
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const updateAutoMv = (patch: Partial<AutoMvConfig>) => {
    onUpdateProject((prev) => ({
      ...prev,
      autoMv: { ...prev.autoMv, ...patch },
    }));
  };

  const handleSyncLyricsToProTimeline = () => {
    const rawLines = project.autoMv.lyricsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const total = getProjectDuration(project, 'auto');
    const introOffset = project.autoMv.showTitle ? Math.min(3.2, total * 0.14) : 0;

    const generatedTexts: TextClip[] = [];

    if (project.autoMv.showTitle && project.autoMv.title.trim()) {
      generatedTexts.push({
        id: createId('text'),
        name: project.autoMv.title.trim().slice(0, 28),
        text: project.autoMv.artist.trim()
          ? `${project.autoMv.title.trim()}\n${project.autoMv.artist.trim()}`
          : project.autoMv.title.trim(),
        startTime: 0,
        duration: Math.min(4.5, Math.max(2, total * 0.2)),
        color: '#FFFFFF',
        fontSize: 48,
        position: 'center',
        fadeIn: 0.5,
        transition: 'fade',
      });
    }

    if (rawLines.length > 0) {
      const remaining = Math.max(1, total - introOffset);
      const each = remaining / rawLines.length;
      rawLines.forEach((line, idx) => {
        generatedTexts.push({
          id: createId('text'),
          name: line.slice(0, 28),
          text: line,
          startTime: Number((introOffset + idx * each).toFixed(1)),
          duration: Math.max(0.8, Number(each.toFixed(1))),
          color: '#FFFFFF',
          fontSize: 38,
          position: 'bottom',
          fadeIn: 0.3,
          fadeOut: 0.2,
          transition: 'fade',
          karaoke: project.autoMv.karaokeMode,
          highlightColor: '#F5AD2E',
        });
      });
    }

    onUpdateProject((prev) => ({
      ...prev,
      name: prev.autoMv.title.trim() || prev.name,
      visualStyleInPro: prev.autoMv.style,
      showVisualizerInPro: prev.autoMv.visualizer !== 'none',
      visualizerModeInPro: prev.autoMv.visualizer,
      textClips: generatedTexts.length > 0 ? generatedTexts : prev.textClips,
    }));

    onTransferToProStudio();
  };

  const lyricCount = project.autoMv.lyricsText
    .split('\n')
    .filter((l) => l.trim().length > 0).length;

  return (
    <div className="flex min-h-[calc(100vh-56px)] flex-col bg-[#0b0d11] lg:h-[calc(100vh-56px)] lg:flex-row lg:overflow-hidden">
      <input
        ref={mediaInputRef}
        type="file"
        multiple
        accept="image/*,video/*"
        className="hidden"
        onChange={async (e) => {
          if (e.target.files && e.target.files.length > 0) {
            await onImportMediaFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.ogg,.m4a"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file) {
            await onImportAudioFile(file);
          }
          e.target.value = '';
        }}
      />

      {/* Left Control Column */}
      <aside className="flex w-full shrink-0 flex-col border-b border-[#202531] bg-[#12151c] lg:w-[400px] lg:border-b-0 lg:border-r">
        <div className="border-b border-[#202531] px-5 py-4">
          <h1 className="text-base font-semibold tracking-tight text-[#f1f3f5]">
            AUTO MV – Tạo video nhanh
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-[#98a2b3]">
            Nhập nhạc, ảnh/video, tiêu đề và lời bài hát từng dòng để dựng MV tự động ngay trên trình duyệt.
          </p>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {/* 1. Music */}
          <section className="space-y-2.5">
            <h2 className="text-xs font-semibold text-[#d0d5dd]">
              1. Nhạc nền (MP3, WAV, OGG, M4A)
            </h2>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => audioInputRef.current?.click()}
              className="flex w-full items-center justify-between rounded-lg border border-[#2b3242] bg-[#181c25] px-3.5 py-2.5 text-left text-sm transition-colors hover:border-[#e89b19]/60 hover:bg-[#1f2430] disabled:opacity-50"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Music className="h-4 w-4 shrink-0 text-emerald-400" />
                <span className="truncate font-medium text-[#f1f3f5]">
                  {project.audioClip ? project.audioClip.name : 'Chọn file nhạc từ thiết bị'}
                </span>
              </span>
              <span className="ml-2 shrink-0 font-mono text-xs tabular-nums text-[#98a2b3]">
                {project.audioClip ? formatShortTime(project.audioClip.duration) : 'Chọn'}
              </span>
            </button>
          </section>

          {/* 2. Photos / Videos */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-[#d0d5dd]">
                2. Hình ảnh & Video ({project.mediaClips.length})
              </h2>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => mediaInputRef.current?.click()}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#e89b19] hover:text-[#f5ad2e]"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                Thêm tư liệu
              </button>
            </div>

            {project.mediaClips.length === 0 ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => mediaInputRef.current?.click()}
                className="flex w-full items-center justify-center rounded-lg border border-dashed border-[#2b3242] py-5 text-xs text-[#98a2b3] transition-colors hover:border-[#e89b19]/60 hover:text-[#f1f3f5]"
              >
                Nhấn để chọn nhiều ảnh hoặc video làm nền MV
              </button>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {project.mediaClips.map((clip) => (
                  <div
                    key={clip.id}
                    className="group relative aspect-video overflow-hidden rounded-md border border-[#2b3242] bg-[#181c25]"
                  >
                    {clip.thumbnailUrl ? (
                      <img
                        src={clip.thumbnailUrl}
                        alt={clip.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[10px] text-[#98a2b3]">
                        {clip.kind === 'video' ? 'Video' : 'Ảnh'}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          mediaClips: prev.mediaClips.filter((c) => {
                            if (c.id === clip.id && c.objectUrl?.startsWith('blob:')) {
                              URL.revokeObjectURL(c.objectUrl);
                            }
                            return c.id !== clip.id;
                          }),
                        }))
                      }
                      className="absolute right-1 top-1 rounded bg-black/70 p-0.5 text-white opacity-0 transition-opacity hover:text-red-300 group-hover:opacity-100"
                      aria-label={`Xóa ${clip.name}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 3. Ratio & Visual Style */}
          <section className="space-y-3">
            <h2 className="text-xs font-semibold text-[#d0d5dd]">
              3. Tỷ lệ & Phong cách hình ảnh
            </h2>

            <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0b0d11] p-1">
              {ASPECT_OPTIONS.map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => onUpdateProject((prev) => ({ ...prev, aspectRatio: ratio }))}
                  className={`rounded-md py-1.5 font-mono text-xs font-medium transition-colors ${
                    project.aspectRatio === ratio
                      ? 'bg-[#222836] text-[#f1f3f5]'
                      : 'text-[#98a2b3] hover:text-white'
                  }`}
                >
                  {ratio}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-1.5">
              {VISUAL_STYLES.map((style) => {
                const active = project.autoMv.style === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => updateAutoMv({ style: style.id })}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors ${
                      active
                        ? 'border-[#e89b19] bg-[#1e1b16]'
                        : 'border-[#242a37] bg-[#181c25] hover:border-[#374054]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#f1f3f5]">{style.name}</div>
                      <div className="truncate text-[11px] text-[#98a2b3]">{style.description}</div>
                    </div>
                    <span
                      className="ml-3 h-4 w-4 shrink-0 rounded-full border border-white/20"
                      style={{ background: style.accent }}
                    />
                  </button>
                );
              })}
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-[#98a2b3]">
                Sóng nhạc (Visualizer)
              </label>
              <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#0b0d11] p-1">
                {VISUALIZER_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateAutoMv({ visualizer: opt.id })}
                    className={`rounded-md py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      project.autoMv.visualizer === opt.id
                        ? 'bg-[#222836] text-[#f1f3f5]'
                        : 'text-[#98a2b3] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-1 text-xs text-[#d0d5dd]">
              <label className="flex cursor-pointer items-center justify-between">
                <span>Chuyển động ảnh nhẹ (Ken Burns)</span>
                <input
                  type="checkbox"
                  checked={project.autoMv.kenBurns}
                  onChange={(e) => updateAutoMv({ kenBurns: e.target.checked })}
                  className="h-4 w-4 accent-[#e89b19]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between">
                <span>Tự chia đều ảnh theo độ dài nhạc</span>
                <input
                  type="checkbox"
                  checked={project.autoMv.fitToAudio}
                  onChange={(e) => updateAutoMv({ fitToAudio: e.target.checked })}
                  className="h-4 w-4 accent-[#e89b19]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between">
                <span>Chạy chữ Karaoke (V3)</span>
                <input
                  type="checkbox"
                  checked={project.autoMv.karaokeMode}
                  onChange={(e) => updateAutoMv({ karaokeMode: e.target.checked })}
                  className="h-4 w-4 accent-[#e89b19]"
                />
              </label>
            </div>
          </section>

          {/* 4. Title & Lyrics */}
          <section className="space-y-3">
            <h2 className="text-xs font-semibold text-[#d0d5dd]">
              4. Tiêu đề & Lời bài hát từng dòng ({lyricCount} dòng)
            </h2>

            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                value={project.autoMv.title}
                onChange={(e) => updateAutoMv({ title: e.target.value })}
                placeholder="Tên bài hát"
                className="rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-2 text-xs text-[#f1f3f5] placeholder-[#667085] focus:border-[#e89b19] focus:outline-none"
              />
              <input
                type="text"
                value={project.autoMv.artist}
                onChange={(e) => updateAutoMv({ artist: e.target.value })}
                placeholder="Tên nghệ sĩ"
                className="rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-2 text-xs text-[#f1f3f5] placeholder-[#667085] focus:border-[#e89b19] focus:outline-none"
              />
            </div>

            <textarea
              rows={5}
              value={project.autoMv.lyricsText}
              onChange={(e) => updateAutoMv({ lyricsText: e.target.value })}
              placeholder={'Mỗi dòng là một câu lời bài hát...\nVí dụ:\nChiều rơi trên phố vắng\nGiai điệu còn ngân xa'}
              className="w-full resize-y rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-2 text-xs leading-relaxed text-[#f1f3f5] placeholder-[#667085] focus:border-[#e89b19] focus:outline-none"
            />
          </section>
        </div>

        {/* Sticky action footer */}
        <div className="flex shrink-0 flex-col gap-2 border-t border-[#202531] bg-[#12151c] p-4">
          <button
            type="button"
            onClick={onOpenExport}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#e89b19] px-4 py-2.5 text-sm font-semibold text-[#0b0d11] transition-colors hover:bg-[#f5ad2e]"
          >
            <Film className="h-4 w-4" />
            Xuất video AUTO MV
          </button>
          <button
            type="button"
            onClick={handleSyncLyricsToProTimeline}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#2b3242] bg-[#181c25] px-4 py-2 text-xs font-medium text-[#d0d5dd] transition-colors hover:bg-[#222836] hover:text-white"
          >
            Chuyển sang PRO STUDIO V2 để dựng chi tiết
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </aside>

      {/* Right Live Stage */}
      <div className="flex flex-1 min-h-[380px] min-w-0 flex-col lg:min-h-0">
        <StudioPreview
          project={project}
          mode="auto"
          currentTime={currentTime}
          onTimeChange={onTimeChange}
          isPlaying={isPlaying}
          onPlayingChange={onPlayingChange}
        />
      </div>
    </div>
  );
};
