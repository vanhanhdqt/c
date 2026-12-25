import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  FolderOpen,
  GripVertical,
  ImagePlus,
  Music,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Scissors,
  Trash2,
  Type,
  Undo2,
  Video,
} from 'lucide-react';
import {
  TEXT_COLOR_PRESETS,
  VISUAL_STYLES,
  type AspectRatio,
  type AudioClip,
  type MediaClip,
  type SelectedItem,
  type StudioProject,
  type TextClip,
  type TextPosition,
  type TransitionType,
  type VisualStyle,
  type VisualizerMode,
} from '../types/studio';
import {
  createId,
  formatShortTime,
  getMediaTotalDuration,
  getProjectDuration,
  reorderArray,
} from '../utils/time';
import { downloadSrtFile } from '../utils/srt';
import { StudioPreview } from './StudioPreview';

interface ProStudioViewProps {
  project: StudioProject;
  onUpdateProject: (updater: (prev: StudioProject) => StudioProject) => void;
  onImportMediaFiles: (files: FileList | File[]) => Promise<void>;
  onImportAudioFile: (file: File) => Promise<void>;
  onSaveProject: () => Promise<void>;
  onLoadProject: () => Promise<void>;
  onNewProject: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  hasSavedProject: boolean;
  savedAtLabel: string | null;
  autosaveLabel?: string | null;
  currentTime: number;
  onTimeChange: (time: number) => void;
  isPlaying: boolean;
  onPlayingChange: (playing: boolean) => void;
  isBusy: boolean;
}

const ASPECT_OPTIONS: AspectRatio[] = ['16:9', '9:16', '1:1'];

export const ProStudioView: React.FC<ProStudioViewProps> = ({
  project,
  onUpdateProject,
  onImportMediaFiles,
  onImportAudioFile,
  onSaveProject,
  onLoadProject,
  onNewProject,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  hasSavedProject,
  savedAtLabel,
  autosaveLabel,
  currentTime,
  onTimeChange,
  isPlaying,
  onPlayingChange,
  isBusy,
}) => {
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  const [selected, setSelected] = useState<SelectedItem>(null);
  const [newTextDraft, setNewTextDraft] = useState('');
  const [newTextStart, setNewTextStart] = useState<number>(0);
  const [newTextDuration, setNewTextDuration] = useState<number>(4);
  const [newTextColor, setNewTextColor] = useState('#FFFFFF');
  const [newTextPos, setNewTextPos] = useState<TextPosition>('bottom');

  const [dragMediaIdx, setDragMediaIdx] = useState<number | null>(null);
  const [dropMediaIdx, setDropMediaIdx] = useState<number | null>(null);
  const [dragTextIdx, setDragTextIdx] = useState<number | null>(null);
  const [dropTextIdx, setDropTextIdx] = useState<number | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'inspect' | 'add-text'>('inspect');

  const totalDuration = getProjectDuration(project, 'pro');
  const mediaTotal = getMediaTotalDuration(project.mediaClips);

  const selectedMedia: MediaClip | null =
    selected?.track === 'media'
      ? project.mediaClips.find((c) => c.id === selected.id) ?? null
      : null;

  const selectedText: TextClip | null =
    selected?.track === 'text'
      ? project.textClips.find((c) => c.id === selected.id) ?? null
      : null;

  const selectedAudio: AudioClip | null =
    selected?.track === 'audio' ? project.audioClip : null;

  const handleAddTextClip = () => {
    const content = newTextDraft.trim();
    if (!content) return;
    const clip: TextClip = {
      id: createId('text'),
      name: content.slice(0, 28),
      text: content,
      startTime: Math.max(0, Number(newTextStart.toFixed(1))),
      duration: Math.max(0.5, Number(newTextDuration.toFixed(1))),
      color: newTextColor,
      fontSize: 42,
      position: newTextPos,
      fadeIn: 0.4,
      transition: 'fade',
    };
    onUpdateProject((prev) => ({
      ...prev,
      textClips: [...prev.textClips, clip],
    }));
    setSelected({ track: 'text', id: clip.id });
    setInspectorTab('inspect');
    setNewTextDraft('');
    setNewTextStart(Number((clip.startTime + clip.duration).toFixed(1)));
  };

  const handleDeleteSelected = () => {
    if (!selected) return;
    if (selected.track === 'media') {
      onUpdateProject((prev) => ({
        ...prev,
        mediaClips: prev.mediaClips.filter((c) => {
          if (c.id === selected.id && c.objectUrl?.startsWith('blob:')) {
            URL.revokeObjectURL(c.objectUrl);
          }
          return c.id !== selected.id;
        }),
      }));
    } else if (selected.track === 'text') {
      onUpdateProject((prev) => ({
        ...prev,
        textClips: prev.textClips.filter((c) => c.id !== selected.id),
      }));
    } else if (selected.track === 'audio') {
      onUpdateProject((prev) => {
        if (prev.audioClip?.objectUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(prev.audioClip.objectUrl);
        }
        return { ...prev, audioClip: null };
      });
    }
    setSelected(null);
  };

  const handleDeleteMedia = (id: string) => {
    onUpdateProject((prev) => ({
      ...prev,
      mediaClips: prev.mediaClips.filter((c) => {
        if (c.id === id && c.objectUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(c.objectUrl);
        }
        return c.id !== id;
      }),
    }));
    if (selected?.track === 'media' && selected.id === id) setSelected(null);
  };

  const handleDeleteText = (id: string) => {
    onUpdateProject((prev) => ({
      ...prev,
      textClips: prev.textClips.filter((c) => c.id !== id),
    }));
    if (selected?.track === 'text' && selected.id === id) setSelected(null);
  };

  const updateMediaClip = (id: string, patch: Partial<MediaClip>) => {
    onUpdateProject((prev) => ({
      ...prev,
      mediaClips: prev.mediaClips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const updateTextClip = (id: string, patch: Partial<TextClip>) => {
    onUpdateProject((prev) => ({
      ...prev,
      textClips: prev.textClips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const moveMediaClip = (index: number, delta: number) => {
    onUpdateProject((prev) => ({
      ...prev,
      mediaClips: reorderArray(prev.mediaClips, index, index + delta),
    }));
  };

  const moveTextClip = (index: number, delta: number) => {
    onUpdateProject((prev) => ({
      ...prev,
      textClips: reorderArray(prev.textClips, index, index + delta),
    }));
  };

  const handleSplitAtPlayhead = () => {
    // 1. Try splitting a media clip that spans currentTime
    let cursor = 0;
    for (let i = 0; i < project.mediaClips.length; i++) {
      const clip = project.mediaClips[i];
      const dur = Math.max(0.5, clip.duration);
      if (currentTime > cursor + 0.35 && currentTime < cursor + dur - 0.35) {
        const leftDur = Number((currentTime - cursor).toFixed(2));
        const rightDur = Number((dur - leftDur).toFixed(2));
        const leftClip: MediaClip = { ...clip, duration: leftDur };
        const rightClip: MediaClip = {
          ...clip,
          id: createId('media'),
          name: `${clip.name} (2)`,
          duration: rightDur,
          startOffset: Number(((clip.startOffset ?? 0) + leftDur).toFixed(2)),
        };
        const nextMedia = [...project.mediaClips];
        nextMedia.splice(i, 1, leftClip, rightClip);
        onUpdateProject((prev) => ({ ...prev, mediaClips: nextMedia }));
        setSelected({ track: 'media', id: rightClip.id });
        return;
      }
      cursor += dur;
    }

    // 2. Otherwise split selected text clip spanning currentTime
    const textIdx = project.textClips.findIndex(
      (tc) => currentTime > tc.startTime + 0.3 && currentTime < tc.startTime + tc.duration - 0.3
    );
    if (textIdx >= 0) {
      const tc = project.textClips[textIdx];
      const leftDur = Number((currentTime - tc.startTime).toFixed(2));
      const rightDur = Number((tc.duration - leftDur).toFixed(2));
      const rightClip: TextClip = {
        ...tc,
        id: createId('text'),
        name: `${tc.name} (2)`,
        startTime: Number(currentTime.toFixed(2)),
        duration: rightDur,
      };
      const nextTexts = [...project.textClips];
      nextTexts.splice(textIdx, 1, { ...tc, duration: leftDur }, rightClip);
      onUpdateProject((prev) => ({ ...prev, textClips: nextTexts }));
      setSelected({ track: 'text', id: rightClip.id });
    }
  };

  const playheadPercent = totalDuration > 0 ? Math.min(100, (currentTime / totalDuration) * 100) : 0;

  const tickStep = totalDuration > 180 ? 30 : totalDuration > 60 ? 15 : totalDuration > 25 ? 5 : 2;
  const rulerTicks: number[] = [];
  for (let t = 0; t <= totalDuration; t += tickStep) {
    rulerTicks.push(t);
  }

  return (
    <div className="flex min-h-[calc(100vh-56px)] flex-col bg-[#0b0d11] lg:h-[calc(100vh-56px)] lg:overflow-hidden">
      {/* Hidden file inputs */}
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

      {/* Secondary Workspace Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#202531] bg-[#12151c] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => mediaInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-1.5 text-xs font-medium text-[#f1f3f5] transition-colors hover:bg-[#222836] disabled:opacity-50 whitespace-nowrap"
          >
            <ImagePlus className="h-3.5 w-3.5 text-[#e89b19]" />
            Thêm ảnh / video
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => audioInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-1.5 text-xs font-medium text-[#f1f3f5] transition-colors hover:bg-[#222836] disabled:opacity-50 whitespace-nowrap"
          >
            <Music className="h-3.5 w-3.5 text-emerald-400" />
            {project.audioClip ? 'Đổi nhạc nền' : 'Thêm nhạc nền'}
          </button>

          <button
            type="button"
            onClick={() => {
              setNewTextStart(Number(currentTime.toFixed(1)));
              setInspectorTab('add-text');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-1.5 text-xs font-medium text-[#f1f3f5] transition-colors hover:bg-[#222836] whitespace-nowrap"
          >
            <Type className="h-3.5 w-3.5 text-amber-400" />
            Thêm chữ
          </button>

          <div className="mx-1 hidden h-5 w-px bg-[#262c3a] sm:block" />

          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#2b3242] bg-[#181c25] text-[#d0d5dd] transition-colors hover:bg-[#222836] disabled:opacity-35"
            title="Hoàn tác (Ctrl+Z)"
            aria-label="Hoàn tác"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#2b3242] bg-[#181c25] text-[#d0d5dd] transition-colors hover:bg-[#222836] disabled:opacity-35"
            title="Làm lại (Ctrl+Shift+Z)"
            aria-label="Làm lại"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleSplitAtPlayhead}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2b3242] bg-[#181c25] px-2.5 py-1.5 text-xs font-medium text-[#d0d5dd] transition-colors hover:bg-[#222836] whitespace-nowrap"
            title="Cắt clip tại vị trí playhead"
          >
            <Scissors className="h-3.5 w-3.5 text-[#e89b19]" />
            Cắt
          </button>

          <div className="mx-1 hidden h-5 w-px bg-[#262c3a] sm:block" />

          {/* Aspect ratio segmented control */}
          <div className="flex items-center gap-0.5 rounded-lg bg-[#0b0d11] p-0.5">
            {ASPECT_OPTIONS.map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => onUpdateProject((prev) => ({ ...prev, aspectRatio: ratio }))}
                className={`rounded-md px-2.5 py-1 font-mono text-xs font-medium transition-colors whitespace-nowrap ${
                  project.aspectRatio === ratio
                    ? 'bg-[#222836] text-[#f1f3f5]'
                    : 'text-[#98a2b3] hover:text-[#f1f3f5]'
                }`}
              >
                {ratio}
              </button>
            ))}
          </div>
        </div>

        {/* Project persistence controls */}
        <div className="flex flex-wrap items-center gap-2">
          {(autosaveLabel || savedAtLabel) && (
            <span className="hidden text-xs text-[#98a2b3] xl:inline whitespace-nowrap">
              {autosaveLabel ? autosaveLabel : `Đã lưu lúc ${savedAtLabel}`}
            </span>
          )}
          <button
            type="button"
            disabled={isBusy}
            onClick={onSaveProject}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-1.5 text-xs font-medium text-[#f1f3f5] transition-colors hover:bg-[#222836] disabled:opacity-50 whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            Lưu dự án
          </button>
          <button
            type="button"
            disabled={isBusy || !hasSavedProject}
            onClick={onLoadProject}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-1.5 text-xs font-medium text-[#d0d5dd] transition-colors hover:bg-[#222836] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            title={hasSavedProject ? 'Mở lại dự án gần nhất từ IndexedDB' : 'Chưa có dự án nào được lưu trên trình duyệt này'}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Mở gần nhất
          </button>
          <button
            type="button"
            onClick={onNewProject}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#98a2b3] transition-colors hover:bg-[#1e232e] hover:text-white whitespace-nowrap"
            title="Tạo dự án mới"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Mới
          </button>
        </div>
      </div>

      {/* Upper split: Preview Stage + Inspector Panel */}
      <div className="flex flex-1 min-h-[380px] flex-col lg:min-h-0 lg:flex-row">
        <div className="flex-1 min-h-[340px] min-w-0 lg:min-h-0">
          <StudioPreview
            project={project}
            mode="pro"
            currentTime={currentTime}
            onTimeChange={onTimeChange}
            isPlaying={isPlaying}
            onPlayingChange={onPlayingChange}
          />
        </div>

        {/* Right Inspector Sidebar */}
        <aside className="flex w-full shrink-0 flex-col border-t border-[#202531] bg-[#12151c] lg:w-[320px] lg:border-l lg:border-t-0">
          <div className="flex border-b border-[#202531]">
            <button
              type="button"
              onClick={() => setInspectorTab('inspect')}
              className={`flex-1 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                inspectorTab === 'inspect'
                  ? 'border-b-2 border-[#e89b19] text-[#f1f3f5]'
                  : 'text-[#98a2b3] hover:text-white'
              }`}
            >
              Inspector
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('add-text')}
              className={`flex-1 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                inspectorTab === 'add-text'
                  ? 'border-b-2 border-[#e89b19] text-[#f1f3f5]'
                  : 'text-[#98a2b3] hover:text-white'
              }`}
            >
              Thêm lớp chữ
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 text-sm">
            {inspectorTab === 'add-text' ? (
              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                    Nội dung tiêu đề / lời bài hát
                  </label>
                  <textarea
                    rows={3}
                    value={newTextDraft}
                    onChange={(e) => setNewTextDraft(e.target.value)}
                    placeholder="Nhập lời bài hát hoặc tiêu đề..."
                    className="w-full resize-none rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-2 text-sm text-[#f1f3f5] placeholder-[#667085] focus:border-[#e89b19] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                      Bắt đầu (giây)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={newTextStart}
                      onChange={(e) => setNewTextStart(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-2.5 py-1.5 font-mono text-sm tabular-nums text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                      Thời lượng (giây)
                    </label>
                    <input
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={newTextDuration}
                      onChange={(e) => setNewTextDuration(Math.max(0.5, Number(e.target.value) || 1))}
                      className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-2.5 py-1.5 font-mono text-sm tabular-nums text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                    Màu chữ
                  </label>
                  <div className="flex items-center gap-2">
                    {TEXT_COLOR_PRESETS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setNewTextColor(hex)}
                        className={`h-6 w-6 rounded-md border transition-transform ${
                          newTextColor === hex
                            ? 'scale-110 border-[#e89b19]'
                            : 'border-[#374054]'
                        }`}
                        style={{ backgroundColor: hex }}
                        aria-label={`Chọn màu ${hex}`}
                      />
                    ))}
                    <input
                      type="color"
                      value={newTextColor}
                      onChange={(e) => setNewTextColor(e.target.value)}
                      className="h-6 w-7 cursor-pointer rounded border border-[#374054] bg-transparent"
                      aria-label="Chọn màu tùy chỉnh"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                    Vị trí hiển thị
                  </label>
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0b0d11] p-1">
                    {([
                      ['top', 'Trên'],
                      ['center', 'Giữa'],
                      ['bottom', 'Dưới'],
                    ] as Array<[TextPosition, string]>).map(([pos, label]) => (
                      <button
                        key={pos}
                        type="button"
                        onClick={() => setNewTextPos(pos)}
                        className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                          newTextPos === pos
                            ? 'bg-[#222836] text-[#f1f3f5]'
                            : 'text-[#98a2b3] hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleAddTextClip}
                  disabled={!newTextDraft.trim()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#e89b19] px-4 py-2 text-sm font-semibold text-[#0b0d11] transition-colors hover:bg-[#f5ad2e] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Plus className="h-4 w-4" />
                  Thêm chữ vào timeline
                </button>
              </div>
            ) : selectedMedia ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#202531] pb-2.5">
                  <span className="text-xs font-semibold text-[#93c5fd]">
                    Clip {selectedMedia.kind === 'video' ? 'Video' : 'Hình ảnh'}
                  </span>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-red-300 transition-colors hover:bg-red-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa
                  </button>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                    Tên clip
                  </label>
                  <input
                    type="text"
                    value={selectedMedia.name}
                    onChange={(e) => updateMediaClip(selectedMedia.id, { name: e.target.value })}
                    className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-1.5 text-sm text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                      Thời lượng (giây)
                    </label>
                    <input
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={selectedMedia.duration}
                      onChange={(e) =>
                        updateMediaClip(selectedMedia.id, {
                          duration: Math.max(0.5, Number(e.target.value) || 0.5),
                        })
                      }
                      className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-2.5 py-1.5 font-mono text-sm tabular-nums text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                      Fade in (giây)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={5}
                      step={0.1}
                      value={selectedMedia.fadeIn}
                      onChange={(e) =>
                        updateMediaClip(selectedMedia.id, {
                          fadeIn: Math.max(0, Math.min(5, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-2.5 py-1.5 font-mono text-sm tabular-nums text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                    Chuyển cảnh (Transition)
                  </label>
                  <select
                    value={selectedMedia.transition}
                    onChange={(e) =>
                      updateMediaClip(selectedMedia.id, {
                        transition: e.target.value as TransitionType,
                      })
                    }
                    className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-2 text-sm text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                  >
                    <option value="none">Không có</option>
                    <option value="fade">Fade</option>
                  </select>
                </div>

                <div className="flex gap-2">
                  {(() => {
                    const idx = project.mediaClips.findIndex((c) => c.id === selectedMedia.id);
                    return (
                      <>
                        <button
                          type="button"
                          disabled={idx <= 0}
                          onClick={() => moveMediaClip(idx, -1)}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[#2b3242] bg-[#181c25] py-1.5 text-xs text-[#d0d5dd] hover:bg-[#222836] disabled:opacity-40"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" />
                          Sang trái
                        </button>
                        <button
                          type="button"
                          disabled={idx < 0 || idx >= project.mediaClips.length - 1}
                          onClick={() => moveMediaClip(idx, 1)}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[#2b3242] bg-[#181c25] py-1.5 text-xs text-[#d0d5dd] hover:bg-[#222836] disabled:opacity-40"
                        >
                          Sang phải
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </>
                    );
                  })()}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                      Fade out (giây)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={5}
                      step={0.1}
                      value={selectedMedia.fadeOut ?? 0}
                      onChange={(e) =>
                        updateMediaClip(selectedMedia.id, {
                          fadeOut: Math.max(0, Math.min(5, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-2.5 py-1.5 font-mono text-sm tabular-nums text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                    />
                  </div>
                  <div className="flex items-end pb-1 text-[11px] text-[#98a2b3]">
                    {selectedMedia.startOffset ? `Offset: ${selectedMedia.startOffset.toFixed(1)}s` : 'Clip gốc'}
                  </div>
                </div>

                <p className="border-t border-[#202531] pt-3 text-xs leading-relaxed text-[#98a2b3]">
                  V3: Hiệu ứng Fade In / Fade Out và chuyển cảnh Crossfade được kết xuất trực tiếp trên Canvas 2D cả khi preview lẫn xuất video.
                </p>
              </div>
            ) : selectedText ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#202531] pb-2.5">
                  <span className="text-xs font-semibold text-amber-300">Lớp chữ / Lời bài hát</span>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-red-300 transition-colors hover:bg-red-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa
                  </button>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                    Nội dung chữ
                  </label>
                  <textarea
                    rows={3}
                    value={selectedText.text}
                    onChange={(e) =>
                      updateTextClip(selectedText.id, {
                        text: e.target.value,
                        name: e.target.value.slice(0, 28) || 'Lớp chữ',
                      })
                    }
                    className="w-full resize-none rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-2 text-sm text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                      Bắt đầu (giây)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={0.1}
                      value={selectedText.startTime}
                      onChange={(e) =>
                        updateTextClip(selectedText.id, {
                          startTime: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-2.5 py-1.5 font-mono text-sm tabular-nums text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                      Thời lượng (giây)
                    </label>
                    <input
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={selectedText.duration}
                      onChange={(e) =>
                        updateTextClip(selectedText.id, {
                          duration: Math.max(0.5, Number(e.target.value) || 0.5),
                        })
                      }
                      className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-2.5 py-1.5 font-mono text-sm tabular-nums text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                    Màu chữ
                  </label>
                  <div className="flex items-center gap-2">
                    {TEXT_COLOR_PRESETS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => updateTextClip(selectedText.id, { color: hex })}
                        className={`h-6 w-6 rounded-md border transition-transform ${
                          selectedText.color === hex
                            ? 'scale-110 border-[#e89b19]'
                            : 'border-[#374054]'
                        }`}
                        style={{ backgroundColor: hex }}
                        aria-label={`Chọn màu ${hex}`}
                      />
                    ))}
                    <input
                      type="color"
                      value={selectedText.color}
                      onChange={(e) => updateTextClip(selectedText.id, { color: e.target.value })}
                      className="h-6 w-7 cursor-pointer rounded border border-[#374054] bg-transparent"
                      aria-label="Màu tùy chỉnh"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                      Cỡ chữ ({selectedText.fontSize}px)
                    </label>
                    <input
                      type="range"
                      min={22}
                      max={72}
                      value={selectedText.fontSize}
                      onChange={(e) =>
                        updateTextClip(selectedText.id, { fontSize: Number(e.target.value) })
                      }
                      className="studio-slider mt-2 w-full"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                      Fade in (giây)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={4}
                      step={0.1}
                      value={selectedText.fadeIn}
                      onChange={(e) =>
                        updateTextClip(selectedText.id, {
                          fadeIn: Math.max(0, Math.min(4, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-2.5 py-1.5 font-mono text-sm tabular-nums text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                      Vị trí
                    </label>
                    <select
                      value={selectedText.position}
                      onChange={(e) =>
                        updateTextClip(selectedText.id, {
                          position: e.target.value as TextPosition,
                        })
                      }
                      className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-2.5 py-1.5 text-sm text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                    >
                      <option value="top">Trên</option>
                      <option value="center">Giữa</option>
                      <option value="bottom">Dưới</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                      Transition
                    </label>
                    <select
                      value={selectedText.transition}
                      onChange={(e) =>
                        updateTextClip(selectedText.id, {
                          transition: e.target.value as TransitionType,
                        })
                      }
                      className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-2.5 py-1.5 text-sm text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                    >
                      <option value="none">Không có</option>
                      <option value="fade">Fade</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2 border-t border-[#202531] pt-3">
                  <label className="flex cursor-pointer items-center justify-between text-xs text-[#d0d5dd]">
                    <span>Hiệu ứng quét chữ Karaoke (V3)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(selectedText.karaoke)}
                      onChange={(e) =>
                        updateTextClip(selectedText.id, {
                          karaoke: e.target.checked,
                          highlightColor: selectedText.highlightColor || '#F5AD2E',
                        })
                      }
                      className="h-4 w-4 accent-[#e89b19]"
                    />
                  </label>
                  {selectedText.karaoke && (
                    <div className="flex items-center justify-between text-xs text-[#98a2b3]">
                      <span>Màu chữ chạy</span>
                      <input
                        type="color"
                        value={selectedText.highlightColor || '#F5AD2E'}
                        onChange={(e) =>
                          updateTextClip(selectedText.id, { highlightColor: e.target.value })
                        }
                        className="h-6 w-8 cursor-pointer rounded border border-[#374054] bg-transparent"
                      />
                    </div>
                  )}
                </div>
              </div>
            ) : selectedAudio ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#202531] pb-2.5">
                  <span className="text-xs font-semibold text-emerald-300">Track Nhạc nền</span>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-red-300 transition-colors hover:bg-red-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa nhạc
                  </button>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                    Tên bản nhạc
                  </label>
                  <input
                    type="text"
                    value={selectedAudio.name}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        audioClip: prev.audioClip ? { ...prev.audioClip, name: e.target.value } : null,
                      }))
                    }
                    className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-1.5 text-sm text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                  />
                </div>

                <div className="text-xs text-[#98a2b3]">
                  Thời lượng gốc:{' '}
                  <span className="font-mono tabular-nums text-[#f1f3f5]">
                    {formatShortTime(selectedAudio.duration)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] py-2 text-xs font-medium text-[#f1f3f5] hover:bg-[#222836]"
                >
                  Thay file nhạc khác
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                    Tên dự án
                  </label>
                  <input
                    type="text"
                    value={project.name}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({ ...prev, name: e.target.value }))
                    }
                    className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-1.5 text-sm text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#98a2b3]">
                    Tông màu nền & hình ảnh
                  </label>
                  <select
                    value={project.visualStyleInPro}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        visualStyleInPro: e.target.value as VisualStyle,
                      }))
                    }
                    className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-2 text-sm text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                  >
                    {VISUAL_STYLES.map((style) => (
                      <option key={style.id} value={style.id}>
                        {style.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2 border-t border-[#202531] pt-3">
                  <label className="flex cursor-pointer items-center justify-between text-xs text-[#d0d5dd]">
                    <span>Hiển thị sóng nhạc (Visualizer)</span>
                    <input
                      type="checkbox"
                      checked={project.showVisualizerInPro}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          showVisualizerInPro: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-[#e89b19]"
                    />
                  </label>

                  {project.showVisualizerInPro && (
                    <select
                      value={project.visualizerModeInPro}
                      onChange={(e) =>
                        onUpdateProject((prev) => ({
                          ...prev,
                          visualizerModeInPro: e.target.value as VisualizerMode,
                        }))
                      }
                      className="w-full rounded-lg border border-[#2b3242] bg-[#181c25] px-3 py-1.5 text-xs text-[#f1f3f5] focus:border-[#e89b19] focus:outline-none"
                    >
                      <option value="bars">Cột sóng âm</option>
                      <option value="wave">Đường sóng ngang</option>
                      <option value="ring">Vòng nhịp điệu</option>
                    </select>
                  )}
                </div>

                <div className="space-y-1.5 border-t border-[#202531] pt-3 text-xs leading-relaxed text-[#98a2b3]">
                  <p className="font-medium text-[#d0d5dd]">Chọn một clip trên timeline để chỉnh sửa</p>
                  <p>
                    Dữ liệu ảnh, video và nhạc được xử lý cục bộ trong trình duyệt và lưu vào IndexedDB trên thiết bị này. Luôn giữ bản gốc của tư liệu media.
                  </p>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Bottom Multi-Track Timeline */}
      <section className="flex h-[272px] shrink-0 flex-col border-t border-[#262c3a] bg-[#0e1015]">
        {/* Timeline header bar */}
        <div className="flex shrink-0 items-center justify-between border-b border-[#202531] bg-[#12151c] px-4 py-1.5 text-xs text-[#98a2b3]">
          <div className="flex items-center gap-3">
            <span className="font-medium text-[#f1f3f5]">Timeline đa track V3</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {project.mediaClips.length} media · {project.textClips.length} chữ ·{' '}
              {formatShortTime(totalDuration)}
              {project.audioClip?.analysis ? ` · ${project.audioClip.analysis.bpm} BPM` : ''}
            </span>
          </div>
          <div className="flex items-center gap-3">
            {project.textClips.length > 0 && (
              <button
                type="button"
                onClick={() => downloadSrtFile(project.textClips, project.name)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#d0d5dd] hover:text-[#e89b19] whitespace-nowrap"
              >
                <Download className="h-3 w-3" />
                Xuất .SRT
              </button>
            )}
            <span className="hidden text-[11px] sm:inline">
              Nhấn thước thời gian để tua · Kéo thả clip để đổi thứ tự
            </span>
          </div>
        </div>

        {/* Timecode ruler + Song sections + Beat markers */}
        <div className="flex h-7 shrink-0 border-b border-[#202531] bg-[#0b0d12]">
          <div className="flex w-[132px] shrink-0 items-center border-r border-[#202531] bg-[#12151c] px-3 font-mono text-[10px] text-[#667085] sm:w-[156px]">
            TIMECODE
          </div>
          <div
            className="relative flex-1 cursor-pointer select-none overflow-hidden"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
              onTimeChange(Number((ratio * totalDuration).toFixed(2)));
            }}
          >
            {/* Song structure bands */}
            {project.audioClip?.analysis?.sections.map((sec) => {
              const leftPct = totalDuration > 0 ? (sec.startTime / totalDuration) * 100 : 0;
              const widthPct = totalDuration > 0 ? ((sec.endTime - sec.startTime) / totalDuration) * 100 : 0;
              const bg =
                sec.kind === 'climax'
                  ? 'bg-rose-500/20 text-rose-200'
                  : sec.kind === 'chorus'
                    ? 'bg-amber-500/20 text-amber-200'
                    : sec.kind === 'intro'
                      ? 'bg-sky-500/15 text-sky-200'
                      : sec.kind === 'outro'
                        ? 'bg-emerald-500/15 text-emerald-200'
                        : 'bg-white/5 text-[#98a2b3]';
              return (
                <div
                  key={sec.id}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  className={`absolute inset-y-0 border-r border-black/30 px-1.5 text-[9px] leading-7 font-medium truncate ${bg}`}
                >
                  {sec.label}
                </div>
              );
            })}

            {/* Beat markers */}
            {project.audioClip?.analysis?.beatTimes
              .filter((_, i) => i % Math.max(1, Math.floor((project.audioClip?.analysis?.beatTimes.length ?? 1) / 80)) === 0)
              .map((bt, idx) => (
                <div
                  key={idx}
                  className="pointer-events-none absolute bottom-0 h-1.5 w-px bg-[#e89b19]/50"
                  style={{ left: `${totalDuration > 0 ? (bt / totalDuration) * 100 : 0}%` }}
                />
              ))}

            {/* Timecode ticks */}
            {rulerTicks.map((t) => {
              const pct = totalDuration > 0 ? (t / totalDuration) * 100 : 0;
              return (
                <div
                  key={t}
                  style={{ left: `${pct}%` }}
                  className="pointer-events-none absolute top-0 flex flex-col items-start"
                >
                  <div className="h-2 w-px bg-[#475467]" />
                  <span className="pl-1 font-mono text-[9px] tabular-nums text-[#98a2b3]">
                    {formatShortTime(t)}
                  </span>
                </div>
              );
            })}

            {/* Playhead indicator */}
            <div
              className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#e89b19]"
              style={{ left: `${playheadPercent}%` }}
            />
          </div>
        </div>

        {/* Track rows */}
        <div className="flex flex-1 min-h-0 flex-col divide-y divide-[#1c212c] overflow-y-auto">
          {/* Track 1: VIDEO / IMAGE */}
          <div className="flex min-h-[76px] flex-1">
            <div className="flex w-[132px] shrink-0 flex-col justify-center gap-1.5 border-r border-[#202531] bg-[#12151c] px-3 sm:w-[156px]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#93c5fd]">
                <Video className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">VIDEO / IMAGE</span>
              </div>
              <button
                type="button"
                onClick={() => mediaInputRef.current?.click()}
                className="text-left text-[11px] text-[#98a2b3] transition-colors hover:text-[#f1f3f5]"
              >
                + Thêm tư liệu
              </button>
            </div>

            <div className="relative flex flex-1 min-w-0 items-center gap-1.5 overflow-x-auto px-3 py-2">
              {project.mediaClips.length === 0 ? (
                <button
                  type="button"
                  onClick={() => mediaInputRef.current?.click()}
                  className="flex h-full w-full items-center justify-center rounded-md border border-dashed border-[#2b3242] text-xs text-[#98a2b3] transition-colors hover:border-[#e89b19]/60 hover:text-[#f1f3f5]"
                >
                  Nhấn để thêm nhiều ảnh hoặc video từ thiết bị
                </button>
              ) : (
                project.mediaClips.map((clip, idx) => {
                  const isSelected = selected?.track === 'media' && selected.id === clip.id;
                  const share = mediaTotal > 0 ? (clip.duration / mediaTotal) * 100 : 20;
                  const minW = Math.max(116, Math.min(280, Math.round(clip.duration * 26)));
                  return (
                    <div
                      key={clip.id}
                      draggable
                      onDragStart={() => setDragMediaIdx(idx)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragMediaIdx !== null && dragMediaIdx !== idx) {
                          setDropMediaIdx(idx);
                        }
                      }}
                      onDragLeave={() => setDropMediaIdx(null)}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragMediaIdx !== null && dragMediaIdx !== idx) {
                          onUpdateProject((prev) => ({
                            ...prev,
                            mediaClips: reorderArray(prev.mediaClips, dragMediaIdx, idx),
                          }));
                        }
                        setDragMediaIdx(null);
                        setDropMediaIdx(null);
                      }}
                      onDragEnd={() => {
                        setDragMediaIdx(null);
                        setDropMediaIdx(null);
                      }}
                      onClick={() => {
                        setSelected({ track: 'media', id: clip.id });
                        setInspectorTab('inspect');
                      }}
                      style={{ width: `${Math.max(12, share)}%`, minWidth: `${minW}px` }}
                      className={`group relative flex h-14 shrink-0 cursor-pointer items-center overflow-hidden rounded-md border transition-colors ${
                        isSelected
                          ? 'border-[#e89b19] bg-[#1d3454]'
                          : dropMediaIdx === idx
                            ? 'border-sky-400 bg-[#1c3252]'
                            : 'border-[#2c4c7a] bg-[#162740] hover:border-[#4c79b8]'
                      }`}
                    >
                      {clip.thumbnailUrl && (
                        <img
                          src={clip.thumbnailUrl}
                          alt={clip.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-14 shrink-0 object-cover opacity-85"
                        />
                      )}
                      <div className="flex flex-1 min-w-0 flex-col justify-center px-2">
                        <div className="flex items-center gap-1">
                          <GripVertical className="h-3 w-3 shrink-0 text-[#93c5fd]/70" />
                          <span className="truncate text-xs font-medium text-[#f1f3f5]">
                            {clip.name}
                          </span>
                        </div>
                        <span className="pl-4 font-mono text-[10px] tabular-nums text-[#bfdbfe]/80">
                          {clip.kind === 'video' ? 'Video' : 'Ảnh'} · {clip.duration.toFixed(1)}s
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteMedia(clip.id);
                        }}
                        className="absolute right-1 top-1 rounded bg-black/60 p-1 text-[#d0d5dd] opacity-0 transition-opacity hover:text-red-300 group-hover:opacity-100"
                        aria-label={`Xóa ${clip.name}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })
              )}
              {/* Playhead reference line */}
              <div
                className="pointer-events-none absolute bottom-0 top-0 w-px bg-[#e89b19]/75"
                style={{ left: `calc(12px + ${playheadPercent}% * 0.96)` }}
              />
            </div>
          </div>

          {/* Track 2: TEXT / LYRICS */}
          <div className="flex min-h-[64px] flex-1">
            <div className="flex w-[132px] shrink-0 flex-col justify-center gap-1 border-r border-[#202531] bg-[#12151c] px-3 sm:w-[156px]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                <Type className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">TEXT / LYRICS</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNewTextStart(Number(currentTime.toFixed(1)));
                  setInspectorTab('add-text');
                }}
                className="text-left text-[11px] text-[#98a2b3] transition-colors hover:text-[#f1f3f5]"
              >
                + Thêm chữ
              </button>
            </div>

            <div className="relative flex flex-1 min-w-0 items-center gap-1.5 overflow-x-auto px-3 py-2">
              {project.textClips.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setInspectorTab('add-text')}
                  className="flex h-full w-full items-center justify-center rounded-md border border-dashed border-[#2b3242] text-xs text-[#98a2b3] transition-colors hover:border-[#e89b19]/60 hover:text-[#f1f3f5]"
                >
                  Chưa có lớp chữ — Nhấn để thêm tiêu đề hoặc lời bài hát
                </button>
              ) : (
                project.textClips.map((tc, idx) => {
                  const isSelected = selected?.track === 'text' && selected.id === tc.id;
                  return (
                    <div
                      key={tc.id}
                      draggable
                      onDragStart={() => setDragTextIdx(idx)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragTextIdx !== null && dragTextIdx !== idx) {
                          setDropTextIdx(idx);
                        }
                      }}
                      onDragLeave={() => setDropTextIdx(null)}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragTextIdx !== null && dragTextIdx !== idx) {
                          onUpdateProject((prev) => ({
                            ...prev,
                            textClips: reorderArray(prev.textClips, dragTextIdx, idx),
                          }));
                        }
                        setDragTextIdx(null);
                        setDropTextIdx(null);
                      }}
                      onDragEnd={() => {
                        setDragTextIdx(null);
                        setDropTextIdx(null);
                      }}
                      onClick={() => {
                        setSelected({ track: 'text', id: tc.id });
                        setInspectorTab('inspect');
                        onTimeChange(tc.startTime);
                      }}
                      className={`group relative flex h-11 min-w-[144px] max-w-[240px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2 transition-colors ${
                        isSelected
                          ? 'border-[#e89b19] bg-[#4a3518]'
                          : dropTextIdx === idx
                            ? 'border-amber-300 bg-[#423018]'
                            : 'border-[#7c561e] bg-[#332512] hover:border-amber-500/80'
                      }`}
                    >
                      <span
                        className="h-3 w-3 shrink-0 rounded-sm border border-black/40"
                        style={{ backgroundColor: tc.color }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-[#fef3c7]">{tc.text}</div>
                        <div className="font-mono text-[10px] tabular-nums text-amber-200/75">
                          {formatShortTime(tc.startTime)} · {tc.duration.toFixed(1)}s
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteText(tc.id);
                        }}
                        className="rounded p-1 text-amber-200/70 opacity-0 transition-opacity hover:text-red-300 group-hover:opacity-100"
                        aria-label={`Xóa chữ ${tc.name}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })
              )}
              <div
                className="pointer-events-none absolute bottom-0 top-0 w-px bg-[#e89b19]/75"
                style={{ left: `calc(12px + ${playheadPercent}% * 0.96)` }}
              />
            </div>
          </div>

          {/* Track 3: AUDIO */}
          <div className="flex min-h-[60px] flex-1">
            <div className="flex w-[132px] shrink-0 flex-col justify-center gap-1 border-r border-[#202531] bg-[#12151c] px-3 sm:w-[156px]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <Music className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">AUDIO</span>
              </div>
              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                className="text-left text-[11px] text-[#98a2b3] transition-colors hover:text-[#f1f3f5]"
              >
                {project.audioClip ? 'Đổi nhạc nền' : '+ Thêm nhạc'}
              </button>
            </div>

            <div className="relative flex flex-1 min-w-0 items-center px-3 py-2">
              {!project.audioClip ? (
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="flex h-full w-full items-center justify-center rounded-md border border-dashed border-[#2b3242] text-xs text-[#98a2b3] transition-colors hover:border-emerald-500/60 hover:text-[#f1f3f5]"
                >
                  Thêm một file nhạc nền (MP3, WAV, OGG, M4A)
                </button>
              ) : (
                <div
                  onClick={() => {
                    setSelected({ track: 'audio', id: project.audioClip!.id });
                    setInspectorTab('inspect');
                  }}
                  className={`relative flex h-11 w-full cursor-pointer items-center overflow-hidden rounded-md border transition-colors ${
                    selected?.track === 'audio'
                      ? 'border-[#e89b19] bg-[#164236]'
                      : 'border-[#1f6b56] bg-[#113329] hover:border-emerald-500/80'
                  }`}
                >
                  {/* Real decoded audio waveform peaks */}
                  <div className="absolute inset-0 flex items-center gap-[2px] px-2 opacity-55">
                    {project.audioClip.peaks.map((peak, i) => (
                      <div
                        key={i}
                        className="flex-1 rounded-xs bg-emerald-400"
                        style={{ height: `${Math.max(12, Math.round(peak * 82))}%` }}
                      />
                    ))}
                  </div>
                  <div className="relative z-10 flex w-full items-center justify-between px-3">
                    <span className="truncate rounded bg-black/45 px-2 py-0.5 text-xs font-medium text-emerald-50">
                      {project.audioClip.name}
                    </span>
                    <span className="shrink-0 rounded bg-black/45 px-2 py-0.5 font-mono text-[11px] tabular-nums text-emerald-200">
                      {formatShortTime(project.audioClip.duration)}
                    </span>
                  </div>
                </div>
              )}
              <div
                className="pointer-events-none absolute bottom-0 top-0 w-px bg-[#e89b19]/75"
                style={{ left: `calc(12px + ${playheadPercent}% * 0.96)` }}
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
