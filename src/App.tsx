import { useEffect, useMemo } from 'react';
import Graph from './components/Graph';
import { ImportButton } from './components/ImportButton';
import { useGraphState } from './hooks/useGraphState';
import { useExpansion } from './hooks/useExpansion';
import { useNodeClickHandler } from './hooks/useNodeClickHandler';
import { useGeneaImport } from './hooks/useGeneaImport';
import { defaultProvider } from './data/staticJsonProvider';
import { GedcomProvider } from './data/gedcomProvider';
import { MediaDecoratedProvider } from './data/mediaDecoratedProvider';
import { createMediaStore } from './utils/mediaManifest';
import mediaManifest from './data/mediaManifest.json';
import type { MediaManifest } from './types/media';
import type { GenealogyDataProvider } from './types/provider';
import type { ContextMenuItem } from './components/NodeContextMenu';
import type { GraphNode } from './types';

// Fallback provider: bundled sample tree + demo media manifest
const fallbackProvider: GenealogyDataProvider = new MediaDecoratedProvider(
  defaultProvider,
  createMediaStore(mediaManifest as MediaManifest),
);

function App() {
  const { graphData, setGraphData, selectedNode, setSelectedNode, setSelectedLink, setError } =
    useGraphState();
  const importState = useGeneaImport();

  // Build the active provider: imported GEDZIP data if present, else fallback.
  const provider = useMemo<GenealogyDataProvider>(() => {
    if (importState.gedcom) {
      const base = new GedcomProvider(importState.gedcom);
      if (importState.manifest) {
        return new MediaDecoratedProvider(base, createMediaStore(importState.manifest));
      }
      return base;
    }
    return fallbackProvider;
  }, [importState.gedcom, importState.manifest]);

  const { expandNode } = useExpansion({ provider, setGraphData, setSelectedNode, setError });
  const { handleNodeClick } = useNodeClickHandler({ expandNode, setSelectedNode, setSelectedLink });

  // Build context-menu items for a right-clicked node.
  const handleNodeContextMenu = useMemo(
    () => (node: GraphNode): ContextMenuItem[] => {
      const items: ContextMenuItem[] = [];
      if (!node.expanded && !node.isLoading) {
        items.push({
          label: node.kind === 'unit' ? 'Expand spouses & children' : 'Expand family units',
          icon: '⤢',
          onClick: () => void expandNode(node),
        });
      }
      items.push({
        label: 'Show media',
        icon: '🖼',
        onClick: () => {
          // TODO: media viewer — for now, select the node
          setSelectedNode(node);
        },
      });
      items.push({
        label: 'Load new GEDCOM…',
        icon: '📂',
        onClick: () => void importState.flush(),
      });
      return items;
    },
    [expandNode, setSelectedNode, importState.flush],
  );

  // Seed the graph with the root person and expand once when the provider changes.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const root = await provider.findRoot('@I1@');
      if (!root || cancelled) return;
      setGraphData({ nodes: [root], links: [] });
      await expandNode(root, true);
    })();
    return () => {
      cancelled = true;
    };
  }, [provider]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ width: '100vw', height: '100vh', position: 'relative' }}>
      <ImportButton {...importState} />
      <Graph
        nodes={graphData.nodes}
        links={graphData.links}
        onNodeClick={handleNodeClick}
        onNodeContextMenu={handleNodeContextMenu}
        selectedNode={selectedNode}
      />
    </div>
  );
}

export default App;