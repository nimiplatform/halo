import { createSeedWorkspace } from './seed';
import type { HaloWorkspace } from './types';

export const HALO_STORAGE_KEY = 'halo.nimi.workspace.v1';

function isValidWorkspace(candidate: unknown): candidate is HaloWorkspace {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return false;
  }
  const obj = candidate as Record<string, unknown>;
  return (
    obj.version === 1 &&
    typeof obj.settings === 'object' &&
    obj.settings !== null &&
    Array.isArray(obj.posts) &&
    Array.isArray(obj.moments) &&
    Array.isArray(obj.pages) &&
    Array.isArray(obj.menus) &&
    Array.isArray(obj.categories) &&
    Array.isArray(obj.tags)
  );
}

export function loadHaloWorkspace(): HaloWorkspace {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return createSeedWorkspace();
  }
  try {
    const raw = window.localStorage.getItem(HALO_STORAGE_KEY);
    if (!raw) {
      const seed = createSeedWorkspace();
      saveHaloWorkspace(seed);
      return seed;
    }
    const parsed: unknown = JSON.parse(raw);
    if (isValidWorkspace(parsed)) {
      return parsed;
    }
  } catch {
    // Fallback to clean seed on corrupted storage
  }
  const seed = createSeedWorkspace();
  saveHaloWorkspace(seed);
  return seed;
}

export function saveHaloWorkspace(workspace: HaloWorkspace): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(HALO_STORAGE_KEY, JSON.stringify(workspace));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function resetHaloWorkspace(): HaloWorkspace {
  const seed = createSeedWorkspace();
  saveHaloWorkspace(seed);
  return seed;
}
