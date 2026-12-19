export type TreeMode = 'assembled' | 'scattered';
export type CameraAspectMode = 'cover' | '16:9' | '4:3' | '1:1';
export type HandGestureType = 'none' | 'fist' | 'open_palm' | 'pinch' | 'victory' | 'point';
export type HandTrackingStatus = 'idle' | 'loading' | 'ready' | 'error';
export type MilestoneTheme =
  | 'founding'
  | 'expo'
  | 'visit'
  | 'launch'
  | 'policy'
  | 'award'
  | 'community'
  | 'product'
  | 'partner';

export interface GestureUiState {
  status: HandTrackingStatus;
  gesture: HandGestureType;
  handDetected: boolean;
  message?: string;
}

export interface GestureCommand {
  seq: number;
  type: 'focus_front' | 'next_polaroid' | 'prev_polaroid';
}

export interface HandLandmark {
  x: number;
  y: number;
  z: number;
}

export interface MilestonePreset {
  id: string;
  dateLabel: string;
  defaultCaption: string;
  sourceFilename: string;
  theme: MilestoneTheme;
}

export interface PolaroidItem {
  id: string;
  dateLabel: string;
  caption: string;
  imageDataUrl: string;
  isCustom: boolean;
  sourceFilename?: string;
  theme: MilestoneTheme;
}

export interface PersistedPolaroidRecord {
  id: string;
  dateLabel: string;
  caption: string;
  imageDataUrl?: string;
  isCustom: boolean;
  sourceFilename?: string;
  theme: MilestoneTheme;
}

export interface MediaPipeHandLandmarker {
  detectForVideo: (
    video: HTMLVideoElement,
    timestampMs: number
  ) => { landmarks?: HandLandmark[][] };
  close: () => void;
}

export interface DriveFileEntry {
  id: string;
  name: string;
  mimeType: string;
  thumbnailLink?: string;
}