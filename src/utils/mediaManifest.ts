import type { MediaManifest, MediaEntry, MediaLookup } from '../types/media';

/**
 * Loads a media manifest (sidecar JSON) and provides lookups by entity key.
 *
 * The manifest is keyed by GEDCOM XREF IDs ("@I123@", "@F45@") or normalized
 * place names. Lookups are case-insensitive and tolerant of missing "@" wrappers
 * so callers can pass either "@I123@" or "I123".
 */
export class MediaManifestStore {
  private people: Record<string, MediaEntry>;
  private units: Record<string, MediaEntry>;
  private places: Record<string, MediaEntry>;

  constructor(manifest: MediaManifest) {
    // Normalize keys once at construction so lookups are case-insensitive
    // and tolerant of missing "@" wrappers.
    this.people = MediaManifestStore.normalizeMap(manifest.people);
    this.units = MediaManifestStore.normalizeMap(manifest.units);
    this.places = MediaManifestStore.normalizeMap(manifest.places);
  }

  /** Normalize a key: strip "@" wrappers, trim, lowercase. */
  private static normalize(key: string): string {
    return key.replace(/^@/, '').replace(/@$/, '').trim().toLowerCase();
  }

  private static normalizeMap(map?: Record<string, MediaEntry>): Record<string, MediaEntry> {
    const out: Record<string, MediaEntry> = {};
    for (const [k, v] of Object.entries(map ?? {})) out[MediaManifestStore.normalize(k)] = v;
    return out;
  }

  /** Look up media for a person by XREF ID. */
  person(id: string): MediaEntry | undefined {
    return this.people[MediaManifestStore.normalize(id)];
  }

  /** Look up media for a family unit by XREF ID. */
  unit(id: string): MediaEntry | undefined {
    return this.units[MediaManifestStore.normalize(id)];
  }

  /** Look up media for a place by normalized name. */
  place(name: string): MediaEntry | undefined {
    return this.places[MediaManifestStore.normalize(name)];
  }

  /** Unified lookup: try person, then unit, then place. */
  lookup(key: string, kind: 'person' | 'unit' | 'place'): MediaLookup {
    const entry =
      kind === 'person' ? this.person(key) : kind === 'unit' ? this.unit(key) : this.place(key);
    return entry ? { entry, source: kind === 'person' ? 'people' : kind === 'unit' ? 'units' : 'places' } : {};
  }
}

/** Build a store from a raw manifest object (e.g. imported JSON). */
export function createMediaStore(manifest: MediaManifest): MediaManifestStore {
  return new MediaManifestStore(manifest);
}
