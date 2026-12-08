import type { GraphNode } from '../types';

/**
 * GEDCOM parser.
 *
 * Parses GEDCOM 5.5.1 text (tolerant of 7.0) into the same shape the
 * StaticJsonProvider consumes: { people, units, relations }.
 *
 * GEDCOM structure (5.5.1):
 *   0 @I1@ INDI
 *     1 NAME Ada /Lovelace/
 *     1 SEX F
 *     1 BIRT
 *       2 DATE 10 DEC 1815
 *       2 PLAC London, England
 *     1 DEAT
 *       2 DATE 27 NOV 1852
 *     1 FAMS @F2@      (family as spouse)
 *     1 FAMC @F1@      (family as child)
 *   0 @F1@ FAM
 *     1 HUSB @I2@
 *     1 WIFE @I3@
 *     1 CHIL @I1@
 *     1 MARR
 *       2 DATE 2 JAN 1815
 */

export interface GedcomData {
  people: Record<string, Omit<GraphNode, 'id'>>;
  units: Record<string, Omit<GraphNode, 'id'>>;
  relations: Record<string, { targetId: string; label: string }[]>;
  /** OBJE records: objId → { file, form }. */
  media: Record<string, { file: string; form?: string }>;
  /** Person → media file paths (from OBJE links under INDI records). */
  personMedia: Record<string, string[]>;
}

/** A parsed GEDCOM line: level, tag, xref (optional), value (optional). */
interface GedLine {
  level: number;
  xref?: string;
  tag: string;
  value?: string;
}

/** Parse a single GEDCOM line. */
function parseLine(raw: string): GedLine | null {
  const line = raw.trim();
  if (!line) return null;
  const parts = line.split(/\s+/);
  const level = parseInt(parts[0], 10);
  if (isNaN(level)) return null;

  let idx = 1;
  let xref: string | undefined;
  // Level 0 records may have an XREF ID: "0 @I1@ INDI"
  if (parts[idx]?.startsWith('@') && parts[idx]?.endsWith('@')) {
    xref = parts[idx];
    idx++;
  }
  const tag = parts[idx] ?? '';
  const value = parts.slice(idx + 1).join(' ');
  return { level, xref, tag, value: value || undefined };
}

/** Parse a GEDCOM date like "10 DEC 1815" → year number, or undefined. */
function yearFromDate(date?: string): number | undefined {
  if (!date) return undefined;
  // Handle "ABT 1815", "BEF 1815", "10 DEC 1815", "1815", "1815-01-02"
  const m = date.match(/(\d{4})/);
  return m ? parseInt(m[1], 10) : undefined;
}

/** Extract a person's name from a NAME value like "Ada /Lovelace/". */
function nameFromGedcom(name?: string): string {
  if (!name) return 'Unknown';
  // "Ada /Lovelace/" → "Ada Lovelace"; "Ada" → "Ada"
  return (
    name
      .replace(/\s*\/[^/]*\//g, (m) => ' ' + m.replace(/[\/]/g, ''))
      .replace(/\s+/g, ' ')
      .trim() || 'Unknown'
  );
}

/**
 * Parse GEDCOM text into the provider data shape.
 */
export function parseGedcom(text: string): GedcomData {
  const people: GedcomData['people'] = {};
  const units: GedcomData['units'] = {};
  const relations: GedcomData['relations'] = {};
  const media: GedcomData['media'] = {};
  const personMedia: GedcomData['personMedia'] = {};

  /** Add a relation, deduping identical (targetId, label) pairs. */
  const addRelation = (from: string, targetId: string, label: string) => {
    if (!relations[from]) relations[from] = [];
    const exists = relations[from].some((r) => r.targetId === targetId && r.label === label);
    if (!exists) relations[from].push({ targetId, label });
  };

  // First pass: collect all lines
  const lines: GedLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const l = parseLine(raw);
    if (l) lines.push(l);
  }

  // Second pass: walk the tree, building records
  // We iterate with an index; each level-0 record starts a new record.
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.level !== 0) {
      i++;
      continue;
    }

    const xref = line.xref;
    const tag = line.tag;

    if (tag === 'INDI' && xref) {
      // Collect sub-lines until next level-0
      const sub: GedLine[] = [];
      let j = i + 1;
      while (j < lines.length && lines[j].level > 0) {
        sub.push(lines[j]);
        j++;
      }

      const person: Omit<GraphNode, 'id'> = { title: 'Unknown', kind: 'person' };
      let name = '';
      let sex: 'M' | 'F' | undefined;
      let birthYear: number | undefined;
      let deathYear: number | undefined;
      let place = '';

      // Walk sub-lines with depth awareness
      for (let k = 0; k < sub.length; k++) {
        const s = sub[k];
        if (s.level === 1) {
          if (s.tag === 'NAME') name = s.value ?? '';
          else if (s.tag === 'SEX') {
            const v = (s.value ?? '').trim().toUpperCase();
            if (v === 'M' || v === 'F') sex = v;
          } else if (s.tag === 'FAMS') {
            const famId = s.value;
            if (famId) addRelation(xref, famId, 'spouse-in');
          } else if (s.tag === 'FAMC') {
            const famId = s.value;
            if (famId) addRelation(xref, famId, 'child-of');
          } else if (s.tag === 'OBJE') {
            // Two forms:
            //   a) Link to a multimedia record: 1 OBJE @M00003@
            //   b) Inline multimedia: 1 OBJE / 2 FILE photos/x.jpg
            const objId = s.value;
            if (objId) {
              // Resolve the file path later (OBJE records parsed separately);
              // store the reference for now.
              if (!personMedia[xref]) personMedia[xref] = [];
              if (!personMedia[xref].includes(objId)) personMedia[xref].push(objId);
            } else {
              // Inline OBJE: look ahead for a FILE child at any deeper level.
              let kk = k + 1;
              while (kk < sub.length && sub[kk].level > 1) {
                const fileValue = sub[kk].value;
                if (sub[kk].tag === 'FILE' && fileValue) {
                  if (!personMedia[xref]) personMedia[xref] = [];
                  if (!personMedia[xref].includes(fileValue)) {
                    personMedia[xref].push(fileValue);
                  }
                  break; // first FILE only
                }
                kk++;
              }
            }
          } else if (s.tag === 'BIRT' || s.tag === 'DEAT') {
            // Look ahead for DATE / PLAC children
            let kk = k + 1;
            while (kk < sub.length && sub[kk].level > 1) {
              if (sub[kk].tag === 'DATE') {
                const y = yearFromDate(sub[kk].value);
                if (s.tag === 'BIRT' && y !== undefined) birthYear = y;
                if (s.tag === 'DEAT' && y !== undefined) deathYear = y;
              } else if (sub[kk].tag === 'PLAC' && s.tag === 'BIRT') {
                place = sub[kk].value ?? '';
              }
              kk++;
            }
          }
        }
      }

      person.title = nameFromGedcom(name);
      if (sex) person.sex = sex;
      if (birthYear !== undefined) person.birthYear = birthYear;
      if (deathYear !== undefined) person.deathYear = deathYear;
      if (place) person.place = place;
      people[xref] = person;
    } else if (tag === 'FAM' && xref) {
      const sub: GedLine[] = [];
      let j = i + 1;
      while (j < lines.length && lines[j].level > 0) {
        sub.push(lines[j]);
        j++;
      }

      const unit: Omit<GraphNode, 'id'> = { title: 'Family', kind: 'unit' };
      let husband = '';
      let wife = '';
      let startYear: number | undefined;

      for (let k = 0; k < sub.length; k++) {
        const s = sub[k];
        if (s.level === 1) {
          if (s.tag === 'HUSB') husband = s.value ?? '';
          else if (s.tag === 'WIFE') wife = s.value ?? '';
          else if (s.tag === 'CHIL') {
            const childId = s.value;
            if (childId) {
              addRelation(xref, childId, 'child');
              addRelation(childId, xref, 'child-of');
            }
          } else if (s.tag === 'MARR') {
            let kk = k + 1;
            while (kk < sub.length && sub[kk].level > 1) {
              if (sub[kk].tag === 'DATE') {
                const y = yearFromDate(sub[kk].value);
                if (y !== undefined) startYear = y;
              }
              kk++;
            }
          }
        }
      }

      // Store spouse IDs for title resolution in a second pass (people may
      // be defined later in the file than the FAM record).
      unit.meta = { husbandId: husband || undefined, wifeId: wife || undefined };
      if (startYear !== undefined) unit.startYear = startYear;
      units[xref] = unit;

      // Spouse relations (unit → spouse, person → unit)
      if (husband) {
        addRelation(xref, husband, 'spouse');
        addRelation(husband, xref, 'spouse-in');
      }
      if (wife) {
        addRelation(xref, wife, 'spouse');
        addRelation(wife, xref, 'spouse-in');
      }
    } else if (tag === 'OBJE' && xref) {
      // Multimedia record: 0 @M00001@ OBJE / 1 FILE DadOnBike.jpg / 2 FORM jpg
      const sub: GedLine[] = [];
      let j = i + 1;
      while (j < lines.length && lines[j].level > 0) {
        sub.push(lines[j]);
        j++;
      }
      let file = '';
      let form = '';
      for (const s of sub) {
        if (s.level === 1 && s.tag === 'FILE') file = s.value ?? '';
        else if (s.level === 2 && s.tag === 'FORM') form = s.value ?? '';
      }
      if (file) media[xref] = { file, form: form || undefined };
    }

    // Advance to next level-0
    while (i < lines.length && lines[i].level !== 0) i++;
    i++;
  }

  // Resolve personMedia references to actual file paths. References are
  // either OBJE ids (e.g. "@M00003@", resolved via the media map) or inline
  // file paths (e.g. "photos/x.jpg", passed through as-is).
  for (const [personId, refs] of Object.entries(personMedia)) {
    const resolved: string[] = [];
    for (const ref of refs) {
      if (ref.startsWith('@')) {
        const m = media[ref];
        if (m?.file) resolved.push(m.file);
      } else {
        resolved.push(ref);
      }
    }
    personMedia[personId] = resolved;
  }

  // Second pass: resolve unit titles from spouse names (people may be
  // defined after the FAM record in the file).
  for (const unit of Object.values(units)) {
    const meta = unit.meta as { husbandId?: string; wifeId?: string } | undefined;
    const husbName = meta?.husbandId ? nameFromGedcom(people[meta.husbandId]?.title) : '';
    const wifeName = meta?.wifeId ? nameFromGedcom(people[meta.wifeId]?.title) : '';
    unit.title = [husbName, wifeName].filter(Boolean).join(' × ') || 'Family';
    delete unit.meta;
  }

  return { people, units, relations, media, personMedia };
}
