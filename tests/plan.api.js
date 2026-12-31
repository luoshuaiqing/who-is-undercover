import test from 'node:test';
import assert from 'node:assert/strict';
import { planFixture } from './plan-fixture.js';
import { server, request, login } from './service.js';

test('机主从本地浏览器授权，拒绝错误状态并复用已签发的客户端', async t => {
  const fixture = await planFixture();
  t.after(fixture.cleanup);
  const { params, rejected, accepted, message } = await fixture.authorize();
  assert.equal(params.get('client_id'), 'dynamic_agent_client');
  assert.equal(params.get('code_challenge_method'), 'S256');
  assert.match(params.get('scope'), /chatgpt.tokens.use.direct/);
  assert.equal(rejected.status, 400);
  assert.equal(accepted.status, 200);
  assert.doesNotMatch(message, /sample-access|sample-refresh/);
  const again = await fixture.authorize();
  assert.equal(again.params.get('client_id'), 'issued-client');
  assert.equal(again.params.get('ext_agent_host_id'), params.get('ext_agent_host_id'));
  assert.notEqual(again.params.get('state'), params.get('state'));
  assert.notEqual(again.params.get('nonce'), params.get('nonce'));
});

const selection = { topics: ['AI 科技圈'], level: '普通', custom: '' };
async function start(t, options = {}, authorize = true) {
  const fixture = await planFixture();
  t.after(fixture.cleanup);
  if (authorize) assert.equal((await fixture.authorize(options)).accepted.status, 200);
  const { url, stop } = await server({ ...fixture.env, GAME_INCLUDED_ONLY: 'confirmed', ...options });
  t.after(stop);
  const cookie = await login(url, fixture.password);
  return {
    url, cookie, requests: fixture.requests,
    generate: (data = selection) => request(url, '/api/words', { method: 'POST', cookie, data }),
  };
}

test('订阅出题要求访问密码、已授权的套餐和点数保护确认', async t => {
  const first = await start(t, {}, false);
  assert.equal((await request(first.url, '/api/words', { method: 'POST', data: selection })).status, 401);
  assert.equal((await first.generate()).status, 503);
  const blocked = await start(t, { GAME_INCLUDED_ONLY: '' });
  assert.equal((await blocked.generate()).status, 503);
  const enabled = await start(t);
  const response = await enabled.generate();
  assert.equal(response.status, 200);
  const { items } = await response.json();
  assert.equal(items.length, 20);
  assert.deepEqual(items[0].cards, [['星球0','天上的一颗球体。'], ['卫星0','绕着行星转的天体。']]);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});
test('限额可在 HTTP 或流式响应中出现，此后不再调用模型或付费接口', async t => {
  for (const LIMIT of ['http', 'stream']) {
    const app = await start(t, { LIMIT });
    const first = await app.generate();
    assert.equal(first.status, 429);
    assert.deepEqual(await first.json(), { error: 'quota' });
    assert.equal((await app.generate()).status, 429);
    const session = await request(app.url, '/api/session', { cookie: app.cookie });
    assert.equal((await session.json()).plan, 'quota');
    assert.deepEqual((await app.requests()).map(r => r.url),
      ['https://api.openai.com/v1/models', 'https://api.openai.com/v1/responses']);
  }
});
test('临近过期先轮换授权，拒绝续期或未授权用量后不再发送请求', async t => {
  const app = await start(t, { EXPIRING: 'yes' });
  assert.equal((await app.generate()).status, 200);
  assert.equal((await app.generate()).status, 200);
  assert.equal((await app.requests()).filter(r => r.grant === 'refresh_token').length, 1);

  const invalid = await start(t, { EXPIRING: 'yes', REJECT_REFRESH: 'yes' });
  for (let i = 0; i < 2; i++) assert.equal((await invalid.generate()).status, 503);
  assert.deepEqual(await invalid.requests(), [{ grant: 'refresh_token' }]);
  const denied = await start(t, { NO_PLAN: 'yes' });
  assert.equal((await denied.generate()).status, 503);
  assert.deepEqual(await denied.requests(), []);
});
test('机主在终端断开订阅后，不再使用旧授权，下次登录仍复用客户端', { timeout: 8000 }, async t => {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const fixture = await planFixture();
  t.after(fixture.cleanup);
  const original = await fixture.authorize();
  const { stdout } = await promisify(execFile)(process.execPath, ['account.js', 'logout'],
    { env: fixture.env, timeout: 2200 });
  assert.doesNotMatch(stdout, /sample-access|sample-refresh/);
  assert.deepEqual(await fixture.requests(), [{ revoked: true }]);
  const { url, stop } = await server({ ...fixture.env, GAME_INCLUDED_ONLY: 'confirmed' });
  t.after(stop);
  const cookie = await login(url, fixture.password);
  const session = await request(url, '/api/session', { cookie });
  assert.equal((await session.json()).plan, 'connect');
  const next = await fixture.authorize();
  assert.equal(next.params.get('client_id'), 'issued-client');
  assert.equal(next.params.get('ext_agent_host_id'), original.params.get('ext_agent_host_id'));
});
test('筛掉泄题、反序、缺释义和条件不符的题，拒绝无效选项时不调用订阅', async t => {
  const app = await start(t, { BAD_WORDS: 'yes' });
  assert.equal((await app.generate({ ...selection, topics: ['乱填'] })).status, 400);
  assert.equal((await app.generate({ ...selection, custom: '题'.repeat(81) })).status, 400);
  assert.deepEqual(await app.requests(), []);
  const response = await app.generate();
  const { items } = await response.json();
  assert.equal(items.length, 13);
  assert.ok(items.every(item => item.topic === 'AI 科技圈' && !item.raw));
});

test('热点必须来自本次联网搜索且有日期依据，优先 7 天内，拒绝超 30 天、伪造和未来来源', async t => {
  const hot = { ...selection, topics: ['最近热点'] };
  const app = await start(t);
  const response = await app.generate(hot);
  assert.equal(response.status, 200);
  const { items } = await response.json();
  assert.equal(items.length, 2);
  assert.ok(items[0].news.source.endsWith('/event-1'));
  assert.ok(items[1].news.source.endsWith('/event-0'));
  const missing = await start(t, { NO_SEARCH: 'yes' });
  assert.equal((await missing.generate(hot)).status, 422);
});
test('双击不会并发消耗额度，撤销发生在模型列表返回前时不再出题', async t => {
  const app = await start(t, { SLOW_CATALOG: 'yes' });
  const first = app.generate();
  for (let i = 0; i < 50 && !(await app.requests()).length; i++) await new Promise(r => setTimeout(r, 10));
  assert.equal((await app.requests()).length, 1);
  const second = await app.generate();
  const revoked = await request(app.url, '/api/revoke', { method: 'POST', cookie: app.cookie });
  assert.equal(revoked.status, 200);
  const response = await first;
  assert.equal(second.status, 409);
  assert.equal(response.status, 401);
  assert.equal((await app.generate()).status, 401);
  assert.deepEqual((await app.requests()).map(r => r.url), ['https://api.openai.com/v1/models']);
});
test('联网搜索逐条返回内容，只有流正常结束时才接收已完成的搜索和消息', async t => {
  const hot = { ...selection, topics: ['最近热点'] };
  const finished = await start(t, { ITEM_EVENTS: 'done' });
  const result = await finished.generate(hot);
  assert.equal(result.status, 200);
  assert.equal((await result.json()).items.length, 2);
  const interrupted = await start(t, { ITEM_EVENTS: 'interrupted' });
  assert.deepEqual(await (await interrupted.generate(hot)).json(), { error: 'incomplete' });
});
test('公开新闻源用站点、发布时间和链接日期交叉核验，不能被模型调换出处', async t => {
  const app = await start(t, { NEWS_FEED: 'yes', NO_SEARCH: 'yes' });
  const response = await app.generate({ ...selection, topics: ['最近热点'] });
  assert.equal(response.status, 200);
  const { items } = await response.json();
  assert.ok(items.length > 0);
  for (const item of items) {
    assert.equal(item.news.source, 'https://techcrunch.com/' + item.news.date.replaceAll('-', '/') + '/news/');
  }
  const denied = await start(t, { NEWS_FEED: 'yes', GAME_INCLUDED_ONLY: '' });
  assert.equal((await denied.generate({ ...selection, topics: ['最近热点'] })).status, 503);
  assert.deepEqual(await denied.requests(), []);
});
