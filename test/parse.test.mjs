import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RefError, parseRef, parseRemote } from '../skills/orca-ref-cards/scripts/lib/parse.mjs';

test('GitHub PR and issue URLs, including sub-pages and Enterprise hosts', () => {
  assert.deepEqual(parseRef('https://github.com/stablyai/orca/pull/73846'), { provider: 'github', host: 'github.com', repo: 'stablyai/orca', number: 73846, kind: 'pr' });
  assert.deepEqual(parseRef('https://github.com/stablyai/orca/pull/73846/files#diff-1'), { provider: 'github', host: 'github.com', repo: 'stablyai/orca', number: 73846, kind: 'pr' });
  assert.deepEqual(parseRef('https://github.com/a/b/issues/7?x=1'), { provider: 'github', host: 'github.com', repo: 'a/b', number: 7, kind: 'issue' });
  assert.equal(parseRef('https://ghe.example.com/team/app/pull/3').host, 'ghe.example.com');
});

test('GitLab MR and issue URLs with nested groups and self-hosted hosts', () => {
  assert.deepEqual(parseRef('https://gitlab.com/gitlab-org/cli/-/merge_requests/2000'), { provider: 'gitlab', host: 'gitlab.com', repo: 'gitlab-org/cli', number: 2000, kind: 'mr' });
  assert.deepEqual(parseRef('https://git.corp.io/a/b/c/-/issues/5'), { provider: 'gitlab', host: 'git.corp.io', repo: 'a/b/c', number: 5, kind: 'issue' });
  assert.equal(parseRef('https://gitlab.com/g/p/-/work_items/9').kind, 'issue');
  assert.equal(parseRef('https://gitlab.com/g/p/-/merge_requests/9/diffs').kind, 'mr');
});

test('short refs', () => {
  assert.deepEqual(parseRef('stablyai/orca#12'), { provider: 'github', host: 'github.com', repo: 'stablyai/orca', number: 12, kind: null });
  assert.deepEqual(parseRef('#12'), { provider: 'github', host: 'github.com', repo: null, number: 12, kind: null });
  assert.deepEqual(parseRef('group/sub/proj!4'), { provider: 'gitlab', host: 'gitlab.com', repo: 'group/sub/proj', number: 4, kind: 'mr' });
  assert.deepEqual(parseRef('!4'), { provider: 'gitlab', host: 'gitlab.com', repo: null, number: 4, kind: 'mr' });
});

test('Orca session ids: prefixed, bare UUID, prefixed short id', () => {
  const id = '188b6b69-2534-4424-b192-810d61c18c0d';
  assert.deepEqual(parseRef(`orca_session_id:${id}`), { provider: 'orca', id });
  assert.deepEqual(parseRef(id.toUpperCase()), { provider: 'orca', id });
  assert.deepEqual(parseRef('orca_session_id:188b6b69'), { provider: 'orca', id: '188b6b69' });
  // A bare hex prefix is not taken as a session id: it could be a commit hash.
  assert.throws(() => parseRef('188b6b69'), RefError);
});

test('rejects junk', () => {
  for (const bad of ['', 'hello', 'https://github.com/a/b', 'https://github.com/a/b/tree/main', 'https://example.com/x/y/-/settings/1', 'not a repo#3', 'javascript:alert(1)']) {
    assert.throws(() => parseRef(bad), RefError, bad);
  }
});

test('parseRemote reads https and ssh remotes', () => {
  assert.deepEqual(parseRemote('https://github.com/michalchmura/orca-ref-cards.git\n'), { host: 'github.com', repo: 'michalchmura/orca-ref-cards' });
  assert.deepEqual(parseRemote('git@github.com:a/b.git'), { host: 'github.com', repo: 'a/b' });
  assert.deepEqual(parseRemote('ssh://git@gitlab.com/g/s/p.git'), { host: 'gitlab.com', repo: 'g/s/p' });
  assert.equal(parseRemote('/local/path'), null);
});
