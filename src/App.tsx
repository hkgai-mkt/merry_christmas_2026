import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GESTURE_LABELS, MAX_POLAROIDS } from './constants/milestones';
import type { GestureCommand, GestureUiState, TreeMode } from './types/xmas';
import { useBackgroundMusic } from './hooks/useBackgroundMusic';
import { usePolaroids } from './hooks/usePolaroids';
import { SceneErrorBoundary } from './components/SceneErrorBoundary';
import { ChristmasTreeCanvas } from './components/ChristmasTreeCanvas';
import { CameraPane } from './components/CameraPane';
import { PhotoEditorModal } from './components/PhotoEditorModal';

export default function App() {
  const mainRef = useRef<HTMLElement | null>(null);
  const handOrbitRef = useRef({ dTheta: 0, dPhi: 0 });

  const [mode, setMode] = useState<TreeMode>('assembled');
  const [showPolaroids, setShowPolaroids] = useState(true);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [resetTrigger, setResetTrigger] = useState(0);
  const [gestureCommand, setGestureCommand] = useState<GestureCommand | null>(null);
  const [gestureUi, setGestureUi] = useState<GestureUiState>({
    status: 'idle',
    gesture: 'none',
    handDetected: false,
  });

  const { musicPlaying, autoplayBlocked, tryUnlockOnGesture, handleToggleMusic } =
    useBackgroundMusic(mainRef);

  const {
    polaroids,
    editorNotice,
    syncBusy,
    handleUpdateCaption,
    handleReplaceImage,
    handleBatchImportFiles,
    handleSyncGoogleDrive,
    handleAddEmptyPolaroid,
    handleRemovePolaroid,
    handleRestoreOne,
    handleRestoreAll,
  } = usePolaroids(focusedId, setFocusedId);

  const focusedIndex = useMemo(
    () => (focusedId ? polaroids.findIndex((p) => p.id === focusedId) : -1),
    [focusedId, polaroids]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editorOpen) setEditorOpen(false);
        else if (focusedId) setFocusedId(null);
      } else if (!editorOpen && focusedId && polaroids.length > 1) {
        if (e.key === 'ArrowRight') {
          setGestureCommand((prev) => ({ seq: (prev?.seq ?? 0) + 1, type: 'next_polaroid' }));
        } else if (e.key === 'ArrowLeft') {
          setGestureCommand((prev) => ({ seq: (prev?.seq ?? 0) + 1, type: 'prev_polaroid' }));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editorOpen, focusedId, polaroids.length]);

  const handleToggleMode = () => {
    if (focusedId) setFocusedId(null);
    setMode((prev) => (prev === 'assembled' ? 'scattered' : 'assembled'));
  };

  const handleTogglePolaroids = () => {
    setShowPolaroids((prev) => {
      if (prev && focusedId) setFocusedId(null);
      return !prev;
    });
  };

  const handleGestureAction = useCallback(
    (gesture: 'fist' | 'open_palm' | 'pinch' | 'victory') => {
      tryUnlockOnGesture();
      if (gesture === 'fist') {
        setFocusedId(null);
        setMode('assembled');
      } else if (gesture === 'open_palm') {
        setMode('scattered');
      } else if (gesture === 'pinch') {
        setGestureCommand((prev) => ({ seq: (prev?.seq ?? 0) + 1, type: 'focus_front' }));
      } else if (gesture === 'victory') {
        setGestureCommand((prev) => ({ seq: (prev?.seq ?? 0) + 1, type: 'next_polaroid' }));
      }
    },
    [tryUnlockOnGesture]
  );

  const handleHandOrbit = useCallback((dTheta: number, dPhi: number) => {
    handOrbitRef.current.dTheta = THREE.MathUtils.clamp(handOrbitRef.current.dTheta + dTheta, -0.8, 0.8);
    handOrbitRef.current.dPhi = THREE.MathUtils.clamp(handOrbitRef.current.dPhi + dPhi, -0.5, 0.5);
  }, []);

  return (
    <div className="flex h-screen w-screen flex-row overflow-hidden bg-[#03110c] text-[#f4e4bd] select-none">
      <main
        ref={mainRef}
        className="relative h-full w-full overflow-hidden bg-[radial-gradient(circle_at_50%_40%,#07251a_0%,#03110c_65%,#010705_100%)]"
      >
        <SceneErrorBoundary>
          <ChristmasTreeCanvas
            mode={mode}
            polaroids={polaroids}
            showPolaroids={showPolaroids}
            focusedId={focusedId}
            onSelectPolaroid={setFocusedId}
            resetTrigger={resetTrigger}
            handOrbitRef={handOrbitRef}
            gestureCommand={gestureCommand}
          />
        </SceneErrorBoundary>

        <CameraPane
          onGestureStateChange={setGestureUi}
          onGestureAction={handleGestureAction}
          onHandOrbit={handleHandOrbit}
        />

        <div className="pointer-events-none absolute inset-2.5 rounded-sm border border-[#d4af37]/30 sm:inset-3.5">
          <div className="absolute inset-1 rounded-[2px] border border-[#d4af37]/15" />
          <span className="absolute -left-px -top-px h-4 w-4 border-l-2 border-t-2 border-[#e5c15d]/80" />
          <span className="absolute -right-px -top-px h-4 w-4 border-r-2 border-t-2 border-[#e5c15d]/80" />
          <span className="absolute -bottom-px -left-px h-4 w-4 border-b-2 border-l-2 border-[#e5c15d]/80" />
          <span className="absolute -bottom-px -right-px h-4 w-4 border-b-2 border-r-2 border-[#e5c15d]/80" />
        </div>

        <header className="pointer-events-none absolute left-6 top-6 z-10 sm:left-8 sm:top-7">
          <h1
            className="font-serif text-lg font-semibold tracking-[0.22em] text-[#f6e3ae] sm:text-2xl lg:text-3xl"
            style={{ textShadow: '0 2px 18px rgba(242, 193, 78, 0.35)' }}
          >
            MERRY CHRISTMAS
          </h1>
          <div className="mt-1.5 flex items-center gap-2.5">
            <span className="inline-block h-px w-6 bg-[#d4af37]/70" />
            <p className="text-[11px] tracking-[0.18em] text-[#dfd1ad] sm:text-xs">
              HKGAI 祝大家聖誕快樂
            </p>
          </div>
        </header>

        <section className="pointer-events-none absolute right-6 bottom-6 z-10 hidden min-w-[176px] flex-col gap-1.5 rounded-xl border border-[#d4af37]/30 bg-[#04140e]/68 px-3.5 py-2.5 text-[11px] tracking-wide text-[#e8dbc0] backdrop-blur-md sm:flex sm:right-8 sm:bottom-7">
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#afa386]">狀態</span>
            <span className="font-medium text-[#f5df9c]">{mode === 'assembled' ? '聚合' : '散落'}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#afa386]">拍立得</span>
            <span>{showPolaroids ? `已顯示 ${polaroids.length} / ${MAX_POLAROIDS}` : '已隱藏'}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#afa386]">手勢</span>
            <span className={gestureUi.status === 'ready' && gestureUi.handDetected ? 'text-[#f5df9c]' : ''}>
              {gestureUi.status === 'idle'
                ? '未開啟'
                : gestureUi.status === 'loading'
                ? '載入中'
                : gestureUi.status === 'error'
                ? '暫不可用'
                : gestureUi.handDetected
                ? GESTURE_LABELS[gestureUi.gesture]
                : '待偵測'}
            </span>
          </div>
          {gestureUi.status === 'ready' && (
            <div className="mt-0.5 border-t border-[#d4af37]/20 pt-1 text-[10px] leading-relaxed text-[#b9ab8a]">
              ✊ 聚合 · 🖐 散落/轉動 · 👌 放大 · ✌️ 下一張
            </div>
          )}
          {focusedIndex >= 0 && (
            <div className="flex items-center justify-between gap-4 border-t border-[#d4af37]/20 pt-1">
              <span className="text-[#afa386]">放大中</span>
              <span className="text-[#f5df9c]">
                {focusedIndex + 1} / {polaroids.length}
              </span>
            </div>
          )}
        </section>

        <div className="pointer-events-none absolute right-6 top-6 z-10 flex items-center gap-2 rounded-xl border border-[#d4af37]/30 bg-[#04140e]/68 px-3.5 py-2 backdrop-blur-md sm:right-8 sm:top-7">
          <img
            src={`${import.meta.env.BASE_URL}logo.png`}
            alt="HKGAI Logo"
            className="h-7 w-auto object-contain sm:h-8"
          />
        </div>

        {focusedIndex >= 0 && (
          <div className="absolute bottom-[74px] left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-[#d4af37]/38 bg-[#04140e]/82 px-2.5 py-1 text-[11px] tracking-wider text-[#f0dfaf] backdrop-blur-md">
            <button
              type="button"
              onClick={() => setGestureCommand((prev) => ({ seq: (prev?.seq ?? 0) + 1, type: 'prev_polaroid' }))}
              className="rounded-full px-2 py-0.5 transition hover:bg-[#d4af37]/20"
              aria-label="上一張"
            >
              ‹
            </button>
            <span className="pointer-events-none px-1">
              {focusedIndex + 1} / {polaroids.length} · 點擊空白處或 Esc 收回
            </span>
            <button
              type="button"
              onClick={() => setGestureCommand((prev) => ({ seq: (prev?.seq ?? 0) + 1, type: 'next_polaroid' }))}
              className="rounded-full px-2 py-0.5 transition hover:bg-[#d4af37]/20"
              aria-label="下一張"
            >
              ›
            </button>
          </div>
        )}

        <nav className="absolute bottom-5 left-1/2 z-20 flex max-w-[92%] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-full border border-[#d4af37]/40 bg-[#04140e]/78 p-1.5 shadow-[0_10px_30px_rgba(0,0,0,0.45)] backdrop-blur-md sm:bottom-6 sm:gap-2 sm:px-2.5">
          <button
            type="button"
            onClick={handleToggleMode}
            className={`rounded-full px-3.5 py-2 text-[11px] font-medium tracking-wider transition sm:px-4 sm:text-xs ${
              mode === 'scattered'
                ? 'bg-[#d4af37] text-[#051a12] shadow-[0_0_16px_rgba(212,175,55,0.4)]'
                : 'text-[#f4e4bd] hover:bg-[#d4af37]/18'
            }`}
          >
            {mode === 'assembled' ? '散落' : '聚合'}
          </button>

          <span className="hidden h-4 w-px bg-[#d4af37]/25 sm:inline-block" />

          <button
            type="button"
            onClick={handleTogglePolaroids}
            className="rounded-full px-3.5 py-2 text-[11px] font-medium tracking-wider text-[#f4e4bd] transition hover:bg-[#d4af37]/18 sm:px-4 sm:text-xs"
          >
            {showPolaroids ? '隱藏照片' : '顯示照片'}
          </button>

          <span className="hidden h-4 w-px bg-[#d4af37]/25 sm:inline-block" />

          <button
            type="button"
            onClick={() => {
              setFocusedId(null);
              setResetTrigger((prev) => prev + 1);
            }}
            className="rounded-full px-3.5 py-2 text-[11px] font-medium tracking-wider text-[#e6d5a9] transition hover:bg-[#d4af37]/18 sm:px-4 sm:text-xs"
          >
            重置視角
          </button>

          <span className="hidden h-4 w-px bg-[#d4af37]/25 sm:inline-block" />

          <button
            type="button"
            onClick={() => void handleToggleMusic()}
            className={`rounded-full px-3.5 py-2 text-[11px] font-medium tracking-wider transition sm:px-4 sm:text-xs ${
              musicPlaying
                ? 'bg-[#d4af37] text-[#051a12] shadow-[0_0_16px_rgba(212,175,55,0.4)]'
                : autoplayBlocked
                ? 'border border-[#f2d079] bg-[#0d3828]/90 text-[#f6e3ae]'
                : 'text-[#f4e4bd] hover:bg-[#d4af37]/18'
            }`}
          >
            {musicPlaying ? '暫停音樂' : autoplayBlocked ? '點此播放音樂' : '背景音樂'}
          </button>
        </nav>
      </main>

      <PhotoEditorModal
        open={editorOpen}
        items={polaroids}
        notice={editorNotice}
        syncBusy={syncBusy}
        onClose={() => setEditorOpen(false)}
        onUpdateCaption={handleUpdateCaption}
        onReplaceImage={(id, file) => void handleReplaceImage(id, file)}
        onBatchImportFiles={(files) => void handleBatchImportFiles(files)}
        onSyncGoogleDrive={(folder, key) => void handleSyncGoogleDrive(folder, key)}
        onAddEmptyPolaroid={handleAddEmptyPolaroid}
        onRemovePolaroid={handleRemovePolaroid}
        onRestoreOne={handleRestoreOne}
        onRestoreAll={handleRestoreAll}
      />
    </div>
  );
}