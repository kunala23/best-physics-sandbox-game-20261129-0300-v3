// main.ts — the entry program. It hands the game in: it copies game/ and
// screenshots/ from this repository into the output directory and writes
// output/dossier.json with buildDossier from vendor/makefun-game.ts.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.
// Written in plain JavaScript syntax inside this .ts file so Node runs it
// as-is (type stripping) and `node --check` passes on it.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { buildDossier } from './vendor/makefun-game.ts';

const REPO_ROOT = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const DOSSIER_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

const DOSSIER_MAX_BYTES = 1536 * 1024;

function copyTree(src, dest) {
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, { recursive: true });
}

// Re-read the written dossier and check it the way a reader would: the
// schema, the cover pointer, the image count and sizes, that the text
// is present, that each image's recorded sha256 matches its bytes, and
// that the copied game payload fits the caps. Throws on the first
// problem found.
function verifyOutput(outDir) {
  const dossierPath = join(outDir, 'dossier.json');
  if (!existsSync(dossierPath)) {
    throw new Error('verifyOutput: dossier.json was not written');
  }
  const raw = readFileSync(dossierPath);
  if (raw.length > DOSSIER_MAX_BYTES) {
    throw new Error(`verifyOutput: dossier.json is ${raw.length} bytes, over the ${DOSSIER_MAX_BYTES} cap`);
  }
  const dossier = JSON.parse(raw.toString('utf8'));
  if (dossier.schema !== 'makefun/dossier/v1') {
    throw new Error(`verifyOutput: dossier schema is ${String(dossier.schema)}, expected makefun/dossier/v1`);
  }
  if (dossier.cover !== 0) {
    throw new Error(`verifyOutput: dossier cover is ${String(dossier.cover)}, expected 0`);
  }
  if (typeof dossier.text !== 'string' || dossier.text.length === 0) {
    throw new Error('verifyOutput: dossier text is missing or empty');
  }
  if (!Array.isArray(dossier.images) || dossier.images.length < 3 || dossier.images.length > 4) {
    throw new Error(`verifyOutput: dossier holds ${Array.isArray(dossier.images) ? dossier.images.length : 0} images, expected 3 or 4`);
  }
  for (const image of dossier.images) {
    if (typeof image.name !== 'string' || typeof image.base64 !== 'string' || typeof image.sha256 !== 'string') {
      throw new Error('verifyOutput: a dossier image is missing name, base64 or sha256');
    }
    const bytes = Buffer.from(image.base64, 'base64');
    if (bytes.length > 262144) {
      throw new Error(`verifyOutput: screenshot ${image.name} is ${bytes.length} bytes, over the 256 KiB cap`);
    }
    // The recorded digest must match the bytes: a truncated or swapped
    // image used to pass here because only the digest's presence was
    // checked, never its value.
    const digest = createHash('sha256').update(bytes).digest('hex');
    if (digest !== image.sha256) {
      throw new Error(`verifyOutput: screenshot ${image.name} sha256 mismatch (recorded ${image.sha256}, actual ${digest})`);
    }
    if (image.media_type !== 'image/jpeg' && image.media_type !== 'image/png') {
      throw new Error(`verifyOutput: screenshot ${image.name} has media type ${String(image.media_type)}`);
    }
  }
  const indexPath = join(outDir, 'game', 'index.html');
  if (!existsSync(indexPath)) {
    throw new Error('verifyOutput: game/index.html is missing from the output');
  }
  // The game payload must fit the caps too: count the copied files,
  // sum their bytes, and check the longest relative path. A game over
  // the caps used to pass verification and fail only at the grader.
  let gameFiles = 0;
  let gameBytes = 0;
  let longestPath = 0;
  const walk = (dir, rel) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      const relPath = rel ? `${rel}/${entry}` : entry;
      const st = statSync(full);
      if (st.isDirectory()) {
        walk(full, relPath);
      } else {
        gameFiles += 1;
        gameBytes += st.size;
        longestPath = Math.max(longestPath, Buffer.byteLength(relPath, 'utf8'));
      }
    }
  };
  walk(join(outDir, 'game'), '');
  if (gameFiles > DOSSIER_CAPS.game_max_files) {
    throw new Error(`verifyOutput: game has ${gameFiles} files, over the ${DOSSIER_CAPS.game_max_files} cap`);
  }
  if (gameBytes > DOSSIER_CAPS.game_max_bytes) {
    throw new Error(`verifyOutput: game is ${gameBytes} bytes, over the ${DOSSIER_CAPS.game_max_bytes} cap`);
  }
  if (longestPath > DOSSIER_CAPS.game_path_max_bytes) {
    throw new Error(`verifyOutput: game path of ${longestPath} bytes exceeds the ${DOSSIER_CAPS.game_path_max_bytes} cap`);
  }
  return {
    bytes: raw.length,
    images: dossier.images.length,
    textBytes: Buffer.byteLength(dossier.text, 'utf8'),
  };
}

function main() {
  const gameSrc = join(REPO_ROOT, 'game');
  const shotsSrc = join(REPO_ROOT, 'screenshots');
  if (!existsSync(gameSrc)) throw new Error(`game/ not found under ${REPO_ROOT}`);
  if (!existsSync(shotsSrc)) throw new Error(`screenshots/ not found under ${REPO_ROOT}`);

  // Start from a clean output directory so a stale file can never leak in.
  // Empty only the directory's CONTENTS, never the directory itself: in
  // the grader /output is a writable mount point on a read-only root, so
  // removing it throws EACCES and aborts the run. Creating it first also
  // covers a fresh directory that does not exist yet.
  mkdirSync(OUT_DIR, { recursive: true });
  for (const entry of readdirSync(OUT_DIR)) {
    rmSync(join(OUT_DIR, entry), { recursive: true, force: true });
  }
  copyTree(gameSrc, join(OUT_DIR, 'game'));
  copyTree(shotsSrc, join(OUT_DIR, 'screenshots'));

  const dossier = buildDossier(OUT_DIR, DOSSIER_CAPS);
  writeFileSync(join(OUT_DIR, 'dossier.json'), dossier);

  const checked = verifyOutput(OUT_DIR);
  console.log(`dossier.json: ${checked.bytes} bytes, ${checked.images} images, ${checked.textBytes} text bytes`);
  console.log(`wrote ${OUT_DIR}`);
}

main();
