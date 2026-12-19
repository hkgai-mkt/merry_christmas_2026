import type { HandGestureType, MilestonePreset } from '../types/xmas';

export const MAX_POLAROIDS = 30;
export const MAX_CAPTION_LENGTH = 36;
export const MAX_IMAGE_DIM = 512;

export const DEFAULT_DRIVE_FOLDER_ID = '151VxMGGsQc7Y5Hb0lK8P76Zw1-o4UG1C';
export const DEFAULT_DRIVE_FOLDER_URL = `https://drive.google.com/drive/folders/${DEFAULT_DRIVE_FOLDER_ID}?usp=sharing`;

export const IDB_NAME = 'hkgai_xmas_db_v2';
export const IDB_STORE = 'polaroids';
export const IDB_KEY = 'items_v2';
export const LEGACY_STORAGE_KEY = 'hkgai_xmas_polaroids_v1';
export const FALLBACK_STORAGE_KEY = 'hkgai_xmas_polaroids_v2';

export const MEDIAPIPE_BUNDLE_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/vision_bundle.mjs';
export const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm';
export const HAND_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export const HAND_CONNECTIONS: readonly [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export const GESTURE_LABELS: Record<HandGestureType, string> = {
  none: '追蹤中',
  fist: '✊ 握拳 · 聚合',
  open_palm: '🖐 張開 · 散落/旋轉',
  pinch: '👌 捏合 · 放大/收回',
  victory: '✌️ 比耶 · 下一張',
  point: '☝️ 指點 · 旋轉視角',
};

export const TREE_BASE_Y = -3.1;
export const TREE_HEIGHT = 6.7;
export const TREE_TOP_Y = TREE_BASE_Y + TREE_HEIGHT;
export const TREE_MAX_RADIUS = 3.05;
export const TREE_PARTICLE_COUNT = 16000;
export const STARDUST_COUNT = 280;

export const CARD_WIDTH = 0.56;
export const CARD_HEIGHT = 0.68;
export const CARD_DEPTH = 0.02;

export const MILESTONE_PRESETS: readonly MilestonePreset[] = [
  { id: 'm01', dateLabel: '2023 · 10', defaultCaption: 'HKGAI 正式成立', sourceFilename: '202310_HKGAI 正式成立.JPG', theme: 'founding' },
  { id: 'm02', dateLabel: '2024 · 09', defaultCaption: '香港政務司司長陳國基到訪HKGAI', sourceFilename: '20240921_陳國基到訪HKGAI.jpg', theme: 'visit' },
  { id: 'm03', dateLabel: '2024 · 11', defaultCaption: '黃仁勳到訪HKGAI', sourceFilename: '20241123_黃仁勳到訪HKGAI.jpg', theme: 'visit' },
  { id: 'm04', dateLabel: '2025 · 02', defaultCaption: 'HKGAI V1大模型發布會大合照', sourceFilename: '20250225_HKGAI V1大模型發布會大合照.jpg', theme: 'launch' },
  { id: 'm05', dateLabel: '2025 · 04', defaultCaption: '香港生成式人工智能技術及應用指引', sourceFilename: '20250415_香港生成式人工智能技術及應用指引.png', theme: 'policy' },
  { id: 'm06', dateLabel: '2025 · 05', defaultCaption: 'HKGAI L1 一體機', sourceFilename: '20250521_HKGAI L1 一體機.jpg', theme: 'launch' },
  { id: 'm07', dateLabel: '2025 · 08', defaultCaption: '國家科技部部長陰和俊來訪', sourceFilename: '20250825_陰和俊來訪.jpeg', theme: 'visit' },
  { id: 'm08', dateLabel: '2025 · 09', defaultCaption: '香港特別行政區行政長官李家超用HKGAI', sourceFilename: '20250919_李家超用HKGAI.png', theme: 'visit' },
  { id: 'm09', dateLabel: '2025 · 11', defaultCaption: '郭毅可教授獲選中國工程院2025年外籍院士', sourceFilename: '20251122_郭毅可教授獲選中國工程院2025年外籍院士.JPG', theme: 'award' },
  { id: 'm10', dateLabel: '2025 · 12', defaultCaption: '港話通與富途合作', sourceFilename: '20251222_港話通與富途合作.jpg', theme: 'partner' },
  { id: 'm11', dateLabel: '2026 · 02', defaultCaption: '廣西壯族自治區黨委書記陳剛到訪HKGAI', sourceFilename: '20260225_廣西陳剛到訪HKGAI.png', theme: 'visit' },
  { id: 'm12', dateLabel: '2026 · 03', defaultCaption: 'HKGAI首個春茗', sourceFilename: '20260316_HKGAI首個春茗.jpg', theme: 'community' },
  { id: 'm13', dateLabel: '2026 · 04', defaultCaption: 'InnoEX 2026', sourceFilename: '20260414 _InnoEX 2026.jpg', theme: 'expo' },
  { id: 'm14', dateLabel: '2026 · 04', defaultCaption: '與京東佳寶合作', sourceFilename: '20260417_與京東佳寶合作.jpg', theme: 'partner' },
  { id: 'm15', dateLabel: '2026 · 04', defaultCaption: 'HKGAI 與香港大公文匯傳媒集團簽署戰略合作協議', sourceFilename: '20260429_HKGAI 與香港大公文匯傳媒集團簽署戰略合作協議.jpg', theme: 'partner' },
  { id: 'm16', dateLabel: '2026 · 06', defaultCaption: 'HKGAI V3發布會', sourceFilename: '20260603_HKGAI V3發布會.JPG', theme: 'launch' },
  { id: 'm17', dateLabel: '2026 · 06', defaultCaption: '全港首個 AI 應用示範社區', sourceFilename: '20260609_全港首個 AI 應用示範社區.jpg', theme: 'community' },
  { id: 'm18', dateLabel: '2026 · 06', defaultCaption: 'HKMA award', sourceFilename: '20260629_HKMA award.jpg', theme: 'award' },
  { id: 'm19', dateLabel: '2026 · 07', defaultCaption: 'HKGAI啟動HKGAI 大模型出海戰略', sourceFilename: '20260719_HKGAI啟動HKGAI 大模型出海戰略.jpg', theme: 'launch' },
  { id: 'm20', dateLabel: '2026 · 07', defaultCaption: '郭毅可院士出席WAIC上海大會', sourceFilename: '20260724_郭毅可院士出席WAIC上海大會.jpg', theme: 'expo' },
  { id: 'm21', dateLabel: '2026 · 08', defaultCaption: '郭毅可教授榮獲e-Zone IT傑出人士2026大獎', sourceFilename: '20260827_郭毅可教授榮獲e-Zone IT傑出人士2026大獎.jpg', theme: 'award' },
  { id: 'm22', dateLabel: '2026 · 09', defaultCaption: 'YuE2打入 Hugging Face 全球熱門模型榜前三', sourceFilename: '20260918_YuE2打入_Hugging_Face_全球熱門模型榜前三.png', theme: 'award' },
  { id: 'm23', dateLabel: '2026 · 09', defaultCaption: '郭毅可院士為中國-東盟人工智能學院揭牌', sourceFilename: '20260922_郭毅可院士為中國-東盟人工智能學院揭牌.jpg', theme: 'expo' },
  { id: 'm24', dateLabel: '2026 · 11', defaultCaption: 'HKGAI聯同度小滿及香港科技大學發布首個自進化金融大模型「軒轅4', sourceFilename: '20261102_HKGAI聯同度小滿及香港科技大學發布首個自進化金融大模型「軒轅4.5」.png', theme: 'partner' },
  { id: 'm25', dateLabel: '2026 · 11', defaultCaption: '香港特別行政區行政長官李家超與郭毅可院士親切交流', sourceFilename: '20261106_行政長官李家超與郭毅可院士親切交流.jpg', theme: 'visit' },
  { id: 'm26', dateLabel: '2026 · 11', defaultCaption: '郭毅可院士出席香港國際電腦會議', sourceFilename: '20261110_郭毅可院士出席香港國際電腦會議.jpg', theme: 'expo' },
  { id: 'm27', dateLabel: '2026 · 11', defaultCaption: '郭毅可院士出席世界頂尖大學校長論壇', sourceFilename: '20261115_郭毅可院士出席世界頂尖大學校長論壇.png', theme: 'expo' },
  { id: 'm28', dateLabel: '2026 · 11', defaultCaption: '瞧這一大家子', sourceFilename: '20261120_瞧這一大家子.jpg', theme: 'founding' },
];