import { useCallback, useState } from 'react';
import type { GraphNode } from '../types';
import type { GenealogyDataProvider } from '../types/provider';
import type { GraphData } from './useGraphState';
import { mergeGraphData } from './useGraphState';

export interface UseExpansionOptions {
  provider: GenealogyDataProvider;
  setGraphData: React.Dispatch<React.SetStateAction<GraphData>>;
  setSelectedNode: React.Dispatch<React.SetStateAction<GraphNode | null>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
}

export interface UseExpansionResult {
  expandNode: (node: GraphNode, isInitial?: boolean) => Promise<void>;
  isProcessing: boolean;
}

/**
 * Fetches a person's relatives from the data provider and merges them into the
 * graph. Replaces Constellations' useExpansion LLM/API machinery with the
 * genealogical data provider interface.
 */
export function useExpansion(options: UseExpansionOptions): UseExpansionResult {
  const { provider, setGraphData, setSelectedNode, setError } = options;
  const [isProcessing, setIsProcessing] = useState(false);

  const expandNode = useCallback(
    async (node: GraphNode, isInitial = false) => {
      // Already expanded (or loading) — skip unless this is the initial seed
      if (!isInitial && (node.expanded || node.isLoading)) return;

      setGraphData((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => (n.id === node.id ? { ...n, isLoading: true } : n)),
      }));

      setIsProcessing(true);
      setError(null);

      try {
        const result = await provider.getRelatives(node);

        // Mark the source node expanded + no longer loading, add relatives.
        setGraphData((prev) =>
          mergeGraphData(
            { ...prev, nodes: prev.nodes.map((n) => (n.id === node.id ? { ...n, expanded: true, isLoading: false } : n)) },
            result.nodes,
            result.links,
          ),
        );

        if (isInitial) setSelectedNode(node);
      } catch (e) {
        console.error('[Expand] failed', e);
        setError(e instanceof Error ? e.message : 'Failed to load relatives');
        // Clear loading state on error
        setGraphData((prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) => (n.id === node.id ? { ...n, isLoading: false } : n)),
        }));
      } finally {
        setIsProcessing(false);
      }
    },
    [provider, setGraphData, setSelectedNode, setError],
  );

  return { expandNode, isProcessing };
}