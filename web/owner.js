import { $, showDialog } from './ui.js';

let session;
let configured = false;
let checkTimer;

function setSession(value) {
  session = value;
  clearTimeout(checkTimer);
  // Recheck availability only. A model call still requires a new game or explicit action.
  if (session?.plan === 'later') checkTimer = setTimeout(refreshSession, 60000);
  updateButton();
  window.dispatchEvent(new Event('sessionchange'));
}

const states = {
  ready: '使用 ChatGPT 套餐',
  offline: '当前仅使用本地题库',
  unconfirmed: '机主还未确认额外点数已关闭',
  connect: '请机主在电脑上重新授权 ChatGPT',
  unavailable: '此账号暂不支持使用 ChatGPT 套餐',
  quota: '已达用量上限，已暂停在线请求',
  later: '暂时无法核实额度，请稍后再试',
  busy: '已有请求在处理中，请稍后再试',
  model: '没有可用的模型，请检查机主设置',
  empty: '本批没有符合条件的新题，请调整主题或刷新',
  incomplete: '本次生成未完成，请稍后再试',
  search: '当前账号或模型不支持联网搜索',
  service: '暂时无法连接，仍可使用本地题库',
};
export function signedIn() { return Boolean(session); }
export function ready() { return session?.plan === 'ready' && navigator.onLine; }
export function planMessage(error = session?.plan) {
  return states[error] || (configured && !session ? '请先从首页登录机主账号' : states.service);
}
export const usageLink = '<a href="https://chatgpt.com/settings/usage" target="_blank" rel="noopener noreferrer">管理用量</a>';
export function showOnline() { return Boolean(configured); }

export async function call(path, data, signal) {
  const response = await fetch('/api/' + path, {
    method: data === undefined ? 'GET' : 'POST',
    cache: 'no-store', signal,
    headers: { 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const result = await response.json();
  if (response.status === 401) {
    setSession(undefined);
  } else if (session && ['quota', 'connect', 'unavailable', 'later', 'unconfirmed'].includes(result.error)) {
    setSession({ ...session, plan: result.error });
  }
  return { ok: response.ok, status: response.status, result };
}

export async function refreshSession() {
  if (location.protocol === 'file:') return;
  try {
    const { ok, result } = await call('session');
    configured = ok || result.configured;
    setSession(ok ? result : undefined);
  } catch {
    setSession(undefined);
  }
}

export function updateButton() {
  const mount = $('#account');
  if (!mount) return;
  const notice = $('#plan-info');
  if (notice) notice.textContent = ready() ? '使用 ChatGPT 套餐 · 优先新题' : session ? planMessage() : '';
  if (!configured) {
    mount.innerHTML = '<div class="brand"><img src="/cat.svg" alt="">卧底派对</div>';
    return;
  }
  const label = session ? '机主设置' : '机主登录';
  mount.innerHTML = `<button class="brand"><img src="/cat.svg" alt="">${label}</button>`;
  mount.querySelector('button').onclick = session ? settings : login;
}

function login() {
  showDialog('机主登录', `
    <p>输入游戏访问密码以使用在线功能。请勿填写 ChatGPT 密码。</p>
    <form id="login">
      <input aria-label="访问密码" placeholder="访问密码" type="password" autocomplete="current-password" required>
      <p role="alert"></p>
      <button class="primary">登录</button>
    </form>`);
  const form = $('#login');
  const error = $('#login p');
  const submit = $('#login button');
  const field = $('#login input');
  const dialog = $('dialog');
  dialog.addEventListener('close', () => { field.value = ''; }, { once: true });
  form.onsubmit = async event => {
    event.preventDefault();
    submit.disabled = true;
    error.textContent = '';
    try {
      const { ok, status, result } = await call('login', { password: field.value });
      if (!ok) {
        error.textContent = status === 429 ? '尝试过多，请一分钟后再试' : '密码不正确';
        return;
      }
      if (form.isConnected) dialog.close();
      setSession(result);
    } catch {
      error.textContent = '暂时无法连接，请检查网络';
    } finally {
      field.value = '';
      submit.disabled = false;
    }
  };
}

function settings() {
  showDialog('机主设置', `
    <p>${planMessage()}　${usageLink}</p>
    <p>已记住这台设备。退出后仍可用本地词库玩真人局。</p>
    <button id="logout" class="primary">退出此设备</button>
    <button id="revoke" class="danger">撤销所有设备</button>
    <p role="alert"></p>`);
  $('#logout').onclick = () => signOut('logout');
  $('#revoke').onclick = () => {
    showDialog('撤销所有设备？', `
      <p>包含当前设备。下次使用在线功能时需要重新输入访问密码。</p>
      <button id="confirm" class="primary">确认撤销</button>
      <p role="alert"></p>`);
    $('#confirm').onclick = () => signOut('revoke');
  };
}

async function signOut(action) {
  const error = $('dialog [role=alert]');
  try {
    const { ok, status } = await call(action, {});
    if (ok || status === 401) {
      setSession(undefined);
      if (error.isConnected) $('dialog').close();
      return;
    }
  } catch { /* The server may still hold the session. */ }
  error.textContent = '未能确认退出，请联网后重试';
}
