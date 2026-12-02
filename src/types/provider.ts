import type { GraphNode, GraphLink } from './index';

/** A relative discovered for a person, ready to merge into the graph. */
export interface ExpansionResult {
  /** Nodes to add (or update) — does not include the source person. */
  nodes: GraphNode[];
  /** Links connecting the source person (or among new nodes) to existing graph. */
  links: GraphLink[];
}

/**
 * Data provider interface for the genealogy graph.
 *
 * Constellations' LLM/API machinery is replaced by a simple, synchronous
 * provider backed by static JSON (or a parsed GEDCOM tree). Each implementation
 * answers "who are this person's relatives?" by returning new nodes and links.
 */
export interface GenealogyDataProvider {
  /** Find the root person to start the tree from (e.g. by record ID or name). */
  findRoot(query: string): Promise<GraphNode | null>;
  /** Given a person, return their parents, children, spouse(s), siblings. */
  getRelatives(person: GraphNode): Promise<ExpansionResult>;
}

/** In-memory provider built from a flat records map. Useful for static JSON. */
export interface StaticRecordMap {
  people: Record<string, Omit<GraphNode, 'id'>>;
  /** relationships keyed by person id -> array of { targetId, label } */
  relations: Record<string, { targetId: string; label: string }[]>;
}