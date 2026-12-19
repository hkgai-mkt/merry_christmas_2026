import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GESTURE_LABELS,
  HAND_LANDMARKER_MODEL_URL,
  MEDIAPIPE_BUNDLE_URL,
  MEDIAPIPE_WASM_URL,
} from '../constants/milestones';
import type {
  CameraAspectMode,
  GestureUiState,
  HandGestureType,
  HandLandmark,
  MediaPipeHandLandmarker,
} from '../types/xmas';
import { classifyHandGesture, drawHandOverlay } from '../utils/handGesture';

const ASPECT_CYCLE: CameraAspectMode[] = ['cover', '16:9', '4:3', '1:1'];

const ASPECT_RATIOS: Record<Exclude<CameraAspectMode, 'cover'>, number> = {
  '16:9': 16 / 9,
  '4:3': 4 / 3,
  '1:1': 1,
};

const ASPECT_LABELS: Record<CameraAspectMode, string> = {
  cover: '鋪滿',
  '16:9': '16:9',
  '4:3': '4:3',
  '1:1': '1:1',
};

interface CameraPaneProps {
  onGestureStateChange: (state: GestureUiState) => void;
  onGestureAction: (gesture: 'fist' | 'open_palm' | 'pinch' | 'victory') => void;
  onHandOrbit: (dTheta: number, dPhi: number) => void;
}

export const CameraPane: React.FC<CameraPaneProps> = ({
  onGestureStateChange,
  onGestureAction,
  onHandOrbit,
}) => {
  const paneRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<MediaPipeHandLandmarker | null>(null);
  const detectRafRef = useRef<number>(0);
  const sessionIdRef = useRef<number>(0);

  const onGestureStateRef = useRef(onGestureStateChange);
  const onGestureActionRef = useRef(onGestureAction);
  const onHandOrbitRef = useRef(onHandOrbit);
  onGestureStateRef.current = onGestureStateChange;
  onGestureActionRef.current = onGestureAction;
  onHandOrbitRef.current = onHandOrbit;

  const [active, setActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [aspectMode, setAspectMode] = useState<CameraAspectMode>('cover');
  const [paneSize, setPaneSize] = useState({ width: 400, height: 600 });
  const [trackingState, setTrackingState] = useState<GestureUiState>({
    status: 'idle',
    gesture: 'none',
    handDetected: false,
  });

  useEffect(() => {
    const el = paneRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setPaneSize({ width: Math.max(rect.width, 1), height: Math.max(rect.height, 1) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const videoBoxStyle = useMemo<React.CSSProperties>(() => {
    if (aspectMode === 'cover') return { width: '100%', height: '100%' };
    const targetRatio = ASPECT_RATIOS[aspectMode];
    const maxW = Math.max(paneSize.width - 28, 120);
    const maxH = Math.max(paneSize.height - 28, 120);
    let w = maxW;
    let h = w / targetRatio;
    if (h > maxH) {
      h = maxH;
      w = h * targetRatio;
    }
    return { width: `${Math.round(w)}px`, height: `${Math.round(h)}px` };
  }, [aspectMode, paneSize.height, paneSize.width]);

  const updateTrackingState = useCallback((next: GestureUiState) => {
    setTrackingState(next);
    onGestureStateRef.current(next);
  }, []);

  const stopHandTracking = useCallback(() => {
    if (detectRafRef.current) {
      cancelAnimationFrame(detectRafRef.current);
      detectRafRef.current = 0;
    }
    if (landmarkerRef.current) {
      try {
        landmarkerRef.current.close();
      } catch {
        // Ignore
      }
      landmarkerRef.current = null;
    }
    const canvas = overlayCanvasRef.current;
    if (canvas) canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    updateTrackingState({ status: 'idle', gesture: 'none', handDetected: false });
  }, [updateTrackingState]);

  const stopStream = useCallback(() => {
    sessionIdRef.current += 1;
    stopHandTracking();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setActive(false);
  }, [stopHandTracking]);

  const startHandTracking = useCallback(
    async (sessionId: number) => {
      updateTrackingState({ status: 'loading', gesture: 'none', handDetected: false });
      try {
        // @ts-ignore - Dynamic ESM MediaPipe bundle
        const mp = await import(/* @vite-ignore */ /* webpackIgnore: true */ MEDIAPIPE_BUNDLE_URL);
        if (sessionIdRef.current !== sessionId) return;

        const { FilesetResolver, HandLandmarker } = mp;
        const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
        if (sessionIdRef.current !== sessionId) return;

        let landmarker: MediaPipeHandLandmarker;
        try {
          landmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: HAND_LANDMARKER_MODEL_URL, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numHands: 1,
            minHandDetectionConfidence: 0.6,
            minHandPresenceConfidence: 0.55,
            minTrackingConfidence: 0.5,
          });
        } catch {
          landmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: HAND_LANDMARKER_MODEL_URL, delegate: 'CPU' },
            runningMode: 'VIDEO',
            numHands: 1,
            minHandDetectionConfidence: 0.6,
            minHandPresenceConfidence: 0.55,
            minTrackingConfidence: 0.5,
          });
        }

        if (sessionIdRef.current !== sessionId) {
          landmarker.close();
          return;
        }

        landmarkerRef.current = landmarker;
        updateTrackingState({ status: 'ready', gesture: 'none', handDetected: false });

        let lastVideoTime = -1;
        let lastTimestampMs = 0;
        let lastUiSignature = 'ready|none|0';
        let candidateGesture: HandGestureType = 'none';
        let candidateFrames = 0;
        let stableGesture: HandGestureType = 'none';
        const lastActionTime: Record<string, number> = {};
        let pinchLatched = false;
        let victoryLatched = false;
        let prevPalmX: number | null = null;
        let prevPalmY: number | null = null;
        let prevPalmTime = 0;

        const detectLoop = () => {
          if (sessionIdRef.current !== sessionId) return;
          detectRafRef.current = requestAnimationFrame(detectLoop);

          const video = videoRef.current;
          const canvas = overlayCanvasRef.current;
          if (!video || !canvas || video.readyState < 2 || video.videoWidth === 0) return;
          if (video.currentTime === lastVideoTime) return;
          lastVideoTime = video.currentTime;

          const now = Math.max(performance.now(), lastTimestampMs + 1);
          lastTimestampMs = now;

          let result: { landmarks?: HandLandmark[][] } | null = null;
          try {
            result = landmarker.detectForVideo(video, now);
          } catch {
            return;
          }

          const hand = result?.landmarks?.[0] ?? null;
          if (!hand) {
            drawHandOverlay(canvas, video, null, 'none');
            candidateGesture = 'none';
            candidateFrames = 0;
            stableGesture = 'none';
            pinchLatched = false;
            victoryLatched = false;
            prevPalmX = null;
            prevPalmY = null;

            const sig = 'ready|none|0';
            if (sig !== lastUiSignature) {
              lastUiSignature = sig;
              updateTrackingState({ status: 'ready', gesture: 'none', handDetected: false });
            }
            return;
          }

          const rawGesture = classifyHandGesture(hand);
          if (rawGesture === candidateGesture) candidateFrames += 1;
          else {
            candidateGesture = rawGesture;
            candidateFrames = 1;
          }
          if (candidateFrames >= 4) stableGesture = candidateGesture;

          if (stableGesture !== 'pinch') pinchLatched = false;
          if (stableGesture !== 'victory') victoryLatched = false;

          if (stableGesture === 'fist' && now - (lastActionTime.fist ?? 0) > 600) {
            lastActionTime.fist = now;
            onGestureActionRef.current('fist');
          } else if (stableGesture === 'open_palm' && now - (lastActionTime.open_palm ?? 0) > 600) {
            lastActionTime.open_palm = now;
            onGestureActionRef.current('open_palm');
          } else if (stableGesture === 'pinch' && !pinchLatched && now - (lastActionTime.pinch ?? 0) > 950) {
            pinchLatched = true;
            lastActionTime.pinch = now;
            onGestureActionRef.current('pinch');
          } else if (stableGesture === 'victory' && !victoryLatched && now - (lastActionTime.victory ?? 0) > 950) {
            victoryLatched = true;
            lastActionTime.victory = now;
            onGestureActionRef.current('victory');
          }

          if (stableGesture === 'open_palm' || stableGesture === 'point') {
            const trackLm = stableGesture === 'point' ? hand[8] : hand[9];
            const mx = 1 - trackLm.x;
            const my = trackLm.y;
            if (prevPalmX !== null && prevPalmY !== null && now - prevPalmTime < 260) {
              const dx = mx - prevPalmX;
              const dy = my - prevPalmY;
              if (Math.hypot(dx, dy) > 0.0025 && Math.hypot(dx, dy) < 0.25) {
                onHandOrbitRef.current(dx * 5.2, dy * 3.1);
              }
            }
            prevPalmX = mx;
            prevPalmY = my;
            prevPalmTime = now;
          } else {
            prevPalmX = null;
            prevPalmY = null;
          }

          drawHandOverlay(canvas, video, hand, stableGesture);

          const sig = `ready|${stableGesture}|1`;
          if (sig !== lastUiSignature) {
            lastUiSignature = sig;
            updateTrackingState({ status: 'ready', gesture: stableGesture, handDetected: true });
          }
        };

        detectLoop();
      } catch (err) {
        console.warn('手勢模型載入失敗:', err);
        if (sessionIdRef.current === sessionId) {
          updateTrackingState({
            status: 'error',
            gesture: 'none',
            handDetected: false,
            message: '手勢模型暫不可用，攝像頭畫面仍可使用。',
          });
        }
      }
    },
    [updateTrackingState]
  );

  const startCamera = useCallback(async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('目前環境不支持攝像頭存取（請使用 HTTPS 或現代瀏覽器）。');
      return;
    }
    setLoading(true);
    const currentSession = ++sessionIdRef.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      if (sessionIdRef.current !== currentSession) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setActive(true);
      void startHandTracking(currentSession);
    } catch (err) {
      const e = err as DOMException;
      if (e?.name === 'NotAllowedError') {
        setErrorMsg('攝像頭權限已被拒絕，請在瀏覽器設定中允許存取後重試。');
      } else if (e?.name === 'NotFoundError') {
        setErrorMsg('未偵測到可用的攝像頭設備。');
      } else {
        setErrorMsg('無法開啓攝像頭，請確認環境支持 HTTPS 並檢查設備狀態。');
      }
    } finally {
      setLoading(false);
    }
  }, [startHandTracking]);

  useEffect(() => () => stopStream(), [stopStream]);

  const handleCycleAspect = () => {
    setAspectMode((prev) => ASPECT_CYCLE[(ASPECT_CYCLE.indexOf(prev) + 1) % ASPECT_CYCLE.length]);
  };

  return (
    <aside
      ref={paneRef}
      data-camera-pip
      className="absolute bottom-6 left-6 z-30 flex h-[150px] w-[200px] items-center justify-center overflow-hidden rounded-xl border border-[#d4af37]/45 bg-[radial-gradient(circle_at_50%_45%,#082319_0%,#03100b_70%,#010604_100%)] shadow-[0_12px_36px_rgba(0,0,0,0.65)] backdrop-blur-md sm:bottom-7 sm:left-8 sm:h-[180px] sm:w-[240px]"
    >
      <div
        style={videoBoxStyle}
        className={`relative overflow-hidden ${active ? 'block' : 'hidden'} ${
          aspectMode === 'cover' ? '' : 'rounded-md border border-[#d4af37]/40 shadow-[0_12px_36px_rgba(0,0,0,0.55)]'
        }`}
      >
        <video ref={videoRef} playsInline muted autoPlay className="h-full w-full -scale-x-100 object-cover" />
        <canvas ref={overlayCanvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />
      </div>

      {active && trackingState.status !== 'idle' && (
        <div className="pointer-events-none absolute left-2 top-2 z-10 flex items-center gap-1.5 rounded-full border border-[#d4af37]/35 bg-[#04140e]/75 px-2 py-0.5 text-[10px] tracking-wide text-[#f4e4bd] backdrop-blur-md">
          <span
            className={`inline-block h-1.5 w-1.5 rounded-full ${
              trackingState.status === 'loading'
                ? 'animate-pulse bg-amber-300'
                : trackingState.status === 'error'
                ? 'bg-red-400'
                : trackingState.handDetected
                ? 'bg-emerald-300 shadow-[0_0_6px_#6ee7b7]'
                : 'bg-[#d4af37]/70'
            }`}
          />
          <span>
            {trackingState.status === 'loading'
              ? '手勢模型載入中...'
              : trackingState.status === 'error'
              ? trackingState.message || '手勢模型暫不可用'
              : trackingState.handDetected
              ? GESTURE_LABELS[trackingState.gesture]
              : '請將手掌置於鏡頭前'}
          </span>
        </div>
      )}

      {!active && (
        <div className="flex max-w-[85%] flex-col items-center gap-3 text-center">
          <button
            type="button"
            disabled={loading}
            onClick={() => void startCamera()}
            className="flex items-center gap-2.5 rounded-full border border-[#d4af37]/65 bg-[#072319]/80 px-3.5 py-2 text-[11px] font-medium tracking-[0.14em] text-[#f5e3b3] shadow-[0_0_24px_rgba(212,175,55,0.18)] backdrop-blur-md transition hover:border-[#f0cf78] hover:bg-[#0d3828]/90 disabled:opacity-60"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M23 7l-7 5 7 5V7z" />
              <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
            </svg>
            <span>{loading ? '正在開啓...' : '開啓攝像頭'}</span>
          </button>

          {errorMsg && (
            <div className="rounded-lg border border-amber-400/35 bg-[#0b1f17]/90 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-200">
              <p>{errorMsg}</p>
              <button
                type="button"
                onClick={() => void startCamera()}
                className="mt-2 rounded-full border border-amber-300/50 px-3 py-1 text-[10px] tracking-wider text-amber-100 transition hover:bg-amber-300/15"
              >
                重試
              </button>
            </div>
          )}
        </div>
      )}

      {active && (
        <div className="absolute bottom-2 right-2 z-20 flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCycleAspect}
            title="切換畫幅比例"
            className="rounded-full border border-[#d4af37]/50 bg-[#04140e]/78 px-2.5 py-1 text-[10px] font-medium tracking-wider text-[#f4e4bd] backdrop-blur-md transition hover:border-[#f2d079] hover:bg-[#0b3123]/90"
          >
            畫幅 {ASPECT_LABELS[aspectMode]}
          </button>
          <button
            type="button"
            onClick={stopStream}
            title="關閉攝像頭"
            className="rounded-full border border-[#d4af37]/50 bg-[#04140e]/78 px-2.5 py-1 text-[10px] font-medium tracking-wider text-[#f4e4bd] backdrop-blur-md transition hover:border-red-300/70 hover:bg-red-950/60 hover:text-red-100"
          >
            關閉
          </button>
        </div>
      )}
    </aside>
  );
};