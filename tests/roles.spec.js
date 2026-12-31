import { test, expect } from '@playwright/test';
import { button, click, receive, eliminate } from './play.js';

test('3–8 人按人数推荐卧底数，手动调整不能让开局即结束', async ({ page }) => {
  await page.goto('/');
  await click(page, '减少玩家');
  for (const [i, spies] of [1, 1, 1, 2, 2, 2].entries()) {
    if (i) await click(page, '增加玩家');
    await expect(page.getByText(spies + ' 名卧底 · ' + (i + 3 - spies) + ' 名平民')).toBeVisible();
  }
  await click(page, '设置身份');
  await click(page, '增加卧底');
  await expect(button(page, '增加卧底')).toBeDisabled();
  await click(page, '完成');
  await expect(page.getByText('3 名卧底 · 5 名平民')).toBeVisible();
  await click(page, '开始游戏');
  const cards = await receive(page, 8);
  const spies = cards.map((word, i) => cards.filter(w => w === word).length === 3 ? i : -1).filter(i => i >= 0);
  expect(spies.length).toBe(3);
  for (const i of spies) {
    await eliminate(page, i);
    if (i !== spies.at(-1)) await click(page, '进入下一轮');
  }
  await click(page, '揭晓结果');
  await expect(page.getByRole('heading')).toHaveText('平民阵营获胜');
});
async function withBlank(page, count) {
  await page.goto('/');
  for (let i = 4; i < count; i++) await click(page, '增加玩家');
  await click(page, '设置身份');
  await page.getByRole('checkbox', { name: '白板模式' }).check();
  await click(page, '完成');
  await click(page, '开始游戏');
  const cards = await receive(page, count);
  const blank = cards.indexOf('白板');
  expect(blank).toBeGreaterThanOrEqual(0);
  await expect(page.getByRole('heading')).not.toContainText('玩家 ' + (blank+1));
  await eliminate(page, blank);
  return cards;
}

test('唯一白板出局时先猜词，猜中则卧底阵营反胜', async ({ page }) => {
  const cards = await withBlank(page, 4);
  const answer = cards.find(word => word !== '白板');
  expect(cards.filter(word => word === answer)).toHaveLength(3);
  await expect(page.getByText(answer, { exact: true })).toHaveCount(0);
  await page.getByLabel('猜平民词').fill(answer);
  await click(page, '提交猜词');
  await expect(page.getByRole('heading')).toHaveText('卧底阵营获胜');
  await expect(page.getByText('无词', { exact: true })).toHaveCount(1);
});
test('还有卧底时白板猜错继续，不能看见正确答案或再次猜词', async ({ page }) => {
  const cards = await withBlank(page, 6);
  await page.getByLabel('猜平民词').fill('我没有猜到');
  await click(page, '提交猜词');
  await expect(page.getByRole('heading')).toHaveText('没有猜中');
  for (const word of new Set(cards)) {
    if (word !== '白板') await expect(page.locator('main')).not.toContainText(word);
  }
  await expect(page.getByLabel('猜平民词')).toHaveCount(0);
  await click(page, '进入下一轮');
  await expect(page.getByRole('listitem')).toHaveCount(5);
  const spy = cards.findIndex(w => w !== '白板' && cards.indexOf(w) === cards.lastIndexOf(w));
  await eliminate(page, spy);
  await click(page, '揭晓结果');
  await expect(page.getByRole('heading')).toHaveText('平民阵营获胜');
});
