import { Agency } from './engine';

export type Skin = {
  id: string;
  name: string;
  agency: Agency;
  data: string;
};

const KEY = 'copom-brasil-skins';

export const ALLOWED_SKIN_TYPES = ['image/gif', 'image/png', 'image/webp'];
export const MAX_SKIN_BYTES = 300 * 1024;
export const MAX_SKIN_DIMENSION = 512;

export function loadSkins(): Skin[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Skin[]) : [];
  } catch {
    return [];
  }
}

export function saveSkins(list: Skin[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}
