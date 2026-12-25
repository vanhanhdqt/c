import React from 'react';
import { ArrowRight, CheckSquare, ShieldAlert } from 'lucide-react';
import type { AppView } from '../types/studio';

interface GuideViewProps {
  onNavigate: (view: AppView) => void;
}

const STEPS = [
  'Thêm ảnh/video và file nhạc nền trong PRO STUDIO hoặc AUTO MV.',
  'Chuyển sang tab AI STUDIO để phân tích nhịp BPM và cấu trúc bài nhạc.',
  'Nhấn Căn chỉnh ảnh theo nhịp để tự khớp thời lượng hình ảnh theo phách.',
  'Dán lời bài hát hoặc nhấn Tách lời từ nhạc (AI) để tạo phụ đề tự động.',
  'Chọn Đồng bộ bằng AI hoặc bấm Tap-to-Sync Karaoke (phím Space) để ghi timestamp.',
  'Tải tệp phụ đề .SRT hoặc áp dụng thẳng lớp chữ Karaoke lên timeline.',
  'Tạo Gợi ý Storyboard AI và áp dụng phong cách màu/visualizer phù hợp.',
  'Trên PRO STUDIO, dùng thước timecode để tua, nút Cắt để split clip và Ctrl+Z/Shift+Z để hoàn tác.',
  'Chỉnh hiệu ứng Fade In, Fade Out, chuyển cảnh Crossfade và màu chữ chạy Karaoke trong Inspector.',
  'Dự án tự động lưu vào IndexedDB cục bộ; bạn cũng có thể nhấn Lưu dự án bất kỳ lúc nào.',
  'Mở Xuất video và chọn nhanh preset YouTube HD, TikTok, Reels/Shorts hoặc Instagram Vuông.',
  'Nên xuất thử đoạn 5–10s trước khi kết xuất toàn bộ bài hát dài.',
];

const QA_CHECKS = [
  'Thử phân tích một bài nhạc 3–5 phút và kiểm tra BPM cùng phân đoạn Điệp khúc/Cao trào.',
  'Thử tách phụ đề tự động (AI) và kiểm tra kết quả lời tiếng Việt/Anh.',
  'Thử Tap-to-Sync Karaoke bằng phím Space và xuất file .SRT.',
  'Tạo gợi ý Storyboard AI và áp dụng phong cách màu lên PRO STUDIO.',
  'Thử cắt clip tại playhead, hoàn tác (Ctrl+Z) và làm lại (Ctrl+Shift+Z).',
  'Kiểm tra hiệu ứng Fade In / Fade Out / Crossfade thực tế khi phát preview.',
  'Kiểm tra xuất video bằng preset YouTube (16:9), TikTok (9:16) và Vuông (1:1).',
];

export const GuideView: React.FC<GuideViewProps> = ({ onNavigate }) => {
  return (
    <div className="mx-auto max-w-4xl px-6 py-10 space-y-10">
      <header className="space-y-2 border-b border-[#202531] pb-6">
        <p className="text-xs font-medium text-[#e89b19]">Phiên bản 3.0 · AI Music Video Studio</p>
        <h1 className="text-2xl font-bold tracking-tight text-[#f1f3f5] sm:text-3xl">
          Hướng dẫn sử dụng TOP 1 – Music Video Maker V3
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[#98a2b3]">
          Kết hợp trọn vẹn AUTO MV tạo nhanh, bàn dựng đa track PRO STUDIO (có thước timecode, cắt clip, Undo/Redo, Fade & Crossfade thực tế) và AI STUDIO (phân tích nhịp, storyboard, karaoke, phụ đề tự động).
        </p>
      </header>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-[#f1f3f5]">Quy trình 12 bước trên V3</h2>
        <ol className="grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2">
          {STEPS.map((step, i) => (
            <li key={i} className="flex gap-3 border-b border-[#1c212c] pb-3 text-sm text-[#d0d5dd]">
              <span className="shrink-0 font-mono text-xs tabular-nums text-[#e89b19] pt-0.5">
                {String(i + 1).padStart(2, '0')}.
              </span>
              <span className="leading-relaxed">{step}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-[#262c3a] bg-[#12151c] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#f1f3f5]">
            <ShieldAlert className="h-4 w-4 text-[#e89b19]" />
            Quyền riêng tư & Lưu trữ cục bộ
          </div>
          <p className="text-xs leading-relaxed text-[#98a2b3]">
            Ảnh, video và dựng khung hình chạy trực tiếp trong trình duyệt bằng Canvas 2D, Web Audio API và MediaRecorder. Các tính năng AI V3 (gợi ý storyboard, tách phụ đề, đồng bộ lời) chỉ gửi yêu cầu qua máy chủ API khi bạn chủ động bấm nút.
          </p>
          <p className="text-xs leading-relaxed text-[#d0d5dd]">
            Cảnh báo: Dự án lưu tự động trong IndexedDB trên thiết bị hiện tại. Xóa dữ liệu website có thể làm mất dự án — hãy luôn giữ bản gốc của tư liệu media.
          </p>
        </div>

        <div className="rounded-xl border border-[#262c3a] bg-[#12151c] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#f1f3f5]">
            <CheckSquare className="h-4 w-4 text-emerald-400" />
            Danh sách kiểm thử V3
          </div>
          <ul className="space-y-1.5 text-xs leading-relaxed text-[#98a2b3]">
            {QA_CHECKS.map((item, idx) => (
              <li key={idx} className="flex gap-2">
                <span className="text-[#667085]">·</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => onNavigate('ai')}
          className="inline-flex items-center gap-2 rounded-lg bg-[#e89b19] px-5 py-2.5 text-sm font-semibold text-[#0b0d11] transition-colors hover:bg-[#f5ad2e]"
        >
          Mở AI STUDIO V3
          <ArrowRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('pro')}
          className="rounded-lg border border-[#2b3242] bg-[#181c25] px-5 py-2.5 text-sm font-medium text-[#d0d5dd] transition-colors hover:bg-[#222836] hover:text-white"
        >
          Vào PRO STUDIO
        </button>
        <button
          type="button"
          onClick={() => onNavigate('roadmap')}
          className="px-3 py-2.5 text-sm font-medium text-[#98a2b3] hover:text-white"
        >
          Xem chi tiết tính năng & giới hạn
        </button>
      </div>
    </div>
  );
};

const V3_COMPLETED = [
  'Phân tích nhịp BPM, điểm phách và cấu trúc bài nhạc (Mở đầu / Phiên khúc / Điệp khúc / Cao trào / Kết thúc) bằng Web Audio API.',
  'Gợi ý Storyboard AI theo lời bài hát, BPM và cấu trúc nhạc bằng Gemini.',
  'Tách phụ đề tự động từ âm thanh (Gemini Audio Transcription) và xuất tệp .SRT.',
  'Đồng bộ lời bài hát Karaoke bằng AI hoặc Tap-to-Sync (phím Space) kèm hiệu ứng quét chữ trực tiếp trên Canvas.',
  'Thước timecode có vùng cấu trúc nhạc, vạch nhịp, cắt clip tại playhead (Split), Undo/Redo và tự động lưu IndexedDB.',
  'Hiệu ứng Fade In / Fade Out và chuyển cảnh Crossfade được kết xuất thực tế trên Canvas 2D.',
  'Preset xuất video nhanh cho YouTube HD (16:9), TikTok (9:16), Reels/Shorts (9:16) và Instagram Vuông (1:1).',
];

const V3_NOTES = [
  'Định dạng MP4 phụ thuộc vào codec gốc của trình duyệt; WebM là phương án dự phòng và luôn giữ đúng đuôi .webm.',
  'Chưa tích hợp FFmpeg WASM transcode MP4 phía client để tránh làm nặng bộ nhớ trình duyệt.',
  'Các clip trong track hình ảnh/video được xếp nối tiếp nhau (hỗ trợ kéo thả đổi thứ tự và cắt clip tại playhead).',
  'Các tính năng AI trên máy chủ yêu cầu khóa GEMINI_API_KEY được cấu hình sẵn trong Settings > Secrets.',
];

export const RoadmapView: React.FC<GuideViewProps> = ({ onNavigate }) => {
  return (
    <div className="mx-auto max-w-4xl px-6 py-10 space-y-10">
      <header className="space-y-2 border-b border-[#202531] pb-6">
        <p className="text-xs font-medium text-[#e89b19]">TOP 1 – V3.0</p>
        <h1 className="text-2xl font-bold tracking-tight text-[#f1f3f5] sm:text-3xl">
          Những nâng cấp có trong V3 & Lưu ý kỹ thuật
        </h1>
      </header>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-[#f1f3f5]">Tính năng V3 đã hoạt động</h2>
        <ul className="space-y-2 text-sm leading-relaxed text-[#d0d5dd]">
          {V3_COMPLETED.map((item, i) => (
            <li key={i} className="flex gap-3 border-b border-[#1c212c] pb-2">
              <span className="text-emerald-400">·</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-[#f1f3f5]">Lưu ý kỹ thuật</h2>
        <ul className="space-y-2 text-sm leading-relaxed text-[#98a2b3]">
          {V3_NOTES.map((item, i) => (
            <li key={i} className="flex gap-3 border-b border-[#1c212c] pb-2">
              <span className="text-[#e89b19]">·</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      <footer className="flex items-center justify-between border-t border-[#202531] pt-6 text-xs text-[#98a2b3]">
        <span className="italic">Turn your music into a story.</span>
        <button
          type="button"
          onClick={() => onNavigate('guide')}
          className="font-medium text-[#e89b19] hover:text-[#f5ad2e]"
        >
          Quay lại Hướng dẫn
        </button>
      </footer>
    </div>
  );
};
