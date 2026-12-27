export type ScreenMode = 'title' | 'playing' | 'gameover';

export type VehicleKind =
  | 'kamaz'
  | 'btr'
  | 'armored_car'
  | 'uaz'
  | 'fuel_tanker'
  | 'command_van'
  | 'truck'
  | 'jeep'
  | 'van'
  | 'sedan';

export type ViolationType =
  | 'none'
  | 'expired'
  | 'forged_seal'
  | 'wrong_code'
  | 'plate_mismatch'
  | 'photo_mismatch';

export type SealVariant = 'valid' | 'wrong_post' | 'cracked_triangle' | 'fake_transit';

export interface ShiftDate {
  day: number;
  month: number;
  year: number;
}

export interface ShiftRules {
  date: ShiftDate;
  dateStr: string;
  entryCode: string;
  postName: string;
}

export interface TravelerCase {
  id: number;
  serialNumber: string;
  vehicleKind: VehicleKind;
  vehicleLabel: string;
  actualPlate: string;
  docPlate: string;
  actualPortraitIndex: number; // 0..15 in portraits_4x4.png
  docPortraitIndex: number;    // 0..15
  driverName: string;
  entryCode: string;
  expiryDateStr: string;
  sealVariant: SealVariant;
  violation: ViolationType;
  violationReasonRu: string;
}

export interface MistakeEntry {
  caseNumber: number;
  plate: string;
  detail: string;
}

export interface ShiftStats {
  processed: number;
  correct: number;
  mistakes: number;
  streak: number;
  bestStreak: number;
  score: number;
  mistakeLog: MistakeEntry[];
}

export type ShiftRank = 'ОТЛИЧНО' | 'ЗАЧЁТ' | 'ВЫГОВОР' | 'УВОЛЕН';

export interface SavedProgress {
  bestScore: number;
  shiftsCompleted: number;
  bestProcessed: number;
}

export interface GameStateSnapshot {
  screen: ScreenMode;
  score: number;
  lives: number;
  timeRemaining: number;
  processed: number;
  correct: number;
  mistakes: number;
  streak: number;
  currentCaseViolation: ViolationType | null;
  vehicleKind: VehicleKind | null;
  barrierOpen: boolean;
  player: { x: number; y: number };
}

export interface GameHandle {
  state: GameStateSnapshot;
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  startShift(): void;
  decide(approve: boolean): void;
}

declare global {
  interface Window {
    game?: GameHandle;
  }
}
