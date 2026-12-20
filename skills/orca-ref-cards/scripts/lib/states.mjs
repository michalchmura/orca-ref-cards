// One place for states: what they are called, which icon and which colour. Ref cards and chat cards
// both read it, and the values match GitHub's and GitLab's own design tokens.

import { icon } from './icons.mjs';

/** provider:kind:state -> [label, icon, colour name]. GitLab shows merged and closed issues in blue. */
const REF_STATES = {
  'github:pr:open': ['Open', 'gh-pr', 'gh-open'],
  'github:pr:draft': ['Draft', 'gh-pr-draft', 'gray'],
  'github:pr:merged': ['Merged', 'gh-merge', 'gh-done'],
  'github:pr:closed': ['Closed', 'gh-pr-closed', 'gh-closed'],
  'github:issue:open': ['Open', 'gh-issue', 'gh-open'],
  'github:issue:completed': ['Closed', 'gh-issue-closed', 'gh-done'],
  'github:issue:not_planned': ['Not planned', 'gh-skip', 'gray'],
  'github:issue:duplicate': ['Duplicate', 'gh-skip', 'gray'],
  'gitlab:mr:open': ['Open', 'gl-mr', 'gl-open'],
  'gitlab:mr:locked': ['Open', 'gl-mr', 'gl-open'],
  'gitlab:mr:draft': ['Draft', 'gl-mr', 'gl-draft'],
  'gitlab:mr:merged': ['Merged', 'gl-merge', 'gl-info'],
  'gitlab:mr:closed': ['Closed', 'gl-mr-closed', 'gl-closed'],
  'gitlab:issue:open': ['Open', 'gl-issue', 'gl-open'],
  'gitlab:issue:completed': ['Closed', 'gl-issue-closed', 'gl-info'],
};
const REF_FALLBACK_ICON = { 'github:pr': 'gh-pr', 'github:issue': 'gh-issue', 'gitlab:mr': 'gl-mr', 'gitlab:issue': 'gl-issue' };

/** `{label, icon, color, known}` of a PR, MR or issue. Anything unrecognised is grey, never green. */
export function refState({ provider, kind, state }) {
  const hit = REF_STATES[`${provider}:${kind}:${state}`];
  if (hit) return { label: hit[0], icon: icon(hit[1]), color: hit[2], known: true };
  return { label: 'Unknown', icon: icon(REF_FALLBACK_ICON[`${provider}:${kind}`] ?? 'dot'), color: 'gray', known: false };
}

/** Issues may be given as plain "closed"; the closed state of an issue is "completed". */
export function normalizeRefState(kind, state) {
  const key = String(state ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (key === 'opened') return 'open';
  return kind === 'issue' && key === 'closed' ? 'completed' : key;
}

const WORDS = {
  ok: 'ok pass passed success successful succeeded done complete completed deployed live healthy approved fixed good',
  bad: 'bad fail failed failure error broken down rejected missing',
  warn: 'warn warning attention needs_attention degraded flaky blocked',
  run: 'run running in_progress current active deploying working',
  wait: 'wait waiting pending queued todo scheduled not_started planned next',
  off: 'off skip skipped cancelled canceled neutral info unknown none',
};
const TONE_OF = Object.fromEntries(Object.entries(WORDS).flatMap(([tone, words]) => words.split(' ').map((word) => [word, tone])));
const TONE_ICON = { ok: 'check', bad: 'x', warn: 'alert', run: 'sync', wait: 'clock', off: 'dash' };
const SHORT_LABEL = { ok: 'OK', bad: 'Failed', warn: 'Warning', run: 'Running', wait: 'Waiting', off: 'Neutral', pass: 'Passed', fail: 'Failed' };
export const KNOWN_STATUSES = Object.keys(TONE_OF);

/** `{tone, label, icon, color, known}` of a status word. A word we don't know is grey, never green. */
export function status(word) {
  const key = String(word).trim().toLowerCase().replace(/[\s-]+/g, '_');
  const tone = Object.hasOwn(TONE_OF, key) ? TONE_OF[key] : 'off';
  const text = String(word).trim().replace(/_/g, ' ');
  return {
    tone,
    label: (Object.hasOwn(SHORT_LABEL, key) && SHORT_LABEL[key]) || text.charAt(0).toUpperCase() + text.slice(1),
    icon: icon(TONE_ICON[tone]),
    color: tone,
    known: Object.hasOwn(TONE_OF, key),
  };
}

// name: [light, dark]. gh-*: @primer/primitives 11.10.1 fgColor-*. gl-*: @gitlab/ui 147.1.1 badge
// tokens (500 on light, 300 on dark). The tones are GitHub's, so CI marks look the same everywhere.
const COLORS = {
  'gh-open': ['#1a7f37', '#3fb950'],
  'gh-done': ['#8250df', '#ab7df8'],
  'gh-closed': ['#d1242f', '#f85149'],
  'gl-open': ['#0d8070', '#35b597'],
  'gl-info': ['#1f73ca', '#64a7e9'],
  'gl-closed': ['#de1d4b', '#fc7988'],
  'gl-draft': ['#c74816', '#fb8017'],
  gray: ['#59636e', '#9198a1'],
  ok: ['#1a7f37', '#3fb950'],
  bad: ['#d1242f', '#f85149'],
  warn: ['#9a6700', '#d29922'],
  run: ['#0969da', '#4493f8'],
  wait: ['#9a6700', '#d29922'],
  off: ['#59636e', '#9198a1'],
};

/** `.rc-c-<name>` sets the text colour. Browsers without light-dark() keep the light value. */
export const STATE_CSS = `${Object.entries(COLORS).map(([name, [light]]) => `.rc-c-${name}{color:${light}}`).join('')}
@supports (color:light-dark(#000,#fff)){${Object.entries(COLORS).map(([name, [light, dark]]) => `.rc-c-${name}{color:light-dark(${light},${dark})}`).join('')}}`;
