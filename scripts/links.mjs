// Is a link alive? A site that limits its callers answers 429 (or 5xx) for a link that works,
// so that answer is no verdict: it is waited out, as Retry-After asks, a few times. A link into a
// GitHub repository that GitHub keeps refusing is proven through raw.githubusercontent.com, which
// serves the same file at the same commit; a folder (a tree link), through GitHub's API. Anything still unread is "unknown", never "ok".
// test/landing.cjs uses it for every link of the landing; test/links.test.mjs answers each path.

const LIMITED = (status) => status === 429 || status >= 500;

/** A file's raw address or a folder's in the API, at the same commit; null for any other link. */
export function rawUrl(href) {
  const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/(blob|tree)\/([^/]+)\/(.+)$/.exec(href);
  if (!m) return null;
  const [, owner, repo, kind, ref, path] = m;
  return kind === 'blob' ? `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${path}`
    : `https://api.github.com/repos/${owner}/${repo}/contents/${path}?ref=${ref}`;
}

/**
 * get(url) -> { status, retryAfter } (retryAfter: the header's text, if any).
 * Returns { verdict: 'ok' | 'broken' | 'unknown', status, via }.
 */
export async function resolveLink(get, url, { sleep, attempts = 3, maxWaitMs = 30000 } = {}) {
  let status = 0;
  for (let i = 1; i <= attempts; i++) {
    const r = await get(url);
    status = r.status;
    if (status < 400) return { verdict: 'ok', status, via: null };
    if (!LIMITED(status)) return { verdict: 'broken', status, via: null };
    if (i === attempts) break;
    const asked = Number.parseInt(r.retryAfter, 10);
    await sleep(Math.min(Number.isFinite(asked) ? asked * 1000 : 2000 * i, maxWaitMs));
  }
  const raw = rawUrl(url);
  if (raw) {
    const r = await get(raw);
    if (r.status < 400) return { verdict: 'ok', status: r.status, via: raw };
    if (!LIMITED(r.status)) return { verdict: 'broken', status: r.status, via: raw };
  }
  return { verdict: 'unknown', status, via: raw };
}
