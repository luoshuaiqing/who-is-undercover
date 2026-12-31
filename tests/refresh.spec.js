import { expect } from '@playwright/test';
import { test } from './hosted.js';
import { button, click } from './play.js';

// Intercept only this batch to hold or drop the actual HTTP request.
test.use({ serviceWorkers: 'block' });

test('手动刷新立刻显示无百分比的等待动画和时间，关掉再打开能看到本次结果', async ({ page, online }) => {
  const gate = Promise.withResolvers();
  let requests = 0;
  await page.route('**/api/words', async route => {
    requests++;
    await gate.promise;
    await route.continue();
  });
  await page.clock.install();
  const modal = page.getByRole('dialog');
  await click(page, '设置题库');
  await click(page, '刷新 20 组');
  try {
    const progress = modal.getByRole('progressbar', { name: '题库刷新中' });
    await expect(progress).toBeVisible();
    await expect(progress).not.toHaveAttribute('aria-valuenow');
    await expect(button(page, '刷新中')).toBeDisabled();
    await expect(modal).toContainText('已等待 0 秒');
    await page.clock.fastForward(13000);
    await expect(modal).toContainText('已等待 13 秒');
    await click(page, '完成');
    await expect(page.getByRole('main').getByRole('progressbar')).toBeVisible();
    await click(page, '设置题库');
    await expect(modal).toContainText('已等待 13 秒');
    await click(page, '关闭');
  } finally { gate.resolve(); }
  await expect(page.getByRole('main')).toContainText('刷新成功');
  await expect(page.getByRole('main')).toContainText('已新增 20 组');
  await click(page, '设置题库');
  await expect(modal).toContainText('刷新成功');
  await expect(modal).toContainText('已新增 20 组');
  await expect(modal.getByRole('progressbar')).toHaveCount(0);
  await expect(button(page, '刷新 20 组')).toBeEnabled();
  expect(requests).toBe(1);
  expect((await online.requests()).filter(q=>q.body)).toHaveLength(1);
});

test('网络失败有明确结果，手动重试后按去重后实际新增数显示', async ({ page, online }) => {
  await page.route('**/api/words', route => route.abort(), { times: 1 });
  const modal = page.getByRole('dialog');
  await click(page,'设置题库');
  await click(page,'刷新 20 组');
  await expect(modal).toContainText('刷新失败');
  await expect(modal).toContainText('暂时无法连接');
  await expect(modal.getByRole('progressbar')).toHaveCount(0);
  await click(page,'刷新 20 组');
  await expect(modal).toContainText('已新增 20 组');
  await click(page,'刷新 20 组');
  await expect(modal).toContainText('已新增 19 组');
  await expect(modal).toContainText('已过滤');
  await expect(modal).not.toContainText('刷新失败');
  expect((await online.requests()).filter(q=>q.body)).toHaveLength(2);
});

test('小屏点击后不用滚动即可看见动画、结果和完成按钮', async ({ page, online }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const gate = Promise.withResolvers();
  await page.route('**/api/words', async route => { await gate.promise; await route.continue(); });
  await click(page,'设置题库');
  await click(page,'刷新 20 组');
  const dialog = page.getByRole('dialog');
  const progress = dialog.getByRole('progressbar');
  try {
    await expect(progress).toBeInViewport({ ratio: 1 });
    expect(await progress.evaluate(el => el.getAnimations().some(a=>a.playState === 'running'))).toBe(true);
    await expect(button(page, '完成')).toBeInViewport({ ratio: 1 });
  } finally { gate.resolve(); }
  await expect(dialog.getByText('刷新成功')).toBeInViewport({ ratio: 1 });
});

test('连接长时间没有返回时停止动画，明确超时且不自动重试', async ({ page, online }) => {
  let calls = 0;
  const gate = Promise.withResolvers();
  await page.route('**/api/words', async route => {
    calls++;
    await gate.promise;
    await route.abort().catch(() => {});
  });
  await page.clock.install();
  await click(page,'设置题库');
  await click(page,'刷新 20 组');
  await expect.poll(() => calls).toBe(1);
  try {
    await page.clock.fastForward(125000);
    await expect(page.getByRole('dialog')).toContainText('刷新失败');
    await expect(page.getByRole('dialog')).toContainText('超时');
    await expect(button(page,'刷新 20 组')).toBeEnabled();
    await expect(page.getByRole('dialog').getByRole('progressbar')).toHaveCount(0);
    expect(calls).toBe(1);
  } finally { gate.resolve(); }
});

test('关闭弹窗后断网，首页结束计时并告知失败，不重复发送请求', async ({ page, context, online }) => {
  const gate = Promise.withResolvers();
  let calls = 0;
  await page.route('**/api/words', async route => {
    calls++;
    await gate.promise;
    await route.abort().catch(() => {});
  });
  await click(page,'设置题库');
  await click(page,'刷新 20 组');
  await expect.poll(() => calls).toBe(1);
  await click(page,'完成');
  await context.setOffline(true);
  gate.resolve();
  await expect(page.getByRole('main')).toContainText('刷新失败');
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  expect(calls).toBe(1);
});

test('内置题对调顺序后不计入新增，题库和首页显示相同的实际新增数量', async ({ page, online }) => {
  await page.route('**/api/words', async route => {
    const response = await route.fetch();
    const { items } = await response.json();
    items[0].cards = [['Claude', '一款对话助手。'], ['ChatGPT', '一款智能聊天工具。']];
    await route.fulfill({ response, json: { items } });
  });
  await click(page, '设置题库');
  await click(page, 'AI 科技圈');
  const modal = page.getByRole('dialog');
  await expect(modal).toContainText('还可玩 6 组');
  await click(page, '刷新 20 组');
  await expect(modal).toContainText('还可玩 25 组');
  await expect(modal).toContainText('已新增 19 组');
  await click(page, '完成');
  await expect(page.getByRole('main')).toContainText('已新增 19 组');
  expect((await online.requests()).filter(req => req.body)).toHaveLength(1);
});
