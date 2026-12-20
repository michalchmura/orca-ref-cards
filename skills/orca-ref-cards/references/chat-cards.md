# Fields of a chat card

`orca-card.mjs` reads one card, or a list of cards that go in one file. `examples/` in the
[repository](https://github.com/michalchmura/orca-ref-cards/tree/main/examples) has one of each.

```text
title      required
summary    required, the answer in one or two sentences
status     optional, a status word for the badge beside the title
deployment, stats, steps, table, checks, facts   at least one, shown in the order you write them
```

## Values

Where a field says *value*, give text, a number, or one of these:

```json
{ "text": "No duplicate", "status": "ok", "url": "https://…" }
{ "code": "3f9a1c07" }
{ "ref": "https://github.com/OWNER/REPO/pull/12", "title": "…", "state": "open" }
```

- `ref` is the full address of a GitHub or GitLab PR, MR or issue. `title` and `state` are looked up;
  give them only if you expect the lookup to fail. `state`: `open`, `draft`, `merged`, `closed`,
  `not_planned`, `duplicate`.
- `url` and `ref` must start with `http://` or `https://`.

## Status words

| Mark | Words |
| --- | --- |
| Green check | ok, passed, success, done, completed, deployed, live, healthy, approved, fixed |
| Red cross | failed, error, broken, down, rejected, missing |
| Amber triangle | warning, attention, degraded, flaky, blocked |
| Blue arrows | running, in progress, deploying, working |
| Amber clock | waiting, pending, queued, scheduled, planned, todo, next |
| Grey dash | skipped, cancelled, neutral, info, unknown, none |

The card shows the word you wrote. Any other word is shown in grey, and the script says so.

## Sections

```text
deployment   effect        what changed for the user
             change        {ref} or a list of them
             commit        {sha, branch, url}
             pipeline      {status, name, url, jobs: [{name, status, detail, url}]}
             environment   its name
             url           its address
             check         {status, text, url}: what you saw when you opened it
             task          value
             at            2026-01-31T14:05:00Z
stats        [{label, value, note, status}]            2 to 4 of them, short values
steps        [{title, detail: value, status}]
table        {columns: [text], rows: [[value, …]]}     2 to 4 columns
checks       [{name, status, detail, url}]
             or {passed, failed, skipped, items: […]}  for a long run: totals, and only the items
                                                       that failed or matter
facts        [{label, value}]
```

All fields of `deployment` are optional. A list has at most 100 entries; keep it far shorter.

## Options

`--no-fetch` uses the `state` you give. `--name STEM` fixes the file name and overwrites it.
`--out-dir DIR` writes somewhere else.
