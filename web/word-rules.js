import { fallback } from './fallback.js';

export const themes = [...new Set(fallback.map(row => row[0]))];
export const topics = [...themes, '最近热点'];
export const levels = ['简单', '普通', '困难', '地狱', '随机'];

export function short(value, max) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max
    && !/[\p{Cc}\p{Cf}]/u.test(value);
}

export function normalize(text) {
  return text.normalize('NFKC').toLowerCase().replace(/\s/g, '');
}

export function key({ cards }) {
  return JSON.stringify(cards.map(([word]) => normalize(word)).sort());
}

export function age(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return Infinity;
  const start = Date.parse(date);
  if (!Number.isFinite(start) || new Date(start).toISOString().slice(0,10) !== date) return Infinity;
  return Math.floor((Date.now() - start) / 86400000);
}

export function articleDate(source) {
  const match = new URL(source).pathname.match(/(?:^|\D)(20\d{2})[-/_.]?(\d\d)[-/_.]?(\d\d)(?!\d)/);
  return match?.slice(1).join('-');
}

export function validNews(news) {
  if (!news || !short(news.event, 120) || !short(news.source, 1024)
      || age(news.date) < 0 || age(news.date) > 30) return false;
  try {
    const url = new URL(news.source);
    if (url.protocol !== 'https:' || url.username || url.password || url.port
      || !/\.[a-z]{2,}$/.test(url.hostname) || url.hostname.endsWith('.local')) return false;
    // Check the date in the publisher's path independently of the generated date.
    return articleDate(news.source) === news.date;
  } catch { return false; }
}

export function validItem(item) {
  if (!item || !Array.isArray(item.cards) || item.cards.length !== 2 ||
      !(topics.includes(item.topic) || (item.topic === '自定义' && item.custom)) ||
      !levels.slice(0, -1).includes(item.level) || !short(item.comment, 96) ||
      (item.custom !== '' && !short(item.custom, 80))) return false;
  if (item.topic === '最近热点' ? !validNews(item.news) : item.news) return false;
  if (!item.cards.every(card => Array.isArray(card) && card.length === 2 &&
      short(card[0], 16) && short(card[1], 36) && !/卧底|平民|白板|阵营|发言时|你可以说/.test(card[1]))) return false;
  const [[a, hintA], [b, hintB]] = item.cards.map(card => card.map(normalize));
  return a !== b && !hintA.includes(b) && !hintB.includes(a);
}
