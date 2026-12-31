import { $, showDialog } from './ui.js';

let session;
let configured = false;

export async function call(path, data) {
  const response = await fetch('/api/' + path, {
    method: data === undefined ? 'GET' : 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const result = await response.json();
  if (response.status === 401) {
    session = undefined;
    updateButton();
  }
  return { ok: response.ok, status: response.status, result };
}

export async function refreshSession() {
  if (location.protocol === 'file:') return;
  try {
    const { ok, result } = await call('session');
    configured = ok || result.configured;
    session = ok ? result : undefined;
  } catch {
    session = undefined;
  }
  updateButton();
}

export function updateButton() {
  const mount = $('#account');
  if (!mount) return;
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
      session = result;
      if (form.isConnected) dialog.close();
      updateButton();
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
      session = undefined;
      updateButton();
      if (error.isConnected) $('dialog').close();
      return;
    }
  } catch { /* The server may still hold the session. */ }
  error.textContent = '未能确认退出，请联网后重试';
}
