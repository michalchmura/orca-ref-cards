// Renders card data as one self-contained HTML page for Orca's ::orca-visual directive.
// No scripts, no network: everything the card shows was fetched before this runs.

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** Only http(s) URLs become links; anything else (javascript:, data:, junk) is dropped. */
export function safeUrl(url) {
  try {
    const parsed = new URL(String(url));
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `18 Dec 2026 18:36 UTC`. Cards are snapshots, so times are absolute, never "3 min ago". */
export function formatTime(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

const STATE_LABEL = {
  open: 'Open',
  draft: 'Draft',
  merged: 'Merged',
  closed: 'Closed',
  completed: 'Closed',
  not_planned: 'Not planned',
  duplicate: 'Duplicate',
  locked: 'Locked',
  working: 'Working',
  blocked: 'Blocked',
  waiting: 'Waiting',
  done: 'Done',
};

const KIND_LABEL = { pr: 'PR', mr: 'MR', issue: 'Issue', agent: 'agent' };
const PROVIDER_LABEL = { github: 'GitHub', gitlab: 'GitLab', orca: 'Orca' };

function refText(card) {
  const sep = card.kind === 'mr' ? '!' : '#';
  return `${card.repo}${sep}${card.number}`;
}

function pill(state) {
  const key = /^[a-z_]+$/.test(String(state)) ? state : 'unknown';
  return `<span class="rc-pill rc-s-${key}">${esc(STATE_LABEL[key] ?? state)}</span>`;
}

function checksText(checks) {
  if (!checks || !checks.total) return null;
  const parts = [];
  if (checks.fail) parts.push(`<b class="rc-bad">✗ ${checks.fail}</b>`);
  if (checks.pending) parts.push(`<b class="rc-wait">◌ ${checks.pending}</b>`);
  if (checks.pass) parts.push(`<b class="rc-good">✓ ${checks.pass}</b>`);
  if (checks.skipped) parts.push(`skipped ${checks.skipped}`);
  return `checks ${parts.join(' · ')}`;
}

const PIPELINE_CLASS = { success: 'rc-good', failed: 'rc-bad', canceled: 'rc-bad', running: 'rc-wait', pending: 'rc-wait', created: 'rc-wait' };
const REVIEW_TEXT = { APPROVED: ['approved', 'rc-good'], CHANGES_REQUESTED: ['changes requested', 'rc-bad'], REVIEW_REQUIRED: ['review required', 'rc-wait'] };

function timeText(card) {
  const t = card.times ?? {};
  if (card.kind === 'agent') return t.updated && `updated ${formatTime(t.updated)}`;
  if (card.state === 'merged' && t.merged) return `merged ${formatTime(t.merged)}`;
  if (t.closed && card.state !== 'open' && card.state !== 'draft') return `closed ${formatTime(t.closed)}`;
  return t.created && `opened ${formatTime(t.created)}`;
}

function diffText(diff) {
  if (!diff) return '';
  const lines = diff.additions != null ? `<b class="rc-good">+${esc(diff.additions)}</b> <b class="rc-bad">−${esc(diff.deletions)}</b>` : '';
  const files = diff.files != null ? `${esc(diff.files)} file${String(diff.files) === '1' ? '' : 's'}` : '';
  return [lines, files].filter(Boolean).join(' · ');
}

function metaItems(card) {
  const items = [];
  if (card.kind === 'agent') {
    if (card.id) items.push(`<span class="rc-mono">session ${esc(card.id.slice(0, 8))}</span>`);
    if (card.sessionKind) items.push(esc(card.sessionKind));
    if (card.host) items.push(`host: ${esc(card.host)}`);
    if (card.path) items.push(`<span class="rc-mono">${esc(card.path)}</span>`);
  } else {
    if (card.author) items.push(`@${esc(card.author)}`);
    if (card.branch?.head) items.push(`<span class="rc-mono">${esc(card.branch.head)} → ${esc(card.branch.base)}</span>`);
    // The diff lives in the Changes quicklink when there is one; otherwise in the meta row.
    if (card.diff && !(card.links ?? []).some((l) => l.diff)) {
      const text = diffText(card.diff);
      if (text) items.push(text);
    }
    const checks = checksText(card.checks);
    if (checks) items.push(checks);
    if (card.pipeline?.status) items.push(`pipeline <b class="${PIPELINE_CLASS[card.pipeline.status] ?? ''}">${esc(card.pipeline.status)}</b>`);
    if (card.review && REVIEW_TEXT[card.review]) items.push(`<b class="${REVIEW_TEXT[card.review][1]}">${REVIEW_TEXT[card.review][0]}</b>`);
    if (card.assignees?.length) items.push(`assigned ${card.assignees.map((a) => `@${esc(a)}`).join(', ')}`);
    if (card.milestone) items.push(`milestone ${esc(card.milestone)}`);
    if (card.comments) items.push(`${esc(card.comments)} comment${card.comments === 1 ? '' : 's'}`);
  }
  const time = timeText(card);
  if (time) items.push(esc(time));
  return items;
}

function labels(card) {
  if (!card.labels?.length) return '';
  const chips = card.labels.map((l) => {
    const dot = /^[0-9a-f]{6}$/i.test(l.color ?? '') ? `<i style="background:#${l.color}"></i>` : '';
    return `<span class="rc-label">${dot}${esc(l.name)}</span>`;
  });
  return `<div class="rc-labels">${chips.join('')}</div>`;
}

function links(card) {
  const anchors = (card.links ?? [])
    .map((l) => [l, safeUrl(l.url)])
    .filter(([, url]) => url)
    .map(([l, url]) => {
      const diff = diffText(l.diff);
      return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}${diff ? ` <span class="rc-diff">${diff}</span>` : ''} ↗</a>`;
    });
  const commands = (card.commands ?? []).map((c) => `<code class="rc-cmd" title="Select to copy">${esc(c)}</code>`);
  const all = [...anchors, ...commands];
  return all.length ? `<div class="rc-links">${all.join('')}</div>` : '';
}

export function renderCard(card) {
  if (card.error) return renderError(card);
  const kind =
    card.kind === 'agent'
      ? `Orca agent · ${[card.agent, card.workspace && (card.repo && card.repo !== card.workspace ? `${card.repo} / ${card.workspace}` : card.workspace)].filter(Boolean).map(esc).join(' · ')}`
      : `${PROVIDER_LABEL[card.provider]} ${KIND_LABEL[card.kind]} · ${esc(refText(card))}`;
  const title = safeUrl(card.url) ? `<a class="rc-title-link" href="${esc(safeUrl(card.url))}" target="_blank" rel="noopener noreferrer">${esc(card.title)}</a>` : esc(card.title);
  const meta = metaItems(card);
  return [
    `<article class="rc-card">`,
    `<div class="rc-top"><span class="rc-kind">${kind}</span>${pill(card.state)}</div>`,
    `<div class="rc-title">${title}</div>`,
    meta.length ? `<div class="rc-meta">${meta.map((m) => `<span>${m}</span>`).join('')}</div>` : '',
    labels(card),
    card.excerpt ? `<div class="rc-quote">${esc(card.excerpt)}</div>` : '',
    links(card),
    `</article>`,
  ].join('');
}

function renderError(card) {
  const url = safeUrl(card.input);
  return [
    `<article class="rc-card rc-error">`,
    `<div class="rc-top"><span class="rc-kind">Couldn't load</span><span class="rc-pill rc-s-unknown">Unavailable</span></div>`,
    `<div class="rc-title rc-mono">${esc(card.input)}</div>`,
    `<div class="rc-meta"><span>${esc(card.error)}</span></div>`,
    url ? `<div class="rc-links"><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open link ↗</a></div>` : '',
    `</article>`,
  ].join('');
}

// Theme tokens always carry a fallback so the file also reads in a plain browser. State colours are
// local names on .rc-card (never Orca tokens on :root), with light-dark() where the browser has it.
export const CSS = `
body{margin:0;background:transparent;color:var(--foreground,#171717);font-family:var(--font-sans,system-ui,-apple-system,"Segoe UI",sans-serif);font-size:13px}
.rc-stack{display:flex;flex-direction:column;gap:10px}
.rc-card{--rc-green:#1a7f37;--rc-purple:#8250df;--rc-red:#cf222e;--rc-gray:#6e7781;--rc-blue:#0969da;--rc-amber:#9a6700;
border:1px solid var(--border,#e5e5e5);border-radius:var(--radius,8px);background:var(--card,#fff);color:var(--card-foreground,#171717);padding:12px 14px;min-width:0}
.rc-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.rc-kind{font-family:var(--font-mono,ui-monospace,monospace);font-size:11px;color:var(--muted-foreground,#737373);overflow-wrap:anywhere}
.rc-title{font-weight:600;margin:6px 0 8px;line-height:1.35;overflow-wrap:anywhere}
.rc-title-link{color:inherit;text-decoration:none}.rc-title-link:hover{text-decoration:underline}
.rc-pill{font-size:11px;padding:1px 8px;border-radius:999px;font-weight:600;color:var(--rc-c,var(--rc-gray));background:color-mix(in srgb,var(--rc-c,var(--rc-gray)) 14%,transparent)}
.rc-s-open,.rc-s-done{--rc-c:var(--rc-green)}.rc-s-merged,.rc-s-completed{--rc-c:var(--rc-purple)}.rc-s-closed{--rc-c:var(--rc-red)}
.rc-s-working{--rc-c:var(--rc-blue)}.rc-s-blocked,.rc-s-waiting{--rc-c:var(--rc-amber)}
.rc-meta{display:flex;gap:4px 14px;flex-wrap:wrap;color:var(--muted-foreground,#737373);font-size:12px}
.rc-mono{font-family:var(--font-mono,ui-monospace,monospace);font-size:11.5px;overflow-wrap:anywhere}
.rc-good{color:var(--rc-green)}.rc-bad{color:var(--rc-red)}.rc-wait{color:var(--rc-amber)}
.rc-labels{display:flex;gap:4px;flex-wrap:wrap;margin-top:8px}
.rc-label{display:inline-flex;align-items:center;gap:4px;font-size:11px;padding:0 6px;border:1px solid var(--border,#e5e5e5);border-radius:4px;color:var(--muted-foreground,#737373)}
.rc-label i{width:8px;height:8px;border-radius:50%;display:inline-block}
.rc-quote{margin-top:8px;font-size:12px;color:var(--muted-foreground,#737373);border-left:2px solid var(--border,#e5e5e5);padding-left:8px;overflow-wrap:anywhere}
.rc-links{display:flex;gap:6px;margin-top:10px;flex-wrap:wrap}
.rc-links a{font-size:12px;text-decoration:none;padding:3px 9px;border-radius:6px;border:1px solid var(--border,#e5e5e5);color:var(--secondary-foreground,#171717);background:var(--secondary,#f5f5f5)}
.rc-links a:hover{background:var(--accent,#eee);color:var(--accent-foreground,#171717)}
.rc-cmd{font-family:var(--font-mono,ui-monospace,monospace);font-size:11px;padding:3px 8px;border-radius:6px;border:1px dashed var(--border,#e5e5e5);color:var(--muted-foreground,#737373);user-select:all;overflow-wrap:anywhere}
.rc-diff{font-size:11.5px}
.rc-error{border-style:dashed}
@supports (color:light-dark(#000,#fff)){.rc-card{--rc-green:light-dark(#1a7f37,#3fb950);--rc-purple:light-dark(#8250df,#a371f7);--rc-red:light-dark(#cf222e,#f85149);--rc-gray:light-dark(#6e7781,#8b949e);--rc-blue:light-dark(#0969da,#4493f8);--rc-amber:light-dark(#9a6700,#d29922)}}
`;

export function renderPage(cards, { title = 'References' } = {}) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body><div class="rc-stack">\n${cards.map(renderCard).join('\n')}\n</div></body></html>\n`;
}
