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
import type { GedcomData } from './utils/gedcom';
import { appConfig } from './config';

// Fallback provider: bundled sample tree + demo media manifest
const fallbackProvider: GenealogyDataProvider = new MediaDecoratedProvider(
  defaultProvider,
  createMediaStore(mediaManifest as MediaManifest),
);

/**
 * Fallback root heuristic for gedzips without genea.json: pick the person
 * with the most media in the largest connected component of the family graph.
 * This matches the "show me people with photos" intent.
 */
function heuristicRoot(gedcom: GedcomData): string | null {
  const people = gedcom.people;
  const relations = gedcom.relations;
  const personMedia = gedcom.personMedia;
  if (Object.keys(people).length === 0) return null;

  // Build person adjacency via family units (bipartite: person <-> unit).
  const personToUnits: Record<string, string[]> = {};
  for (const [pid, rels] of Object.entries(relations)) {
    if (!people[pid]) continue;
    const units = rels
      .filter((r) => r.label === 'spouse-in' || r.label === 'child-of')
      .map((r) => r.targetId);
    if (units.length) personToUnits[pid] = units;
  }
  const unitToPeople: Record<string, string[]> = {};
  for (const [pid, units] of Object.entries(personToUnits)) {
    for (const u of units) {
      if (!unitToPeople[u]) unitToPeople[u] = [];
      unitToPeople[u].push(pid);
    }
  }

  // BFS over the bipartite graph to find connected components.
  const allPeople = Object.keys(people);
  const visited = new Set<string>();
  let largestComponent: string[] = [];
  for (const start of allPeople) {
    if (visited.has(start)) continue;
    const component: string[] = [];
    const queue = [start];
    visited.add(start);
    while (queue.length) {
      const pid = queue.pop()!;
      component.push(pid);
      for (const u of personToUnits[pid] ?? []) {
        for (const other of unitToPeople[u] ?? []) {
          if (!visited.has(other)) {
            visited.add(other);
            queue.push(other);
          }
        }
      }
    }
    if (component.length > largestComponent.length) largestComponent = component;
  }

  // In the largest component, pick the person with the most media.
  let bestPerson: { id: string; mediaCount: number } | null = null;
  for (const pid of largestComponent) {
    const count = (personMedia[pid] ?? []).length;
    if (!bestPerson || count > bestPerson.mediaCount) {
      bestPerson = { id: pid, mediaCount: count };
    }
  }
  return bestPerson?.id ?? allPeople[0];
}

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
      // Root: from genea.json (per-graph), else heuristic (most media in the
      // largest component), else the first person, else the sample root.
      const configuredRoot = importState.root?.rootPerson;
      const heuristic = importState.gedcom ? heuristicRoot(importState.gedcom) : null;
      const firstPerson = importState.gedcom
        ? Object.keys(importState.gedcom.people)[0]
        : null;
      const rootId = configuredRoot ?? heuristic ?? firstPerson ?? '@I1@';
      const root = await provider.findRoot(rootId);
      if (!root || cancelled) return;
      setGraphData({ nodes: [root], links: [] });
      await expandNode(root, true);
    })();
    return () => {
      cancelled = true;
    };
  }, [provider, importState.gedcom, importState.root, importState.ready, invalidate]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ width: '100vw', height: '100vh', position: 'relative' }}>
      <ImportButton
        onOpenPicker={openPicker}
        importGedzip={importState.importGedzip}
        loadBourbon={() => void importState.loadBundled(appConfig.gedzips.bourbon)}
        loadCanter={() => void importState.loadBundled(appConfig.gedzips.canter2)}
        loadKennedy={() => void importState.loadBundled(appConfig.gedzips.kennedy)}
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