# Contributing

Issues and pull requests are welcome. Please open an issue before a large change so we can agree
on the shape first.

## Setup

You need Node 20 or newer. There are no dependencies.

```bash
git clone https://github.com/michalchmura/orca-ref-cards.git
cd orca-ref-cards
npm test
```

To try a change in Orca, link `skills/orca-ref-cards` into your skills folder (see the README),
then ask an agent in an Orca chat for a card. Or run the script directly with
`--out-dir /tmp` and open the HTML file in a browser.

## Layout

- `skills/orca-ref-cards/SKILL.md`: what agents read. Keep it short and exact.
- `skills/orca-ref-cards/references/chat-cards.md`: every field of a chat card.
- `skills/orca-ref-cards/scripts/orca-ref-card.mjs`, `orca-card.mjs`: the two CLIs.
- `skills/orca-ref-cards/scripts/lib/cards.mjs`: chat cards, from checked input to HTML and text. No I/O.
- `skills/orca-ref-cards/scripts/lib/states.mjs`: state words, icons and colours for both card kinds.
- `skills/orca-ref-cards/scripts/lib/parse.mjs`: refs and remotes to typed refs. No I/O.
- `skills/orca-ref-cards/scripts/lib/fetch.mjs`: `gh`/`glab`/`orca` calls and card data.
- `skills/orca-ref-cards/scripts/lib/render.mjs`: card data to HTML. No I/O.
- `test/`: `node:test` tests. `test/fixtures/` holds recorded CLI output.

## Rules for changes

- **No runtime dependencies.** The skill folder must work after a plain `git clone`.
- **The page stays inert.** No `<script>`, no network requests, and no images except
  the inline icons. Escape every string and allow only `http(s)` links.
- **Theme tokens get fallbacks**, for example `var(--border,#e5e5e5)`. Never redefine Orca's
  tokens on `:root`. Local colours use `--rc-*` names on `.rc-card`.
- **Tests come with the change.** New CLI output goes in `test/fixtures/` as recorded JSON from a
  public repo, never from a private one.
- **Update SKILL.md and README** when refs, options or card fields change.

## Pull requests

Fill in the PR template. Keep one change per PR. CI runs `npm test` on Node 20, 22 and 24.

## Security

Report security problems privately through
[GitHub security advisories](https://github.com/michalchmura/orca-ref-cards/security/advisories/new),
not in a public issue.
