import { normalize, short } from './word-rules.js';
import { AITable } from './ai.js';
import { discussion, castVotes } from './discussion.js';
import { bots, editBots, playerOption, roster, showBots } from './bots.js';
import { topicPicker, editTopics } from './filters.js';
import { refreshSession, updateButton, ready, signedIn, usageLink } from './owner.js';
import { feedback } from './refresh.js';
import { available, draw, filter, loading, message, refill } from './words.js';
import { holdToReveal } from './privacy.js';
import { $, escapeText, face, icon, showDialog, shuffled } from './ui.js';

const main = $('main');
const pets = shuffled([0, 1, 2, 3, 4, 5, 6, 7]);
const seats = pets.map((pet, i) => ({ pet, name: '玩家 ' + (i + 1) }));
let count = 4;
let spyCount = 1;
let whiteboard = false;

function editRoles() {
  let total = spyCount;
  showDialog('设置身份', `
    <div class="line">
      <strong>卧底阵营</strong>
      <div class="stepper">
        <button class="round" aria-label="减少卧底">${icon('minus')}</button>
        <strong id="total"></strong>
        <button class="round" aria-label="增加卧底">${icon('plus')}</button>
      </div>
    </div>
    <p>共 ${count} 人，最多可设 ${Math.floor((count-1)/2)} 名卧底。<br>更改玩家人数时，自动恢复推荐人数。</p>
    <label class="line"><strong>白板模式</strong><input type="checkbox" id="blank" ${whiteboard ? 'checked' : ''}></label>
    <p>一名卧底改为白板，没有秘密词。第一轮不会先发言，出局时猜中平民词就能翻盘。</p>
    <button class="primary" id="save-roles">完成</button>`);
  const [less, more] = document.querySelectorAll('dialog .stepper button');
  function refresh() {
    $('#total').textContent = total;
    less.disabled = total === 1;
    more.disabled = (total + 1) * 2 >= count;
  }
  less.onclick = () => { total--; refresh(); };
  more.onclick = () => { total++; refresh(); };
  refresh();
  $('#save-roles').onclick = () => {
    spyCount = total;
    whiteboard = $('#blank').checked;
    $('dialog').close();
    setup();
  };
}

function editNames() {
  const fields = seats.slice(0, count - bots.length).map(({ name, pet }, i) =>
    `<label class="person">${face(pet)}<input autocomplete="off" maxlength="10" aria-label="玩家 ${i + 1} 的昵称" value="${escapeText(name)}" placeholder="玩家 ${i + 1}"></label>`);
  showDialog('编辑玩家', `<form>${fields.join('')}<button class="primary">完成</button></form>`);
  $('form').oninput = () => {
    for (const field of document.querySelectorAll('form input')) field.setCustomValidity('');
  };
  $('form').onsubmit = event => {
    event.preventDefault();
    const names = new Set();
    for (const [i, field] of [...document.querySelectorAll('form input')].entries()) {
      const name = field.value.trim() || '玩家 ' + (i + 1);
      if (names.has(name) || /^AI [1-3] ·/i.test(name) || !short(name.replaceAll('\u200d',''), 10)) {
        field.setCustomValidity('请换一个不同的昵称');
        field.reportValidity();
        return;
      }
      names.add(name);
    }
    [...names].forEach((name, i) => seats[i].name = name);
    $('dialog').close();
    setup();
  };
}

function setup() {
  // An AI seat can become human again after its old name has been taken.
  const taken = new Set();
  for (const [i, seat] of seats.slice(0, count - bots.length).entries()) {
    let number = i + 1;
    while (taken.has(seat.name)) seat.name = '玩家 ' + number++;
    taken.add(seat.name);
  }
  main.className = 'home';
  main.innerHTML = `
    <header>
      <div id="account"></div>
      <span class="availability">离线可玩</span>
      <button id="help" class="pill">${icon('help')} 玩法</button>
    </header>
    <div class="lobby">
      <div class="hero">
        <div class="art"><img src="/cat.svg" alt=""></div>
        <h1>谁是<span>卧底</span></h1>
        <p>一台手机，找出藏在朋友里的卧底</p>
      </div>
      <div class="setup">
        <div class="panel">
          <div class="line">
            <div class="label">${icon('users')}玩家人数</div>
            <div class="stepper">
              <button class="round" aria-label="减少玩家" ${count === 3 ? 'disabled' : ''}>${icon('minus')}</button>
              <strong>${count}</strong>
              <button class="round" aria-label="增加玩家" ${count === 8 ? 'disabled' : ''}>${icon('plus')}</button>
            </div>
          </div>
          <button id="players" aria-label="编辑玩家">
            <span class="lineup">${roster(seats, count).map(p => p.persona ? `<span class="bot-pet">${face(p.pet)}</span>` : face(p.pet)).join('')}</span>
            <span>${icon('edit')} 改昵称</span>
          </button>
          <button class="line option" aria-label="设置身份" id="roles">
            <span class="label">${icon('mask')}${whiteboard ? '白板模式' : spyCount === 1 ? '经典模式' : '多人卧底'}</span>
            <span>${whiteboard ? (spyCount > 1 ? (spyCount-1) + ' 卧底 · ' : '') + '1 白板 · ' + (count-spyCount) + ' 平民' : spyCount + ' 名卧底 · ' + (count-spyCount) + ' 名平民'}</span>${icon('right')}
          </button>
          ${topicPicker()}
          ${playerOption(count)}
        </div>
        <button class="primary" id="start">开始游戏 ${icon('next')}</button>
        <p id="plan-info" role="status"></p>
      </div>
    </div>`;
  updateButton();
  showStock();
  showBots();
  $('#bots').onclick = () => editBots(seats, count, setup);
  $('#help').onclick = () => showDialog('怎么玩？', `
    <h3>01　传手机看词</h3><p>按座位依次看自己的词。大多数人拿到相同的词，卧底拿到另一个相近的词，白板没有词。</p>
    <h3>02　轮流描述</h3><p>按顺时针描述自己的词，不能直接说出答案。听听谁和大家说的不太一样。</p>
    <h3>03　投出卧底</h3><p>现场投票后点选出局者。平票时再发言、复投一次。找出所有卧底，平民获胜。卧底人数追平平民时，卧底获胜。</p>`);
  $('#players').onclick = editNames;
  $('#roles').onclick = editRoles;
  $('#topics').onclick = () => editTopics(setup);
  document.querySelectorAll('.stepper button').forEach((button, i) => {
    button.onclick = () => {
      count += i ? 1 : -1;
      if (bots.length >= count) bots.pop();
      spyCount = count < 6 ? 1 : 2;
      setup();
    };
  });
  $('#start').onclick = start;
}

let players;
let table;
let pair;
let review;
let currentCard;
let round;
let replacement;

function needConnection() {
  if (!bots.length || ready()) return false;
  showDialog('AI 玩家已暂停', '<p>请检查网络和机主授权，或切换回真人局。</p><button class="primary" id="humans">改玩真人局</button>');
  $('#humans').onclick = humanGame;
  return true;
}

function humanGame() {
  table?.stop();
  table = undefined;
  bots.length = 0;
  $('dialog').close();
  setup();
}

async function start() {
  if (needConnection()) return;
  if (!ready() || available(filter, true).length) return begin();
  const local = available(filter).length > 0;
  showDialog('正在准备新题', `<p>使用 ChatGPT 套餐　${usageLink}</p><p id="waiting" role="status"></p>
    ${local ? '<button class="primary" id="local">先用本地题库</button>' : ''}`);
  const waiting = $('#waiting');
  const dialog = $('dialog');
  if (local) $('#local').onclick = () => { dialog.close(); begin(); };
  const pending = refill(filter);
  waiting.innerHTML = feedback(filter);
  await pending;
  if (!dialog.open || !waiting.isConnected) return;
  if (available(filter, true).length) {
    dialog.close();
    begin();
    return;
  }
  $('dialog h2').textContent = '暂时没有新题';
  waiting.textContent = message;
  const retry = document.createElement('button');
  retry.className = 'pill';
  retry.textContent = '调整题库';
  retry.onclick = () => { dialog.close(); editTopics(setup); };
  dialog.append(retry);
}

function begin() {
  if (needConnection()) return;
  const item = draw();
  if (!item) {
    showDialog('当前条件下没有新题', `<p>试试再选几个主题或随机难度。</p>
      <button class="primary" id="adjust">调整题库</button>`);
    $('#adjust').onclick = () => { $('dialog').close(); editTopics(setup); };
    return;
  }
  const playing = roster(seats, count);
  const spies = shuffled(playing).slice(0, spyCount);
  players = playing.map(seat => ({
    ...seat,
    spy: spies.includes(seat),
    blank: whiteboard && seat === spies[0],
  }));
  pair = shuffled(item.cards);
  table = bots.length ? new AITable(players, pair, humanGame) : undefined;
  review = item.comment ? `<aside class="afterword">
    <p><b>AI 趣评</b>　${escapeText(item.comment)}</p>
    ${item.news ? `<p>${escapeText(item.news.event)}</p>
      <a rel="noopener noreferrer" target="_blank" href="${escapeText(item.news.source)}">${item.news.date} · ${escapeText(new URL(item.news.source).hostname)} ↗</a>` : ''}
  </aside>` : '';
  round = 0;
  replacement = false;
  deal(0);
}

function deal(index) {
  const player = players[index];
  const recipients = players.filter(p => !p.persona);
  screen(`秘密发牌　${index+1} / ${recipients.length}`, `
    <h1>请把手机交给 <b>${escapeText(player.name)}</b></h1>
    <div class="progress">${recipients.map((p, i) => `<span class="${i === index ? 'current' : i < index ? 'done' : ''}">${face(p.pet)}</span>`).join('')}</div>
    <button class="card" aria-label="长按翻牌">
      <span class="back"><img src="/cat.svg" alt=""><span>${icon('hand')}长按翻牌</span></span>
      <span class="front"></span>
    </button>
    <p>松手立即隐藏，请独自查看</p>
    <div class="tools"><button class="pill" id="hint" disabled>${icon('bulb')}按住看提示</button></div>
    <button class="primary" id="next" disabled>${index+1 < recipients.length ? '传给下一位' : '开始发言'} ${icon('next')}</button>`);
  const next = $('#next');
  const hint = $('#hint');
  currentCard = holdToReveal({
    card: $('.card'), hint,
    value: kind => {
      if (player.blank) return kind === 'word' ? '白板' : '你没有词。听别人描述后再开口，出局时可以猜一次平民词。';
      return pair[Number(player.spy)][kind === 'word' ? 0 : 1];
    },
    onHide: kind => {
      hint.disabled = next.disabled = false;
      if (kind === 'meaning' && !player.blank && !$('#replace')) {
        const button = document.createElement('button');
        button.className = 'pill';
        button.id = 'replace';
        button.textContent = '还是不懂，换题';
        button.onclick = () => {
          replacement = true;
          next.click();
        };
        $('.tools').append(button);
      }
    },
  });
  next.onclick = () => {
    currentCard.dispose();
    currentCard = undefined;
    if (index+1 < recipients.length) deal(index+1);
    else if (replacement) {
      screen('秘密发牌', `<h1>换一组新词</h1><p>上一组已作废，请大家依次重新领词。</p>
        <button class="primary" id="redeal">重新发牌</button>`);
      $('#redeal').onclick = start;
    } else talk();
  };
}

function screen(label, content) {
  table?.stop();
  main.className = 'playing';
  main.innerHTML = `
    <header>
      <div class="brand"><img src="/cat.svg" alt="">谁是卧底</div>
      <button id="leave" class="pill">结束本局</button>
    </header>
    <section class="play"><small>${label}</small>${content}</section>`;
  $('#leave').onclick = () => {
    currentCard?.hide();
    let resume = table?.hold();
    showDialog('结束本局？', `<p>本局的发言和投票进度会丢失。</p>
        <button class="primary" id="confirm-exit">回到设置</button>`);
    $('dialog').addEventListener('close', () => resume?.(), { once: true });
    $('#confirm-exit').onclick = () => {
      resume = undefined;
      table = undefined;
      currentCard?.dispose();
      currentCard = undefined;
      $('dialog').close();
      setup();
    };
  };
  window.scrollTo(0, 0);
}

function alive() {
  return players.filter(p => !p.out);
}

function role(player) {
  if (player.blank) return '白板';
  return player.spy ? '卧底' : '平民';
}

function talk() {
  round++;
  const remaining = alive();
  const candidates = remaining.filter(p => round !== 1 || !p.blank);
  const first = remaining.indexOf(candidates[Math.floor(Math.random() * candidates.length)]);
  const order = remaining.slice(first).concat(remaining.slice(0, first));
  if (table && remaining.some(p => p.persona)) {
    table.round = round;
    return discussion({ table, players, order, screen, vote });
  }
  screen(`第 ${round} 轮 · 轮流描述`, `
    <h1><b>${escapeText(order[0].name)}</b> 先发言</h1>
    <p>顺时针每人说一句，别直接说出秘密词</p>
    <ol class="roster">${order.map((p, i) => `<li class="person">${face(p.pet)}
      <span>${escapeText(p.name)}</span><small>第 ${i+1} 位</small></li>`).join('')}</ol>
    <button id="vote" class="primary">去投票 ${icon('next')}</button>`);
  $('#vote').onclick = () => vote();
}

function vote(repeat = false) {
  const remaining = Array.isArray(repeat) ? repeat : alive();
  const voters = alive().filter(p => p.persona);
  if (!voters.length) return showBallot(repeat, remaining, []);
  castVotes({ table, voters, candidates: remaining, screen,
    show: ballots => showBallot(repeat, remaining, ballots) });
}

function selectTied(remaining) {
  showDialog('选择平票玩家', `<div class="roster">${remaining.map(p => `<button
    class="person" aria-label="平票 · ${escapeText(p.name)}" aria-pressed="false">
    ${face(p.pet)}<span>${escapeText(p.name)}</span></button>`).join('')}</div>
    <button class="primary" id="debate" disabled>补充发言</button>`);
  const chosen = new Set();
  const debate = $('#debate');
  document.querySelectorAll('dialog .roster button').forEach((button, index) => {
    button.onclick = () => {
      const player = remaining[index];
      if (chosen.has(player)) chosen.delete(player);
      else chosen.add(player);
      button.setAttribute('aria-pressed', chosen.has(player));
      debate.disabled = chosen.size < 2;
    };
  });
  debate.onclick = () => {
    $('dialog').close();
    const order = remaining.filter(p => chosen.has(p));
    table.record('平票，复投范围是' + order.map(p => p.name).join('、'));
    discussion({ table, players, order, screen, repeat: true, vote: () => vote(order) });
  };
}

function showBallot(repeat, remaining, ballots) {
  screen(`第 ${round} 轮 · 线下投票`, `
    <h1>${repeat ? ballots.length ? '平票复投' : '平票玩家再描述一次' : '谁最可疑？'}</h1>
    ${ballots.length ? `<div class="ballots"><b>AI 投票</b>
      ${ballots.map(text => `<p>${escapeText(text)}</p>`).join('')}</div>
      <p>请把 AI 的票计入现场总票，再点选出局者</p>` :
      `<p>${repeat ? '平票者之间复投，仍平票则无人出局' : '请点选大家投票决定淘汰的人'}</p>`}
    <div class="roster">${remaining.map(p => `<button class="person" aria-pressed="false">${face(p.pet)}
      <span>${escapeText(p.name)}</span></button>`).join('')}</div>
    <button id="eliminate" class="primary" disabled>确认淘汰</button>
    <button id="tie" class="pill">${repeat ? '再次平票' : '平票'}</button>`);
  $('#tie').onclick = () => {
    if (repeat) {
      table?.record('再次平票，本轮无人出局');
      talk();
    } else if (ballots.length) selectTied(remaining);
    else vote(true);
  };
  const confirm = $('#eliminate');
  document.querySelectorAll('.roster button').forEach((button, i) => {
    button.onclick = () => {
      $('.roster [aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
      confirm.disabled = false;
      confirm.onclick = () => eliminate(remaining[i]);
    };
  });
}

function eliminate(player) {
  player.out = true;
  table?.record(player.name + ' 出局，身份为' + role(player));
  if (player.blank) return guess(player);
  const winner = result();
  screen(`第 ${round} 轮 · 身份揭晓`, `<div class="leaving">${face(player.pet)}</div>
    <h1>${escapeText(player.name)} 是 <b>${role(player)}</b></h1>
    <p>该玩家已出局，秘密词将在终局揭晓</p>
    <button class="primary" id="advance">${winner ? '揭晓结果' : '进入下一轮'} ${icon('next')}</button>`);
  $('#advance').onclick = winner ? () => end(winner) : talk;
}

function guess(player) {
  if (player.persona) {
    screen(`第 ${round} 轮 · 白板出局`, `
      <div class="leaving">${face(player.pet)}</div>
      <h1>${escapeText(player.name)} 正在猜词</h1>
      <p>白板只有一次翻盘机会</p>`);
    return table.run(async signal => {
      const { guess } = await table.ask(player, 'guess', signal);
      signal.throwIfAborted();
      finishGuess(guess);
    });
  }
  screen(`第 ${round} 轮 · 白板出局`, `
    <div class="leaving">${face(player.pet)}</div>
    <h1><b>${escapeText(player.name)}</b> 的翻盘机会</h1>
    <p>请白板输入平民词，只有一次机会。<br>忽略空格和英文大小写。</p>
    <form id="guess">
      <input aria-label="猜平民词" placeholder="你猜是什么词？" autocomplete="off" autocorrect="off" spellcheck="false" required maxlength="64">
      <button class="primary">提交猜词</button>
    </form>`);
  $('#guess').onsubmit = event => {
    event.preventDefault();
    finishGuess($('#guess input').value);
  };
}

function finishGuess(answer) {
  if (!normalize(answer)) return;
  if (normalize(answer) === normalize(pair[0][0])) return end('卧底', '白板猜中平民词，成功翻盘');
  const winner = result();
  if (winner) return end(winner, '白板未猜中平民词');
  table?.record('白板未猜中平民词');
  screen('白板出局', `<h1>没有猜中</h1><p>游戏继续，秘密词将在终局揭晓</p>
    <button class="primary" id="advance">进入下一轮 ${icon('next')}</button>`);
  $('#advance').onclick = talk;
}

function result() {
  const spies = alive().filter(p => p.spy).length;
  if (!spies) return '平民';
  if (spies * 2 >= alive().length) return '卧底';
}

function end(winner, note = '') {
  table?.stop();
  table = undefined;
  main.innerHTML = `<section class="play">
    <small>✦　第 ${round} 轮 · 终局揭晓　✦</small>
    <h1 class="victory">${winner}阵营获胜</h1>
    ${note ? `<p>${note}</p>` : ''}
    <ul class="roster">${players.map(p => `<li class="person ${p.out ? 'out' : ''}">${face(p.pet)}
      <span>${escapeText(p.name)}<em>${role(p)}${p.out ? ' · 已出局' : ''}</em></span>
      <b>${p.blank ? '无词' : escapeText(pair[Number(p.spy)][0])}</b></li>`).join('')}</ul>
    ${review}
    <button id="again" class="primary">再来一局 ${icon('next')}</button>
    <button id="setup" class="pill">回到设置</button>
  </section>`;
  $('#again').onclick = start;
  $('#setup').onclick = setup;
  window.scrollTo(0, 0);
}

function showStock() {
  const waiting = $('#waiting');
  if (waiting && loading) waiting.innerHTML = feedback(filter);
  const notice = $('#plan-info');
  if (!notice || !signedIn()) return;
  const status = feedback(filter, true);
  if (status) notice.innerHTML = status;
}

window.addEventListener('inventorychange', showStock);
window.addEventListener('sessionchange', showBots);
window.addEventListener('sessionchange', showStock);
setup();
async function prepareOffline() {
  if (location.protocol === 'file:') return;
  if (!navigator.serviceWorker) return;
  try {
    await navigator.serviceWorker.register('/worker.js');
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    }
    document.body.classList.add('offline-ready');
  } catch {
    // Keep the current game playable if the browser disallows offline storage.
  }
}
prepareOffline();
refreshSession();
window.addEventListener('online', refreshSession);
