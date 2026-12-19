# orca-ref-cards

Inline cards for GitHub issues and pull requests, GitLab issues and merge requests, and Orca agent
sessions, shown right in an [Orca](https://github.com/stablyai/orca) chat.

It is an agent skill plus one dependency-free Node script. The agent runs the script with a URL or
ref. The script fetches the metadata with the CLIs you are already logged in to (`gh`, `glab`,
`orca`), writes one self-contained HTML file to the chat's scratch folder, and prints the
`::orca-visual{…}` line the agent puts in its reply.

A PR card shows the state, author, `head → base`, checks, review decision and labels, with
quicklinks to the PR, its changes ("Changes +130 −14 · 6 files"), its checks and the issues it
closes. An agent card shows the agent, workspace, state, worktree and last reply, with the session
id ready to copy.

## Install

The skill is the `skills/orca-ref-cards` folder. Link it into your agents' skills folder:

```bash
git clone https://github.com/michalchmura/orca-ref-cards.git ~/src/orca-ref-cards
mkdir -p ~/.agents/skills ~/.claude/skills
ln -s ~/src/orca-ref-cards/skills/orca-ref-cards ~/.agents/skills/orca-ref-cards
ln -s ~/src/orca-ref-cards/skills/orca-ref-cards ~/.claude/skills/orca-ref-cards
```

Use whichever skills folders your agents read. `~/.agents/skills` is where Orca puts its own
skills; Claude Code reads `~/.claude/skills`. Pull the clone to update.

This is not an Orca plugin: Orca plugins can't contribute skills yet, and the card has to be
written by the agent anyway, because the visual frame can't fetch anything.

### Requirements

- Orca with chat visuals (the agent's environment has `ORCA_CHAT_SCRATCH_DIR`).
- Node 20 or newer.
- `gh` for GitHub refs, `glab` for GitLab refs, `orca` for agent refs, each logged in to an account
  that can read the refs.

## Use

Agents pick the skill up on their own when a reply names a PR, MR, issue or agent. You can also
ask for it ("show me a card for that PR"), or run the script yourself:

```bash
node skills/orca-ref-cards/scripts/orca-ref-card.mjs \
  https://github.com/OWNER/REPO/pull/12 \
  https://gitlab.com/GROUP/PROJECT/-/merge_requests/3 \
  orca_session_id:188b6b69
```

It accepts GitHub and GitLab URLs (including GitHub Enterprise and self-hosted GitLab),
`OWNER/REPO#12`, `#12` (repo from the `origin` remote), `GROUP/PROJECT!3`, and Orca session ids
(full or an 8+ character prefix). [SKILL.md](skills/orca-ref-cards/SKILL.md) has the options, exit
codes and card fields.

## How it behaves

- **Snapshots.** The page can't make network requests, so a card shows the data from when the
  script ran. Times are absolute (UTC). Run it again for fresh data.
- **Links.** Quicklinks open in your browser. An Orca chat or worktree can't be opened from a card:
  Orca has no deep link for them, and the frame only passes on `http(s)` links. Agent cards show
  the session id and an `orca agent show` command as select-to-copy text instead.
- **Failures.** A ref that can't be loaded becomes a "Couldn't load" card with the reason. If every
  ref fails, nothing is written and the script exits 1.
- **Theme.** Cards use Orca's theme tokens, with fallbacks so the saved file also reads in a plain
  browser.
- **Paired hosts.** `orca agent list` only lists this host's agents, so agents on paired Orca
  servers can't be shown yet.

## Development

```bash
npm test
```

Tests run on Node's built-in runner, with recorded `gh`/`glab` JSON from public repos in
`test/fixtures/`. There are no dependencies to install. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

Ported from a Paseo plugin that drew `#123` references in agent replies as status pills. The
state mapping and remote parsing come from there. The repo layout, issue forms and PR template
follow [stablyai/orca-plugins](https://github.com/stablyai/orca-plugins) and community Orca
plugins such as [orca-fleet-monitor](https://github.com/mswdev/orca-fleet-monitor).

## License

[MIT](LICENSE)
