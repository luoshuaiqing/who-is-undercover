import { $, icon, showDialog, face } from './ui.js';
import { ready, planMessage, usageLink } from './owner.js';
import { personas } from './personas.js';

export const bots = [];

export function roster(seats, total) {
  const humans = total - bots.length;
  return seats.slice(0,total).map((seat, index) => {
    const id = index + 1;
    if (index < humans) return { ...seat, id };
    const persona = bots[index - humans];
    const alias = personas.find(p => p.title === persona).name;
    return { id, pet: seat.pet, name: `AI ${id-humans} · ${alias}`, persona };
  });
}

export function playerOption(total) {
  return `<button class="line option" aria-label="AI 玩家" id="bots" hidden>
    <span class="label">${icon('bot')}AI 玩家</span>
    <span>${bots.length ? (total-bots.length)+' 真人 · '+bots.length+' AI' : '未开启'}</span>${icon('right')}
  </button>`;
}

export function showBots() {
  const option = $('#bots');
  if (option) option.hidden = !ready() && !bots.length;
}

export function editBots(seats, total, done) {
  const draft = [...bots];
  showDialog('AI 玩家', `<div class="line">
    <strong>AI 人数</strong>
    <div class="stepper">
      <button class="round" aria-label="减少 AI">${icon('minus')}</button>
      <strong id="bot-total"></strong>
      <button class="round" aria-label="增加 AI">${icon('plus')}</button>
    </div>
    </div>
    <p id="bot-description"></p>
    <div id="bot-types"></div>
    <p class="bot-note">${planMessage()} · ${usageLink}<br>每个 AI 只知道自己的卡片和公开信息。公开发言会发给 ChatGPT。</p>
    <button class="primary" id="save-bots">完成</button>`);
  const [less, more] = document.querySelectorAll('dialog .stepper button');
  const options = $('#bot-types');
  function refresh() {
    $('#bot-total').textContent = draft.length;
    less.disabled = !draft.length;
    more.disabled = !ready() || draft.length >= Math.min(total-1, 3);
    $('#bot-description').textContent = `总共 ${total} 人，${total-draft.length} 位真人。AI 坐在最后，自动领词。`;
    options.innerHTML = draft.map((title, i) => `<label class="person">
      ${face(seats[total-draft.length+i].pet)}
      <span>AI ${i+1}</span>
      <select aria-label="AI ${i+1} 的性格">${personas.map(p =>
        `<option ${p.title === title ? 'selected' : ''}>${p.title}</option>`).join('')}</select>
    </label>`).join('');
    options.querySelectorAll('select').forEach((select, i) => {
      select.onchange = () => { draft[i] = select.value; };
    });
  }
  less.onclick = () => { draft.pop(); refresh(); };
  more.onclick = () => { draft.push(personas.find(p => !draft.includes(p.title)).title); refresh(); };
  refresh();
  $('#save-bots').onclick = () => {
    bots.splice(0, bots.length, ...draft);
    $('dialog').close();
    done();
  };
}
