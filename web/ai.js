import { call, planMessage, refreshSession, ready } from './owner.js';
import { $, showDialog, escapeText } from './ui.js';
import { normalize } from './word-rules.js';

function publicLine(text) {
  return text.replace(/[\p{Cc}\p{Cf}]/gu, c => c === '\u200d' ? c : ' ').trim().slice(0,160);
}

// State is scoped to one game, including the optional replacement deal.
export class AITable {
  history = [];
  round = 0;
  #controller;
  #retry;
  #pair;
  #players;
  #exit;

  constructor(players, pair, exit) {
    this.#players = players;
    this.#pair = pair;
    this.#exit = exit;
  }

  record(text, speaker = 0) {
    const value = publicLine(text);
    if (!value.replaceAll('\u200d', '').trim()) return;
    const line = { round: this.round, speaker, text: value };
    this.history.push(line);
    this.history = this.history.slice(-48);
    return line;
  }

  correct(line, speaker, text) {
    const value = publicLine(text);
    if (!value.replaceAll('\u200d', '').trim()) {
      this.history = this.history.filter(item => item !== line);
      return;
    }
    line.text = value;
    line.speaker = speaker;
    return line;
  }

  async ask(player, action, signal, candidates) {
    signal.throwIfAborted();
    const [word, hint] = this.#pair[Number(player.spy)];
    const view = {
      self: player.id, persona: player.persona, round: this.round, action,
      card: player.blank ? { blank: true } : { word, hint },
      players: this.#players.map(p => ({ id: p.id, name: p.name, active: !p.out })),
      history: this.history,
      candidates: candidates?.filter(p => p !== player).map(p => p.id),
    };
    let response = await call('player', view, signal);
    // A cancelled speech job can still be unwinding when the first vote arrives.
    // Only a local 409 proves the request did not reach the model.
    for (const delay of [250, 550]) {
      if (response.status !== 409 || response.result.error !== 'busy') break;
      await new Promise(resolve => setTimeout(resolve, delay));
      signal.throwIfAborted();
      if (!ready()) throw Error(planMessage());
      response = await call('player', view, signal);
    }
    signal.throwIfAborted();
    const { ok, result } = response;
    if (!ok) {
      if (result.error === 'invalidReply') throw Error('AI 的回答不符合游戏规则，已拦下。');
      throw Error(planMessage(result.error));
    }
    if (result.text && this.#pair.some(([secret]) => normalize(result.text).includes(normalize(secret)))) {
      throw Error('这句话可能泄题，已拦下。');
    }
    return result;
  }

  toHumans() {
    this.#exit();
  }

  hold() {
    const retry = this.#retry;
    this.stop();
    return retry ? () => this.run(retry) : undefined;
  }

  stop() {
    this.#controller?.abort();
    this.#controller = undefined;
    this.#retry = undefined;
  }

  async run(task) {
    this.stop();
    this.#retry = task;
    this.#controller = new AbortController();
    const { signal } = this.#controller;
    window.addEventListener('offline', () => this.pause('网络已断开，旧回复已丢弃。'), { signal });
    const away = () => this.pause('游戏已离开前台，旧回复已丢弃。');
    window.addEventListener('pagehide', away, { signal });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) away();
    }, { signal });
    try {
      if (!ready() || document.hidden) return this.pause('请回到游戏并检查网络。');
      await task(signal);
    } catch (error) {
      if (!signal.aborted) this.pause(error.name === 'TypeError' ? '连接中断，请稍后重试。' : error.message);
    }
  }

  pause(reason) {
    const retry = this.#retry;
    if (!retry) return;
    this.stop();
    showDialog('AI 玩家已暂停', `<p id="reason">${escapeText(reason)}</p>
      <button class="primary" id="resume">继续本轮</button>
      ${this.voice?.enabled && $('#mic') ? '<button class="pill" id="mute">改为文字模式</button>' : ''}
      <button class="danger" id="humans">改玩真人局</button>`);
    const dialog = $('dialog');
    const resume = $('#resume');
    const close = new AbortController();
    const listeners = { signal: close.signal };
    dialog.addEventListener('cancel', event => event.preventDefault(), listeners);
    dialog.addEventListener('close', () => close.abort(), { once: true });
    $('dialog header button').remove();
    $('#humans').onclick = this.#exit;
    const mute = $('#mute');
    if (mute) mute.onclick = () => {
      this.voice.enabled = false;
      mute.remove();
      resume.click();
    };
    resume.onclick = async () => {
      resume.disabled = true;
      if (mute) mute.disabled = true;
      await refreshSession();
      if (!dialog.open || !resume.isConnected) return;
      if (!ready()) {
        $('#reason').textContent = navigator.onLine ? planMessage() : '网络仍未恢复。';
        resume.disabled = false;
        if (mute) mute.disabled = false;
        return;
      }
      dialog.close();
      this.run(retry);
    };
  }
}
