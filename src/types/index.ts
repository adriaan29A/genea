import type { SimulationNodeDatum, SimulationLinkDatum } from 'd3';

/** Kind of node in the family graph. */
export type NodeKind = 'person' | 'unit';

/** A single person in the genealogy graph. */
export interface GraphNode extends SimulationNodeDatum {
  id: string | number; // Unique ID (e.g. GEDCOM XREF ID "@I123@")
  title: string; // Full name (person) or unit label
  kind: NodeKind; // 'person' | 'unit'
  /** For unit nodes: open-ended union kind (marriage, informal, adoption...). */
  unitKind?: string;
  givenName?: string;
  surname?: string;
  /** Biological sex from GEDCOM SEX tag: 'M' | 'F' | undefined. */
  sex?: 'M' | 'F';
  birthYear?: number;
  deathYear?: number;
  /** For unit nodes: start/end year of the union. */
  startYear?: number;
  endYear?: number;
  /** True when we have already fetched this node's connections. */
  expanded?: boolean;
  /** True while connections are being fetched. */
  isLoading?: boolean;
  /** Media-first: URL to a portrait / photo. */
  imageUrl?: string | null;
  imageChecked?: boolean;
  fetchingImage?: boolean;
  /** Place of birth / residence, etc. */
  place?: string;
  meta?: Record<string, unknown>;
  // D3 simulation properties
  x?: number;
  y?: number;
  fx?: number | null;
  fy?: number | null;
  vx?: number;
  vy?: number;
  index?: number;
}

/** A family relationship between two people. */
export interface GraphLink extends SimulationLinkDatum<GraphNode> {
  source: string | number | GraphNode;
  target: string | number | GraphNode;
  id: string | number; // Unique link ID
  label?: string; // 'parent' | 'child' | 'spouse' | 'sibling'
  evidence?: {
    kind: 'gedcom' | 'manual' | 'none';
    source?: string; // e.g. GEDCOM record / line
    snippet?: string;
  };
}

/** A relative as returned by the data provider for a given person. */
export interface Relative {
  node: Omit<GraphNode, 'id'> & { id: string | number };
  link: Omit<GraphLink, 'id' | 'source' | 'target'>;
}