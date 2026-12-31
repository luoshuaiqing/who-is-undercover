import { $, escapeText, face, icon } from './ui.js';

function captions(table, players) {
  const log = $('#captions');
  log.innerHTML = table.history.slice(-8).map(line => {
    const speaker = players.find(p => p.id === line.speaker);
    return `<div class="caption ${speaker?.persona ? 'synthetic' : ''}">
      ${speaker ? face(speaker.pet) : ''}<div>
      <strong>${speaker ? escapeText(speaker.name) : '现场'}</strong>
      <p>${escapeText(line.text)}</p></div></div>`;
  }).join('');
  log.scrollTop = log.scrollHeight;
}

export function discussion({ table, players, order, screen, vote, repeat }) {
  let index = 0;
  screen(`第 ${table.round} 轮 · ${repeat ? '平票补充说明' : '轮流描述'}`, `
    <div class="sequence">${order.map(p => `<span>${face(p.pet)}</span>`).join('')}</div>
    <div id="turn"></div><div role="log" aria-label="公开字幕" id="captions"></div>
    <div id="controls"></div>`);

  function enter(signal) {
    const current = order[index];
    const free = !current;
    const controls = $('#controls');
    document.querySelectorAll('.sequence span').forEach((el,i) => {
      el.className = i === index ? 'current' : i < index ? 'done' : '';
    });
    $('#turn').innerHTML = free ? '<h1>自由讨论</h1><p>说说你最怀疑谁，然后去投票</p>' :
      `<h1>轮到 <b>${escapeText(current.name)}</b></h1>
        <p>${current.persona ? current.persona + ' · 正在思考…' : '说一句线索，别直接说出秘密词'}</p>`;
    captions(table, players);
    controls.replaceChildren();
    if (current?.persona) return speak(current, signal);

    controls.innerHTML = `<form id="line-form">
        <input aria-label="公开发言" maxlength="140" placeholder="${free ? '添加公开线索' : '可输入发言，供 AI 推理'}" autocomplete="off">
        <button class="pill" type="submit">${free ? '发言' : '下一位'}</button>
      </form>
      ${free ? `<button id="vote" class="primary">${repeat ? '开始复投' : '去投票'} ${icon('next')}</button>` : ''}`;
    const field = $('#line-form input');
    $('#line-form').onsubmit = event => {
      event.preventDefault();
      const text = field.value.trim();
      if (free && !text) return;
      table.record(text, current?.id);
      if (!free) index++;
      table.run(enter);
    };
    if (free) $('#vote').onclick = () => vote(repeat);
  }

  async function speak(player, signal) {
    const { text } = await table.ask(player, 'describe', signal);
    signal.throwIfAborted();
    table.record(text, player.id);
    captions(table, players);
    $('#turn p').textContent = player.persona + ' · 正在发言';
    index++;
    await new Promise(resolve => setTimeout(resolve, 1150));
    if (!signal.aborted) table.run(enter);
  }
  table.run(enter);
}

export function castVotes({ table, voters, candidates, screen, show }) {
  const ballots = [];
  screen(`第 ${table.round} 轮 · 独立投票`, '<h1>AI 正在投票</h1><p id="voting">全部投完后一起公开</p>');
  table.run(async signal => {
    for (const player of voters.slice(ballots.length)) {
      $('#voting').textContent = `${player.name} 正在独立判断 · ${ballots.length+1} / ${voters.length}`;
      const { vote } = await table.ask(player, 'vote', signal, candidates);
      signal.throwIfAborted();
      const target = candidates.find(p => p.id === vote);
      ballots.push(`${player.name} 投给 ${target.name}`);
    }
    for (const text of ballots) table.record(text);
    show(ballots);
  });
}
