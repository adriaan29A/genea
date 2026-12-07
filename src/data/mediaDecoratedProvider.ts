import type { GenealogyDataProvider, ExpansionResult } from '../types/provider';
import type { GraphNode } from '../types';
import type { MediaManifestStore } from '../utils/mediaManifest';
import { loadMediaUrl } from '../utils/indexeddb';

/**
 * Stock portrait fallbacks for person nodes with no photo. These are
 * algorithmic placeholders (not per-person media), so they live in the
 * bundled static assets and are referenced via BASE_URL (works on subpath
 * deploys like GitHub Pages).
 */
const STOCK_MALE = `${import.meta.env.BASE_URL}media/stock/stock-image-male.png`;
const STOCK_FEMALE = `${import.meta.env.BASE_URL}media/stock/stock-image-female.png`;
const STOCK_UNIT = `${import.meta.env.BASE_URL}media/stock/stock-image-marriage-roses.png`;

/**
 * Resolves a media path (from manifest or GEDCOM FILE) to a displayable URL.
 * Paths may be hosted URLs or paths inside the GEDZIP (stored in IndexedDB).
 *
 * GEDCOM FILE values may include a directory prefix (e.g. "media/DadOnBike.jpg")
 * while the GEDZIP stores files flat at the root. We try the full path first,
 * then the basename.
 */
async function resolveMediaPath(path: string): Promise<string | null> {
  if (/^https?:\/\//.test(path)) return path;
  const url = await loadMediaUrl(path);
  if (url) return url;
  // Fallback: strip any directory prefix and try the basename.
  const i = path.lastIndexOf('/');
  if (i >= 0) {
    const base = path.slice(i + 1);
    if (base) return loadMediaUrl(base);
  }
  return null;
}

/**
 * Wraps a GenealogyDataProvider and decorates every returned node with
 * `imageUrl`.
 *
 * Resolution order:
 *   1. Node already has imageUrl → keep it
 *   2. Media manifest has an entry for the node's XREF ID → use it
 *   3. GEDCOM OBJE/FILE associations (personMedia) → use the first file
 *   4. Otherwise → no image (imageChecked = true)
 *
 * The graph layer never knows about the manifest, GEDCOM media, or IndexedDB —
 * it just sees nodes with imageUrl set.
 */
export class MediaDecoratedProvider implements GenealogyDataProvider {
  constructor(
    private inner: GenealogyDataProvider,
    private media: MediaManifestStore | null,
    /** personId → media file paths from GEDCOM OBJE records. */
    private gedcomMedia: Record<string, string[]> = {},
  ) {}

  async findRoot(query: string): Promise<GraphNode | null> {
    const node = await this.inner.findRoot(query);
    return node ? await this.decorate(node) : null;
  }

  async getRelatives(person: GraphNode): Promise<ExpansionResult> {
    const result = await this.inner.getRelatives(person);
    const nodes = await Promise.all(result.nodes.map((n) => this.decorate(n)));
    return { nodes, links: result.links };
  }

  canExpand(node: GraphNode, visibleNodeIds: Set<string>): boolean {
    return this.inner.canExpand?.(node, visibleNodeIds) ?? false;
  }

  /** Attach imageUrl from manifest or GEDCOM media, resolving against IndexedDB. */
  private async decorate(node: GraphNode): Promise<GraphNode> {
    if (node.imageUrl) return node;

    // 1. Manifest (override)
    if (this.media) {
      const kind = node.kind === 'unit' ? 'unit' : 'person';
      const lookup = this.media.lookup(String(node.id), kind);
      if (lookup.entry) {
        const path = lookup.entry.thumb ?? lookup.entry.primary;
        const url = await resolveMediaPath(path);
        if (url) return { ...node, imageUrl: url, imageChecked: true };
      }
    }

    // 2. GEDCOM OBJE/FILE associations (person nodes only)
    if (node.kind === 'person') {
      const files = this.gedcomMedia[String(node.id)] ?? [];
      for (const file of files) {
        const url = await resolveMediaPath(file);
        if (url) return { ...node, imageUrl: url, imageChecked: true };
      }
    }

    // 3. Stock portrait fallback for person nodes with no photo.
    if (node.kind === 'person') {
      const stock = node.sex === 'F' ? STOCK_FEMALE : STOCK_MALE;
      return { ...node, imageUrl: stock, imageChecked: true };
    }

    // 4. Stock fallback for unit nodes with no media.
    if (node.kind === 'unit') {
      return { ...node, imageUrl: STOCK_UNIT, imageChecked: true };
    }

    return { ...node, imageChecked: true };
  }
}
