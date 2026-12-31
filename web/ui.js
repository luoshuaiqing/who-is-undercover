export const $ = selector => document.querySelector(selector);
export const escapeText = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');

const icons = {
  bot: 'M12 3V7M5 8Q2 8 2 12V17Q2 21 6 21H18Q22 21 22 17V12Q22 8 19 8ZM8 13V15M16 13V15M10 18H14',
  book: 'M3 4h6q3 0 3 3 0-3 3-3h6v15h-6q-3 0-3 2 0-2-3-2H3zM12 7v14',
  mask: 'M3 7Q8 5 12 8Q16 5 21 7Q23 22 12 16Q1 22 3 7ZM7 11l2 1M17 11l-2 1',
  right: 'M9 6l6 6-6 6',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  next: 'M5 12h14m-6-6 6 6-6 6',
  edit: 'M4 16 16 4q4-3 5 3L9 19l-6 2zM14 6l5 5',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4 2.8q-1 .5-1 2M12 17v.1',
  close: 'M6 6l12 12M18 6 6 18',
  users: 'M16 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM17 4q6 3 0 7M18 15q4 1 4 6',
  bulb: 'M9 17h6v-2a7 7 0 1 0-6 0zM10 21h4',
  hand: 'M6 12V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-12 5l-4-6q-.5-3 2-2l2 2z',
};
export function icon(key) {
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[key]}"/></svg>`;
}

const pets = [
  ['#ffae67', 'M5 20V4L21 14H27L43 4V23'],
  ['#6fdae6', 'M11 17Q5-5 17 2L22 16M26 16L31 2Q43-5 37 17'],
  ['#ff98b4', 'M20 14A9 9 0 1 1 6 8Q16 1 20 14M28 14A9 9 0 1 0 42 8Q32 1 28 14'],
  ['#b99bff', 'M4 29V45L14 41L24 46L34 41L44 45V29'],
  ['#e1de91', 'M2 20Q0 1 14 7L24 15L34 7Q48 1 46 20'],
  ['#83dbac', 'M4 19A9 9 0 1 1 20 16M28 16A9 9 0 1 1 44 19'],
  ['#ff866f', 'M6 23Q-4 6 17 11L24 2L31 11Q52 6 42 23'],
  ['#8aaaff', 'M9 22L2 5L18 13L24 3L30 13L46 5L39 22'],
];
export function face(id) {
  const [color, ears] = pets[id];
  return `<svg class="pet" viewBox="0 0 48 48" aria-hidden="true"><g fill="${color}"><path d="${ears}"/><rect x="4" y="12" width="40" height="32" rx="16"/></g>
    <g fill="#281935"><ellipse cx="16" cy="26" rx="2.4" ry="3.7"/><ellipse cx="32" cy="26" rx="2.4" ry="3.7"/></g>
    <path d="M21 32Q24 36 27 32" fill="none" stroke="#281935" stroke-width="2" stroke-linecap="round"/></svg>`;
}

export function showDialog(title, body) {
  const dialog = $('dialog');
  dialog.innerHTML = `<header><h2>${title}</h2><button class="round" aria-label="关闭">${icon('close')}</button></header>${body}`;
  dialog.querySelector('header button').onclick = () => dialog.close();
  dialog.showModal();
}
export function shuffled(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
