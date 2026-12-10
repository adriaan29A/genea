#!/usr/bin/env node
/**
 * Build the bundled GEDZIP (public/canter2.gdz) from local source data.
 *
 * Source layout (media lives in local archives, not git):
 *   gedlab/Canter2.ged   — the GEDCOM file
 *   gedlab/media/        — media files referenced by OBJE records
 *
 * Output:
 *   public/canter2.gdz   — ZIP: gedcom.ged at root + media files at root (flat)
 *
 * The GEDCOM's FILE values may include a "media/" prefix (e.g.
 * "media/DadOnBike.jpg"); the prefix is stripped for matching, and the file
 * is stored at the archive root so the parser's OBJE→FILE resolution finds
 * it directly.
 *
 * Usage:
 *   npx tsx scripts/build-gedzip.ts [--gedcom <path>] [--media <dir>] [--out <path>]
 */
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import JSZip from 'jszip';

const DEFAULT_GEDCOM = 'gedlab/Canter2.ged';
const DEFAULT_MEDIA = 'gedlab/media';
const DEFAULT_OUT = 'public/canter2.gdz';

interface Args {
  gedcom: string;
  media: string;
  out: string;
  root: string | null;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { gedcom: DEFAULT_GEDCOM, media: DEFAULT_MEDIA, out: DEFAULT_OUT, root: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--gedcom') args.gedcom = argv[++i] ?? DEFAULT_GEDCOM;
    else if (argv[i] === '--media') args.media = argv[++i] ?? DEFAULT_MEDIA;
    else if (argv[i] === '--out') args.out = argv[++i] ?? DEFAULT_OUT;
    else if (argv[i] === '--root') args.root = argv[++i] ?? null;
  }
  return args;
}

/** Normalize a GEDCOM NAME value like "Louis XIII /CAPET/" → "Louis XIII CAPET". */
function nameFromGedcom(name: string): string {
  return (
    name
      .replace(/\s*\/[^/]*\//g, (m) => ' ' + m.replace(/[\/]/g, ''))
      .replace(/\s+/g, ' ')
      .trim() || 'Unknown'
  );
}

/** Find the NAME value for an INDI record in GEDCOM text. */
function findPersonName(gedcomText: string, xref: string): string | null {
  const lines = gedcomText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === `0 ${xref} INDI`) {
      for (let j = i + 1; j < lines.length; j++) {
        const line = lines[j].trim();
        if (/^0 /.test(line)) break;
        const m = line.match(/^1 NAME\s+(.+)$/);
        if (m) return m[1];
      }
      break;
    }
  }
  return null;
}

/** Normalize a filename for matching (lowercase, collapse spaces). */
function norm(name: string): string {
  return name.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Strip the extension from a filename. */
function stem(name: string): string {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(0, i) : name;
}

/** Strip a leading directory prefix (e.g. "media/") from a path. */
function stripDirPrefix(path: string): string {
  const i = path.lastIndexOf('/');
  return i >= 0 ? path.slice(i + 1) : path;
}

/** Find a media file matching a GEDCOM FILE value, tolerating truncation. */
function findMediaFile(gedcomFile: string, mediaDir: string): string | null {
  const files = readdirSync(mediaDir);
  const target = norm(stripDirPrefix(gedcomFile));
  const targetStem = norm(stem(stripDirPrefix(gedcomFile)));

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
  const args = parseArgs(process.argv.slice(2));
  if (!existsSync(args.gedcom)) {
    console.error(`GEDCOM not found: ${args.gedcom}`);
    process.exit(1);
  }
  if (!existsSync(args.media)) {
    console.error(`Media dir not found: ${args.media}`);
    process.exit(1);
  }

  const zip = new JSZip();
  const gedcomText = readFileSync(args.gedcom, 'utf-8');
  zip.file('gedcom.ged', gedcomText);

  // genea.json (optional): root person for the graph.
  if (args.root) {
    const rootName = findPersonName(gedcomText, args.root);
    if (!rootName) {
      console.error(`Root person ${args.root} not found in ${args.gedcom}`);
      process.exit(1);
    }
    zip.file(
      'genea.json',
      JSON.stringify({ rootPerson: args.root, rootName: nameFromGedcom(rootName) }, null, 2),
    );
  }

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
    const match = findMediaFile(fileValue, args.media);
    if (!match) {
      console.warn(`  [skip] no media file for: ${fileValue}`);
      missing++;
      continue;
    }
    const data = readFileSync(join(args.media, match));
    // Flat list at archive root: use the basename so the parser's
    // OBJE→FILE resolution (which strips the media/ prefix) finds it.
    zip.file(stripDirPrefix(fileValue), data);
    added++;
  }

  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  writeFileSync(args.out, buffer);
  console.log(`Wrote ${args.out}: ${added} media files bundled, ${missing} missing, ${(buffer.length / 1024).toFixed(0)} KB`);
}

main().catch((e) => {
  console.error('Build failed:', e);
  process.exit(1);
});
