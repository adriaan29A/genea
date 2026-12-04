import type { GenealogyDataProvider, ExpansionResult } from '../types/provider';
import type { GraphNode } from '../types';
import type { MediaManifestStore } from '../utils/mediaManifest';
import { loadMediaUrl } from '../utils/indexeddb';

/**
 * Wraps a GenealogyDataProvider and decorates every returned node with
 * `imageUrl` from the media manifest, resolving the manifest's media path
 * against IndexedDB (where GEDZIP media blobs are stored).
 *
 * Resolution order:
 *   1. Node already has imageUrl → keep it
 *   2. Manifest has an entry for the node's XREF ID → resolve its `primary`
 *      path against IndexedDB → object URL
 *   3. Otherwise → no image (imageChecked = true)
 *
 * The graph layer never knows about the manifest or IndexedDB — it just sees
 * nodes with imageUrl set.
 */
export class MediaDecoratedProvider implements GenealogyDataProvider {
  constructor(
    private inner: GenealogyDataProvider,
    private media: MediaManifestStore,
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

  /** Attach imageUrl from the manifest, resolving against IndexedDB. */
  private async decorate(node: GraphNode): Promise<GraphNode> {
    if (node.imageUrl) return node;
    const kind = node.kind === 'unit' ? 'unit' : 'person';
    const lookup = this.media.lookup(String(node.id), kind);
    if (!lookup.entry) return { ...node, imageChecked: true };

    const path = lookup.entry.thumb ?? lookup.entry.primary;
    // Path may be a URL already (hosted media) or a path inside the GEDZIP.
    if (/^https?:\/\//.test(path)) {
      return { ...node, imageUrl: path, imageChecked: true };
    }
    const url = await loadMediaUrl(path);
    if (!url) return { ...node, imageChecked: true };
    return { ...node, imageUrl: url, imageChecked: true };
  }
}
