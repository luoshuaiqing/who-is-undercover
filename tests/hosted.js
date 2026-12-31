import { test as base, expect } from '@playwright/test';
import { planFixture } from './plan-fixture.js';
import { server } from './service.js';
import { button, click } from './play.js';

export const test = base.extend({
  provider: [{}, { option: true }],
  online: async ({ page, provider }, use) => {
    const fixture = await planFixture();
    let game;
    try {
      const auth = await fixture.authorize();
      expect(auth.accepted.status).toBe(200);
      game = await server({ ...fixture.env, GAME_INCLUDED_ONLY: 'confirmed', ...provider });
      await page.goto(game.url);
      await click(page, '机主登录');
      await page.getByLabel('访问密码').fill(fixture.password);
      await click(page, '登录');
      await expect(button(page, '机主设置')).toBeVisible();
      await use({ ...fixture, url: game.url });
    } finally {
      game?.stop();
      await fixture.cleanup();
    }
  },
});
