import { useCallback, useState } from 'react';
import type { GraphNode, GraphLink } from '../types';

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

export interface GraphState {
  graphData: GraphData;
  setGraphData: React.Dispatch<React.SetStateAction<GraphData>>;
  selectedNode: GraphNode | null;
  setSelectedNode: React.Dispatch<React.SetStateAction<GraphNode | null>>;
  selectedLink: GraphLink | null;
  setSelectedLink: React.Dispatch<React.SetStateAction<GraphLink | null>>;
  error: string | null;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
}

/**
 * Central graph state: the nodes/links arrays plus selection + error state.
 * Mirrors Constellations' useGraphState but simplified for genealogy.
 */
export function useGraphState(initial: Partial<GraphData> = {}): GraphState {
  const [graphData, setGraphData] = useState<GraphData>({
    nodes: initial.nodes ?? [],
    links: initial.links ?? [],
  });
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [selectedLink, setSelectedLink] = useState<GraphLink | null>(null);
  const [error, setError] = useState<string | null>(null);

  return { graphData, setGraphData, selectedNode, setSelectedNode, selectedLink, setSelectedLink, error, setError };
}

/** Merge new nodes/links into existing graph state (dedupes by id). */
export function mergeGraphData(
  prev: GraphData,
  nodes: GraphNode[],
  links: GraphLink[],
): GraphData {
  const nodeMap = new Map<string, GraphNode>(prev.nodes.map((n) => [String(n.id), n]));
  for (const n of nodes) {
    const key = String(n.id);
    // Prefer incoming expanded/isLoading flags but preserve positions
    const existing = nodeMap.get(key);
    nodeMap.set(key, { ...existing, ...n, x: existing?.x ?? n.x, y: existing?.y ?? n.y });
  }

  const linkMap = new Map<string, GraphLink>(prev.links.map((l) => [String(l.id), l]));
  for (const l of links) linkMap.set(String(l.id), l);

  return {
    nodes: [...nodeMap.values()],
    links: [...linkMap.values()],
  };
}

export function useMergeGraphData(): (
  nodes: GraphNode[],
  links: GraphLink[],
) => (prev: GraphData) => GraphData {
  return useCallback((nodes: GraphNode[], links: GraphLink[]) => (prev: GraphData) => mergeGraphData(prev, nodes, links), []);
}