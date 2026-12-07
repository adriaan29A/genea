import type { GraphNode, GraphLink } from './index';

/** A relative discovered for a node, ready to merge into the graph. */
export interface ExpansionResult {
  /** Nodes to add (or update) — does not include the source node. */
  nodes: GraphNode[];
  /** Links connecting the source node (or among new nodes) to existing graph. */
  links: GraphLink[];
}

/**
 * Data provider interface for the genealogy graph.
 *
 * Constellations' LLM/API machinery is replaced by a simple, synchronous
 * provider backed by static JSON (or a parsed GEDCOM tree). The graph is
 * bipartite: person nodes connect only to family-unit nodes, and family-unit
 * nodes connect to spouses + children.
 *
 * `getRelatives` is polymorphic — it answers "who is connected to this node?"
 * for both person nodes (→ their family units) and unit nodes (→ spouses +
 * children).
 */
export interface GenealogyDataProvider {
  /** Find the root person to start the tree from (e.g. by record ID or name). */
  findRoot(query: string): Promise<GraphNode | null>;
  /** Given a person or unit node, return its connected nodes + links. */
  getRelatives(node: GraphNode): Promise<ExpansionResult>;
  /**
   * Whether clicking this node would reveal a unit node not already visible
   * in the graph. Used to show a visual cue (e.g. a spinning rim) on
   * expandable nodes. Optional — if not implemented, no cue is shown.
   *
   * `visibleNodeIds` is the set of node ids currently rendered in the graph.
   */
  canExpand?(node: GraphNode, visibleNodeIds: Set<string>): boolean;
}

/** In-memory provider built from a flat records map. Useful for static JSON. */
export interface StaticRecordMap {
  people: Record<string, Omit<GraphNode, 'id'>>;
  /** Family-unit nodes. */
  units?: Record<string, Omit<GraphNode, 'id'>>;
  /** relationships keyed by node id -> array of { targetId, label } */
  relations: Record<string, { targetId: string; label: string }[]>;
}