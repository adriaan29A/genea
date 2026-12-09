/**
 * App configuration.
 *
 * `defaultGedzip` selects which bundled GEDZIP seeds the app on first run
 * (when no user tree is stored in IndexedDB):
 *   - 'canter'   → public/gedzip.gdz  (built from gedlab/Canter2.ged + media)
 *   - 'bourbon'  → public/bourbon.gdz (built from gedlab/bourbon/)
 *
 * During development both trees are switchable via the Load buttons; when
 * development is done, the buttons can be removed and this config decides
 * the single default view.
 */
export const appConfig: { defaultGedzip: 'canter' | 'bourbon' } = {
  /** Which bundled GEDZIP to load by default. */
  defaultGedzip: 'canter',
};
