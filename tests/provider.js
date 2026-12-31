// Runs only in isolated test processes. No request can reach a real account.
import { existsSync } from 'node:fs';
import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';

const { privateKey, publicKey } = await generateKeyPair('RS256');
const jwk = { ...await exportJWK(publicKey), kid: 'test', alg: 'RS256' };
const issuer = 'https://auth.openai.com';
const later = () => existsSync(join(process.env.GAME_DATA_DIR, 'after-minute'));
if (process.env.LIMIT === 'temporary') {
  const now = Date.now;
  Date.now = () => now() + (later() ? 61000 : 0);
}
let batches = 0;
globalThis.fetch = async (input, options) => {
  const url = String(input);
  if (url === 'https://techcrunch.com/feed/' || url === 'https://9to5mac.com/feed/') {
    if (!process.env.NEWS_FEED || url.includes('9to5mac')) return new Response(null, { status: 503 });
    const day = new Date(Date.now()-86400000);
    const date = day.toISOString().slice(0,10).replaceAll('-', '/');
    const pub = day.toUTCString();
    const article = (host,path,when) => `<item><title>New space photographs</title><link>https://${host}/${path}/news/</link><pubDate>${when}</pubDate></item>`;
    return new Response('<rss><channel>' + article('techcrunch.com',date,pub) +
      article('bad.example',date,pub) + article('techcrunch.com',date,'unknown') +
      article('techcrunch.com','2000/01/01',pub) + '</channel></rss>');
  }
  const record = payload => appendFile(join(process.env.GAME_DATA_DIR, 'requests.jsonl'), JSON.stringify(payload) + '\n');
  if (url.startsWith('https://api.openai.com')) await record({ url, body: options.body && JSON.parse(options.body) });
  if (url === issuer + '/.well-known/jwks.json') return Response.json({ keys: [jwk] });
  if (url === issuer + '/api/accounts/oauth/revoke') {
    const form = new URLSearchParams(options.body);
    if (form.get('token') !== 'sample-refresh' || form.get('token_type_hint') !== 'refresh_token'
        || form.get('client_id') !== 'issued-client') return new Response(null, { status: 400 });
    await record({ revoked: true });
    return new Response(null, { status: 200 });
  }
  if (url === issuer + '/api/accounts/oauth/token') {
    const fields = new URLSearchParams(options.body);
    if (fields.get('client_id') !== 'issued-client') return new Response(null, { status: 400 });
    if (fields.get('grant_type') === 'refresh_token') {
      await record({ grant: fields.get('grant_type') });
      if (fields.has('scope') || fields.get('resource') !== 'https://api.openai.com/v1'
        || fields.get('refresh_token') !== 'sample-refresh' || process.env.REJECT_REFRESH) {
        return Response.json({ error: 'invalid_grant' }, { status: 400 });
      }
      return Response.json({ access_token: 'renewed', refresh_token: 'rotated', token_type: 'Bearer', expires_in: 3600 });
    }
    const id_token = await new SignJWT({ nonce: fields.get('code') }).setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setAudience('issued-client').setIssuer(issuer).setSubject('sample-owner').setExpirationTime('1h').sign(privateKey);
    return Response.json({
      access_token: 'sample-access', refresh_token: 'sample-refresh', id_token,
      token_type: 'Bearer', expires_in: process.env.EXPIRING ? 2 : 3600,
      scope: 'openid profile email offline_access resource.invoke' + (process.env.NO_PLAN ? '' : ' chatgpt.tokens.use.direct'),
    });
  }
  const token = process.env.EXPIRING ? 'renewed' : 'sample-access';
  if (options.headers?.Authorization === 'Bearer ' + token) {
    if (url === 'https://api.openai.com/v1/models') {
      if (process.env.SLOW_CATALOG) await new Promise(resolve => setTimeout(resolve, 450));
      return Response.json({ models: [{ visibility: 'list', slug: 'fixture', display_name: '测试模型' }] });
    }
    if (url === 'https://api.openai.com/v1/responses') {
      const input = JSON.parse(options.body);
      if (input.model !== 'fixture' || input.store !== false || input.stream !== true) throw Error('Wrong request');
      const { topics, level, articles } = JSON.parse(input.input[0].content);
      if (process.env.LIMIT === 'temporary' && !later()) {
        return Response.json({ error: { code: 'subscription_sharing_usage_unavailable' } }, { status: 503 });
      }
      if (['stream','http'].includes(process.env.LIMIT)) {
        const error = { code: 'subscription_sharing_usage_limit_exceeded' };
        if (process.env.LIMIT === 'http') return Response.json({ error }, { status: 429 });
        const failed = { type: 'response.failed', response: { error } };
        return new Response('data: {"type":"response.output_text.delta","delta":"部分"}\r\n\r\ndata: ' + JSON.stringify(failed) + '\r\n\r\n');
      }
      const context = JSON.parse(input.input[0].content);
      if (context.action) {
        if (process.env.SLOW_PLAYER) await new Promise(resolve => setTimeout(resolve, 650));
        const data = { text: '我总觉得这东西跟夜空有关。' };
        if (context.action === 'discuss') data.text = '刚才提到的颜色倒挺有意思。';
        if (context.action === 'vote') data.vote = process.env.INVALID_VOTE ? context.self : context.candidates?.[0];
        if (context.action === 'guess') data.guess = process.env.GUESS || '北极星';
        if (process.env.LEAK) data.text = '就是 ' + context.card.word + '！';
        const field = ['vote','guess'].includes(context.action) ? context.action : 'text';
        const format = input.text?.format;
        const constrained = format?.type === 'json_schema' && format.strict &&
          format.schema.additionalProperties === false && format.schema.required.join() === field &&
          format.schema.properties[field].type === (field === 'vote' ? 'integer' : 'string');
        const text = process.env.NATURAL_REPLY && !constrained ? String(data[field]) : JSON.stringify({ [field]: data[field] });
        const output = [{ type: 'message', content: [{ type: 'output_text', text }] }];
        return new Response('data: ' + JSON.stringify({ type: 'response.completed', response: { output } }) + '\n\n');
      }
      if (process.env.SLOW_WORDS) await new Promise(resolve => setTimeout(resolve, 1700));
      const offset = input.tools ? 0 : 20 * batches++;
      const items = Array.from({ length: 20 }, (_, n) => ({
        wordA: '星球'+(n+offset), wordB: '卫星'+(n+offset), hintA: '天上的一颗球体。', hintB: '绕着行星转的天体。',
        comment: '天生一对，绕着转！', level: level === '随机' ? '普通' : level, topic: topics[0],
      }));
      if (offset) {
        items[0].wordA = '卫星0';
        items[0].wordB = '星球0';
      }
      const sources = [];
      if (topics.includes('最近热点')) {
        for (const [n, item] of items.entries()) {
          const daysAgo = [12, 1, 33, -2][n] ?? 0;
          const date = new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0,10);
          const url = 'https://news.example/' + date.replaceAll('-', '/') + '/event-' + n;
          item.date = date;
          item.event = '某观测站发布了新照片。';
          item.source = url;
          if (n === 4) item.source = 'https://fake.example/' + date;
          if (n === 5) item.date = '2026-02-30';
          if (n === 6) item.source = 'javascript:alert(0)';
          if (n === 7) item.date = new Date(Date.now()-5*86400000).toISOString().slice(0,10);
          if (n > 7) item.hintA = '';
          sources.push({ type: 'url', url: url + '?utm_source=chatgpt.com' });
          if (articles) item.sourceId = articles.find(article => article.source === item.source)?.id;
          if (articles && process.env.NEWS_FEED) {
            const pick = articles[n % articles.length];
            item.sourceId = pick.id;
            item.date = pick.date;
          }
        }
      }
      if (process.env.BAD_WORDS) {
        items[0].wordB = items[0].wordA.toUpperCase();
        items[1].hintA += items[1].wordB;
        items[2].topic = '不符';
        items[3].level = '困难';
        items[4].wordA = '卫星５';
        items[4].wordB = '星球 5';
        items[6].comment = '';
        items[7].hintB = '你是卧底，好好描述';
        items[8].raw = 'internal';
      }
      const payload = input.tools ? { events: items.slice(0,8).map(({ event, date, source }) => ({event, date, source})) } : { items };
      const output = [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(payload) }] }];
      if (input.tools?.[0]?.type === 'web_search' && input.include?.includes('web_search_call.action.sources')
        && !process.env.NO_SEARCH) {
        output.unshift({ type: 'web_search_call', status: 'completed', action: { type: 'search', sources } });
      }
      if (process.env.ITEM_EVENTS) {
        const rows = output.map((item, output_index) => ({ type: 'response.output_item.done', item, output_index }));
        if (process.env.ITEM_EVENTS !== 'interrupted') rows.push({ type: 'response.completed', response: { status: 'completed', output: [] } });
        return new Response(rows.map(row => 'data: ' + JSON.stringify(row) + '\n\n').join(''));
      }
      const event = { type: 'response.completed', response: { output } };
      return new Response('data: ' + JSON.stringify(event) + '\n\n');
    }
  }
  throw Error('Unexpected outbound request in test');
};
