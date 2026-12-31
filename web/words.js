import { fallback } from './fallback.js';

export const topics = [...new Set(fallback.map(item => item[0]))];
export const levels = ['简单', '普通', '困难', '地狱', '随机'];

function read(key, initial) {
  try { return JSON.parse(localStorage.getItem(key)) ?? initial; }
  catch { return initial; }
}

function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* This session can still play from memory. */ }
}

const stored = read('undercover.filter', {});
let recent = read('undercover.recent', []);
if (!Array.isArray(recent)) recent = [];

export let filter = {
  topics: topics.filter(t => Array.isArray(stored.topics) && stored.topics.includes(t)),
  level: levels.includes(stored.level) ? stored.level : '普通',
};

export function setFilter(selection) {
  filter = selection;
  save('undercover.filter', filter);
}

function key({ cards }) {
  return JSON.stringify(cards.map(([word]) => word.normalize('NFKC').toLowerCase().replace(/\s/g, '')).sort());
}

const library = fallback.map(([topic, level, a, hintA, b, hintB]) =>
  ({ topic, level, cards: [[a, hintA], [b, hintB]] }));

export function available(selection) {
  const used = new Set(recent);
  return library.filter(item =>
    (!selection.topics.length || selection.topics.includes(item.topic)) &&
    (selection.level === '随机' || selection.level === item.level) &&
    !used.has(key(item)));
}

export function draw() {
  const options = available(filter);
  if (!options.length) return;
  const item = options[Math.floor(Math.random() * options.length)];
  recent = recent.slice(-99).concat(key(item));
  save('undercover.recent', recent);
  return item;
}
