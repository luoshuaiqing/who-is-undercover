import { $, escapeText, icon, showDialog } from './ui.js';
import { topics, levels, themes } from './word-rules.js';
import { feedback } from './refresh.js';
import { available, filter, setFilter, loading, refill } from './words.js';
import { planMessage, ready, showOnline, usageLink } from './owner.js';

export function topicPicker() {
  const label = filter.custom ? '自定义' : filter.topics.length === 0 ? '全部' :
    filter.topics.length === 1 ? filter.topics[0] : filter.topics.length + ' 个主题';
  return `<button class="line option" aria-label="设置题库" id="topics">
    <span class="label">${icon('book')}题库</span>
    <span>${label} · ${filter.level}</span>${icon('right')}
  </button>`;
}

export function editTopics(done) {
  const selection = { ...filter, topics: [...filter.topics] };
  const online = showOnline() || selection.custom || selection.topics.includes('最近热点');
  const choices = online ? topics : themes;
  showDialog('设置题库', `
    <h3>主题 <small>可多选</small></h3>
    <div class="chips" id="themes">${['全部', ...choices].map(t => `<button>${t}</button>`).join('')}</div>
    ${online ? `<input id="custom" aria-label="自定义主题" autocomplete="off" maxlength="80"
      placeholder="自定义主题，如最近的 AI 新品" value="${escapeText(selection.custom)}">` : ''}
    <h3>难度</h3>
    <div class="chips" id="levels">${levels.map(l => `<button>${l}</button>`).join('')}</div>
    <p class="inventory" aria-live="polite"></p>
    ${online ? `<div class="online">
      <div><strong id="plan-status"></strong> ${usageLink}</div>
      <button class="pill" id="refresh">刷新 20 组</button></div>
      <p class="feedback" role="status"></p>` : ''}
    <button class="primary" id="save-filter">完成</button>`);
  let manuallyPrepared;
  const update = $('#refresh');
  const field = $('#custom');
  const response = $('.feedback');
  if (field) field.oninput = () => {
    selection.custom = field.value.trim();
    refresh();
  };
  if (update) {
    update.onclick = () => {
      manuallyPrepared = JSON.stringify(selection);
      refill(selection);
      // On a short phone the status would otherwise be just below the dialog.
      const dialog = $('dialog');
      dialog.scrollTop = dialog.scrollHeight;
    };
    const onChange = () => { if (update.isConnected) refresh(); };
    const events = new AbortController();
    for (const type of ['inventorychange', 'sessionchange', 'offline', 'online']) {
      window.addEventListener(type, onChange, { signal: events.signal });
    }
    $('dialog').addEventListener('close', () => events.abort(), { once: true });
  }

  function refresh() {
    if (update) {
      $('#plan-status').textContent = navigator.onLine ? planMessage() : '离线使用已存题目';
      update.disabled = !ready() || loading;
      update.textContent = loading ? '刷新中' : '刷新 20 组';
      update.setAttribute('aria-busy', String(loading));
      response.innerHTML = feedback(selection) || (ready() ? '保存新条件后向 ChatGPT 备题，剩 5 组时自动补题。' : '');
    }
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
    const changed = JSON.stringify(selection) !== JSON.stringify(filter);
    setFilter(selection);
    if (changed && ready() && !available(selection, true).length && manuallyPrepared !== JSON.stringify(selection)) {
      refill(selection);
    }
    $('dialog').close();
    done();
  };
}
