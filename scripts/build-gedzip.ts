#!/usr/bin/env node
/**
 * Build the bundled GEDZIP (public/gedzip.gdz) from local source data.
 *
 * Source layout (not committed to git — media lives in local archives):
 *   data/gedcom/Canter.ged   — the GEDCOM file
 *   data/media/Canter/       — media files referenced by OBJE records
 *
 * Output:
 *   public/gedzip.gdz        — flat ZIP: gedcom.ged + media files
 *
 * Usage:
 *   npx tsx scripts/build-gedzip.ts
 */
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import JSZip from 'jszip';

const GEDCOM_SRC = 'data/gedcom/Canter.ged';
const MEDIA_DIR = 'data/media/Canter';
const OUT = 'public/gedzip.gdz';

/** Normalize a filename for matching (lowercase, collapse spaces). */
function norm(name: string): string {
  return name.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Strip the extension from a filename. */
function stem(name: string): string {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(0, i) : name;
}

/** Find a media file matching a GEDCOM FILE value, tolerating truncation. */
function findMediaFile(gedcomFile: string): string | null {
  const files = readdirSync(MEDIA_DIR);
  const target = norm(gedcomFile);
  const targetStem = norm(stem(gedcomFile));

  // 1. Exact match
  const exact = files.find((f) => norm(f) === target);
  if (exact) return exact;

  // 2. Stem prefix match (Ancestris truncates long filenames mid-word,
  //    e.g. "human.pdf" vs "humanitarian.pdf")
  const stemMatch = files.find((f) => {
    const s = norm(stem(f));
    return s.startsWith(targetStem) || targetStem.startsWith(s);
  });
  if (stemMatch) return stemMatch;

  // 3. Full-name prefix match (fallback)
  const prefix = files.find((f) => target.startsWith(norm(f)) || norm(f).startsWith(target));
  if (prefix) return prefix;

  return null;
}

async function main() {
  if (!existsSync(GEDCOM_SRC)) {
    console.error(`GEDCOM not found: ${GEDCOM_SRC}`);
    process.exit(1);
  }
  if (!existsSync(MEDIA_DIR)) {
    console.error(`Media dir not found: ${MEDIA_DIR}`);
    process.exit(1);
  }

  const zip = new JSZip();
  const gedcomText = readFileSync(GEDCOM_SRC, 'utf-8');
  zip.file('gedcom.ged', gedcomText);

  // Collect FILE values from OBJE records only (skip HEAD's FILE tag)
  const fileValues = new Set<string>();
  const lines = gedcomText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // A FILE tag at level 1 under an OBJE record (level 0)
    if (/^1 FILE\s+(.+)$/.test(line)) {
      // Check the preceding level-0 record is an OBJE
      for (let j = i - 1; j >= 0; j--) {
        if (/^0 /.test(lines[j])) {
          if (/^0 @.* OBJE/.test(lines[j])) {
            const m = line.match(/^1 FILE\s+(.+)$/);
            if (m) fileValues.add(m[1].trim());
          }
          break;
        }
      }
    }
  }

  let added = 0;
  let missing = 0;
  for (const fileValue of fileValues) {
    const match = findMediaFile(fileValue);
    if (!match) {
      console.warn(`  [skip] no media file for: ${fileValue}`);
      missing++;
      continue;
    }
    const data = readFileSync(join(MEDIA_DIR, match));
    // Flat list: use the GEDCOM's FILE value as the archive path so the
    // parser's OBJE→FILE resolution finds it directly.
    zip.file(fileValue, data);
    added++;
  }

  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  writeFileSync(OUT, buffer);
  console.log(`Wrote ${OUT}: ${added} media files bundled, ${missing} missing, ${(buffer.length / 1024).toFixed(0)} KB`);
}

main().catch((e) => {
  console.error('Build failed:', e);
  process.exit(1);
});
