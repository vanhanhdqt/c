import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Shared Gemini client for text & structured JSON tasks (gemini-helium)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta Gemini client for audio transcription (gemini-3.5-transcribe)
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('401') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Khóa GEMINI_API_KEY chưa hợp lệ hoặc chưa được cấu hình. Vui lòng kiểm tra trong mục Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Đã chạm giới hạn lượt gọi Gemini API (429). Vui lòng thử lại sau ít phút hoặc nâng cấp khóa API.',
    };
  }
  return {
    status: 500,
    message: `Lỗi kết nối AI: ${raw.slice(0, 220)}`,
  };
}

function requireApiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'Chưa tìm thấy GEMINI_API_KEY trên máy chủ. Hãy cấu hình khóa API trong mục Settings > Secrets để sử dụng tính năng AI V3.',
    });
    return false;
  }
  return true;
}

const app = express();
app.use(express.json({ limit: '28mb' }));

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    version: '3.0.0',
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
});

// 1. AI Storyboard Generator (gemini-helium structured JSON)
app.post('/api/ai/storyboard', async (req: Request, res: Response) => {
  if (!requireApiKey(res)) return;

  const {
    title = 'Bài hát chưa đặt tên',
    artist = '',
    lyrics = '',
    duration = 120,
    bpm = 110,
    sections = [],
    mediaCount = 0,
  } = req.body ?? {};

  const safeDuration = Math.max(5, Math.min(900, Number(duration) || 120));
  const safeBpm = Math.max(50, Math.min(220, Number(bpm) || 110));
  const safeSections = Array.isArray(sections) ? sections.slice(0, 12) : [];

  try {
    const prompt = [
      `Bạn là đạo diễn hình ảnh cho ứng dụng dựng Music Video "TOP 1 – Music Video Maker V3".`,
      `Hãy đề xuất storyboard chi tiết bằng tiếng Việt cho bài hát sau:`,
      `- Tên bài hát: ${String(title).slice(0, 120)}`,
      `- Nghệ sĩ: ${String(artist || 'Chưa rõ').slice(0, 80)}`,
      `- Thời lượng: ${safeDuration.toFixed(1)} giây`,
      `- Nhịp độ (BPM ước tính): ${Math.round(safeBpm)} BPM`,
      `- Số ảnh/video hiện có trên timeline: ${Number(mediaCount) || 0}`,
      safeSections.length > 0
        ? `- Cấu trúc âm nhạc phát hiện: ${safeSections.map((s: { label?: string; startTime?: number; endTime?: number }) => `${s.label} (${Number(s.startTime || 0).toFixed(1)}s–${Number(s.endTime || 0).toFixed(1)}s)`).join(', ')}`
        : '',
      lyrics ? `- Lời bài hát:\n${String(lyrics).slice(0, 3000)}` : '- Chưa có lời bài hát (hãy gợi ý theo mood, BPM và cấu trúc nhạc).',
      ``,
      `Yêu cầu:`,
      `- recommendedStyle chỉ được chọn một trong các ID sau: "minimal-dark", "cinema-warm", "retro-film", "pulse-amber", "ocean-night".`,
      `- recommendedVisualizer chỉ được chọn một trong các ID sau: "bars", "wave", "ring", "none".`,
      `- Chia thành 4 đến 8 phân cảnh nối tiếp phủ kín từ 0s đến ${safeDuration.toFixed(1)}s.`,
      `- Mỗi phân cảnh có textOverlay ngắn gọn (dưới 10 từ), visualPrompt mô tả góc quay/ánh sáng/bối cảnh tiếng Việt dễ tìm ảnh hoặc quay.`,
      `- color là mã màu HEX tương phản tốt trên nền tối (ví dụ "#FFFFFF", "#FCD34D", "#93C5FD", "#6EE7B7").`,
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: 'Chỉ trả về JSON hợp lệ theo schema được yêu cầu. Ngôn ngữ: tiếng Việt tự nhiên, súc tích, chuyên nghiệp.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            mood: { type: 'string', description: 'Tâm trạng chủ đạo của MV.' },
            summary: { type: 'string', description: 'Tóm tắt ý tưởng hình ảnh 1-2 câu.' },
            recommendedStyle: {
              type: 'string',
              enum: ['minimal-dark', 'cinema-warm', 'retro-film', 'pulse-amber', 'ocean-night'],
            },
            recommendedVisualizer: {
              type: 'string',
              enum: ['bars', 'wave', 'ring', 'none'],
            },
            scenes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  section: { type: 'string' },
                  startTime: { type: 'number' },
                  duration: { type: 'number' },
                  visualPrompt: { type: 'string' },
                  textOverlay: { type: 'string' },
                  color: { type: 'string' },
                },
                required: ['label', 'section', 'startTime', 'duration', 'visualPrompt', 'textOverlay', 'color'],
              },
            },
          },
          required: ['mood', 'summary', 'recommendedStyle', 'recommendedVisualizer', 'scenes'],
        },
      },
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({ error: 'AI không trả về dữ liệu storyboard.' });
      return;
    }

    const parsed = JSON.parse(text);
    res.json(parsed);
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 2. AI Lyric Timing Sync (gemini-helium structured JSON)
app.post('/api/ai/lyrics-sync', async (req: Request, res: Response) => {
  if (!requireApiKey(res)) return;

  const {
    title = '',
    lyrics = '',
    duration = 120,
    bpm = 110,
    sections = [],
  } = req.body ?? {};

  const lines = String(lyrics)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 80);

  if (lines.length === 0) {
    res.status(400).json({ error: 'Vui lòng nhập ít nhất một dòng lời bài hát.' });
    return;
  }

  const safeDuration = Math.max(4, Math.min(900, Number(duration) || 120));
  const safeSections = Array.isArray(sections) ? sections.slice(0, 12) : [];

  try {
    const prompt = [
      `Hãy ước tính timestamp bắt đầu (startTime) và thời lượng (duration) hợp lý cho từng dòng lời bài hát sau để hiển thị kiểu Karaoke trên video dài ${safeDuration.toFixed(1)} giây (BPM ~${Math.round(Number(bpm) || 110)}).`,
      title ? `Tên bài hát: ${String(title).slice(0, 100)}` : '',
      safeSections.length > 0
        ? `Cấu trúc nhạc đã phân tích: ${safeSections.map((s: { label?: string; startTime?: number; endTime?: number }) => `${s.label} [${Number(s.startTime || 0).toFixed(1)}s-${Number(s.endTime || 0).toFixed(1)}s]`).join(', ')}`
        : '',
      `Quy tắc: giữ nguyên chính xác từng dòng lời, không thêm bớt chữ; startTime tăng dần và không vượt quá ${safeDuration.toFixed(1)}s.`,
      `Danh sách dòng (${lines.length} dòng):`,
      lines.map((l, idx) => `${idx + 1}. ${l}`).join('\n'),
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: 'Trả về JSON theo schema. Chú ý thời lượng mở đầu nhạc dạo (intro) ngắn gọn, phân bổ các dòng cân đối theo nhịp bài hát.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            cues: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  text: { type: 'string' },
                  startTime: { type: 'number' },
                  duration: { type: 'number' },
                  section: { type: 'string' },
                },
                required: ['text', 'startTime', 'duration', 'section'],
              },
            },
          },
          required: ['cues'],
        },
      },
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      res.status(502).json({ error: 'AI không trả về dữ liệu đồng bộ lời bài hát.' });
      return;
    }

    const parsed = JSON.parse(text);
    res.json(parsed);
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 3. Auto Audio Subtitle Transcription (gemini-3.5-transcribe on v1beta)
app.post('/api/ai/transcribe', async (req: Request, res: Response) => {
  if (!requireApiKey(res)) return;

  const { audioBase64, mimeType = 'audio/wav' } = req.body ?? {};
  if (typeof audioBase64 !== 'string' || audioBase64.length < 100) {
    res.status(400).json({ error: 'Không nhận được dữ liệu âm thanh hợp lệ để tách phụ đề.' });
    return;
  }

  try {
    const cleanBase64 = audioBase64.includes(',') ? audioBase64.split(',')[1] : audioBase64;
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: cleanBase64,
          mime_type: String(mimeType),
        },
        {
          type: 'text',
          text: 'Transcribe the spoken or sung lyrics from this audio accurately. Format each phrase or lyric line on its own line. Keep the original language (e.g., Vietnamese or English).',
        },
      ],
      store: false,
    });

    const rawText = interaction.output_text?.trim() ?? '';
    if (!rawText) {
      res.status(200).json({ text: '', lines: [] });
      return;
    }

    const lines = rawText
      .split(/\r?\n+/)
      .map((l) => l.trim())
      .filter(Boolean);

    res.json({ text: lines.join('\n'), lines });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname);
    const publicIndex = path.join(distPath, 'index.html');
    const fallbackDist = path.resolve(__dirname, 'dist');
    const staticDir = fs.existsSync(publicIndex) ? distPath : fallbackDist;
    app.use(express.static(staticDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TOP 1 Music Video Maker V3 running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
