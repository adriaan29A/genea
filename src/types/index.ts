import type { SimulationNodeDatum, SimulationLinkDatum } from 'd3';

/** Kind of person node in the family graph. */
export type PersonKind = 'self' | 'ancestor' | 'descendant' | 'sibling' | 'spouse';

/** A single person in the genealogy graph. */
export interface GraphNode extends SimulationNodeDatum {
  id: string | number; // Unique ID (e.g. GEDCOM record ID)
  title: string; // Full name
  kind: PersonKind; // Role relative to the root
  givenName?: string;
  surname?: string;
  birthYear?: number;
  deathYear?: number;
  /** True when we have already fetched this person's relatives (node, not leaf). */
  expanded?: boolean;
  /** True while relatives are being fetched. */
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