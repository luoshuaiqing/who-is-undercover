import test from 'node:test';
import assert from 'node:assert/strict';
import { planFixture } from './plan-fixture.js';
import { server, request, login } from './service.js';

const view = {
  action: 'describe',
  self: 3,
  persona: '推理大师',
  card: { word: '流星', hint: '一闪而过的光迹' },
  round: 1,
  players: [1,2,3].map(id => ({ id, name: '玩家 '+id, active: true })),
  history: [{ round: 1, speaker: 1, text: '我在天上见过' }],
};

async function setup(t, env = {}) {
  const owner = await planFixture();
  t.after(owner.cleanup);
  await owner.authorize();
  const { url, stop } = await server({ ...owner.env, GAME_INCLUDED_ONLY: 'confirmed', ...env });
  t.after(stop);
  const cookie = await login(url, owner.password);
  return {
    url, cookie, requests: owner.requests,
    play: (data = view, session = cookie) => request(url, '/api/player', { data, cookie: session, method: 'POST' }),
  };
}

test('只有有效机主可以请 AI 发言，送入模型的仅有自己和公开信息', async t => {
  const app = await setup(t);
  assert.equal((await app.play(view, '')).status, 401);
  assert.equal((await app.play({ ...view, self: 9 })).status, 400);
  assert.deepEqual(await app.requests(), []);
  const response = await app.play({
    ...view, roles: ['secret-role'], pair: 'secret-other-word',
    card: { ...view.card, spy: true, answer: 'secret' },
    players: view.players.map(p => ({ ...p, word: 'secret', role: 'secret-role' })),
    history: [{ ...view.history[0], note: 'secret' }],
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const { text } = await response.json();
  assert.ok(text.length && !text.includes(view.card.word));
  const requests = (await app.requests()).filter(r => r.body);
  assert.equal(requests.length, 1);
  const data = requests[0].body;
  assert.equal(data.store, false);
  assert.ok(!data.previous_response_id && !data.tools);
  assert.deepEqual(JSON.parse(data.input[0].content), view);
  await request(app.url, '/api/revoke', { cookie: app.cookie, method: 'POST' });
  assert.equal((await app.play()).status, 401);
  assert.equal((await app.requests()).filter(r => r.body).length, 1);
});
test('白板没有词，自由发言、投票和最后猜词只使用当前座位视角', async t => {
  const app = await setup(t);
  const blank = { ...view, persona: '老狐狸', card: { blank: true, word: '不能带入' } };
  for (const action of ['describe','discuss']) {
    const result = await app.play({ ...blank, action });
    assert.equal(result.status, 200);
  }
  const ballot = await app.play({ ...blank, action: 'vote', candidates: [2] });
  assert.deepEqual(await ballot.json(), { vote: 2 });
  const guess = await app.play({ ...blank, action: 'guess' });
  assert.deepEqual(await guess.json(), { guess: '北极星' });
  const inputs = (await app.requests()).filter(r => r.body).map(r => JSON.parse(r.body.input[0].content));
  assert.equal(inputs.length, 4);
  assert.ok(inputs.every(request => !request.card.word && request.card.blank && !request.card.hint));
  assert.equal((await app.play({ ...view, action: 'guess' })).status, 400);
  assert.equal((await app.play({ ...view, action: 'vote', candidates: [3] })).status, 400);
  assert.equal((await app.play({ ...view, action: 'vote', candidates: [7] })).status, 400);
  assert.equal((await app.requests()).filter(r => r.body).length, 4);
});

test('无效票和直接泄题不播报，触达订阅限额后投票和备题一起暂停', async t => {
  const bad = await setup(t, { LEAK: 'yes', INVALID_VOTE: 'yes' });
  assert.equal((await bad.play()).status, 422);
  assert.equal((await bad.play({ ...view, action: 'vote', candidates: [1,2] })).status, 422);
  const app = await setup(t, { LIMIT: 'stream' });
  assert.equal((await app.play()).status, 429);
  assert.equal((await app.play()).status, 429);
  assert.equal((await request(app.url, '/api/words', {
    method: 'POST', cookie: app.cookie, data: { topics: [], level: '随机', custom: '' },
  })).status, 429);
  assert.equal((await app.requests()).filter(r => r.body).length, 1);
});
test('非法动作不能被自动转换为描述任务', async t => {
  const app = await setup(t);
  assert.equal((await app.play({ ...view, action: ['vote'] })).status, 400);
  assert.equal((await app.play({ ...view, action: {} })).status, 400);
  assert.deepEqual(await app.requests(), []);
});

test('自动发言和决策使用明确的返回格式，即使模型通常直接回复口语', async t => {
  const app = await setup(t, { NATURAL_REPLY: 'yes' });
  for (const action of ['describe', 'discuss', 'vote', 'guess']) {
    const result = await app.play({ ...view, card: { blank: true }, action, candidates: [2] });
    assert.equal(result.status, 200, action);
    const reply = await result.json();
    assert.deepEqual(Object.keys(reply), [['describe','discuss'].includes(action) ? 'text' : action]);
  }
});
