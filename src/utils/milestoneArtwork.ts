import { MILESTONE_PRESETS } from '../constants/milestones';
import type { MilestoneTheme, PolaroidItem } from '../types/xmas';
import { createSeededRandom } from './treeMath';

const THEME_PALETTES: Record<
  MilestoneTheme,
  { top: string; mid: string; bottom: string; accent: string; tag: string }
> = {
  founding: { top: '#041d15', mid: '#0b4430', bottom: '#062018', accent: '#f5d27a', tag: 'FOUNDING' },
  launch: { top: '#051526', mid: '#0f3654', bottom: '#051924', accent: '#ffd87a', tag: 'LAUNCH' },
  award: { top: '#2e0e15', mid: '#641c28', bottom: '#1c080c', accent: '#ffe291', tag: 'HONOR' },
  visit: { top: '#071d1d', mid: '#12413f', bottom: '#061918', accent: '#e9c76b', tag: 'EXCHANGE' },
  expo: { top: '#061f1a', mid: '#114d3d', bottom: '#051713', accent: '#f2ca68', tag: 'EXHIBITION' },
  policy: { top: '#181426', mid: '#322b4d', bottom: '#0e0b18', accent: '#f0cf7b', tag: 'GUIDELINE' },
  product: { top: '#041b21', mid: '#0d474f', bottom: '#05171b', accent: '#ffdf8c', tag: 'PRODUCT' },
  partner: { top: '#26180f', mid: '#51311c', bottom: '#170e09', accent: '#f6d57e', tag: 'PARTNERSHIP' },
  community: { top: '#091f17', mid: '#1c4d39', bottom: '#071811', accent: '#f3d47d', tag: 'MILESTONE' },
};

let sharedArtCanvas: HTMLCanvasElement | null = null;
function getSharedArtCanvas(size: number): HTMLCanvasElement {
  if (!sharedArtCanvas) sharedArtCanvas = document.createElement('canvas');
  if (sharedArtCanvas.width !== size || sharedArtCanvas.height !== size) {
    sharedArtCanvas.width = size;
    sharedArtCanvas.height = size;
  }
  return sharedArtCanvas;
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  color: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : outerR * 0.26;
    const a = (i * Math.PI) / 4;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawThemeEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  theme: MilestoneTheme,
  accent: string
) {
  ctx.save();
  ctx.strokeStyle = accent;
  ctx.fillStyle = accent;
  ctx.lineWidth = 3;

  ctx.globalAlpha = 0.28;
  ctx.beginPath();
  ctx.arc(cx, cy, 86, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([4, 7]);
  ctx.beginPath();
  ctx.arc(cx, cy, 102, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.92;

  if (theme === 'award') {
    ctx.beginPath();
    ctx.arc(cx, cy - 8, 34, 0, Math.PI, false);
    ctx.lineTo(cx - 34, cy - 28);
    ctx.lineTo(cx + 34, cy - 28);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy + 26);
    ctx.lineTo(cx, cy + 46);
    ctx.moveTo(cx - 22, cy + 46);
    ctx.lineTo(cx + 22, cy + 46);
    ctx.stroke();
    drawFourPointStar(ctx, cx, cy - 8, 17, '#fff1be');
  } else if (theme === 'launch' || theme === 'product') {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 - Math.PI / 6;
      pts.push([cx + Math.cos(a) * 52, cy + Math.sin(a) * 52]);
    }
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      ctx.moveTo(cx, cy);
      ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.moveTo(pts[i][0], pts[i][1]);
      ctx.lineTo(pts[(i + 1) % 6][0], pts[(i + 1) % 6][1]);
    }
    ctx.stroke();
    ctx.globalAlpha = 0.95;
    for (const [px, py] of pts) {
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    drawFourPointStar(ctx, cx, cy, 24, '#fff2c2');
  } else if (theme === 'expo' || theme === 'policy') {
    ctx.strokeRect(cx - 46, cy - 12, 92, 54);
    ctx.beginPath();
    ctx.moveTo(cx - 56, cy - 12);
    ctx.lineTo(cx, cy - 48);
    ctx.lineTo(cx + 56, cy - 12);
    ctx.closePath();
    ctx.stroke();
    for (let x = -28; x <= 28; x += 28) {
      ctx.beginPath();
      ctx.moveTo(cx + x, cy - 6);
      ctx.lineTo(cx + x, cy + 38);
      ctx.stroke();
    }
    drawFourPointStar(ctx, cx, cy - 28, 10, '#fff2c2');
  } else if (theme === 'partner') {
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx - 22, cy, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 22, cy, 34, 0, Math.PI * 2);
    ctx.stroke();
    drawFourPointStar(ctx, cx, cy, 16, '#fff2c2');
  } else if (theme === 'visit') {
    ctx.beginPath();
    ctx.ellipse(cx, cy, 56, 22, -0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, 56, 22, 0.35, 0, Math.PI * 2);
    ctx.stroke();
    drawFourPointStar(ctx, cx, cy, 22, '#fff1be');
  } else {
    drawFourPointStar(ctx, cx, cy, 46, accent);
    drawFourPointStar(ctx, cx, cy, 20, '#fff8de');
  }
  ctx.restore();
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const chars = Array.from(text.trim());
  if (chars.length === 0) return ['HKGAI 里程碑'];
  const lines: string[] = [];
  let current = '';
  for (const ch of chars) {
    const candidate = current + ch;
    if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 2);
}

export function createMilestoneArtworkDataUrl(
  seedNum: number,
  dateLabel: string,
  caption: string,
  theme: MilestoneTheme,
  displayOrder: number
): string {
  const size = 448;
  const canvas = getSharedArtCanvas(size);
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const palette = THEME_PALETTES[theme];
  const rng = createSeededRandom(seedNum * 9973 + 2026);

  const bg = ctx.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, palette.top);
  bg.addColorStop(0.55, palette.mid);
  bg.addColorStop(1, palette.bottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 10; i++) {
    const x = rng() * size;
    const y = rng() * size * 0.8;
    const r = 30 + rng() * 64;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(255,224,142,0.2)' : 'rgba(130,225,180,0.12)');
    g.addColorStop(1, 'rgba(255,224,142,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 24; i++) {
    ctx.fillStyle = `rgba(255, 248, 224, ${0.22 + rng() * 0.5})`;
    ctx.beginPath();
    ctx.arc(rng() * size, rng() * size, 1 + rng() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(235, 198, 102, 0.36)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, size - 36, size - 36);

  ctx.fillStyle = palette.accent;
  ctx.font = '600 16px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`NO.${String(displayOrder).padStart(2, '0')}`, 34, 46);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(245, 226, 175, 0.78)';
  ctx.font = '500 13px sans-serif';
  ctx.fillText(palette.tag, size - 34, 46);

  drawThemeEmblem(ctx, size / 2, 194, theme, palette.accent);

  ctx.fillStyle = palette.accent;
  ctx.textAlign = 'center';
  ctx.font = '600 22px Georgia, serif';
  ctx.fillText(dateLabel, size / 2, 326);

  ctx.fillStyle = '#fff5dc';
  ctx.font = '600 25px "PingFang TC", "Microsoft JhengHei", "Noto Serif TC", Georgia, serif';
  const lines = wrapCanvasText(ctx, caption, size - 72);
  lines.forEach((line, idx) => {
    const lineY = lines.length === 1 ? 372 : 362 + idx * 32;
    ctx.fillText(line, size / 2, lineY);
  });

  const vig = ctx.createRadialGradient(size / 2, size / 2, size * 0.34, size / 2, size / 2, size * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, size, size);

  return canvas.toDataURL('image/jpeg', 0.86);
}

export function buildDefaultPolaroids(): PolaroidItem[] {
  return MILESTONE_PRESETS.map((preset) => ({
    id: preset.id,
    dateLabel: preset.dateLabel,
    caption: preset.defaultCaption,
    sourceFilename: preset.sourceFilename,
    theme: preset.theme,
    isCustom: false,
    imageDataUrl: `${import.meta.env.BASE_URL}milestones/${encodeURIComponent(preset.sourceFilename)}`,
  }));
}

export function renderPolaroidFrontCanvas(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement | null,
  caption: string,
  dateLabel: string
) {
  const w = 448;
  const h = 546;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const paper = ctx.createLinearGradient(0, 0, w, h);
  paper.addColorStop(0, '#f7f1e3');
  paper.addColorStop(0.5, '#f2e8d4');
  paper.addColorStop(1, '#e8dcc3');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(130, 102, 58, 0.24)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  const padX = 24;
  const padTop = 26;
  const photoSize = w - padX * 2;

  ctx.fillStyle = '#18241e';
  ctx.fillRect(padX, padTop, photoSize, photoSize);

  if (img) {
    const srcRatio = img.width / Math.max(img.height, 1);
    let sx = 0;
    let sy = 0;
    let sw = img.width;
    let sh = img.height;
    if (srcRatio > 1) {
      sw = img.height;
      sx = (img.width - sw) / 2;
    } else if (srcRatio < 1) {
      sh = img.width;
      sy = (img.height - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, padX, padTop, photoSize, photoSize);
  }

  ctx.strokeStyle = 'rgba(30, 22, 12, 0.18)';
  ctx.lineWidth = 2;
  ctx.strokeRect(padX, padTop, photoSize, photoSize);

  const safeText = caption.trim() || 'HKGAI 里程碑';
  ctx.fillStyle = '#36291a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let fontSize = 26;
  ctx.font = `600 ${fontSize}px "PingFang TC", "Microsoft JhengHei", "Noto Serif TC", Georgia, serif`;
  while (fontSize > 16 && ctx.measureText(safeText).width > photoSize - 10) {
    fontSize -= 2;
    ctx.font = `600 ${fontSize}px "PingFang TC", "Microsoft JhengHei", "Noto Serif TC", Georgia, serif`;
  }
  const footerCenterY = padTop + photoSize + (h - padTop - photoSize) / 2;
  ctx.fillText(safeText, w / 2, footerCenterY - 8);

  ctx.fillStyle = 'rgba(155, 114, 34, 0.78)';
  ctx.font = '600 13px Georgia, serif';
  ctx.fillText(`${dateLabel}  ·  HKGAI`, w / 2, h - 22);
}