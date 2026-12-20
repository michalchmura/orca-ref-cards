// Chat cards: structured data in, one HTML page and one readable text out. No I/O.
// Sections render in the order the keys are written. Every value is escaped; HTML in data stays text.

import { RefError, parseRef } from './parse.mjs';
import { esc, formatTime, safeUrl } from './html.mjs';
import { STATE_CSS, normalizeRefState, refState, status } from './states.mjs';

export class CardError extends Error {}

const MAX_ITEMS = 100;

// ---------- input checks ----------

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const fail = (path, message) => {
  throw new CardError(`${path}: ${message}`);
};
const scalar = (v, path) => {
  if ((typeof v !== 'string' && typeof v !== 'number') || String(v).trim() === '') fail(path, 'must be text or a number, not empty');
};
const url = (v, path) => {
  if (typeof v !== 'string' || !safeUrl(v)) fail(path, 'must be a full http(s) address');
};
const time = (v, path) => {
  if (!formatTime(v)) fail(path, 'must be a time such as 2026-01-31T14:05:00Z');
};
const count = (v, path) => {
  if (!Number.isInteger(v) || v < 0) fail(path, 'must be a whole number');
};
const list = (item) => (v, path) => {
  if (!Array.isArray(v) || v.length === 0) fail(path, 'must be a list with at least one entry');
  if (v.length > MAX_ITEMS) fail(path, `has ${v.length} entries, at most ${MAX_ITEMS} fit`);
  v.forEach((entry, i) => item(entry, `${path}[${i}]`));
};
const shape = (fields, required = []) => (v, path) => {
  if (!isObject(v)) fail(path, 'must be an object');
  for (const key of Object.keys(v)) {
    if (!Object.hasOwn(fields, key)) fail(path, `unknown key "${key}", use ${Object.keys(fields).join(', ')}`);
    fields[key](v[key], `${path}.${key}`);
  }
  for (const key of required) if (v[key] === undefined) fail(path, `"${key}" is missing`);
};
const refUrl = (v, path) => {
  url(v, path);
  try {
    parseRef(v);
  } catch (error) {
    if (error instanceof RefError) fail(path, error.message);
    throw error;
  }
};
const ref = shape({ ref: refUrl, title: scalar, state: scalar }, ['ref']);
const item = shape({ text: scalar, status: scalar, url, code: scalar });
const value = (v, path) => {
  if (!isObject(v)) return scalar(v, path);
  if (v.ref !== undefined) return ref(v, path);
  item(v, path);
  if (v.text === undefined && v.code === undefined && v.status === undefined && v.url === undefined) fail(path, 'is empty');
};
const refs = (v, path) => (Array.isArray(v) ? list(ref)(v, path) : ref(v, path));
const checkItem = shape({ name: scalar, status: scalar, detail: scalar, url }, ['name', 'status']);

const SECTIONS = {
  deployment: {
    check: shape({
      environment: scalar,
      url,
      change: refs,
      commit: shape({ sha: scalar, branch: scalar, url }, ['sha']),
      pipeline: shape({ status: scalar, url, name: scalar, jobs: list(checkItem) }, ['status']),
      check: shape({ status: scalar, text: scalar, url }, ['status', 'text']),
      effect: scalar,
      task: value,
      at: time,
    }),
    html: deploymentHtml,
    text: deploymentText,
  },
  stats: { check: list(shape({ label: scalar, value: scalar, note: scalar, status: scalar }, ['label', 'value'])), html: statsHtml, text: statsText },
  steps: { check: list(shape({ title: scalar, detail: value, status: scalar }, ['title'])), html: stepsHtml, text: stepsText },
  table: { check: checkTable, html: tableHtml, text: tableText },
  checks: { check: checkChecks, html: checksHtml, text: checksText },
  facts: { check: list(shape({ label: scalar, value }, ['label', 'value'])), html: factsHtml, text: factsText },
};

function checkTable(v, path) {
  shape({ columns: list(scalar), rows: list(list(value)) }, ['columns', 'rows'])(v, path);
  v.rows.forEach((row, i) => {
    if (row.length !== v.columns.length) fail(`${path}.rows[${i}]`, `has ${row.length} cells for ${v.columns.length} columns`);
  });
}

function checkChecks(v, path) {
  if (Array.isArray(v)) return list(checkItem)(v, path);
  shape({ passed: count, failed: count, skipped: count, items: list(checkItem) })(v, path);
  if (!Object.keys(v).length) fail(path, 'is empty');
}

const cardShape = shape(
  { title: scalar, status: scalar, summary: scalar, ...Object.fromEntries(Object.entries(SECTIONS).map(([name, s]) => [name, s.check])) },
  ['title', 'summary'],
);

/** Throws a CardError that names the wrong field. Returns the cards as a list. */
export function validate(input) {
  const cards = Array.isArray(input) ? input : [input];
  if (!cards.length) throw new CardError('no card given');
  cards.forEach((card, i) => {
    const path = Array.isArray(input) ? `card[${i}]` : 'card';
    cardShape(card, path);
    if (!sections(card).length) fail(path, `needs at least one of ${Object.keys(SECTIONS).join(', ')}`);
  });
  return cards;
}

const sections = (card) => Object.keys(card).filter((key) => Object.hasOwn(SECTIONS, key));

/** Calls `visit` for every `{ref: …}` and every status word, wherever they sit. */
export function walk(node, visit) {
  if (Array.isArray(node)) node.forEach((entry) => walk(entry, visit));
  else if (isObject(node)) {
    visit(node);
    Object.values(node).forEach((entry) => walk(entry, visit));
  }
}

// ---------- shared pieces ----------

const oneLine = (v) => String(v).replace(/\s+/g, ' ').trim();
const link = (href, html) => (safeUrl(href) ? `<a href="${esc(safeUrl(href))}" target="_blank" rel="noopener noreferrer">${html}</a>` : html);
const shortUrl = (href) => safeUrl(href).replace(/^https?:\/\//, '').replace(/\/$/, '');
/** Icon plus words in the colour of a status; the words are its own label unless `html` is given. */
const mark = (word, html, extra = '') => {
  const s = status(word);
  return `<span class="rc-state${extra} rc-c-${s.color}">${s.icon}${html ?? esc(s.label)}</span>`;
};
const badge = (word, html) => mark(word, html, ' rc-badge');

function refInfo(v) {
  const { provider, kind, repo, number } = parseRef(v.ref);
  const short = `${kind === 'mr' ? '!' : '#'}${number}`;
  return { provider, kind, repo, short, state: refState({ provider, kind, state: normalizeRefState(kind, v.state) }) };
}

function refHtml(v) {
  const { repo, short, state } = refInfo(v);
  return `<span class="rc-ref"><span class="rc-c-${state.color}">${state.icon}</span>${link(v.ref, `<span class="rc-num" title="${esc(repo + short)}">${esc(short)}</span>${v.title ? ` ${esc(v.title)}` : ` ${esc(repo)}`}`)} <b class="rc-word rc-c-${state.color}">${esc(state.label)}</b></span>`;
}

function valueHtml(v) {
  if (!isObject(v)) return esc(v);
  if (v.ref) return refHtml(v);
  const body = v.code !== undefined ? `<code>${esc(v.code)}</code>${v.text !== undefined ? ` ${esc(v.text)}` : ''}` : v.text !== undefined ? esc(v.text) : '';
  const label = body || (v.url ? esc(shortUrl(v.url)) : '');
  if (v.status === undefined) return link(v.url, label);
  // A status with its own words is one badge, as in "● modified, no duplicate".
  if (v.text !== undefined && v.code === undefined) return link(v.url, badge(v.status, esc(v.text)));
  return [label && link(v.url, label), badge(v.status)].filter(Boolean).join(' ');
}

// The text is Markdown for places that can't draw the card: short, with ordinary links.
const mdLink = (href, label) => (href ? `[${oneLine(label).replace(/[[\]]/g, '')}](${safeUrl(href).replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'))})` : oneLine(label));
const mdCode = (v) => `\`${oneLine(v).replace(/`/g, "'")}\``;
/** Titles are looked up, so a stranger may have written them: no Markdown of theirs in the reply. */
const plainTitle = (v) => oneLine(v).replace(/[\\`*_[\]<>~]/g, '\\$&');
const word = (v) => status(v).label.toLowerCase();
const refText = (v) => `${mdLink(v.ref, refInfo(v).short)} ${refInfo(v).state.label.toLowerCase()}`;
function valueText(v) {
  if (!isObject(v)) return oneLine(v);
  if (v.ref) return `${v.title ? `${plainTitle(v.title)} ` : ''}${refText(v)}`;
  const code = v.code !== undefined ? mdCode(v.code) : '';
  const named = v.text !== undefined ? mdLink(v.url, v.text) : v.url ? mdLink(v.url, v.code ?? shortUrl(v.url)) : '';
  const parts = [v.url && v.text === undefined ? '' : code, named].filter(Boolean);
  if (v.status !== undefined) parts.push(parts.length ? `(${word(v.status)})` : word(v.status));
  return parts.join(' ');
}

const rowsHtml = (rows) => `<dl class="rc-facts">${rows.map(([label, html]) => `<div><dt>${esc(label)}</dt><dd>${html}</dd></div>`).join('')}</dl>`;

// ---------- deployment ----------

const asList = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const KIND_LABEL = { pr: 'Pull request', mr: 'Merge request', issue: 'Issue' };

function deploymentHtml(d) {
  const rows = [];
  if (d.effect !== undefined) rows.push(['What changed', esc(d.effect)]);
  for (const change of asList(d.change)) rows.push([KIND_LABEL[refInfo(change).kind], refHtml(change)]);
  if (d.commit) rows.push(['Commit', `${link(d.commit.url, `<code>${esc(d.commit.sha)}</code>`)}${d.commit.branch !== undefined ? ` on ${esc(d.commit.branch)}` : ''}`]);
  if (d.pipeline) {
    const p = d.pipeline;
    const jobs = (p.jobs ?? []).map((job) => {
      const s = status(job.status);
      const notes = [s.tone === 'ok' ? '' : s.label, job.detail].filter((note) => note !== '' && note !== undefined);
      return `<li>${mark(job.status, link(job.url, esc(job.name)))}${notes.length ? ` <span class="rc-muted">${notes.map(esc).join(', ')}</span>` : ''}</li>`;
    });
    rows.push(['Pipeline', `${mark(p.status)}${p.url ? ` ${link(p.url, esc(p.name ?? 'Open pipeline'))}` : p.name !== undefined ? ` ${esc(p.name)}` : ''}${jobs.length ? `<ul class="rc-jobs">${jobs.join('')}</ul>` : ''}`]);
  }
  if (d.environment !== undefined || d.url) rows.push(['Environment', [d.environment !== undefined && esc(d.environment), d.url && link(d.url, esc(shortUrl(d.url)))].filter(Boolean).join(' · ')]);
  if (d.check) rows.push(['Check', `${mark(d.check.status)} ${link(d.check.url, esc(d.check.text))}`]);
  if (d.task !== undefined) rows.push(['Task', valueHtml(d.task)]);
  if (d.at) rows.push(['Time', esc(formatTime(d.at))]);
  return rowsHtml(rows);
}

function deploymentText(d) {
  const parts = asList(d.change).map(refText);
  if (d.commit) parts.push(`commit ${d.commit.url ? mdLink(d.commit.url, d.commit.sha) : mdCode(d.commit.sha)}${d.commit.branch !== undefined ? ` on ${oneLine(d.commit.branch)}` : ''}`);
  if (d.pipeline) {
    parts.push(`${mdLink(d.pipeline.url, 'pipeline')} ${word(d.pipeline.status)}`);
    const jobs = d.pipeline.jobs ?? [];
    const plain = jobs.filter((job) => status(job.status).tone === 'ok' && job.detail === undefined);
    if (plain.length) parts.push(`${plain.map((job) => oneLine(job.name)).join(', ')} passed`);
    for (const job of jobs) if (!plain.includes(job)) parts.push(`${mdLink(job.url, job.name)} ${word(job.status)}${job.detail !== undefined ? ` (${oneLine(job.detail)})` : ''}`);
  }
  const site = [d.environment !== undefined && oneLine(d.environment), d.url && mdLink(d.url, shortUrl(d.url))].filter(Boolean).join(' ');
  const check = d.check && `${mdLink(d.check.url, d.check.text)} (${word(d.check.status)})`;
  if (site || check) parts.push([site, check].filter(Boolean).join(': '));
  if (d.task !== undefined) parts.push(`task ${valueText(d.task)}`);
  return [d.effect !== undefined && oneLine(d.effect), parts.join(' · ')].filter(Boolean);
}

// ---------- stats, steps, table, checks, facts ----------

function statsHtml(stats) {
  return `<div class="rc-stats">${stats
    .map((s) => {
      const color = s.status === undefined ? '' : ` rc-c-${status(s.status).color}`;
      return `<div class="rc-stat"><span class="rc-muted">${esc(s.label)}</span><b class="${color.trim()}">${esc(s.value)}</b>${s.note !== undefined ? `<span class="${color.trim() || 'rc-muted'}">${esc(s.note)}</span>` : ''}</div>`;
    })
    .join('')}</div>`;
}
function statsText(stats) {
  return [stats.map((s) => `${oneLine(s.label)}: ${oneLine(s.value)}${s.note !== undefined ? ` (${oneLine(s.note)})` : ''}`).join(' · ')];
}

function stepsHtml(steps) {
  return `<ol class="rc-steps">${steps
    .map((step, i) => {
      const s = step.status === undefined ? { tone: 'off', color: 'off', label: '' } : status(step.status);
      return `<li><span class="rc-dot rc-c-${s.color}">${s.tone === 'ok' ? s.icon : i + 1}</span><div><div class="rc-step"><b>${esc(step.title)}</b>${s.label && s.tone !== 'ok' ? `<span class="rc-word rc-c-${s.color}">${esc(s.label)}</span>` : ''}${s.tone === 'ok' ? `<span class="rc-sr">${esc(s.label)}</span>` : ''}</div>${step.detail !== undefined ? `<div class="rc-muted">${valueHtml(step.detail)}</div>` : ''}</div></li>`;
    })
    .join('')}</ol>`;
}
function stepsText(steps) {
  const plain = steps.filter((step) => step.status !== undefined && status(step.status).tone === 'ok' && !isObject(step.detail));
  const line = (step) => `${oneLine(step.title)}${step.detail !== undefined ? `: ${valueText(step.detail)}` : ''}`;
  return [
    ...(plain.length ? [`- Done: ${plain.map((step) => `${oneLine(step.title)}${step.detail !== undefined ? ` (${oneLine(step.detail)})` : ''}`).join(', ')}`] : []),
    ...steps.filter((step) => !plain.includes(step)).map((step) => `- ${step.status !== undefined ? `${status(step.status).label}: ` : ''}${line(step)}`),
  ];
}

function tableHtml({ columns, rows }) {
  const head = columns.map((c) => `<th scope="col">${esc(c)}</th>`).join('');
  const body = rows.map((row) => `<tr>${row.map((cell, i) => `<td data-label="${esc(columns[i])}"><div>${valueHtml(cell)}</div></td>`).join('')}</tr>`).join('');
  return `<div class="rc-scroll"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}
function tableText({ columns, rows }) {
  return rows.map((row) => `- ${row.map((cell, i) => (i ? `${oneLine(columns[i])}: ${valueText(cell)}` : valueText(cell))).join(' · ')}`);
}

/** Totals come from the data when given (a run of 300 tests), otherwise from the listed checks. */
function checkTotals(v) {
  const items = Array.isArray(v) ? v : (v.items ?? []);
  const tally = { ok: 0, bad: 0, open: 0, off: 0 };
  for (const entry of items) {
    const { tone } = status(entry.status);
    tally[tone === 'warn' || tone === 'run' || tone === 'wait' ? 'open' : tone] += 1;
  }
  const given = Array.isArray(v) ? {} : v;
  const totals = [
    ['ok', given.passed ?? tally.ok, 'passed'],
    ['bad', given.failed ?? tally.bad, 'failed'],
    ['wait', tally.open, 'open'],
    ['off', given.skipped ?? tally.off, 'skipped'],
  ].filter(([, n]) => n > 0);
  return { items, totals };
}

function checksHtml(v) {
  const { items, totals } = checkTotals(v);
  const top = `<div class="rc-totals">${totals.map(([tone, n, word]) => `<span class="rc-state rc-c-${tone}">${status(tone).icon}${n} ${word}</span>`).join('')}</div>`;
  const rows = items.map((c) => `<li>${mark(c.status)}<div><b>${link(c.url, esc(c.name))}</b>${c.detail !== undefined ? `<div class="rc-muted">${esc(c.detail)}</div>` : ''}</div></li>`);
  return `${top}${rows.length ? `<ul class="rc-checks">${rows.join('')}</ul>` : ''}`;
}
function checksText(v) {
  const { items, totals } = checkTotals(v);
  const fine = items.filter((c) => status(c.status).tone === 'ok' && c.detail === undefined && !c.url);
  const rest = items.filter((c) => !fine.includes(c));
  return [
    totals.map(([, n, word]) => `${n} ${word}`).join(' · '),
    ...rest.map((c) => `- ${status(c.status).label}: ${mdLink(c.url, c.name)}${c.detail !== undefined ? `. ${oneLine(c.detail)}` : ''}`),
    ...(fine.length ? [`- Passed: ${fine.map((c) => oneLine(c.name)).join(', ')}`] : []),
  ];
}

function factsHtml(facts) {
  return rowsHtml(facts.map((f) => [f.label, valueHtml(f.value)]));
}
function factsText(facts) {
  return [facts.map((f) => `${oneLine(f.label)}: ${valueText(f.value)}`).join(' · ')];
}

// ---------- card ----------

const KIND = { deployment: 'Deployment', stats: 'Key figures', steps: 'Steps', table: 'Table', checks: 'Check results', facts: 'Key facts' };

/** Orca writes this in the bar above the card, which already shows its own title. */
export function cardKind(card) {
  const names = sections(card);
  return names.length === 1 || names[0] === 'deployment' ? KIND[names[0]] : 'Status';
}

export function renderChatCard(card) {
  return [
    '<article class="rc-chat">',
    `<header><h2>${esc(card.title)}</h2>${card.status !== undefined ? badge(card.status) : ''}</header>`,
    `<p class="rc-summary">${esc(card.summary)}</p>`,
    ...sections(card).map((name) => `<section>${SECTIONS[name].html(card[name])}</section>`),
    '</article>',
  ].join('');
}

/** The same content as Markdown, for Slack, older Orca, notifications and copy. */
export function cardText(card) {
  const head = `**${oneLine(card.title)}${card.status !== undefined ? `: ${word(card.status)}` : ''}.** ${oneLine(card.summary)}`;
  return [head, ...sections(card).map((name) => SECTIONS[name].text(card[name]).join(name === 'deployment' ? '\n\n' : '\n'))].join('\n\n');
}

const BORDER = 'var(--border,#e5e5e5)';
const MUTED = 'var(--muted-foreground,#737373)';
export const CHAT_CSS = `
/* No border of its own: Orca draws the frame around the page. */
.rc-chat{padding:16px;font-size:13px;line-height:1.5;overflow-wrap:anywhere}
.rc-chat+.rc-chat{border-top:1px solid ${BORDER}}
.rc-chat header{display:flex;align-items:flex-start;justify-content:space-between;gap:8px 12px}
.rc-chat h2{font-size:15px;line-height:1.4;font-weight:600;margin:0;min-width:0}
.rc-chat header .rc-badge{flex:none}
.rc-summary{margin:4px 0 0;color:${MUTED}}
.rc-chat section{margin-top:14px}
.rc-chat a{color:inherit;text-decoration:underline;text-decoration-color:${MUTED};text-underline-offset:2px}
.rc-chat a:hover{text-decoration-color:currentColor}
.rc-chat code{font-family:var(--font-mono,ui-monospace,monospace);font-size:12px;padding:1px 5px;border-radius:4px;background:var(--muted,#f5f5f5)}
.rc-chat .rc-icon{width:14px;height:14px;flex:none}
.rc-muted{color:${MUTED}}
.rc-state{font-weight:500}
.rc-state>.rc-icon{vertical-align:-2px;margin-right:5px}
.rc-badge{display:inline-flex;align-items:center;font-size:12px;line-height:1.4;padding:2px 9px 2px 7px;border-radius:999px;border:1px solid color-mix(in srgb,currentColor 45%,transparent)}
.rc-badge>.rc-icon{width:12px;height:12px}
.rc-word{font-size:12px;font-weight:600;white-space:nowrap}
.rc-ref .rc-icon{vertical-align:-2px;margin-right:5px}
.rc-num{color:${MUTED}}
.rc-facts{margin:0}
.rc-facts>div{display:grid;grid-template-columns:112px minmax(0,1fr);gap:12px;padding:7px 0;border-top:1px solid ${BORDER}}
.rc-facts>div:last-child{padding-bottom:0}
.rc-facts dt{color:${MUTED}}.rc-facts dd{margin:0}
.rc-jobs{list-style:none;display:flex;flex-wrap:wrap;gap:2px 14px;margin:4px 0 0;padding:0}
.rc-jobs .rc-state a,.rc-jobs .rc-state{font-weight:400}
.rc-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.rc-stat{display:flex;flex-direction:column;padding:10px 12px;border-radius:calc(var(--radius,8px) - 2px);background:var(--muted,#f5f5f5);font-size:12px}
.rc-stat b{font-size:18px;line-height:1.35;font-weight:600;font-variant-numeric:tabular-nums}
.rc-steps,.rc-checks{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.rc-steps li{display:grid;grid-template-columns:24px minmax(0,1fr);gap:10px}
.rc-dot{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:24px;height:24px;border:1.5px solid currentColor;border-radius:50%;font-size:12px;font-weight:600}
.rc-step{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px;padding-top:2px}
.rc-step b,.rc-checks b{font-weight:500}
.rc-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.rc-scroll{overflow-x:auto;border:1px solid ${BORDER};border-radius:calc(var(--radius,8px) - 2px)}
.rc-chat table{width:100%;border-collapse:collapse;font-size:13px}
.rc-chat th{text-align:left;font-weight:500;color:${MUTED};background:var(--muted,#f5f5f5)}
.rc-chat th,.rc-chat td{padding:8px 12px;vertical-align:top}
.rc-chat tbody tr+tr td{border-top:1px solid ${BORDER}}
.rc-totals{display:flex;flex-wrap:wrap;gap:4px 16px}
.rc-checks{margin-top:8px;gap:0}
.rc-checks li{display:grid;grid-template-columns:112px minmax(0,1fr);gap:12px;padding:7px 0;border-top:1px solid ${BORDER}}
.rc-checks li:last-child{padding-bottom:0}
.rc-checks li>.rc-state{align-self:start}
@media (max-width:460px){
.rc-chat{padding:14px}
.rc-facts>div,.rc-checks li{grid-template-columns:minmax(0,1fr);gap:1px}
.rc-stats{grid-template-columns:repeat(auto-fit,minmax(110px,1fr))}
.rc-chat thead{display:none}
.rc-chat tr,.rc-chat td{display:block}
.rc-chat tr{padding:8px 12px}
.rc-chat tbody tr+tr{border-top:1px solid ${BORDER}}
.rc-chat tbody tr+tr td{border-top:0}
.rc-chat td{display:grid;grid-template-columns:96px minmax(0,1fr);gap:8px;padding:2px 0}
.rc-chat td::before{content:attr(data-label);color:${MUTED}}
}
${STATE_CSS}`;
