import { generate } from './deck.js';
import { play } from './player.js';
import { planStatus, Unavailable } from './plan.js';
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';

export function json(response, status, data = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  }).end(JSON.stringify(data));
}

export async function body(request) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') return;
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 65536) return;
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); }
  catch { return; }
}

const sessions = new Map();
const jobs = new Map();
function forget(id) {
  sessions.delete(id);
  for (const job of jobs.values()) if (job.token === id) job.abort.abort();
}

async function runJob(request, response, token, path, operation) {
  const data = await body(request);
  const left = (sessions.get(token) || 0) - Date.now();
  if (left <= 0) return json(response, 401);
  if (jobs.has(path)) return json(response, 409, { error: 'busy' });
  const abort = new AbortController();
  jobs.set(path, { token, abort });
  response.once('close', () => abort.abort());
  const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(Math.min(left, 2147483647))]);
  try {
    const result = await operation(data, signal);
    if (signal.aborted) return json(response, 401);
    return json(response, 200, result);
  } catch (error) {
    if (signal.aborted) return json(response, 401);
    if (error instanceof Unavailable) return json(response, error.status, { error: error.message });
    return json(response, 502, { error: 'service' });
  } finally {
    jobs.delete(path);
  }
}
const password = process.env.GAME_PASSWORD;
const publicOrigin = process.env.GAME_ORIGIN;
if (publicOrigin && (new URL(publicOrigin).origin !== publicOrigin || !publicOrigin.startsWith('https://'))) {
  throw Error('GAME_ORIGIN must be an HTTPS origin without a trailing slash');
}
if (password && password.trim().length < 12) throw Error('GAME_PASSWORD must be at least 12 characters');
let failures = [];
const ttl = Number(process.env.GAME_SESSION_SECONDS ?? 30 * 24 * 3600);
if (!Number.isSafeInteger(ttl) || ttl <= 0 || ttl > 30 * 24 * 3600) throw Error('Invalid session lifetime');
const digest = value => createHash('sha256').update(value).digest();

function cookie(value, seconds) {
  return `undercover=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${seconds}${publicOrigin ? '; Secure' : ''}`;
}

export async function api(request, response, path) {
  // Only trust a configured HTTPS origin or a direct loopback request.
  const host = request.headers.host;
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const origin = publicOrigin || (local ? 'http://' + host : null);
  if (!origin || (publicOrigin && new URL(origin).host !== host)
    || (request.method !== 'GET' && request.headers.origin !== origin)) return json(response, 403);
  const token = request.headers.cookie?.match(/(?:^|;\s*)undercover=([^;]+)/)?.[1];
  const now = Date.now();
  for (const [id, expires] of sessions) {
    if (expires <= now) forget(id);
  }
  if (path === '/api/login' && request.method === 'POST') {
    const data = await body(request);
    const time = Date.now();
    failures = failures.filter(t => t > time - 60000);
    if (failures.length >= 5) {
      response.setHeader('Retry-After', '60');
      return json(response, 429);
    }
    if (!password || typeof data?.password !== 'string' ||
        !timingSafeEqual(digest(data.password), digest(password))) {
      failures.push(time);
      return json(response, 401);
    }
    failures = [];
    const next = randomBytes(32).toString('base64url');
    forget(token);
    sessions.set(next, time + ttl * 1000);
    response.setHeader('Set-Cookie', cookie(next, ttl));
    return json(response, 200, { plan: await planStatus() });
  }
  if (!sessions.has(token)) return json(response, 401, { configured: Boolean(password) });
  if (request.method === 'GET' && path === '/api/session') return json(response, 200, { plan: await planStatus() });
  if (request.method === 'POST' && path === '/api/player') {
    return runJob(request, response, token, path, play);
  }
  if (request.method === 'POST' && path === '/api/words') {
    return runJob(request, response, token, path, async (data, signal) => ({ items: await generate(data, signal) }));
  }
  if (request.method === 'POST' && ['/api/logout', '/api/revoke'].includes(path)) {
    if (path === '/api/revoke') {
      for (const id of sessions.keys()) forget(id);
    } else forget(token);
    response.setHeader('Set-Cookie', cookie('', 0));
    return json(response, 200);
  }
  return json(response, 404);
}
