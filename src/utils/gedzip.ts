import JSZip from 'jszip';
import { parseGedcom, type GedcomData } from './gedcom';
import type { MediaManifest } from '../types/media';

/**
 * GEDZIP (.gdz) ingestion.
 *
 * A GEDZIP is a ZIP archive containing:
 *   - gedcom.ged          (GEDCOM file, at archive root — by convention)
 *   - mediaManifest.json  (optional: XREF ID → media path mapping)
 *   - media files         (referenced by the manifest)
 *
 * Parsing extracts the GEDCOM text, the manifest (if present), and the media
 * entries as blobs keyed by their path inside the archive.
 */

export interface GedzipMediaEntry {
  /** Path inside the archive (e.g. "media/people/ada.jpg"). */
  path: string;
  /** Filename portion (used for manifest path resolution). */
  filename: string;
  /** The media blob. */
  blob: Blob;
}

export interface GedzipResult {
  /** Parsed GEDCOM data. */
  gedcom: GedcomData;
  /** Media manifest, if present in the archive. */
  manifest: MediaManifest | null;
  /** Media files found in the archive. */
  media: GedzipMediaEntry[];
  /** The raw GEDCOM text (for debugging / re-parse). */
  rawGedcom: string;
  /** Root person from genea.json, if present. */
  root: { rootPerson: string; rootName: string } | null;
}

/** Media file extensions we care about. */
const MEDIA_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.avif', '.bmp', '.tif', '.tiff']);

/** Parse a .gdz file (ArrayBuffer) into its components. */
export async function parseGedzip(buffer: ArrayBuffer): Promise<GedzipResult> {
  const zip = await JSZip.loadAsync(buffer);

  // 1. GEDCOM file — by convention at archive root, named gedcom.ged
  const gedFile = zip.file('gedcom.ged');
  if (!gedFile) {
    // Fallback: find any .ged file in the archive
    const anyGed = Object.values(zip.files).find((f) => !f.dir && f.name.toLowerCase().endsWith('.ged'));
    if (!anyGed) throw new Error('No GEDCOM file found in archive (expected gedcom.ged)');
    const rawGedcom = await anyGed.async('string');
    return buildResult(rawGedcom, zip);
  }
  const rawGedcom = await gedFile.async('string');
  return buildResult(rawGedcom, zip);
}

async function buildResult(rawGedcom: string, zip: JSZip): Promise<GedzipResult> {
  const gedcom = parseGedcom(rawGedcom);

  // 2. genea.json (optional: root person for the graph)
  let root: { rootPerson: string; rootName: string } | null = null;
  const geneaFile = zip.file('genea.json');
  if (geneaFile) {
    try {
      const parsed = JSON.parse(await geneaFile.async('string')) as {
        rootPerson?: string;
        rootName?: string;
      };
      if (parsed.rootPerson && parsed.rootName) {
        root = { rootPerson: parsed.rootPerson, rootName: parsed.rootName };
      } else {
        console.warn('[Gedzip] genea.json present but missing rootPerson/rootName — ignoring');
      }
    } catch {
      console.warn('[Gedzip] genea.json present but invalid JSON — ignoring');
    }
  }

  // 3. Media manifest (optional)
  let manifest: MediaManifest | null = null;
  const manifestFile = zip.file('mediaManifest.json');
  if (manifestFile) {
    try {
      manifest = JSON.parse(await manifestFile.async('string')) as MediaManifest;
    } catch {
      console.warn('[Gedzip] mediaManifest.json present but invalid JSON — ignoring');
    }
  }

  // 4. Media files (any non-directory file with a media extension)
  const media: GedzipMediaEntry[] = [];
  for (const [path, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    const lower = path.toLowerCase();
    if (!MEDIA_EXTS.has(lower.slice(lower.lastIndexOf('.')))) continue;
    const blob = await entry.async('blob');
    const filename = path.split('/').pop() ?? path;
    media.push({ path, filename, blob });
  }

  return { gedcom, manifest, media, rawGedcom, root };
}
