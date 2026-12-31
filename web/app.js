import { draw } from './words.js';
import { holdToReveal } from './privacy.js';
import { $, escapeText, face, icon, showDialog, shuffled } from './ui.js';

const main = $('main');
const pets = shuffled([0, 1, 2, 3, 4, 5, 6, 7]);
const seats = pets.map((pet, i) => ({ pet, name: '玩家 ' + (i + 1) }));
let count = 4;

function editNames() {
  const fields = seats.slice(0, count).map(({ name, pet }, i) =>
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
      if (names.has(name)) {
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
  main.className = 'home';
  main.innerHTML = `
    <header>
      <div class="brand"><img src="/cat.svg" alt="">卧底派对</div>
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
            <span class="lineup">${seats.slice(0, count).map(p => face(p.pet)).join('')}</span>
            <span>${icon('edit')} 改昵称</span>
          </button>
          <div class="line"><div class="label">经典模式</div><span>1 名卧底 · ${count-1} 名平民</span></div>
        </div>
        <button class="primary" id="start">开始游戏 ${icon('next')}</button>
      </div>
    </div>`;
  $('#help').onclick = () => showDialog('怎么玩？', `
    <h3>01　传手机看词</h3><p>按座位依次看自己的词。大多数人拿到相同的词，卧底拿到另一个相近的词。</p>
    <h3>02　轮流描述</h3><p>按顺时针描述自己的词，不能直接说出答案。听听谁和大家说的不太一样。</p>
    <h3>03　投出卧底</h3><p>现场投票后点选出局者。平票时再发言、复投一次。找出所有卧底，平民获胜。卧底人数追平平民时，卧底获胜。</p>`);
  $('#players').onclick = editNames;
  document.querySelectorAll('.stepper button').forEach((button, i) => {
    button.onclick = () => {
      if (i) {
        const taken = new Set(seats.slice(0, count).map(p => p.name));
        let number = count + 1;
        while (taken.has(seats[count].name)) seats[count].name = '玩家 ' + number++;
      }
      count += i ? 1 : -1;
      setup();
    };
  });
  $('#start').onclick = start;
}

let players;
let pair;
let currentCard;
let round;

function start() {
  const spy = Math.floor(Math.random() * count);
  players = seats.slice(0, count).map((seat, i) => ({ ...seat, spy: i === spy }));
  pair = shuffled(draw());
  round = 0;
  deal(0);
}

function deal(index) {
  const player = players[index];
  screen(`秘密发牌　${index+1} / ${count}`, `
    <h1>请把手机交给 <b>${escapeText(player.name)}</b></h1>
    <div class="progress">${players.map((p, i) => `<span class="${i === index ? 'current' : i < index ? 'done' : ''}">${face(p.pet)}</span>`).join('')}</div>
    <button class="card" aria-label="长按翻牌">
      <span class="back"><img src="/cat.svg" alt=""><span>${icon('hand')}长按翻牌</span></span>
      <span class="front"></span>
    </button>
    <p>松手立即隐藏，请独自查看</p>
    <div class="tools"><button class="pill" id="hint" disabled>${icon('bulb')}按住看提示</button></div>
    <button class="primary" id="next" disabled>${index+1 < count ? '传给下一位' : '开始发言'} ${icon('next')}</button>`);
  const next = $('#next');
  const hint = $('#hint');
  currentCard = holdToReveal({
    card: $('.card'), hint,
    value: kind => pair[Number(player.spy)][kind === 'word' ? 0 : 1],
    onHide: () => { hint.disabled = next.disabled = false; },
  });
  next.onclick = () => {
    currentCard.dispose();
    currentCard = undefined;
    if (index+1 < count) deal(index+1);
    else talk();
  };
}

function screen(label, content) {
  main.className = 'playing';
  main.innerHTML = `
    <header>
      <div class="brand"><img src="/cat.svg" alt="">谁是卧底</div>
      <button id="leave" class="pill">结束本局</button>
    </header>
    <section class="play"><small>${label}</small>${content}</section>`;
  $('#leave').onclick = () => {
    currentCard?.hide();
    showDialog('结束本局？', `<p>本局的发言和投票进度会丢失。</p>
        <button class="primary" id="confirm-exit">回到设置</button>`);
    $('#confirm-exit').onclick = () => {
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
  return player.spy ? '卧底' : '平民';
}

function talk() {
  round++;
  const remaining = alive();
  const first = Math.floor(Math.random() * remaining.length);
  const order = remaining.slice(first).concat(remaining.slice(0, first));
  screen(`第 ${round} 轮 · 轮流描述`, `
    <h1><b>${escapeText(order[0].name)}</b> 先发言</h1>
    <p>顺时针每人说一句，别直接说出秘密词</p>
    <ol class="roster">${order.map((p, i) => `<li class="person">${face(p.pet)}
      <span>${escapeText(p.name)}</span><small>第 ${i+1} 位</small></li>`).join('')}</ol>
    <button id="vote" class="primary">去投票 ${icon('next')}</button>`);
  $('#vote').onclick = () => vote();
}

function vote(repeat = false) {
  const remaining = alive();
  screen(`第 ${round} 轮 · 线下投票`, `
    <h1>${repeat ? '平票玩家再描述一次' : '谁最可疑？'}</h1>
    <p>${repeat ? '平票者之间复投，仍平票则无人出局' : '请点选大家投票决定淘汰的人'}</p>
    <div class="roster">${remaining.map(p => `<button class="person" aria-pressed="false">${face(p.pet)}
      <span>${escapeText(p.name)}</span></button>`).join('')}</div>
    <button id="eliminate" class="primary" disabled>确认淘汰</button>
    <button id="tie" class="pill">${repeat ? '再次平票' : '平票'}</button>`);
  $('#tie').onclick = repeat ? talk : () => vote(true);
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
  const winner = result();
  screen(`第 ${round} 轮 · 身份揭晓`, `<div class="leaving">${face(player.pet)}</div>
    <h1>${escapeText(player.name)} 是 <b>${role(player)}</b></h1>
    <p>该玩家已出局，秘密词将在终局揭晓</p>
    <button class="primary" id="advance">${winner ? '揭晓结果' : '进入下一轮'} ${icon('next')}</button>`);
  $('#advance').onclick = winner ? () => end(winner) : talk;
}

function result() {
  const spies = alive().filter(p => p.spy).length;
  if (!spies) return '平民';
  if (spies * 2 >= alive().length) return '卧底';
}

function end(winner) {
  main.innerHTML = `<section class="play">
    <small>✦　第 ${round} 轮 · 终局揭晓　✦</small>
    <h1 class="victory">${winner}阵营获胜</h1>
    <ul class="roster">${players.map(p => `<li class="person ${p.out ? 'out' : ''}">${face(p.pet)}
      <span>${escapeText(p.name)}<em>${role(p)}${p.out ? ' · 已出局' : ''}</em></span>
      <b>${escapeText(pair[Number(p.spy)][0])}</b></li>`).join('')}</ul>
    <button id="again" class="primary">再来一局 ${icon('next')}</button>
    <button id="setup" class="pill">回到设置</button>
  </section>`;
  $('#again').onclick = start;
  $('#setup').onclick = setup;
  window.scrollTo(0, 0);
}

setup();
