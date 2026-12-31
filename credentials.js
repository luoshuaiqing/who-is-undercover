import { readFile, writeFile, rename, mkdir, stat, realpath } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

export const issuer = 'https://auth.openai.com';
export const resource = 'https://api.openai.com/v1';
const direct = 'chatgpt.tokens.use.direct';
export const scope = 'openid profile email offline_access resource.invoke ' + direct;

export async function storage() {
  const dir = process.env.GAME_DATA_DIR;
  if (!dir || !isAbsolute(dir)) throw Error('请将 GAME_DATA_DIR 指向项目外的绝对路径。');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const folder = await realpath(dir);
  const root = fileURLToPath(new URL('.', import.meta.url));
  if ((folder + '/').startsWith(root) || ((await stat(folder)).mode & 0o077)) {
    throw Error('请使用仓库外、仅机主可访问的目录（权限 700）。');
  }
  async function load(name) {
    const path = join(folder, name);
    try {
      if ((await stat(path)).mode & 0o077) throw Error('凭证文件权限应为 600。');
      return JSON.parse(await readFile(path, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }
  async function save(name, value) {
    const next = join(folder, randomUUID() + '.tmp');
    await writeFile(next, JSON.stringify(value), { flag: 'wx', mode: 0o600 });
    await rename(next, join(folder, name));
  }
  let host = await load('host.json');
  if (!host) {
    host = 'urn:uuid:' + randomUUID();
    await save('host.json', host);
  }
  return { host, read: () => load('account.json'), save: value => save('account.json', value) };
}

export async function exchange(client, params) {
  const response = await fetch(issuer + '/api/accounts/oauth/token', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
    body: new URLSearchParams({ ...params, client_id: client, resource }),
  });
  const data = await response.json();
  if (!response.ok) {
    const invalid = ['invalid_grant', 'invalid_refresh_token', 'token_expired',
      'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused'];
    throw Error(invalid.includes(data.error) ? 'invalid_grant' : 'exchange_failed');
  }
  if (!data.access_token || !data.refresh_token || !Number.isFinite(data.expires_in)
      || data.expires_in <= 0 || data.token_type?.toLowerCase() !== 'bearer') throw Error('exchange_failed');
  return data;
}

export function rotated(data, account) {
  return {
    ...account,
    id: data.id_token ?? account.id,
    access: data.access_token,
    refresh: data.refresh_token,
    scopes: data.scope?.split(' ') ?? account.scopes ?? [],
    expires: Date.now() + data.expires_in * 1000,
  };
}

export function allowed(account) {
  return Boolean(account?.access && account.refresh && account.client && account.subject
    && account.scopes?.includes(direct) && account.scopes.includes('resource.invoke'));
}
