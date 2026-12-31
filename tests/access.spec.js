import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { server } from './service.js';
import { click, button } from './play.js';

test('机主输入访问密码后刷新保持会话，撤销后仍能进入真人局', async ({ page }) => {
  const password = randomUUID();
  const { url, stop } = await server({ GAME_PASSWORD: password });
  try {
    await page.goto(url);
    await expect(button(page, '机主登录')).toBeVisible();
    await click(page, '机主登录');
    await page.getByLabel('访问密码').fill('不正确的密码');
    await click(page, '登录');
    await expect(page.getByRole('alert')).toContainText('密码不正确');
    await page.getByLabel('访问密码').fill(password);
    await click(page, '登录');
    await expect(button(page, '机主设置')).toBeVisible();
    await page.reload();
    await click(page, '机主设置');
    await click(page, '撤销所有设备');
    await click(page, '确认撤销');
    await expect(button(page, '机主登录')).toBeVisible();
    await click(page, '开始游戏');
    await expect(button(page, '长按翻牌')).toBeVisible();
  } finally {
    stop();
  }
});
