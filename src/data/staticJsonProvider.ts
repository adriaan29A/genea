import type { GenealogyDataProvider, ExpansionResult, StaticRecordMap } from '../types/provider';
import type { GraphNode, GraphLink } from '../types';
import sampleTree from './sampleTree.json';

/**
 * A static-JSON-backed data provider.
 *
 * The records map is keyed by node id; relations map each node id to an
 * array of { targetId, label }. Expansion simply looks up the source node's
 * relations and materializes the referenced nodes + links. Works for both
 * person nodes (→ their family units) and unit nodes (→ spouses + children).
 */
export class StaticJsonProvider implements GenealogyDataProvider {
  private people: Record<string, Omit<GraphNode, 'id'>>;
  private units: Record<string, Omit<GraphNode, 'id'>>;
  private relations: Record<string, { targetId: string; label: string }[]>;

  constructor(records: StaticRecordMap) {
    this.people = records.people;
    this.units = records.units ?? {};
    this.relations = records.relations;
  }

  private lookup(id: string): Omit<GraphNode, 'id'> | undefined {
    return this.people[id] ?? this.units[id];
  }

  async findRoot(query: string): Promise<GraphNode | null> {
    // Match by id or title (case-insensitive)
    const byId = this.lookup(query);
    if (byId) return { id: query, ...byId };

    const all = { ...this.people, ...this.units };
    const entry = Object.entries(all).find(
      ([, n]) => n.title.toLowerCase() === query.toLowerCase(),
    );
    if (entry) return { id: entry[0], ...entry[1] };
    return null;
  }

  async getRelatives(node: GraphNode): Promise<ExpansionResult> {
    const relations = this.relations[String(node.id)] ?? [];
    const nodes: GraphNode[] = [];
    const links: GraphLink[] = [];
    const seen = new Set<string>();

    for (const rel of relations) {
      const target = this.lookup(rel.targetId);
      if (!target) continue;

      const targetNode: GraphNode = {
        id: rel.targetId,
        ...target,
      };

      // Add node only once
      if (!seen.has(String(rel.targetId))) {
        seen.add(String(rel.targetId));
        nodes.push(targetNode);
      }

      // Link source -> target
      const linkId = `${String(node.id)}-${rel.label}-${rel.targetId}`;
      links.push({
        id: linkId,
        source: node.id,
        target: rel.targetId,
        label: rel.label,
        evidence: { kind: 'gedcom' },
      });
    }

    return { nodes, links };
  }

  canExpand(node: GraphNode, visibleNodeIds: Set<string>): boolean {
    const relations = this.relations[String(node.id)] ?? [];
    // Clicking a person reveals all their unit relations (own marriages via
    // spouse-in, parent units via child-of). The rim shows iff that would
    // reveal at least one unit node not already visible in the graph.
    return relations.some(
      (rel) =>
        (rel.label === 'spouse-in' || rel.label === 'child-of') &&
        this.lookup(rel.targetId) !== undefined &&
        !visibleNodeIds.has(rel.targetId),
    );
  }
}

/** Default provider built from the bundled sample tree. */
export const defaultProvider: GenealogyDataProvider = new StaticJsonProvider(
  sampleTree as StaticRecordMap,
);