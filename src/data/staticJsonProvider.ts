import type { GenealogyDataProvider, ExpansionResult, StaticRecordMap } from '../types/provider';
import type { GraphNode, GraphLink } from '../types';
import sampleTree from './sampleTree.json';

const DEFAULT_KIND = 'relative';

/**
 * A static-JSON-backed data provider.
 *
 * The records map is keyed by person id; relations map each person id to an
 * array of { targetId, label }. Expansion simply looks up the source person's
 * relations and materializes the referenced nodes + links.
 */
export class StaticJsonProvider implements GenealogyDataProvider {
  private people: Record<string, Omit<GraphNode, 'id'>>;
  private relations: Record<string, { targetId: string; label: string }[]>;

  constructor(records: {
    people: Record<string, Omit<GraphNode, 'id'>>;
    relations: Record<string, { targetId: string; label: string }[]>;
  }) {
    this.people = records.people;
    this.relations = records.relations;
  }

  async findRoot(query: string): Promise<GraphNode | null> {
    // Match by id or title (case-insensitive)
    const byId = this.people[query];
    if (byId) return { id: query, ...byId };

    const entry = Object.entries(this.people).find(
      ([, p]) => p.title.toLowerCase() === query.toLowerCase(),
    );
    if (entry) return { id: entry[0], ...entry[1] };
    return null;
  }

  async getRelatives(person: GraphNode): Promise<ExpansionResult> {
    const relations = this.relations[String(person.id)] ?? [];
    const nodes: GraphNode[] = [];
    const links: GraphLink[] = [];
    const seen = new Set<string>();

    for (const rel of relations) {
      const target = this.people[rel.targetId];
      if (!target) continue;

      const targetNode: GraphNode = {
        id: rel.targetId,
        ...target,
        kind: target.kind ?? DEFAULT_KIND,
      };

      // Add node only once
      if (!seen.has(String(rel.targetId))) {
        seen.add(String(rel.targetId));
        nodes.push(targetNode);
      }

      // Link source -> target
      const linkId = `${String(person.id)}-${rel.label}-${rel.targetId}`;
      links.push({
        id: linkId,
        source: person.id,
        target: rel.targetId,
        label: rel.label,
        evidence: { kind: 'gedcom' },
      });
    }

    return { nodes, links };
  }
}

/** Default provider built from the bundled sample tree. */
export const defaultProvider: GenealogyDataProvider = new StaticJsonProvider(
  sampleTree as StaticRecordMap,
);