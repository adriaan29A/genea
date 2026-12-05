import type { GraphNode, GraphLink } from '../types';

/**
 * Time-based layout helpers.
 *
 * Assigns each node a generation index (root person = 0, their family units =
 * 0, parents' units = -1, children's units = +1, ...) by walking the bipartite
 * person↔unit graph with explicit edge semantics:
 *
 *   person --child-of--> unit   : unit is one generation BELOW the person
 *   person --spouse-in--> unit  : unit is SAME generation as the person
 *   unit --spouse--> person     : person is SAME generation as the unit
 *   unit --child--> person      : person is one generation BELOW the unit
 *
 * The generation index feeds a forceY (vertical bands) and the year feeds a
 * forceX (horizontal ordering), so generations visually separate without any
 * mouse interaction.
 */

/** Year used for horizontal ordering: birth year for people, start year for units. */
export function nodeYear(node: GraphNode): number {
  if (node.kind === 'unit') return node.startYear ?? node.endYear ?? 0;
  return node.birthYear ?? 0;
}

/** True if the node has a usable year for horizontal ordering. */
export function hasYear(node: GraphNode): boolean {
  return nodeYear(node) > 0;
}

/**
 * Compute generation index for every node reachable from the root.
 *
 * Uses link labels for precise semantics (see module doc). Returns a
 * Map<nodeId, generation>.
 */
export function computeGenerations(
  nodes: GraphNode[],
  links: GraphLink[],
  rootId: string | number,
): Map<string, number> {
  const gen = new Map<string, number>();
  const byId = new Map(nodes.map((n) => [String(n.id), n]));

  // Build directed edges with generation deltas:
  //   person --child-of--> unit   : -1 (unit is parents' generation, ABOVE person)
  //   person --spouse-in--> unit  : 0
  //   unit --spouse--> person     : 0
  //   unit --child--> person      : +1 (child is BELOW unit)
  // Reverse edges use the negated delta.
  // Edges are deduped per (from,to) pair — the sample data lists relations in
  // both directions (e.g. unit lists "child" and the child lists "child-of"),
  // which would otherwise create negative cycles in the BFS.
  type Edge = { to: string; delta: number };
  const adj = new Map<string, Edge[]>();
  const edgeSeen = new Set<string>();
  const addEdge = (from: string, to: string, delta: number) => {
    const key = `${from}->${to}`;
    if (edgeSeen.has(key)) return;
    edgeSeen.add(key);
    if (!adj.has(from)) adj.set(from, []);
    adj.get(from)!.push({ to, delta });
  };

  for (const link of links) {
    const sId = typeof link.source === 'object' ? String(link.source.id) : String(link.source);
    const tId = typeof link.target === 'object' ? String(link.target.id) : String(link.target);
    const sNode = byId.get(sId);
    const tNode = byId.get(tId);
    if (!sNode || !tNode) continue;
    const label = link.label ?? '';

    let delta = 0;
    if (label === 'child-of') delta = -1; // person -> parents' unit (up a generation)
    else if (label === 'child') delta = 1; // unit -> child (down a generation)
    else delta = 0; // spouse-in / spouse

    addEdge(sId, tId, delta);
    addEdge(tId, sId, -delta);
  }

  // BFS from root, propagating generation deltas.
  const queue: { id: string; g: number }[] = [{ id: String(rootId), g: 0 }];
  gen.set(String(rootId), 0);
  while (queue.length) {
    const { id, g } = queue.shift()!;
    for (const e of adj.get(id) ?? []) {
      const ng = g + e.delta;
      const existing = gen.get(e.to);
      // Prefer the smallest (most negative) generation — ancestors win.
      if (existing === undefined || ng < existing) {
        gen.set(e.to, ng);
        queue.push({ id: e.to, g: ng });
      }
    }
  }

  return gen;
}

/** Vertical band (y) for a generation index. */
export function generationY(g: number, spacing = 160): number {
  return g * spacing;
}

/** Horizontal position (x) for a node within its band, by year. */
export function yearX(year: number, minYear: number, maxYear: number, span = 800): number {
  if (maxYear <= minYear) return 0;
  const t = (year - minYear) / (maxYear - minYear);
  return (t - 0.5) * span;
}

/**
 * Compute the horizontal target for a node, handling undated nodes.
 *
 * Undated nodes (year 0) are placed at the median year position rather than
 * the range edge, so they don't get flung to the extreme left/right.
 */
export function nodeX(
  node: GraphNode,
  minYear: number,
  maxYear: number,
  medianYear: number,
  span = 800,
): number {
  const y = nodeYear(node);
  if (y > 0) return yearX(y, minYear, maxYear, span);
  // Undated: place at the median year position (middle of the visible range)
  return yearX(medianYear, minYear, maxYear, span);
}
