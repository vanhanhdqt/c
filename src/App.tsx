import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Film, Info, X } from 'lucide-react';
import {
  createEmptyProject,
  type AppView,
  type AspectRatio,
  type MediaClip,
  type StudioProject,
} from './types/studio';
import {
  formatBytes,
  getSavedProjectSummary,
  loadProjectFromIndexedDb,
  saveProjectToIndexedDb,
} from './utils/indexedDb';
import {
  buildAudioClipFromFile,
  buildMediaClipFromFile,
  generateVideoThumbnail,
  revokeProjectUrls,
} from './utils/media';
import { ExportModal } from './components/ExportModal';
import { AiStudioView } from './components/AiStudioView';
import { AutoMvView } from './components/AutoMvView';
import { GuideView, RoadmapView } from './components/GuideViews';
import { ProStudioView } from './components/ProStudioView';

interface ToastState {
  kind: 'success' | 'error' | 'info';
  message: string;
}

const MAX_HISTORY = 25;

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('pro');
  const [project, setProject] = useState<StudioProject>(() => createEmptyProject());
  const [past, setPast] = useState<StudioProject[]>([]);
  const [future, setFuture] = useState<StudioProject[]>([]);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [hasSavedProject, setHasSavedProject] = useState(false);
  const [savedAtLabel, setSavedAtLabel] = useState<string | null>(null);
  const [autosaveLabel, setAutosaveLabel] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const projectRef = useRef<StudioProject>(project);
  projectRef.current = project;
  const dirtyRef = useRef<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);

  const showToast = useCallback((kind: ToastState['kind'], message: string) => {
    setToast({ kind, message });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4200);
  }, []);

  useEffect(() => {
    getSavedProjectSummary().then((summary) => {
      setHasSavedProject(summary.exists);
      if (summary.savedAt) {
        setSavedAtLabel(
          new Date(summary.savedAt).toLocaleTimeString('vi-VN', {
            hour: '2-digit',
            minute: '2-digit',
          })
        );
      }
    });

    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
      revokeProjectUrls(projectRef.current);
    };
  }, []);

  // Commit project updates with Undo/Redo snapshot & debounced IndexedDB autosave
  const handleUpdateProject = useCallback(
    (updater: (prev: StudioProject) => StudioProject) => {
      setProject((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        setPast((h) => [...h.slice(-(MAX_HISTORY - 1)), prev]);
        setFuture([]);
        dirtyRef.current = true;
        return next;
      });
    },
    []
  );

  // Debounced autosave to IndexedDB
  useEffect(() => {
    if (!dirtyRef.current) return;
    if (project.mediaClips.length === 0 && project.textClips.length === 0 && !project.audioClip) {
      return;
    }
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(async () => {
      try {
        const res = await saveProjectToIndexedDb(projectRef.current);
        dirtyRef.current = false;
        setHasSavedProject(true);
        const label = new Date(res.savedAt).toLocaleTimeString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
        });
        setSavedAtLabel(label);
        setAutosaveLabel(`Tự động lưu lúc ${label}`);
      } catch {
        // Ignore silent autosave failures (user still sees errors on manual save)
      }
    }, 3500);
  }, [project]);

  const handleUndo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      setFuture((f) => [projectRef.current, ...f.slice(0, MAX_HISTORY - 1)]);
      setProject(previous);
      dirtyRef.current = true;
      return prevPast.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const next = prevFuture[0];
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), projectRef.current]);
      setProject(next);
      dirtyRef.current = true;
      return prevFuture.slice(1);
    });
  }, []);

  // Global keyboard shortcuts for Undo/Redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const handleImportMediaFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;

      setIsBusy(true);
      try {
        const built: MediaClip[] = [];
        for (const file of list) {
          const clip = await buildMediaClipFromFile(file);
          if (clip) built.push(clip);
        }
        if (built.length === 0) {
          showToast('error', 'Không có tệp ảnh hoặc video hợp lệ được chọn.');
          return;
        }
        handleUpdateProject((prev) => ({
          ...prev,
          mediaClips: [...prev.mediaClips, ...built],
        }));
        showToast('success', `Đã thêm ${built.length} tư liệu vào timeline.`);
      } catch {
        showToast('error', 'Không thể đọc tệp media đã chọn. Hãy thử tệp khác.');
      } finally {
        setIsBusy(false);
      }
    },
    [handleUpdateProject, showToast]
  );

  const handleImportAudioFile = useCallback(
    async (file: File) => {
      setIsBusy(true);
      try {
        const audio = await buildAudioClipFromFile(file);
        if (!audio) {
          showToast('error', 'Định dạng tệp nhạc không được hỗ trợ.');
          return;
        }
        handleUpdateProject((prev) => ({
          ...prev,
          audioClip: audio,
        }));
        setCurrentTime(0);
        setIsPlaying(false);
        showToast('success', `Đã nhập nhạc nền: ${audio.name}`);
      } catch {
        showToast('error', 'Không thể giải mã tệp nhạc đã chọn.');
      } finally {
        setIsBusy(false);
      }
    },
    [handleUpdateProject, showToast]
  );

  const handleSaveProject = useCallback(async () => {
    setIsBusy(true);
    try {
      const res = await saveProjectToIndexedDb(projectRef.current);
      dirtyRef.current = false;
      setHasSavedProject(true);
      const timeLabel = new Date(res.savedAt).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setSavedAtLabel(timeLabel);
      setAutosaveLabel(null);
      showToast(
        'success',
        `Đã lưu dự án vào IndexedDB (${res.blobCount} tệp media, ${formatBytes(res.totalBytes)}).`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? `Lưu dự án thất bại: ${err.message}`
          : 'Không thể lưu dự án vào IndexedDB (kiểm tra dung lượng trình duyệt).'
      );
    } finally {
      setIsBusy(false);
    }
  }, [showToast]);

  const handleLoadProject = useCallback(async () => {
    setIsBusy(true);
    setIsPlaying(false);
    try {
      const loaded = await loadProjectFromIndexedDb();
      if (!loaded) {
        setHasSavedProject(false);
        showToast('info', 'Chưa tìm thấy dự án đã lưu trên trình duyệt này.');
        return;
      }

      const restoredWithThumbs = await Promise.all(
        loaded.mediaClips.map(async (clip) => {
          if (clip.kind === 'video' && clip.objectUrl) {
            const thumb = await generateVideoThumbnail(clip.objectUrl);
            return { ...clip, thumbnailUrl: thumb };
          }
          return clip;
        })
      );

      revokeProjectUrls(projectRef.current);
      setPast([]);
      setFuture([]);
      dirtyRef.current = false;
      setProject({ ...loaded, mediaClips: restoredWithThumbs });
      setCurrentTime(0);
      setSavedAtLabel(
        new Date(loaded.updatedAt).toLocaleTimeString('vi-VN', {
          hour: '2-digit',
          minute: '2-digit',
        })
      );
      setAutosaveLabel(null);
      showToast('success', `Đã mở dự án "${loaded.name}" từ IndexedDB.`);
    } catch {
      showToast('error', 'Không thể mở lại dự án từ IndexedDB.');
    } finally {
      setIsBusy(false);
    }
  }, [showToast]);

  const handleNewProject = useCallback(() => {
    setIsPlaying(false);
    revokeProjectUrls(projectRef.current);
    setPast([]);
    setFuture([]);
    dirtyRef.current = false;
    setAutosaveLabel(null);
    setProject(createEmptyProject());
    setCurrentTime(0);
    showToast('info', 'Đã khởi tạo dự án mới.');
  }, [showToast]);

  const handleOpenExport = () => {
    setIsPlaying(false);
    setExportOpen(true);
  };

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'pro', label: 'PRO STUDIO' },
    { id: 'auto', label: 'AUTO MV' },
    { id: 'ai', label: 'AI STUDIO' },
    { id: 'guide', label: 'Hướng dẫn' },
  ];

  const exportMode: 'pro' | 'auto' = activeView === 'auto' ? 'auto' : 'pro';

  return (
    <div className="min-h-screen bg-[#0b0d11] text-[#f1f3f5]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-8 border-b border-[#202531] bg-[#0e1015]/95 px-5 backdrop-blur-xs">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => setActiveView('pro')}
          className="whitespace-nowrap shrink-0 text-base font-bold tracking-tight text-[#f1f3f5]"
        >
          TOP 1 Music Video Maker
        </button>

        {/* Zone 2: 4 concise single-line navigation links */}
        <nav
          className="hidden items-center gap-6 md:flex"
          aria-label="Điều hướng chính"
        >
          {navItems.map((item) => {
            const active = activeView === item.id || (item.id === 'guide' && activeView === 'roadmap');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setActiveView(item.id);
                }}
                className={`relative whitespace-nowrap shrink-0 py-1 text-sm font-medium transition-colors ${
                  active
                    ? 'text-[#f1f3f5]'
                    : 'text-[#98a2b3] hover:text-[#f1f3f5]'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-[#e89b19]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <button
          type="button"
          onClick={handleOpenExport}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#e89b19] px-4 py-2 text-xs font-semibold text-[#0b0d11] transition-colors hover:bg-[#f5ad2e] whitespace-nowrap"
        >
          <Film className="h-3.5 w-3.5" />
          Xuất video
        </button>
      </header>

      {/* Mobile navigation strip */}
      <nav
        className="flex items-center gap-2 overflow-x-auto border-b border-[#202531] bg-[#0e1015] px-4 py-2 md:hidden"
        aria-label="Điều hướng di động"
      >
        {navItems.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setActiveView(item.id);
              }}
              className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-[#222836] text-[#f1f3f5]'
                  : 'text-[#98a2b3] hover:text-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Main Content */}
      <main>
        {activeView === 'pro' && (
          <ProStudioView
            project={project}
            onUpdateProject={handleUpdateProject}
            onImportMediaFiles={handleImportMediaFiles}
            onImportAudioFile={handleImportAudioFile}
            onSaveProject={handleSaveProject}
            onLoadProject={handleLoadProject}
            onNewProject={handleNewProject}
            onUndo={handleUndo}
            onRedo={handleRedo}
            canUndo={past.length > 0}
            canRedo={future.length > 0}
            hasSavedProject={hasSavedProject}
            savedAtLabel={savedAtLabel}
            autosaveLabel={autosaveLabel}
            currentTime={currentTime}
            onTimeChange={setCurrentTime}
            isPlaying={isPlaying}
            onPlayingChange={setIsPlaying}
            isBusy={isBusy}
          />
        )}

        {activeView === 'auto' && (
          <AutoMvView
            project={project}
            onUpdateProject={handleUpdateProject}
            onImportMediaFiles={handleImportMediaFiles}
            onImportAudioFile={handleImportAudioFile}
            onOpenExport={handleOpenExport}
            onTransferToProStudio={() => {
              setIsPlaying(false);
              setActiveView('pro');
              showToast('success', 'Đã chuyển cấu hình & lời bài hát sang PRO STUDIO V3.');
            }}
            currentTime={currentTime}
            onTimeChange={setCurrentTime}
            isPlaying={isPlaying}
            onPlayingChange={setIsPlaying}
            isBusy={isBusy}
          />
        )}

        {activeView === 'ai' && (
          <AiStudioView
            project={project}
            onUpdateProject={handleUpdateProject}
            onImportAudioFile={handleImportAudioFile}
            onJumpToPro={() => {
              setIsPlaying(false);
              setActiveView('pro');
            }}
            onNotify={showToast}
          />
        )}

        {activeView === 'guide' && <GuideView onNavigate={setActiveView} />}
        {activeView === 'roadmap' && <RoadmapView onNavigate={setActiveView} />}
      </main>

      {/* Export Video Modal */}
      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        project={project}
        mode={exportMode}
        onChangeAspectRatio={(ratio: AspectRatio) =>
          handleUpdateProject((prev) => ({ ...prev, aspectRatio: ratio }))
        }
      />

      {/* Non-blocking Toast Feedback */}
      {toast && (
        <div
          className="fixed bottom-5 right-5 z-50 flex max-w-sm items-center gap-2.5 rounded-lg border border-[#2b3242] bg-[#161a23] px-4 py-3 text-xs font-medium text-[#f1f3f5] shadow-xl"
          role="status"
          aria-live="polite"
        >
          {toast.kind === 'success' && (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          )}
          {toast.kind === 'error' && (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
          )}
          {toast.kind === 'info' && (
            <Info className="h-4 w-4 shrink-0 text-[#e89b19]" />
          )}
          <span className="leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-1 shrink-0 rounded p-0.5 text-[#98a2b3] hover:text-white"
            aria-label="Đóng thông báo"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
