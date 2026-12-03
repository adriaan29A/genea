import { computeGenerations, generationY, nodeYear } from './src/utils/layout';
import type { GraphNode, GraphLink } from './src/types';
import sampleTree from './src/data/sampleTree.json';

const records = sampleTree as any;
const nodes: GraphNode[] = [
  ...Object.entries(records.people).map(([id, p]) => ({ id, ...(p as any) })),
  ...Object.entries(records.units).map(([id, u]) => ({ id, ...(u as any) })),
];
const links: GraphLink[] = [];
for (const [src, rels] of Object.entries(records.relations)) {
  for (const rel of rels as any[]) {
    links.push({ id: `${src}-${rel.label}-${rel.targetId}`, source: src, target: rel.targetId, label: rel.label });
  }
}

const gens = computeGenerations(nodes, links, '@I1@');
for (const n of nodes) {
  console.log(`${n.id} (${n.kind}) "${n.title}" gen=${gens.get(String(n.id))} year=${nodeYear(n)} y=${generationY(gens.get(String(n.id)) ?? 0)}`);
}
