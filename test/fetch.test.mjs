import assert from 'node:assert/strict';
import { test } from 'node:test';
import { excerpt, fetchCard, summarizeChecks } from '../skills/orca-ref-cards/scripts/lib/fetch.mjs';
import { RefError, parseRef } from '../skills/orca-ref-cards/scripts/lib/parse.mjs';
import { fakeRun, fixture } from './helpers.mjs';

const PR_FIELDS = 'number,title,url,state,isDraft,author,headRefName,baseRefName,additions,deletions,changedFiles,labels,statusCheckRollup,reviewDecision,mergedAt,closedAt,createdAt,updatedAt,closingIssuesReferences,isCrossRepository,headRepositoryOwner';

test('GitHub PR: kind from the issues endpoint, details from gh pr view', () => {
  const { run, calls } = fakeRun({
    'gh api repos/stablyai/orca/issues/73846': fixture('gh-issues-73846.json'),
    [`gh pr view 73846 -R stablyai/orca --json ${PR_FIELDS}`]: fixture('gh-pr-73846.json'),
  });
  const card = fetchCard(parseRef('stablyai/orca#73846'), { run, cwd: '.' });
  assert.equal(calls.length, 2);
  assert.equal(card.kind, 'pr');
  assert.equal(card.state, 'merged');
  assert.equal(card.number, 73846);
  assert.ok(card.title.startsWith('fix(bots)'));
  assert.equal(card.checks.total, 55);
  const changes = card.links.find((l) => l.label === 'Changes');
  assert.equal(changes.url, 'https://github.com/stablyai/orca/pull/73846/files');
  assert.deepEqual(changes.diff, card.diff);
  assert.ok(card.links.some((l) => l.label === 'Issue #73325' && l.url === 'https://github.com/stablyai/orca/issues/73325'));
});

test('GitHub issue closed as not planned', () => {
  const { run, calls } = fakeRun({ 'gh api repos/stablyai/orca/issues/73809': fixture('gh-issues-73809.json') });
  const card = fetchCard(parseRef('https://github.com/stablyai/orca/issues/73809'), { run, cwd: '.' });
  assert.equal(calls.length, 1);
  assert.equal(card.kind, 'issue');
  assert.equal(card.state, 'not_planned');
  assert.deepEqual(card.links.map((l) => l.label), ['Open issue']);
});

test('GitHub Enterprise passes --hostname and HOST/OWNER/REPO', () => {
  const issue = JSON.stringify({ number: 3, title: 't', state: 'open', html_url: 'https://ghe.example.com/t/a/pull/3', pull_request: {} });
  const pr = JSON.stringify({ number: 3, title: 't', state: 'OPEN', isDraft: true, url: 'https://ghe.example.com/t/a/pull/3' });
  const { run } = fakeRun({
    'gh api --hostname ghe.example.com repos/t/a/issues/3': issue,
    [`gh pr view 3 -R ghe.example.com/t/a --json ${PR_FIELDS}`]: pr,
  });
  assert.equal(fetchCard(parseRef('https://ghe.example.com/t/a/pull/3'), { run, cwd: '.' }).state, 'draft');
});

test('bare #N resolves the repo from the origin remote', () => {
  const { run } = fakeRun({
    'git -C /w remote get-url origin': 'git@github.com:stablyai/orca.git\n',
    'gh api repos/stablyai/orca/issues/73809': fixture('gh-issues-73809.json'),
  });
  assert.equal(fetchCard(parseRef('#73809'), { run, cwd: '/w' }).repo, 'stablyai/orca');
});

test('bare #N in a GitLab checkout is a GitLab issue; !N is an MR', () => {
  const { run } = fakeRun({
    'git -C /w remote get-url origin': 'https://gitlab.com/gitlab-org/cli.git',
    'glab api projects/gitlab-org%2Fcli/issues/1000': fixture('glab-issue-1000.json'),
    'glab api projects/gitlab-org%2Fcli/merge_requests/2000': fixture('glab-mr-2000.json'),
  });
  assert.equal(fetchCard(parseRef('#1000'), { run, cwd: '/w' }).kind, 'issue');
  assert.equal(fetchCard(parseRef('!2000'), { run, cwd: '/w' }).kind, 'mr');
});

test('bare ref without a usable remote is a RefError', () => {
  const { run } = fakeRun({ 'git -C /w remote get-url origin': new RefError('no remote') });
  assert.throws(() => fetchCard(parseRef('#1'), { run, cwd: '/w' }), /no usable origin remote/);
});

test('GitLab MR', () => {
  const { run } = fakeRun({ 'glab api projects/gitlab-org%2Fcli/merge_requests/2000': fixture('glab-mr-2000.json') });
  const card = fetchCard(parseRef('https://gitlab.com/gitlab-org/cli/-/merge_requests/2000'), { run, cwd: '.' });
  assert.equal(card.state, 'merged');
  assert.equal(card.pipeline.status, 'success');
  assert.equal(card.diff.files, '2');
  assert.deepEqual(card.links.map((l) => l.label), ['Open MR', 'Changes', 'Pipelines']);
  assert.ok(card.labels.length > 0);
});

test('self-hosted GitLab passes --hostname', () => {
  const { run } = fakeRun({ 'glab api --hostname git.corp.io projects/a%2Fb%2Fc/issues/5': fixture('glab-issue-1000.json') });
  assert.equal(fetchCard(parseRef('https://git.corp.io/a/b/c/-/issues/5'), { run, cwd: '.' }).state, 'completed');
});

test('Orca agent by prefix; ambiguous and missing prefixes fail clearly', () => {
  const { run } = fakeRun({ 'orca agent list --json': fixture('orca-agent-list.json') });
  const card = fetchCard(parseRef('orca_session_id:188b6b69-2534'), { run, cwd: '.' });
  assert.equal(card.kind, 'agent');
  assert.equal(card.state, 'done');
  assert.equal(card.path, '/home/dev/demo-app');
  assert.equal(card.excerpt, 'Both are pushed. The Pulumi* names stay. See the README.');
  assert.deepEqual(card.commands, ['orca_session_id:188b6b69-2534-4424-b192-810d61c18c0d', 'orca agent show orca_session_id:188b6b69-2534-4424-b192-810d61c18c0d']);
  assert.throws(() => fetchCard(parseRef('orca_session_id:188b6b69'), { run, cwd: '.' }), /matches 2 agents/);
  assert.throws(() => fetchCard(parseRef('orca_session_id:ffffffff'), { run, cwd: '.' }), /no Orca agent/);
});

test('summarizeChecks counts check runs and status contexts', () => {
  assert.deepEqual(
    summarizeChecks([
      { __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SUCCESS' },
      { __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'FAILURE' },
      { __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SKIPPED' },
      { __typename: 'CheckRun', status: 'IN_PROGRESS', conclusion: '' },
      { __typename: 'StatusContext', state: 'SUCCESS' },
      { __typename: 'StatusContext', state: 'PENDING' },
      { __typename: 'StatusContext', state: 'ERROR' },
    ]),
    { pass: 2, fail: 2, pending: 2, skipped: 1, total: 7 },
  );
  assert.equal(summarizeChecks(null).total, 0);
});

test('excerpt strips Markdown but keeps identifiers', () => {
  assert.equal(excerpt('## Title\n\n**bold** `snake_case` [link](http://x) <!-- c -->\n```\ncode\n```\n- item'), 'Title bold snake_case link item');
  assert.equal(excerpt(''), null);
  assert.equal(excerpt('x'.repeat(300)).length, 240);
});
