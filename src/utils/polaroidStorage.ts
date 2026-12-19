import {
  FALLBACK_STORAGE_KEY,
  IDB_KEY,
  IDB_NAME,
  IDB_STORE,
  LEGACY_STORAGE_KEY,
  MAX_CAPTION_LENGTH,
  MAX_IMAGE_DIM,
  MAX_POLAROIDS,
  MILESTONE_PRESETS,
} from '../constants/milestones';
import type { MilestoneTheme, PersistedPolaroidRecord, PolaroidItem } from '../types/xmas';
import { createMilestoneArtworkDataUrl } from './milestoneArtwork';

function openPolaroidDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
  });
}

function hydrateRecords(records: PersistedPolaroidRecord[]): PolaroidItem[] {
  const presetMap = new Map(MILESTONE_PRESETS.map((p, i) => [p.id, { p, i }]));
  return records.slice(0, MAX_POLAROIDS).map((rec, idx) => {
    const found = presetMap.get(rec.id);
    const dateLabel = rec.dateLabel || found?.p.dateLabel || 'HKGAI';
    const caption =
      typeof rec.caption === 'string' && rec.caption.trim()
        ? rec.caption.slice(0, MAX_CAPTION_LENGTH)
        : found?.p.defaultCaption || '里程碑時刻';
    const theme: MilestoneTheme = rec.theme || found?.p.theme || 'community';
    const hasCustomImg =
      rec.isCustom &&
      typeof rec.imageDataUrl === 'string' &&
      rec.imageDataUrl.startsWith('data:image/');

    return {
      id: rec.id,
      dateLabel,
      caption,
      sourceFilename: rec.sourceFilename || found?.p.sourceFilename,
      theme,
      isCustom: hasCustomImg,
      imageDataUrl: hasCustomImg
        ? (rec.imageDataUrl as string)
        : createMilestoneArtworkDataUrl((found?.i ?? idx) + 1, dateLabel, caption, theme, idx + 1),
    };
  });
}

export async function loadPolaroidsAsync(): Promise<PolaroidItem[] | null> {
  try {
    const db = await openPolaroidDB();
    const records = await new Promise<PersistedPolaroidRecord[] | undefined>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve(req.result as PersistedPolaroidRecord[] | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (Array.isArray(records) && records.length > 0) return hydrateRecords(records);
  } catch {
    // Fallback to localStorage
  }

  try {
    const raw = localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedPolaroidRecord[];
    if (Array.isArray(parsed) && parsed.length > 0) return hydrateRecords(parsed);
  } catch {
    // Ignore storage errors
  }
  return null;
}

export async function savePolaroidsAsync(
  items: PolaroidItem[]
): Promise<{ ok: boolean; error?: string }> {
  const payload: PersistedPolaroidRecord[] = items.slice(0, MAX_POLAROIDS).map((item) => ({
    id: item.id,
    dateLabel: item.dateLabel,
    caption: item.caption.slice(0, MAX_CAPTION_LENGTH),
    sourceFilename: item.sourceFilename,
    theme: item.theme,
    isCustom: item.isCustom,
    imageDataUrl: item.isCustom ? item.imageDataUrl : undefined,
  }));

  try {
    const db = await openPolaroidDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const req = tx.objectStore(IDB_STORE).put(payload, IDB_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
    return { ok: true };
  } catch {
    try {
      localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(payload));
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: '瀏覽器本地儲存空間不足（請關閉無痕限制或減少相片尺寸）。',
      };
    }
  }
}

export async function clearPolaroidsStorage(): Promise<void> {
  try {
    const db = await openPolaroidDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore
  }
  try {
    localStorage.removeItem(FALLBACK_STORAGE_KEY);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function compressBlobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('圖片格式無法解析'));
    };
    img.onload = () => {
      const minSide = Math.min(img.width, img.height);
      const sx = (img.width - minSide) / 2;
      const sy = (img.height - minSide) / 2;
      const targetSize = Math.min(minSide, MAX_IMAGE_DIM);
      const canvas = document.createElement('canvas');
      canvas.width = targetSize;
      canvas.height = targetSize;
      const ctx = canvas.getContext('2d');
      URL.revokeObjectURL(url);
      if (!ctx) {
        reject(new Error('無法建立畫布'));
        return;
      }
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);
      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.src = url;
  });
}

export function compressImageFile(file: File): Promise<string> {
  return compressBlobToDataUrl(file);
}