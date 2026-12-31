import { expect } from '@playwright/test';
import { test } from './hosted.js';
import { addBots, button, click, playerCalls, readCard } from './play.js';
import { speechSample } from './speech-sample.js';

const input = (page, text, final = true) => page.evaluate(([line, done]) => window.sample.input(line, done), [text, final]);
const playing = page => page.evaluate(() => window.sample.playing);
const listening = page => page.evaluate(() => window.sample.listening);
const finish = page => page.evaluate(() => window.sample.finish());

async function openTable(page, options = {}) {
  await page.addInitScript(speechSample, options);
  await page.reload();
  await page.evaluate(() => { Math.random = () => 0; });
  await click(page, '减少玩家');
  await addBots(page, 2);
  await click(page, '开始游戏');
  await readCard(page);
  expect(await page.evaluate(() => window.sample.starts)).toHaveLength(0);
  await click(page, '开始发言');
  await expect(button(page, '文字模式')).toBeVisible();
  expect(await listening(page)).toBe(false);
}

test('先征得同意，私密阶段不收音，话说完后两名 AI 自动依次朗读，投票时停麦', async ({ page, online }) => {
  await openTable(page);
  await expect(page.locator('main')).toContainText('不保存录音');
  await expect(page.locator('main')).toContainText('ChatGPT');
  await click(page, '同意并开始收音');
  await expect(page.getByText(/本机识别.*收音中/)).toBeVisible();
  expect(await page.evaluate(() => window.sample.starts)).toEqual([{ lang: 'zh-CN', local: true }]);
  await input(page, '我会', false);
  await page.waitForTimeout(1450);
  expect(await playerCalls(online, 'describe')).toHaveLength(0);
  await input(page, '我会在晚上见到它。');
  await expect.poll(() => playing(page), { timeout: 5000 }).toContain('夜空');
  const [first] = await playerCalls(online, 'describe');
  expect(first.history).toEqual([{ speaker: 1, text: '我会在晚上见到它。', round: 1 }]);
  await expect(page.getByLabel('公开字幕')).toContainText('夜空');
  await expect(page.getByRole('heading')).toContainText('AI 1');
  await expect(page.getByText(/正在发言/)).toBeVisible();
  await finish(page);
  await expect(page.getByRole('heading')).toContainText('AI 2');
  await expect.poll(() => playing(page)).toContain('夜空');
  await finish(page);
  await expect(button(page, '去投票')).toBeVisible();
  const output = await page.evaluate(() => window.sample.speech);
  expect(output.map(s => s.voice)).toEqual(['本机','本机']);
  expect(await page.evaluate(() => window.sample.collisions)).toBe(0);
  await click(page, '去投票');
  expect(await listening(page)).toBe(false);
  await click(page, '玩家 1');
  await click(page, '确认淘汰');
  await click(page, '揭晓结果');
  await expect(page.getByRole('heading')).toContainText('阵营获胜');
  await click(page, '再来一局');
  await expect(button(page, '长按翻牌')).toBeVisible();
  expect(await listening(page)).toBe(false);
  expect(await playing(page)).toBe('');
});

test('没有识别服务或选择文字时保持安静，不向浏览器请求权限', async ({ page, online }) => {
  await openTable(page, { support: false });
  await expect(page.locator('main')).toContainText('不支持');
  await expect(button(page, '同意并开始收音')).toHaveCount(0);
  await click(page, '文字模式');
  await page.getByLabel('公开发言').fill('我在户外见过它。');
  await click(page, '下一位');
  await expect(button(page, '去投票')).toBeVisible({ timeout: 6000 });
  expect(await page.evaluate(() => [window.sample.speech, window.sample.starts])).toEqual([[], []]);
  expect(await playerCalls(online, 'describe')).toHaveLength(2);
});

test('浏览器拒绝麦克风后不重复申请，允许改玩真人局', async ({ page, online }) => {
  await openTable(page, { denied: true, local: false });
  await expect(page.locator('main')).toContainText('语音服务');
  await click(page, '同意并开始收音');
  await expect(page.getByText(/未获.*授权/)).toBeVisible();
  await expect(page.getByLabel('公开发言')).toBeVisible();
  expect(await listening(page)).toBe(false);
  expect(await page.evaluate(() => window.sample.starts)).toEqual([{ local: false, lang: 'zh-CN' }]);
  await click(page, '改玩真人局');
  await expect(button(page, 'AI 玩家')).toContainText('未开启');
  await click(page, '开始游戏');
  await expect(button(page, '传给下一位')).toBeVisible();
  expect(await listening(page)).toBe(false);
  expect(await playerCalls(online, 'describe')).toHaveLength(0);
});

test('自由讨论以真人为先，能主动接话、忽略回声、被打断，暂停后没有录音与旧发言', async ({ page, online }) => {
  await openTable(page);
  await click(page, '同意并开始收音');
  await input(page, '我在家就见过。');
  for (let i=0; i<2; i++) {
    await expect.poll(() => playing(page), { timeout: 5000 }).toContain('夜空');
    await finish(page);
  }
  await expect(button(page,'去投票')).toBeVisible();
  await input(page, '我总觉得这东西跟夜空有关');
  await page.waitForTimeout(1600);
  expect(await playerCalls(online, 'discuss')).toHaveLength(0);

  await input(page, '阿探，你怎么没说到颜色？');
  await expect.poll(() => playing(page), { timeout: 5500 }).toContain('颜色');
  const [reply] = await playerCalls(online, 'discuss');
  expect(reply.self).toBe(2);
  expect(reply.history.at(-1)).toEqual({ round: 1, speaker: 0, text: '阿探，你怎么没说到颜色？' });
  await input(page, '刚才提到的颜色', false);
  await input(page, '刚才提到的颜色倒挺有意思。');
  expect(await playing(page)).toContain('颜色');
  await input(page, '我没有说完', false);
  expect(await playing(page)).toBe('');
  await input(page, '我没有说完，我觉得可乐说得不对');
  await expect.poll(() => playing(page), { timeout: 5500 }).toContain('颜色');
  expect((await playerCalls(online, 'discuss')).map(p => p.self)).toEqual([2,3]);
  await click(page, '暂停收音');
  expect(await listening(page)).toBe(false);
  expect(await playing(page)).toBe('');
  await input(page, '这里是私下说的话');
  await click(page, '继续本轮');
  await expect.poll(() => listening(page)).toBe(true);
  await expect(button(page,'去投票')).toBeVisible();
  await click(page, '去投票');
  await expect(button(page,'平票')).toBeVisible();
  expect(await listening(page)).toBe(false);
  const [vote] = await playerCalls(online, 'vote');
  expect(vote.history.filter(row => row.text.includes('倒挺有意思'))).toHaveLength(2);
  expect(JSON.stringify(vote)).not.toContain('私下说的话');
  expect(await page.evaluate(() => window.sample.collisions)).toBe(0);
});

test('误判时能修正发言者、字幕和轮次，修正期间停麦，后续推理只用修正内容', async ({ page, online }) => {
  await page.addInitScript(speechSample, {});
  await page.reload();
  await page.evaluate(() => { Math.random = () => 0; });
  await addBots(page, 2);
  await click(page,'开始游戏');
  await readCard(page); await click(page,'传给下一位');
  await readCard(page); await click(page,'开始发言');
  await click(page,'同意并开始收音');
  await input(page, '我在海边看见过');
  await expect(page.getByRole('heading')).toContainText('玩家 2');
  await click(page,'纠正发言');
  expect(await listening(page)).toBe(false);
  await page.getByLabel('上一句是谁说的').selectOption({ label: '玩家 2' });
  await page.getByLabel('修正字幕').fill('我在山顶看见过');
  await page.getByLabel('接下来谁说').selectOption({ label: '玩家 1' });
  await click(page,'保存并继续');
  await expect(page.getByRole('heading')).toContainText('玩家 1');
  expect(await listening(page)).toBe(true);
  await input(page, '夏天见得多');
  await expect(page.getByRole('heading')).toContainText('玩家 2');
  await click(page,'下一位');
  await expect.poll(() => playing(page)).toContain('夜空');
  const [request] = await playerCalls(online, 'describe');
  expect(request.history.map(l => [l.speaker,l.text])).toEqual([[2,'我在山顶看见过'],[1,'夏天见得多']]);
});

test('浏览器挂起页面和结束本局时立即停麦停播，旧语音不能在恢复后出现', async ({ page, online }) => {
  await openTable(page);
  await click(page,'同意并开始收音');
  await input(page, '我看见了');
  await expect.poll(() => playing(page), { timeout: 5000 }).toContain('夜空');
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  expect(await listening(page)).toBe(false);
  expect(await playing(page)).toBe('');
  await expect(page.getByRole('heading',{name:'AI 玩家已暂停'})).toBeVisible();
  await click(page,'继续本轮');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.getByRole('heading', { name: /轮到 AI 2/ })).toBeVisible();
  await expect.poll(() => playing(page)).toContain('夜空');
  await click(page,'结束本局');
  expect(await listening(page)).toBe(false);
  expect(await playing(page)).toBe('');
  await click(page,'回到设置');
  await expect(button(page, '开始游戏')).toBeVisible();
  expect(await listening(page)).toBe(false);
  expect((await playerCalls(online, 'describe')).map(r => r.self)).toEqual([2,3]);
});

test('听写服务自然结束可重开，主动暂停后能只用文字玩完，不能再次开启麦克风', async ({ page, online }) => {
  await openTable(page, { local: false });
  await click(page,'同意并开始收音');
  await page.evaluate(() => window.sample.end());
  await expect.poll(() => listening(page)).toBe(true);
  await click(page,'暂停收音');
  expect(await listening(page)).toBe(false);
  await expect(button(page,'改为文字模式')).toBeVisible();
  await click(page,'改为文字模式');
  await page.getByLabel('公开发言').fill('这周见过一次');
  await click(page,'下一位');
  await expect(button(page,'去投票')).toBeVisible({ timeout: 6000 });
  expect(await page.evaluate(()=>window.sample.starts.length)).toBe(2);
  expect(await page.evaluate(()=>window.sample.speech.length)).toBe(0);
  await click(page,'去投票');
  await expect(button(page,'平票')).toBeVisible();
  expect(await listening(page)).toBe(false);
});
const slow = test.extend({ provider: { SLOW_PLAYER: 'yes' } });

slow('网络中断时丢弃迟到的发言，恢复后仍能从本轮继续', async ({ page, online, context }) => {
  await openTable(page);
  await click(page,'同意并开始收音');
  await input(page, '第一位说完了');
  await expect.poll(async () => (await playerCalls(online,'describe')).length, { intervals: [40] }).toBe(1);
  await context.setOffline(true);
  await expect(button(page, '继续本轮')).toBeVisible();
  expect(await listening(page)).toBe(false);
  await page.waitForTimeout(800);
  expect(await page.evaluate(()=>window.sample.speech.length)).toBe(0);
  await context.setOffline(false);
  await click(page, '继续本轮');
  await expect.poll(() => playing(page)).toContain('夜空');
  expect((await playerCalls(online,'describe')).map(r => r.self)).toEqual([2,2]);
  expect(await page.evaluate(()=>window.sample.speech.length)).toBe(1);
});

slow('讨论时在 AI 回答前直接投票，迟到的言论不能计入或阻碍投票', async ({ page, online }) => {
  await openTable(page);
  await click(page,'同意并开始收音');
  await click(page,'下一位');
  for (let i=0; i<2; i++) {
    await expect.poll(() => playing(page)).toContain('夜空');
    await finish(page);
  }
  await input(page, '可乐，刚才你为什么说夜空？');
  await expect.poll(async () => (await playerCalls(online,'discuss')).length, { intervals: [40] }).toBe(1);
  await click(page, '去投票');
  await expect(button(page, '平票')).toBeVisible({ timeout: 5000 });
  expect(await listening(page)).toBe(false);
  expect(await playing(page)).toBe('');
  expect((await playerCalls(online,'vote')).every(vote => vote.history.at(-1).speaker === 0)).toBe(true);
  expect(await page.evaluate(()=>window.sample.speech.length)).toBe(2);
});

slow('临时识别错误时保留已经发出的 AI 请求，避免重复占用套餐', async ({ page, online }) => {
  await openTable(page);
  await click(page,'同意并开始收音');
  await click(page,'下一位');
  await expect.poll(async () => (await playerCalls(online,'describe')).length, { intervals: [40] }).toBe(1);
  await page.evaluate(() => window.sample.error());
  await expect(page.locator('main')).toContainText('已转文字');
  await expect(button(page,'去投票')).toBeVisible({ timeout: 6000 });
  expect((await playerCalls(online,'describe')).map(r=>r.self)).toEqual([2,3]);
  expect(await listening(page)).toBe(false);
});

test('朗读不可用时，用字幕继续；自由讨论的迟到回复不覆盖正在打的字', async ({ page, online }) => {
  await openTable(page,{ silent: true });
  await click(page,'同意并开始收音');
  await input(page,'这里的夜晚很明亮');
  await expect(page.getByText(/朗读不可用/)).toBeVisible({timeout:4500});
  await expect(button(page,'去投票')).toBeVisible({ timeout: 5500 });
  await page.getByLabel('公开发言').fill('我刚才没听清楚');
  await click(page,'发言');
  await expect(page.getByText(/刚才提到的颜色/)).toBeVisible();
  await page.getByLabel('公开发言').fill('我的下一句');
  await expect(page.getByText(/说说你最怀疑谁/)).toBeVisible();
  await expect(page.getByLabel('公开发言')).toHaveValue('我的下一句');
  const [reply] = await playerCalls(online,'discuss');
  expect(reply.history.at(-1).text).toBe('我刚才没听清楚');
  expect(await playing(page)).toBe('');
});

test('声称支持本机识别但缺少强制本机的开关时，不在后台改用云端', async ({ page, online }) => {
  await openTable(page, { noLocalControl: true });
  await expect(page.locator('main')).toContainText('本机识别普通话');
  await click(page,'同意并开始收音');
  await expect(page.locator('main')).toContainText('已转文字');
  expect(await page.evaluate(()=>window.sample.starts)).toHaveLength(0);
  expect(await playerCalls(online,'describe')).toHaveLength(0);
});
