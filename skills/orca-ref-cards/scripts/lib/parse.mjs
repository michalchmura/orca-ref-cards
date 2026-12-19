// Turns what an agent has in hand (a URL, a short ref, an Orca session id) into a typed ref.
// Pure: no I/O. Short refs that need the repo of the working directory carry `repo: null`.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REPO_PART = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
const REPO = /^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9_.-]+$/;
const GROUP_PATH = /^[A-Za-z0-9][A-Za-z0-9_.-]*(?:\/[A-Za-z0-9_.-]+)+$/;

export class RefError extends Error {}

/**
 * @returns {{provider:'github',host:string,repo:string|null,number:number,kind:'pr'|'issue'|null}
 *   |{provider:'gitlab',host:string,repo:string|null,number:number,kind:'mr'|'issue'}
 *   |{provider:'orca',id:string}}
 */
export function parseRef(input) {
  const raw = String(input ?? '').trim();
  if (!raw) throw new RefError('empty ref');

  const orca = /^(?:orca_session_id:|orca:)?([0-9a-f-]{8,36})$/i.exec(raw);
  if (orca && (UUID.test(orca[1]) || /^(orca_session_id:|orca:)/i.test(raw))) {
    return { provider: 'orca', id: orca[1].toLowerCase() };
  }

  if (/^https?:\/\//i.test(raw)) return parseUrl(raw);

  // owner/repo#12 (GitHub, kind decided by the API) and group/sub/project!12 (GitLab MR).
  const gh = /^([^\s#!]+)?#(\d{1,9})$/.exec(raw);
  if (gh) {
    if (gh[1] && !REPO.test(gh[1])) throw new RefError(`not a GitHub repo: ${gh[1]}`);
    return { provider: 'github', host: 'github.com', repo: gh[1] ?? null, number: Number(gh[2]), kind: null };
  }
  const gl = /^([^\s#!]+)?!(\d{1,9})$/.exec(raw);
  if (gl) {
    if (gl[1] && !GROUP_PATH.test(gl[1])) throw new RefError(`not a GitLab project path: ${gl[1]}`);
    return { provider: 'gitlab', host: 'gitlab.com', repo: gl[1] ?? null, number: Number(gl[2]), kind: 'mr' };
  }
  throw new RefError(`unrecognised ref: ${raw}`);
}

function parseUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new RefError(`bad URL: ${raw}`);
  }
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split('/').filter(Boolean);

  // GitLab: <group>/<sub…>/<project>/-/(merge_requests|issues|work_items)/<iid>
  const dash = parts.indexOf('-');
  if (dash >= 2 && /^(merge_requests|issues|work_items)$/.test(parts[dash + 1] ?? '') && /^\d+$/.test(parts[dash + 2] ?? '')) {
    const repo = parts.slice(0, dash).join('/');
    if (!GROUP_PATH.test(repo)) throw new RefError(`not a GitLab project path: ${repo}`);
    return { provider: 'gitlab', host, repo, number: Number(parts[dash + 2]), kind: parts[dash + 1] === 'merge_requests' ? 'mr' : 'issue' };
  }

  // GitHub (and GitHub Enterprise): <owner>/<repo>/(pull|issues)/<n>[/files|/checks|…]
  if (parts.length >= 4 && /^(pull|pulls|issues)$/.test(parts[2]) && /^\d+$/.test(parts[3])) {
    if (!REPO_PART.test(parts[0]) || !REPO_PART.test(parts[1])) throw new RefError(`not a GitHub repo: ${parts[0]}/${parts[1]}`);
    return { provider: 'github', host, repo: `${parts[0]}/${parts[1]}`, number: Number(parts[3]), kind: parts[2] === 'issues' ? 'issue' : 'pr' };
  }
  throw new RefError(`URL is not a GitHub issue/PR or GitLab issue/MR: ${raw}`);
}

/** `{host, repo}` of a git remote URL (https or scp-like ssh), or null. */
export function parseRemote(remote) {
  const text = String(remote ?? '').trim();
  let host;
  let path;
  const scp = /^(?:[\w.-]+@)?([\w.-]+):(?!\/\/)(.+)$/.exec(text);
  if (/^[a-z+]+:\/\//i.test(text)) {
    try {
      const url = new URL(text);
      host = url.hostname.toLowerCase();
      path = url.pathname;
    } catch {
      return null;
    }
  } else if (scp) {
    host = scp[1].toLowerCase();
    path = scp[2];
  } else return null;
  const repo = path.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '');
  return GROUP_PATH.test(repo) ? { host, repo } : null;
}
