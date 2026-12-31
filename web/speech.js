import { $ } from './ui.js';

const lang = 'zh-CN';

export function consent(screen, choose) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  screen('公开讨论 · 语音设置', `
    <img class="listen-cat" src="/cat.svg" alt="">
    <h1>把手机放在桌上</h1>
    <div class="privacy">
      <p>收音会听到周围所有人。请先征得在场每个人的同意，讨论时随时可以暂停。</p>
      <p id="device">${Recognition ? '正在检查本机识别能力…' : '此浏览器不支持语音识别，可用文字与 AI 玩。'}</p>
      <p>游戏不保存录音。公开发言文字经游戏服务器发给 ChatGPT，用于推理和投票。</p>
    </div>
    ${Recognition ? '<button class="primary" id="agree" disabled>同意并开始收音</button>' : ''}
    <button class="pill" id="text-only">文字模式</button>`);
  $('#text-only').onclick = () => choose({ enabled: false });
  if (!Recognition) return;
  const button = $('#agree');
  const status = $('#device');
  checkLocal(Recognition).then(local => {
    if (!status.isConnected) return;
    status.textContent = local
      ? '本机识别普通话。AI 用系统语音朗读，优先使用本机声音。'
      : '浏览器或系统可能将声音发给语音服务商识别，AI 用系统语音朗读。';
    button.disabled = false;
    button.onclick = () => choose({ enabled: true, Recognition, local });
  });
}

async function checkLocal(Recognition) {
  if (!Recognition.available) return false;
  try {
    return 'available' === await Promise.race([
      Recognition.available({ langs: [lang], processLocally: true }),
      new Promise(resolve => setTimeout(resolve, 1200)),
    ]);
  } catch { return false; }
}

export function listen(settings, signal, { status, input, failed }) {
  let current, restart, quickEnds = 0;
  function stop() {
    clearTimeout(restart);
    const old = current;
    current = undefined;
    old?.abort();
  }
  signal.addEventListener('abort', stop, { once: true });
  function start() {
    if (signal.aborted) return;
    try {
      const recognition = new settings.Recognition();
      current = recognition;
      recognition.lang = lang;
      recognition.continuous = true;
      recognition.interimResults = true;
      if (settings.local) {
        if (!('processLocally' in recognition)) throw Error('Missing local control');
        recognition.processLocally = true;
        if (recognition.processLocally !== true) throw Error('No local recognition');
      }
      const since = Date.now();
      status('正在开启收音…');
      recognition.onstart = () => {
        if (current === recognition) status((settings.local ? '本机识别' : '系统识别') + ' · 收音中');
      };
      recognition.onresult = event => {
        if (current !== recognition) return;
        for (let i=event.resultIndex; i<event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript?.trim();
          if (text) input(text, result.isFinal);
        }
      };
      recognition.onerror = event => {
        if (current !== recognition || event.error === 'no-speech') return;
        stop();
        failed(event.error === 'not-allowed' ? '未获麦克风或语音识别授权' : '语音识别不可用');
      };
      recognition.onend = () => {
        if (current !== recognition) return;
        current = undefined;
        quickEnds = Date.now()-since < 1500 ? quickEnds+1 : 0;
        if (quickEnds >= 3) return failed('语音识别频繁中断');
        status('正在重新收音…');
        restart = setTimeout(start, 300);
      };
      recognition.start();
    } catch {
      stop();
      failed('语音识别不可用');
    }
  }
  start();
}

export function readAloud(text, player, signal) {
  const synth = window.speechSynthesis;
  if (!synth || !window.SpeechSynthesisUtterance) return Promise.resolve(false);
  return new Promise(resolve => {
    let timer, done = false;
    const complete = (ok, cancel = false) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      if (cancel) synth.cancel();
      resolve(ok);
    };
    const stop = () => complete(false, true);
    try {
      const speech = new SpeechSynthesisUtterance(text);
      speech.lang = lang;
      const local = synth.getVoices().filter(v => v.localService && /^zh[-_]CN/i.test(v.lang));
      if (local.length) speech.voice = local[player.id % local.length];
      speech.pitch = 0.92 + player.id % 3 * 0.11;
      speech.onend = () => complete(true);
      speech.onerror = () => complete(false);
      signal.addEventListener('abort', stop, { once: true });
      timer = setTimeout(stop, 6000 + text.length * 480);
      synth.speak(speech);
    } catch { complete(false); }
  });
}

// Ignore the phone's voice picked up by recognition, including late partials.
export function echoFilter() {
  let lines = [];
  const plain = text => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  return {
    mark(text) {
      const item = { value: plain(text), until: Infinity };
      lines = [item, ...lines].slice(0, 3);
      return () => { item.until = Date.now() + 2600; };
    },
    matches(text) {
      const heard = plain(text);
      if (!heard) return true;
      return lines.some(({ value, until }) => {
        if (until < Date.now()) return false;
        if (value.includes(heard)) return true;
        if (heard.length < 5) return false;
        let matches = 0;
        for (let i=1; i<heard.length; i++) {
          if (value.includes(heard.slice(i-1, i+1))) matches++;
        }
        return matches / (heard.length-1) >= .72;
      });
    },
  };
}
