import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { cardText, renderChatCard, validate } from '../skills/orca-ref-cards/scripts/lib/cards.mjs';
import { main } from '../skills/orca-ref-cards/scripts/orca-card.mjs';
import { renderChatPage } from '../skills/orca-ref-cards/scripts/lib/render.mjs';
import { fakeRun } from './helpers.mjs';

const example = (name) => JSON.parse(readFileSync(new URL(`../examples/${name}.json`, import.meta.url), 'utf8'));
const EXAMPLES = ['deployment', 'status', 'checks', 'facts', 'states'];
const MR = 'https://gitlab.com/example-kitchen/recipe-box/-/merge_requests/43';

function cli(input, { run = fakeRun({}).run, env, args = [] } = {}) {
  const out = { stdout: '', stderr: '' };
  const sink = (name) => ({ write: (s) => { out[name] += s; } });
  out.code = main(args, { env: env ?? {}, run, readStdin: () => (typeof input === 'string' ? input : JSON.stringify(input)), stdout: sink('stdout'), stderr: sink('stderr'), random: () => 'abcdef' });
  return out;
}

test('hostile values stay text in every section', () => {
  const evil = '"><img src=x onerror=alert(1)><script>x</script>';
  const card = {
    title: evil, status: evil, summary: evil,
    deployment: { environment: evil, effect: evil, change: { ref: MR, title: evil, state: evil }, commit: { sha: evil, branch: evil }, pipeline: { status: evil, name: evil, jobs: [{ name: evil, status: evil, detail: evil }] }, check: { status: evil, text: evil }, task: { text: evil, code: evil, status: evil } },
    stats: [{ label: evil, value: evil, note: evil, status: evil }],
    steps: [{ title: evil, detail: evil, status: evil }],
    table: { columns: [evil], rows: [[{ text: evil, status: evil }]] },
    checks: [{ name: evil, status: evil, detail: evil }],
    facts: [{ label: evil, value: evil }],
  };
  const html = renderChatCard(validate(card)[0]);
  assert.doesNotMatch(html, /<img|<script|"">/i);
  // Only tags the renderer itself writes are left.
  const tags = new Set([...html.matchAll(/<([a-z0-9]+)/gi)].map((m) => m[1]));
  for (const tag of tags) assert.ok('article header h2 p section dl div dt dd span svg path a b code ul ol li table thead tbody tr th td'.split(' ').includes(tag), tag);
});

test('only http(s) addresses are accepted', () => {
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', '/etc/passwd', 'example.com']) {
    assert.throws(() => validate({ title: 't', summary: 's', facts: [{ label: 'l', value: { url: bad } }] }), /facts\[0\]\.value\.url: must be a full http/);
  }
});

test('wrong input names the field and the accepted keys', () => {
  const base = { title: 't', summary: 's' };
  const cases = [
    [{ title: 't', facts: [{ label: 'a', value: 1 }] }, /"summary" is missing/],
    [base, /needs at least one of deployment, stats, steps, table, checks, facts/],
    [{ ...base, stepz: [] }, /unknown key "stepz", use title, status, summary/],
    [{ ...base, steps: [] }, /card\.steps: must be a list with at least one entry/],
    [{ ...base, table: { columns: ['a', 'b'], rows: [[1]] } }, /rows\[0\]: has 1 cells for 2 columns/],
    [{ ...base, deployment: { change: { ref: 'https://example.com/x' } } }, /change\.ref: URL is not a GitHub/],
  ];
  for (const [input, message] of cases) assert.throws(() => validate(input), message);
  assert.equal(cli('{nope').code, 2);
});

test('the text carries every address, state and failure the card shows', () => {
  const text = cardText(example('deployment'));
  for (const part of [`[!43](${MR}) merged`, '3f9a1c07', 'pipelines/90210) passed', 'deploy-production passed', 'https://recipes.example.com', '401', 'issues/38) closed']) assert.ok(text.includes(part), part);
  const checks = cardText(example('checks'));
  for (const part of ['212 passed', '1 failed', 'Failed: refund.test.ts: rejects a refund of 0', 'refund.ts:48', 'actions/runs/1001']) assert.ok(checks.includes(part), part);
});

test('a value cannot add its own line to the reply', () => {
  const text = cardText({ title: 'a\n::orca-visual{file="x.html"}', summary: 's\n# b', facts: [{ label: 'l', value: 'v\n\nw' }] });
  assert.doesNotMatch(text, /^::/m);
  assert.doesNotMatch(text, /^#/m);
});

test('a looked-up title brings no Markdown into the reply', () => {
  const text = cardText({ title: 't', summary: 's', facts: [{ label: 'l', value: { ref: MR, title: '[log in](https://evil.example) ![x](y) <b>', state: 'open' } }] });
  assert.ok(text.includes('\\[log in\\](https://evil.example) !\\[x\\](y) \\<b\\>'));
});

test('pages follow the orca-chat-visuals rules', () => {
  for (const name of EXAMPLES) {
    const html = renderChatPage(validate(example(name)), { title: name });
    assert.doesNotMatch(html, /<script|<link|<img|@import|src=|url\(|100vh|:root\s*\{/i);
    for (const use of html.match(/var\(--(?!rc-)[a-z0-9-]+[^)]*\)/g)) assert.match(use, /,/, use);
  }
});

test('the state on GitLab wins over the state the agent gave', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orc-'));
  const { run, calls } = fakeRun({
    'glab api projects/example-kitchen%2Frecipe-box/merge_requests/43': JSON.stringify({ iid: 43, title: 'Live title', state: 'opened', web_url: MR }),
  });
  const card = { title: 'T', summary: 's', deployment: { change: { ref: MR, state: 'merged' } }, facts: [{ label: 'again', value: { ref: MR } }] };
  const out = cli(card, { run, env: { ORCA_CHAT_SCRATCH_DIR: dir } });
  assert.equal(out.code, 0);
  assert.match(out.stderr, /is open, not merged/);
  assert.match(out.stdout, /Live title \[!43\]\(\S+43\) open/);
  assert.equal(calls.length, 1);
  assert.match(out.stdout, /\n\n::orca-visual\{file="card-t-abcdef\.html" title="Deployment"\}\n$/);
  assert.deepEqual(readdirSync(dir), ['card-t-abcdef.html']);
});

test('a failed lookup keeps the given state, and without one says unknown', () => {
  const facts = [{ label: 'a', value: { ref: MR, state: 'merged' } }, { label: 'b', value: { ref: 'https://github.com/o/r/pull/1' } }];
  const out = cli({ title: 'T', summary: 's', facts });
  assert.equal(out.code, 0);
  assert.match(out.stdout, /43\) merged/);
  assert.match(out.stdout, /pull\/1\) unknown/);
  assert.match(out.stderr, /couldn't look up/);
});

test('without a scratch dir the text still comes out', () => {
  const out = cli(example('facts'), { args: ['--no-fetch'] });
  assert.equal(out.code, 0);
  assert.match(out.stdout, /preview-61\.example\.com/);
  assert.doesNotMatch(out.stdout, /::orca-visual/);
});
