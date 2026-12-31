// Run locally. No OAuth callback or credential transfer is exposed by the game server.
import { createServer } from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { allowed, exchange, issuer, resource, rotated, scope, storage } from './credentials.js';

const store = await storage();
const previous = await store.read();
const action = process.argv[2] || 'login';
if (action === 'init') {
  console.log('已为这台主机创建或保留专属标识。');
  process.exit(0);
}
if (action === 'logout') {
  if (previous?.refresh) {
    const response = await fetch(issuer + '/api/accounts/oauth/revoke', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
      body: new URLSearchParams({
        token: previous.refresh, token_type_hint: 'refresh_token', client_id: previous.client,
      }),
    });
    if (response.status !== 200) throw Error('撤销未确认，请在 ChatGPT 设置中断开此应用。');
    await store.save({ client: previous.client, subject: previous.subject });
  }
  console.log('已断开本机订阅连接。');
  process.exit(0);
}
if (action !== 'login') throw Error('用法：npm run chatgpt -- [login|init|logout]');
const random = () => randomBytes(32).toString('base64url');
const state = random();
const nonce = random();
const verifier = random();
const startPath = '/' + random();
const first = 'dynamic_agent_client';
let consumed = false;
let root;
let authorize;

function page(response, status, message) {
  response.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
  }).end(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>谁是卧底 · 机主授权</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
    body{background:#120f21;color:#fff;font:17px/1.7 system-ui;padding:8vh 18px}
    main{max-width:460px;margin:auto;border:1px solid #61487f;background:#251d3c;border-radius:28px;padding:30px}
    h1{font-size:26px;margin:0}p{color:#d2c7ed}a{display:inline-block;background:#ffbf79;color:#241332;padding:10px 20px;border-radius:16px;font-weight:bold;text-decoration:none}
    </style>
    <main><h1>谁是卧底 · 机主授权</h1>${message}</main></html>`);
}

const server = createServer(async (req, res) => {
  if ('http://' + req.headers.host !== root || req.method !== 'GET') return page(res, 403, '请使用终端中的本机地址。');
  let url;
  try { url = new URL(req.url, root); }
  catch { return page(res, 400, '无效地址。'); }
  const { pathname, searchParams } = url;
  if (pathname === startPath && !consumed) {
    return page(res, 200, `<p>允许这个开源游戏使用机主的 ChatGPT 套餐出题并驱动 AI 玩家。</p>
      <p>授权后，请在 ChatGPT 用量设置中关闭额度耗尽后使用额外点数的选项，再启用在线游戏。</p>
      <a href="${authorize.replaceAll('&', '&amp;')}">Continue with ChatGPT</a>`);
  }
  if (pathname !== '/auth/callback' || consumed || searchParams.get('state') !== state) {
    return page(res, 400, '请求无效，请使用当前登录窗口。');
  }
  consumed = true;
  try {
    const code = searchParams.get('code');
    const client = searchParams.get('client_id') ?? previous?.client;
    if (searchParams.has('error') || !code || !client || client === first ||
        (previous?.client && client !== previous.client)) throw Error('invalid_callback');
    const tokens = await exchange(client, {
      grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: root + '/auth/callback',
    });
    const { createRemoteJWKSet, jwtVerify } = await import('jose');
    const jwks = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks.json'));
    const { payload } = await jwtVerify(tokens.id_token, jwks, {
      issuer, audience: client, algorithms: ['RS256'], requiredClaims: ['sub', 'exp', 'nonce'],
    });
    if (payload.nonce !== nonce || !payload.sub || (previous?.subject && previous.subject !== payload.sub)) {
      throw Error('identity_mismatch');
    }
    const account = rotated(tokens, { client, subject: payload.sub, id: tokens.id_token });
    await store.save(account);
    page(res, 200, allowed(account)
      ? '<p>已连接 ChatGPT。请打开用量设置，找到「谁是卧底」，确认只用套餐额度并关闭额外点数。无法确认时，请保持在线功能关闭。</p><a href="https://chatgpt.com/settings/usage">检查 ChatGPT 用量设置</a>'
      : '<p>已登录，但未授予套餐用量权限。真人局仍可离线玩。</p>');
  } catch {
    page(res, 400, '授权未完成。请在终端重新启动机主授权。');
    process.exitCode = 1;
  } finally { server.close(); }
});

server.listen(0, '127.0.0.1', () => {
  root = 'http://127.0.0.1:' + server.address().port;
  const params = new URLSearchParams({
    client_id: previous?.client ?? first,
    ext_agent_host_id: store.host,
    response_type: 'code', redirect_uri: root + '/auth/callback',
    scope, resource, state, nonce, code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  });
  if (!previous?.client) params.set('agent_name_hint', '谁是卧底');
  authorize = issuer + '/api/accounts/authorize?' + params;
  console.log(root + startPath);
});
setTimeout(() => server.close(), 15 * 60 * 1000).unref();
