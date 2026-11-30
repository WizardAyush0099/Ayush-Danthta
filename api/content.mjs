/* /api/content — publish the site's copy without touching code.
 *
 * The dashboard posts the content map here; this function verifies the Clerk
 * session exactly like api/admin.mjs does, checks that the caller is Ayush's
 * verified address, and then commits content.json to the GitHub repository the
 * static site is served from. The site reads content.json at runtime, so a
 * commit is live on the next page load — no rebuild, no redeploy, no upload.
 *
 * Environment (Vercel → Settings → Environment Variables):
 *   CLERK_SECRET_KEY   already required by api/admin
 *   GITHUB_TOKEN       fine-grained token, Contents: read and write, this repo
 *   GITHUB_REPO        optional, defaults to the repository below
 *   GITHUB_BRANCH      optional, defaults to main
 */
import crypto from 'node:crypto';

const ADMIN_EMAIL = 'ayushdanthta@gmail.com';
const PUBLISHABLE_KEY =
  process.env.CLERK_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ||
  'pk_test_dGVuZGVyLWFtb2ViYS02ODcwLmNsZXJrLmFjY291bnRzLmRldiQ';
const SECRET_KEY = process.env.CLERK_SECRET_KEY || '';
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || '';
const REPO = process.env.GITHUB_REPO || 'WizardAyush0099/Ayush-Danthta';
const BRANCH = process.env.GITHUB_BRANCH || 'main';
const FILE = 'content.json';
const API = 'https://api.clerk.com/v1';

function frontendApi() {
  const raw = PUBLISHABLE_KEY.replace(/^pk_(test|live)_/, '');
  const decoded = Buffer.from(raw, 'base64').toString('utf8').replace(/\$$/, '');
  return decoded.startsWith('http') ? decoded : `https://${decoded}`;
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

function bearer(req) {
  const h = req.headers.authorization || req.headers.Authorization || '';
  const m = /^Bearer\s+(.+)$/i.exec(String(h));
  return m ? m[1].trim() : '';
}

function b64urlJson(part) {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

let jwksCache = { at: 0, keys: [] };

async function signingKey(kid) {
  const now = Date.now();
  if (!jwksCache.keys.length || now - jwksCache.at > 10 * 60 * 1000) {
    const res = await fetch(`${frontendApi()}/.well-known/jwks.json`, {
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) throw new Error(`jwks ${res.status}`);
    const body = await res.json();
    jwksCache = { at: now, keys: Array.isArray(body.keys) ? body.keys : [] };
  }
  return jwksCache.keys.find((k) => k.kid === kid) || jwksCache.keys[0] || null;
}

function hostOf(value) {
  if (!value) return '';
  try {
    return new URL(value.includes('://') ? value : `https://${value}`).hostname.toLowerCase();
  } catch {
    return String(value).toLowerCase();
  }
}

async function verifySession(token, req) {
  const parts = String(token).split('.');
  if (parts.length !== 3) throw new Error('malformed token');
  const header = b64urlJson(parts[0]);
  const payload = b64urlJson(parts[1]);
  if (header.alg !== 'RS256') throw new Error('unexpected algorithm');
  const jwk = await signingKey(header.kid);
  if (!jwk) throw new Error('no signing key');
  const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const ok = crypto.verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key,
    Buffer.from(parts[2], 'base64url'));
  if (!ok) throw new Error('bad signature');
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp === 'number' && payload.exp < now - 5) throw new Error('expired');
  if (typeof payload.nbf === 'number' && payload.nbf > now + 5) throw new Error('not yet valid');
  if (payload.iss && hostOf(payload.iss) !== hostOf(frontendApi())) throw new Error('wrong issuer');
  if (payload.azp) {
    const allowed = new Set([hostOf(req.headers['x-forwarded-host'] || req.headers.host), 'localhost', '127.0.0.1']);
    if (!allowed.has(hostOf(payload.azp))) throw new Error('foreign origin');
  }
  return payload;
}

async function clerkGet(path) {
  const res = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${SECRET_KEY}`, Accept: 'application/json' }
  });
  if (!res.ok) throw new Error(`clerk ${res.status}`);
  return res.json();
}

/* Only the fields the page reads, only as strings, only as long as a
   paragraph. Anything else in the body is dropped rather than stored. */
const KEY = /^[a-z]{3,10}\.[a-z0-9]{1,12}$/i;
function sanitize(body) {
  const out = { version: 1, copy: {}, settings: { snow: 1 } };
  const src = body && body.copy;
  if (src && typeof src === 'object') {
    for (const [k, v] of Object.entries(src)) {
      if (!KEY.test(k) || typeof v !== 'string') continue;
      const trimmed = v.replace(/\r/g, '').slice(0, 900);
      if (trimmed.trim()) out.copy[k] = trimmed;
    }
  }
  const snow = body && body.settings && body.settings.snow;
  if (typeof snow === 'number' && Number.isFinite(snow)) {
    out.settings.snow = Math.max(0, Math.min(1, snow));
  }
  out.updated = new Date().toISOString();
  return out;
}

async function gh(path, init) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'ayush-portfolio-admin',
      ...(init && init.headers ? init.headers : {})
    }
  });
  const text = await res.text();
  let body = {};
  try { body = text ? JSON.parse(text) : {}; } catch { body = { message: text }; }
  return { status: res.status, body };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: 'method_not_allowed' });
  }
  if (!SECRET_KEY) {
    return send(res, 503, {
      error: 'not_configured',
      message: 'Add CLERK_SECRET_KEY to this project in Vercel and redeploy.'
    });
  }
  if (!GITHUB_TOKEN) {
    return send(res, 503, {
      error: 'not_configured',
      message: 'Add GITHUB_TOKEN (fine-grained, Contents: read and write, this repository) to Vercel and redeploy. Until then use Download JSON.'
    });
  }

  let claims;
  try {
    claims = await verifySession(bearer(req), req);
  } catch {
    return send(res, 401, { error: 'unauthorized' });
  }

  try {
    const me = await clerkGet(`/users/${encodeURIComponent(claims.sub)}`);
    const emails = (me.email_addresses || []).filter(
      (e) => String(e.email_address).toLowerCase() === ADMIN_EMAIL
    );
    const allowed = emails.some((e) => e.verification && e.verification.status === 'verified');
    if (!allowed) return send(res, 403, { error: 'forbidden' });
  } catch {
    return send(res, 502, { error: 'clerk_unreachable' });
  }

  let raw = '';
  try {
    raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
    if (raw.length > 40000) return send(res, 413, { error: 'too_large' });
  } catch {
    return send(res, 400, { error: 'bad_body' });
  }
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return send(res, 400, { error: 'bad_json' }); }

  const next = sanitize(parsed);
  const serialized = JSON.stringify(next, null, 2) + '\n';

  /* the file's blob sha is required to replace it */
  let sha;
  try {
    const head = await gh(`contents/${FILE}?ref=${encodeURIComponent(BRANCH)}`);
    if (head.status === 200) sha = head.body.sha;
    else if (head.status !== 404) {
      return send(res, 502, { error: 'github_read_failed', status: head.status, message: head.body.message || '' });
    }
  } catch {
    return send(res, 502, { error: 'github_unreachable' });
  }

  try {
    const put = await gh(`contents/${FILE}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `content: update site copy via admin dashboard`,
        content: Buffer.from(serialized, 'utf8').toString('base64'),
        branch: BRANCH,
        ...(sha ? { sha } : {})
      })
    });
    if (put.status === 409) {
      return send(res, 409, { error: 'conflict', message: 'content.json changed while you were editing. Reload the dashboard and re-apply.' });
    }
    if (put.status !== 200 && put.status !== 201) {
      return send(res, 502, {
        error: 'github_write_failed',
        status: put.status,
        message: put.body.message || 'GitHub rejected the commit. Check the token scope.'
      });
    }
    return send(res, 200, {
      ok: true,
      commit: put.body.commit && put.body.commit.sha,
      url: put.body.commit && put.body.commit.html_url,
      keys: Object.keys(next.copy).length,
      updated: next.updated
    });
  } catch {
    return send(res, 502, { error: 'github_unreachable' });
  }
}
