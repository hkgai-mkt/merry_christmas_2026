import React, {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ErrorInfo, ReactNode } from 'react'
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

// ============================================================================
// 型別定義
// ============================================================================

type TreeMode = 'assembled' | 'scattered';
type CameraAspectMode = 'cover' | '16:9' | '4:3' | '1:1';
type HandGestureType = 'none' | 'fist' | 'open_palm' | 'pinch' | 'victory' | 'point';
type HandTrackingStatus = 'idle' | 'loading' | 'ready' | 'error';
type MilestoneTheme =
  | 'founding'
  | 'expo'
  | 'visit'
  | 'launch'
  | 'policy'
  | 'award'
  | 'community'
  | 'product'
  | 'partner';

interface GestureUiState {
  status: HandTrackingStatus;
  gesture: HandGestureType;
  handDetected: boolean;
  message?: string;
}

interface GestureCommand {
  seq: number;
  type: 'focus_front' | 'next_polaroid' | 'prev_polaroid';
}

interface HandLandmark {
  x: number;
  y: number;
  z: number;
}

interface MilestonePreset {
  id: string;
  dateLabel: string;
  defaultCaption: string;
  sourceFilename: string;
  theme: MilestoneTheme;
}

interface PolaroidItem {
  id: string;
  dateLabel: string;
  caption: string;
  imageDataUrl: string;
  isCustom: boolean;
  sourceFilename?: string;
  theme: MilestoneTheme;
}

interface PersistedPolaroidRecord {
  id: string;
  dateLabel: string;
  caption: string;
  imageDataUrl?: string;
  isCustom: boolean;
  sourceFilename?: string;
  theme: MilestoneTheme;
}

interface MediaPipeHandLandmarker {
  detectForVideo: (
    video: HTMLVideoElement,
    timestampMs: number
  ) => { landmarks?: HandLandmark[][] };
  close: () => void;
}

interface DriveFileEntry {
  id: string;
  name: string;
  mimeType: string;
  thumbnailLink?: string;
}

// ============================================================================
// 全局常數與預設 Google Drive 資料夾「2. 里程碑」清單（共 30 項）
// ============================================================================

const MAX_POLAROIDS = 30;
const MAX_CAPTION_LENGTH = 36;
const MAX_IMAGE_DIM = 512;

const DEFAULT_DRIVE_FOLDER_ID = '151VxMGGsQc7Y5Hb0lK8P76Zw1-o4UG1C';
const DEFAULT_DRIVE_FOLDER_URL = `https://drive.google.com/drive/folders/${DEFAULT_DRIVE_FOLDER_ID}?usp=sharing`;

// IndexedDB 配置（可穩定保存 30 張壓縮相片，突破 localStorage 5MB 限制）
const IDB_NAME = 'hkgai_xmas_db_v2';
const IDB_STORE = 'polaroids';
const IDB_KEY = 'items_v2';
const LEGACY_STORAGE_KEY = 'hkgai_xmas_polaroids_v1';
const FALLBACK_STORAGE_KEY = 'hkgai_xmas_polaroids_v2';

const MEDIAPIPE_BUNDLE_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/vision_bundle.mjs';
const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm';
const HAND_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// MediaPipe 21 個手部關節連線定義
const HAND_CONNECTIONS: readonly [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const GESTURE_LABELS: Record<HandGestureType, string> = {
  none: '追蹤中',
  fist: '✊ 握拳 · 聚合',
  open_palm: '🖐 張開 · 散落/旋轉',
  pinch: '👌 捏合 · 放大/收回',
  victory: '✌️ 比耶 · 下一張',
  point: '☝️ 指點 · 旋轉視角',
};

const TREE_BASE_Y = -3.1;
const TREE_HEIGHT = 6.7;
const TREE_TOP_Y = TREE_BASE_Y + TREE_HEIGHT; // 3.6
const TREE_MAX_RADIUS = 3.05;
const TREE_PARTICLE_COUNT = 16000;
const STARDUST_COUNT = 280;

// 拍立得尺寸（比例均衡，30 張同時掛於樹身仍清晰層次分明）
const CARD_WIDTH = 0.56;
const CARD_HEIGHT = 0.68;
const CARD_DEPTH = 0.02;

const MILESTONE_PRESETS: readonly MilestonePreset[] = [
  // {
  //   id: 'm01',
  //   dateLabel: '2023 · 10',
  //   defaultCaption: 'HKGAI 正式成立',
  //   sourceFilename: '202310_HKGAI 正式成立.JPG',
  //   theme: 'founding',
  // },
  // {
  //   id: 'm02',
  //   dateLabel: '2024 · 04',
  //   defaultCaption: 'InnoEX 香港創科展',
  //   sourceFilename: '20240413_InnoEX.jpg',
  //   theme: 'expo',
  // },
  // {
  //   id: 'm03',
  //   dateLabel: '2024 · 09',
  //   defaultCaption: '陳國基司長到訪 HKGAI',
  //   sourceFilename: '20240921_陳國基到訪HKGAI.jpg',
  //   theme: 'visit',
  // },
  // {
  //   id: 'm04',
  //   dateLabel: '2024 · 11',
  //   defaultCaption: '黃仁勳交流時刻',
  //   sourceFilename: '20241123_黃仁勛.jpg',
  //   theme: 'visit',
  // },
  // {
  //   id: 'm05',
  //   dateLabel: '2025 · 02',
  //   defaultCaption: 'V1 大模型發布會大合照',
  //   sourceFilename: '20250225_HKGAI V1大模型發布會大合照.jpg',
  //   theme: 'launch',
  // },
  // {
  //   id: 'm06',
  //   dateLabel: '2025 · 04',
  //   defaultCaption: '生成式 AI 技術及應用指引',
  //   sourceFilename: '20250415_香港生成式人工智能技術及應用指引.png',
  //   theme: 'policy',
  // },
  // {
  //   id: 'm07',
  //   dateLabel: '2025 · 05',
  //   defaultCaption: 'HKGAI L1 一體機登場',
  //   sourceFilename: '20250521_HKGAI L1 一體機.jpg',
  //   theme: 'launch',
  // },
  // {
  //   id: 'm08',
  //   dateLabel: '2025 · 08',
  //   defaultCaption: '陰和俊部長來訪交流',
  //   sourceFilename: '20250825_陰和俊來訪.jpeg',
  //   theme: 'visit',
  // },
  // {
  //   id: 'm09',
  //   dateLabel: '2025 · 09',
  //   defaultCaption: '李家超特首體驗 HKGAI',
  //   sourceFilename: '20250919_李家超用HKGAI.png',
  //   theme: 'visit',
  // },
  // {
  //   id: 'm10',
  //   dateLabel: '2025 · 11',
  //   defaultCaption: '港話通登 App Store 榜首',
  //   sourceFilename: '20251120_港話通登App Store 首位.png',
  //   theme: 'award',
  // },
  // {
  //   id: 'm11',
  //   dateLabel: '2025 · 11',
  //   defaultCaption: '郭毅可教授獲選外籍院士',
  //   sourceFilename: '20251122_郭毅可教授獲選中國工程院2025年外籍院士.JPG',
  //   theme: 'award',
  // },
  // {
  //   id: 'm12',
  //   dateLabel: '2025 · 11',
  //   defaultCaption: '選舉心意卡企劃',
  //   sourceFilename: '20251126_選舉心意卡.png',
  //   theme: 'community',
  // },
  // {
  //   id: 'm13',
  //   dateLabel: '2025 · 12',
  //   defaultCaption: '港話通上線「智方便」',
  //   sourceFilename: '20251215_港話通上線智方便.png',
  //   theme: 'product',
  // },
  // {
  //   id: 'm14',
  //   dateLabel: '2026 · 02',
  //   defaultCaption: '廣西陳剛書記到訪',
  //   sourceFilename: '20260225_廣西陳剛到訪HKGAI.png',
  //   theme: 'visit',
  // },
  // {
  //   id: 'm15',
  //   dateLabel: '2026 · 03',
  //   defaultCaption: 'HKGAI 首個春茗',
  //   sourceFilename: '20260316_HKGAI首個春茗.jpg',
  //   theme: 'community',
  // },
  // {
  //   id: 'm16',
  //   dateLabel: '2026 · 04',
  //   defaultCaption: 'InnoEX 2026 創科展',
  //   sourceFilename: '20260414 _InnoEX 2026.jpg',
  //   theme: 'expo',
  // },
  // {
  //   id: 'm17',
  //   dateLabel: '2026 · 04',
  //   defaultCaption: '與京東佳寶展開合作',
  //   sourceFilename: '20260417_與京東佳寶合作.jpg',
  //   theme: 'partner',
  // },
  // {
  //   id: 'm18',
  //   dateLabel: '2026 · 04',
  //   defaultCaption: '與大公文匯簽署戰略協議',
  //   sourceFilename: '20260429_HKGAI 與香港大公文匯傳媒集團簽署戰略合作協議.jpg',
  //   theme: 'partner',
  // },
  // {
  //   id: 'm19',
  //   dateLabel: '2026 · 06',
  //   defaultCaption: 'HKGAI V3 發布會',
  //   sourceFilename: '20260603_HKGAI V3發布會.JPG',
  //   theme: 'launch',
  // },
  // {
  //   id: 'm20',
  //   dateLabel: '2026 · 06',
  //   defaultCaption: '全港首個 AI 應用示範社區',
  //   sourceFilename: '20260609_全港首個 AI 應用示範社區.jpg',
  //   theme: 'community',
  // },
  // {
  //   id: 'm21',
  //   dateLabel: '2026 · 06',
  //   defaultCaption: 'HKMA 全球創新獎銅獎',
  //   sourceFilename: '20260629_HKMA award.jpg',
  //   theme: 'award',
  // },
  // {
  //   id: 'm22',
  //   dateLabel: '2026 · 07',
  //   defaultCaption: '大模型出海戰略啟動',
  //   sourceFilename: '20260719_HKGAI啟動HKGAI 大模型出海戰略.jpg',
  //   theme: 'launch',
  // },
  // {
  //   id: 'm23',
  //   dateLabel: '2026 · 08',
  //   defaultCaption: '攜手五豐行亮相美食博覽',
  //   sourceFilename: '20260813_HKGAI 攜手五豐行亮相第 36 屆美食博覽.JPG',
  //   theme: 'expo',
  // },
  // {
  //   id: 'm24',
  //   dateLabel: '2026 · 08',
  //   defaultCaption: '郭毅可榮獲 e-Zone 大獎',
  //   sourceFilename: '20260827_郭毅可教授榮獲e-Zone IT傑出人士2026大獎.jpg',
  //   theme: 'award',
  // },
  // {
  //   id: 'm25',
  //   dateLabel: '2026 · 09',
  //   defaultCaption: 'YuE2 音樂生成模型發布',
  //   sourceFilename: '20260918_YuE launch.png',
  //   theme: 'product',
  // },
  // {
  //   id: 'm26',
  //   dateLabel: '2026 · 09',
  //   defaultCaption: 'YuE2 躋身國際熱榜第三',
  //   sourceFilename:
  //     '20260918_HKGAI隆重推出音樂生成模型YuE2，於國際開源AI平台躋身熱門排行榜第三位.png',
  //   theme: 'award',
  // },
  // {
  //   id: 'm27',
  //   dateLabel: '2026 · 10',
  //   defaultCaption: 'Agent Workshop 智能體登場',
  //   sourceFilename: '20261016_Agent Workshop智能體平台登場.png',
  //   theme: 'product',
  // },
  // {
  //   id: 'm28',
  //   dateLabel: '2026 · 11',
  //   defaultCaption: '金融大模型「軒轅 4.5」發布',
  //   sourceFilename:
  //     '20261102_HKGAI聯同度小滿及香港科技大學發布首個自進化金融大模型「軒轅4.5」.png',
  //   theme: 'launch',
  // },
  // {
  //   id: 'm29',
  //   dateLabel: '2026 · 11',
  //   defaultCaption: '大同基金捐贈 180 萬港元',
  //   sourceFilename: '20261130_創建大同基金捐贈180萬港元予HKGAI .png',
  //   theme: 'partner',
  // },
  // {
  //   id: 'm30',
  //   dateLabel: 'HKGAI',
  //   defaultCaption: '2. 里程碑精選時刻',
  //   sourceFilename: '圖3.jpg',
  //   theme: 'community',
  // },
    {
    "id": "m01",
    "dateLabel": "2023 · 10",
    "defaultCaption": "HKGAI 正式成立",
    "sourceFilename": "202310_HKGAI 正式成立.JPG",
    "theme": "founding"
  },
  {
    "id": "m02",
    "dateLabel": "2024 · 09",
    "defaultCaption": "陳國基到訪HKGAI",
    "sourceFilename": "20240921_陳國基到訪HKGAI.jpg",
    "theme": "visit"
  },
  {
    "id": "m03",
    "dateLabel": "2024 · 11",
    "defaultCaption": "黃仁勳到訪HKGAI",
    "sourceFilename": "20241123_黃仁勳到訪HKGAI.jpg",
    "theme": "visit"
  },
  {
    "id": "m04",
    "dateLabel": "2025 · 02",
    "defaultCaption": "HKGAI V1大模型發布會大合照",
    "sourceFilename": "20250225_HKGAI V1大模型發布會大合照.jpg",
    "theme": "launch"
  },
  {
    "id": "m05",
    "dateLabel": "2025 · 04",
    "defaultCaption": "香港生成式人工智能技術及應用指引",
    "sourceFilename": "20250415_香港生成式人工智能技術及應用指引.png",
    "theme": "policy"
  },
  {
    "id": "m06",
    "dateLabel": "2025 · 05",
    "defaultCaption": "HKGAI L1 一體機",
    "sourceFilename": "20250521_HKGAI L1 一體機.jpg",
    "theme": "launch"
  },
  {
    "id": "m07",
    "dateLabel": "2025 · 08",
    "defaultCaption": "陰和俊來訪",
    "sourceFilename": "20250825_陰和俊來訪.jpeg",
    "theme": "visit"
  },
  {
    "id": "m08",
    "dateLabel": "2025 · 09",
    "defaultCaption": "李家超用HKGAI",
    "sourceFilename": "20250919_李家超用HKGAI.png",
    "theme": "visit"
  },
  {
    "id": "m09",
    "dateLabel": "2025 · 11",
    "defaultCaption": "郭毅可教授獲選中國工程院2025年外籍院士",
    "sourceFilename": "20251122_郭毅可教授獲選中國工程院2025年外籍院士.JPG",
    "theme": "award"
  },
  {
    "id": "m10",
    "dateLabel": "2025 · 12",
    "defaultCaption": "港話通與富途合作",
    "sourceFilename": "20251222_港話通與富途合作.jpg",
    "theme": "partner"
  },
  {
    "id": "m11",
    "dateLabel": "2026 · 02",
    "defaultCaption": "廣西陳剛到訪HKGAI",
    "sourceFilename": "20260225_廣西陳剛到訪HKGAI.png",
    "theme": "visit"
  },
  {
    "id": "m12",
    "dateLabel": "2026 · 03",
    "defaultCaption": "HKGAI首個春茗",
    "sourceFilename": "20260316_HKGAI首個春茗.jpg",
    "theme": "community"
  },
  {
    "id": "m13",
    "dateLabel": "2026 · 04",
    "defaultCaption": "InnoEX 2026",
    "sourceFilename": "20260414 _InnoEX 2026.jpg",
    "theme": "expo"
  },
  {
    "id": "m14",
    "dateLabel": "2026 · 04",
    "defaultCaption": "與京東佳寶合作",
    "sourceFilename": "20260417_與京東佳寶合作.jpg",
    "theme": "partner"
  },
  {
    "id": "m15",
    "dateLabel": "2026 · 04",
    "defaultCaption": "HKGAI 與香港大公文匯傳媒集團簽署戰略合作協議",
    "sourceFilename": "20260429_HKGAI 與香港大公文匯傳媒集團簽署戰略合作協議.jpg",
    "theme": "partner"
  },
  {
    "id": "m16",
    "dateLabel": "2026 · 06",
    "defaultCaption": "HKGAI V3發布會",
    "sourceFilename": "20260603_HKGAI V3發布會.JPG",
    "theme": "launch"
  },
  {
    "id": "m17",
    "dateLabel": "2026 · 06",
    "defaultCaption": "全港首個 AI 應用示範社區",
    "sourceFilename": "20260609_全港首個 AI 應用示範社區.jpg",
    "theme": "community"
  },
  {
    "id": "m18",
    "dateLabel": "2026 · 06",
    "defaultCaption": "HKMA award",
    "sourceFilename": "20260629_HKMA award.jpg",
    "theme": "award"
  },
  {
    "id": "m19",
    "dateLabel": "2026 · 07",
    "defaultCaption": "HKGAI啟動HKGAI 大模型出海戰略",
    "sourceFilename": "20260719_HKGAI啟動HKGAI 大模型出海戰略.jpg",
    "theme": "launch"
  },
  {
    "id": "m20",
    "dateLabel": "2026 · 07",
    "defaultCaption": "郭毅可院士出席WAIC上海大會",
    "sourceFilename": "20260724_郭毅可院士出席WAIC上海大會.jpg",
    "theme": "expo"
  },
  {
    "id": "m21",
    "dateLabel": "2026 · 08",
    "defaultCaption": "郭毅可教授榮獲e-Zone IT傑出人士2026大獎",
    "sourceFilename": "20260827_郭毅可教授榮獲e-Zone IT傑出人士2026大獎.jpg",
    "theme": "award"
  },
  {
    "id": "m22",
    "dateLabel": "2026 · 09",
    "defaultCaption": "YuE2打入 Hugging Face 全球熱門模型榜前三",
    "sourceFilename": "20260918_YuE2打入_Hugging_Face_全球熱門模型榜前三.png",
    "theme": "award"
  },
  {
    "id": "m23",
    "dateLabel": "2026 · 09",
    "defaultCaption": "郭毅可院士為中國-東盟人工智能學院揭牌",
    "sourceFilename": "20260922_郭毅可院士為中國-東盟人工智能學院揭牌.jpg",
    "theme": "expo"
  },
  {
    "id": "m24",
    "dateLabel": "2026 · 11",
    "defaultCaption": "HKGAI聯同度小滿及香港科技大學發布首個自進化金融大模型「軒轅4",
    "sourceFilename": "20261102_HKGAI聯同度小滿及香港科技大學發布首個自進化金融大模型「軒轅4.5」.png",
    "theme": "partner"
  },
  {
    "id": "m25",
    "dateLabel": "2026 · 11",
    "defaultCaption": "行政長官李家超與郭毅可院士親切交流",
    "sourceFilename": "20261106_行政長官李家超與郭毅可院士親切交流.jpg",
    "theme": "visit"
  },
  {
    "id": "m26",
    "dateLabel": "2026 · 11",
    "defaultCaption": "郭毅可院士出席香港國際電腦會議",
    "sourceFilename": "20261110_郭毅可院士出席香港國際電腦會議.jpg",
    "theme": "expo"
  },
  {
    "id": "m27",
    "dateLabel": "2026 · 11",
    "defaultCaption": "郭毅可院士出席世界頂尖大學校長論壇",
    "sourceFilename": "20261115_郭毅可院士出席世界頂尖大學校長論壇.png",
    "theme": "expo"
  },
  {
    "id": "m28",
    "dateLabel": "2026 · 11",
    "defaultCaption": "瞧這一大家子",
    "sourceFilename": "20261120_瞧這一大家子.jpg",
    "theme": "founding"
  }
];

// ============================================================================
// 通用數學、檔名比對與樹身幾何工具
// ============================================================================

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getTreeRadiusAtRatio(ratio: number): number {
  const clamped = Math.max(0, Math.min(1, ratio));
  const envelope = Math.pow(1 - clamped, 0.88);
  const tierMod = 0.84 + 0.16 * (1 - ((clamped * 10) % 1));
  return Math.max(0.08, TREE_MAX_RADIUS * envelope * tierMod);
}

// 黃金角圓錐面積均勻分佈算法：支援 1～30 張拍立得平滑環繞且零重疊
function computePolaroidSlotLayout(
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
  const GOLDEN_ANGLE = 2.399963229728653; // ≈ 137.508°
  const angle = index * GOLDEN_ANGLE - 0.55;
  const tiltZ = ((index % 5) - 2) * 0.032;

  const sRadius = 4.35 + (index % 4) * 0.72;
  const sY = -2.2 + u * 5.0 + Math.sin(index * 1.7) * 0.32;
  const sAngle = angle + 0.38;

  return {
    heightRatio,
    angle,
    tiltZ,
    scatterPos: [
      Math.cos(sAngle) * sRadius,
      sY,
      Math.sin(sAngle) * sRadius,
    ],
  };
}

function normalizeFilename(name: string): string {
  return name
    .replace(/\.[^.]+$/, '')
    .trim()
    .replace(/\s+/g, '')
    .toLowerCase();
}

function extractDateLabelFromFilename(name: string): string {
  const m8 = name.match(/^(\d{4})(\d{2})(\d{2})/);
  if (m8) return `${m8[1]} · ${m8[2]}`;
  const m6 = name.match(/^(\d{4})(\d{2})/);
  if (m6) return `${m6[1]} · ${m6[2]}`;
  return 'HKGAI';
}

function extractCaptionFromFilename(name: string): string {
  const base = name
    .replace(/\.[^.]+$/, '')
    .replace(/^\d{6,8}\s*[_-]?\s*/, '')
    .trim();
  return (base || '里程碑時刻').slice(0, MAX_CAPTION_LENGTH);
}

function extractFolderId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (match) return match[1];
  return trimmed;
}

// ============================================================================
// 手勢識別與骨架繪製工具（尺度與旋轉無關）
// ============================================================================

function dist2D(a: HandLandmark, b: HandLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function classifyHandGesture(lm: HandLandmark[]): HandGestureType {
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
  if (pinchRatio < 0.36 && (middleExt || ringExt || pinkyExt)) {
    return 'pinch';
  }
  if (extendedCount === 0) return 'fist';
  if (indexExt && middleExt && !ringExt && !pinkyExt) return 'victory';
  if (extendedCount >= 3) return 'open_palm';
  if (indexExt && !middleExt && !ringExt && !pinkyExt) return 'point';

  return 'none';
}

function drawHandOverlay(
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
  ctx.strokeStyle = isActionPose
    ? 'rgba(255, 224, 130, 0.88)'
    : 'rgba(212, 175, 55, 0.58)';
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

// ============================================================================
// Canvas 2D 里程碑專屬紀念卡片生成器（共用單一離屏畫布，秒速生成 30 張）
// ============================================================================

const THEME_PALETTES: Record<
  MilestoneTheme,
  { top: string; mid: string; bottom: string; accent: string; tag: string }
> = {
  founding: {
    top: '#041d15',
    mid: '#0b4430',
    bottom: '#062018',
    accent: '#f5d27a',
    tag: 'FOUNDING',
  },
  launch: {
    top: '#051526',
    mid: '#0f3654',
    bottom: '#051924',
    accent: '#ffd87a',
    tag: 'LAUNCH',
  },
  award: {
    top: '#2e0e15',
    mid: '#641c28',
    bottom: '#1c080c',
    accent: '#ffe291',
    tag: 'HONOR',
  },
  visit: {
    top: '#071d1d',
    mid: '#12413f',
    bottom: '#061918',
    accent: '#e9c76b',
    tag: 'EXCHANGE',
  },
  expo: {
    top: '#061f1a',
    mid: '#114d3d',
    bottom: '#051713',
    accent: '#f2ca68',
    tag: 'EXHIBITION',
  },
  policy: {
    top: '#181426',
    mid: '#322b4d',
    bottom: '#0e0b18',
    accent: '#f0cf7b',
    tag: 'GUIDELINE',
  },
  product: {
    top: '#041b21',
    mid: '#0d474f',
    bottom: '#05171b',
    accent: '#ffdf8c',
    tag: 'PRODUCT',
  },
  partner: {
    top: '#26180f',
    mid: '#51311c',
    bottom: '#170e09',
    accent: '#f6d57e',
    tag: 'PARTNERSHIP',
  },
  community: {
    top: '#091f17',
    mid: '#1c4d39',
    bottom: '#071811',
    accent: '#f3d47d',
    tag: 'MILESTONE',
  },
};

let sharedArtCanvas: HTMLCanvasElement | null = null;
function getSharedArtCanvas(size: number): HTMLCanvasElement {
  if (!sharedArtCanvas) {
    sharedArtCanvas = document.createElement('canvas');
  }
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

  // 外環飾框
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
    // 獎盃 / 榮譽星芒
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
    // AI 神經節點與光芒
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
    // 幾何建築 / 殿堂線條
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
    // 交疊雙環象徵協作夥伴
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx - 22, cy, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 22, cy, 34, 0, Math.PI * 2);
    ctx.stroke();
    drawFourPointStar(ctx, cx, cy, 16, '#fff2c2');
  } else if (theme === 'visit') {
    // 圓弧橋樑 / 交流軌道
    ctx.beginPath();
    ctx.ellipse(cx, cy, 56, 22, -0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, 56, 22, 0.35, 0, Math.PI * 2);
    ctx.stroke();
    drawFourPointStar(ctx, cx, cy, 22, '#fff1be');
  } else {
    // 創辦 / 里程碑北極星徽章
    drawFourPointStar(ctx, cx, cy, 46, accent);
    drawFourPointStar(ctx, cx, cy, 20, '#fff8de');
  }
  ctx.restore();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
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

function createMilestoneArtworkDataUrl(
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

  // 深層奢華漸變背景
  const bg = ctx.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, palette.top);
  bg.addColorStop(0.55, palette.mid);
  bg.addColorStop(1, palette.bottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // 柔和散景光斑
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

  // 飄雪星點
  for (let i = 0; i < 24; i++) {
    ctx.fillStyle = `rgba(255, 248, 224, ${0.22 + rng() * 0.5})`;
    ctx.beginPath();
    ctx.arc(rng() * size, rng() * size, 1 + rng() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // 細緻金線內框
  ctx.strokeStyle = 'rgba(235, 198, 102, 0.36)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, size - 36, size - 36);

  // 頂部序號與標籤
  ctx.fillStyle = palette.accent;
  ctx.font = '600 16px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`NO.${String(displayOrder).padStart(2, '0')}`, 34, 46);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(245, 226, 175, 0.78)';
  ctx.font = '500 13px sans-serif';
  ctx.fillText(palette.tag, size - 34, 46);

  // 中央主題徽章
  drawThemeEmblem(ctx, size / 2, 194, theme, palette.accent);

  // 年份膠囊文字
  ctx.fillStyle = palette.accent;
  ctx.textAlign = 'center';
  ctx.font = '600 22px Georgia, serif';
  ctx.fillText(dateLabel, size / 2, 326);

  // 主標題（自動換行最多兩行）
  ctx.fillStyle = '#fff5dc';
  ctx.font =
    '600 25px "PingFang TC", "Microsoft JhengHei", "Noto Serif TC", Georgia, serif';
  const lines = wrapCanvasText(ctx, caption, size - 72);
  lines.forEach((line, idx) => {
    const lineY = lines.length === 1 ? 372 : 362 + idx * 32;
    ctx.fillText(line, size / 2, lineY);
  });

  // 微弱暗角增強層次
  const vig = ctx.createRadialGradient(size / 2, size / 2, size * 0.34, size / 2, size / 2, size * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, size, size);

  return canvas.toDataURL('image/jpeg', 0.86);
}

// function buildDefaultPolaroids(): PolaroidItem[] {
//   return MILESTONE_PRESETS.map((preset, idx) => ({
//     id: preset.id,
//     dateLabel: preset.dateLabel,
//     caption: preset.defaultCaption,
//     sourceFilename: preset.sourceFilename,
//     theme: preset.theme,
//     isCustom: false,
//     imageDataUrl: createMilestoneArtworkDataUrl(
//       idx + 1,
//       preset.dateLabel,
//       preset.defaultCaption,
//       preset.theme,
//       idx + 1
//     ),
//   }));
// }
function buildDefaultPolaroids(): PolaroidItem[] {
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

// ============================================================================
// IndexedDB 大容量本地持久化（自動降級至 localStorage）
// ============================================================================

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
  return records
    .slice(0, MAX_POLAROIDS)
    .map((rec, idx) => {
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
          : createMilestoneArtworkDataUrl(
              (found?.i ?? idx) + 1,
              dateLabel,
              caption,
              theme,
              idx + 1
            ),
      };
    });
}

async function loadPolaroidsAsync(): Promise<PolaroidItem[] | null> {
  try {
    const db = await openPolaroidDB();
    const records = await new Promise<PersistedPolaroidRecord[] | undefined>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve(req.result as PersistedPolaroidRecord[] | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (Array.isArray(records) && records.length > 0) {
      return hydrateRecords(records);
    }
  } catch {
    // 降級檢查 localStorage
  }

  try {
    const raw = localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedPolaroidRecord[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return hydrateRecords(parsed);
    }
  } catch {
    // 忽略異常
  }
  return null;
}

async function savePolaroidsAsync(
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
    // 回退至 localStorage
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

async function clearPolaroidsStorage(): Promise<void> {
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
    // 忽略
  }
  try {
    localStorage.removeItem(FALLBACK_STORAGE_KEY);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // 忽略
  }
}

function compressBlobToDataUrl(blob: Blob): Promise<string> {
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

async function compressImageFile(file: File): Promise<string> {
  return compressBlobToDataUrl(file);
}

// 繪製單張暖白拍立得貼圖（含相片框、底部說明與極淡 HKGAI 角標）
function renderPolaroidFrontCanvas(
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
  const photoSize = w - padX * 2; // 400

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

  // 底部日期與說明文字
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

// ============================================================================
// Three.js 後期處理著色器 & 程序化環境貼圖
// ============================================================================

const VIGNETTE_TONEMAP_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    exposure: { value: 1.08 },
    vignetteStrength: { value: 0.42 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float exposure;
    uniform float vignetteStrength;
    varying vec2 vUv;

    vec3 acesFilm(vec3 x) {
      float a = 2.51;
      float b = 0.03;
      float c = 2.43;
      float d = 0.59;
      float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    vec3 linearToSRGB(vec3 value) {
      return mix(
        value * 12.92,
        1.055 * pow(max(value, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055,
        step(vec3(0.0031308), value)
      );
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 color = texel.rgb * exposure;
      color = acesFilm(color);

      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      float vig = smoothstep(0.92, 0.28, dist);
      color *= mix(1.0 - vignetteStrength, 1.0, vig);

      gl_FragColor = vec4(linearToSRGB(color), texel.a);
    }
  `,
};

function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#041710');

  const panels: Array<{
    pos: [number, number, number];
    color: string;
    size: [number, number];
    look: [number, number, number];
  }> = [
    { pos: [6, 7, 6], color: '#ffe3a3', size: [7, 5], look: [0, 0, 0] },
    { pos: [-7, 4, 5], color: '#ffd984', size: [6, 6], look: [0, 0, 0] },
    { pos: [0, 9, -4], color: '#fff3d4', size: [9, 6], look: [0, 0, 0] },
    { pos: [-5, -3, -6], color: '#2b8a64', size: [10, 6], look: [0, 0, 0] },
    { pos: [6, -2, -5], color: '#d4af37', size: [8, 4], look: [0, 0, 0] },
  ];

  const createdGeos: THREE.BufferGeometry[] = [];
  const createdMats: THREE.Material[] = [];

  for (const p of panels) {
    const geo = new THREE.PlaneGeometry(p.size[0], p.size[1]);
    const mat = new THREE.MeshBasicMaterial({ color: p.color, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...p.pos);
    mesh.lookAt(...p.look);
    envScene.add(mesh);
    createdGeos.push(geo);
    createdMats.push(mat);
  }

  const rt = pmrem.fromScene(envScene, 0.04);
  createdGeos.forEach((g) => g.dispose());
  createdMats.forEach((m) => m.dispose());
  pmrem.dispose();

  return rt.texture;
}

// ============================================================================
// 錯誤邊界
// ============================================================================

interface SceneErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class SceneErrorBoundary extends Component<
  { children: ReactNode },
  SceneErrorBoundaryState
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): SceneErrorBoundaryState {
    return { hasError: true, message: error.message || '3D 場景載入異常' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('3D 場景異常:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center bg-[#03110c] px-6 text-center text-[#f4e4bd]">
          <div className="rounded-xl border border-[#d4af37]/40 bg-[#061e15]/80 p-6 backdrop-blur-md">
            <p className="text-base font-medium tracking-wider">3D 聖誕樹場景暫時無法顯示</p>
            <p className="mt-2 text-xs text-[#c7b999]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="mt-4 rounded-full border border-[#d4af37]/60 px-5 py-2 text-xs tracking-wider text-[#f4e4bd] transition hover:bg-[#d4af37]/20"
            >
              重新載入
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ============================================================================
// 3D 聖誕樹原生 Three.js 畫布組件（動態管理 1～30 張拍立得）
// ============================================================================

interface ChristmasTreeCanvasProps {
  mode: TreeMode;
  polaroids: PolaroidItem[];
  showPolaroids: boolean;
  focusedId: string | null;
  onSelectPolaroid: (id: string | null) => void;
  resetTrigger: number;
  handOrbitRef: React.MutableRefObject<{ dTheta: number; dPhi: number }>;
  gestureCommand: GestureCommand | null;
}

const ChristmasTreeCanvas: React.FC<ChristmasTreeCanvasProps> = ({
  mode,
  polaroids,
  showPolaroids,
  focusedId,
  onSelectPolaroid,
  resetTrigger,
  handOrbitRef,
  gestureCommand,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [contextLost, setContextLost] = useState(false);

  const modeRef = useRef<TreeMode>(mode);
  const polaroidsRef = useRef<PolaroidItem[]>(polaroids);
  const showPolaroidsRef = useRef<boolean>(showPolaroids);
  const focusedIdRef = useRef<string | null>(focusedId);
  const onSelectRef = useRef(onSelectPolaroid);

  const controlsRef = useRef<OrbitControls | null>(null);
  const syncPolaroidsRef = useRef<((items: PolaroidItem[]) => void) | null>(null);
  const resetCameraRef = useRef<(() => void) | null>(null);
  const handleGestureCommandRef = useRef<
    ((type: GestureCommand['type']) => void) | null
  >(null);

  modeRef.current = mode;
  polaroidsRef.current = polaroids;
  showPolaroidsRef.current = showPolaroids;
  focusedIdRef.current = focusedId;
  onSelectRef.current = onSelectPolaroid;

  useEffect(() => {
    syncPolaroidsRef.current?.(polaroids);
  }, [polaroids]);

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.enabled = !focusedId;
    }
  }, [focusedId]);

  useEffect(() => {
    if (resetTrigger > 0) {
      resetCameraRef.current?.();
    }
  }, [resetTrigger]);

  useEffect(() => {
    if (gestureCommand && gestureCommand.seq > 0) {
      handleGestureCommandRef.current?.(gestureCommand.type);
    }
  }, [gestureCommand]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const rng = createSeededRandom(20261225);

    // ------------------------------------------------------------------------
    // 1. 場景、相機、渲染器與環境反射
    // ------------------------------------------------------------------------
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#03130d', 0.024);

    const initW = Math.max(container.clientWidth, 1);
    const initH = Math.max(container.clientHeight, 1);
    const camera = new THREE.PerspectiveCamera(40, initW / initH, 0.1, 100);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initW, initH);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const envMap = createStudioEnvironment(renderer);
    scene.environment = envMap;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const hemiLight = new THREE.HemisphereLight('#fff2cc', '#072b1e', 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#ffdfa0', 1.65);
    keyLight.position.set(5.5, 8.5, 7.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#47b385', 0.85);
    rimLight.position.set(-7.5, 4.0, -6.5);
    scene.add(rimLight);

    const starLight = new THREE.PointLight('#ffd87a', 2.4, 10, 1.8);
    starLight.position.set(0, TREE_TOP_Y + 0.55, 0);
    scene.add(starLight);

    const baseFillLight = new THREE.PointLight('#d4af37', 1.0, 9, 2);
    baseFillLight.position.set(0, TREE_BASE_Y + 1.1, 3.8);
    scene.add(baseFillLight);

    // ------------------------------------------------------------------------
    // 2. OrbitControls 與自適應鏡頭距離
    // ------------------------------------------------------------------------
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 4.6;
    controls.maxDistance = 26;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = Math.PI * 0.53;
    controls.target.set(0, 0.45, 0);
    controls.enabled = !focusedIdRef.current;
    controlsRef.current = controls;

    const onControlStart = () => {
      handOrbitRef.current.dTheta = 0;
      handOrbitRef.current.dPhi = 0;
    };
    controls.addEventListener('start', onControlStart);

    const computeIdealDistance = (aspect: number) => {
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const tanHalfV = Math.tan(vFov / 2);
      const tanHalfH = tanHalfV * Math.max(aspect, 0.35);
      const halfH = 4.45;
      const halfW = 4.05;
      return Math.max(halfH / tanHalfV, halfW / tanHalfH) * 1.1;
    };

    const placeCameraAtIdeal = (aspect: number) => {
      const dist = computeIdealDistance(aspect);
      const elevation = 0.14;
      const azimuth = 0.25;
      controls.target.set(0, 0.45, 0);
      camera.position.set(
        Math.sin(azimuth) * Math.cos(elevation) * dist,
        0.45 + Math.sin(elevation) * dist,
        Math.cos(azimuth) * Math.cos(elevation) * dist
      );
      controls.update();
    };

    placeCameraAtIdeal(initW / initH);
    resetCameraRef.current = () => {
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      handOrbitRef.current.dTheta = 0;
      handOrbitRef.current.dPhi = 0;
      placeCameraAtIdeal(w / h);
    };

    const disposables: Array<{ dispose: () => void }> = [];
    const register = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    const treeRoot = new THREE.Group();
    scene.add(treeRoot);

    // ------------------------------------------------------------------------
    // 3. 16,000 顆綠 / 金 / 暖金粒子聖誕樹
    // ------------------------------------------------------------------------
    const assembledArr = new Float32Array(TREE_PARTICLE_COUNT * 3);
    const scatteredArr = new Float32Array(TREE_PARTICLE_COUNT * 3);
    const colorArr = new Float32Array(TREE_PARTICLE_COUNT * 3);
    const sizeArr = new Float32Array(TREE_PARTICLE_COUNT);
    const phaseArr = new Float32Array(TREE_PARTICLE_COUNT);

    const paletteGreen = [
      new THREE.Color('#0c5439'),
      new THREE.Color('#136f4b'),
      new THREE.Color('#1f8d5d'),
      new THREE.Color('#093c28'),
    ];
    const paletteGold = [
      new THREE.Color('#d4af37'),
      new THREE.Color('#f2c94c'),
      new THREE.Color('#e3b84b'),
      new THREE.Color('#ffe088'),
    ];
    const paletteWarm = [new THREE.Color('#fff1c1'), new THREE.Color('#ffd373')];

    for (let i = 0; i < TREE_PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      const heightRatio = Math.pow(rng(), 1.28);
      const baseR = getTreeRadiusAtRatio(heightRatio);
      const shellWeight = 0.25 + 0.75 * Math.pow(rng(), 0.45);
      const theta = rng() * Math.PI * 2;
      const branchLobes = 7 + Math.floor((1 - heightRatio) * 5);
      const scallop = 1 + 0.08 * Math.sin(theta * branchLobes + heightRatio * 12);
      const r = baseR * shellWeight * scallop;
      const droopY = -0.18 * Math.pow(shellWeight, 1.8) * (1 - heightRatio * 0.65);

      assembledArr[i3] = Math.cos(theta) * r;
      assembledArr[i3 + 1] =
        TREE_BASE_Y + heightRatio * TREE_HEIGHT + droopY + (rng() - 0.5) * 0.11;
      assembledArr[i3 + 2] = Math.sin(theta) * r;

      const sPhi = Math.acos(2 * rng() - 1);
      const sTheta = rng() * Math.PI * 2;
      const sRadius = 3.8 + Math.pow(rng(), 0.75) * 6.8;
      scatteredArr[i3] = Math.sin(sPhi) * Math.cos(sTheta) * sRadius;
      scatteredArr[i3 + 1] = 0.5 + Math.cos(sPhi) * sRadius * 0.78;
      scatteredArr[i3 + 2] = Math.sin(sPhi) * Math.sin(sTheta) * sRadius;

      const cPick = rng();
      let c: THREE.Color;
      if (shellWeight > 0.88 && cPick > 0.55) {
        c = paletteWarm[Math.floor(rng() * paletteWarm.length)];
        sizeArr[i] = 2.6 + rng() * 3.1;
      } else if (cPick < 0.62) {
        c = paletteGreen[Math.floor(rng() * paletteGreen.length)];
        sizeArr[i] = 2.2 + rng() * 2.8;
      } else if (cPick < 0.9) {
        c = paletteGold[Math.floor(rng() * paletteGold.length)];
        sizeArr[i] = 2.4 + rng() * 3.0;
      } else {
        c = paletteWarm[Math.floor(rng() * paletteWarm.length)];
        sizeArr[i] = 2.8 + rng() * 3.6;
      }

      colorArr[i3] = c.r;
      colorArr[i3 + 1] = c.g;
      colorArr[i3 + 2] = c.b;
      phaseArr[i] = rng() * Math.PI * 2;
    }

    const treeGeo = register(new THREE.BufferGeometry());
    treeGeo.setAttribute('position', new THREE.BufferAttribute(assembledArr, 3));
    treeGeo.setAttribute('aScattered', new THREE.BufferAttribute(scatteredArr, 3));
    treeGeo.setAttribute('aColor', new THREE.BufferAttribute(colorArr, 3));
    treeGeo.setAttribute('aSize', new THREE.BufferAttribute(sizeArr, 1));
    treeGeo.setAttribute('aPhase', new THREE.BufferAttribute(phaseArr, 1));

    const treeUniforms = {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    };

    const treeMat = register(
      new THREE.ShaderMaterial({
        uniforms: treeUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute vec3 aScattered;
          attribute vec3 aColor;
          attribute float aSize;
          attribute float aPhase;

          uniform float uTime;
          uniform float uProgress;
          uniform float uPixelRatio;

          varying vec3 vColor;
          varying float vAlpha;

          void main() {
            float t = uProgress;
            float smoothT = t * t * (3.0 - 2.0 * t);

            vec3 mixedPos = mix(position, aScattered, smoothT);
            float swirl = sin(smoothT * 3.14159265) * 1.45;
            float angle = swirl * (0.4 + fract(aPhase));
            float ca = cos(angle);
            float sa = sin(angle);
            mixedPos.xz = mat2(ca, -sa, sa, ca) * mixedPos.xz;

            float drift = sin(uTime * 1.2 + aPhase) * (0.018 + 0.14 * smoothT);
            mixedPos.y += drift;

            vec4 mvPosition = modelViewMatrix * vec4(mixedPos, 1.0);
            float twinkle = 0.65 + 0.35 * sin(uTime * (2.2 + fract(aPhase) * 2.0) + aPhase * 3.0);

            vColor = aColor * (0.85 + 0.55 * twinkle);
            vAlpha = 0.62 + 0.38 * twinkle;

            gl_PointSize = clamp(aSize * uPixelRatio * (18.0 / max(-mvPosition.z, 1.2)), 1.5, 18.0);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vColor;
          varying float vAlpha;

          void main() {
            vec2 cxy = 2.0 * gl_PointCoord - 1.0;
            float r = dot(cxy, cxy);
            if (r > 1.0) discard;
            float core = smoothstep(1.0, 0.08, r);
            float spark = smoothstep(0.35, 0.0, r) * 0.55;
            gl_FragColor = vec4(vColor * (0.88 + spark), vAlpha * core);
          }
        `,
      })
    );
    treeRoot.add(new THREE.Points(treeGeo, treeMat));

    // ------------------------------------------------------------------------
    // 4. 樹幹、底座、金色螺旋燈帶
    // ------------------------------------------------------------------------
    const trunkGeo = register(new THREE.CylinderGeometry(0.18, 0.34, 1.35, 16));
    const trunkMat = register(
      new THREE.MeshStandardMaterial({
        color: '#3b2416',
        roughness: 0.9,
        metalness: 0.05,
      })
    );
    const trunkMesh = new THREE.Mesh(trunkGeo, trunkMat);
    trunkMesh.position.set(0, TREE_BASE_Y + 0.35, 0);
    treeRoot.add(trunkMesh);

    const baseDiscGeo = register(new THREE.RingGeometry(0.4, 3.65, 64));
    const baseDiscMat = register(
      new THREE.MeshBasicMaterial({
        color: '#1b503c',
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
      })
    );
    const baseDisc = new THREE.Mesh(baseDiscGeo, baseDiscMat);
    baseDisc.rotation.x = -Math.PI / 2;
    baseDisc.position.y = TREE_BASE_Y - 0.04;
    treeRoot.add(baseDisc);

    const goldRingGeo = register(new THREE.TorusGeometry(3.58, 0.018, 12, 96));
    const goldRingMat = register(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.2, 0.95, 0.4),
        transparent: true,
        opacity: 0.55,
      })
    );
    const goldRing = new THREE.Mesh(goldRingGeo, goldRingMat);
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = TREE_BASE_Y - 0.03;
    treeRoot.add(goldRing);

    const spiralGroup = new THREE.Group();
    treeRoot.add(spiralGroup);

    const spiralPoints: THREE.Vector3[] = [];
    for (let i = 0; i <= 220; i++) {
      const t = i / 220;
      const ratio = 0.03 + t * 0.93;
      const radius = getTreeRadiusAtRatio(ratio) + 0.14;
      const angle = t * 5.1 * Math.PI * 2;
      spiralPoints.push(
        new THREE.Vector3(
          Math.cos(angle) * radius,
          TREE_BASE_Y + ratio * TREE_HEIGHT,
          Math.sin(angle) * radius
        )
      );
    }

    const spiralCurve = new THREE.CatmullRomCurve3(spiralPoints);
    const spiralTubeGeo = register(new THREE.TubeGeometry(spiralCurve, 260, 0.022, 8, false));
    const spiralTubeMat = register(
      new THREE.MeshStandardMaterial({
        color: '#e5be57',
        emissive: new THREE.Color('#ffcf6b'),
        emissiveIntensity: 1.05,
        metalness: 0.85,
        roughness: 0.25,
      })
    );
    spiralGroup.add(new THREE.Mesh(spiralTubeGeo, spiralTubeMat));

    const bulbGeo = register(new THREE.SphereGeometry(0.048, 10, 10));
    const bulbMatWarm = register(
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.48, 0.65) })
    );
    const bulbMatIvory = register(
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.85, 1.72, 1.35) })
    );
    const bulbs: Array<{
      mesh: THREE.Mesh;
      basePos: THREE.Vector3;
      scatterPos: THREE.Vector3;
      phase: number;
    }> = [];
    for (let i = 0; i < 132; i++) {
      const pt = spiralCurve.getPoint(i / 131);
      const bulb = new THREE.Mesh(bulbGeo, i % 3 === 0 ? bulbMatIvory : bulbMatWarm);
      bulb.position.copy(pt);
      const sPos = pt.clone().normalize().multiplyScalar(4.8 + rng() * 4.5);
      sPos.y += (rng() - 0.5) * 2.5;
      bulbs.push({ mesh: bulb, basePos: pt.clone(), scatterPos: sPos, phase: rng() * Math.PI * 2 });
      spiralGroup.add(bulb);
    }

    // ------------------------------------------------------------------------
    // 5. 反光金屬彩球與絲帶禮物盒
    // ------------------------------------------------------------------------
    interface AnimatedProp {
      obj: THREE.Object3D;
      basePos: THREE.Vector3;
      scatterPos: THREE.Vector3;
      baseRot: THREE.Euler;
      rotSpeed: THREE.Vector3;
    }
    const animatedProps: AnimatedProp[] = [];

    const ornamentGeo = register(new THREE.SphereGeometry(1, 24, 24));
    const ornamentCapGeo = register(new THREE.CylinderGeometry(0.28, 0.34, 0.25, 10));
    const capMat = register(
      new THREE.MeshStandardMaterial({
        color: '#d4af37',
        metalness: 0.94,
        roughness: 0.18,
      })
    );
    const ornamentMats = ['#9c1c2c', '#e5c15d', '#1c7c56', '#c27b48', '#f0e4cd'].map((hex) =>
      register(
        new THREE.MeshStandardMaterial({
          color: hex,
          metalness: 0.92,
          roughness: 0.14,
          envMapIntensity: 1.45,
        })
      )
    );

    for (let i = 0; i < 52; i++) {
      const ratio = 0.08 + rng() * 0.78;
      const r = getTreeRadiusAtRatio(ratio) * (0.86 + rng() * 0.14);
      const angle = rng() * Math.PI * 2;
      const x = Math.cos(angle) * r;
      const y = TREE_BASE_Y + ratio * TREE_HEIGHT;
      const z = Math.sin(angle) * r;
      const scale = 0.115 + rng() * 0.09;

      const orbGroup = new THREE.Group();
      orbGroup.add(new THREE.Mesh(ornamentGeo, ornamentMats[i % ornamentMats.length]));
      const cap = new THREE.Mesh(ornamentCapGeo, capMat);
      cap.position.y = 1.02;
      orbGroup.add(cap);
      orbGroup.position.set(x, y, z);
      orbGroup.scale.setScalar(scale);
      treeRoot.add(orbGroup);

      const sPos = new THREE.Vector3(x, y, z).normalize().multiplyScalar(4.4 + rng() * 4.8);
      sPos.y += (rng() - 0.5) * 2.4;

      animatedProps.push({
        obj: orbGroup,
        basePos: new THREE.Vector3(x, y, z),
        scatterPos: sPos,
        baseRot: new THREE.Euler(0, rng() * Math.PI * 2, 0),
        rotSpeed: new THREE.Vector3(rng() * 0.5, rng() * 0.8, rng() * 0.4),
      });
    }

    const giftColors = [
      { box: '#7a1925', ribbon: '#e6be5c' },
      { box: '#144c37', ribbon: '#f0cf7b' },
      { box: '#efe4cf', ribbon: '#8f1d2c' },
      { box: '#2a2219', ribbon: '#e2b84a' },
      { box: '#8e2430', ribbon: '#f4e3b8' },
      { box: '#185b43', ribbon: '#d4af37' },
    ];
    const ribbonUnitGeo = register(new THREE.BoxGeometry(1, 1, 1));
    const bowLoopGeo = register(new THREE.TorusGeometry(0.14, 0.042, 10, 20));

    for (let i = 0; i < 12; i++) {
      const palette = giftColors[i % giftColors.length];
      const angle = (i / 12) * Math.PI * 2 + (rng() - 0.5) * 0.25;
      const dist = 1.65 + rng() * 1.48;
      const w = 0.48 + rng() * 0.34;
      const h = 0.36 + rng() * 0.32;
      const d = 0.48 + rng() * 0.34;

      const boxGroup = new THREE.Group();
      const boxGeo = register(new THREE.BoxGeometry(w, h, d));
      const boxMat = register(
        new THREE.MeshStandardMaterial({ color: palette.box, roughness: 0.52, metalness: 0.16 })
      );
      const ribMat = register(
        new THREE.MeshStandardMaterial({ color: palette.ribbon, roughness: 0.26, metalness: 0.82 })
      );
      boxGroup.add(new THREE.Mesh(boxGeo, boxMat));

      const ribX = new THREE.Mesh(ribbonUnitGeo, ribMat);
      ribX.scale.set(w + 0.025, h + 0.022, Math.min(w, d) * 0.16);
      boxGroup.add(ribX);

      const ribZ = new THREE.Mesh(ribbonUnitGeo, ribMat);
      ribZ.scale.set(Math.min(w, d) * 0.16, h + 0.022, d + 0.025);
      boxGroup.add(ribZ);

      const bowLeft = new THREE.Mesh(bowLoopGeo, ribMat);
      bowLeft.position.set(-0.11, h / 2 + 0.08, 0);
      bowLeft.rotation.set(0.25, 0, 0.55);
      boxGroup.add(bowLeft);

      const bowRight = new THREE.Mesh(bowLoopGeo, ribMat);
      bowRight.position.set(0.11, h / 2 + 0.08, 0);
      bowRight.rotation.set(-0.25, 0, -0.55);
      boxGroup.add(bowRight);

      const basePos = new THREE.Vector3(
        Math.cos(angle) * dist,
        TREE_BASE_Y + h / 2 - 0.02,
        Math.sin(angle) * dist
      );
      const baseRot = new THREE.Euler(0, rng() * Math.PI * 2, 0);
      boxGroup.position.copy(basePos);
      boxGroup.rotation.copy(baseRot);
      treeRoot.add(boxGroup);

      animatedProps.push({
        obj: boxGroup,
        basePos,
        scatterPos: new THREE.Vector3(
          Math.cos(angle) * (5.2 + rng() * 2.5),
          -2.6 + (rng() - 0.5) * 3.8,
          Math.sin(angle) * (5.2 + rng() * 2.5)
        ),
        baseRot,
        rotSpeed: new THREE.Vector3(0.25 + rng() * 0.3, 0.35 + rng() * 0.4, 0.15),
      });
    }

    // ------------------------------------------------------------------------
    // 6. 樹頂發光立體五角星 & 漂浮星塵
    // ------------------------------------------------------------------------
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.52 : 0.22;
      const a = (i * Math.PI) / 5 + Math.PI / 2;
      if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    starShape.closePath();

    const starGeo = register(
      new THREE.ExtrudeGeometry(starShape, {
        depth: 0.14,
        bevelEnabled: true,
        bevelThickness: 0.055,
        bevelSize: 0.045,
        bevelSegments: 3,
      })
    );
    starGeo.center();

    const starMat = register(
      new THREE.MeshStandardMaterial({
        color: '#ffe89c',
        emissive: new THREE.Color('#ffcf5e'),
        emissiveIntensity: 1.55,
        metalness: 0.86,
        roughness: 0.16,
      })
    );

    const starGroup = new THREE.Group();
    const starMesh = new THREE.Mesh(starGeo, starMat);
    starGroup.add(starMesh);

    const starHaloGeo = register(new THREE.TorusGeometry(0.68, 0.015, 10, 48));
    const starHaloMat = register(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.5, 1.25, 0.55),
        transparent: true,
        opacity: 0.52,
      })
    );
    const starHalo = new THREE.Mesh(starHaloGeo, starHaloMat);
    starGroup.add(starHalo);

    const starBasePos = new THREE.Vector3(0, TREE_TOP_Y + 0.34, 0);
    starGroup.position.copy(starBasePos);
    treeRoot.add(starGroup);

    const dustPos = new Float32Array(STARDUST_COUNT * 3);
    const dustPhase = new Float32Array(STARDUST_COUNT);
    for (let i = 0; i < STARDUST_COUNT; i++) {
      const r = 3.2 + rng() * 6.8;
      const theta = rng() * Math.PI * 2;
      dustPos[i * 3] = Math.cos(theta) * r;
      dustPos[i * 3 + 1] = -3.6 + rng() * 8.6;
      dustPos[i * 3 + 2] = Math.sin(theta) * r;
      dustPhase[i] = rng() * Math.PI * 2;
    }
    const dustGeo = register(new THREE.BufferGeometry());
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(dustPhase, 1));
    const dustUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    };
    const dustMat = register(
      new THREE.ShaderMaterial({
        uniforms: dustUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute float aPhase;
          uniform float uTime;
          uniform float uPixelRatio;
          varying float vAlpha;
          void main() {
            vec3 p = position;
            p.y += sin(uTime * 0.45 + aPhase) * 0.38;
            p.x += cos(uTime * 0.3 + aPhase * 1.4) * 0.22;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vAlpha = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * 1.6 + aPhase * 2.5), 2.0);
            gl_PointSize = clamp(2.6 * uPixelRatio * (18.0 / max(-mv.z, 1.2)), 1.5, 9.0);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          varying float vAlpha;
          void main() {
            vec2 cxy = 2.0 * gl_PointCoord - 1.0;
            float r = dot(cxy, cxy);
            if (r > 1.0) discard;
            float soft = smoothstep(1.0, 0.0, r);
            gl_FragColor = vec4(1.35, 1.08, 0.52, vAlpha * soft * 0.85);
          }
        `,
      })
    );
    scene.add(new THREE.Points(dustGeo, dustMat));

    // ------------------------------------------------------------------------
    // 7. 動態拍立得照片卡片管理器（支援 1～30 張動態新增 / 移除 / 更新）
    // ------------------------------------------------------------------------
    interface CardHandle {
      id: string;
      group: THREE.Group;
      canvas: HTMLCanvasElement;
      texture: THREE.CanvasTexture;
      frontMat: THREE.MeshStandardMaterial;
      basePos: THREE.Vector3;
      baseQuat: THREE.Quaternion;
      scatterPos: THREE.Vector3;
      scatterQuat: THREE.Quaternion;
      phase: number;
      loadToken: number;
      lastImgUrl: string;
      lastCaption: string;
      lastDate: string;
    }

    const cardBodyGeo = register(new THREE.BoxGeometry(CARD_WIDTH, CARD_HEIGHT, CARD_DEPTH));
    const cardFaceGeo = register(new THREE.PlaneGeometry(CARD_WIDTH - 0.012, CARD_HEIGHT - 0.012));
    const clipWoodGeo = register(new THREE.BoxGeometry(0.068, 0.155, 0.028));
    const clipSpringGeo = register(new THREE.TorusGeometry(0.022, 0.007, 8, 16));

    const cardPaperMat = register(
      new THREE.MeshStandardMaterial({ color: '#ede3ce', roughness: 0.82, metalness: 0.02 })
    );
    const woodMat = register(
      new THREE.MeshStandardMaterial({ color: '#a87849', roughness: 0.72, metalness: 0.04 })
    );
    const springMat = register(
      new THREE.MeshStandardMaterial({ color: '#c9a653', roughness: 0.3, metalness: 0.88 })
    );

    const cardMap = new Map<string, CardHandle>();
    let cardOrder: CardHandle[] = [];
    let pickableMeshes: THREE.Object3D[] = [];
    const lookHelper = new THREE.Object3D();
    const maxAnisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);

    const disposeCard = (card: CardHandle) => {
      scene.remove(card.group);
      card.texture.dispose();
      card.frontMat.dispose();
    };

    const createCardHandle = (item: PolaroidItem, idx: number): CardHandle => {
      const group = new THREE.Group();
      const canvas = document.createElement('canvas');
      canvas.width = 448;
      canvas.height = 546;
      renderPolaroidFrontCanvas(canvas, null, item.caption, item.dateLabel);

      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = maxAnisotropy;

      const frontMat = new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.78,
        metalness: 0.0,
        emissive: new THREE.Color('#ffffff'),
        emissiveMap: texture,
        emissiveIntensity: 0.28,
      });

      const bodyMesh = new THREE.Mesh(cardBodyGeo, cardPaperMat);
      bodyMesh.userData.polaroidId = item.id;
      group.add(bodyMesh);

      const frontMesh = new THREE.Mesh(cardFaceGeo, frontMat);
      frontMesh.position.z = CARD_DEPTH / 2 + 0.002;
      frontMesh.userData.polaroidId = item.id;
      group.add(frontMesh);

      // 立體木質夾子
      const clipFront = new THREE.Mesh(clipWoodGeo, woodMat);
      clipFront.position.set(0, CARD_HEIGHT / 2 + 0.028, 0.015);
      clipFront.rotation.x = -0.05;
      clipFront.userData.polaroidId = item.id;
      group.add(clipFront);

      const clipBack = new THREE.Mesh(clipWoodGeo, woodMat);
      clipBack.position.set(0, CARD_HEIGHT / 2 + 0.028, -0.015);
      clipBack.rotation.x = 0.05;
      group.add(clipBack);

      const clipSpring = new THREE.Mesh(clipSpringGeo, springMat);
      clipSpring.position.set(0, CARD_HEIGHT / 2 + 0.036, 0);
      clipSpring.rotation.y = Math.PI / 2;
      group.add(clipSpring);

      scene.add(group);

      return {
        id: item.id,
        group,
        canvas,
        texture,
        frontMat,
        basePos: new THREE.Vector3(),
        baseQuat: new THREE.Quaternion(),
        scatterPos: new THREE.Vector3(),
        scatterQuat: new THREE.Quaternion(),
        phase: idx * 0.65,
        loadToken: 0,
        lastImgUrl: '',
        lastCaption: '',
        lastDate: '',
      };
    };

    const syncPolaroids = (items: PolaroidItem[]) => {
      const clampedItems = items.slice(0, MAX_POLAROIDS);
      const validIds = new Set(clampedItems.map((it) => it.id));

      // 移除已被刪除的卡片並釋放貼圖資源
      for (const [id, handle] of cardMap.entries()) {
        if (!validIds.has(id)) {
          disposeCard(handle);
          cardMap.delete(id);
        }
      }

      const nextOrder: CardHandle[] = [];
      const nextPickables: THREE.Object3D[] = [];
      const total = clampedItems.length;

      clampedItems.forEach((item, idx) => {
        let card = cardMap.get(item.id);
        const isNew = !card;
        if (!card) {
          card = createCardHandle(item, idx);
          cardMap.set(item.id, card);
        }

        // 重新計算黃金角空間位置（增刪照片後自動維持均勻對稱）
        const slot = computePolaroidSlotLayout(idx, total);
        const radius = getTreeRadiusAtRatio(slot.heightRatio) + 0.34;
        const y = TREE_BASE_Y + slot.heightRatio * TREE_HEIGHT;
        card.basePos.set(Math.cos(slot.angle) * radius, y, Math.sin(slot.angle) * radius);

        lookHelper.position.copy(card.basePos);
        lookHelper.lookAt(card.basePos.x * 2.4, y + 0.55, card.basePos.z * 2.4);
        lookHelper.rotateZ(slot.tiltZ);
        card.baseQuat.copy(lookHelper.quaternion);

        card.scatterPos.set(...slot.scatterPos);
        lookHelper.position.copy(card.scatterPos);
        lookHelper.lookAt(0, card.scatterPos.y, 0);
        lookHelper.rotateY(Math.PI);
        lookHelper.rotateZ(slot.tiltZ * 1.5);
        card.scatterQuat.copy(lookHelper.quaternion);
        card.phase = idx * 0.65;

        if (isNew) {
          card.group.position.copy(card.basePos);
          card.group.quaternion.copy(card.baseQuat);
        }

        // 僅在圖片、說明或日期變更時重繪貼圖
        if (
          item.imageDataUrl !== card.lastImgUrl ||
          item.caption !== card.lastCaption ||
          item.dateLabel !== card.lastDate
        ) {
          card.lastImgUrl = item.imageDataUrl;
          card.lastCaption = item.caption;
          card.lastDate = item.dateLabel;
          const token = ++card.loadToken;
          const targetCard = card;

          // const img = new Image();
          // img.onload = () => {
          //   if (targetCard.loadToken !== token) return;
          //   renderPolaroidFrontCanvas(targetCard.canvas, img, item.caption, item.dateLabel);
          //   targetCard.texture.needsUpdate = true;
          // };
          // img.onerror = () => {
          //   if (targetCard.loadToken !== token) return;
          //   renderPolaroidFrontCanvas(targetCard.canvas, null, item.caption, item.dateLabel);
          //   targetCard.texture.needsUpdate = true;
          // };
          // img.src = item.imageDataUrl;


          const presetIdx = MILESTONE_PRESETS.findIndex((p) => p.id === item.id);
          const fallbackOrder = presetIdx >= 0 ? presetIdx + 1 : idx + 1;

          const img = new Image();
          img.onload = () => {
            if (targetCard.loadToken !== token) return;
            renderPolaroidFrontCanvas(targetCard.canvas, img, item.caption, item.dateLabel);
            targetCard.texture.needsUpdate = true;
          };
          img.onerror = () => {
            if (targetCard.loadToken !== token) return;
            const artworkUrl = createMilestoneArtworkDataUrl(
              fallbackOrder,
              item.dateLabel,
              item.caption,
              item.theme,
              fallbackOrder
            );
            const artworkImg = new Image();
            artworkImg.onload = () => {
              if (targetCard.loadToken !== token) return;
              renderPolaroidFrontCanvas(targetCard.canvas, artworkImg, item.caption, item.dateLabel);
              targetCard.texture.needsUpdate = true;
            };
            artworkImg.src = artworkUrl;
          };
          img.src = item.imageDataUrl;
        }

        nextOrder.push(card);
        card.group.children.forEach((child) => {
          if (child.userData.polaroidId) nextPickables.push(child);
        });
      });

      cardOrder = nextOrder;
      pickableMeshes = nextPickables;
    };

    syncPolaroids(polaroidsRef.current);
    syncPolaroidsRef.current = syncPolaroids;

    const pickFrontMostPolaroidId = (): string | null => {
      if (!showPolaroidsRef.current || cardOrder.length === 0) return null;
      const camDir = new THREE.Vector3()
        .subVectors(camera.position, controls.target)
        .normalize();
      const cardDir = new THREE.Vector3();
      let bestId: string | null = null;
      let bestDot = -Infinity;
      for (const card of cardOrder) {
        if (!card.group.visible) continue;
        cardDir.subVectors(card.group.position, controls.target).normalize();
        const dot = cardDir.dot(camDir);
        if (dot > bestDot) {
          bestDot = dot;
          bestId = card.id;
        }
      }
      return bestId ?? cardOrder[0].id;
    };

    handleGestureCommandRef.current = (type) => {
      if (!showPolaroidsRef.current || cardOrder.length === 0) return;
      if (type === 'focus_front') {
        if (focusedIdRef.current) {
          onSelectRef.current(null);
        } else {
          const frontId = pickFrontMostPolaroidId();
          if (frontId) onSelectRef.current(frontId);
        }
      } else if (type === 'next_polaroid' || type === 'prev_polaroid') {
        const curIdx = focusedIdRef.current
          ? cardOrder.findIndex((c) => c.id === focusedIdRef.current)
          : -1;
        if (curIdx >= 0) {
          const delta = type === 'next_polaroid' ? 1 : -1;
          const nextIdx = (curIdx + delta + cardOrder.length) % cardOrder.length;
          onSelectRef.current(cardOrder[nextIdx].id);
        } else {
          const frontId = pickFrontMostPolaroidId();
          if (frontId) onSelectRef.current(frontId);
        }
      }
    };

    // ------------------------------------------------------------------------
    // 8. 後期處理管線（Bloom + ACES Filmic + 暗角）
    // ------------------------------------------------------------------------
    const useHalfFloat = renderer.capabilities.isWebGL2;
    const composerRT = register(
      new THREE.WebGLRenderTarget(initW, initH, {
        type: useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
        samples: useHalfFloat ? 2 : 0,
      })
    );
    const composer = new EffectComposer(renderer, composerRT);
    composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    composer.setSize(initW, initH);

    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(initW, initH),
      0.44,
      0.55,
      0.92
    );
    composer.addPass(bloomPass);
    composer.addPass(new ShaderPass(VIGNETTE_TONEMAP_SHADER));

    // ------------------------------------------------------------------------
    // 9. 互動 Raycasting
    // ------------------------------------------------------------------------
    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();
    let hoveredId: string | null = null;
    let downX = 0;
    let downY = 0;

    const pickPolaroidId = (event: PointerEvent): string | null => {
      if (!showPolaroidsRef.current || pickableMeshes.length === 0) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(pickableMeshes, false);
      for (const hit of hits) {
        const pid = hit.object.userData.polaroidId as string | undefined;
        if (pid) return pid;
      }
      return null;
    };

    const onPointerMove = (e: PointerEvent) => {
      const pid = pickPolaroidId(e);
      hoveredId = pid;
      renderer.domElement.style.cursor = pid ? 'pointer' : 'grab';
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 7) return;
      const pid = pickPolaroidId(e);
      if (pid) {
        onSelectRef.current(focusedIdRef.current === pid ? null : pid);
      } else if (focusedIdRef.current) {
        onSelectRef.current(null);
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // ------------------------------------------------------------------------
    // 10. 響應式畫布縮放
    // ------------------------------------------------------------------------
    let lastAspect = initW / initH;
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(Math.round(entry.contentRect.width), 1);
      const h = Math.max(Math.round(entry.contentRect.height), 1);
      const newAspect = w / h;

      camera.aspect = newAspect;
      camera.updateProjectionMatrix();

      const pr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(pr);
      renderer.setSize(w, h);
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      bloomPass.resolution.set(w, h);
      treeUniforms.uPixelRatio.value = pr;
      dustUniforms.uPixelRatio.value = pr;

      if (Math.abs(newAspect - lastAspect) > 0.14 && !focusedIdRef.current) {
        placeCameraAtIdeal(newAspect);
      }
      lastAspect = newAspect;
    });
    resizeObserver.observe(container);

    // ------------------------------------------------------------------------
    // 11. 動畫主迴圈
    // ------------------------------------------------------------------------
    const clock = new THREE.Clock();
    const tmpCamDir = new THREE.Vector3();
    const tmpLocalPos = new THREE.Vector3();
    const tmpTargetPos = new THREE.Vector3();
    const tmpTargetQuat = new THREE.Quaternion();
    const tmpTargetScale = new THREE.Vector3();
    const tmpSwayEuler = new THREE.Euler();
    const tmpSwayQuat = new THREE.Quaternion();
    const tmpOrbitOffset = new THREE.Vector3();
    const tmpSpherical = new THREE.Spherical();
    const starScatterPos = new THREE.Vector3(0, 5.2, -1.6);

    let progress = 0;
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      const targetProgress = modeRef.current === 'scattered' ? 1 : 0;
      progress = THREE.MathUtils.lerp(progress, targetProgress, 1 - Math.exp(-3.4 * delta));
      const smoothP = progress * progress * (3 - 2 * progress);

      treeUniforms.uTime.value = elapsed;
      treeUniforms.uProgress.value = progress;
      dustUniforms.uTime.value = elapsed;

      if (smoothP < 0.2 && !focusedIdRef.current) {
        treeRoot.rotation.y += delta * 0.055;
      }

      spiralTubeMat.opacity = 1 - smoothP * 0.85;
      spiralTubeMat.transparent = smoothP > 0.02;
      baseDiscMat.opacity = 0.28 * (1 - smoothP * 0.88);
      goldRingMat.opacity = 0.55 * (1 - smoothP * 0.88);

      for (const b of bulbs) {
        b.mesh.position.lerpVectors(b.basePos, b.scatterPos, smoothP);
        b.mesh.scale.setScalar(0.72 + 0.36 * Math.sin(elapsed * 2.8 + b.phase));
      }

      for (const prop of animatedProps) {
        prop.obj.position.lerpVectors(prop.basePos, prop.scatterPos, smoothP);
        if (smoothP > 0.05) {
          prop.obj.rotation.x += prop.rotSpeed.x * delta * smoothP;
          prop.obj.rotation.y += prop.rotSpeed.y * delta * smoothP;
          prop.obj.rotation.z += prop.rotSpeed.z * delta * smoothP;
        } else {
          prop.obj.rotation.x = THREE.MathUtils.lerp(prop.obj.rotation.x, prop.baseRot.x, delta * 4);
          prop.obj.rotation.y = THREE.MathUtils.lerp(prop.obj.rotation.y, prop.baseRot.y, delta * 4);
          prop.obj.rotation.z = THREE.MathUtils.lerp(prop.obj.rotation.z, prop.baseRot.z, delta * 4);
        }
      }

      starGroup.position.lerpVectors(starBasePos, starScatterPos, smoothP);
      starMesh.rotation.y = elapsed * 0.55;
      starHalo.rotation.x = Math.PI * 0.32 + Math.sin(elapsed * 0.8) * 0.25;
      starHalo.rotation.y = -elapsed * 0.4;
      starMat.emissiveIntensity = 1.45 + 0.28 * Math.sin(elapsed * 2.3);
      starLight.intensity = 2.2 + 0.45 * Math.sin(elapsed * 2.3);

      const activeFocusedId = focusedIdRef.current;
      const isVisible = showPolaroidsRef.current;
      const treeQuat = treeRoot.quaternion;

      for (const card of cardOrder) {
        const isFocused = activeFocusedId === card.id;
        const isHovered = hoveredId === card.id && !activeFocusedId;

        if (isFocused && isVisible) {
          camera.getWorldDirection(tmpCamDir);
          const vFovRad = THREE.MathUtils.degToRad(camera.fov);
          const tanV = Math.tan(vFovRad / 2);
          const tanH = tanV * camera.aspect;
          const distForH = (CARD_HEIGHT * 0.5) / (tanV * 0.31);
          const distForW = (CARD_WIDTH * 0.5) / (tanH * 0.36);
          const focusDist = THREE.MathUtils.clamp(Math.max(distForH, distForW), 1.35, 5.2);

          tmpTargetPos.copy(camera.position).addScaledVector(tmpCamDir, focusDist);
          tmpTargetQuat.copy(camera.quaternion);
          tmpTargetScale.setScalar(1.0);
        } else {
          tmpLocalPos.lerpVectors(card.basePos, card.scatterPos, smoothP);
          tmpLocalPos.applyQuaternion(treeQuat);
          tmpLocalPos.y += Math.sin(elapsed * 1.1 + card.phase) * (0.03 + 0.075 * smoothP);
          tmpTargetPos.copy(tmpLocalPos);

          tmpTargetQuat.copy(card.baseQuat).slerp(card.scatterQuat, smoothP);
          tmpTargetQuat.premultiply(treeQuat);

          tmpSwayEuler.set(
            Math.sin(elapsed * 0.8 + card.phase) * 0.025,
            Math.cos(elapsed * 0.65 + card.phase) * 0.03,
            Math.sin(elapsed * 0.9 + card.phase) * 0.022
          );
          tmpSwayQuat.setFromEuler(tmpSwayEuler);
          tmpTargetQuat.multiply(tmpSwayQuat);

          tmpTargetScale.setScalar(isVisible ? (isHovered ? 1.24 : 1.0) : 0.001);
        }

        const lerpAlpha = 1 - Math.exp(-(isFocused ? 8.5 : 6.2) * delta);
        card.group.position.lerp(tmpTargetPos, lerpAlpha);
        card.group.quaternion.slerp(tmpTargetQuat, lerpAlpha);
        card.group.scale.lerp(tmpTargetScale, lerpAlpha);
        card.group.visible = isVisible || card.group.scale.x > 0.02;
      }

      if (controls.enabled) {
        const pendingTheta = handOrbitRef.current.dTheta;
        const pendingPhi = handOrbitRef.current.dPhi;
        if (Math.abs(pendingTheta) > 0.0001 || Math.abs(pendingPhi) > 0.0001) {
          const stepFactor = 1 - Math.exp(-12 * delta);
          const applyTheta = pendingTheta * stepFactor;
          const applyPhi = pendingPhi * stepFactor;
          handOrbitRef.current.dTheta -= applyTheta;
          handOrbitRef.current.dPhi -= applyPhi;

          tmpOrbitOffset.subVectors(camera.position, controls.target);
          tmpSpherical.setFromVector3(tmpOrbitOffset);
          tmpSpherical.theta -= applyTheta;
          tmpSpherical.phi = THREE.MathUtils.clamp(
            tmpSpherical.phi - applyPhi,
            controls.minPolarAngle + 0.04,
            controls.maxPolarAngle - 0.04
          );
          tmpOrbitOffset.setFromSpherical(tmpSpherical);
          camera.position.copy(controls.target).add(tmpOrbitOffset);
        }
        controls.update();
      } else {
        handOrbitRef.current.dTheta = 0;
        handOrbitRef.current.dPhi = 0;
      }

      composer.render();
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      syncPolaroidsRef.current = null;
      resetCameraRef.current = null;
      handleGestureCommandRef.current = null;
      controlsRef.current = null;

      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      resizeObserver.disconnect();

      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      cardMap.forEach((card) => disposeCard(card));
      cardMap.clear();

      disposables.forEach((d) => {
        try {
          d.dispose();
        } catch {
          // 忽略重複釋放
        }
      });
      envMap.dispose();
      composer.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [handOrbitRef]);

  return (
    <div ref={containerRef} className="relative h-full w-full touch-none">
      {contextLost && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#03110c]/80 text-sm tracking-wider text-[#f4e4bd]">
          WebGL 圖形上下文中斷，正在嘗試恢復…
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 左側攝像頭區域組件（極簡設計 + MediaPipe 手勢追蹤）
// ============================================================================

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

const CameraPane: React.FC<CameraPaneProps> = ({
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
      if (rect) {
        setPaneSize({ width: Math.max(rect.width, 1), height: Math.max(rect.height, 1) });
      }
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
        // 忽略清理異常
      }
      landmarkerRef.current = null;
    }
    const canvas = overlayCanvasRef.current;
    if (canvas) {
      canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    }
    updateTrackingState({ status: 'idle', gesture: 'none', handDetected: false });
  }, [updateTrackingState]);

  const stopStream = useCallback(() => {
    sessionIdRef.current += 1;
    stopHandTracking();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setActive(false);
  }, [stopHandTracking]);

  const startHandTracking = useCallback(
    async (sessionId: number) => {
      updateTrackingState({ status: 'loading', gesture: 'none', handDetected: false });
      try {
        // @ts-ignore - 動態載入瀏覽器原生 ESM 版 MediaPipe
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

          if (stableGesture === 'fist') {
            if (now - (lastActionTime.fist ?? 0) > 600) {
              lastActionTime.fist = now;
              onGestureActionRef.current('fist');
            }
          } else if (stableGesture === 'open_palm') {
            if (now - (lastActionTime.open_palm ?? 0) > 600) {
              lastActionTime.open_palm = now;
              onGestureActionRef.current('open_palm');
            }
          } else if (stableGesture === 'pinch') {
            if (!pinchLatched && now - (lastActionTime.pinch ?? 0) > 950) {
              pinchLatched = true;
              lastActionTime.pinch = now;
              onGestureActionRef.current('pinch');
            }
          } else if (stableGesture === 'victory') {
            if (!victoryLatched && now - (lastActionTime.victory ?? 0) > 950) {
              victoryLatched = true;
              lastActionTime.victory = now;
              onGestureActionRef.current('victory');
            }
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
            updateTrackingState({
              status: 'ready',
              gesture: stableGesture,
              handDetected: true,
            });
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

  useEffect(() => {
    return () => stopStream();
  }, [stopStream]);

  const handleCycleAspect = () => {
    setAspectMode((prev) => ASPECT_CYCLE[(ASPECT_CYCLE.indexOf(prev) + 1) % ASPECT_CYCLE.length]);
  };

  return (
    <aside
      ref={paneRef}
      className="absolute bottom-6 left-6 z-30 flex h-[150px] w-[200px] items-center justify-center overflow-hidden rounded-xl border border-[#d4af37]/45 bg-[radial-gradient(circle_at_50%_45%,#082319_0%,#03100b_70%,#010604_100%)] shadow-[0_12px_36px_rgba(0,0,0,0.65)] backdrop-blur-md sm:bottom-7 sm:left-8 sm:h-[180px] sm:w-[240px]"
    >
      <div
        style={videoBoxStyle}
        className={`relative overflow-hidden ${active ? 'block' : 'hidden'} ${
          aspectMode === 'cover'
            ? ''
            : 'rounded-md border border-[#d4af37]/40 shadow-[0_12px_36px_rgba(0,0,0,0.55)]'
        }`}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="h-full w-full -scale-x-100 object-cover"
        />
        <canvas
          ref={overlayCanvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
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
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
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

// ============================================================================
// 拍立得照片編輯器視窗（支援最多 30 張、批量匯入與 Google Drive API 同步）
// ============================================================================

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

const PhotoEditorModal: React.FC<PhotoEditorModalProps> = ({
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
        {/* 頂部標題欄 */}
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

        {/* 操作與匯入工具列 */}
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
                  const files = Array.from(e.target.files ?? []).filter((f) =>
                    f.type.startsWith('image/')
                  );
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
                    filterMode === key
                      ? 'bg-[#d4af37] font-medium text-[#051a12]'
                      : 'text-[#bfb191] hover:text-[#f4e4bd]'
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

        {/* Google Drive API 同步展開面板 */}
        {drivePanelOpen && (
          <div className="border-b border-[#d4af37]/25 bg-[#072017] px-5 py-3 text-[11px] text-[#dfd1ad]">
            <p className="leading-relaxed text-[#cbbd9f]">
              若該 Google Drive 資料夾已設為「知道連結的任何人均可檢視」，請填入你的 Google Drive API v3 金鑰以直接下載最多 30 張原圖至瀏覽器本地（金鑰不會儲存或上傳至任何第三方伺服器）：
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

        {/* 提示條 */}
        {notice && (
          <div className="border-b border-amber-400/25 bg-amber-950/45 px-5 py-2 text-xs text-amber-200">
            {notice}
          </div>
        )}

        {/* 30 張拍立得緊湊網格 */}
        <div className="grid flex-1 grid-cols-2 gap-3.5 overflow-y-auto p-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filteredItems.map(({ item, idx }) => {
            const isPreset = MILESTONE_PRESETS.some((p) => p.id === item.id);
            return (
              <div
                key={item.id}
                className="flex flex-col rounded-xl border border-[#d4af37]/25 bg-[#04140e]/85 p-2.5"
              >
                <div className="relative aspect-square w-full overflow-hidden rounded-md border border-[#f5e8cc]/20 bg-[#11241c]">
                  <img
                    src={item.imageDataUrl}
                    alt={item.caption}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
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

// ============================================================================
// 主應用程式
// ============================================================================

export default function App() {
  const [mode, setMode] = useState<TreeMode>('assembled');
  const [polaroids, setPolaroids] = useState<PolaroidItem[]>(() => buildDefaultPolaroids());
  const [showPolaroids, setShowPolaroids] = useState(true);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorNotice, setEditorNotice] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [resetTrigger, setResetTrigger] = useState(0);
  const [gestureUi, setGestureUi] = useState<GestureUiState>({
    status: 'idle',
    gesture: 'none',
    handDetected: false,
  });
  const [gestureCommand, setGestureCommand] = useState<GestureCommand | null>(null);
  const handOrbitRef = useRef({ dTheta: 0, dPhi: 0 });
  const hydratedRef = useRef(false);

  // 啟動時非同步自 IndexedDB 還原用戶曾匯入或編輯過的 30 張照片
  useEffect(() => {
    let alive = true;
    void loadPolaroidsAsync().then((saved) => {
      if (!alive) return;
      hydratedRef.current = true;
      if (saved && saved.length > 0) {
        setPolaroids(saved);
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  const focusedIndex = useMemo(
    () => (focusedId ? polaroids.findIndex((p) => p.id === focusedId) : -1),
    [focusedId, polaroids]
  );

  // Esc 鍵關閉編輯器或收回放大照片；左右方向鍵可切換放大中的里程碑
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

  const persistUpdate = useCallback((nextItems: PolaroidItem[], customNotice?: string | null) => {
    const capped = nextItems.slice(0, MAX_POLAROIDS);
    setPolaroids(capped);
    void savePolaroidsAsync(capped).then((result) => {
      if (!result.ok) {
        setEditorNotice(result.error || '儲存失敗');
      } else if (customNotice !== undefined) {
        setEditorNotice(customNotice);
      }
    });
  }, []);

  const handleToggleMode = () => {
    if (focusedId) setFocusedId(null);
    setMode((prev) => (prev === 'assembled' ? 'scattered' : 'assembled'));
  };

  const handleGestureAction = useCallback(
    (gesture: 'fist' | 'open_palm' | 'pinch' | 'victory') => {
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
    []
  );

  const handleHandOrbit = useCallback((dTheta: number, dPhi: number) => {
    handOrbitRef.current.dTheta = THREE.MathUtils.clamp(
      handOrbitRef.current.dTheta + dTheta,
      -0.8,
      0.8
    );
    handOrbitRef.current.dPhi = THREE.MathUtils.clamp(
      handOrbitRef.current.dPhi + dPhi,
      -0.5,
      0.5
    );
  }, []);

  const handleTogglePolaroids = () => {
    setShowPolaroids((prev) => {
      if (prev && focusedId) setFocusedId(null);
      return !prev;
    });
  };

  const handleUpdateCaption = (id: string, caption: string) => {
    const next = polaroids.map((item) =>
      item.id === id ? { ...item, caption: caption.slice(0, MAX_CAPTION_LENGTH) } : item
    );
    persistUpdate(next);
  };

  const handleReplaceImage = async (id: string, file: File) => {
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
  };

  // 批量匯入本地圖片或整個資料夾（優先自動比對「2. 里程碑」原始檔名歸位）
  const handleBatchImportFiles = async (files: File[]) => {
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

        // 若未完全相符，嘗試比對前 8 碼日期前綴
        if (slotIdx === undefined) {
          const datePrefix = file.name.match(/^(\d{6,8})/)?.[1];
          if (datePrefix) {
            const candidate = next.findIndex(
              (item, i) =>
                !usedSlots.has(i) && item.sourceFilename?.startsWith(datePrefix)
            );
            if (candidate >= 0) slotIdx = candidate;
          }
        }

        if (slotIdx !== undefined && !usedSlots.has(slotIdx)) {
          usedSlots.add(slotIdx);
          next[slotIdx] = {
            ...next[slotIdx],
            imageDataUrl: dataUrl,
            isCustom: true,
          };
          matchedCount += 1;
        } else {
          // 優先填入尚未替換的預設槽位，否則新增（不超過 30 張）
          const emptyDefaultIdx = next.findIndex(
            (item, i) => !usedSlots.has(i) && !item.isCustom
          );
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

      persistUpdate(
        next,
        `匯入完成！自動配對 ${matchedCount} 張里程碑，新增／填充 ${appendedCount} 張。`
      );
    } finally {
      setSyncBusy(false);
    }
  };

  // 透過 Google Drive API v3 直接拉取公開資料夾中的最多 30 張原圖
  const handleSyncGoogleDrive = async (folderInput: string, rawApiKey: string) => {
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
      const listUrl = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType,thumbnailLink)&pageSize=100&key=${encodeURIComponent(
        apiKey
      )}`;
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

      // 每批併發下載 4 張以保持流暢與避免觸發限流
      for (let i = 0; i < files.length; i += 4) {
        const batch = files.slice(i, i + 4);
        setEditorNotice(`正在下載並最佳化 Drive 圖片（${i + 1} / ${files.length}）...`);
        const batchItems = await Promise.all(
          batch.map(async (entry, offset): Promise<PolaroidItem | null> => {
            const orderIdx = i + offset;
            const mediaUrl = `https://www.googleapis.com/drive/v3/files/${entry.id}?alt=media&key=${encodeURIComponent(
              apiKey
            )}`;
            try {
              const imgRes = await fetch(mediaUrl);
              if (!imgRes.ok) throw new Error('download failed');
              const blob = await imgRes.blob();
              const dataUrl = await compressBlobToDataUrl(blob);
              const preset = presetByNorm.get(normalizeFilename(entry.name));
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
              const preset = presetByNorm.get(normalizeFilename(entry.name));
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

      if (focusedId && !results.some((r) => r.id === focusedId)) {
        setFocusedId(null);
      }
      persistUpdate(
        results,
        `同步完成！已載入 ${downloaded} / ${files.length} 張真實 Google Drive 相片並儲存於本地。`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Drive 同步失敗。';
      setEditorNotice(`${msg} 若不便申請 API Key，也可直接點擊「匯入整個資料夾」離線匯入。`);
    } finally {
      setSyncBusy(false);
    }
  };

  const handleAddEmptyPolaroid = () => {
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
  };

  const handleRemovePolaroid = (id: string) => {
    if (focusedId === id) setFocusedId(null);
    const next = polaroids.filter((item) => item.id !== id);
    persistUpdate(next, '已移除該張拍立得照片。');
  };

  const handleRestoreOne = (id: string) => {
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
  };

  const handleRestoreAll = () => {
    const defaults = buildDefaultPolaroids();
    setFocusedId(null);
    void clearPolaroidsStorage();
    setPolaroids(defaults);
    setEditorNotice('已恢復全部 30 張「2. 里程碑」預設紀念拍立得。');
  };

  return (
    <div className="flex h-screen w-screen flex-row overflow-hidden bg-[#03110c] text-[#f4e4bd] select-none">
      {/* 主場景（全螢幕） */}
      <main className="relative h-full w-full overflow-hidden bg-[radial-gradient(circle_at_50%_40%,#07251a_0%,#03110c_65%,#010705_100%)]">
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

        {/* 左下角子母畫面（PiP）攝像頭 */}
        <CameraPane
          onGestureStateChange={setGestureUi}
          onGestureAction={handleGestureAction}
          onHandOrbit={handleHandOrbit}
        />

        {/* 暗金雙線裝飾邊框 */}
        <div className="pointer-events-none absolute inset-2.5 rounded-sm border border-[#d4af37]/30 sm:inset-3.5">
          <div className="absolute inset-1 rounded-[2px] border border-[#d4af37]/15" />
          <span className="absolute -left-px -top-px h-4 w-4 border-l-2 border-t-2 border-[#e5c15d]/80" />
          <span className="absolute -right-px -top-px h-4 w-4 border-r-2 border-t-2 border-[#e5c15d]/80" />
          <span className="absolute -bottom-px -left-px h-4 w-4 border-b-2 border-l-2 border-[#e5c15d]/80" />
          <span className="absolute -bottom-px -right-px h-4 w-4 border-b-2 border-r-2 border-[#e5c15d]/80" />
        </div>

        {/* 常駐左上角標題與介紹文字 */}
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

        {/* 右下角狀態面板 */}
        {/* <section className="pointer-events-none absolute right-6 top-6 z-10 hidden min-w-[176px] flex-col gap-1.5 rounded-xl border border-[#d4af37]/30 bg-[#04140e]/68 px-3.5 py-2.5 text-[11px] tracking-wide text-[#e8dbc0] backdrop-blur-md sm:flex sm:right-8 sm:top-7"> */}
        <section className="pointer-events-none absolute right-6 bottom-6 z-10 hidden min-w-[176px] flex-col gap-1.5 rounded-xl border border-[#d4af37]/30 bg-[#04140e]/68 px-3.5 py-2.5 text-[11px] tracking-wide text-[#e8dbc0] backdrop-blur-md sm:flex sm:right-8 sm:bottom-7">
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#afa386]">狀態</span>
            <span className="font-medium text-[#f5df9c]">
              {mode === 'assembled' ? '聚合' : '散落'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#afa386]">拍立得</span>
            <span>
              {showPolaroids ? `已顯示 ${polaroids.length} / ${MAX_POLAROIDS}` : '已隱藏'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#afa386]">手勢</span>
            <span
              className={
                gestureUi.status === 'ready' && gestureUi.handDetected
                  ? 'text-[#f5df9c]'
                  : ''
              }
            >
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

        {/* 右上角 Logo */}
        <div className="pointer-events-none absolute right-6 top-6 z-10 flex items-center gap-2 rounded-xl border border-[#d4af37]/30 bg-[#04140e]/68 px-3.5 py-2 backdrop-blur-md sm:right-8 sm:top-7">
          <img
            src={`${import.meta.env.BASE_URL}logo.png`}
            alt="HKGAI Logo"
            className="h-7 w-auto object-contain sm:h-8"
          />
        </div>

        {/* 聚焦照片快速瀏覽與收回提示 */}
        {focusedIndex >= 0 && (
          <div className="absolute bottom-[74px] left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-[#d4af37]/38 bg-[#04140e]/82 px-2.5 py-1 text-[11px] tracking-wider text-[#f0dfaf] backdrop-blur-md">
            <button
              type="button"
              onClick={() =>
                setGestureCommand((prev) => ({ seq: (prev?.seq ?? 0) + 1, type: 'prev_polaroid' }))
              }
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
              onClick={() =>
                setGestureCommand((prev) => ({ seq: (prev?.seq ?? 0) + 1, type: 'next_polaroid' }))
              }
              className="rounded-full px-2 py-0.5 transition hover:bg-[#d4af37]/20"
              aria-label="下一張"
            >
              ›
            </button>
          </div>
        )}

        {/* 底部工具欄 */}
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

          {/* <button
            type="button"
            onClick={() => {
              setEditorNotice(null);
              setEditorOpen(true);
            }}
            className="rounded-full px-3.5 py-2 text-[11px] font-medium tracking-wider text-[#f4e4bd] transition hover:bg-[#d4af37]/18 sm:px-4 sm:text-xs"
          >
            編輯照片
          </button> */}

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
        </nav>
      </main>

      {/* 按需開啟的照片編輯器 */}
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