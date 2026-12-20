#!/usr/bin/env node
// orca-card: turn structured JSON into a chat card and the readable text that goes with it.
// See ../SKILL.md and ../references/chat-cards.md.

import { randomBytes } from 'node:crypto';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CardError, cardKind, cardText, validate, walk } from './lib/cards.mjs';
import { defaultRun, fetchCard } from './lib/fetch.mjs';
import { RefError, parseRef } from './lib/parse.mjs';
import { renderChatPage } from './lib/render.mjs';
import { KNOWN_STATUSES, normalizeRefState, refState, status } from './lib/states.mjs';
import { directive, slug } from './orca-ref-card.mjs';

const MAX_BYTES = 512 * 1024;

const USAGE = `Usage: orca-card [options] [<file.json>]      (reads the JSON from stdin without a file)

Prints Markdown text, then the ::orca-visual line. Put both in the reply.

Options:
  --no-fetch      don't look up the state of PRs, MRs and issues; use the "state" given
  --out-dir DIR   where to write (default: $ORCA_CHAT_SCRATCH_DIR)
  --name NAME     file name stem (default: card-<title>-<random>)
  -h, --help      show this help

Exit codes: 0 printed (text only when there is no scratch dir), 2 wrong input.`;

export function parseArgs(argv) {
  const opts = { fetch: true };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) throw new CardError(`${arg} needs a value`);
      return argv[++i];
    };
    if (arg === '-h' || arg === '--help') opts.help = true;
    else if (arg === '--no-fetch') opts.fetch = false;
    else if (arg === '--out-dir') opts.outDir = value();
    else if (arg === '--name') opts.name = value();
    else if (arg.startsWith('--')) throw new CardError(`unknown option ${arg}`);
    else if (opts.file !== undefined) throw new CardError('only one JSON file');
    else opts.file = arg;
  }
  return opts;
}

/** Fills title and state of every ref. The forge's answer wins over what the agent wrote. */
export function resolveRefs(cards, { run, fetch, warn }) {
  const seen = new Map();
  const load = (url) => {
    if (!seen.has(url)) {
      try {
        seen.set(url, fetchCard(parseRef(url), { run, cwd: '.' }));
      } catch (error) {
        if (!(error instanceof RefError) && !(error instanceof SyntaxError)) throw error;
        warn(`couldn't look up ${url}: ${error.message}`);
        seen.set(url, null);
      }
    }
    return seen.get(url);
  };
  walk(cards, (node) => {
    if (node.ref === undefined) return;
    const live = fetch ? load(node.ref) : null;
    const { kind, provider } = parseRef(node.ref);
    const given = node.state === undefined ? undefined : normalizeRefState(kind, node.state);
    if (live) {
      if (given !== undefined && given !== live.state) warn(`${node.ref} is ${live.state}, not ${given}; the card says ${live.state}`);
      node.state = live.state;
      node.title ??= live.title || undefined;
    } else if (!refState({ provider, kind, state: given }).known) {
      warn(`the state of ${node.ref} is not known; the card says Unknown`);
    }
  });
}

export function main(argv, { env = process.env, run = defaultRun, readStdin = () => readFileSync(0, 'utf8'), stdout = process.stdout, stderr = process.stderr, random = () => randomBytes(3).toString('hex') } = {}) {
  const warn = (message) => stderr.write(`orca-card: ${message}\n`);
  let opts;
  let cards;
  try {
    opts = parseArgs(argv);
    if (opts.help) {
      stdout.write(`${USAGE}\n`);
      return 0;
    }
    cards = validate(JSON.parse(opts.file === undefined || opts.file === '-' ? readStdin() : readFileSync(opts.file, 'utf8')));
  } catch (error) {
    if (!(error instanceof CardError) && !(error instanceof SyntaxError) && !error.code) throw error;
    warn(error instanceof SyntaxError ? `not valid JSON: ${error.message}` : error.message);
    return 2;
  }

  walk(cards, (node) => {
    if (node.status !== undefined && !status(node.status).known) warn(`unknown status "${node.status}" is shown in grey; known: ${KNOWN_STATUSES.join(', ')}`);
  });
  resolveRefs(cards, { run, fetch: opts.fetch, warn });

  const text = cards.map(cardText).join('\n\n');
  const outDir = opts.outDir ?? env.ORCA_CHAT_SCRATCH_DIR;
  if (!outDir) {
    warn('ORCA_CHAT_SCRATCH_DIR is not set, so there is no card; the text stands on its own');
    stdout.write(`${text}\n`);
    return 0;
  }
  const title = cards.length === 1 ? cards[0].title : `${cards.length} cards`;
  const html = renderChatPage(cards, { title });
  const file = `${opts.name ? slug(opts.name, 80) : `card-${slug(title)}-${random()}`}.html`;
  let visual = '';
  if (Buffer.byteLength(html) > MAX_BYTES) warn('the card is over 512 KB, so only the text is printed');
  else {
    try {
      writeFileSync(join(outDir, file), html, { flag: opts.name ? 'w' : 'wx' });
      visual = `\n${directive(file, cards.length === 1 ? cardKind(cards[0]) : title)}\n`;
    } catch (error) {
      warn(`can't write ${join(outDir, file)}: ${error.message}; only the text is printed`);
    }
  }
  stdout.write(`${text}\n${visual}`);
  return 0;
}

/** Compare real paths: the skill is usually run through a symlinked folder, and argv[1] keeps the symlink. */
function isMain() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  process.exitCode = main(process.argv.slice(2));
}
