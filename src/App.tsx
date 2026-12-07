import { useEffect, useMemo, useRef } from 'react';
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
import { appConfig } from './config';

// Fallback provider: bundled sample tree + demo media manifest
const fallbackProvider: GenealogyDataProvider = new MediaDecoratedProvider(
  defaultProvider,
  createMediaStore(mediaManifest as MediaManifest),
);

function App() {
  const { graphData, setGraphData, selectedNode, setSelectedNode, setSelectedLink, setError } =
    useGraphState();
  const importState = useGeneaImport();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Shared file picker: opened by the corner button and the context menu.
  const openPicker = useMemo(() => () => fileInputRef.current?.click(), []);

  const onPick = useMemo(
    () => async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) await importState.importGedzip(file);
      e.target.value = '';
    },
    [importState.importGedzip],
  );

  // Build the active provider: imported GEDZIP data if present, else fallback.
  const provider = useMemo<GenealogyDataProvider>(() => {
    if (importState.gedcom) {
      const base = new GedcomProvider(importState.gedcom);
      // Manifest (if present) overrides; GEDCOM OBJE/FILE associations fill in.
      const manifestStore = importState.manifest ? createMediaStore(importState.manifest) : null;
      return new MediaDecoratedProvider(base, manifestStore, importState.gedcom.personMedia);
    }
    return fallbackProvider;
  }, [importState.gedcom, importState.manifest]);

  const { expandNode, invalidate } = useExpansion({ provider, setGraphData, setSelectedNode, setError });
  const { handleNodeClick } = useNodeClickHandler({ expandNode, setSelectedNode, setSelectedLink });

  // Stable callback: whether clicking a node would reveal a unit node not
  // already visible in the graph. The visible set is provided by the Graph.
  const canExpand = useMemo(
    () => (node: GraphNode, visible: Set<string>) =>
      provider.canExpand?.(node, visible) ?? false,
    [provider],
  );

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
        label: 'Import GEDZIP…',
        icon: '📂',
        onClick: openPicker,
      });
      return items;
    },
    [expandNode, setSelectedNode, openPicker],
  );

  // Seed the graph with the root person once the import state has settled.
  useEffect(() => {
    if (!importState.ready) return;
    let cancelled = false;
    // Invalidate any in-flight expansions from a previous provider.
    invalidate();
    // Clear any previous graph state immediately.
    setGraphData({ nodes: [], links: [] });
    (async () => {
      // Root: configured person, else the first person in the imported data,
      // else the sample root.
      const configuredRoot = appConfig.rootPerson;
      const firstPerson = importState.gedcom
        ? Object.keys(importState.gedcom.people)[0]
        : null;
      const rootId = configuredRoot ?? firstPerson ?? '@I1@';
      const root = await provider.findRoot(rootId);
      if (!root || cancelled) return;
      setGraphData({ nodes: [root], links: [] });
      await expandNode(root, true);
    })();
    return () => {
      cancelled = true;
    };
  }, [provider, importState.gedcom, importState.ready, invalidate]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ width: '100vw', height: '100vh', position: 'relative' }}>
      <ImportButton
        onOpenPicker={openPicker}
        importGedzip={importState.importGedzip}
        importing={importState.importing}
        error={importState.error}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".gdz,.zip,.ged,.txt"
        style={{ display: 'none' }}
        onChange={onPick}
      />
      <Graph
        nodes={graphData.nodes}
        links={graphData.links}
        onNodeClick={handleNodeClick}
        onNodeContextMenu={handleNodeContextMenu}
        canExpand={canExpand}
        selectedNode={selectedNode}
      />
    </div>
  );
}

export default App;