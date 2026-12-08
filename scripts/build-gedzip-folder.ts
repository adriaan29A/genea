#!/usr/bin/env node
/**
 * Build a GEDZIP (.gdz) from a canonical folder layout.
 *
 * Canonical layout (as received from genealogy tools):
 *   <folder>/
 *     <name>.ged        — the GEDCOM file (any name)
 *     <media-dir>/      — one or more folders, each a FLAT list of files
 *     <media-dir>/      —   (no subfolders)
 *
 * Output:
 *   <folder>.gdz        — ZIP: gedcom.ged at root + all media files at root
 *                         (flat, directory prefixes stripped)
 *
 * The GEDCOM's FILE values may include a directory prefix (e.g.
 * "photos/Louis_XIII.jpg"); the prefix is stripped for matching, and the
 * file is stored at the archive root so the parser's OBJE→FILE resolution
 * (which falls back to the basename) finds it directly.
 *
 * A genea.json is written at the archive root describing the graph's root
 * person (required via --root):
 *   { "rootPerson": "@I1@", "rootName": "Louis XIII CAPET" }
 * rootName is derived from the GEDCOM's NAME line for that INDI record.
 *
 * Usage:
 *   npx tsx scripts/build-gedzip-folder.ts <folder> --root @I1@ [-o <out.gdz>]
 */
import { readFileSync, readdirSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import JSZip from 'jszip';

function parseArgs(argv: string[]): { folder: string; out: string | null; root: string | null } {
  let folder = '';
  let out: string | null = null;
  let root: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '-o' || argv[i] === '--out') out = argv[++i] ?? null;
    else if (argv[i] === '--root') root = argv[++i] ?? null;
    else if (!folder) folder = argv[i];
  }
  return { folder, out, root };
}

/** List immediate children of a directory (files only, no recursion). */
function listFiles(dir: string): string[] {
  return readdirSync(dir).filter((name) => {
    const p = join(dir, name);
    return statSync(p).isFile();
  });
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
      // Scan sub-lines until the next level-0 record.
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

async function main() {
  const { folder, out, root } = parseArgs(process.argv.slice(2));
  if (!folder) {
    console.error('Usage: npx tsx scripts/build-gedzip-folder.ts <folder> --root @I1@ [-o <out.gdz>]');
    process.exit(1);
  }
  if (!root) {
    console.error('Missing required --root <xref> (e.g. --root @I1@)');
    process.exit(1);
  }
  if (!existsSync(folder) || !statSync(folder).isDirectory()) {
    console.error(`Folder not found: ${folder}`);
    process.exit(1);
  }

  // 1. Find the single .ged at the folder root.
  const rootFiles = listFiles(folder);
  const gedFiles = rootFiles.filter((f) => extname(f).toLowerCase() === '.ged');
  if (gedFiles.length === 0) {
    console.error(`No .ged file found at the root of ${folder}`);
    process.exit(1);
  }
  if (gedFiles.length > 1) {
    console.error(`Multiple .ged files found at the root of ${folder}: ${gedFiles.join(', ')}`);
    process.exit(1);
  }
  const gedName = gedFiles[0];
  const gedcomText = readFileSync(join(folder, gedName), 'utf-8');

  // 2. Derive the root person's name from the GEDCOM.
  const rootName = findPersonName(gedcomText, root);
  if (!rootName) {
    console.error(`Root person ${root} not found in ${gedName}`);
    process.exit(1);
  }

  // 3. Media folders = subdirectories of the root (each a flat file list).
  const mediaDirs = readdirSync(folder).filter((name) => {
    const p = join(folder, name);
    return statSync(p).isDirectory();
  });

  const zip = new JSZip();
  zip.file('gedcom.ged', gedcomText);
  zip.file(
    'genea.json',
    JSON.stringify({ rootPerson: root, rootName: nameFromGedcom(rootName) }, null, 2),
  );

  // 4. Promote all media files flat to the archive root, detecting collisions.
  const seen = new Map<string, string>(); // basename -> source path
  let added = 0;
  for (const dir of mediaDirs) {
    const files = listFiles(join(folder, dir));
    for (const file of files) {
      const prev = seen.get(file);
      if (prev) {
        console.warn(`  [collision] "${file}" in both ${prev} and ${dir} — keeping ${prev}`);
        continue;
      }
      seen.set(file, dir);
      zip.file(file, readFileSync(join(folder, dir, file)));
      added++;
    }
  }

  const outPath = out ?? `${folder}.gdz`;
  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  writeFileSync(outPath, buffer);
  console.log(`Wrote ${outPath}: ${gedName} -> gedcom.ged, genea.json (root ${root} = ${nameFromGedcom(rootName)}), ${added} media files (${mediaDirs.length} folder(s)), ${(buffer.length / 1024).toFixed(0)} KB`);
}

main().catch((e) => {
  console.error('Build failed:', e);
  process.exit(1);
});
