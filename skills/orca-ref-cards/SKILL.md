---
name: orca-ref-cards
description: Show a result as a card in an Orca chat instead of a list of bullets. Use when you report a finished merge or deploy, test or CI results, a comparison, work with several steps and states, or key figures, and when a reply names a GitHub or GitLab pull request, merge request or issue, or an Orca agent, that the user will want to open. Skip it for short answers. Prints readable text too, so it also works for Slack and the phone.
---

# Cards in an Orca chat

There are two commands. Both write one HTML file to `$ORCA_CHAT_SCRATCH_DIR` and print the
`::orca-visual{…}` line that shows it. You pass data, never HTML.

| You report | Use |
| --- | --- |
| A merge or deploy that is done or failed | `orca-card.mjs` with `deployment` |
| Test, CI or check results with a failure, or several suites | `orca-card.mjs` with `checks` |
| Several steps, some done and some open | `orca-card.mjs` with `steps` |
| A comparison, or the same few facts about several things | `orca-card.mjs` with `table` |
| Two to four figures that are the answer | `orca-card.mjs` with `stats` |
| Four or more facts to look up later (address, login, version) | `orca-card.mjs` with `facts` |
| Only a PR, MR, issue or agent to open | `orca-ref-card.mjs` (see [Ref cards](#ref-cards)) |

Choose a card by yourself when the table fits; don't ask first. Write plain text when:

- the answer is one to three sentences, or a yes or no;
- everything passed and nobody asked for details: one sentence does;
- you are in the middle of the work, or writing to another agent, a commit, a PR or a file;
- the content is an explanation or prose. A card holds facts, not paragraphs.

One card per reply is normal. Put related sections in one card instead of making several.

## Make a card

```bash
node <this-skill-dir>/scripts/orca-card.mjs <<'JSON'
{
  "title": "Sample recipes in previews",
  "status": "live",
  "summary": "Every new preview now starts with four sample recipes.",
  "deployment": {
    "effect": "Only previews get the sample recipes. Your own recipes are not touched.",
    "change": { "ref": "https://gitlab.com/GROUP/PROJECT/-/merge_requests/43" },
    "commit": { "sha": "3f9a1c07", "branch": "main" },
    "pipeline": { "status": "passed", "url": "https://gitlab.com/GROUP/PROJECT/-/pipelines/90210",
      "jobs": [{ "name": "deploy-production", "status": "passed" }] },
    "environment": "Production",
    "url": "https://recipes.example.com",
    "check": { "status": "passed", "text": "Answers with the login page (401), as it should" },
    "task": { "text": "Sample data in previews", "status": "done" }
  }
}
JSON
```

In PowerShell, or when the data is already in a file, pass the file: `orca-card.mjs card.json`.

`title` and `summary` are required. `summary` is the answer in one or two plain sentences. Add any
of `deployment`, `stats`, `steps`, `table`, `checks` and `facts`; they show in the order you write
them. [references/chat-cards.md](references/chat-cards.md) lists every field, with the status words.
A wrong field stops with a message that names it.

Only put in what you checked. Leave a field out if you don't know it. For a PR, MR or issue give
`{"ref": "<full address>"}`: the script looks up the title and state, so a merged request never
shows as open. If the lookup fails and you give no `state`, the card says Unknown in grey.

## Put it in the reply

The script prints text first and the `::orca-visual{…}` line last. Use both, outside any code block,
with the `::orca-visual` line on a line of its own.

The card does not show in Slack, notifications, copied text or an older Orca. There the reader has
only the text. So you may shorten or reword the text, but keep in it:

- the answer;
- everything that failed, is blocked or is still open, with its error line;
- the links the user needs, as ordinary links. Write a PR or issue as `[#12](<full address>)`,
  not a bare `#12`: in a chat that runs in a folder, as a bot's does, Orca shows a bare number as
  plain words, and with the address it shows a pill with the title and state;
- what you ask the user to decide, and the evidence for it.

Never write "see the card" in place of those, and don't tell the rest of the card again in your own words.

Without `ORCA_CHAT_SCRATCH_DIR` the script prints only the text. Use that as the reply.
Exit code 2 means wrong input: fix the field it names and run it again.

## Ref cards

`scripts/orca-ref-card.mjs` fetches a ref's metadata with `gh`, `glab` or `orca agent list --json`
and shows it as a card of its own.

### When to use

- You opened, updated, reviewed or merged a PR/MR: show its card.
- You are reporting on issues or handing off to another Orca agent: one card per ref.
- Skip it when `ORCA_CHAT_SCRATCH_DIR` is unset (the script exits 2 and says so). Link the ref in
  text instead.
- Don't use it for refs you only mention in passing. A card is for refs the user will act on.

### Run it

```bash
node <this-skill-dir>/scripts/orca-ref-card.mjs <ref> [<ref>…]
```

Accepted refs:

| Input | Example |
| --- | --- |
| GitHub PR or issue URL (also GitHub Enterprise) | `https://github.com/OWNER/REPO/pull/12`, `…/issues/7` |
| GitLab MR or issue URL (nested groups, self-hosted) | `https://gitlab.com/GROUP/PROJECT/-/merge_requests/3` |
| GitHub short ref | `OWNER/REPO#12`, or `#12` for the `origin` remote of `--cwd` |
| GitLab MR short ref | `GROUP/PROJECT!3`, or `!3` |
| Orca agent | `orca_session_id:<uuid or 8+ char prefix>`, or a bare UUID |

Several refs go in one file, one card each (up to 20). Each run makes a new file name.

Options: `--title TEXT` sets the visual title, `--name STEM` fixes the file name (overwrites),
`--cwd DIR` picks the repo for bare `#N`, `--out-dir DIR` writes somewhere else, and `--json` prints
the fetched data without writing.

### Put the ref card in the reply

The script prints one line on stdout, for example:

```text
::orca-visual{file="ref-github-com-owner-repo-pull-12-3f9a.html" title="owner/repo#12: Fix login"}
```

Copy that line into your reply on its own line, outside any code block. At most 8 visuals per
reply, so put several refs in one run rather than running it once per ref.

### Exit codes

- `0`: file written (refs that failed show as "Couldn't load" cards and are listed on stderr).
- `1`: every ref failed (for example `gh` not logged in, or a 404). Nothing written; mention the
  refs in text.
- `2`: usage error, or no scratch dir / not writable. Skip the visual.

### What the cards show

- **PR (GitHub):** state (Open, Draft, Merged, Closed), author, `head → base`, checks
  (✗ failed, ◌ pending, ✓ passed, skipped), review decision, labels, time. Quicklinks: Open PR,
  "Changes +A −D · N files" (the diff), Checks, and the issues it closes.
- **MR (GitLab):** state, author, branches, pipeline status, labels. Quicklinks: Open MR,
  "Changes N files", Pipelines. GitLab's single-MR API has no line counts, so there are none.
- **Issue:** state (Open, Closed, Not planned, Duplicate), author, assignees, milestone,
  comments, labels, the first lines of the body.
- **Orca agent:** agent, workspace, state (Working, Blocked, Waiting, Done), worktree path, last
  reply. Orca has no link that opens a chat, so the card shows the session id and an
  `orca agent show` command as select-to-copy text, not buttons.

Cards are snapshots taken when the script runs. Times are absolute UTC. Make a new card for
fresh data instead of saying a card is live.

### Requirements

Node 20+, plus whichever of `gh`, `glab` and `orca` the refs need, logged in. Agents on paired
Orca hosts are not in `orca agent list`, so their ids fail with a clear message.
