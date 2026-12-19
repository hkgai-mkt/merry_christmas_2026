import React, { useMemo, useState } from 'react';
import {
  DEFAULT_DRIVE_FOLDER_ID,
  DEFAULT_DRIVE_FOLDER_URL,
  MAX_CAPTION_LENGTH,
  MAX_POLAROIDS,
  MILESTONE_PRESETS,
} from '../constants/milestones';
import type { PolaroidItem } from '../types/xmas';

interface PhotoEditorModalProps {
  open: boolean;
  items: PolaroidItem[];
  notice: string | null;
  syncBusy: boolean;
  onClose: () => void;
  onUpdateCaption: (id: string, caption: string) => void;
  onReplaceImage: (id: string, file: File) => void;
  onBatchImportFiles: (files: File[]) => void;
  onSyncGoogleDrive: (folderInput: string, apiKey: string) => void;
  onAddEmptyPolaroid: () => void;
  onRemovePolaroid: (id: string) => void;
  onRestoreOne: (id: string) => void;
  onRestoreAll: () => void;
}

export const PhotoEditorModal: React.FC<PhotoEditorModalProps> = ({
  open,
  items,
  notice,
  syncBusy,
  onClose,
  onUpdateCaption,
  onReplaceImage,
  onBatchImportFiles,
  onSyncGoogleDrive,
  onAddEmptyPolaroid,
  onRemovePolaroid,
  onRestoreOne,
  onRestoreAll,
}) => {
  const [drivePanelOpen, setDrivePanelOpen] = useState(false);
  const [folderInput, setFolderInput] = useState(DEFAULT_DRIVE_FOLDER_ID);
  const [apiKey, setApiKey] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'custom' | 'default'>('all');
  const [searchText, setSearchText] = useState('');

  const filteredItems = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return items
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        if (filterMode === 'custom' && !item.isCustom) return false;
        if (filterMode === 'default' && item.isCustom) return false;
        if (!q) return true;
        return (
          item.caption.toLowerCase().includes(q) ||
          item.dateLabel.toLowerCase().includes(q) ||
          (item.sourceFilename?.toLowerCase().includes(q) ?? false)
        );
      });
  }, [filterMode, items, searchText]);

  const customCount = useMemo(() => items.filter((i) => i.isCustom).length, [items]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#010a06]/82 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#d4af37]/45 bg-[#061e15]/96 shadow-[0_24px_80px_rgba(0,0,0,0.78)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d4af37]/25 px-5 py-3.5">
          <div>
            <h2 className="font-serif text-base font-semibold tracking-[0.14em] text-[#f5e3b3]">
              拍立得照片編輯 · 「2. 里程碑」
            </h2>
            <p className="mt-0.5 text-[11px] text-[#b9ab8a]">
              已載入 {items.length} / {MAX_POLAROIDS} 張（實圖 {customCount} 張）· IndexedDB 自動保存，重整後保留
            </p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={DEFAULT_DRIVE_FOLDER_URL}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-[#d4af37]/35 px-3 py-1.5 text-[11px] tracking-wider text-[#e8d29c] transition hover:bg-[#d4af37]/15"
            >
              開啟 Drive 資料夾 ↗
            </a>
            <button
              type="button"
              onClick={onRestoreAll}
              disabled={syncBusy}
              className="rounded-full border border-[#d4af37]/40 px-3 py-1.5 text-[11px] tracking-wider text-[#e8d29c] transition hover:bg-[#d4af37]/15 disabled:opacity-50"
            >
              全部恢復預設
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[#d4af37]/40 text-[#f4e4bd] transition hover:bg-[#d4af37]/20"
              aria-label="關閉編輯器"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#d4af37]/20 bg-[#04150f]/90 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="cursor-pointer rounded-full border border-[#d4af37]/60 bg-[#0b3324] px-3.5 py-1.5 text-[11px] font-medium tracking-wider text-[#f7e5b6] transition hover:bg-[#124b36]">
              批量匯入圖片（自動配對檔名）
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={syncBusy}
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  if (files.length > 0) onBatchImportFiles(files);
                  e.target.value = '';
                }}
              />
            </label>

            <label className="cursor-pointer rounded-full border border-[#d4af37]/45 bg-[#072318] px-3.5 py-1.5 text-[11px] tracking-wider text-[#ead7a5] transition hover:bg-[#0e3929]">
              匯入整個資料夾
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={syncBusy}
                className="hidden"
                {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/'));
                  if (files.length > 0) onBatchImportFiles(files);
                  e.target.value = '';
                }}
              />
            </label>

            <button
              type="button"
              onClick={() => setDrivePanelOpen((v) => !v)}
              className={`rounded-full border px-3.5 py-1.5 text-[11px] tracking-wider transition ${
                drivePanelOpen
                  ? 'border-[#f0cf78] bg-[#d4af37]/20 text-[#fff0c4]'
                  : 'border-[#d4af37]/40 text-[#e8d29c] hover:bg-[#d4af37]/15'
              }`}
            >
              Drive API 同步
            </button>

            <button
              type="button"
              disabled={items.length >= MAX_POLAROIDS || syncBusy}
              onClick={onAddEmptyPolaroid}
              className="rounded-full border border-[#d4af37]/40 px-3.5 py-1.5 text-[11px] tracking-wider text-[#e8d29c] transition hover:bg-[#d4af37]/15 disabled:opacity-45"
            >
              + 新增照片 ({items.length}/{MAX_POLAROIDS})
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-full border border-[#d4af37]/25 bg-[#03100b] p-0.5 text-[10px]">
              {(
                [
                  ['all', '全部'],
                  ['custom', '實圖'],
                  ['default', '預設卡'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilterMode(key)}
                  className={`rounded-full px-2.5 py-1 tracking-wider transition ${
                    filterMode === key ? 'bg-[#d4af37] font-medium text-[#051a12]' : 'text-[#bfb191] hover:text-[#f4e4bd]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              type="text"
              placeholder="搜尋年份或標題..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              className="w-36 rounded-full border border-[#d4af37]/30 bg-[#072117] px-3 py-1 text-[11px] text-[#f6ead0] placeholder:text-[#8f8670] outline-none focus:border-[#f0cf78] sm:w-44"
            />
          </div>
        </div>

        {drivePanelOpen && (
          <div className="border-b border-[#d4af37]/25 bg-[#072017] px-5 py-3 text-[11px] text-[#dfd1ad]">
            <p className="leading-relaxed text-[#cbbd9f]">
              若該 Google Drive 資料夾已設為「知道連結的任何人均可檢視」，請填入你的 Google Drive API v3 金鑰以直接下載最多 30 張原圖至瀏覽器本地：
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={folderInput}
                onChange={(e) => setFolderInput(e.target.value)}
                placeholder="資料夾 ID 或完整分享連結"
                className="min-w-[200px] flex-1 rounded-md border border-[#d4af37]/30 bg-[#04140e] px-3 py-1.5 text-xs text-[#f6ead0] outline-none focus:border-[#f0cf78]"
              />
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Google Drive API Key (AIza...)"
                className="min-w-[200px] flex-1 rounded-md border border-[#d4af37]/30 bg-[#04140e] px-3 py-1.5 text-xs text-[#f6ead0] outline-none focus:border-[#f0cf78]"
              />
              <button
                type="button"
                disabled={syncBusy || !folderInput.trim() || !apiKey.trim()}
                onClick={() => onSyncGoogleDrive(folderInput, apiKey)}
                className="rounded-full bg-[#d4af37] px-4 py-1.5 text-xs font-medium tracking-wider text-[#051a12] transition hover:bg-[#e8c65e] disabled:opacity-50"
              >
                {syncBusy ? '同步中...' : '開始同步'}
              </button>
            </div>
          </div>
        )}

        {notice && (
          <div className="border-b border-amber-400/25 bg-amber-950/45 px-5 py-2 text-xs text-amber-200">
            {notice}
          </div>
        )}

        <div className="grid flex-1 grid-cols-2 gap-3.5 overflow-y-auto p-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filteredItems.map(({ item, idx }) => {
            const isPreset = MILESTONE_PRESETS.some((p) => p.id === item.id);
            return (
              <div key={item.id} className="flex flex-col rounded-xl border border-[#d4af37]/25 bg-[#04140e]/85 p-2.5">
                <div className="relative aspect-square w-full overflow-hidden rounded-md border border-[#f5e8cc]/20 bg-[#11241c]">
                  <img src={item.imageDataUrl} alt={item.caption} loading="lazy" className="h-full w-full object-cover" />
                  <span className="absolute left-1.5 top-1.5 rounded-full bg-[#03110c]/82 px-2 py-0.5 text-[10px] tracking-wider text-[#f4e4bd]">
                    {String(idx + 1).padStart(2, '0')} · {item.isCustom ? '實圖' : '預設'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemovePolaroid(item.id)}
                    title="移除這張照片"
                    className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#03110c]/80 text-[10px] text-[#d9cbb0] transition hover:bg-red-900/90 hover:text-white"
                  >
                    ✕
                  </button>
                </div>

                <input
                  type="text"
                  value={item.caption}
                  maxLength={MAX_CAPTION_LENGTH}
                  onChange={(e) => onUpdateCaption(item.id, e.target.value)}
                  className="mt-2 w-full rounded border border-[#d4af37]/28 bg-[#072117] px-2 py-1 text-[11px] text-[#f6ead0] outline-none transition focus:border-[#f0cf78]"
                  title={item.sourceFilename || item.caption}
                />

                <div className="mt-2 flex items-center gap-1.5">
                  <label className="flex-1 cursor-pointer rounded-full border border-[#d4af37]/48 bg-[#0a2f21] px-2 py-1 text-center text-[10px] tracking-wider text-[#f5e3b3] transition hover:bg-[#10422f]">
                    替換
                    <input
                      type="file"
                      accept="image/*"
                      disabled={syncBusy}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onReplaceImage(item.id, file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {isPreset && (
                    <button
                      type="button"
                      onClick={() => onRestoreOne(item.id)}
                      className="rounded-full border border-[#d4af37]/28 px-2 py-1 text-[10px] text-[#cbbda0] transition hover:border-[#d4af37]/60 hover:text-[#f4e4bd]"
                    >
                      恢復
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {filteredItems.length === 0 && (
            <div className="col-span-full py-12 text-center text-xs tracking-wider text-[#a79b80]">
              目前篩選條件下沒有符合的照片。
            </div>
          )}
        </div>
      </div>
    </div>
  );
};