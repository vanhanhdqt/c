export type AspectRatio = '16:9' | '9:16' | '1:1';

export type TransitionType = 'none' | 'fade';

export type AppView = 'pro' | 'auto' | 'ai' | 'guide' | 'roadmap';

export type VisualStyle =
  | 'cinema-warm'
  | 'minimal-dark'
  | 'retro-film'
  | 'pulse-amber'
  | 'ocean-night';

export type VisualizerMode = 'none' | 'bars' | 'wave' | 'ring';

export type TextPosition = 'center' | 'bottom' | 'top';

export type ExportPresetId = 'custom' | 'youtube' | 'tiktok' | 'reels' | 'square' | 'quick';

export interface ExportPreset {
  id: ExportPresetId;
  name: string;
  description: string;
  ratio: AspectRatio;
  resolution: '720p' | '1080p';
  fps: 24 | 30;
  bitrate: number;
}

export const EXPORT_PRESETS: ExportPreset[] = [
  {
    id: 'youtube',
    name: 'YouTube HD',
    description: '16:9 · 1080p · 30fps',
    ratio: '16:9',
    resolution: '1080p',
    fps: 30,
    bitrate: 6_000_000,
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    description: '9:16 · 1080p · 30fps',
    ratio: '9:16',
    resolution: '1080p',
    fps: 30,
    bitrate: 5_500_000,
  },
  {
    id: 'reels',
    name: 'Reels / Shorts',
    description: '9:16 · 1080p · 30fps',
    ratio: '9:16',
    resolution: '1080p',
    fps: 30,
    bitrate: 5_500_000,
  },
  {
    id: 'square',
    name: 'Instagram Vuông',
    description: '1:1 · 1080p · 30fps',
    ratio: '1:1',
    resolution: '1080p',
    fps: 30,
    bitrate: 5_000_000,
  },
  {
    id: 'quick',
    name: 'Xuất thử nhanh',
    description: '720p · 24fps (nhẹ RAM)',
    ratio: '16:9',
    resolution: '720p',
    fps: 24,
    bitrate: 2_800_000,
  },
];

export interface SongSection {
  id: string;
  label: string;
  kind: 'intro' | 'verse' | 'chorus' | 'climax' | 'outro';
  startTime: number;
  endTime: number;
  energy: number; // 0..1
}

export interface AudioAnalysis {
  bpm: number;
  beatTimes: number[];
  energyCurve: number[]; // normalized 0..1 windows
  sections: SongSection[];
  analyzedAt: number;
}

export interface StoryboardScene {
  label: string;
  section: string;
  startTime: number;
  duration: number;
  visualPrompt: string;
  textOverlay: string;
  color: string;
}

export interface StoryboardPlan {
  mood: string;
  summary: string;
  recommendedStyle: VisualStyle;
  recommendedVisualizer: VisualizerMode;
  scenes: StoryboardScene[];
  createdAt: number;
}

export interface MediaClip {
  id: string;
  name: string;
  kind: 'image' | 'video';
  mimeType: string;
  duration: number; // seconds on timeline
  sourceDuration?: number; // original video duration
  startOffset?: number; // source offset in seconds (for split video clips)
  fadeIn: number; // seconds
  fadeOut?: number; // seconds
  transition: TransitionType;
  width?: number;
  height?: number;
  // Runtime-only (not stored directly in JSON metadata, rebuilt from Blob)
  blob?: Blob;
  objectUrl?: string;
  thumbnailUrl?: string;
}

export interface TextClip {
  id: string;
  name: string;
  text: string;
  startTime: number; // seconds
  duration: number; // seconds
  color: string;
  fontSize: number; // relative px at 720p base
  position: TextPosition;
  fadeIn: number; // seconds
  fadeOut?: number; // seconds
  transition: TransitionType;
  karaoke?: boolean; // V3 karaoke word-by-word highlight sweep
  highlightColor?: string;
}

export interface AudioClip {
  id: string;
  name: string;
  mimeType: string;
  duration: number; // seconds
  peaks: number[]; // normalized waveform samples 0..1
  analysis?: AudioAnalysis;
  blob?: Blob;
  objectUrl?: string;
}

export interface AutoMvConfig {
  title: string;
  artist: string;
  lyricsText: string; // one lyric line per row
  style: VisualStyle;
  visualizer: VisualizerMode;
  showTitle: boolean;
  kenBurns: boolean;
  karaokeMode: boolean;
  slideDuration: number; // seconds per image when no audio or evenly distributed
  fitToAudio: boolean;
}

export interface StudioProject {
  id: string;
  name: string;
  updatedAt: number;
  aspectRatio: AspectRatio;
  mediaClips: MediaClip[];
  textClips: TextClip[];
  audioClip: AudioClip | null;
  storyboard?: StoryboardPlan | null;
  autoMv: AutoMvConfig;
  showVisualizerInPro: boolean;
  visualizerModeInPro: VisualizerMode;
  visualStyleInPro: VisualStyle;
}

export type SelectedItem =
  | { track: 'media'; id: string }
  | { track: 'text'; id: string }
  | { track: 'audio'; id: string }
  | null;

export interface DetectedCodec {
  mimeType: string;
  extension: 'mp4' | 'webm';
  label: string;
  isMp4: boolean;
}

export interface VisualStyleOption {
  id: VisualStyle;
  name: string;
  description: string;
  gradient: [string, string];
  accent: string;
  filter: string;
  vignette: number;
}

export const VISUAL_STYLES: VisualStyleOption[] = [
  {
    id: 'minimal-dark',
    name: 'Tối giản Studio',
    description: 'Tông tối sạch sẽ, tương phản cao cho lời bài hát',
    gradient: ['#11151d', '#07080c'],
    accent: '#e89b19',
    filter: 'contrast(1.04) saturate(0.95)',
    vignette: 0.48,
  },
  {
    id: 'cinema-warm',
    name: 'Điện ảnh Ấm',
    description: 'Ánh sáng vàng ấm nhẹ và chiều sâu khung hình',
    gradient: ['#261a12', '#0b0908'],
    accent: '#f5b041',
    filter: 'contrast(1.08) saturate(1.12) sepia(0.16)',
    vignette: 0.56,
  },
  {
    id: 'retro-film',
    name: 'Phim Retro',
    description: 'Màu phim dịu nhẹ, sắc thái hoài niệm',
    gradient: ['#1e1b18', '#0c0b0a'],
    accent: '#e2c290',
    filter: 'contrast(0.96) saturate(0.78) sepia(0.28) brightness(0.98)',
    vignette: 0.62,
  },
  {
    id: 'pulse-amber',
    name: 'Nhịp điệu Amber',
    description: 'Điểm nhấn hổ phách nổi bật theo nhịp nhạc',
    gradient: ['#22180c', '#09090b'],
    accent: '#f59e0b',
    filter: 'contrast(1.12) saturate(1.08)',
    vignette: 0.5,
  },
  {
    id: 'ocean-night',
    name: 'Đêm Xanh Sâu',
    description: 'Sắc xanh lam trầm lắng phù hợp ballad và lo-fi',
    gradient: ['#0d1a29', '#06090f'],
    accent: '#60a5fa',
    filter: 'contrast(1.06) saturate(0.92) hue-rotate(-6deg)',
    vignette: 0.52,
  },
];

export const TEXT_COLOR_PRESETS = [
  '#FFFFFF',
  '#FCD34D',
  '#F59E0B',
  '#E2E8F0',
  '#93C5FD',
  '#6EE7B7',
  '#FCA5A5',
];

export const DEFAULT_AUTO_MV: AutoMvConfig = {
  title: 'Tên bài hát của bạn',
  artist: 'Nghệ sĩ',
  lyricsText: '',
  style: 'cinema-warm',
  visualizer: 'bars',
  showTitle: true,
  kenBurns: true,
  karaokeMode: true,
  slideDuration: 4,
  fitToAudio: true,
};

export function createEmptyProject(): StudioProject {
  return {
    id: 'default-project',
    name: 'Dự án MV V3 chưa đặt tên',
    updatedAt: Date.now(),
    aspectRatio: '16:9',
    mediaClips: [],
    textClips: [],
    audioClip: null,
    storyboard: null,
    autoMv: { ...DEFAULT_AUTO_MV },
    showVisualizerInPro: false,
    visualizerModeInPro: 'bars',
    visualStyleInPro: 'minimal-dark',
  };
}
