/**
 * Media manifest schema.
 *
 * GEDCOM 5.5.1 has no reliable media support, so media is associated with
 * people / family units / places via a sidecar JSON manifest keyed by the
 * stable GEDCOM XREF IDs (e.g. "@I123@", "@F45@").
 *
 * The manifest is a separate, versionable artifact — the GEDCOM file itself
 * is never modified.
 */

/** A single media asset attached to an entity. */
export interface MediaEntry {
  /** URL or path to the media file (relative to the app root or absolute). */
  primary: string;
  /** Optional caption shown with the media. */
  caption?: string;
  /** Optional attribution / credit line. */
  credit?: string;
  /** Optional thumbnail variant (smaller file for graph nodes). */
  thumb?: string;
}

/** Media attached to a person node, keyed by person XREF ID. */
export type PersonMediaMap = Record<string, MediaEntry>;

/** Media attached to a family-unit node, keyed by family XREF ID. */
export type UnitMediaMap = Record<string, MediaEntry>;

/** Media attached to a place, keyed by normalized place-name string. */
export type PlaceMediaMap = Record<string, MediaEntry>;

/** The full media manifest file shape. */
export interface MediaManifest {
  version: 1;
  people?: PersonMediaMap;
  units?: UnitMediaMap;
  places?: PlaceMediaMap;
}

/** Lookup result for a node: which media entry applies, if any. */
export interface MediaLookup {
  entry?: MediaEntry;
  /** Which section the entry came from (for debugging / UI badges). */
  source?: 'people' | 'units' | 'places';
}
