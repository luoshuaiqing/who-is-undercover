import { batch, loading, message } from './words.js';
import { escapeText } from './ui.js';

function elapsed() {
  return '已等待 ' + Math.max(0, Math.floor((Date.now() - batch.started) / 1000)) + ' 秒';
}

// One clock belongs to the request, not to a dialog that may be closed and reopened.
let timer;
window.addEventListener('inventorychange', () => {
  clearInterval(timer);
  if (loading) timer = setInterval(() => {
    for (const label of document.querySelectorAll('.batch .elapsed')) label.textContent = elapsed();
  }, 1000);
});

export function feedback(selection, compact = false) {
  if (!batch) return '';
  const other = batch.key !== JSON.stringify(selection);
  const source = other ? '上一组条件 · ' : '';
  if (loading) {
    const hint = batch.hot ? '正在联网核实热点，可能需要一两分钟' : '通常需要几十秒，可先玩现有题目';
    return `<span class="batch busy">
        <span class="spinner" role="progressbar" aria-label="题库刷新中"></span>
        <span class="summary"><strong>${source}正在刷新 20 组</strong>
          <span class="elapsed" aria-hidden="true">${elapsed()}</span>
          ${compact ? '' : `<span class="detail">${hint}</span>`}
        </span>
      </span>`;
  }
  const ok = batch.added > 0;
  const headline = ok ? '刷新成功' : '刷新失败';
  const detail = ok && compact ? '已新增 ' + batch.added + ' 组' : message;
  return `<span class="batch ${ok ? 'success' : 'failed'}">
      <span class="outcome" aria-hidden="true">${ok ? '✓' : '!'}</span>
      <span class="summary"><strong>${source}${headline}</strong>
        <span class="detail">${escapeText(detail)}</span>
      </span>
    </span>`;
}
