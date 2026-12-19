import { MAX_CAPTION_LENGTH, TREE_MAX_RADIUS } from '../constants/milestones';

export function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function getTreeRadiusAtRatio(ratio: number): number {
  const clamped = Math.max(0, Math.min(1, ratio));
  const envelope = Math.pow(1 - clamped, 0.88);
  const tierMod = 0.84 + 0.16 * (1 - ((clamped * 10) % 1));
  return Math.max(0.08, TREE_MAX_RADIUS * envelope * tierMod);
}

export function computePolaroidSlotLayout(
  index: number,
  total: number
): {
  heightRatio: number;
  angle: number;
  tiltZ: number;
  scatterPos: [number, number, number];
} {
  const safeTotal = Math.max(total, 1);
  const u = safeTotal === 1 ? 0.45 : (index + 0.5) / safeTotal;
  const heightRatio = Math.min(
    0.81,
    Math.max(0.11, 0.11 + (1 - Math.sqrt(1 - u * 0.88)) * 1.03)
  );
  const GOLDEN_ANGLE = 2.399963229728653;
  const angle = index * GOLDEN_ANGLE - 0.55;
  const tiltZ = ((index % 5) - 2) * 0.032;

  const sRadius = 4.35 + (index % 4) * 0.72;
  const sY = -2.2 + u * 5.0 + Math.sin(index * 1.7) * 0.32;
  const sAngle = angle + 0.38;

  return {
    heightRatio,
    angle,
    tiltZ,
    scatterPos: [Math.cos(sAngle) * sRadius, sY, Math.sin(sAngle) * sRadius],
  };
}

export function normalizeFilename(name: string): string {
  return name.replace(/\.[^.]+\$/, '').trim().replace(/\s+/g, '').toLowerCase();
}

export function extractDateLabelFromFilename(name: string): string {
  const m8 = name.match(/^(\d{4})(\d{2})(\d{2})/);
  if (m8) return `${m8[1]} · ${m8[2]}`;
  const m6 = name.match(/^(\d{4})(\d{2})/);
  if (m6) return `${m6[1]} · ${m6[2]}`;
  return 'HKGAI';
}

export function extractCaptionFromFilename(name: string): string {
  const base = name.replace(/\.[^.]+\$/, '').replace(/^\d{6,8}\s*[_-]?\s*/, '').trim();
  return (base || '里程碑時刻').slice(0, MAX_CAPTION_LENGTH);
}

export function extractFolderId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : trimmed;
}