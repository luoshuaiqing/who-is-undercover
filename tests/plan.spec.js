import { expect } from '@playwright/test';
import { test } from './hosted.js';
import { button, click, press, readCard, receive, eliminate } from './play.js';

test('机主预备自定义主题 20 组，断网重开仍能按所选条件看词和提示', async ({ page, context, online }) => {
  await click(page, '设置题库');
  await expect(page.getByText('使用 ChatGPT 套餐', { exact: true })).toBeVisible();
  await page.getByLabel('自定义主题').fill('喜欢夜空的天文同好');
  await click(page, '困难');
  await click(page, '刷新 20 组');
  await expect(page.getByText(/还可玩 20 组/)).toBeVisible();
  const calls = (await online.requests()).filter(r => r.body);
  expect(calls).toHaveLength(1);
  expect(JSON.parse(calls[0].body.input[0].content)).toMatchObject({ custom: '喜欢夜空的天文同好', level: '困难' });
  await click(page, '完成');
  await expect(page.getByText('离线可玩', { exact: true })).toBeVisible();
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await click(page, '开始游戏');
  const word = await readCard(page);
  expect(word).toMatch(/^(星球|卫星)\d+$/);
  await press(page, '按住看提示');
  await expect(page.getByLabel('本人的提示')).toHaveText(word.startsWith('星球') ? '天上的一颗球体。' : '绕着行星转的天体。');
  await page.mouse.up();
  const saved = await page.evaluate(async () => [
    JSON.stringify(localStorage), (await Promise.all((await caches.keys()).map(async k =>
      (await (await caches.open(k)).keys()).map(r => r.url)))).flat().join(' '),
  ]);
  expect(saved[0]).not.toMatch(/sample-access|sample-refresh|response.completed|web_search_call|output_text/);
  expect(saved[1]).not.toContain('/api/');
});
test('选热点后直接开局会实时出题，揭晓时才有趣评、背景和可点击来源', async ({ page, online }) => {
  await click(page, '设置题库');
  await click(page, '最近热点');
  await click(page, '完成');
  await click(page, '开始游戏');
  const noSpoilers = async () => {
    await expect(page.locator('main')).not.toContainText(/天生一对|观测站|news.example/);
    await expect(page.getByRole('link')).toHaveCount(0);
  };
  await expect(button(page, '长按翻牌')).toBeVisible();
  await noSpoilers();
  const words = await receive(page, 4);
  expect(words.every(word => /^(星球|卫星)1$/.test(word))).toBe(true);
  await noSpoilers();
  await eliminate(page, words.findIndex(word => words.indexOf(word) === words.lastIndexOf(word)));
  await noSpoilers();
  await click(page, '揭晓结果');
  await expect(page.locator('main')).toContainText('天生一对，绕着转！');
  await expect(page.locator('main')).toContainText('某观测站发布了新照片。');
  await expect(page.getByRole('link', { name: /news.example/ })).toHaveAttribute('href', /\/event-1$/);
  const calls = (await online.requests()).filter(r => r.body);
  expect(calls).toHaveLength(2);
  expect(calls[0].body.tools[0].type).toBe('web_search');
  expect(calls[1].body.tools).toBeUndefined();
});
test('余 5 组补充一次，跳过第二批中的反序重复词对', async ({ page, online }) => {
  const calls = async () => (await online.requests()).filter(r => r.body).length;
  await click(page, '设置题库');
  await page.getByLabel('自定义主题').fill('看星星');
  await click(page, '完成');
  for (let i = 0; i < 15; i++) {
    await click(page, '开始游戏');
    await click(page, '结束本局');
    await click(page, '回到设置');
    if (i === 13) expect(await calls()).toBe(1);
  }
  await expect.poll(calls).toBe(2);
  await click(page, '设置题库');
  await expect(page.getByText(/还可玩 24 组/)).toBeVisible();
  expect(await calls()).toBe(2);
});

test.describe('订阅额度中断', () => {
  test.use({ provider: { LIMIT: 'stream' } });
  test('明确暂停，允许使用备用题库，重开不再次请求', async ({ page, online }) => {
    await click(page, '开始游戏');
    await expect(page.getByRole('dialog')).toContainText('已达用量上限');
    await click(page, '先用本地题库');
    expect(await readCard(page)).not.toEqual('');
    await page.reload();
    await expect(page.locator('main')).toContainText('已达用量上限');
    await click(page, '开始游戏');
    expect(await readCard(page)).not.toEqual('');
    expect((await online.requests()).filter(r => r.body)).toHaveLength(1);
  });
});
const slow = test.extend({ provider: { SLOW_WORDS: 'yes' } });
slow('开始备题后可以先玩同条件的本地词，收题后不会覆盖正在进行的牌局', async ({ page, online }) => {
  const arrived = page.waitForResponse('**/api/words', { timeout: 6000 });
  await click(page, '设置题库');
  await click(page, 'AI 科技圈');
  await click(page, '完成');
  await expect.poll(async () => (await online.requests()).filter(r => r.body).length).toBe(1);
  await click(page, '开始游戏');
  await click(page, '先用本地题库');
  const word = await readCard(page);
  expect(word).not.toMatch(/^(星球|卫星)\d+$/);
  await arrived;
  expect(await readCard(page)).toBe(word);
  expect((await online.requests()).filter(r => r.body)).toHaveLength(1);
  await click(page, '结束本局');
  await click(page, '回到设置');
  await click(page, '开始游戏');
  expect(await readCard(page)).toMatch(/^(星球|卫星)\d+$/);
});
const temporary = test.extend({ provider: { LIMIT: 'temporary' } });
temporary('额度核实暂时失败，一分钟后原页面恢复刷新入口且不自动花费额度', async ({ page, online }) => {
  await page.clock.install();
  await click(page, '设置题库');
  await click(page, '刷新 20 组');
  await expect(page.locator('dialog')).toContainText('暂时无法核实额度');
  await expect(button(page, '刷新 20 组')).toBeDisabled();
  await online.advanceMinute();
  await page.clock.fastForward(61000);
  await expect(button(page, '刷新 20 组')).toBeEnabled();
  expect((await online.requests()).filter(r => r.body)).toHaveLength(1);
  await click(page, '刷新 20 组');
  await expect(page.locator('dialog')).toContainText('已新增 20 组');
});
