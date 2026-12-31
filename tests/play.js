import { expect } from '@playwright/test';

export const button = (page, name) => page.getByRole('button', { name, exact: true });
export const click = (page, name) => button(page, name).click();

export async function press(page, name) {
  const box = await button(page, name).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
}

export async function readCard(page) {
  await press(page, '长按翻牌');
  const word = page.getByLabel('本人的卡片');
  await expect(word).toBeVisible();
  const text = await word.innerText();
  await page.mouse.up();
  await expect(word).toHaveCount(0);
  return text;
}
export async function receive(page, count) {
  const cards = [];
  for (let i=0; i<count; i++) {
    cards.push(await readCard(page));
    await click(page, i+1 === count ? '开始发言' : '传给下一位');
  }
  if (await button(page, '文字模式').isVisible()) await click(page, '文字模式');
  return cards;
}

export async function eliminate(page, index) {
  await click(page, '去投票');
  await click(page, '玩家 ' + (index + 1));
  await click(page, '确认淘汰');
}

export async function addBots(page, count) {
  await click(page, 'AI 玩家');
  for (let i=0; i<count; i++) await click(page, '增加 AI');
  await click(page, '完成');
}

export async function playerCalls(online, action) {
  const calls = (await online.requests()).filter(r => r.body)
    .map(r => JSON.parse(r.body.input[0].content));
  return calls.filter(call => call.action === action);
}
