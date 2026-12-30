/**
 * App configuration.
 *
 * `defaultGedzip` selects which bundled GEDZIP seeds the app on first run
 * (when no user tree is stored in IndexedDB). Each key maps to the bundled
 * resource filename in public/:
 *   - 'canter2'  → public/canter2.gdz (built from gedlab/Canter2.ged + media)
 *   - 'bourbon'  → public/bourbon.gdz (built from gedlab/bourbon/)
 *   - 'kennedy'  → public/kennedy.gdz (built from gedlab/kennedy/)
 *
 * During development all trees are switchable via the Load buttons; when
 * development is done, the buttons can be removed and this config decides
 * the single default view.
 *
 * This repo (genea) is the general-purpose viewer and defaults to 'bourbon'.
 * The genea-canter repo is a configured duplicate defaulting to 'canter2'.
 */
export const appConfig: {
  defaultGedzip: 'canter2' | 'bourbon' | 'kennedy';
  gedzips: Record<'canter2' | 'bourbon' | 'kennedy', string>;
} = {
  /** Which bundled GEDZIP to load by default. */
  defaultGedzip: 'bourbon',
  /** Bundled GEDZIP resource filenames (in public/). */
  gedzips: {
    canter2: 'canter2.gdz',
    bourbon: 'bourbon.gdz',
    kennedy: 'kennedy.gdz',
  },
};
