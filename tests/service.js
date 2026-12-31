import { spawn } from 'node:child_process';
import { once } from 'node:events';

export async function server(options = {}, entrypoint = 'server.js') {
  // Do not inherit real subscription or password settings.
  const proc = spawn(process.execPath, [entrypoint], {
    env: { PORT: '0', ...options },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const url = await Promise.race([
    once(proc.stdout, 'data').then(([line]) => String(line).trim()),
    once(proc, 'exit').then(() => { throw Error('Game service stopped before listening'); }),
  ]);
  return { url, stop() { proc.kill(); } };
}

export async function request(base, path, options = {}) {
  const { method = 'GET', data, cookie = '', origin = base, headers } = options;
  return fetch(base + path, {
    method, headers: { cookie, origin, 'Content-Type': 'application/json', ...headers },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
}

export async function login(base, password) {
  const response = await request(base, '/api/login', { method: 'POST', data: { password } });
  if (response.status !== 200) throw Error('Fixture login failed: ' + response.status);
  return response.headers.get('set-cookie').split(';')[0];
}
