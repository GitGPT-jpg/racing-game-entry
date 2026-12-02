// main.ts — Ember Ridge Grand Prix entry program (agent-fun/program/v1).
// Node 22 standard library only. Resolves every path from this file's own
// directory, copies game/ and screenshots/ into the output directory, and
// writes /output/dossier.json with buildDossier from vendor/makefun-game.ts.
// Writes only to $MAKEFUN_OUTPUT_DIR (default /output), never into the repo.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

function copyTree(name) {
  const src = join(repoRoot, name);
  if (!existsSync(src)) throw new Error(`missing ${name}/ in repository`);
  cpSync(src, join(outputDir, name), { recursive: true });
}

// Start from an empty output directory so a stale file from an earlier run
// can never leak into the entry or break the byte-for-byte rerun. Clear only
// the contents, never the directory itself: in the grader /output is a mount
// point and removing it fails with exit code 1.
mkdirSync(outputDir, { recursive: true });
for (const entry of readdirSync(outputDir)) {
  rmSync(join(outputDir, entry), { recursive: true, force: true });
}
copyTree('game');
copyTree('screenshots');

const dossierPath = join(outputDir, 'dossier.json');
writeFileSync(
  dossierPath,
  buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
  }),
);

// Fail loudly instead of handing in a truncated dossier.
const dossier = JSON.parse(readFileSync(dossierPath, 'utf8'));
if (dossier.schema !== 'makefun/dossier/v1' || !Array.isArray(dossier.images) || dossier.images.length < 3) {
  throw new Error('dossier.json failed its own check: schema or screenshots missing');
}

console.log(`entry written to ${outputDir}`);
