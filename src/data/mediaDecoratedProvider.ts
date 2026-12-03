import type { GenealogyDataProvider, ExpansionResult } from '../types/provider';
import type { GraphNode } from '../types';
import type { MediaManifestStore } from '../utils/mediaManifest';

/**
 * Wraps a GenealogyDataProvider and decorates every returned node with
 * `imageUrl` (and `imageChecked`) from the media manifest.
 *
 * The graph layer never knows the manifest exists — it just sees nodes with
 * imageUrl set. This keeps the provider interface clean.
 */
export class MediaDecoratedProvider implements GenealogyDataProvider {
  constructor(
    private inner: GenealogyDataProvider,
    private media: MediaManifestStore,
  ) {}

  async findRoot(query: string): Promise<GraphNode | null> {
    const node = await this.inner.findRoot(query);
    return node ? this.decorate(node) : null;
  }

  async getRelatives(person: GraphNode): Promise<ExpansionResult> {
    const result = await this.inner.getRelatives(person);
    return {
      nodes: result.nodes.map((n) => this.decorate(n)),
      links: result.links,
    };
  }

  /** Attach imageUrl from the manifest if the node has none yet. */
  private decorate(node: GraphNode): GraphNode {
    if (node.imageUrl) return node;
    const kind = node.kind === 'unit' ? 'unit' : 'person';
    const lookup = this.media.lookup(String(node.id), kind);
    if (!lookup.entry) return { ...node, imageChecked: true };
    return {
      ...node,
      imageUrl: lookup.entry.thumb ?? lookup.entry.primary,
      imageChecked: true,
    };
  }
}
