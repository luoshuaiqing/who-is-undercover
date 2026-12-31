import { allowed, exchange, resource, rotated, storage } from './credentials.js';

export class Unavailable extends Error {
  constructor(code, status = 503) {
    super(code);
    this.status = status;
  }
}

let pause;
function fail(code, status) {
  if (code === 'subscription_sharing_usage_limit_exceeded') {
    // A restart after the owner checks Usage is required. Do not guess a reset time.
    pause = { reason: 'quota', until: Infinity };
  } else if (code === 'subscription_sharing_user_not_eligible') {
    pause = { reason: 'unavailable', until: Infinity };
  } else if (code === 'subscription_sharing_unsupported_capability') {
    throw new Unavailable('search');
  } else if (code === 'subscription_sharing_usage_unavailable' || status === 429) {
    pause = { reason: 'later', until: Date.now() + 60000 };
  } else if (status === 401 || status === 403 || code === 'invalid_grant') {
    pause = { reason: 'connect', until: Infinity };
  }
  const reason = pause?.reason || 'service';
  throw new Unavailable(reason, reason === 'quota' ? 429 : 503);
}

async function check(response) {
  if (response.ok) return;
  const data = await response.json().catch(() => null);
  fail(data?.error?.code, response.status);
}

export async function planStatus() {
  if (pause?.until > Date.now()) return pause.reason;
  pause = undefined;
  if (!process.env.GAME_DATA_DIR) return 'offline';
  if (process.env.GAME_INCLUDED_ONLY !== 'confirmed') return 'unconfirmed';
  try {
    const account = await (await storage()).read();
    return allowed(account) ? 'ready' : 'connect';
  } catch { return 'connect'; }
}

let renewing;
async function renew(store, account) {
  try {
    const tokens = await exchange(account.client, {
      grant_type: 'refresh_token', refresh_token: account.refresh,
    });
    const updated = rotated(tokens, account);
    await store.save(updated);
    return updated;
  } catch (error) {
    if (error.message === 'invalid_grant') {
      await store.save({ client: account.client, subject: account.subject });
      fail('invalid_grant');
    }
    throw error;
  }
}

export async function requirePlan() {
  const status = await planStatus();
  if (status !== 'ready') throw new Unavailable(status, status === 'quota' ? 429 : 503);
}

async function accessToken() {
  await requirePlan();
  const store = await storage();
  let account = await store.read();
  if (!allowed(account)) throw new Unavailable('connect');
  if (account.expires <= Date.now() + 30000) {
    renewing ??= renew(store, account).finally(() => { renewing = undefined; });
    account = await renewing;
  }
  if (!allowed(account)) throw new Unavailable('connect');
  return account.access;
}

async function stream(response) {
  const decoder = new TextDecoder();
  let pending = '';
  let bytes = 0;
  const completed = new Map();
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > 4 * 1024 * 1024) throw new Unavailable('incomplete');
    pending += decoder.decode(chunk, { stream: true });
    const messages = pending.split(/\r?\n\r?\n/);
    pending = messages.pop();
    for (const message of messages) {
      const data = message.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n');
      if (!data || data === '[DONE]') continue;
      const event = JSON.parse(data);
      // Search-enabled streams may deliver all items separately and an empty terminal output.
      if (event.type === 'response.output_item.done' && event.item) {
        completed.set(event.output_index ?? event.item.id ?? completed.size, event.item);
      }
      if (event.type === 'response.completed') {
        const output = event.response.output;
        return output?.length ? output : [...completed.values()];
      }
      if (event.type === 'response.incomplete') throw new Unavailable('incomplete');
      if (['error', 'response.failed'].includes(event.type)) {
        fail(event.response?.error?.code || event.error?.code || event.code);
      }
    }
  }
  throw new Unavailable('incomplete');
}

export async function infer(instructions, input, options, signal) {
  signal.throwIfAborted();
  const token = await accessToken();
  signal.throwIfAborted();
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  const request = { headers, redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(90000)]) };
  const catalog = await fetch(resource + '/models', request);
  await check(catalog);
  const model = (await catalog.json()).models.find(m =>
    m.visibility === 'list' && (!process.env.GAME_MODEL || m.slug === process.env.GAME_MODEL));
  if (!model?.slug) throw new Unavailable('model');

  signal.throwIfAborted();
  if (pause) throw new Unavailable(pause.reason, pause.reason === 'quota' ? 429 : 503);
  const response = await fetch(resource + '/responses', {
    ...request, method: 'POST',
    body: JSON.stringify({
      model: model.slug, instructions, input: [{ role: 'user', content: JSON.stringify(input) }],
      store: false, stream: true, ...options,
      ...(model.supported_reasoning_levels?.some(level => level.effort === 'low')
        ? { reasoning: { effort: 'low' } } : {}),
    }),
  });
  await check(response);
  const output = await stream(response);
  const message = output.findLast(item => item.type === 'message' && item.phase !== 'commentary');
  const text = message?.content?.filter(part => part.type === 'output_text').map(part => part.text).join('');
  if (!text) throw new Unavailable('incomplete');
  try {
    return { data: JSON.parse(text.trim().replace(/^`{3}(json)?\s*|\s*`{3}$/gi, '')), output };
  } catch { throw new Unavailable('incomplete'); }
}
