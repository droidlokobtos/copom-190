import { CityPreset } from './cities';
import { Game } from './engine';

const RECORD_KEY = 'central190_records_v1';
const SAVE_KEY = 'central190_save_v1';

export interface PlayerRecords {
  bestResolved: number;
  bestMoney: number;
  shiftsCompleted: number;
  lastCityId: string;
}

export interface SavedSession {
  cityId: string;
  customPreset?: CityPreset;
  game: Game;
  cityControl: number;
  fastResolvedCount: number;
  endlessMode: boolean;
  savedAt: number;
}

const DEFAULT_RECORDS: PlayerRecords = {
  bestResolved: 0,
  bestMoney: 0,
  shiftsCompleted: 0,
  lastCityId: 'sp',
};

export function loadRecords(): PlayerRecords {
  try {
    const raw = localStorage.getItem(RECORD_KEY);
    if (!raw) return { ...DEFAULT_RECORDS };
    const parsed = JSON.parse(raw) as Partial<PlayerRecords>;
    return {
      bestResolved: typeof parsed.bestResolved === 'number' ? parsed.bestResolved : 0,
      bestMoney: typeof parsed.bestMoney === 'number' ? parsed.bestMoney : 0,
      shiftsCompleted: typeof parsed.shiftsCompleted === 'number' ? parsed.shiftsCompleted : 0,
      lastCityId: typeof parsed.lastCityId === 'string' ? parsed.lastCityId : 'sp',
    };
  } catch {
    return { ...DEFAULT_RECORDS };
  }
}

export function saveRecords(next: Partial<PlayerRecords>): PlayerRecords {
  const current = loadRecords();
  const merged: PlayerRecords = {
    bestResolved: Math.max(current.bestResolved, next.bestResolved ?? 0),
    bestMoney: Math.max(current.bestMoney, next.bestMoney ?? 0),
    shiftsCompleted: next.shiftsCompleted !== undefined ? next.shiftsCompleted : current.shiftsCompleted,
    lastCityId: next.lastCityId ?? current.lastCityId,
  };
  try {
    localStorage.setItem(RECORD_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors
  }
  return merged;
}

export function loadSavedSession(): SavedSession | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedSession;
    if (!parsed || !parsed.game || !Array.isArray(parsed.game.bases)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(session: SavedSession): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearSavedSession(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // Ignore
  }
}
