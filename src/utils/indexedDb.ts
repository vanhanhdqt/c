import type { AudioClip, MediaClip, StudioProject } from '../types/studio';

const DB_NAME = 'top1_music_video_maker_v2';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_BLOBS = 'media_blobs';
const LATEST_PROJECT_ID = 'latest';

interface StoredMediaClip extends Omit<MediaClip, 'blob' | 'objectUrl' | 'thumbnailUrl'> {
  hasBlob: boolean;
}

interface StoredAudioClip extends Omit<AudioClip, 'blob' | 'objectUrl'> {
  hasBlob: boolean;
}

interface StoredProjectRecord {
  key: string;
  project: Omit<StudioProject, 'mediaClips' | 'audioClip'> & {
    mediaClips: StoredMediaClip[];
    audioClip: StoredAudioClip | null;
  };
  blobKeys: string[];
  savedAt: number;
}

interface BlobRecord {
  key: string;
  blob: Blob;
  name: string;
  mimeType: string;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Trình duyệt này không hỗ trợ IndexedDB.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Không thể mở cơ sở dữ liệu IndexedDB cục bộ.'));
  });
}

function waitTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Giao dịch IndexedDB thất bại.'));
    tx.onabort = () => reject(tx.error ?? new Error('Giao dịch IndexedDB bị hủy.'));
  });
}

export async function saveProjectToIndexedDb(project: StudioProject): Promise<{
  savedAt: number;
  blobCount: number;
  totalBytes: number;
}> {
  const db = await openDatabase();
  const savedAt = Date.now();
  const blobKeys: string[] = [];
  let totalBytes = 0;

  const storedMediaClips: StoredMediaClip[] = project.mediaClips.map((clip) => {
    const { blob, objectUrl: _url, thumbnailUrl: _thumb, ...rest } = clip;
    void _url;
    void _thumb;
    const hasBlob = Boolean(blob);
    if (hasBlob) {
      blobKeys.push(`media:${clip.id}`);
    }
    return { ...rest, hasBlob };
  });

  let storedAudioClip: StoredAudioClip | null = null;
  if (project.audioClip) {
    const { blob, objectUrl: _url, ...rest } = project.audioClip;
    void _url;
    const hasBlob = Boolean(blob);
    if (hasBlob) {
      blobKeys.push(`audio:${project.audioClip.id}`);
    }
    storedAudioClip = { ...rest, hasBlob };
  }

  const record: StoredProjectRecord = {
    key: LATEST_PROJECT_ID,
    project: {
      ...project,
      updatedAt: savedAt,
      mediaClips: storedMediaClips,
      audioClip: storedAudioClip,
    },
    blobKeys,
    savedAt,
  };

  try {
    const tx = db.transaction([STORE_PROJECTS, STORE_BLOBS], 'readwrite');
    const projectStore = tx.objectStore(STORE_PROJECTS);
    const blobStore = tx.objectStore(STORE_BLOBS);

    // Clean out old blobs that are no longer referenced
    blobStore.clear();

    for (const clip of project.mediaClips) {
      if (clip.blob) {
        totalBytes += clip.blob.size;
        const blobRecord: BlobRecord = {
          key: `media:${clip.id}`,
          blob: clip.blob,
          name: clip.name,
          mimeType: clip.mimeType || clip.blob.type,
        };
        blobStore.put(blobRecord);
      }
    }

    if (project.audioClip?.blob) {
      totalBytes += project.audioClip.blob.size;
      const audioBlobRecord: BlobRecord = {
        key: `audio:${project.audioClip.id}`,
        blob: project.audioClip.blob,
        name: project.audioClip.name,
        mimeType: project.audioClip.mimeType || project.audioClip.blob.type,
      };
      blobStore.put(audioBlobRecord);
    }

    projectStore.put(record);
    await waitTransaction(tx);
    return { savedAt, blobCount: blobKeys.length, totalBytes };
  } finally {
    db.close();
  }
}

export async function getSavedProjectSummary(): Promise<{
  exists: boolean;
  name?: string;
  savedAt?: number;
  mediaCount?: number;
  textCount?: number;
  hasAudio?: boolean;
}> {
  try {
    const db = await openDatabase();
    try {
      const record = await new Promise<StoredProjectRecord | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_PROJECTS, 'readonly');
        const req = tx.objectStore(STORE_PROJECTS).get(LATEST_PROJECT_ID);
        req.onsuccess = () => resolve(req.result as StoredProjectRecord | undefined);
        req.onerror = () => reject(req.error);
      });
      if (!record) return { exists: false };
      return {
        exists: true,
        name: record.project.name,
        savedAt: record.savedAt,
        mediaCount: record.project.mediaClips.length,
        textCount: record.project.textClips.length,
        hasAudio: Boolean(record.project.audioClip),
      };
    } finally {
      db.close();
    }
  } catch {
    return { exists: false };
  }
}

export async function loadProjectFromIndexedDb(): Promise<StudioProject | null> {
  const db = await openDatabase();
  try {
    const record = await new Promise<StoredProjectRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).get(LATEST_PROJECT_ID);
      req.onsuccess = () => resolve(req.result as StoredProjectRecord | undefined);
      req.onerror = () => reject(req.error);
    });

    if (!record) return null;

    const blobMap = new Map<string, Blob>();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readonly');
      const req = tx.objectStore(STORE_BLOBS).getAll();
      req.onsuccess = () => {
        const items = (req.result as BlobRecord[]) || [];
        for (const item of items) {
          blobMap.set(item.key, item.blob);
        }
        resolve();
      };
      req.onerror = () => reject(req.error);
    });

    const mediaClips: MediaClip[] = record.project.mediaClips.map((stored) => {
      const blob = blobMap.get(`media:${stored.id}`);
      const objectUrl = blob ? URL.createObjectURL(blob) : undefined;
      return {
        id: stored.id,
        name: stored.name,
        kind: stored.kind,
        mimeType: stored.mimeType,
        duration: stored.duration,
        sourceDuration: stored.sourceDuration,
        fadeIn: stored.fadeIn,
        transition: stored.transition,
        width: stored.width,
        height: stored.height,
        blob,
        objectUrl,
        thumbnailUrl: stored.kind === 'image' ? objectUrl : undefined,
      };
    });

    let audioClip: AudioClip | null = null;
    if (record.project.audioClip) {
      const storedAudio = record.project.audioClip;
      const blob = blobMap.get(`audio:${storedAudio.id}`);
      const objectUrl = blob ? URL.createObjectURL(blob) : undefined;
      audioClip = {
        id: storedAudio.id,
        name: storedAudio.name,
        mimeType: storedAudio.mimeType,
        duration: storedAudio.duration,
        peaks: storedAudio.peaks || [],
        blob,
        objectUrl,
      };
    }

    return {
      ...record.project,
      mediaClips,
      audioClip,
    };
  } finally {
    db.close();
  }
}

export async function clearProjectInIndexedDb(): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_PROJECTS, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_PROJECTS).clear();
    tx.objectStore(STORE_BLOBS).clear();
    await waitTransaction(tx);
  } finally {
    db.close();
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
