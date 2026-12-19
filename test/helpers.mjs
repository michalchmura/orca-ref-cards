import { readFileSync } from 'node:fs';
import { RefError } from '../skills/orca-ref-cards/scripts/lib/parse.mjs';

export const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

/** A fake `run(cmd, args)` that answers from a table of `"cmd arg arg…"` -> stdout, and records calls. */
export function fakeRun(table) {
  const calls = [];
  const run = (cmd, args) => {
    const key = [cmd, ...args].join(' ');
    calls.push(key);
    if (!(key in table)) throw new RefError(`unexpected command: ${key}`);
    const value = table[key];
    if (value instanceof Error) throw value;
    return value;
  };
  return { run, calls };
}
