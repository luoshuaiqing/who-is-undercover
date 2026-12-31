import { consent, echoFilter, listen, readAloud } from './speech.js';
import { $, escapeText, face, icon, showDialog } from './ui.js';

function captions(table, players) {
  const log = $('#captions');
  log.innerHTML = table.history.slice(-8).map(line => {
    const speaker = players.find(p => p.id === line.speaker);
    return `<div class="caption ${speaker?.persona ? 'synthetic' : ''}">
      ${speaker ? face(speaker.pet) : ''}<div>
      <strong>${speaker ? escapeText(speaker.name) : '现场'}</strong>
      <p>${escapeText(line.text)}</p></div></div>`;
  }).join('');
  log.onscroll = () => log.classList.toggle('more', log.scrollTop > 2);
  log.scrollTop = log.scrollHeight;
  log.onscroll();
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

export function discussion(options) {
  const { table, players, order, screen, vote, repeat } = options;
  if (!table.voice) return consent(screen, choice => {
    table.voice = choice;
    discussion(options);
  });
  const mode = table.voice;
  let index = 0;
  screen(`第 ${table.round} 轮 · ${repeat ? '平票补充说明' : '公开发言'}`, `
    <div id="mic"></div>
    <div class="sequence">${order.map(p => `<span>${face(p.pet)}</span>`).join('')}</div>
    <div id="turn"></div>
    <div role="log" aria-label="公开字幕" id="captions"></div>
    <div id="draft"></div>
    <div id="controls"></div>`);

  const freePrompt = '说说你最怀疑谁，然后去投票';
  const echo = echoFilter();
  const bots = order.filter(p => p.persona);
  let next = 0;
  let lastHuman;

  function correct() {
    const resume = table.hold();
    const line = table.history.includes(lastHuman) ? lastHuman : undefined;
    const humans = players.filter(p => !p.persona && !p.out);
    const option = (label, value, selected) =>
      `<option value="${value}" ${selected ? 'selected' : ''}>${escapeText(label)}</option>`;
    showDialog('纠正发言', `<p>收音已暂停。修改会用于之后的 AI 判断。</p>
      <div class="corrections">
        ${line ? `<label>上一句是谁说的<select id="speaker">
          ${option('现场 · 不署名', 0, !line.speaker)}
          ${humans.map(p => option(p.name, p.id, p.id === line.speaker)).join('')}
        </select></label>
        <label>修正字幕<input id="revision" type="text" autocomplete="off" maxlength="160" value="${escapeText(line.text)}" placeholder="留空删除这句"></label>` : ''}
        <label>接下来谁说<select id="following">
          ${order.map((p,i) => option(p.name, i, i === index)).join('')}
          ${option('自由讨论', order.length, index === order.length)}
        </select></label>
      </div><button id="apply" class="primary">保存并继续</button>`);
    const dialog = $('dialog');
    dialog.addEventListener('close', resume, { once: true });
    $('#apply').onclick = () => {
      if (line) lastHuman = table.correct(line, Number($('#speaker').value), $('#revision').value);
      index = Number($('#following').value);
      dialog.close();
    };
  }

  function session(signal) {
    const mic = $('#mic');
    const draft = $('#draft');
    const controls = $('#controls');
    const turn = $('#turn');
    let silence;
    let reply;
    let pending = '';
    let interruption = false;

    function stopReply() {
      reply?.abort();
      reply = undefined;
    }
    signal.addEventListener('abort', () => {
      clearTimeout(silence);
      stopReply();
      if ($('#mic strong')) $('#mic strong').textContent = '收音已暂停';
    }, { once: true });
    draft.textContent = '';
    function textFallback(message) {
      mode.enabled = false;
      mode.failure = message;
      mic.innerHTML = `<p>${escapeText(message)}，已转文字</p><button class="pill">改玩真人局</button>`;
      $('#mic button').onclick = () => table.toHumans();
      if ($('#turn p') && order[index] && !order[index].persona && !reply) {
        $('#turn p').textContent = '说一句线索，别直接说出秘密词';
      }
    }

    mic.replaceChildren();
    if (mode.enabled) {
      mic.innerHTML = '<strong role="status"></strong><button id="fix" class="pill" aria-label="纠正发言">纠正</button><button id="quiet" class="pill">暂停收音</button>';
      $('#fix').onclick = correct;
      $('#quiet').onclick = () => table.pause('收音和 AI 发言已暂停。');
      listen(mode, signal, {
        status: message => { $('#mic strong').textContent = message; },
        failed: textFallback,
        input,
      });
    } else if (mode.failure) textFallback(mode.failure);
    if (signal.aborted) return;

    function input(text, final) {
      if (echo.matches(text)) return;
      if (reply) {
        stopReply();
        interruption = true;
        turn.innerHTML = '<h1>你先说</h1><p>正在听现场发言</p>';
      }
      clearTimeout(silence);
      draft.textContent = pending + text;
      if (final) {
        pending = (pending + text).slice(0, 160);
        silence = setTimeout(() => submit(pending), 1150);
      } else if (interruption || pending) {
        // Some recognizers can discard an interim result instead of finalizing it.
        silence = setTimeout(() => submit(pending), 3600);
      }
    }

    function submit(text) {
      if (signal.aborted) return;
      clearTimeout(silence);
      stopReply();
      const current = order[index];
      const spokenInTurn = current && !current.persona && !interruption;
      lastHuman = table.record(text, spokenInTurn ? current.id : 0) || lastHuman;
      pending = '';
      interruption = false;
      draft.textContent = '';
      if (spokenInTurn) index++;
      enter();
      if (!current && text && bots.length) {
        const addressed = bots.find(p => text.includes(p.name.split(' · ')[1]));
        const player = addressed || bots[next];
        next = (bots.indexOf(player)+1) % bots.length;
        requestReply(player, 'discuss');
      }
    }

    function enter() {
      const current = order[index];
      const free = !current;
      document.querySelectorAll('.sequence span').forEach((el,i) => {
        el.className = i === index ? 'current' : i < index ? 'done' : '';
      });
      turn.innerHTML = free ? `<h1>自由讨论</h1><p>${freePrompt}</p>` :
        `<h1>轮到 <b>${escapeText(current.name)}</b></h1>
          <p>${current.persona ? '' : mode.enabled ? '说完停顿片刻，自动轮到下一位' : '说一句线索，别直接说出秘密词'}</p>`;
      captions(table, players);
      controls.replaceChildren();
      if (current?.persona) return requestReply(current, 'describe');
      controls.innerHTML = `<form id="line-form">
          <input aria-label="公开发言" maxlength="140" placeholder="${mode.enabled ? '也可打字补充' : free ? '添加公开线索' : '可输入发言，供 AI 推理'}" autocomplete="off">
          <button class="pill" type="submit">${free ? '发言' : '下一位'}</button>
        </form>
        ${free ? `<button id="vote" class="primary">${repeat ? '开始复投' : '去投票'} ${icon('next')}</button>` : ''}`;
      const field = $('#line-form input');
      $('#line-form').onsubmit = event => {
        event.preventDefault();
        const text = field.value.trim() || pending;
        if (text || !free) submit(text);
      };
      if (free) $('#vote').onclick = () => {
        if (pending) table.record(pending);
        vote(repeat);
      };
    }

    function requestReply(player, action) {
      stopReply();
      reply = new AbortController();
      const { signal: active } = reply;
      const detail = action === 'describe' ? player.persona : player.name;
      $('#turn p').textContent = detail + ' · 正在思考…';
      speak(player, action, active, detail).catch(error => {
        if (!active.aborted) table.pause(error.name === 'TypeError' ? '连接中断，请稍后重试。' : error.message);
      });
    }

    async function speak(player, action, active, detail) {
      const { text } = await table.ask(player, action, active);
      active.throwIfAborted();
      table.record(text, player.id);
      captions(table, players);
      if (action === 'describe') index++;
      const status = $('#turn p');
      status.innerHTML = `${escapeText(detail)} · 正在发言 <span class="wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>`;
      let spoken = false;
      if (mode.enabled) {
        const end = echo.mark(text);
        spoken = await readAloud(text, player, active);
        end();
        if (active.aborted) return;
        if (!spoken) status.textContent = '朗读不可用，请看字幕';
      }
      if (!spoken) await new Promise(resolve => setTimeout(resolve, 1150));
      if (active.aborted) return;
      reply = undefined;
      if (action === 'discuss') status.textContent = freePrompt;
      else enter();
    }
    enter();
  }
  table.run(session);
}
