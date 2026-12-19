import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { directive, main, slug } from '../skills/orca-ref-cards/scripts/orca-ref-card.mjs';
import { fakeRun, fixture } from './helpers.mjs';

function sink() {
  const out = { text: '' };
  out.write = (s) => { out.text += s; };
  return out;
}

const table = {
  'gh api repos/stablyai/orca/issues/73809': fixture('gh-issues-73809.json'),
  'orca agent list --json': fixture('orca-agent-list.json'),
};

test('writes one HTML file to ORCA_CHAT_SCRATCH_DIR and prints the directive', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orc-'));
  const stdout = sink();
  const stderr = sink();
  const code = main(['https://github.com/stablyai/orca/issues/73809', 'orca_session_id:188b6b69-2534'], { env: { ORCA_CHAT_SCRATCH_DIR: dir }, run: fakeRun(table).run, stdout, stderr, random: () => 'abcd' });
  assert.equal(code, 0);
  const files = readdirSync(dir);
  assert.deepEqual(files, ['ref-github-com-stablyai-orca-issues-73809-abcd.html']);
  assert.equal(stdout.text, `::orca-visual{file="${files[0]}" title="2 references"}\n`);
  const html = readFileSync(join(dir, files[0]), 'utf8');
  assert.equal((html.match(/<article/g) ?? []).length, 2);
});

test('partial failure still writes; total failure exits 1 and writes nothing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orc-'));
  const stderr = sink();
  assert.equal(main(['stablyai/orca#73809', 'bogus'], { env: { ORCA_CHAT_SCRATCH_DIR: dir }, run: fakeRun(table).run, stdout: sink(), stderr, random: () => '0001' }), 0);
  assert.match(stderr.text, /bogus: unrecognised ref/);
  const dir2 = mkdtempSync(join(tmpdir(), 'orc-'));
  assert.equal(main(['bogus'], { env: { ORCA_CHAT_SCRATCH_DIR: dir2 }, run: fakeRun({}).run, stdout: sink(), stderr: sink() }), 1);
  assert.deepEqual(readdirSync(dir2), []);
});

test('no scratch dir: exit 2 with advice to skip the visual', () => {
  const stderr = sink();
  assert.equal(main(['#1'], { env: {}, run: fakeRun({}).run, stdout: sink(), stderr }), 2);
  assert.match(stderr.text, /skip the visual/);
});

test('--json prints data and writes nothing; usage errors exit 2', () => {
  const stdout = sink();
  assert.equal(main(['--json', 'stablyai/orca#73809'], { env: {}, run: fakeRun(table).run, stdout, stderr: sink() }), 0);
  assert.equal(JSON.parse(stdout.text)[0].state, 'not_planned');
  assert.equal(main(['--nope'], { env: {}, stdout: sink(), stderr: sink() }), 2);
  assert.equal(main([], { env: {}, stdout: sink(), stderr: sink() }), 2);
  assert.equal(main(['--name'], { env: {}, stdout: sink(), stderr: sink() }), 2);
});

test('--name and --title; directive is safe for quotes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orc-'));
  const stdout = sink();
  assert.equal(main(['--name', 'My Card', '--title', 'Say "hi"', 'stablyai/orca#73809'], { env: { ORCA_CHAT_SCRATCH_DIR: dir }, run: fakeRun(table).run, stdout, stderr: sink() }), 0);
  assert.equal(stdout.text, '::orca-visual{file="my-card.html" title="Say hi"}\n');
  assert.deepEqual(readdirSync(dir), ['my-card.html']);
  assert.equal(directive('a.html', 'x\ny'), '::orca-visual{file="a.html" title="x y"}');
  assert.match(slug('https://GitHub.com/A/B/pull/1'), /^[a-z0-9-]+$/);
});

test('the CLI runs through a symlinked skill folder', () => {
  const link = join(mkdtempSync(join(tmpdir(), 'orc-')), 'orca-ref-cards');
  symlinkSync(fileURLToPath(new URL('../skills/orca-ref-cards', import.meta.url)), link, 'dir');
  const result = spawnSync(process.execPath, [join(link, 'scripts/orca-ref-card.mjs'), '--help'], { encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /^Usage: orca-ref-card/);
});
