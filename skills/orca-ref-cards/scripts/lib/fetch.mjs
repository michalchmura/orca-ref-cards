// Fetches card data with the CLIs the agent is already logged in to: gh, glab and orca.
// Every function takes `run(cmd, args) -> stdout` so tests can replay recorded JSON.

import { execFileSync } from 'node:child_process';
import { RefError, parseRemote } from './parse.mjs';

export function defaultRun(cmd, args, { cwd } = {}) {
  try {
    return execFileSync(cmd, args, { cwd, encoding: 'utf8', timeout: 20_000, maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    if (error.code === 'ENOENT') throw new RefError(`${cmd} is not installed`);
    const detail = String(error.stderr || error.message || error).trim().split('\n').slice(-2).join(' ');
    throw new RefError(`${cmd} ${args[0] ?? ''} failed: ${detail.slice(0, 300)}`);
  }
}

const json = (text) => JSON.parse(text);

/** Fills `repo` (and the provider/host) of `#12` / `!12` refs from the origin remote of `cwd`. */
export function resolveRepo(ref, { run, cwd }) {
  if (ref.provider === 'orca' || ref.repo) return ref;
  let remote;
  try {
    remote = parseRemote(run('git', ['-C', cwd, 'remote', 'get-url', 'origin'], { cwd }));
  } catch {
    remote = null;
  }
  if (!remote) throw new RefError(`can't tell which repo a bare ref belongs to: no usable origin remote in ${cwd}`);
  const gitlab = remote.host.includes('gitlab');
  if (ref.provider === 'gitlab' || gitlab) {
    return { ...ref, provider: 'gitlab', host: remote.host, repo: remote.repo, kind: ref.provider === 'gitlab' ? 'mr' : 'issue' };
  }
  return { ...ref, host: remote.host, repo: remote.repo };
}

export function fetchCard(ref, ctx) {
  const resolved = resolveRepo(ref, ctx);
  if (resolved.provider === 'github') return fetchGithub(resolved, ctx);
  if (resolved.provider === 'gitlab') return fetchGitlab(resolved, ctx);
  return fetchOrcaAgent(resolved, ctx);
}

// ---------- GitHub ----------

const hostArgs = (host) => (host && host !== 'github.com' ? ['--hostname', host] : []);
const PR_FIELDS = 'number,title,url,state,isDraft,author,headRefName,baseRefName,additions,deletions,changedFiles,labels,statusCheckRollup,reviewDecision,mergedAt,closedAt,createdAt,updatedAt,closingIssuesReferences,isCrossRepository,headRepositoryOwner';

export function fetchGithub(ref, { run }) {
  // The issues endpoint answers for PRs too and says which it is (`pull_request`).
  const issue = json(run('gh', ['api', ...hostArgs(ref.host), `repos/${ref.repo}/issues/${ref.number}`]));
  if (!issue.pull_request) return githubIssueCard(ref, issue);
  const target = ref.host === 'github.com' ? ref.repo : `${ref.host}/${ref.repo}`;
  const pr = json(run('gh', ['pr', 'view', String(ref.number), '-R', target, '--json', PR_FIELDS]));
  return githubPrCard(ref, pr);
}

export function githubIssueCard(ref, issue) {
  const state = issue.state === 'open' ? 'open' : issue.state_reason === 'not_planned' ? 'not_planned' : issue.state_reason === 'duplicate' ? 'duplicate' : 'completed';
  return {
    provider: 'github',
    kind: 'issue',
    host: ref.host,
    repo: ref.repo,
    number: issue.number,
    title: (issue.title ?? '').trim(),
    url: issue.html_url,
    state,
    author: issue.user?.login ?? null,
    assignees: (issue.assignees ?? []).map((a) => a.login),
    labels: (issue.labels ?? []).map((l) => (typeof l === 'string' ? { name: l } : { name: l.name, color: l.color })),
    milestone: issue.milestone?.title ?? null,
    comments: issue.comments ?? 0,
    excerpt: excerpt(issue.body),
    times: { created: issue.created_at, closed: issue.closed_at, updated: issue.updated_at },
    links: [{ label: 'Open issue', url: issue.html_url }],
  };
}

export function summarizeChecks(rollup) {
  const out = { pass: 0, fail: 0, pending: 0, skipped: 0 };
  for (const c of rollup ?? []) {
    if (c.__typename === 'StatusContext' || (c.state && !c.status)) {
      const s = String(c.state).toUpperCase();
      if (s === 'SUCCESS') out.pass += 1;
      else if (s === 'PENDING' || s === 'EXPECTED') out.pending += 1;
      else out.fail += 1;
      continue;
    }
    if (String(c.status).toUpperCase() !== 'COMPLETED') {
      out.pending += 1;
      continue;
    }
    const conclusion = String(c.conclusion).toUpperCase();
    if (conclusion === 'SUCCESS') out.pass += 1;
    else if (conclusion === 'SKIPPED' || conclusion === 'NEUTRAL') out.skipped += 1;
    else out.fail += 1;
  }
  out.total = out.pass + out.fail + out.pending + out.skipped;
  return out;
}

export function githubPrCard(ref, pr) {
  const state = pr.mergedAt || pr.state === 'MERGED' ? 'merged' : pr.state === 'CLOSED' ? 'closed' : pr.isDraft ? 'draft' : 'open';
  const head = pr.isCrossRepository && pr.headRepositoryOwner?.login ? `${pr.headRepositoryOwner.login}:${pr.headRefName}` : pr.headRefName;
  const links = [
    { label: 'Open PR', url: pr.url },
    { label: 'Changes', url: `${pr.url}/files`, diff: { additions: pr.additions, deletions: pr.deletions, files: pr.changedFiles } },
    { label: 'Checks', url: `${pr.url}/checks` },
  ];
  for (const linked of pr.closingIssuesReferences ?? []) {
    const sameRepo = linked.repository ? `${linked.repository.owner?.login}/${linked.repository.name}` === ref.repo : true;
    if (linked.url) links.push({ label: sameRepo ? `Issue #${linked.number}` : `${linked.repository.owner.login}/${linked.repository.name}#${linked.number}`, url: linked.url });
  }
  return {
    provider: 'github',
    kind: 'pr',
    host: ref.host,
    repo: ref.repo,
    number: pr.number,
    title: (pr.title ?? '').trim(),
    url: pr.url,
    state,
    author: pr.author?.login ?? null,
    branch: { head, base: pr.baseRefName },
    diff: { additions: pr.additions, deletions: pr.deletions, files: pr.changedFiles },
    checks: summarizeChecks(pr.statusCheckRollup),
    review: pr.reviewDecision || null,
    labels: (pr.labels ?? []).map((l) => ({ name: l.name, color: l.color })),
    times: { created: pr.createdAt, merged: pr.mergedAt, closed: pr.closedAt, updated: pr.updatedAt },
    links,
  };
}

// ---------- GitLab ----------

const glHost = (host) => (host && host !== 'gitlab.com' ? ['--hostname', host] : []);

export function fetchGitlab(ref, { run }) {
  const project = encodeURIComponent(ref.repo);
  const path = ref.kind === 'mr' ? 'merge_requests' : 'issues';
  const data = json(run('glab', ['api', ...glHost(ref.host), `projects/${project}/${path}/${ref.number}`]));
  return ref.kind === 'mr' ? gitlabMrCard(ref, data) : gitlabIssueCard(ref, data);
}

const glLabels = (labels) => (labels ?? []).map((l) => (typeof l === 'string' ? { name: l } : { name: l.name, color: String(l.color ?? '').replace(/^#/, '') || undefined }));

export function gitlabMrCard(ref, mr) {
  const state = mr.state === 'merged' ? 'merged' : mr.state === 'closed' ? 'closed' : mr.state === 'locked' ? 'locked' : mr.draft || mr.work_in_progress ? 'draft' : 'open';
  const pipeline = mr.head_pipeline ?? mr.pipeline ?? null;
  const files = mr.changes_count == null ? null : String(mr.changes_count);
  return {
    provider: 'gitlab',
    kind: 'mr',
    host: ref.host,
    repo: ref.repo,
    number: mr.iid,
    title: (mr.title ?? '').trim(),
    url: mr.web_url,
    state,
    author: mr.author?.username ?? null,
    branch: { head: mr.source_branch, base: mr.target_branch },
    diff: files == null ? null : { files },
    pipeline: pipeline ? { status: pipeline.status, url: pipeline.web_url } : null,
    labels: glLabels(mr.labels),
    comments: mr.user_notes_count ?? 0,
    times: { created: mr.created_at, merged: mr.merged_at, closed: mr.closed_at, updated: mr.updated_at },
    links: [
      { label: 'Open MR', url: mr.web_url },
      { label: 'Changes', url: `${mr.web_url}/diffs`, diff: files == null ? null : { files } },
      { label: 'Pipelines', url: `${mr.web_url}/pipelines` },
    ],
  };
}

export function gitlabIssueCard(ref, issue) {
  return {
    provider: 'gitlab',
    kind: 'issue',
    host: ref.host,
    repo: ref.repo,
    number: issue.iid,
    title: (issue.title ?? '').trim(),
    url: issue.web_url,
    state: issue.state === 'opened' ? 'open' : 'completed',
    author: issue.author?.username ?? null,
    assignees: (issue.assignees ?? []).map((a) => a.username),
    labels: glLabels(issue.labels),
    milestone: issue.milestone?.title ?? null,
    comments: issue.user_notes_count ?? 0,
    excerpt: excerpt(issue.description),
    times: { created: issue.created_at, closed: issue.closed_at, updated: issue.updated_at },
    links: [{ label: 'Open issue', url: issue.web_url }],
  };
}

// ---------- Orca agents ----------

export function fetchOrcaAgent(ref, { run }) {
  const out = json(run('orca', ['agent', 'list', '--json']));
  const agents = out?.result?.agents ?? out?.agents ?? [];
  const matches = agents.filter((a) => String(a.orcaSessionId ?? '').toLowerCase().startsWith(ref.id));
  if (matches.length === 0) throw new RefError(`no Orca agent with session id ${ref.id} on this host (agents on paired hosts are not listed)`);
  if (matches.length > 1) throw new RefError(`session id prefix ${ref.id} matches ${matches.length} agents; use more characters`);
  return orcaAgentCard(matches[0]);
}

export function orcaAgentCard(agent) {
  const worktree = String(agent.worktreeId ?? '');
  const path = worktree.includes('::') ? worktree.slice(worktree.indexOf('::') + 2) : null;
  const id = agent.orcaSessionId;
  return {
    provider: 'orca',
    kind: 'agent',
    id,
    title: (agent.title ?? '').trim() || '(untitled)',
    state: agent.state ?? 'unknown',
    agent: agent.agent ?? null,
    sessionKind: agent.kind ?? null,
    workspace: agent.workspace ?? null,
    repo: agent.repo ?? null,
    host: agent.hostId ?? null,
    path,
    excerpt: excerpt(agent.lastAssistantMessage),
    times: { updated: typeof agent.updatedAt === 'number' ? new Date(agent.updatedAt).toISOString() : agent.updatedAt },
    // Orca has no deep link to a chat or worktree, and the visual frame only forwards http(s) link
    // clicks, so the card offers the session id and a command as select-to-copy text instead.
    commands: [`orca_session_id:${id}`, `orca agent show orca_session_id:${id}`],
    links: [],
  };
}

// ---------- text ----------

/** First ~240 characters of Markdown as plain text, for a quote line. */
export function excerpt(markdown, max = 240) {
  if (!markdown) return null;
  const text = String(markdown)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\*\*|__|~~|`/g, '')
    .replace(/^\s{0,3}(#{1,6}|>|[-+*]|\d+\.)\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
