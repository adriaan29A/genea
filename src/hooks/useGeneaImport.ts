import { useCallback, useEffect, useState } from 'react';
import { parseGedzip } from '../utils/gedzip';
import { saveTree, saveMediaBatch, loadTree, clearAll, type PersistedTree } from '../utils/indexeddb';
import type { GedcomData } from '../utils/gedcom';
import type { MediaManifest } from '../types/media';
import { appConfig } from '../config';

/**
 * Genealogy import hook.
 *
 * Handles the single-file GEDZIP import flow:
 *   1. User picks a .gdz (or drops it)
 *   2. Parse it (GEDCOM + manifest + media)
 *   3. Persist to IndexedDB (tree + media blobs)
 *   4. Expose the loaded tree for the provider
 *
 * On mount:
 *   - If a tree was previously imported, restore it from IndexedDB.
 *   - Otherwise, if a bundled `gedzip.gdz` resource exists, seed from it
 *     (no prompt). If neither, the user is prompted as usual.
 */

export interface ImportState {
  /** Parsed GEDCOM data, or null if nothing imported yet. */
  gedcom: GedcomData | null;
  /** Media manifest, or null. */
  manifest: MediaManifest | null;
  /** Root person from genea.json, or null. */
  root: { rootPerson: string; rootName: string } | null;
  /** True while an import is in progress. */
  importing: boolean;
  /** Error message from the last import attempt. */
  error: string | null;
  /** True if a tree was restored from IndexedDB on mount. */
  restored: boolean;
  /** True once the mount-time restore/seed has settled. */
  ready: boolean;
}

export interface UseGeneaImportResult extends ImportState {
  /** Import a .gdz file (from a picker or drop). */
  importGedzip: (file: File) => Promise<boolean>;
  /** Load a bundled GEDZIP resource (e.g. 'gedzip.gdz' or 'bourbon.gdz'). */
  loadBundled: (resource: string) => Promise<boolean>;
  /** Flush all persisted data and reset to the sample tree. */
  flush: () => Promise<void>;
}

/** Path to a bundled GEDZIP resource (if present in the build). */
const bundledUrl = (resource: string) => `${import.meta.env.BASE_URL}${resource}`;

export function useGeneaImport(): UseGeneaImportResult {
  const [gedcom, setGedcom] = useState<GedcomData | null>(null);
  const [manifest, setManifest] = useState<MediaManifest | null>(null);
  const [root, setRoot] = useState<{ rootPerson: string; rootName: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [ready, setReady] = useState(false);

  /** Persist a parsed GEDZIP result to IndexedDB and expose it. */
  const persistAndSet = useCallback(async (buffer: ArrayBuffer, source: 'bundled' | 'user') => {
    const result = await parseGedzip(buffer);
    const tree: PersistedTree = {
      gedcom: result.gedcom,
      manifest: result.manifest,
      importedAt: Date.now(),
      source,
      root: result.root,
    };
    // Purge any previous tree + media before saving the new one.
    await clearAll();
    await saveTree(tree);
    await saveMediaBatch(result.media.map((m) => ({ path: m.path, blob: m.blob })));
    setGedcom(result.gedcom);
    setManifest(result.manifest);
    setRoot(result.root);
    setRestored(false);
    return result;
  }, []);

  /** Fetch a bundled GEDZIP resource and load it (purges any stored tree). */
  const loadBundled = useCallback(async (resource: string): Promise<boolean> => {
    setImporting(true);
    setError(null);
    try {
      const res = await fetch(bundledUrl(resource));
      if (!res.ok) {
        console.warn(`[Import] bundled ${resource} not available (${res.status})`);
        return false;
      }
      const buffer = await res.arrayBuffer();
      // Guard: dev servers may return an HTML fallback for missing files.
      // A real GEDZIP is a ZIP (starts with "PK").
      if (buffer.byteLength <= 4 || !new TextDecoder().decode(buffer.slice(0, 4)).startsWith('PK')) {
        console.warn(`[Import] bundled ${resource} is not a valid GEDZIP`);
        return false;
      }
      await persistAndSet(buffer, 'bundled');
      return true;
    } catch (e) {
      console.error(`[Import] failed to load bundled ${resource}`, e);
      setError(e instanceof Error ? e.message : `Failed to load ${resource}`);
      return false;
    } finally {
      setImporting(false);
    }
  }, [persistAndSet]);

  // On mount: restore from IndexedDB, else seed from the default bundled gedzip.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let stored: PersistedTree | null = null;
      try {
        stored = await loadTree();
      } catch (e) {
        console.warn('[Import] restore failed', e);
      }
      if (cancelled) return;

      // A user-imported tree is authoritative across restarts.
      if (stored && stored.source === 'user') {
        setGedcom(stored.gedcom);
        setManifest(stored.manifest);
        setRoot(stored.root);
        setRestored(true);
        setReady(true);
        return;
      }

      // Otherwise (no tree, or a stale bundled tree), try the default bundled
      // resource.
      const resource = appConfig.defaultGedzip === 'bourbon' ? 'bourbon.gdz' : 'gedzip.gdz';
      await loadBundled(resource);
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [persistAndSet, loadBundled]);

  const importGedzip = useCallback(async (file: File): Promise<boolean> => {
    setImporting(true);
    setError(null);
    try {
      const buffer = await file.arrayBuffer();
      await persistAndSet(buffer, 'user');
      return true;
    } catch (e) {
      console.error('[Import] failed', e);
      setError(e instanceof Error ? e.message : 'Failed to import GEDZIP');
      return false;
    } finally {
      setImporting(false);
    }
  }, [persistAndSet]);

  const flush = useCallback(async () => {
    await clearAll();
    setGedcom(null);
    setManifest(null);
    setRoot(null);
    setRestored(false);
  }, []);

  return { gedcom, manifest, root, importing, error, restored, ready, importGedzip, loadBundled, flush };
}
