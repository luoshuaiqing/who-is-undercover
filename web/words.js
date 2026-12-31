import { fallback } from './fallback.js';
import { age, key, levels, short, topics, validItem } from './word-rules.js';
import { call, ready, planMessage } from './owner.js';

function read(name, initial) {
  try { return JSON.parse(localStorage.getItem(name)) ?? initial; }
  catch { return initial; }
}

function save(name, value) {
  try { localStorage.setItem(name, JSON.stringify(value)); return true; }
  catch { return false; }
}

const stored = read('undercover.filter', {});
let recent = read('undercover.recent', []);
if (!Array.isArray(recent)) recent = [];

export let filter = {
  topics: topics.filter(t => Array.isArray(stored.topics) && stored.topics.includes(t)),
  level: levels.includes(stored.level) ? stored.level : '普通',
  custom: short(stored.custom, 80) ? stored.custom : '',
};

export function setFilter(selection) {
  filter = selection;
  save('undercover.filter', filter);
}

const cached = read('undercover.generated', []);
let generated = Array.isArray(cached) ? cached.filter(validItem) : [];
const library = fallback.map(([topic, level, a, hintA, b, hintB]) =>
  ({ topic, level, custom: '', cards: [[a, hintA], [b, hintB]] }));

export function available(selection, onlineOnly = false) {
  const used = new Set(recent);
  const bank = onlineOnly ? generated : generated.concat(library);
  return bank.filter(item => {
    if ((item.news && age(item.news.date) > 30) || item.custom !== selection.custom ||
        (selection.topics.length && !selection.topics.includes(item.topic)) ||
        (selection.level !== '随机' && selection.level !== item.level) || used.has(key(item))) return false;
    used.add(key(item));
    return true;
  });
}

export let loading = false;
export let message = '';
let pending;
export let batch;
export function refill(selection) {
  if (!ready()) return;
  const id = JSON.stringify(selection);
  if (loading) {
    if (batch.key === id) return pending;
    return pending.then(() => {
      if (JSON.stringify(filter) === id && !available(selection, true).length) return refill(selection);
    });
  }
  batch = { key: id, hot: selection.topics.includes('最近热点'), started: Date.now(), added: 0 };
  pending = prepare({ ...selection, topics: [...selection.topics] });
  return pending;
}

async function prepare(selection) {
  loading = true;
  message = '';
  window.dispatchEvent(new Event('inventorychange'));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120000);
  try {
    const { ok, result } = await call('words', selection, controller.signal);
    if (!ok) { message = planMessage(result.error); return; }
    const incoming = result.items.filter(validItem);
    const old = new Set(generated.filter(item => item.custom === selection.custom &&
      (!selection.topics.length || selection.topics.includes(item.topic)) &&
      (item.level === selection.level || selection.level === '随机')).map(key));
    const used = new Set(recent);
    const fresh = incoming.filter(item => !used.has(key(item)) && !old.has(key(item)));
    if (!fresh.length) { message = planMessage('empty'); return; }
    generated = fresh.concat(generated).slice(0, 500);
    batch.added = fresh.length;
    message = '已新增 ' + fresh.length + ' 组';
    if (fresh.length < 20) message += '，已过滤重复或未通过校验的词对';
    if (!save('undercover.generated', generated)) message += '。存储不可用，新题仅在当前页面有效';
  } catch {
    message = controller.signal.aborted ? '等待超时，请检查网络后重试' : planMessage('service');
  } finally {
    clearTimeout(timeout);
    loading = false;
    window.dispatchEvent(new Event('inventorychange'));
  }
}

export function draw() {
  const options = available(filter);
  if (!options.length) return;
  const live = options.filter(item => item.comment);
  const fresh = live.filter(item => !item.news || age(item.news.date) <= 7);
  const pool = fresh.length ? fresh : live.length ? live : options;
  const item = pool[Math.floor(Math.random() * pool.length)];
  recent = recent.slice(-99).concat(key(item));
  save('undercover.recent', recent);
  if (live.length === 6 && ready()) refill(filter);
  return item;
}
