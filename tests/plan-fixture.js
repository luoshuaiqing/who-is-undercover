import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { server } from './service.js';

export async function planFixture() {
  const dir = await mkdtemp(join(tmpdir(), 'undercover-test-'));
  const password = randomUUID();
  const env = {
    GAME_DATA_DIR: dir, GAME_PASSWORD: password,
    NODE_OPTIONS: '--import=./tests/provider.js',
  };
  return {
    env, password,
    advanceMinute: () => writeFile(join(dir, 'after-minute'), ''),
    async requests() {
      try {
        const log = await readFile(join(dir, 'requests.jsonl'), 'utf8');
        return log.trim().split('\n').map(line => JSON.parse(line));
      } catch (error) {
        if (error.code === 'ENOENT') return [];
        throw error;
      }
    },
    async cleanup() { await rm(dir, { recursive: true, force: true }); },
    async authorize(options = {}) {
      const { url, stop } = await server({ ...env, ...options }, 'account.js');
      try {
        const landing = await fetch(url);
        const html = await landing.text();
        const link = new URL(html.match(/href="(https:\/\/auth\.openai\.com\/api\/accounts\/authorize\?[^"]+)"/)?.[1].replaceAll('&amp;', '&'));
        const params = link.searchParams;
        const callback = new URL(params.get('redirect_uri'));
        callback.searchParams.set('code', params.get('nonce'));
        callback.searchParams.set('state', params.get('state'));
        callback.searchParams.set('client_id', 'issued-client');
        const invalid = new URL(callback);
        invalid.searchParams.set('state', 'incorrect');
        const rejected = await fetch(invalid);
        const accepted = await fetch(callback);
        return { params, rejected, accepted, message: await accepted.text() };
      } finally { stop(); }
    },
  };
}
