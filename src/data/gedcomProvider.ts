import type { GenealogyDataProvider, ExpansionResult } from '../types/provider';
import type { GraphNode, GraphLink } from '../types';
import type { GedcomData } from '../utils/gedcom';

/**
 * Data provider backed by parsed GEDCOM data.
 *
 * Consumes the same { people, units, relations } shape produced by
 * parseGedcom(). Expansion looks up the source node's relations and
 * materializes the referenced nodes + links — works for both person nodes
 * (→ their family units) and unit nodes (→ spouses + children).
 */
export class GedcomProvider implements GenealogyDataProvider {
  private data: GedcomData;

  constructor(data: GedcomData) {
    this.data = data;
  }

  private lookup(id: string): Omit<GraphNode, 'id'> | undefined {
    return this.data.people[id] ?? this.data.units[id];
  }

  async findRoot(query: string): Promise<GraphNode | null> {
    // Match by id or title (case-insensitive)
    const byId = this.lookup(query);
    if (byId) return { id: query, ...byId };

    const all = { ...this.data.people, ...this.data.units };
    const entry = Object.entries(all).find(
      ([, n]) => n.title.toLowerCase() === query.toLowerCase(),
    );
    if (entry) return { id: entry[0], ...entry[1] };
    return null;
  }

  async getRelatives(node: GraphNode): Promise<ExpansionResult> {
    const relations = this.data.relations[String(node.id)] ?? [];
    const nodes: GraphNode[] = [];
    const links: GraphLink[] = [];
    const seen = new Set<string>();

    for (const rel of relations) {
      const target = this.lookup(rel.targetId);
      if (!target) continue;

      const targetNode: GraphNode = { id: rel.targetId, ...target };

      if (!seen.has(String(rel.targetId))) {
        seen.add(String(rel.targetId));
        nodes.push(targetNode);
      }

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
    const relations = this.data.relations[String(node.id)] ?? [];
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
