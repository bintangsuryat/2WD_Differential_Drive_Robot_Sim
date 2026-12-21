export const USER_SKETCHES_STORAGE_KEY = 'beanbot_arduino_user_sketches_v2';
export const MAX_SAVED_SKETCHES = 5;

export interface SavedSketchFile {
  id: string;
  filename: string;
  code: string;
  updatedAt: number;
}

export interface UpsertSketchResult {
  sketches: SavedSketchFile[];
  saved: SavedSketchFile | null;
  created: boolean;
  limitReached: boolean;
}

/**
 * Sanitizes a user-provided sketch filename and guarantees a clean `.ino` extension.
 */
export function sanitizeInoFilename(raw: string, fallback = 'sketch_baru.ino'): string {
  const withoutExt = raw.trim().replace(/\.ino$/i, '');
  const cleaned = withoutExt
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, '_')
    .replace(/\.+$/g, '')
    .slice(0, 48);

  if (!cleaned) {
    return fallback.toLowerCase().endsWith('.ino') ? fallback : `${fallback}.ino`;
  }
  return `${cleaned}.ino`;
}

/**
 * Ensures filename does not collide with an existing saved sketch file (case-insensitive).
 */
export function makeUniqueFilename(
  baseFilename: string,
  existing: SavedSketchFile[],
  excludeId?: string,
): string {
  const normalized = sanitizeInoFilename(baseFilename);
  const taken = new Set(
    existing
      .filter((item) => item.id !== excludeId)
      .map((item) => item.filename.toLowerCase()),
  );
  if (!taken.has(normalized.toLowerCase())) {
    return normalized;
  }
  const stem = normalized.replace(/\.ino$/i, '');
  let counter = 2;
  while (taken.has(`${stem}_${counter}.ino`.toLowerCase())) {
    counter += 1;
  }
  return `${stem}_${counter}.ino`;
}

/**
 * Saves a sketch using filename-based Save / Save-As semantics:
 * - If a saved file with the SAME filename (case-insensitive) already exists, overwrite it in-place (even when at max slots).
 * - If the filename is NEW (e.g., user renamed the file), create a NEW saved file entry while keeping previously saved files intact (subject to MAX_SAVED_SKETCHES).
 * Built-in templates are never modified.
 */
export function upsertUserSketch(
  existing: SavedSketchFile[],
  desiredFilename: string,
  code: string,
  now = Date.now(),
  newId?: string,
): UpsertSketchResult {
  const normalized = sanitizeInoFilename(desiredFilename);
  const foundIdx = existing.findIndex(
    (item) => item.filename.toLowerCase() === normalized.toLowerCase(),
  );

  if (foundIdx >= 0) {
    const updated: SavedSketchFile = {
      ...existing[foundIdx],
      code,
      updatedAt: now,
    };
    const next = [...existing];
    next[foundIdx] = updated;
    return { sketches: next, saved: updated, created: false, limitReached: false };
  }

  if (existing.length >= MAX_SAVED_SKETCHES) {
    return { sketches: existing, saved: null, created: false, limitReached: true };
  }

  const created: SavedSketchFile = {
    id: newId ?? `user-${now}-${Math.random().toString(36).slice(2, 6)}`,
    filename: normalized,
    code,
    updatedAt: now,
  };
  return {
    sketches: [created, ...existing],
    saved: created,
    created: true,
    limitReached: false,
  };
}

/**
 * Always creates a brand-new saved copy (auto-numbering on collision) up to MAX_SAVED_SKETCHES.
 */
export function saveAsUserSketch(
  existing: SavedSketchFile[],
  desiredFilename: string,
  code: string,
  now = Date.now(),
  newId?: string,
): UpsertSketchResult {
  if (existing.length >= MAX_SAVED_SKETCHES) {
    return { sketches: existing, saved: null, created: false, limitReached: true };
  }
  const uniqueName = makeUniqueFilename(desiredFilename, existing);
  const created: SavedSketchFile = {
    id: newId ?? `user-${now}-${Math.random().toString(36).slice(2, 6)}`,
    filename: uniqueName,
    code,
    updatedAt: now,
  };
  return {
    sketches: [created, ...existing],
    saved: created,
    created: true,
    limitReached: false,
  };
}

/**
 * Removes a user-saved sketch by id without touching any built-in templates.
 */
export function removeUserSketch(existing: SavedSketchFile[], id: string): SavedSketchFile[] {
  return existing.filter((item) => item.id !== id);
}

export function loadUserSketches(): SavedSketchFile[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(USER_SKETCHES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedSketchFile =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.filename === 'string' &&
          typeof item.code === 'string' &&
          typeof item.updatedAt === 'number',
      )
      .slice(0, MAX_SAVED_SKETCHES);
  } catch {
    return [];
  }
}

export function persistUserSketches(sketches: SavedSketchFile[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(
      USER_SKETCHES_STORAGE_KEY,
      JSON.stringify(sketches.slice(0, MAX_SAVED_SKETCHES)),
    );
    return true;
  } catch {
    return false;
  }
}
