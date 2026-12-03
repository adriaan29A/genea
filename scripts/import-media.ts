#!/usr/bin/env node
/**
 * Media import tool.
 *
 * Scans a media folder and generates a media manifest (sidecar JSON) that
 * associates media files with GEDCOM XREF IDs.
 *
 * Matching strategy (in priority order):
 *   1. Explicit CSV mapping file (--map) — columns: id,file[,caption,credit]
 *   2. Filename convention — files named like "@I123@.jpg", "I123.jpg",
 *      "@F45@.png", "F45.png" (person = I*, unit = F*)
 *   3. Fallback: files whose name contains the XREF ID
 *
 * Usage:
 *   npx tsx scripts/import-media.ts --media ./media --out ./src/data/mediaManifest.json
 *   npx tsx scripts/import-media.ts --media ./media --map ./media-map.csv --out ./src/data/mediaManifest.json
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, extname, basename } from 'node:path';
import type { MediaManifest } from '../src/types/media';

const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.avif']);

interface Args {
  media: string;
  map?: string;
  out: string;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { media: '', out: '' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--media') args.media = argv[++i] ?? '';
    else if (argv[i] === '--map') args.map = argv[++i];
    else if (argv[i] === '--out') args.out = argv[++i] ?? '';
  }
  if (!args.media || !args.out) {
    console.error('Usage: import-media.ts --media <dir> [--map <csv>] --out <manifest.json>');
    process.exit(1);
  }
  return args;
}

/** Parse a CSV line, handling simple quoted fields. */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (const ch of line) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/** Extract an XREF ID from a filename: "@I123@", "I123", "@F45@", "F45". */
function xrefFromFilename(name: string): string | null {
  const m = name.match(/@?([IF])(\d+)@?/i);
  if (!m) return null;
  return `@${m[1].toUpperCase()}${m[2]}@`;
}

function isImage(file: string): boolean {
  return IMAGE_EXTS.has(extname(file).toLowerCase());
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!existsSync(args.media)) {
    console.error(`Media directory not found: ${args.media}`);
    process.exit(1);
  }

  const files = readdirSync(args.media).filter(isImage);
  const manifest: MediaManifest = { version: 1, people: {}, units: {}, places: {} };

  // 1. CSV mapping (highest priority)
  if (args.map && existsSync(args.map)) {
    const lines = readFileSync(args.map, 'utf-8').split(/\r?\n/).filter(Boolean);
    for (const line of lines.slice(1)) {
      // skip header
      const [id, file, caption, credit] = parseCsvLine(line);
      if (!id || !file) continue;
      const entry = { primary: file, ...(caption ? { caption } : {}), ...(credit ? { credit } : {}) };
      if (id.startsWith('@F')) manifest.units![id] = entry;
      else manifest.people![id] = entry;
    }
  }

  // 2. Filename convention
  for (const file of files) {
    const xref = xrefFromFilename(basename(file, extname(file)));
    if (!xref) continue;
    const entry = { primary: file };
    if (xref.startsWith('@F')) {
      if (!manifest.units![xref]) manifest.units![xref] = entry;
    } else {
      if (!manifest.people![xref]) manifest.people![xref] = entry;
    }
  }

  // 3. Fallback: name contains XREF ID
  for (const file of files) {
    const name = basename(file, extname(file));
    const m = name.match(/@?([IF])(\d+)@?/i);
    if (!m) continue;
    const xref = `@${m[1].toUpperCase()}${m[2]}@`;
    const entry = { primary: file };
    if (xref.startsWith('@F')) {
      if (!manifest.units![xref]) manifest.units![xref] = entry;
    } else {
      if (!manifest.people![xref]) manifest.people![xref] = entry;
    }
  }

  writeFileSync(args.out, JSON.stringify(manifest, null, 2) + '\n');
  const people = Object.keys(manifest.people ?? {}).length;
  const units = Object.keys(manifest.units ?? {}).length;
  console.log(`Wrote ${args.out}: ${people} people, ${units} units`);
}

main();
