// Never put a private word in the page until a deliberate hold completes.
export function holdToReveal({ card, hint, value, onHide }) {
  let owner, timer, revealed = false;
  const back = card.querySelector('.back');
  const front = card.querySelector('.front');
  const events = new AbortController();
  const options = { signal: events.signal };

  function hide() {
    clearTimeout(timer);
    owner = undefined;
    front.replaceChildren();
    back.hidden = false;
    card.classList.remove('flipped');
    if (revealed) onHide(revealed);
    revealed = false;
  }

  function begin(id, kind) {
    if (owner !== undefined) return;
    owner = id;
    timer = setTimeout(() => {
      if (!card.isConnected || document.hidden) return hide();
      const text = document.createElement('strong');
      text.setAttribute('aria-label', kind === 'word' ? '本人的卡片' : '本人的提示');
      text.textContent = value(kind);
      text.className = kind;
      back.hidden = true;
      front.replaceChildren(text);
      card.classList.add('flipped');
      navigator.vibrate?.(12);
      revealed = kind;
    }, 240);
  }

  for (const [button, kind] of [[card, 'word'], [hint, 'meaning']]) {
    button.oncontextmenu = event => event.preventDefault();
    button.onpointerdown = event => {
      if (!event.isPrimary || event.button !== 0 || button.disabled) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      begin(event.pointerId, kind);
    };
    button.onpointerup = button.onpointercancel = button.onlostpointercapture = hide;
    button.onkeydown = event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (!event.repeat) begin('keyboard', kind);
      }
    };
    button.onkeyup = button.onblur = hide;
  }

  document.addEventListener('visibilitychange', hide, options);
  for (const event of ['blur', 'pagehide', 'resize', 'orientationchange']) {
    window.addEventListener(event, hide, options);
  }
  return { hide, dispose() { hide(); events.abort(); } };
}
