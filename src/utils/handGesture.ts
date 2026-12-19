import { HAND_CONNECTIONS } from '../constants/milestones';
import type { HandGestureType, HandLandmark } from '../types/xmas';

function dist2D(a: HandLandmark, b: HandLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function classifyHandGesture(lm: HandLandmark[]): HandGestureType {
  if (!lm || lm.length < 21) return 'none';
  const wrist = lm[0];
  const palmSize = Math.max(dist2D(wrist, lm[9]), 0.045);

  const isExtended = (tipIdx: number, pipIdx: number) => {
    const tipDist = dist2D(wrist, lm[tipIdx]);
    const pipDist = dist2D(wrist, lm[pipIdx]);
    return tipDist > pipDist * 1.14 && tipDist > palmSize * 1.32;
  };

  const indexExt = isExtended(8, 6);
  const middleExt = isExtended(12, 10);
  const ringExt = isExtended(16, 14);
  const pinkyExt = isExtended(20, 18);
  const extendedCount =
    Number(indexExt) + Number(middleExt) + Number(ringExt) + Number(pinkyExt);

  const pinchRatio = dist2D(lm[4], lm[8]) / palmSize;
  if (pinchRatio < 0.36 && (middleExt || ringExt || pinkyExt)) return 'pinch';
  if (extendedCount === 0) return 'fist';
  if (indexExt && middleExt && !ringExt && !pinkyExt) return 'victory';
  if (extendedCount >= 3) return 'open_palm';
  if (indexExt && !middleExt && !ringExt && !pinkyExt) return 'point';

  return 'none';
}

export function drawHandOverlay(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  landmarks: HandLandmark[] | null,
  gesture: HandGestureType
) {
  const cw = Math.max(canvas.clientWidth, 1);
  const ch = Math.max(canvas.clientHeight, 1);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(cw * dpr);
  const targetH = Math.round(ch * dpr);

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  if (!landmarks || !video.videoWidth || !video.videoHeight) return;

  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const scale = Math.max(cw / vw, ch / vh);
  const rw = vw * scale;
  const rh = vh * scale;
  const ox = (cw - rw) / 2;
  const oy = (ch - rh) / 2;

  const toCanvasPoint = (lm: HandLandmark) => ({
    x: ox + (1 - lm.x) * rw,
    y: oy + lm.y * rh,
  });

  const isActionPose = gesture !== 'none';
  ctx.save();
  ctx.lineWidth = isActionPose ? 2.2 : 1.6;
  ctx.strokeStyle = isActionPose ? 'rgba(255, 224, 130, 0.88)' : 'rgba(212, 175, 55, 0.58)';
  ctx.shadowColor = 'rgba(242, 193, 78, 0.65)';
  ctx.shadowBlur = isActionPose ? 8 : 4;

  ctx.beginPath();
  for (const [start, end] of HAND_CONNECTIONS) {
    const p1 = toCanvasPoint(landmarks[start]);
    const p2 = toCanvasPoint(landmarks[end]);
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
  }
  ctx.stroke();

  for (let i = 0; i < landmarks.length; i++) {
    const pt = toCanvasPoint(landmarks[i]);
    const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, isTip ? 3.8 : 2.3, 0, Math.PI * 2);
    ctx.fillStyle = isTip ? '#fff3cc' : '#e6be5c';
    ctx.fill();
  }

  if (gesture === 'pinch') {
    const t = toCanvasPoint(landmarks[4]);
    const idx = toCanvasPoint(landmarks[8]);
    ctx.beginPath();
    ctx.moveTo(t.x, t.y);
    ctx.lineTo(idx.x, idx.y);
    ctx.strokeStyle = 'rgba(255, 248, 214, 0.98)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  ctx.restore();
}