import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { server, request, login } from './service.js';

const password = randomUUID();
test('受保护的会话只接受正确密码，退出后旧 Cookie 立即失效', async t => {
  const { url, stop } = await server({ GAME_PASSWORD: password });
  t.after(stop);
  const session = cookie => request(url, '/api/session', { cookie });
  assert.equal((await session()).status, 401);
  const attempt = data => request(url, '/api/login', { method: 'POST', data });
  assert.equal((await attempt({ password: 'wrong' })).status, 401);
  const response = await attempt({ password });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const header = response.headers.get('set-cookie');
  assert.match(header, /HttpOnly/);
  assert.match(header, /SameSite=Strict/);
  assert.match(header, /Max-Age=[1-9]/);
  const cookie = header.split(';')[0];
  assert.equal((await session(cookie)).status, 200);
  assert.equal((await request(url, '/api/logout', { cookie, method: 'POST' })).status, 200);
  assert.equal((await session(cookie)).status, 401);
});
test('连续五次错误后暂停登录，拒绝跨站提交', async t => {
  const { url, stop } = await server({ GAME_PASSWORD: password });
  t.after(stop);
  const attempt = origin => request(url, '/api/login', { method: 'POST', origin, data: { password: 'wrong' } });
  assert.equal((await attempt('https://other.example')).status, 403);
  for (let i = 0; i < 5; i++) assert.equal((await attempt(url)).status, 401);
  assert.equal((await attempt(url)).status, 429);
});
test('所有设备可一起撤销，过期或服务换密码后不接受旧会话', async t => {
  const { url, stop } = await server({ GAME_PASSWORD: password, GAME_SESSION_SECONDS: '1' });
  t.after(stop);
  const a = await login(url, password);
  const b = await login(url, password);
  const session = cookie => request(url, '/api/session', { cookie });
  assert.equal((await request(url, '/api/revoke', { cookie: a, method: 'POST' })).status, 200);
  for (const old of [a, b]) assert.equal((await session(old)).status, 401);
  const fresh = await login(url, password);
  assert.equal((await session(fresh)).status, 200);
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.equal((await session(fresh)).status, 401);
  const latest = await login(url, password);
  const rotated = await server({ GAME_PASSWORD: randomUUID() });
  t.after(rotated.stop);
  assert.equal((await request(rotated.url, '/api/session', { cookie: latest })).status, 401);
});
test('经 HTTPS 代理访问时只发 Secure Cookie', async t => {
  const origin = 'https://game.example';
  const { url, stop } = await server({ GAME_PASSWORD: password, GAME_ORIGIN: origin });
  t.after(stop);
  const { request: send } = await import('node:http');
  const cookie = await new Promise((resolve, reject) => {
    const req = send(url + '/api/login', {
      method: 'POST', headers: { Host: 'game.example', Origin: origin, 'Content-Type': 'application/json' },
    }, res => {
      res.resume();
      resolve(res.headers['set-cookie']?.[0]);
    });
    req.on('error', reject);
    req.end(JSON.stringify({ password }));
  });
  assert.ok(cookie?.includes('; Secure'));
});
test('公开入口支持 HTTPS 健康检查，服务端代码与机主凭证不对外提供', async t => {
  const { url, stop } = await server();
  t.after(stop);
  for (const path of ['/', '/app.js', '/worker.js']) {
    const response = await request(url, path, { method: 'HEAD' });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), '');
  }
  for (const path of ['/account.json','/host.json','/account.js','/credentials.js','/package.json','/tests/provider.js']) {
    assert.equal((await request(url, path)).status, 404);
  }
});
