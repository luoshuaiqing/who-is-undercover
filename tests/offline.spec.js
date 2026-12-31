import { test, expect } from '@playwright/test';
import { button, click, press, readCard, receive } from './play.js';

test('首次加载后断网重开，秘密词和提示仍能使用', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.locator('link[rel=manifest]')).toHaveCount(1);
  await expect(page.getByText('离线可玩', { exact: true })).toBeVisible();
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await click(page, '开始游戏');
  const word = await readCard(page);
  expect(word).not.toEqual('');
  await press(page, '按住看提示');
  await expect(page.getByLabel('本人的提示')).toBeVisible();
  await page.mouse.up();
  await expect(button(page, '传给下一位')).toBeEnabled();
});
test('只从选中主题和难度发牌，重开去重，库存不足时明确提示', async ({ page }) => {
  await page.goto('/');
  await expect(button(page, '设置题库')).toBeVisible();
  await click(page, '设置题库');
  await click(page, 'AI 科技圈');
  await click(page, '困难');
  await click(page, '完成');
  const allowed = ['Opus','Sonnet','GPU','TPU','模型训练','模型推理','上下文窗口','长期记忆',
    'AI 幻觉','过拟合','语音识别','语音合成'];
  const seen = new Set();
  for (let i=0; i<6; i++) {
    await click(page, '开始游戏');
    const word = await readCard(page);
    expect(allowed).toContain(word);
    const group = Math.floor(allowed.indexOf(word)/2);
    expect(seen.has(group)).toBe(false);
    seen.add(group);
    await click(page, '结束本局');
    await click(page, '回到设置');
    if (i === 2) await page.reload();
  }
  await click(page, '开始游戏');
  await expect(page.getByText('当前条件下没有新题')).toBeVisible();
  await click(page, '调整题库');
  await click(page, '大厂互联网');
  await click(page, '完成');
  await click(page, '开始游戏');
  expect(allowed).not.toContain(await readCard(page));
});
test('两人先后看提示并要求换题，全部领完后只重发一次且不点名', async ({ page }) => {
  await page.goto('/');
  await click(page, '开始游戏');
  const old = [];
  for (let i=0; i<4; i++) {
    old.push(await readCard(page));
    if (i < 2) {
      await expect(button(page, '还是不懂，换题')).toHaveCount(0);
      await press(page, '按住看提示');
      await expect(page.getByLabel('本人的提示')).toBeVisible();
      await page.mouse.up();
      await expect(button(page, '还是不懂，换题')).toBeVisible();
      await click(page, '还是不懂，换题');
      await expect(page.getByRole('heading')).toContainText('玩家 ' + (i+2));
    } else await click(page, i === 3 ? '开始发言' : '传给下一位');
  }
  await expect(page.getByRole('heading')).toHaveText('换一组新词');
  await expect(page.locator('main')).not.toContainText('玩家');
  await click(page, '重新发牌');
  const next = await receive(page, 4);
  expect(next.every(word => !old.includes(word))).toBe(true);
  await expect(page.getByRole('heading')).toContainText('先发言');
});
