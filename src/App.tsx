import { useEffect } from 'react';
import Graph from './components/Graph';
import { useGraphState } from './hooks/useGraphState';
import { useExpansion } from './hooks/useExpansion';
import { useNodeClickHandler } from './hooks/useNodeClickHandler';
import { defaultProvider } from './data/staticJsonProvider';
import { MediaDecoratedProvider } from './data/mediaDecoratedProvider';
import { createMediaStore } from './utils/mediaManifest';
import mediaManifest from './data/mediaManifest.json';
import type { MediaManifest } from './types/media';

const provider = new MediaDecoratedProvider(
  defaultProvider,
  createMediaStore(mediaManifest as MediaManifest),
);

function App() {
  const { graphData, setGraphData, selectedNode, setSelectedNode, setSelectedLink, setError } =
    useGraphState();

  const { expandNode } = useExpansion({
    provider,
    setGraphData,
    setSelectedNode,
    setError,
  });

  const { handleNodeClick } = useNodeClickHandler({ expandNode, setSelectedNode, setSelectedLink });

  // Seed the graph with the root person and expand once on mount.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const root = await provider.findRoot('@I1@');
      if (!root || cancelled) return;
      setGraphData((prev) => ({ ...prev, nodes: [...prev.nodes, root] }));
      await expandNode(root, true);
    })();
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ width: '100vw', height: '100vh', position: 'relative' }}>
      <Graph
        nodes={graphData.nodes}
        links={graphData.links}
        onNodeClick={handleNodeClick}
        selectedNode={selectedNode}
      />
    </div>
  );
}

export default App;