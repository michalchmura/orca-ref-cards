---
name: orca-ref-cards
description: Show GitHub issues/PRs, GitLab issues/MRs and Orca agent sessions as inline cards in an Orca chat (state, author, branch, diff size, checks, labels, quicklinks). Use when a reply names a PR, MR, issue or Orca agent the user will want to see or open, such as after opening or merging a PR, when reporting on an issue, or when handing off to another agent. Only works when ORCA_CHAT_SCRATCH_DIR is set.
---

# Ref cards in an Orca chat

`scripts/orca-ref-card.mjs` fetches a ref's metadata with `gh`, `glab` or `orca agent list --json`,
writes one self-contained HTML file to `$ORCA_CHAT_SCRATCH_DIR`, and prints the
`::orca-visual{…}` line that shows it. It follows the orca-chat-visuals rules: theme tokens with
fallbacks, no scripts and no network requests from the page.

## When to use

- You opened, updated, reviewed or merged a PR/MR: show its card.
- You are reporting on issues or handing off to another Orca agent: one card per ref.
- Skip it when `ORCA_CHAT_SCRATCH_DIR` is unset (the script exits 2 and says so). Link the ref in
  text instead.
- Don't use it for refs you only mention in passing. A card is for refs the user will act on.

## Run it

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

## Put it in the reply

The script prints one line on stdout, for example:

```text
::orca-visual{file="ref-github-com-owner-repo-pull-12-3f9a.html" title="owner/repo#12: Fix login"}
```

Copy that line into your reply on its own line, outside any code block. At most 8 visuals per
reply, so put several refs in one run rather than running it once per ref.

## Exit codes

- `0`: file written (refs that failed show as "Couldn't load" cards and are listed on stderr).
- `1`: every ref failed (for example `gh` not logged in, or a 404). Nothing written; mention the
  refs in text.
- `2`: usage error, or no scratch dir / not writable. Skip the visual.

## What the cards show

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

## Requirements

Node 20+, plus whichever of `gh`, `glab` and `orca` the refs need, logged in. Agents on paired
Orca hosts are not in `orca agent list`, so their ids fail with a clear message.
