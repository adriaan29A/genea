import { useCallback } from 'react';
import type { GraphNode, GraphLink } from '../types';

export interface UseNodeClickHandlerOptions {
  expandNode: (node: GraphNode, isInitial?: boolean) => Promise<void>;
  setSelectedNode: React.Dispatch<React.SetStateAction<GraphNode | null>>;
  setSelectedLink: React.Dispatch<React.SetStateAction<GraphLink | null>>;
}

export interface UseNodeClickHandlerResult {
  handleNodeClick: (event: MouseEvent, node: GraphNode) => void;
}

/**
 * Node click → select + expand-if-needed. Relatives are fetched lazily on
 * first click of an unexpanded node (the "expanding ancestors" interaction).
 */
export function useNodeClickHandler(options: UseNodeClickHandlerOptions): UseNodeClickHandlerResult {
  const { expandNode, setSelectedNode, setSelectedLink } = options;

  const handleNodeClick = useCallback(
    (event: MouseEvent, node: GraphNode) => {
      event.stopPropagation();
      setSelectedNode(node);
      setSelectedLink(null);
      if (!node.expanded && !node.isLoading) {
        void expandNode(node);
      }
    },
    [expandNode, setSelectedNode, setSelectedLink],
  );

  return { handleNodeClick };
}