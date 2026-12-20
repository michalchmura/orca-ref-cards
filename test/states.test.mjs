import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STATE_CSS, normalizeRefState, refState, status } from '../skills/orca-ref-cards/scripts/lib/states.mjs';

test('every forge state has the forge\'s own word and colour', () => {
  const expected = [
    ['github', 'pr', 'open', 'Open', '#1a7f37', '#3fb950'],
    ['github', 'pr', 'draft', 'Draft', '#59636e', '#9198a1'],
    ['github', 'pr', 'merged', 'Merged', '#8250df', '#ab7df8'],
    ['github', 'pr', 'closed', 'Closed', '#d1242f', '#f85149'],
    ['github', 'issue', 'open', 'Open', '#1a7f37', '#3fb950'],
    ['github', 'issue', 'closed', 'Closed', '#8250df', '#ab7df8'],
    ['github', 'issue', 'not planned', 'Not planned', '#59636e', '#9198a1'],
    ['gitlab', 'mr', 'opened', 'Open', '#0d8070', '#35b597'],
    ['gitlab', 'mr', 'draft', 'Draft', '#c74816', '#fb8017'],
    ['gitlab', 'mr', 'merged', 'Merged', '#1f73ca', '#64a7e9'],
    ['gitlab', 'mr', 'closed', 'Closed', '#de1d4b', '#fc7988'],
    ['gitlab', 'issue', 'closed', 'Closed', '#1f73ca', '#64a7e9'],
  ];
  for (const [provider, kind, raw, label, light, dark] of expected) {
    const state = refState({ provider, kind, state: normalizeRefState(kind, raw) });
    assert.equal(state.label, label);
    assert.ok(STATE_CSS.includes(`.rc-c-${state.color}{color:light-dark(${light},${dark})}`), `${provider} ${kind} ${raw}`);
  }
});

test('an unknown state or status is grey, never green', () => {
  for (const state of [undefined, '', 'constructor', 'weird']) {
    const r = refState({ provider: 'github', kind: 'pr', state: normalizeRefState('pr', state) });
    assert.deepEqual([r.label, r.color, r.known], ['Unknown', 'gray', false]);
  }
  for (const word of ['constructor', 'weird', 'not ok']) assert.deepEqual([status(word).tone, status(word).known], ['off', false]);
});
