/**
 * App configuration.
 *
 * The root person is the starting node of the tree. It can be specified by
 * GEDCOM XREF ID (e.g. "@I41@") or by name (case-insensitive substring).
 * If null, the first person in the imported data is used.
 */
export const appConfig = {
  /** Root person: XREF ID or name substring. */
  rootPerson: '@I41@',
} as const;
