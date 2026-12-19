import { useCallback, useEffect, useState } from 'react';
import { MAX_CAPTION_LENGTH, MAX_POLAROIDS, MILESTONE_PRESETS } from '../constants/milestones';
import type { DriveFileEntry, PolaroidItem } from '../types/xmas';
import { buildDefaultPolaroids, createMilestoneArtworkDataUrl } from '../utils/milestoneArtwork';
import {
  clearPolaroidsStorage,
  compressBlobToDataUrl,
  compressImageFile,
  loadPolaroidsAsync,
  savePolaroidsAsync,
} from '../utils/polaroidStorage';
import {
  extractCaptionFromFilename,
  extractDateLabelFromFilename,
  extractFolderId,
  normalizeFilename,
} from '../utils/treeMath';

export function usePolaroids(
  focusedId: string | null,
  setFocusedId: (id: string | null) => void
) {
  const [polaroids, setPolaroids] = useState<PolaroidItem[]>(() => buildDefaultPolaroids());
  const [editorNotice, setEditorNotice] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void loadPolaroidsAsync().then((saved) => {
      if (!alive) return;
      if (saved && saved.length > 0) setPolaroids(saved);
    });
    return () => {
      alive = false;
    };
  }, []);

  const persistUpdate = useCallback((nextItems: PolaroidItem[], customNotice?: string | null) => {
    const capped = nextItems.slice(0, MAX_POLAROIDS);
    setPolaroids(capped);
    void savePolaroidsAsync(capped).then((result) => {
      if (!result.ok) setEditorNotice(result.error || '儲存失敗');
      else if (customNotice !== undefined) setEditorNotice(customNotice);
    });
  }, []);

  const handleUpdateCaption = useCallback(
    (id: string, caption: string) => {
      const next = polaroids.map((item) =>
        item.id === id ? { ...item, caption: caption.slice(0, MAX_CAPTION_LENGTH) } : item
      );
      persistUpdate(next);
    },
    [persistUpdate, polaroids]
  );

  const handleReplaceImage = useCallback(
    async (id: string, file: File) => {
      try {
        setEditorNotice('正在最佳化圖片...');
        const compressed = await compressImageFile(file);
        const next = polaroids.map((item) =>
          item.id === id ? { ...item, imageDataUrl: compressed, isCustom: true } : item
        );
        persistUpdate(next, '圖片已替換並保存。');
      } catch {
        setEditorNotice('圖片處理失敗，請選擇有效的 JPG / PNG / WebP 圖片。');
      }
    },
    [persistUpdate, polaroids]
  );

  const handleBatchImportFiles = useCallback(
    async (files: File[]) => {
      const imageFiles = files
        .filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif)$/i.test(f.name))
        .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant', { numeric: true }));

      if (imageFiles.length === 0) {
        setEditorNotice('所選檔案中未發現支援的圖片格式。');
        return;
      }

      setSyncBusy(true);
      setEditorNotice(`正在壓縮並匯入 ${Math.min(imageFiles.length, MAX_POLAROIDS)} 張圖片...`);

      try {
        const next = [...polaroids];
        const byNormName = new Map<string, number>();
        next.forEach((item, idx) => {
          if (item.sourceFilename) byNormName.set(normalizeFilename(item.sourceFilename), idx);
        });

        const usedSlots = new Set<number>();
        let matchedCount = 0;
        let appendedCount = 0;

        for (const file of imageFiles) {
          if (matchedCount + appendedCount >= MAX_POLAROIDS) break;
          let dataUrl: string;
          try {
            dataUrl = await compressImageFile(file);
          } catch {
            continue;
          }

          const norm = normalizeFilename(file.name);
          let slotIdx = byNormName.get(norm);
          if (slotIdx === undefined) {
            const datePrefix = file.name.match(/^(\d{6,8})/)?.[1];
            if (datePrefix) {
              const candidate = next.findIndex(
                (item, i) => !usedSlots.has(i) && item.sourceFilename?.startsWith(datePrefix)
              );
              if (candidate >= 0) slotIdx = candidate;
            }
          }

          if (slotIdx !== undefined && !usedSlots.has(slotIdx)) {
            usedSlots.add(slotIdx);
            next[slotIdx] = { ...next[slotIdx], imageDataUrl: dataUrl, isCustom: true };
            matchedCount += 1;
          } else {
            const emptyDefaultIdx = next.findIndex((item, i) => !usedSlots.has(i) && !item.isCustom);
            if (emptyDefaultIdx >= 0) {
              usedSlots.add(emptyDefaultIdx);
              next[emptyDefaultIdx] = {
                ...next[emptyDefaultIdx],
                dateLabel: extractDateLabelFromFilename(file.name),
                caption: extractCaptionFromFilename(file.name),
                sourceFilename: file.name,
                imageDataUrl: dataUrl,
                isCustom: true,
              };
              appendedCount += 1;
            } else if (next.length < MAX_POLAROIDS) {
              next.push({
                id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                dateLabel: extractDateLabelFromFilename(file.name),
                caption: extractCaptionFromFilename(file.name),
                sourceFilename: file.name,
                theme: 'community',
                imageDataUrl: dataUrl,
                isCustom: true,
              });
              usedSlots.add(next.length - 1);
              appendedCount += 1;
            }
          }
        }

        persistUpdate(next, `匯入完成！自動配對 ${matchedCount} 張里程碑，新增／填充 ${appendedCount} 張。`);
      } finally {
        setSyncBusy(false);
      }
    },
    [persistUpdate, polaroids]
  );

  const handleSyncGoogleDrive = useCallback(
    async (folderInput: string, rawApiKey: string) => {
      const folderId = extractFolderId(folderInput);
      const apiKey = rawApiKey.trim();
      if (!folderId || !apiKey) {
        setEditorNotice('請填入有效的資料夾 ID／連結與 Google Drive API Key。');
        return;
      }

      setSyncBusy(true);
      setEditorNotice('正在讀取 Google Drive 資料夾清單...');

      try {
        const q = encodeURIComponent(
          `'${folderId}' in parents and mimeType contains 'image/' and trashed = false`
        );
        const listUrl = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType,thumbnailLink)&pageSize=100&key=${encodeURIComponent(apiKey)}`;
        const res = await fetch(listUrl);
        if (!res.ok) {
          throw new Error(
            res.status === 403
              ? 'API Key 權限不足或資料夾未設為公開檢視（HTTP 403）。'
              : `讀取資料夾失敗（HTTP ${res.status}）。`
          );
        }

        const data = (await res.json()) as { files?: DriveFileEntry[] };
        const files = (data.files ?? [])
          .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant', { numeric: true }))
          .slice(0, MAX_POLAROIDS);

        if (files.length === 0) {
          setEditorNotice('此資料夾內未找到可讀取的圖片檔案。');
          return;
        }

        const presetByNorm = new Map(
          MILESTONE_PRESETS.map((p) => [normalizeFilename(p.sourceFilename), p])
        );
        const results: PolaroidItem[] = [];
        let downloaded = 0;

        for (let i = 0; i < files.length; i += 4) {
          const batch = files.slice(i, i + 4);
          setEditorNotice(`正在下載並最佳化 Drive 圖片（${i + 1} / ${files.length}）...`);
          const batchItems = await Promise.all(
            batch.map(async (entry, offset): Promise<PolaroidItem | null> => {
              const orderIdx = i + offset;
              const mediaUrl = `https://www.googleapis.com/drive/v3/files/${entry.id}?alt=media&key=${encodeURIComponent(apiKey)}`;
              const preset = presetByNorm.get(normalizeFilename(entry.name));
              try {
                const imgRes = await fetch(mediaUrl);
                if (!imgRes.ok) throw new Error('download failed');
                const blob = await imgRes.blob();
                const dataUrl = await compressBlobToDataUrl(blob);
                downloaded += 1;
                return {
                  id: preset?.id ?? `drv_${entry.id.slice(0, 10)}`,
                  dateLabel: preset?.dateLabel ?? extractDateLabelFromFilename(entry.name),
                  caption: preset?.defaultCaption ?? extractCaptionFromFilename(entry.name),
                  sourceFilename: entry.name,
                  theme: preset?.theme ?? 'community',
                  imageDataUrl: dataUrl,
                  isCustom: true,
                };
              } catch {
                return {
                  id: preset?.id ?? `drv_${entry.id.slice(0, 10)}`,
                  dateLabel: preset?.dateLabel ?? extractDateLabelFromFilename(entry.name),
                  caption: preset?.defaultCaption ?? extractCaptionFromFilename(entry.name),
                  sourceFilename: entry.name,
                  theme: preset?.theme ?? 'community',
                  imageDataUrl: createMilestoneArtworkDataUrl(
                    orderIdx + 1,
                    preset?.dateLabel ?? extractDateLabelFromFilename(entry.name),
                    preset?.defaultCaption ?? extractCaptionFromFilename(entry.name),
                    preset?.theme ?? 'community',
                    orderIdx + 1
                  ),
                  isCustom: false,
                };
              }
            })
          );
          batchItems.forEach((it) => {
            if (it) results.push(it);
          });
        }

        if (focusedId && !results.some((r) => r.id === focusedId)) setFocusedId(null);
        persistUpdate(results, `同步完成！已載入 ${downloaded} / ${files.length} 張真實 Google Drive 相片並儲存於本地。`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Google Drive 同步失敗。';
        setEditorNotice(`${msg} 若不便申請 API Key，也可直接點擊「匯入整個資料夾」離線匯入。`);
      } finally {
        setSyncBusy(false);
      }
    },
    [focusedId, persistUpdate, setFocusedId]
  );

  const handleAddEmptyPolaroid = useCallback(() => {
    if (polaroids.length >= MAX_POLAROIDS) return;
    const nextIdx = polaroids.length + 1;
    const newId = `c_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const newItem: PolaroidItem = {
      id: newId,
      dateLabel: 'HKGAI',
      caption: `新增里程碑 ${String(nextIdx).padStart(2, '0')}`,
      theme: 'community',
      isCustom: false,
      imageDataUrl: createMilestoneArtworkDataUrl(
        nextIdx + 100,
        'HKGAI',
        `新增里程碑 ${String(nextIdx).padStart(2, '0')}`,
        'community',
        nextIdx
      ),
    };
    persistUpdate([...polaroids, newItem], `已新增第 ${nextIdx} 張拍立得，請點擊「替換」上傳圖片。`);
  }, [persistUpdate, polaroids]);

  const handleRemovePolaroid = useCallback(
    (id: string) => {
      if (focusedId === id) setFocusedId(null);
      persistUpdate(polaroids.filter((item) => item.id !== id), '已移除該張拍立得照片。');
    },
    [focusedId, persistUpdate, polaroids, setFocusedId]
  );

  const handleRestoreOne = useCallback(
    (id: string) => {
      const idx = MILESTONE_PRESETS.findIndex((p) => p.id === id);
      if (idx < 0) return;
      const preset = MILESTONE_PRESETS[idx];
      const next = polaroids.map((item) =>
        item.id === id
          ? {
              id: preset.id,
              dateLabel: preset.dateLabel,
              caption: preset.defaultCaption,
              sourceFilename: preset.sourceFilename,
              theme: preset.theme,
              isCustom: false,
              imageDataUrl: createMilestoneArtworkDataUrl(
                idx + 1,
                preset.dateLabel,
                preset.defaultCaption,
                preset.theme,
                idx + 1
              ),
            }
          : item
      );
      persistUpdate(next, '已恢復該張預設紀念卡。');
    },
    [persistUpdate, polaroids]
  );

  const handleRestoreAll = useCallback(() => {
    const defaults = buildDefaultPolaroids();
    setFocusedId(null);
    void clearPolaroidsStorage();
    setPolaroids(defaults);
    setEditorNotice('已恢復全部預設紀念拍立得。');
  }, [setFocusedId]);

  return {
    polaroids,
    editorNotice,
    syncBusy,
    setEditorNotice,
    handleUpdateCaption,
    handleReplaceImage,
    handleBatchImportFiles,
    handleSyncGoogleDrive,
    handleAddEmptyPolaroid,
    handleRemovePolaroid,
    handleRestoreOne,
    handleRestoreAll,
  };
}