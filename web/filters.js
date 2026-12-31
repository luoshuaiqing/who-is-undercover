import { $, icon, showDialog } from './ui.js';
import { topics, levels, available, filter, setFilter } from './words.js';

export function topicPicker() {
  const label = filter.topics.length === 0 ? '全部' :
    filter.topics.length === 1 ? filter.topics[0] : filter.topics.length + ' 个主题';
  return `<button class="line option" aria-label="设置题库" id="topics">
    <span class="label">${icon('book')}题库</span>
    <span>${label} · ${filter.level}</span>${icon('right')}
  </button>`;
}

export function editTopics(done) {
  const selection = { topics: [...filter.topics], level: filter.level };
  showDialog('设置题库', `
    <h3>主题 <small>可多选</small></h3>
    <div class="chips" id="themes">${['全部', ...topics].map(t => `<button>${t}</button>`).join('')}</div>
    <h3>难度</h3>
    <div class="chips" id="levels">${levels.map(l => `<button>${l}</button>`).join('')}</div>
    <p class="inventory" aria-live="polite"></p>
    <button class="primary" id="save-filter">完成</button>`);

  function refresh() {
    document.querySelectorAll('#themes button').forEach((b, i) =>
      b.setAttribute('aria-pressed', i === 0 ? !selection.topics.length : selection.topics.includes(b.textContent)));
    document.querySelectorAll('#levels button').forEach(b =>
      b.setAttribute('aria-pressed', selection.level === b.textContent));
    $('.inventory').textContent = `还可玩 ${available(selection).length} 组 · 最近 100 局不重复`;
  }
  document.querySelectorAll('#themes button').forEach((button, i) => {
    button.onclick = () => {
      const topic = button.textContent;
      if (!i) selection.topics = [];
      else if (selection.topics.includes(topic)) selection.topics = selection.topics.filter(t => t !== topic);
      else selection.topics.push(topic);
      refresh();
    };
  });
  document.querySelectorAll('#levels button').forEach(button => {
    button.onclick = () => { selection.level = button.textContent; refresh(); };
  });
  refresh();
  $('#save-filter').onclick = () => {
    setFilter(selection);
    $('dialog').close();
    done();
  };
}
