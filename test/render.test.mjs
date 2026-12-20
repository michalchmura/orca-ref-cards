import assert from 'node:assert/strict';
import { test } from 'node:test';
import { orcaAgentCard } from '../skills/orca-ref-cards/scripts/lib/fetch.mjs';
import { formatTime, renderCard, renderPage, safeUrl } from '../skills/orca-ref-cards/scripts/lib/render.mjs';

const pr = {
  provider: 'github', kind: 'pr', repo: 'o/r', number: 5, title: 'Fix <b>it</b>', url: 'https://github.com/o/r/pull/5', state: 'merged', author: 'me',
  branch: { head: 'fix/x', base: 'main' }, diff: { additions: 130, deletions: 14, files: 6 }, checks: { pass: 8, fail: 0, pending: 0, skipped: 12, total: 20 },
  labels: [{ name: 'type:fix', color: '1d76db' }, { name: 'x', color: 'red;background:url(x)' }],
  times: { merged: '2026-12-18T18:36:00Z' },
  links: [
    { label: 'Open PR', url: 'https://github.com/o/r/pull/5' },
    { label: 'Changes', url: 'https://github.com/o/r/pull/5/files', diff: { additions: 130, deletions: 14, files: 6 } },
    { label: 'Evil', url: 'javascript:alert(1)' },
  ],
};

test('PR card: escaped title, state pill, Changes quicklink carries the diff, unsafe links dropped', () => {
  const html = renderCard(pr);
  assert.match(html, /Fix &lt;b&gt;it&lt;\/b&gt;/);
  assert.match(html, /rc-c-gh-done"><svg.*?<\/svg>Merged</);
  assert.match(html, /href="https:\/\/github.com\/o\/r\/pull\/5\/files" target="_blank" rel="noopener noreferrer">Changes <span class="rc-diff"><b class="rc-good">\+130<\/b> <b class="rc-bad">−14<\/b> · 6 files<\/span> ↗<\/a>/);
  // The diff is in the quicklink, so the meta row does not repeat it.
  assert.equal(html.match(/\+130/g).length, 1);
  assert.match(html, /checks <b class="rc-good">✓ 8<\/b> · skipped 12/);
  assert.match(html, /merged 18 Dec 2026 18:36 UTC/);
  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, /<i style="background:#1d76db"><\/i>type:fix/);
  assert.doesNotMatch(html, /url\(x\)/);
});

test('agent card shows copyable session id and command, no fake buttons', () => {
  const html = renderCard(orcaAgentCard({ orcaSessionId: 'abcd1234-0000-4000-8000-000000000000', agent: 'claude', kind: 'chat', state: 'working', workspace: 'w', title: '<script>x</script>', updatedAt: 0 }));
  assert.match(html, /Orca agent · claude · w/);
  assert.match(html, /rc-s-working">Working/);
  assert.match(html, /<code class="rc-cmd"[^>]*>orca_session_id:abcd1234-0000-4000-8000-000000000000<\/code>/);
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /href="#"/);
});

test('error card', () => {
  const html = renderCard({ error: 'gh api failed: HTTP 404', input: 'https://github.com/o/r/pull/9' });
  assert.match(html, /Couldn't load/);
  assert.match(html, /HTTP 404/);
  assert.match(html, /Open link ↗/);
});

test('page follows the orca-chat-visuals rules', () => {
  const html = renderPage([pr], { title: 'T' });
  assert.match(html, /^<!doctype html>/);
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /100vh/);
  assert.doesNotMatch(html, /:root\s*\{/);
  // Every theme token use has a fallback.
  for (const use of html.match(/var\(--(?!rc-)[a-z0-9-]+[^)]*\)/g)) assert.match(use, /,/, use);
  // Nothing is fetched from the network.
  assert.doesNotMatch(html, /<link|<img|@import|src=/i);
});

test('helpers', () => {
  assert.equal(safeUrl('data:text/html,x'), null);
  assert.equal(safeUrl('https://a.b/c'), 'https://a.b/c');
  assert.equal(formatTime('nope'), null);
  assert.equal(formatTime('2026-01-02T03:04:05Z'), '2 Jan 2026 03:04 UTC');
});
