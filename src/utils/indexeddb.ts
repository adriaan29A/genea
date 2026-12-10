import type { GedcomData } from './gedcom';
import type { MediaManifest } from '../types/media';

/**
 * IndexedDB persistence for imported genealogy data.
 *
 * localStorage is too small (~5MB) for media blobs, so we use IndexedDB:
 *   - store 'tree': the parsed GEDCOM data + manifest (one record)
 *   - store 'media': media blobs keyed by their path inside the GEDZIP
 *
 * Media is resolved lazily: the app asks for a blob by path only when a node
 * needs it, so we never hold all media in memory.
 */

const DB_NAME = 'genea';
const TREE_STORE = 'tree';
const MEDIA_STORE = 'media';
const TREE_KEY = 'current';

export interface PersistedTree {
  gedcom: GedcomData;
  manifest: MediaManifest | null;
  importedAt: number;
  /** Source of the tree: 'bundled' (from a bundled .gdz) or 'user' (file picker). */
  source: 'bundled' | 'user';
  /** Root person from genea.json, if present. */
  root: { rootPerson: string; rootName: string } | null;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    // Open at the current version (or create fresh if new).
    const req = indexedDB.open(DB_NAME);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(TREE_STORE)) db.createObjectStore(TREE_STORE);
      if (!db.objectStoreNames.contains(MEDIA_STORE)) db.createObjectStore(MEDIA_STORE);
    };
    req.onsuccess = () => {
      const db = req.result;
      // If the DB was deleted and recreated at the same version, the stores
      // may be missing (onupgradeneeded only fires on version increase).
      // Recreate them by bumping the version.
      if (!db.objectStoreNames.contains(TREE_STORE) || !db.objectStoreNames.contains(MEDIA_STORE)) {
        const version = db.version + 1;
        db.close();
        const req2 = indexedDB.open(DB_NAME, version);
        req2.onupgradeneeded = () => {
          const db2 = req2.result;
          if (!db2.objectStoreNames.contains(TREE_STORE)) db2.createObjectStore(TREE_STORE);
          if (!db2.objectStoreNames.contains(MEDIA_STORE)) db2.createObjectStore(MEDIA_STORE);
        };
        req2.onsuccess = () => resolve(req2.result);
        req2.onerror = () => reject(req2.error);
        return;
      }
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
}

/** Save the parsed tree + manifest. */
export async function saveTree(tree: PersistedTree): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TREE_STORE, 'readwrite');
    tx.objectStore(TREE_STORE).put(tree, TREE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Load the persisted tree, or null if none. */
export async function loadTree(): Promise<PersistedTree | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TREE_STORE, 'readonly');
    const req = tx.objectStore(TREE_STORE).get(TREE_KEY);
    req.onsuccess = () => resolve((req.result as PersistedTree) ?? null);
    req.onerror = () => reject(req.error);
  });
}

/** Store a media blob keyed by its path inside the GEDZIP. */
export async function saveMedia(path: string, blob: Blob): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, 'readwrite');
    tx.objectStore(MEDIA_STORE).put(blob, path);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Store many media blobs in one transaction. */
export async function saveMediaBatch(entries: { path: string; blob: Blob }[]): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, 'readwrite');
    const store = tx.objectStore(MEDIA_STORE);
    for (const e of entries) store.put(e.blob, e.path);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Resolve a media path to a Blob, or null if not stored. */
export async function loadMedia(path: string): Promise<Blob | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MEDIA_STORE, 'readonly');
    const req = tx.objectStore(MEDIA_STORE).get(path);
    req.onsuccess = () => resolve((req.result as Blob) ?? null);
    req.onerror = () => reject(req.error);
  });
}

/** Resolve a media path to an object URL (creating one if needed). */
export async function loadMediaUrl(path: string): Promise<string | null> {
  const blob = await loadMedia(path);
  if (!blob) return null;
  return URL.createObjectURL(blob);
}

/** Delete all persisted data (flush). */
export async function clearAll(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([TREE_STORE, MEDIA_STORE], 'readwrite');
    tx.objectStore(TREE_STORE).clear();
    tx.objectStore(MEDIA_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
