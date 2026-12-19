#!/usr/bin/env node
// orca-ref-card: write an inline Orca chat card for GitHub/GitLab issues, PRs/MRs and Orca agents.
// Prints the ::orca-visual line to paste into the reply. See ../SKILL.md.

import { randomBytes } from 'node:crypto';
import { realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultRun, fetchCard } from './lib/fetch.mjs';
import { RefError, parseRef } from './lib/parse.mjs';
import { renderPage } from './lib/render.mjs';

export const MAX_REFS = 20;
const MAX_BYTES = 512 * 1024;

const USAGE = `Usage: orca-ref-card [options] <ref>...

<ref> is any of:
  https://github.com/OWNER/REPO/pull/N     https://github.com/OWNER/REPO/issues/N
  https://gitlab.com/GROUP/PROJECT/-/merge_requests/N   …/-/issues/N
  OWNER/REPO#N   #N (repo from the origin remote)   GROUP/PROJECT!N (GitLab MR)
  orca_session_id:<id or prefix>   or a bare session UUID

Options:
  --out-dir DIR   where to write (default: $ORCA_CHAT_SCRATCH_DIR)
  --name NAME     file name stem (default: ref-<first ref>-<random>)
  --title TEXT    title for the ::orca-visual line
  --cwd DIR       repo for bare #N refs (default: current directory)
  --json          print the fetched card data as JSON and write nothing
  -h, --help      show this help

Exit codes: 0 written, 1 every ref failed, 2 usage or no scratch dir.`;

export function parseArgs(argv) {
  const opts = { refs: [], json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) throw new RefError(`${arg} needs a value`);
      return argv[++i];
    };
    if (arg === '-h' || arg === '--help') opts.help = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--out-dir') opts.outDir = value();
    else if (arg === '--name') opts.name = value();
    else if (arg === '--title') opts.title = value();
    else if (arg === '--cwd') opts.cwd = value();
    else if (arg.startsWith('--')) throw new RefError(`unknown option ${arg}`);
    else opts.refs.push(arg);
  }
  return opts;
}

export function slug(text, max = 40) {
  return String(text).toLowerCase().replace(/^https?:\/\//, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '') || 'ref';
}

/** One card per ref; a ref that fails becomes an error card instead of stopping the rest. */
export function collect(inputs, ctx) {
  return inputs.map((input) => {
    try {
      return fetchCard(parseRef(input), ctx);
    } catch (error) {
      if (!(error instanceof RefError) && !(error instanceof SyntaxError)) throw error;
      return { error: error instanceof SyntaxError ? `unexpected CLI output: ${error.message}` : error.message, input };
    }
  });
}

export function defaultTitle(cards) {
  if (cards.length !== 1) return `${cards.length} references`;
  const c = cards[0];
  if (c.error) return 'Reference unavailable';
  if (c.kind === 'agent') return `Orca agent: ${c.title}`;
  return `${c.repo}${c.kind === 'mr' ? '!' : '#'}${c.number}: ${c.title}`;
}

export function directive(file, title) {
  const clean = String(title).replace(/["\\\n\r]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  return `::orca-visual{file="${file}" title="${clean}"}`;
}

export function main(argv, { env = process.env, run = defaultRun, cwd = process.cwd(), stdout = process.stdout, stderr = process.stderr, random = () => randomBytes(2).toString('hex') } = {}) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (error) {
    stderr.write(`orca-ref-card: ${error.message}\n${USAGE}\n`);
    return 2;
  }
  if (opts.help) {
    stdout.write(`${USAGE}\n`);
    return 0;
  }
  if (opts.refs.length === 0) {
    stderr.write(`orca-ref-card: no refs given\n${USAGE}\n`);
    return 2;
  }
  if (opts.refs.length > MAX_REFS) {
    stderr.write(`orca-ref-card: at most ${MAX_REFS} refs per card file\n`);
    return 2;
  }
  const outDir = opts.outDir ?? env.ORCA_CHAT_SCRATCH_DIR;
  if (!opts.json && !outDir) {
    stderr.write('orca-ref-card: ORCA_CHAT_SCRATCH_DIR is not set and no --out-dir given; skip the visual and link the refs in text\n');
    return 2;
  }

  const workdir = resolve(cwd, opts.cwd ?? '.');
  const cards = collect(opts.refs, { run: (cmd, args) => run(cmd, args, { cwd: workdir }), cwd: workdir });
  for (const card of cards) if (card.error) stderr.write(`orca-ref-card: ${card.input}: ${card.error}\n`);

  if (opts.json) {
    stdout.write(`${JSON.stringify(cards, null, 2)}\n`);
    return cards.every((c) => c.error) ? 1 : 0;
  }
  if (cards.every((c) => c.error)) return 1;

  const stem = opts.name ? slug(opts.name, 80) : `ref-${slug(opts.refs[0])}-${random()}`;
  const file = `${stem}.html`;
  const title = opts.title ?? defaultTitle(cards);
  const html = renderPage(cards, { title });
  if (Buffer.byteLength(html) > MAX_BYTES) {
    stderr.write('orca-ref-card: page is over 512 KB; pass fewer refs\n');
    return 1;
  }
  try {
    writeFileSync(join(outDir, file), html, { flag: opts.name ? 'w' : 'wx' });
  } catch (error) {
    stderr.write(`orca-ref-card: can't write ${join(outDir, file)}: ${error.message}; skip the visual\n`);
    return 2;
  }
  stderr.write(`orca-ref-card: wrote ${join(outDir, file)}\n`);
  stdout.write(`${directive(file, title)}\n`);
  return 0;
}

/** Compare real paths: the skill is usually run through a symlinked folder, and argv[1] keeps the symlink. */
function isMain() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false; // argv[1] is not a file, e.g. `node -e '...' arg`
  }
}

if (isMain()) {
  process.exitCode = main(process.argv.slice(2));
}
